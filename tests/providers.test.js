const test = require('node:test');
const assert = require('node:assert/strict');

const providers = require('../src/providers.js');

function response(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data
  };
}

async function withFetch(handler, fn) {
  const original = global.fetch;
  global.fetch = handler;
  try {
    return await fn();
  } finally {
    global.fetch = original;
  }
}

const base = { provider: 'google', targetLang: 'zh-CN', apiKey: 'k', deeplPlan: 'free' };

test('Google：拼接分段译文', async () => {
  let requested = '';
  const out = await withFetch(
    async (url) => {
      requested = url;
      return response([[['你好，世界', 'Hello world', null, null]], null, 'en']);
    },
    () => providers.google.translate(base, ['Hello world'])
  );

  const parsed = new URL(requested);
  assert.equal(parsed.hostname, 'translate.googleapis.com');
  assert.equal(parsed.searchParams.get('q'), 'Hello world');
  assert.equal(parsed.searchParams.get('tl'), 'zh-CN');
  assert.deepEqual(out, ['你好，世界']);
});

test('Google：超长文本会分成多次请求并合并', async () => {
  let calls = 0;
  const long = 'Sentence. '.repeat(400);
  const out = await withFetch(
    async () => {
      calls += 1;
      return response([[['句子。', 'x', null, null]]]);
    },
    () => providers.google.translate(base, [long])
  );
  assert.ok(calls >= 2);
  assert.equal(out[0], '句子。'.repeat(calls));
});

test('DeepL：表单参数与返回解析', async () => {
  let body = null;
  let url = '';
  const out = await withFetch(
    async (target, options) => {
      url = target;
      body = new URLSearchParams(options.body);
      return response({ translations: [{ text: '你好' }, { text: '世界' }] });
    },
    () => providers.deepl.translate({ ...base, apiKey: 'dk' }, ['Hello', 'World'])
  );

  assert.match(url, /api-free\.deepl\.com/);
  assert.equal(body.get('auth_key'), 'dk');
  assert.equal(body.get('target_lang'), 'ZH');
  assert.deepEqual(body.getAll('text'), ['Hello', 'World']);
  assert.deepEqual(out, ['你好', '世界']);
});

test('DeepL Pro 使用付费域名', async () => {
  let url = '';
  await withFetch(
    async (target) => {
      url = target;
      return response({ translations: [{ text: '你好' }] });
    },
    () => providers.deepl.translate({ ...base, apiKey: 'dk', deeplPlan: 'pro' }, ['Hello'])
  );
  assert.match(url, /^https:\/\/api\.deepl\.com\//);
});

test('Azure：JSON 数组与区域头', async () => {
  let body = null;
  let headers = null;
  const out = await withFetch(
    async (url, options) => {
      body = JSON.parse(options.body);
      headers = options.headers;
      return response([{ translations: [{ text: '你好' }] }]);
    },
    () => providers.azure.translate({ ...base, apiKey: 'az', azureRegion: 'eastasia' }, ['Hello'])
  );

  assert.deepEqual(body, [{ Text: 'Hello' }]);
  assert.equal(headers['Ocp-Apim-Subscription-Key'], 'az');
  assert.equal(headers['Ocp-Apim-Subscription-Region'], 'eastasia');
  assert.deepEqual(out, ['你好']);
});

test('OpenAI 兼容：解析 JSON 数组', async () => {
  let body = null;
  const out = await withFetch(
    async (url, options) => {
      body = JSON.parse(options.body);
      return response({ choices: [{ message: { content: '["你好","世界"]' } }] });
    },
    () =>
      providers.openai.translate(
        { ...base, provider: 'openai', apiKey: 'sk', openaiBaseUrl: 'https://api.openai.com/v1', openaiModel: 'gpt-4o-mini' },
        ['Hello', 'World']
      )
  );

  assert.equal(body.model, 'gpt-4o-mini');
  assert.equal(body.temperature, 0);
  assert.deepEqual(out, ['你好', '世界']);
});

test('OpenAI 兼容：兼容 ```json 代码块包裹的输出', async () => {
  const out = await withFetch(
    async () =>
      response({ choices: [{ message: { content: '```json\n["你好"]\n```' } }] }),
    () =>
      providers.openai.translate(
        { ...base, provider: 'openai', apiKey: 'sk', openaiBaseUrl: 'https://api.deepseek.com', openaiModel: 'deepseek-chat' },
        ['Hello']
      )
  );
  assert.deepEqual(out, ['你好']);
});

test('鉴权失败给出可读错误', async () => {
  await assert.rejects(
    () =>
      withFetch(
        async () => response({}, 401),
        () => providers.deepl.translate({ ...base, apiKey: 'bad' }, ['Hello'])
      ),
    /密钥无效或权限不足/
  );
});
