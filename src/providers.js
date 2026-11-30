/**
 * 机器翻译服务商适配层（运行在后台 Service Worker 中）。
 * 统一接口：translate(settings, texts) -> Promise<string[]>
 */
(function (root) {
  'use strict';

  const TIMEOUT_MS = 30000;

  function httpError(status, service) {
    if (status === 401 || status === 403) {
      return new Error(service + ' 密钥无效或权限不足（HTTP ' + status + '）');
    }
    if (status === 429) return new Error(service + ' 请求过于频繁，请稍后再试（HTTP 429）');
    if (status >= 500) return new Error(service + ' 服务暂时不可用（HTTP ' + status + '）');
    return new Error(service + ' 请求失败（HTTP ' + status + '）');
  }

  async function fetchWithTimeout(url, options, service) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      return await fetch(url, Object.assign({}, options, { signal: controller.signal }));
    } catch (err) {
      if (err && err.name === 'AbortError') throw new Error(service + ' 请求超时');
      throw new Error(service + ' 网络请求失败：' + ((err && err.message) || '未知错误'));
    } finally {
      clearTimeout(timer);
    }
  }

  function splitLong(text, limit) {
    if (text.length <= limit) return [text];
    const chunks = [];
    let rest = text;
    while (rest.length > limit) {
      let cut = -1;
      for (const mark of ['。', '！', '？', '\n', '. ', '! ', '? ', '; ', '；']) {
        const at = rest.lastIndexOf(mark, limit);
        if (at > limit * 0.4) {
          cut = at + mark.length;
          break;
        }
      }
      if (cut <= 0) cut = rest.lastIndexOf(' ', limit);
      if (cut <= 0) cut = limit;
      chunks.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    if (rest) chunks.push(rest);
    return chunks;
  }

  async function googleTranslate(settings, texts) {
    const out = [];
    for (const text of texts) {
      const pieces = splitLong(text, 1400);
      const translated = [];
      for (const piece of pieces) {
        const url =
          'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=' +
          encodeURIComponent(settings.targetLang || 'zh-CN') +
          '&dt=t&q=' +
          encodeURIComponent(piece);
        const res = await fetchWithTimeout(url, { method: 'GET' }, 'Google 翻译');
        if (!res.ok) throw httpError(res.status, 'Google 翻译');
        const data = await res.json();
        const segments = Array.isArray(data) && Array.isArray(data[0]) ? data[0] : [];
        translated.push(segments.map((seg) => (seg && seg[0]) || '').join(''));
        await new Promise((resolve) => setTimeout(resolve, 120));
      }
      out.push(translated.join('').trim());
    }
    return out;
  }

  async function deeplTranslate(settings, texts) {
    if (!settings.apiKey) throw new Error('请先在设置中填写 DeepL API Key');
    const endpoint =
      settings.deeplPlan === 'pro'
        ? 'https://api.deepl.com/v2/translate'
        : 'https://api-free.deepl.com/v2/translate';
    const params = new URLSearchParams();
    params.set('auth_key', settings.apiKey);
    params.set('source_lang', 'EN');
    params.set('target_lang', 'ZH');
    for (const text of texts) params.append('text', text);
    const res = await fetchWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString()
      },
      'DeepL'
    );
    if (!res.ok) throw httpError(res.status, 'DeepL');
    const data = await res.json();
    if (!data || !Array.isArray(data.translations)) throw new Error('DeepL 返回了无法识别的数据');
    return data.translations.map((item) => String((item && item.text) || '').trim());
  }

  async function azureTranslate(settings, texts) {
    if (!settings.apiKey) throw new Error('请先在设置中填写 Azure 翻译密钥');
    const headers = {
      'Content-Type': 'application/json',
      'Ocp-Apim-Subscription-Key': settings.apiKey
    };
    if (settings.azureRegion) headers['Ocp-Apim-Subscription-Region'] = settings.azureRegion;
    const url =
      'https://api.cognitive.microsofttranslator.com/translate?api-version=3.0&from=en&to=zh-Hans';
    const res = await fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(texts.map((text) => ({ Text: text })))
      },
      'Azure 翻译'
    );
    if (!res.ok) throw httpError(res.status, 'Azure 翻译');
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error('Azure 翻译返回了无法识别的数据');
    return data.map((item) => {
      const first = item && Array.isArray(item.translations) ? item.translations[0] : null;
      return String((first && first.text) || '').trim();
    });
  }

  const OPENAI_SYSTEM_PROMPT = [
    '你是专业的软件界面与技术文档翻译。',
    '把用户给出的 JSON 字符串数组中的每条英文翻译成简体中文。',
    '要求：忠实原意，术语统一（repository=仓库，pull request=拉取请求，issue=议题，commit=提交，branch=分支），',
    '保留 Markdown 语法、代码、链接、@提及、URL、变量名和数字不变；不要添加解释。',
    '只输出一个与输入等长的 JSON 字符串数组。'
  ].join('');

  function parseJsonArray(content) {
    const text = String(content || '').trim();
    try {
      const direct = JSON.parse(text);
      if (Array.isArray(direct)) return direct;
    } catch (err) {
      /* 继续尝试截取 */
    }
    const start = text.indexOf('[');
    const end = text.lastIndexOf(']');
    if (start >= 0 && end > start) {
      try {
        const parsed = JSON.parse(text.slice(start, end + 1));
        if (Array.isArray(parsed)) return parsed;
      } catch (err) {
        /* 忽略 */
      }
    }
    return null;
  }

  async function openaiTranslate(settings, texts) {
    if (!settings.apiKey) throw new Error('请先在设置中填写 API Key');
    const base = String(settings.openaiBaseUrl || '').replace(/\/+$/, '');
    if (!base) throw new Error('请先在设置中填写接口地址');
    const url = base + '/chat/completions';
    const body = {
      model: settings.openaiModel || 'gpt-4o-mini',
      temperature: 0,
      messages: [
        { role: 'system', content: OPENAI_SYSTEM_PROMPT },
        { role: 'user', content: JSON.stringify(texts) }
      ]
    };
    const res = await fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + settings.apiKey
        },
        body: JSON.stringify(body)
      },
      'AI 翻译'
    );
    if (!res.ok) throw httpError(res.status, 'AI 翻译');
    const data = await res.json();
    const content =
      data && data.choices && data.choices[0] && data.choices[0].message
        ? data.choices[0].message.content
        : '';
    const parsed = parseJsonArray(content);
    if (!parsed) throw new Error('AI 翻译返回格式异常，请更换模型后重试');
    return texts.map((text, index) => String(parsed[index] || '').trim() || text);
  }

  const providers = {
    google: { label: 'Google 翻译', translate: googleTranslate },
    deepl: { label: 'DeepL', translate: deeplTranslate },
    azure: { label: 'Azure 翻译', translate: azureTranslate },
    openai: { label: 'AI 翻译', translate: openaiTranslate }
  };

  root.GHZB_PROVIDERS = providers;
  if (typeof module !== 'undefined' && module.exports) module.exports = providers;
})(typeof globalThis !== 'undefined' ? globalThis : this);
