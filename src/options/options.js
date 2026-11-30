(function () {
  'use strict';

  const S = globalThis.GHZB_SETTINGS;
  const $ = (id) => document.getElementById(id);

  const providerEl = $('provider');
  const modeCards = Array.from(document.querySelectorAll('.mode-card'));
  const keyInputs = {
    deepl: $('api-key-deepl'),
    azure: $('api-key-azure'),
    openai: $('api-key-openai')
  };
  const fieldPanels = {
    google: $('fields-google'),
    deepl: $('fields-deepl'),
    azure: $('fields-azure'),
    openai: $('fields-openai')
  };

  let settings = null;
  let busy = false;

  function setStatus(text, kind) {
    const el = $('status');
    el.textContent = text || '';
    if (kind) el.dataset.kind = kind;
    else delete el.dataset.kind;
  }

  function send(message) {
    return new Promise((resolve, reject) => {
      try {
        chrome.runtime.sendMessage(message, (response) => {
          const error = chrome.runtime.lastError;
          if (error) reject(new Error(error.message));
          else resolve(response);
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  function updateFieldPanels() {
    const provider = providerEl.value;
    for (const key of Object.keys(fieldPanels)) {
      fieldPanels[key].hidden = key !== provider;
    }
  }

  function updateModeCards() {
    const active = document.querySelector('input[name="mode"]:checked');
    const mode = active ? active.value : 'zh';
    for (const card of modeCards) {
      card.dataset.active = card.dataset.mode === mode ? 'true' : 'false';
    }
  }

  function render(next) {
    settings = next;
    const selected = document.querySelector('input[name="mode"][value="' + next.mode + '"]');
    if (selected) selected.checked = true;
    updateModeCards();

    providerEl.value = next.provider;
    $('translate-content').checked = next.translateContent;
    $('deepl-plan').value = next.deeplPlan;
    $('azure-region').value = next.azureRegion;
    $('openai-base').value = next.openaiBaseUrl;
    $('openai-model').value = next.openaiModel;

    keyInputs.deepl.value = next.keys.deepl;
    keyInputs.azure.value = next.keys.azure;
    keyInputs.openai.value = next.keys.openai;
    updateFieldPanels();
  }

  function collect() {
    const provider = providerEl.value;
    const modeInput = document.querySelector('input[name="mode"]:checked');
    const keys = {
      deepl: keyInputs.deepl.value.trim(),
      azure: keyInputs.azure.value.trim(),
      openai: keyInputs.openai.value.trim()
    };
    const apiKey = keys[provider] || '';

    return {
      mode: modeInput ? modeInput.value : 'zh',
      provider,
      translateContent: $('translate-content').checked,
      keys,
      apiKey,
      deeplPlan: $('deepl-plan').value,
      azureRegion: $('azure-region').value.trim(),
      openaiBaseUrl: $('openai-base').value.trim(),
      openaiModel: $('openai-model').value.trim()
    };
  }

  function validate(next) {
    if (next.provider === 'offline' || next.provider === 'google') return null;
    if (!next.apiKey) {
      const names = { deepl: 'DeepL', azure: 'Azure 翻译', openai: 'AI 翻译' };
      return '请填写 ' + (names[next.provider] || '') + ' 的 API Key';
    }
    if (next.provider === 'openai') {
      let parsed = null;
      try {
        parsed = new URL(next.openaiBaseUrl);
      } catch (err) {
        parsed = null;
      }
      if (!parsed || (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')) {
        return '接口地址格式不正确，例如 https://api.openai.com/v1';
      }
      if (!next.openaiModel) return '请填写模型名称，例如 gpt-4o-mini';
    }
    return null;
  }

  async function requestOriginPermission(baseUrl) {
    let origin;
    try {
      origin = new URL(baseUrl).origin + '/*';
    } catch (err) {
      return false;
    }
    try {
      const granted = await chrome.permissions.contains({ origins: [origin] });
      if (granted) return true;
      return await chrome.permissions.request({ origins: [origin] });
    } catch (err) {
      return false;
    }
  }

  async function handleSave() {
    if (busy) return;
    const next = collect();
    const error = validate(next);
    if (error) {
      setStatus(error, 'error');
      return;
    }

    busy = true;
    $('save').disabled = true;
    try {
      if (next.provider === 'openai') {
        const granted = await requestOriginPermission(next.openaiBaseUrl);
        if (!granted) {
          setStatus('未授予访问该接口地址的权限，保存后机器翻译可能失败', 'error');
        }
      }
      const saved = await S.save(next);
      render(saved);
      setStatus('设置已保存，GitHub 页面会立即生效', 'ok');
    } catch (err) {
      setStatus('保存失败：' + ((err && err.message) || err), 'error');
    } finally {
      busy = false;
      $('save').disabled = false;
    }
  }

  async function handleTest() {
    if (busy) return;
    const next = collect();
    if (next.provider === 'offline') {
      setStatus('离线词典不联网，无需测试；界面术语会直接翻译', 'ok');
      return;
    }
    const error = validate(next);
    if (error) {
      setStatus(error, 'error');
      return;
    }

    busy = true;
    $('test').disabled = true;
    setStatus('正在测试连接…');
    try {
      if (next.provider === 'openai') {
        await requestOriginPermission(next.openaiBaseUrl);
      }
      const response = await send({ type: 'ghzb:test', settings: next });
      if (response && response.ok) {
        setStatus('连接成功，示例译文：' + (response.sample || '（空）'), 'ok');
      } else {
        setStatus('连接失败：' + ((response && response.error) || '未知错误'), 'error');
      }
    } catch (err) {
      setStatus('连接失败：' + ((err && err.message) || err), 'error');
    } finally {
      busy = false;
      $('test').disabled = false;
    }
  }

  async function refreshCacheInfo() {
    try {
      const response = await send({ type: 'ghzb:cache-size' });
      const size = response && typeof response.size === 'number' ? response.size : 0;
      $('cache-info').textContent = size ? '已缓存 ' + size + ' 条译文' : '暂无缓存';
    } catch (err) {
      $('cache-info').textContent = '缓存在本机浏览器中';
    }
  }

  async function handleClearCache() {
    $('clear-cache').disabled = true;
    try {
      await send({ type: 'ghzb:clear-cache' });
      $('cache-info').textContent = '缓存已清除';
      setStatus('翻译缓存已清除', 'ok');
    } catch (err) {
      setStatus('清除失败：' + ((err && err.message) || err), 'error');
    } finally {
      $('clear-cache').disabled = false;
    }
  }

  function wire() {
    providerEl.addEventListener('change', () => {
      updateFieldPanels();
      setStatus('');
    });

    for (const card of modeCards) {
      const input = card.querySelector('input');
      input.addEventListener('change', updateModeCards);
    }

    document.querySelectorAll('[data-toggle]').forEach((button) => {
      button.addEventListener('click', () => {
        const input = $(button.dataset.toggle);
        const reveal = input.type === 'password';
        input.type = reveal ? 'text' : 'password';
        button.textContent = reveal ? '隐藏' : '显示';
      });
    });

    $('save').addEventListener('click', handleSave);
    $('test').addEventListener('click', handleTest);
    $('clear-cache').addEventListener('click', handleClearCache);

    document.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key === 's') {
        event.preventDefault();
        handleSave();
      }
    });
  }

  async function init() {
    try {
      render(await S.load());
    } catch (err) {
      render(S.normalize(null));
    }
    wire();
    refreshCacheInfo();
  }

  init();
})();
