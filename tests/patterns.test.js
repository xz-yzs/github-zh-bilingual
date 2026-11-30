const test = require('node:test');
const assert = require('node:assert/strict');

const patterns = require('../src/core/patterns.js');

test('相对时间', () => {
  assert.equal(patterns.apply('just now'), '刚刚');
  assert.equal(patterns.apply('2 days ago'), '2 天前');
  assert.equal(patterns.apply('an hour ago'), '1 小时前');
  assert.equal(patterns.apply('3 weeks ago'), '3 周前');
  assert.equal(patterns.apply('yesterday'), '昨天');
  assert.equal(patterns.apply('last month'), '上个月');
});

test('带动作的相对时间', () => {
  assert.equal(patterns.apply('Updated 3 days ago'), '3 天前更新');
  assert.equal(patterns.apply('Created 2 years ago'), '2 年前创建');
  assert.equal(patterns.apply('Edited 5 minutes ago'), '5 分钟前编辑');
  assert.equal(patterns.apply('Last updated 3 days ago'), '最后更新于 3 天前');
});

test('日期', () => {
  assert.equal(patterns.apply('Jan 5, 2024'), '2024年1月5日');
  assert.equal(patterns.apply('January 5, 2024'), '2024年1月5日');
  assert.equal(patterns.apply('5 Jan 2024'), '2024年1月5日');
  assert.equal(patterns.apply('on Jan 5, 2024'), '于 2024年1月5日');
  assert.equal(patterns.apply('Commits on Jan 5, 2024'), '2024年1月5日的提交');
});

test('数量', () => {
  assert.equal(patterns.apply('3 commits'), '3 次提交');
  assert.equal(patterns.apply('1 branch'), '1 个分支');
  assert.equal(patterns.apply('12 comments'), '12 条评论');
  assert.equal(patterns.apply('1.2k stars'), '1.2k 个星标');
  assert.equal(patterns.apply('3 contributors'), '3 位贡献者');
  assert.equal(patterns.apply('2 pull requests'), '2 个拉取请求');
});

test('分页', () => {
  assert.equal(patterns.apply('Showing 1-10 of 52'), '显示第 1–10 项，共 52 项');
  assert.equal(patterns.apply('Page 2 of 5'), '第 2 页，共 5 页');
});

test('不会误改普通文本', () => {
  for (const text of [
    'Hello world',
    'const value = 1;',
    'v1.2.3',
    'main',
    'https://github.com/octocat',
    'owner/repo',
    'Revert "feat: add parser"',
    '3 things'
  ]) {
    assert.equal(patterns.apply(text), null, text);
  }
});

test('null / 空白输入安全', () => {
  assert.equal(patterns.apply(''), null);
  assert.equal(patterns.apply('   '), null);
  assert.equal(patterns.apply(null), null);
});
