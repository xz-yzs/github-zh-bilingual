const test = require('node:test');
const assert = require('node:assert/strict');

const S = require('../src/core/settings.js');

test('默认值', () => {
  const defaults = S.normalize(null);
  assert.equal(defaults.mode, 'zh');
  assert.equal(defaults.provider, 'offline');
  assert.equal(defaults.translateContent, true);
  assert.equal(defaults.apiKey, '');
  assert.deepEqual(defaults.keys, { deepl: '', azure: '', openai: '' });
});

test('非法模式与引擎回退到默认值', () => {
  const value = S.normalize({ mode: 'xx', provider: 'unknown' });
  assert.equal(value.mode, 'zh');
  assert.equal(value.provider, 'offline');
});

test('不同引擎的密钥分别保存，互不覆盖', () => {
  const value = S.normalize({
    provider: 'azure',
    keys: { deepl: 'deep', azure: 'azure-key', openai: 'sk' }
  });
  assert.equal(value.apiKey, 'azure-key');
  assert.equal(value.keys.deepl, 'deep');
  assert.equal(value.keys.openai, 'sk');

  const deepl = S.normalize({ provider: 'deepl', keys: value.keys });
  assert.equal(deepl.apiKey, 'deep');
});

test('兼容旧版单一 apiKey', () => {
  const value = S.normalize({ provider: 'openai', apiKey: 'sk-legacy' });
  assert.equal(value.apiKey, 'sk-legacy');
  assert.equal(value.keys.openai, 'sk-legacy');
});

test('离线与 Google 不需要密钥', () => {
  assert.equal(S.normalize({ provider: 'offline', keys: { deepl: 'x' } }).apiKey, '');
  assert.equal(S.normalize({ provider: 'google', keys: { deepl: 'x' } }).apiKey, '');
});

test('三档循环顺序', () => {
  assert.equal(S.nextMode('en'), 'zh');
  assert.equal(S.nextMode('zh'), 'bi');
  assert.equal(S.nextMode('bi'), 'en');
});

test('存储读写：sync 不含密钥，local 保存各引擎密钥', async () => {
  const data = { sync: {}, local: {} };
  global.chrome = {
    storage: {
      sync: {
        get: async (key) => ({ [key]: data.sync[key] }),
        set: async (patch) => Object.assign(data.sync, patch)
      },
      local: {
        get: async (key) => ({ [key]: data.local[key] }),
        set: async (patch) => Object.assign(data.local, patch)
      }
    }
  };

  try {
    await S.save({ provider: 'deepl', keys: { deepl: 'dk', azure: '', openai: '' } });
    let loaded = await S.load();
    assert.equal(loaded.provider, 'deepl');
    assert.equal(loaded.apiKey, 'dk');

    await S.save({ provider: 'openai', keys: { deepl: 'dk', azure: '', openai: 'sk' } });
    loaded = await S.load();
    assert.equal(loaded.provider, 'openai');
    assert.equal(loaded.apiKey, 'sk');
    assert.equal(loaded.keys.deepl, 'dk');

    const syncPart = data.sync[S.SYNC_KEY];
    const localPart = data.local[S.LOCAL_KEY];
    assert.equal(JSON.stringify(syncPart).indexOf('dk'), -1, '密钥不能写入 sync');
    assert.deepEqual(localPart.keys, { deepl: 'dk', azure: '', openai: 'sk' });
  } finally {
    delete global.chrome;
  }
});
