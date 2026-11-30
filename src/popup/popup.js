(function () {
  'use strict';

  const S = globalThis.GHZB_SETTINGS;
  const buttons = Array.from(document.querySelectorAll('.mode-switch button'));
  const engineName = document.getElementById('engine-name');
  const engineDesc = document.getElementById('engine-desc');
  const contentSwitch = document.getElementById('translate-content');

  const PROVIDERS = {
    offline: ['离线词典', '界面术语精准翻译，零联网'],
    google: ['Google 翻译', '免费接口，需要能访问 Google'],
    deepl: ['DeepL', '高质量机器翻译'],
    azure: ['Azure 翻译', '微软机器翻译'],
    openai: ['AI 翻译', 'OpenAI 兼容接口 / DeepSeek']
  };

  function paint(mode) {
    for (const button of buttons) {
      button.setAttribute('aria-pressed', button.dataset.mode === mode ? 'true' : 'false');
    }
  }

  async function setMode(mode) {
    paint(mode);
    try {
      await S.setMode(mode);
    } catch (err) {
      /* 忽略 */
    }
  }

  async function init() {
    let settings;
    try {
      settings = await S.load();
    } catch (err) {
      settings = S.normalize(null);
    }

    paint(settings.mode);
    const info = PROVIDERS[settings.provider] || [settings.provider, ''];
    engineName.textContent = info[0];
    engineDesc.textContent = info[1];
    contentSwitch.checked = settings.translateContent;

    for (const button of buttons) {
      button.addEventListener('click', () => setMode(button.dataset.mode));
    }

    contentSwitch.addEventListener('change', async () => {
      try {
        await S.save({ translateContent: contentSwitch.checked });
      } catch (err) {
        contentSwitch.checked = !contentSwitch.checked;
      }
    });

    document.getElementById('open-settings').addEventListener('click', () => {
      chrome.runtime.openOptionsPage();
      window.close();
    });
  }

  init();
})();
