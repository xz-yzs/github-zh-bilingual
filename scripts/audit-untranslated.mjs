/**
 * 漏译排查：对一批保存下来的 GitHub HTML 运行离线词典，列出仍是英文的界面候选。
 * 用法：node scripts/audit-untranslated.mjs <html目录>
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);
const dir = process.argv[2];
if (!dir) {
  console.error('用法：node scripts/audit-untranslated.mjs <html目录> [页面名,页面名]');
  process.exit(2);
}
const only = process.argv[3] ? process.argv[3].split(',') : null;

const CORE = join(ROOT, 'src', 'core');
for (const name of ['dictionary.js', 'patterns.js', 'platform.js', 'walker.js', 'engine.js']) {
  const full = join(CORE, name);
  delete require.cache[require.resolve(full)];
  require(full);
}
const E = global.GHZB_ENGINE;
const P = global.GHZB_PLATFORM;

const USER_CONTENT = [
  '.markdown-body', '.comment-body', '.js-comment-body', '.js-issue-title', '.markdown-title',
  '.commit-title', '.commit-desc', '.commit-message', '[data-testid="issue-body"]',
  '[data-testid="readme"]', '.release-body', '.discussion-body'
].join(', ');

const IDENTIFIERS = [
  '.user-mention', '.team-mention', '.author', '.commit-author', '.commit-sha', '.branch-name',
  '.commit-ref', '.IssueLabel', '.topic-tag', '.js-navigation-open', '[role="rowheader"]',
  '.react-directory-filename-column', '.react-directory-truncate', '[data-hovercard-type="user"]',
  '[data-hovercard-type="organization"]'
].join(', ');

const UI_CONTAINER = [
  'button', 'a', 'summary', 'label', 'th', 'dt', 'dd', 'li', 'h1', 'h2', 'h3', 'h4',
  '[role="button"]', '[role="menuitem"]', '[role="tab"]', 'nav', 'header', 'footer'
].join(', ');

const counts = new Map();

function add(text, el, page) {
  const key = text;
  if (!counts.has(key)) {
    counts.set(key, { count: 0, pages: new Set(), where: new Set() });
  }
  const item = counts.get(key);
  item.count += 1;
  item.pages.add(page);
  const box = el.closest(UI_CONTAINER) || el;
  const cls = (box.className && typeof box.className === 'string' ? box.className.split(/\s+/)[0] : '') || '';
  item.where.add(box.tagName + (cls ? '.' + cls : ''));
}

for (const file of readdirSync(dir).filter((name) => name.endsWith('.html'))) {
  const page = basename(file, '.html');
  if (only && only.indexOf(page) < 0) continue;
  const html = readFileSync(join(dir, file), 'utf8');
  const dom = new JSDOM(html, { url: 'https://github.com/microsoft/vscode', pretendToBeVisual: true });
  global.window = dom.window;
  global.document = dom.window.document;
  global.Node = dom.window.Node;
  global.NodeFilter = dom.window.NodeFilter;
  global.MutationObserver = dom.window.MutationObserver;

  const engine = new E.Engine({
    getSettings: () => ({ mode: 'zh', provider: 'offline', translateContent: false }),
    requestTranslations: null
  });
  engine.applyMode('zh');

  const doc = dom.window.document;
  const walker = doc.createTreeWalker(doc.body, 4, null);
  let node;
  while ((node = walker.nextNode())) {
    if (engine.records.has(node)) continue;
    const value = node.nodeValue || '';
    const text = value.replace(/\s+/g, ' ').trim();
    if (text.length < 2 || text.length > 48) continue;
    if (!/[A-Za-z]/.test(text)) continue;
    if (/[\u3400-\u9fff]/.test(text)) continue;
    if (!/^[A-Za-z0-9][A-Za-z0-9 ,.&/'’():!?+%$#-]*$/.test(text)) continue;
    if (/^(https?:|www\.)/i.test(text)) continue;
    if (/^[\w.-]+$/.test(text) && /\./.test(text)) continue;
    if (/^[\w-]+$/.test(text) && text.length > 20) continue;
    if (/^[0-9a-f]{7,40}$/i.test(text)) continue;
    if (/^v?\d+(\.\d+)*$/.test(text)) continue;

    const el = node.parentElement;
    if (!el) continue;
    if (P.isSkipped(el)) continue;
    if (el.closest(USER_CONTENT)) continue;
    if (el.closest(IDENTIFIERS)) continue;

    add(text, el, page);
  }
  engine.destroy();
  dom.window.close();
}

const list = Array.from(counts.entries())
  .sort((a, b) => b[1].count - a[1].count)
  .slice(0, only ? 400 : 260);

for (const [text, item] of list) {
  console.log(
    item.count + '\t' + text + '\t' + Array.from(item.where).slice(0, 3).join(' | ') +
    '\t' + Array.from(item.pages).slice(0, 5).join(',')
  );
}
console.log('\n候选总数: ' + counts.size);
