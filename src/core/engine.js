/**
 * 翻译引擎：非破坏式地替换文本节点的值，并记录原文以便随时还原。
 *
 * 关键约束：
 * - 绝不插入/删除/移动元素，只改 Text.nodeValue 和少量属性（placeholder/title/…）；
 * - 词典与规则无法覆盖的正文才交给机器翻译，且可随时关闭；
 * - 每次写入都记录原文，切回「原文」时逐字还原。
 */
(function (root) {
  'use strict';

  const DICT = root.GHZB_DICT;
  const PAT = root.GHZB_PATTERNS;
  const W = root.GHZB_WALKER;
  const P = root.GHZB_PLATFORM;

  const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
  const URL_ONLY = /^(?:https?:\/\/|www\.)\S+$/i;
  const EMAIL_ONLY = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const SHA_ONLY = /^[0-9a-f]{7,40}$/i;
  const HANDLE_ONLY = /^@[\w-]+$/;
  const PATH_ONLY = /^[\w@./\\-]+$/;

  function splitWhitespace(raw) {
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(raw);
    return { lead: m[1], core: m[2], trail: m[3] };
  }

  function isProse(text) {
    const s = text.trim();
    if (s.length < 6) return false;
    if (!/[A-Za-z]/.test(s)) return false;
    if (CJK.test(s)) return false;
    if (URL_ONLY.test(s) || EMAIL_ONLY.test(s) || SHA_ONLY.test(s) || HANDLE_ONLY.test(s)) return false;
    if (!/\s/.test(s) && PATH_ONLY.test(s)) return false;
    if (!/\s/.test(s) && s.length < 24) return false;
    return true;
  }

  class Engine {
    constructor(options) {
      const opts = options || {};
      this.getSettings = opts.getSettings || function () {
        return { mode: 'zh', provider: 'offline', translateContent: true };
      };
      this.requestTranslations = opts.requestTranslations || null;
      this.onStatus = opts.onStatus || function () {};

      this.settings = this.getSettings();
      this.mode = this.settings.mode === 'en' || this.settings.mode === 'bi' ? this.settings.mode : 'zh';

      this.records = new Map();
      this.attrRecords = new Map();
      this.pending = new Map();
      this.queued = new Map();
      this.failed = new Set();
      this.scanRoots = new Set();
      this.scanTimer = null;
      this.flushTimer = null;
      this.inflight = 0;
      this.observer = null;
      this.observedRoot = null;
      this.destroyed = false;
    }

    /* ── 生命周期 ─────────────────────────────────────────────────── */

    start() {
      this.applyMode(this.mode);
      this.observe();
      return this;
    }

    destroy() {
      this.destroyed = true;
      if (this.observer) this.observer.disconnect();
      if (this.scanTimer) clearTimeout(this.scanTimer);
      if (this.flushTimer) clearTimeout(this.flushTimer);
      this.observer = null;
      this.observedRoot = null;
      this.scanTimer = null;
      this.flushTimer = null;
    }

    observe() {
      if (this.destroyed || typeof MutationObserver === 'undefined') return;
      // 监听 documentElement：GitHub Turbo 可能替换整个 body，监听 body 会失效。
      const root = document.documentElement;
      if (!root) return;
      if (this.observer && this.observedRoot === root) return;
      if (this.observer) this.observer.disconnect();
      this.observer = new MutationObserver((mutations) => this.handleMutations(mutations));
      this.observer.observe(root, { childList: true, subtree: true, characterData: true });
      this.observedRoot = root;
    }

    /* ── 模式 ─────────────────────────────────────────────────────── */

    applyMode(mode) {
      const next = mode === 'en' || mode === 'bi' ? mode : 'zh';
      this.mode = next;
      if (next === 'en') {
        this.restoreAll();
        this.onStatus({ state: 'idle' });
        return;
      }
      this.observe();
      this.scan(document.body);
      this.refreshRecords();
      this.scheduleFlush();
    }

    setMode(mode) {
      if (mode === this.mode) {
        if (mode !== 'en') this.refresh();
        return;
      }
      this.applyMode(mode);
    }

    updateSettings(settings) {
      const prev = this.settings;
      this.settings = settings;
      const providerChanged = prev.provider !== settings.provider;
      const contentChanged = prev.translateContent !== settings.translateContent;
      if (providerChanged || contentChanged) {
        this.failed.clear();
        this.pending.clear();
        this.queued.clear();
        if (this.flushTimer) {
          clearTimeout(this.flushTimer);
          this.flushTimer = null;
        }
      }
      if (settings.mode !== this.mode) {
        this.applyMode(settings.mode);
      } else if (providerChanged || contentChanged) {
        this.refresh();
      }
    }

    refresh() {
      if (this.mode === 'en') {
        this.restoreAll();
        return;
      }
      this.observe();
      this.scan(document.body);
      this.refreshRecords();
      this.scheduleFlush();
    }

    /* ── 扫描与翻译 ───────────────────────────────────────────────── */

    scan(root) {
      if (!root || this.mode === 'en') return;
      try {
        W.scanText(root, (node) => this.translateNode(node));
        W.scanAttributes(root, (el, attr, value) => this.translateAttr(el, attr, value));
      } catch (err) {
        // 单个子树失败不应影响整页。
      }
    }

    translateNode(node) {
      if (this.destroyed || this.mode === 'en') return;
      if (!node || node.nodeType !== 3) return;
      if (this.pending.has(node)) return;

      const existing = this.records.get(node);
      if (existing) {
        if (node.nodeValue === existing.applied) return;
        this.records.delete(node);
      }

      const raw = node.nodeValue;
      if (!raw || !raw.trim()) return;

      const parts = splitWhitespace(raw);
      if (!parts.core || CJK.test(parts.core)) return;

      const el = node.parentElement;
      if (!el || P.isSkipped(el)) return;

      const result = this.lookup(parts.core, el);
      if (result.zh) {
        const record = {
          original: raw,
          core: parts.core,
          lead: parts.lead,
          trail: parts.trail,
          zh: result.zh,
          source: result.source || 'dict',
          el,
          applied: ''
        };
        this.records.set(node, record);
        this.render(record, node);
      } else if (result.pending) {
        this.enqueue(node, parts, el);
      }
    }

    lookup(core, el) {
      const direct = DICT.exact(core);
      if (direct) return { zh: direct, source: 'dict' };

      const pattern = PAT.apply(core);
      if (pattern) return { zh: pattern, source: 'pattern' };

      if (/[:：]$/.test(core)) {
        const base = core.slice(0, -1).replace(/\s+$/, '');
        const stripped = DICT.exact(base) || PAT.apply(base);
        if (stripped) return { zh: stripped + '：', source: 'dict' };
      }

      if (this.canMachineTranslate(core, el)) return { pending: true };
      return {};
    }

    canMachineTranslate(core, el) {
      const settings = this.settings;
      if (!settings.translateContent) return false;
      if (!settings.provider || settings.provider === 'offline') return false;
      if (!this.requestTranslations) return false;
      if (this.failed.has(core)) return false;
      if (!P.isContent(el)) return false;
      return isProse(core);
    }

    render(record, node) {
      const el = node.parentElement || record.el;
      const compact = P.isCompact(el);
      let text;
      if (this.mode === 'en') {
        text = record.core;
      } else if (this.mode === 'bi' && !compact) {
        text = record.zh + ' ｜ ' + record.core;
      } else {
        text = record.zh;
      }
      const value = record.lead + text + record.trail;
      if (node.nodeValue !== value) node.nodeValue = value;
      record.applied = value;
    }

    refreshRecords() {
      for (const [node, record] of this.records) {
        if (!node.isConnected) {
          this.records.delete(node);
          continue;
        }
        if (node.nodeValue !== record.applied) {
          this.records.delete(node);
          continue;
        }
        this.render(record, node);
      }
    }

    restoreAll() {
      for (const [node, record] of this.records) {
        if (node.isConnected && node.nodeValue === record.applied) {
          node.nodeValue = record.original;
        }
      }
      this.records.clear();

      for (const [el, attrs] of this.attrRecords) {
        if (!el.isConnected) continue;
        for (const [attr, record] of attrs) {
          const current = attr === 'value' ? el.value : el.getAttribute(attr);
          if (current !== record.applied) continue;
          if (attr === 'value') el.value = record.original;
          else el.setAttribute(attr, record.original);
        }
      }
      this.attrRecords.clear();
      this.pending.clear();
      this.queued.clear();
    }

    /* ── 属性 ─────────────────────────────────────────────────────── */

    translateAttr(el, attr, value) {
      if (this.destroyed || this.mode === 'en') return;
      if (!value || !value.trim() || CJK.test(value)) return;

      let attrs = this.attrRecords.get(el);
      const existing = attrs ? attrs.get(attr) : null;
      const current = attr === 'value' ? el.value : el.getAttribute(attr);
      if (existing) {
        if (current === existing.applied) return;
        attrs.delete(attr);
      }

      const zh = DICT.exact(value) || PAT.apply(value);
      if (!zh) return;

      const record = { original: value, zh, applied: '' };
      if (!attrs) {
        attrs = new Map();
        this.attrRecords.set(el, attrs);
      }
      attrs.set(attr, record);

      if (attr === 'value') {
        el.value = zh;
        record.applied = el.value;
      } else {
        el.setAttribute(attr, zh);
        record.applied = zh;
      }
    }

    /* ── 机器翻译队列 ─────────────────────────────────────────────── */

    enqueue(node, parts, el) {
      this.pending.set(node, { raw: node.nodeValue, parts, el });
      let nodes = this.queued.get(parts.core);
      if (!nodes) {
        nodes = new Set();
        this.queued.set(parts.core, nodes);
      }
      nodes.add(node);
      this.scheduleFlush();
    }

    scheduleFlush() {
      if (this.flushTimer || this.destroyed) return;
      this.flushTimer = setTimeout(() => {
        this.flushTimer = null;
        this.flush();
      }, 320);
    }

    async flush() {
      if (this.destroyed || this.mode === 'en') return;
      if (this.inflight >= 2) {
        this.scheduleFlush();
        return;
      }
      const entries = Array.from(this.queued.entries()).slice(0, 40);
      if (!entries.length) return;
      for (const [core] of entries) this.queued.delete(core);

      const texts = entries.map((entry) => entry[0]);
      this.inflight += 1;
      this.onStatus({ state: 'loading', count: texts.length });

      try {
        const translations = await this.requestTranslations(texts);
        if (!Array.isArray(translations)) throw new Error('翻译服务返回了无法识别的数据');
        for (let i = 0; i < texts.length; i += 1) {
          const zh = typeof translations[i] === 'string' ? translations[i].trim() : '';
          if (zh) this.applyMachineText(texts[i], entries[i][1], zh);
          else this.failed.add(texts[i]);
        }
        this.onStatus({ state: 'ready' });
      } catch (err) {
        for (const text of texts) this.failed.add(text);
        this.onStatus({ state: 'error', message: (err && err.message) || String(err) });
      } finally {
        this.inflight -= 1;
        if (this.queued.size && !this.destroyed) this.scheduleFlush();
      }
    }

    applyMachineText(core, nodes, zh) {
      for (const node of nodes) {
        const pending = this.pending.get(node);
        if (!pending) continue;
        this.pending.delete(node);
        if (!node.isConnected || node.nodeValue !== pending.raw) continue;

        const record = {
          original: pending.raw,
          core: pending.parts.core,
          lead: pending.parts.lead,
          trail: pending.parts.trail,
          zh,
          source: 'mt',
          el: node.parentElement || pending.el,
          applied: ''
        };
        this.records.set(node, record);
        this.render(record, node);
      }
    }

    /* ── DOM 变更 ─────────────────────────────────────────────────── */

    handleMutations(mutations) {
      if (this.destroyed || this.mode === 'en') return;
      const roots = [];
      for (const mutation of mutations) {
        if (mutation.type === 'characterData') {
          this.handleCharacterData(mutation.target);
          continue;
        }
        if (!mutation.addedNodes) continue;
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType === 1) roots.push(node);
          else if (node.nodeType === 3 && !this.pending.has(node)) this.translateNode(node);
        });
      }
      if (roots.length) this.scheduleScan(roots);
    }

    handleCharacterData(node) {
      if (!node || node.nodeType !== 3) return;
      const record = this.records.get(node);
      if (record) {
        if (node.nodeValue === record.applied) return;
        this.records.delete(node);
        if (!this.pending.has(node)) this.translateNode(node);
        return;
      }
      if (this.pending.has(node)) return;
      if (node.nodeValue && node.nodeValue.trim()) this.translateNode(node);
    }

    scheduleScan(roots) {
      for (const node of roots) this.scanRoots.add(node);
      if (this.scanTimer || this.destroyed) return;
      this.scanTimer = setTimeout(() => {
        this.scanTimer = null;
        const list = Array.from(this.scanRoots);
        this.scanRoots.clear();
        if (this.mode === 'en' || !list.length) return;
        if (list.length > 40 || list.indexOf(document.body) >= 0) {
          this.scan(document.body);
          return;
        }
        for (const root of list) {
          if (root.isConnected) this.scan(root);
        }
      }, 120);
    }

    stats() {
      return {
        mode: this.mode,
        records: this.records.size,
        pending: this.pending.size,
        queued: this.queued.size,
        failed: this.failed.size
      };
    }
  }

  const api = { Engine, splitWhitespace, isProse };
  root.GHZB_ENGINE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
