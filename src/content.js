/**
 * 内容脚本：加载设置、注入悬浮切换器、驱动翻译引擎。
 */
(function () {
  'use strict';

  const S = globalThis.GHZB_SETTINGS;
  if (!S || !globalThis.GHZB_ENGINE) return;

  const PROVIDER_LABEL = {
    offline: '离线词典',
    google: 'Google 翻译',
    deepl: 'DeepL',
    azure: 'Azure 翻译',
    openai: 'AI 翻译'
  };

  const MODE_LABEL = { en: '原文', zh: '中文', bi: '对照' };

  const SHADOW_CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .pill {
      display: flex;
      align-items: center;
      gap: 2px;
      height: 40px;
      padding: 4px 6px 4px 4px;
      background: rgba(13, 17, 23, 0.94);
      border: 1px solid #30363d;
      border-radius: 999px;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35), 0 1px 0 rgba(255, 255, 255, 0.06) inset;
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif;
      color: #e6edf3;
      user-select: none;
    }
    .brand {
      position: relative;
      width: 32px;
      height: 32px;
      flex: 0 0 32px;
      display: grid;
      place-items: center;
      border: 0;
      border-radius: 50%;
      background: linear-gradient(135deg, #388bfd 0%, #1f6feb 55%, #1158c7 100%);
      color: #fff;
      font-size: 14px;
      font-weight: 700;
      letter-spacing: 0;
      cursor: default;
      box-shadow: 0 1px 0 rgba(255, 255, 255, 0.25) inset;
    }
    .brand span { transform: translateY(-0.5px); }
    .dot {
      position: absolute;
      right: -1px;
      bottom: -1px;
      width: 9px;
      height: 9px;
      border-radius: 50%;
      border: 2px solid #0d1117;
      background: #3fb950;
      transition: background 0.2s ease;
    }
    .dot[data-state="loading"] { background: #58a6ff; animation: ghzb-pulse 1s ease-in-out infinite; }
    .dot[data-state="ready"] { background: #3fb950; }
    .dot[data-state="error"] { background: #d29922; }
    .dot[data-state="idle"] { background: #6e7681; }
    @keyframes ghzb-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.35; } }
    .modes { display: flex; align-items: center; gap: 1px; }
    .mode {
      height: 30px;
      padding: 0 11px;
      border: 0;
      border-radius: 999px;
      background: transparent;
      color: #8b949e;
      font-size: 12px;
      font-weight: 500;
      line-height: 30px;
      cursor: pointer;
      transition: background 0.15s ease, color 0.15s ease;
      font-family: inherit;
      white-space: nowrap;
    }
    .mode:hover { background: #21262d; color: #e6edf3; }
    .mode[aria-pressed="true"] {
      background: #1f6feb;
      color: #fff;
      font-weight: 600;
      box-shadow: 0 0 0 1px rgba(56, 139, 253, 0.4) inset;
    }
    .mode:focus-visible, .gear:focus-visible {
      outline: 2px solid #58a6ff;
      outline-offset: 2px;
    }
    .divider { width: 1px; height: 18px; margin: 0 3px; background: #30363d; }
    .gear {
      width: 30px;
      height: 30px;
      flex: 0 0 30px;
      display: grid;
      place-items: center;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: #8b949e;
      cursor: pointer;
    }
    .gear:hover { background: #21262d; color: #e6edf3; }
    .gear svg { width: 16px; height: 16px; display: block; }
    @media (max-width: 480px) {
      .pill { height: 36px; padding: 3px 4px 3px 3px; }
      .brand { width: 28px; height: 28px; flex-basis: 28px; font-size: 12px; }
      .mode { height: 28px; padding: 0 8px; font-size: 11px; line-height: 28px; }
      .gear { width: 28px; height: 28px; flex-basis: 28px; }
    }
    @media (prefers-reduced-motion: reduce) {
      .dot[data-state="loading"] { animation: none; }
    }
  `;

  let settings = null;
  let engine = null;
  let ui = null;

  function providerLabel(provider) {
    return PROVIDER_LABEL[provider] || provider;
  }

  function makeButton(label, className) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = className;
    el.textContent = label;
    return el;
  }

  function createToolbar() {
    const host = document.createElement('div');
    host.id = 'ghzb-host';
    const shadow = host.attachShadow({ mode: 'open' });

    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(SHADOW_CSS);
      shadow.adoptedStyleSheets = [sheet];
    } catch (err) {
      const style = document.createElement('style');
      style.textContent = SHADOW_CSS;
      shadow.appendChild(style);
    }

    const pill = document.createElement('div');
    pill.className = 'pill';
    pill.setAttribute('role', 'group');
    pill.setAttribute('aria-label', 'GitHub 中英助手：显示模式');

    const brand = document.createElement('div');
    brand.className = 'brand';
    brand.setAttribute('aria-hidden', 'true');
    const brandText = document.createElement('span');
    brandText.textContent = '中';
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.dataset.state = 'idle';
    brand.appendChild(brandText);
    brand.appendChild(dot);

    const modes = document.createElement('div');
    modes.className = 'modes';
    const buttons = {};
    for (const mode of ['en', 'zh', 'bi']) {
      const btn = makeButton(MODE_LABEL[mode], 'mode');
      btn.dataset.mode = mode;
      btn.setAttribute('aria-pressed', 'false');
      btn.title = mode === 'en' ? '显示英文原文' : mode === 'zh' ? '显示中文翻译' : '中英对照显示';
      btn.addEventListener('click', () => setMode(mode));
      modes.appendChild(btn);
      buttons[mode] = btn;
    }

    const divider = document.createElement('div');
    divider.className = 'divider';

    const gear = document.createElement('button');
    gear.type = 'button';
    gear.className = 'gear';
    gear.title = '打开设置';
    gear.setAttribute('aria-label', '打开 GitHub 中英助手设置');
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const gearIcon = document.createElementNS(SVG_NS, 'svg');
    gearIcon.setAttribute('viewBox', '0 0 16 16');
    gearIcon.setAttribute('fill', 'currentColor');
    gearIcon.setAttribute('aria-hidden', 'true');
    const gearPath = document.createElementNS(SVG_NS, 'path');
    gearPath.setAttribute(
      'd',
      'M8 0a1 1 0 0 1 .97.757l.163.75a6.002 6.002 0 0 1 1.276.737l.71-.294a1 1 0 0 1 1.244.348l1 1.5a1 1 0 0 1-.126 1.248l-.52.52c.12.422.2.86.238 1.31l.621.37a1 1 0 0 1 .499.863v1.5a1 1 0 0 1-.499.863l-.62.37a6.02 6.02 0 0 1-.24 1.31l.521.52a1 1 0 0 1 .126 1.248l-1 1.5a1 1 0 0 1-1.244.348l-.71-.294a6.002 6.002 0 0 1-1.276.737l-.163.75A1 1 0 0 1 8 16H7a1 1 0 0 1-.97-.757l-.163-.75a6.002 6.002 0 0 1-1.276-.737l-.71.294a1 1 0 0 1-1.244-.348l-1-1.5a1 1 0 0 1 .126-1.248l.52-.52a6.02 6.02 0 0 1-.238-1.31l-.621-.37A1 1 0 0 1 1 7.891v-1.5a1 1 0 0 1 .499-.863l.62-.37a6.02 6.02 0 0 1 .24-1.31l-.521-.52A1 1 0 0 1 1.712 2.08l1-1.5a1 1 0 0 1 1.244-.348l.71.294A6.002 6.002 0 0 1 5.867.789l.163-.75A1 1 0 0 1 7 0h1Zm.5 5.25a2.75 2.75 0 1 0 0 5.5 2.75 2.75 0 0 0 0-5.5Z'
    );
    gearIcon.appendChild(gearPath);
    gear.appendChild(gearIcon);
    gear.addEventListener('click', () => {
      try {
        chrome.runtime.openOptionsPage();
      } catch (err) {
        /* 忽略 */
      }
    });

    pill.appendChild(brand);
    pill.appendChild(modes);
    pill.appendChild(divider);
    pill.appendChild(gear);
    shadow.appendChild(pill);
    (document.documentElement || document.body).appendChild(host);

    return { host, shadow, buttons, dot, brand };
  }

  function setStatus(state, message) {
    if (!ui) return;
    ui.dot.dataset.state = state;
    const provider = providerLabel(settings.provider);
    let title = 'GitHub 中英助手 · 快捷键 Alt+Shift+Z';
    if (state === 'loading') title = '正在机器翻译…';
    else if (state === 'error') title = '机器翻译失败：' + (message || '未知错误') + '（已保留英文原文）';
    else if (state === 'ready') title = provider + ' · 机器翻译已完成';
    else if (settings.provider === 'offline') title = '离线词典 · 界面术语精准翻译（可在设置中启用机器翻译）';
    else title = provider + ' · 就绪';
    ui.dot.title = title;
    ui.brand.title = title;
  }

  function updateModeButtons(mode) {
    if (!ui) return;
    for (const key of Object.keys(ui.buttons)) {
      ui.buttons[key].setAttribute('aria-pressed', key === mode ? 'true' : 'false');
    }
  }

  async function setMode(mode) {
    if (!settings) return;
    settings = Object.assign({}, settings, { mode: S.normalizeMode(mode) });
    updateModeButtons(settings.mode);
    if (engine) engine.applyMode(settings.mode);
    setStatus(settings.provider === 'offline' ? 'idle' : 'ready');
    try {
      await S.setMode(settings.mode);
    } catch (err) {
      /* 忽略存储失败，界面仍然生效 */
    }
  }

  function requestTranslations(texts) {
    return new Promise((resolve, reject) => {
      try {
        chrome.runtime.sendMessage({ type: 'ghzb:translate', texts }, (response) => {
          const error = chrome.runtime.lastError;
          if (error) {
            reject(new Error(error.message));
            return;
          }
          if (!response) {
            reject(new Error('后台服务未响应'));
            return;
          }
          if (!response.ok) {
            reject(new Error(response.error || '翻译失败'));
            return;
          }
          resolve(Array.isArray(response.translations) ? response.translations : []);
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  function attachNavigationHooks() {
    const refresh = () => {
      if (!engine) return;
      setTimeout(() => {
        if (!ui.host.isConnected && document.documentElement) {
          document.documentElement.appendChild(ui.host);
        }
        engine.refresh();
      }, 260);
    };
    for (const event of ['turbo:load', 'turbo:render', 'pjax:end']) {
      document.addEventListener(event, refresh);
    }
    window.addEventListener('popstate', refresh);
  }

  async function init() {
    try {
      settings = await S.load();
    } catch (err) {
      settings = S.normalize(null);
    }

    ui = createToolbar();
    updateModeButtons(settings.mode);

    engine = new globalThis.GHZB_ENGINE.Engine({
      getSettings: () => settings,
      requestTranslations,
      onStatus: (status) => setStatus(status.state, status.message)
    });
    engine.start();

    setStatus(settings.provider === 'offline' ? 'idle' : 'ready');
    attachNavigationHooks();

    try {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'sync' && area !== 'local') return;
        if (!changes[S.SYNC_KEY] && !changes[S.LOCAL_KEY]) return;
        S.load().then((next) => {
          settings = next;
          updateModeButtons(next.mode);
          engine.updateSettings(next);
          setStatus(next.provider === 'offline' ? 'idle' : 'ready');
        });
      });
    } catch (err) {
      /* 忽略 */
    }

    try {
      chrome.runtime.onMessage.addListener((message) => {
        if (message && message.type === 'ghzb:mode') setMode(message.mode);
      });
    } catch (err) {
      /* 忽略 */
    }
  }

  init();
})();
