/**
 * GitHub 页面结构知识：哪些区域绝不能翻译、哪些是正文、哪些属于紧凑控件。
 */
(function (root) {
  'use strict';

  const SKIP_TAGS = new Set([
    'SCRIPT', 'STYLE', 'NOSCRIPT', 'TITLE', 'CODE', 'PRE', 'KBD', 'SAMP', 'TEXTAREA', 'INPUT',
    'SVG', 'MATH', 'CANVAS', 'IFRAME', 'VIDEO', 'AUDIO', 'OBJECT',
    'EMBED', 'TEMPLATE'
  ]);

  const SKIP_TAG_SELECTOR = Array.from(SKIP_TAGS)
    .map((tag) => tag.toLowerCase())
    .join(', ');

  // 代码、标识符、用户名、分支名、文件名、标签名等：翻译会破坏含义或格式。
  const SKIP_SELECTOR = [
    '#ghzb-host',
    '[contenteditable=""]',
    '[contenteditable="true"]',
    '[contenteditable="plaintext-only"]',
    '[translate="no"]',
    '.notranslate',
    '.blob-code',
    '.blob-code-inner',
    '.react-code-lines',
    '.react-code-text',
    '.js-file-line-container',
    '.js-file-line',
    '.blob-num',
    '.diff-table',
    '.diff-line-row',
    '.diff-text',
    '.diff-text-cell',
    '.react-code-line',
    '.prism-code',
    '.highlight',
    '.CodeMirror',
    '.cm-editor',
    '.monaco-editor',
    '.user-mention',
    '.team-mention',
    '.commit-sha',
    '.branch-name',
    '.commit-ref',
    '.js-branch-name',
    '[data-testid="branch-name"]',
    '.file-info',
    '[data-hovercard-type="user"]',
    '[data-hovercard-type="organization"]',
    '.author',
    '.commit-author',
    '[rel="author"]',
    '.js-user-profile-link',
    '.IssueLabel',
    '.js-issue-labels',
    '.topic-tag',
    '.repo-topic',
    '[role="rowheader"]',
    '.react-directory-filename-column',
    '.react-directory-truncate',
    '.js-navigation-open',
    'relative-time',
    'time-ago',
    '.octicon'
  ].join(', ');

  // 正文区域：只有这些区域才会送去机器翻译。
  const CONTENT_SELECTOR = [
    '.markdown-body',
    '.comment-body',
    '.js-comment-body',
    '.js-issue-title',
    '.markdown-title',
    '.repository-description',
    '[itemprop="description"]',
    '.commit-title',
    '.commit-desc',
    '.commit-message',
    '[data-testid="issue-body"]',
    '[data-testid="issue-title"]',
    '[data-testid="readme"]',
    '.release-body',
    '.release-header',
    '.discussion-body',
    '.gh-header-title',
    '.TimelineItem-body',
    '.js-discussion'
  ].join(', ');

  // 紧凑控件：对照模式下只显示中文，避免按钮/导航被英文撑破。
  const COMPACT_SELECTOR = [
    'button',
    '.btn',
    'input',
    'select',
    'textarea',
    'summary',
    'nav',
    'header',
    '.Header',
    '.AppHeader',
    '.UnderlineNav',
    '.SideNav',
    '.menu',
    '.dropdown-menu',
    '.Label',
    '.Counter',
    '.State',
    '.IssueLabel',
    '.topic-tag',
    '.TableObject',
    '.pagination',
    '[role="navigation"]',
    '[role="tablist"]',
    '[role="menu"]',
    '[role="toolbar"]'
  ].join(', ');

  function isSkipped(el) {
    if (!el || el.nodeType !== 1) return true;
    // 必须检查祖先：语法高亮会把代码包在 <code><span>…</span></code> 里。
    if (el.closest(SKIP_TAG_SELECTOR)) return true;
    return Boolean(el.closest(SKIP_SELECTOR));
  }

  function isContent(el) {
    return Boolean(el && el.closest && el.closest(CONTENT_SELECTOR));
  }

  function isCompact(el) {
    return Boolean(el && el.closest && el.closest(COMPACT_SELECTOR));
  }

  const api = { SKIP_TAGS, SKIP_SELECTOR, CONTENT_SELECTOR, COMPACT_SELECTOR, isSkipped, isContent, isCompact };
  root.GHZB_PLATFORM = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
