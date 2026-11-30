const test = require('node:test');
const assert = require('node:assert/strict');

const dict = require('../src/core/dictionary.js');

const LATIN_ONLY_OK = new Set([
  'Actions',
  'API',
  'Codespaces',
  'Copilot',
  'Dependabot',
  'IDE',
  'LDAP',
  'Pages',
  'SAML',
  'SSO',
  'Webhook',
  'Wiki'
]);

test('词典规模足够覆盖 GitHub 主要界面', () => {
  assert.ok(dict.ENTRIES.length >= 500, '词条数应不少于 500，实际 ' + dict.ENTRIES.length);
});

test('词典不存在重复词条（忽略大小写与空白）', () => {
  const seen = new Set();
  const duplicates = [];
  for (const [en] of dict.ENTRIES) {
    const key = dict.canonical(en);
    if (seen.has(key)) duplicates.push(en);
    seen.add(key);
  }
  assert.deepEqual(duplicates, []);
});

test('每条译文都合法', () => {
  for (const [en, zh] of dict.ENTRIES) {
    assert.ok(en.trim().length > 0, '英文词条不能为空');
    assert.equal(en, en.trim(), '英文词条不应有首尾空格：' + en);
    assert.ok(zh && zh.trim().length > 0, '译文不能为空：' + en);
    assert.equal(zh, zh.trim(), '译文不应有首尾空格：' + en);
    if (!/[\u3400-\u9fff]/.test(zh)) {
      assert.ok(LATIN_ONLY_OK.has(zh), '译文应为中文或允许保留的专有名词：' + en + ' -> ' + zh);
    }
  }
});

test('核心术语采用 GitHub 官方译法', () => {
  const samples = {
    Code: '代码',
    Issues: '议题',
    'Pull requests': '拉取请求',
    'Merge pull request': '合并拉取请求',
    'Sign in': '登录',
    Star: '星标',
    Fork: '复刻',
    Releases: '发行版',
    Discussions: '讨论',
    'SSH and GPG keys': 'SSH 和 GPG 密钥',
    'No description, website, or topics provided.': '未提供描述、网站或主题。'
  };
  for (const [en, zh] of Object.entries(samples)) {
    assert.equal(dict.exact(en), zh, en);
  }
});

test('查找会忽略大小写与多余空白，且不误伤普通句子', () => {
  assert.equal(dict.exact('  code  '), '代码');
  assert.equal(dict.exact('SIGN IN'), '登录');
  assert.equal(dict.exact('pull   requests'), '拉取请求');
  assert.equal(dict.exact('Search or jump to…'), '搜索或跳转…');
  assert.equal(dict.exact('Hello world'), null);
  assert.equal(dict.exact('main'), null);
  assert.equal(dict.exact('const value = 1;'), null);
  assert.equal(dict.exact(''), null);
  assert.equal(dict.exact(null), null);
});
