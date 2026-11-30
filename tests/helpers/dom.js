const path = require('node:path');
const { JSDOM } = require('jsdom');

const CORE = path.join(__dirname, '..', '..', 'src', 'core');
const MODULES = ['dictionary.js', 'patterns.js', 'platform.js', 'walker.js', 'engine.js'];

function boot(bodyHtml) {
  const dom = new JSDOM('<!doctype html><html><body>' + bodyHtml + '</body></html>', {
    url: 'https://github.com/octocat/hello-world',
    pretendToBeVisual: true
  });

  global.window = dom.window;
  global.document = dom.window.document;
  global.Node = dom.window.Node;
  global.NodeFilter = dom.window.NodeFilter;
  global.MutationObserver = dom.window.MutationObserver;

  for (const file of MODULES) {
    const full = path.join(CORE, file);
    delete require.cache[require.resolve(full)];
    require(full);
  }

  return dom;
}

function teardown(dom) {
  if (dom) dom.window.close();
  delete global.window;
  delete global.document;
  delete global.Node;
  delete global.NodeFilter;
  delete global.MutationObserver;
}

function structure(node) {
  if (!node) return '';
  if (node.nodeType === 3) return '#text';
  if (node.nodeType !== 1) return '';
  const children = Array.from(node.childNodes).map(structure).join(',');
  return node.tagName + '[' + children + ']';
}

module.exports = { boot, teardown, structure };
