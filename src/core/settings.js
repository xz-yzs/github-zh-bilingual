/**
 * 共享设置层：内容脚本、弹出页、选项页共用。
 * 非敏感设置存 chrome.storage.sync；各引擎的 API Key 只存 chrome.storage.local。
 */
(function (root) {
  'use strict';

  const SYNC_KEY = 'ghzb:settings';
  const LOCAL_KEY = 'ghzb:local';
  const MODES = ['en', 'zh', 'bi'];
  const PROVIDERS = ['offline', 'google', 'deepl', 'azure', 'openai'];
  const SECRET_PROVIDERS = ['deepl', 'azure', 'openai'];

  const DEFAULTS = {
    mode: 'zh',
    provider: 'offline',
    translateContent: true,
    targetLang: 'zh-CN',
    openaiBaseUrl: 'https://api.openai.com/v1',
    openaiModel: 'gpt-4o-mini',
    deeplPlan: 'free',
    azureRegion: ''
  };

  function normalizeMode(mode) {
    return MODES.indexOf(mode) >= 0 ? mode : DEFAULTS.mode;
  }

  function normalizeProvider(provider) {
    return PROVIDERS.indexOf(provider) >= 0 ? provider : DEFAULTS.provider;
  }

  function normalizeKeys(raw) {
    const input = raw && typeof raw === 'object' ? raw : {};
    return {
      deepl: String(input.deepl || '').trim(),
      azure: String(input.azure || '').trim(),
      openai: String(input.openai || '').trim()
    };
  }

  function normalize(input) {
    const s = input || {};
    const provider = normalizeProvider(s.provider);
    const keys = normalizeKeys(s.keys);

    // 兼容旧版本单一 apiKey 字段。
    const legacyKey = String(s.apiKey || '').trim();
    if (legacyKey && SECRET_PROVIDERS.indexOf(provider) >= 0 && !keys[provider]) {
      keys[provider] = legacyKey;
    }

    return {
      mode: normalizeMode(s.mode),
      provider,
      translateContent: s.translateContent !== false,
      targetLang: 'zh-CN',
      openaiBaseUrl: String(s.openaiBaseUrl || DEFAULTS.openaiBaseUrl).replace(/\/+$/, ''),
      openaiModel: String(s.openaiModel || DEFAULTS.openaiModel).trim(),
      deeplPlan: s.deeplPlan === 'pro' ? 'pro' : 'free',
      azureRegion: String(s.azureRegion || '').trim(),
      keys,
      apiKey: SECRET_PROVIDERS.indexOf(provider) >= 0 ? keys[provider] : ''
    };
  }

  function hasChromeStorage() {
    return typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync;
  }

  async function load() {
    if (!hasChromeStorage()) return normalize(null);
    const sync = await chrome.storage.sync.get(SYNC_KEY);
    const local = await chrome.storage.local.get(LOCAL_KEY);
    const merged = Object.assign({}, DEFAULTS, sync[SYNC_KEY] || {}, local[LOCAL_KEY] || {});
    return normalize(merged);
  }

  async function save(patch) {
    const current = await load();
    const next = normalize(Object.assign({}, current, patch));
    if (!hasChromeStorage()) return next;

    const syncPart = {
      mode: next.mode,
      provider: next.provider,
      translateContent: next.translateContent,
      targetLang: next.targetLang,
      openaiBaseUrl: next.openaiBaseUrl,
      openaiModel: next.openaiModel,
      deeplPlan: next.deeplPlan,
      azureRegion: next.azureRegion
    };
    await chrome.storage.sync.set({ [SYNC_KEY]: syncPart });
    await chrome.storage.local.set({ [LOCAL_KEY]: { keys: next.keys } });
    return next;
  }

  async function setMode(mode) {
    const next = normalizeMode(mode);
    if (!hasChromeStorage()) return next;
    const sync = await chrome.storage.sync.get(SYNC_KEY);
    const current = Object.assign({}, DEFAULTS, sync[SYNC_KEY] || {});
    await chrome.storage.sync.set({ [SYNC_KEY]: Object.assign({}, current, { mode: next }) });
    return next;
  }

  function nextMode(mode) {
    const i = MODES.indexOf(normalizeMode(mode));
    return MODES[(i + 1) % MODES.length];
  }

  const api = {
    SYNC_KEY,
    LOCAL_KEY,
    MODES,
    PROVIDERS,
    DEFAULTS,
    normalize,
    normalizeMode,
    normalizeProvider,
    normalizeKeys,
    nextMode,
    load,
    save,
    setMode
  };

  root.GHZB_SETTINGS = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
