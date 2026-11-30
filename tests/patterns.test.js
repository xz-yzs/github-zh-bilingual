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

test('Issue / PR / 提交页面的结构化文案', () => {
  assert.equal(patterns.apply('1 reaction'), '1 个表情');
  assert.equal(patterns.apply('36 people reacted'), '36 人回应');
  assert.equal(patterns.apply('dec reacted with eyes emoji'), 'dec 用 eyes 表情回应');
  assert.equal(patterns.apply('Copy full SHA for c27f152'), '复制 c27f152 的完整 SHA');
  assert.equal(
    patterns.apply('Lines changed: 4 additions & 0 deletions'),
    '更改的行：4 行新增，0 行删除'
  );
  assert.equal(patterns.apply('wants to merge 1 commit into'), '想要将 1 个提交合并到');
  assert.equal(patterns.apply('Insights: microsoft/vscode'), '洞察：microsoft/vscode');
  assert.equal(patterns.apply('5 files changed'), '5 个文件更改');
  assert.equal(patterns.apply('4 additions'), '4 行新增');
  assert.equal(patterns.apply('2500+ workflow runs'), '2500+ 次工作流运行');
  assert.equal(patterns.apply('7.4M results'), '7.4M 个结果');
  assert.equal(patterns.apply('Auto-refresh: 30s'), '自动刷新：30 秒');
  assert.equal(patterns.apply('More actions for workflow run 61300'), '工作流运行 61300 的更多操作');
  assert.equal(patterns.apply('to main since this release'), '自此次发行版以来对 main 的更改');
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
