/**
 * 只读遍历：找出可翻译的文本节点与属性，不做任何修改。
 */
(function (root) {
  'use strict';

  const P = root.GHZB_PLATFORM;
  const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
  const ATTR_SELECTOR = '[placeholder], [title], [aria-label], [alt]';

  function isTranslatableText(node) {
    const value = node.nodeValue;
    if (!value || !value.trim()) return false;
    const parent = node.parentElement;
    if (!parent) return false;
    return !P.isSkipped(parent);
  }

  // 输入框本身的 placeholder 需要翻译，但框内文本不能动。
  function isAttributeSkipped(el) {
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      return !el.parentElement || P.isSkipped(el.parentElement);
    }
    return P.isSkipped(el);
  }

  function scanText(rootNode, visit) {
    if (!rootNode) return;
    if (rootNode.nodeType === 3) {
      if (isTranslatableText(rootNode)) visit(rootNode);
      return;
    }
    if (rootNode.nodeType !== 1) return;

    const doc = rootNode.ownerDocument || (typeof document !== 'undefined' ? document : null);
    if (!doc) return;
    const view = doc.defaultView;
    const NodeFilter_ = (view && view.NodeFilter) || (typeof NodeFilter !== 'undefined' && NodeFilter);
    const SHOW_TEXT = NodeFilter_ ? NodeFilter_.SHOW_TEXT : 4;
    const ACCEPT = NodeFilter_ ? NodeFilter_.FILTER_ACCEPT : 1;
    const REJECT = NodeFilter_ ? NodeFilter_.FILTER_REJECT : 2;

    const walker = doc.createTreeWalker(rootNode, SHOW_TEXT, {
      acceptNode(node) {
        return isTranslatableText(node) ? ACCEPT : REJECT;
      }
    });

    let node = walker.nextNode();
    while (node) {
      visit(node);
      node = walker.nextNode();
    }
  }

  function scanAttributes(rootEl, visit) {
    if (!rootEl || rootEl.nodeType !== 1) return;
    if (rootEl === rootEl.ownerDocument.documentElement || rootEl === rootEl.ownerDocument.body) {
      // 根节点自身不需要属性翻译，但仍要扫描后代。
    }
    const elements = [];
    if (rootEl !== rootEl.ownerDocument.documentElement && rootEl !== rootEl.ownerDocument.body) {
      elements.push(rootEl);
    }
    rootEl.querySelectorAll(ATTR_SELECTOR).forEach((el) => elements.push(el));

    for (const el of elements) {
      if (isAttributeSkipped(el)) continue;
      if (el === el.ownerDocument.documentElement) continue;
      for (const attr of ATTRS) {
        const value = el.getAttribute(attr);
        if (value && value.trim()) visit(el, attr, value);
      }
      if (el.tagName === 'INPUT' && /^(submit|button|reset)$/i.test(el.type || '')) {
        const value = el.value;
        if (value && value.trim()) visit(el, 'value', value);
      }
    }
  }

  const api = { scanText, scanAttributes, isTranslatableText, ATTR_SELECTOR };
  root.GHZB_WALKER = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
