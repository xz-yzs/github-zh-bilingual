/**
 * 真实页面离线审计：把保存下来的 GitHub HTML 交给翻译引擎，统计命中率与结构完整性。
 * 用法：node scripts/audit-dom.mjs path/to/page.html
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);

const file = process.argv[2];
if (!file) {
  console.error('用法：node scripts/audit-dom.mjs <github-page.html>');
  process.exit(2);
}

const html = readFileSync(file, 'utf8');
const dom = new JSDOM(html, { url: 'https://github.com/octocat/hello-world', pretendToBeVisual: true });
global.window = dom.window;
global.document = dom.window.document;
global.Node = dom.window.Node;
global.NodeFilter = dom.window.NodeFilter;
global.MutationObserver = dom.window.MutationObserver;

const CORE = join(ROOT, 'src', 'core');
for (const name of ['dictionary.js', 'patterns.js', 'platform.js', 'walker.js', 'engine.js']) {
  const full = join(CORE, name);
  delete require.cache[require.resolve(full)];
  require(full);
}

const W = global.GHZB_WALKER;
const E = global.GHZB_ENGINE;
const P = global.GHZB_PLATFORM;

function structure(node) {
  if (!node) return '';
  if (node.nodeType === 3) return '#text';
  if (node.nodeType !== 1) return '';
  return node.tagName + '[' + Array.from(node.childNodes).map(structure).join(',') + ']';
}

const beforeStructure = structure(document.body);
const beforeHtml = document.body.innerHTML;
let totalText = 0;
let contentText = 0;
W.scanText(document.body, (node) => {
  totalText += 1;
  if (P.isContent(node.parentElement)) contentText += 1;
});

const engine = new E.Engine({
  getSettings: () => ({ mode: 'zh', provider: 'offline', translateContent: false }),
  requestTranslations: null
});
engine.applyMode('zh');

const stats = engine.stats();
const samples = [];
for (const [node, record] of engine.records) {
  if (samples.length >= 20) break;
  samples.push({
    from: record.core,
    to: record.zh,
    where: node.parentElement ? node.parentElement.tagName + '.' + (node.parentElement.className || '').toString().split(' ')[0] : ''
  });
}

const afterStructure = structure(document.body);
engine.applyMode('en');
const restored = document.body.innerHTML === beforeHtml;

console.log('页面文本节点: ' + totalText + '（正文区 ' + contentText + '）');
console.log('命中翻译: ' + stats.records + ' (' + ((stats.records / Math.max(totalText, 1)) * 100).toFixed(1) + '%)');
console.log('结构不变: ' + (afterStructure === beforeStructure));
console.log('原文还原: ' + restored);
console.log('\n样例:');
for (const sample of samples) {
  console.log('  [' + sample.where + '] ' + sample.from + ' -> ' + sample.to);
}
