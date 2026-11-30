/**
 * 后台 Service Worker：翻译服务商调用、缓存、快捷键。
 */
importScripts('core/settings.js', 'providers.js');

const CACHE_KEY = 'ghzb:cache';
const CACHE_LIMIT = 4000;
const BATCH_LIMIT = 40;

let memoryCache = null;
let saveTimer = null;

function hashText(text) {
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  }
  return (hash >>> 0).toString(36);
}

function cacheKey(provider, target, text) {
  return provider + '|' + target + '|' + hashText(text) + '|' + text.length;
}

async function loadCache() {
  if (memoryCache) return memoryCache;
  try {
    const data = await chrome.storage.local.get(CACHE_KEY);
    memoryCache = data[CACHE_KEY] && typeof data[CACHE_KEY] === 'object' ? data[CACHE_KEY] : {};
  } catch (err) {
    memoryCache = {};
  }
  return memoryCache;
}

function scheduleCacheSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(async () => {
    saveTimer = null;
    const cache = memoryCache || {};
    const keys = Object.keys(cache);
    if (keys.length > CACHE_LIMIT) {
      keys
        .sort((a, b) => (cache[a].t || 0) - (cache[b].t || 0))
        .slice(0, keys.length - CACHE_LIMIT)
        .forEach((key) => delete cache[key]);
    }
    try {
      await chrome.storage.local.set({ [CACHE_KEY]: cache });
    } catch (err) {
      /* 存储失败不影响本次翻译 */
    }
  }, 700);
}

async function translateTexts(settings, input) {
  const texts = (Array.isArray(input) ? input : [])
    .filter((text) => typeof text === 'string')
    .map((text) => text.trim())
    .filter(Boolean)
    .slice(0, 80);
  if (!texts.length) return [];

  const provider = GHZB_PROVIDERS[settings.provider];
  if (!provider) throw new Error('未选择可用的翻译引擎');
  if (settings.provider === 'offline') throw new Error('当前为离线词典，未启用机器翻译');

  const target = settings.targetLang || 'zh-CN';
  const cache = await loadCache();
  const keys = texts.map((text) => cacheKey(settings.provider, target, text));
  const result = new Array(texts.length).fill('');
  const missing = [];
  const missingIndex = [];

  texts.forEach((text, index) => {
    const hit = cache[keys[index]];
    if (hit && hit.v) result[index] = hit.v;
    else {
      missing.push(text);
      missingIndex.push(index);
    }
  });

  for (let start = 0; start < missing.length; start += BATCH_LIMIT) {
    const chunk = missing.slice(start, start + BATCH_LIMIT);
    const translated = await provider.translate(settings, chunk);
    if (!Array.isArray(translated)) throw new Error('翻译服务返回了无法识别的数据');
    const now = Date.now();
    for (let i = 0; i < chunk.length; i += 1) {
      const index = missingIndex[start + i];
      const value = String(translated[i] || '').trim();
      if (!value) continue;
      result[index] = value;
      if (value !== chunk[i]) cache[keys[index]] = { v: value, t: now };
    }
  }

  scheduleCacheSave();
  return result;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== 'object') return undefined;

  if (message.type === 'ghzb:translate') {
    GHZB_SETTINGS.load()
      .then((settings) => translateTexts(settings, message.texts))
      .then((translations) => sendResponse({ ok: true, translations }))
      .catch((err) => sendResponse({ ok: false, error: (err && err.message) || String(err) }));
    return true;
  }

  if (message.type === 'ghzb:test') {
    const settings = GHZB_SETTINGS.normalize(message.settings || {});
    if (settings.provider === 'offline') {
      sendResponse({ ok: false, error: '离线词典不联网，无需测试' });
      return false;
    }
    const provider = GHZB_PROVIDERS[settings.provider];
    if (!provider) {
      sendResponse({ ok: false, error: '未知的翻译引擎' });
      return false;
    }
    provider
      .translate(settings, ['Hello world, this is a translation test.'])
      .then((result) =>
        sendResponse({ ok: true, sample: result && result[0] ? result[0] : '' })
      )
      .catch((err) => sendResponse({ ok: false, error: (err && err.message) || String(err) }));
    return true;
  }

  if (message.type === 'ghzb:clear-cache') {
    memoryCache = {};
    chrome.storage.local
      .remove(CACHE_KEY)
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  if (message.type === 'ghzb:cache-size') {
    loadCache()
      .then((cache) => sendResponse({ ok: true, size: Object.keys(cache).length }))
      .catch(() => sendResponse({ ok: true, size: 0 }));
    return true;
  }

  return undefined;
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'cycle-mode') return;
  try {
    const settings = await GHZB_SETTINGS.load();
    const mode = GHZB_SETTINGS.nextMode(settings.mode);
    await GHZB_SETTINGS.setMode(mode);
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tabs && tabs[0] && tabs[0].id) {
      chrome.tabs.sendMessage(tabs[0].id, { type: 'ghzb:mode', mode }).catch(() => {});
    }
  } catch (err) {
    /* 忽略 */
  }
});

chrome.runtime.onInstalled.addListener(async () => {
  try {
    const data = await chrome.storage.sync.get(GHZB_SETTINGS.SYNC_KEY);
    if (!data[GHZB_SETTINGS.SYNC_KEY]) {
      await chrome.storage.sync.set({ [GHZB_SETTINGS.SYNC_KEY]: GHZB_SETTINGS.DEFAULTS });
    }
  } catch (err) {
    /* 忽略 */
  }
});
