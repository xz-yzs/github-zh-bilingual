const test = require('node:test');
const assert = require('node:assert/strict');

const { boot, teardown, structure } = require('./helpers/dom');

const FIXTURE = `
<div id="root">
  <nav><a href="/o/r">Code</a><a href="/issues">Issues</a><a href="/pulls">Pull requests</a></nav>
  <article class="markdown-body">
    <h1>Getting started</h1>
    <p id="para">This is a <code>main</code> branch.</p>
    <pre><code><span class="pl-smi">Issues</span></code></pre>
    <table><tbody><tr class="diff-line-row"><td class="diff-text-cell"><code class="diff-text"><span class="pl-smi">Settings</span></code></td></tr></tbody></table>
    <p id="count">3 commits</p>
    <p id="colon">Settings:</p>
  </article>
  <button id="merge" type="button">Merge pull request</button>
  <a id="copy" href="https://example.com" title="Copy" aria-label="Copy">icon</a>
  <input id="q" placeholder="Search or jump to..." />
  <select id="sort"><option>Newest</option><option>Oldest</option></select>
  <span class="user-mention">@octocat</span>
  <span class="branch-name">main</span>
  <span class="react-directory-filename-column">Issues</span>
</div>`;

function makeEngine(settings, requestTranslations) {
  const statuses = [];
  const engine = new globalThis.GHZB_ENGINE.Engine({
    getSettings: () => settings,
    requestTranslations: requestTranslations || null,
    onStatus: (status) => statuses.push(status)
  });
  return { engine, statuses };
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('中文模式：翻译界面与规则文本，正文保持原文，结构不变', () => {
  const dom = boot(FIXTURE);
  const root = document.getElementById('root');
  const before = root.innerHTML;
  const beforeStructure = structure(root);

  const settings = { mode: 'zh', provider: 'offline', translateContent: false };
  const { engine } = makeEngine(settings);
  engine.applyMode('zh');

  assert.equal(root.querySelector('nav').textContent, '代码议题拉取请求');
  assert.equal(document.getElementById('merge').textContent, '合并拉取请求');
  assert.equal(document.getElementById('count').textContent, '3 次提交');
  assert.equal(document.getElementById('colon').textContent, '设置：');
  assert.equal(document.getElementById('para').textContent, 'This is a main branch.');
  assert.equal(root.querySelector('pre code').textContent, 'Issues');
  assert.equal(root.querySelector('.diff-text').textContent, 'Settings');
  assert.equal(root.querySelector('.react-directory-filename-column').textContent, 'Issues');
  assert.equal(root.querySelector('.user-mention').textContent, '@octocat');
  assert.equal(root.querySelector('.branch-name').textContent, 'main');
  assert.equal(document.getElementById('q').placeholder, '搜索或跳转…');
  const options = document.getElementById('sort').querySelectorAll('option');
  assert.equal(options[0].textContent, '最新');
  assert.equal(options[1].textContent, '最早');
  assert.equal(document.getElementById('copy').title, '复制');
  assert.equal(document.getElementById('copy').getAttribute('aria-label'), '复制');
  assert.equal(structure(root), beforeStructure, 'DOM 结构必须保持不变');

  engine.applyMode('en');
  assert.equal(root.innerHTML, before, '切回原文后应逐字还原');
  assert.equal(structure(root), beforeStructure);

  engine.destroy();
  teardown(dom);
});

test('中英对照模式：正文保留英文，紧凑控件只显示中文', () => {
  const dom = boot(FIXTURE);
  const root = document.getElementById('root');
  const before = root.innerHTML;

  const settings = { mode: 'bi', provider: 'offline', translateContent: false };
  const { engine } = makeEngine(settings);
  engine.applyMode('bi');

  assert.equal(root.querySelector('nav').textContent, '代码议题拉取请求');
  assert.equal(document.getElementById('merge').textContent, '合并拉取请求');
  assert.equal(document.getElementById('count').textContent, '3 次提交 ｜ 3 commits');
  assert.equal(document.getElementById('colon').textContent, '设置： ｜ Settings:');
  assert.equal(document.getElementById('para').textContent, 'This is a main branch.');

  engine.applyMode('en');
  assert.equal(root.innerHTML, before);
  engine.destroy();
  teardown(dom);
});

test('保留首尾空白，切换模式不产生多余空格', () => {
  const dom = boot('<div id="root"><span id="a">  Code  </span></div>');
  const settings = { mode: 'zh', provider: 'offline', translateContent: false };
  const { engine } = makeEngine(settings);
  engine.applyMode('zh');
  assert.equal(document.getElementById('a').textContent, '  代码  ');
  engine.applyMode('en');
  assert.equal(document.getElementById('a').textContent, '  Code  ');
  engine.destroy();
  teardown(dom);
});

test('机器翻译：只发送正文，成功后替换，失败保留英文', async () => {
  const html = `
    <div id="root">
      <article class="markdown-body">
        <p id="long">This is a long English sentence to translate.</p>
        <p id="short">Tiny</p>
        <pre><code>This is a long English sentence to translate.</code></pre>
      </article>
      <div id="outside">This is a long English sentence to translate.</div>
    </div>`;
  const dom = boot(html);

  const calls = [];
  const settings = { mode: 'zh', provider: 'google', translateContent: true };
  const { engine, statuses } = makeEngine(settings, async (texts) => {
    calls.push(texts.slice());
    return texts.map((text) => '译：' + text);
  });

  engine.applyMode('zh');
  await engine.flush();

  assert.deepEqual(calls, [['This is a long English sentence to translate.']]);
  assert.equal(
    document.getElementById('long').textContent,
    '译：This is a long English sentence to translate.'
  );
  assert.equal(document.getElementById('short').textContent, 'Tiny');
  assert.equal(
    document.getElementById('outside').textContent,
    'This is a long English sentence to translate.'
  );
  assert.equal(
    document.querySelector('pre code').textContent,
    'This is a long English sentence to translate.'
  );
  assert.ok(statuses.some((status) => status.state === 'ready'));

  engine.applyMode('en');
  assert.equal(
    document.getElementById('long').textContent,
    'This is a long English sentence to translate.'
  );
  engine.destroy();
  teardown(dom);
});

test('机器翻译失败时保留英文并上报错误', async () => {
  const dom = boot('<div id="root"><article class="markdown-body"><p id="p">A sentence that will fail to translate.</p></article></div>');
  const settings = { mode: 'zh', provider: 'deepl', translateContent: true };
  const { engine, statuses } = makeEngine(settings, async () => {
    throw new Error('密钥无效');
  });

  engine.applyMode('zh');
  await engine.flush();

  assert.equal(
    document.getElementById('p').textContent,
    'A sentence that will fail to translate.'
  );
  assert.ok(statuses.some((status) => status.state === 'error' && /密钥无效/.test(status.message)));
  assert.ok(engine.stats().failed >= 1);

  engine.destroy();
  teardown(dom);
});

test('动态导航（Turbo）后新增内容会被翻译', async () => {
  const dom = boot('<div id="root"><nav id="nav"><a>Code</a></nav></div>');
  const settings = { mode: 'zh', provider: 'offline', translateContent: false };
  const { engine } = makeEngine(settings);
  engine.start();

  const nav = document.getElementById('nav');
  const settingsLink = document.createElement('a');
  settingsLink.textContent = 'Settings';
  nav.appendChild(settingsLink);

  await delay(300);
  assert.equal(settingsLink.textContent, '设置');

  settingsLink.firstChild.nodeValue = 'Issues';
  await delay(300);
  assert.equal(settingsLink.textContent, '议题');

  engine.destroy();
  teardown(dom);
});

test('不重复翻译已经是中文的内容', () => {
  const dom = boot('<div id="root"><span id="a">代码</span><span id="b">Issues</span></div>');
  const settings = { mode: 'zh', provider: 'offline', translateContent: false };
  const { engine } = makeEngine(settings);
  engine.applyMode('zh');
  assert.equal(document.getElementById('a').textContent, '代码');
  assert.equal(document.getElementById('b').textContent, '议题');
  engine.destroy();
  teardown(dom);
});

test('GitHub Turbo 替换整个 body 后仍会继续翻译', async () => {
  const dom = boot('<div id="root"><nav id="nav"><a>Code</a></nav></div>');
  const settings = { mode: 'zh', provider: 'offline', translateContent: false };
  const { engine } = makeEngine(settings);
  engine.start();
  assert.equal(document.querySelector('nav a').textContent, '代码');

  const newBody = document.createElement('body');
  newBody.innerHTML = '<nav id="nav2"><a id="first">Issues</a></nav>';
  document.documentElement.replaceChild(newBody, document.body);

  await delay(450);
  assert.equal(document.getElementById('first').textContent, '议题');

  const extra = document.createElement('a');
  extra.textContent = 'Settings';
  document.getElementById('nav2').appendChild(extra);
  await delay(320);
  assert.equal(extra.textContent, '设置');

  engine.destroy();
  teardown(dom);
});
