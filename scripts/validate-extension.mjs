/**
 * 扩展完整性检查：manifest 引用、文件存在性、JS 语法、版本一致性、词典唯一性。
 * 运行：node scripts/validate-extension.mjs
 */
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);
const errors = [];
const notes = [];

function fail(message) {
  errors.push(message);
}

function checkFile(path, label) {
  const full = join(ROOT, path);
  if (!existsSync(full)) {
    fail(label + ' 不存在：' + path);
    return;
  }
  if (statSync(full).size === 0) fail(label + ' 为空：' + path);
}

const manifest = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

if (manifest.manifest_version !== 3) fail('manifest_version 必须为 3');
if (manifest.version !== pkg.version) {
  fail('manifest.version (' + manifest.version + ') 与 package.version (' + pkg.version + ') 不一致');
}

for (const size of ['16', '32', '48', '128']) {
  checkFile(manifest.icons[size], '图标 icon' + size);
  checkFile(manifest.action.default_icon[size], '工具栏图标 ' + size);
}
checkFile(manifest.action.default_popup, '弹出页');
checkFile(manifest.options_ui.page, '选项页');
checkFile(manifest.background.service_worker, '后台脚本');

for (const entry of manifest.content_scripts) {
  for (const file of entry.js) checkFile(file, '内容脚本');
  for (const file of entry.css || []) checkFile(file, '内容样式');
}

const contentScripts = manifest.content_scripts.flatMap((entry) => entry.js);
const engineIndex = contentScripts.findIndex((file) => file.endsWith('/engine.js'));
const contentIndex = contentScripts.findIndex((file) => file.endsWith('/content.js'));
if (engineIndex < 0 || contentIndex < 0 || engineIndex > contentIndex) {
  fail('content_scripts 顺序错误：engine.js 必须早于 content.js');
}
for (const dependency of ['settings.js', 'dictionary.js', 'patterns.js', 'platform.js', 'walker.js']) {
  const index = contentScripts.findIndex((file) => file.endsWith('/' + dependency));
  if (index < 0) fail('content_scripts 缺少依赖：' + dependency);
  else if (engineIndex >= 0 && index > engineIndex) fail(dependency + ' 必须早于 engine.js');
}

function walkJs(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkJs(full));
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

for (const file of walkJs(join(ROOT, 'src'))) {
  const source = readFileSync(file, 'utf8');
  try {
    new vm.Script(source, { filename: relative(ROOT, file) });
  } catch (err) {
    fail('语法错误 ' + relative(ROOT, file) + '：' + err.message);
  }
  if (/\bconsole\.log\(/.test(source)) {
    notes.push('包含 console.log：' + relative(ROOT, file));
  }
}

const dict = require('../src/core/dictionary.js');
const seen = new Set();
for (const [en] of dict.ENTRIES) {
  const key = dict.canonical(en);
  if (seen.has(key)) fail('词典重复词条：' + en);
  seen.add(key);
}
if (dict.ENTRIES.length < 500) fail('词典词条过少：' + dict.ENTRIES.length);

if (!existsSync(join(ROOT, 'README.md'))) notes.push('缺少 README.md');
if (!existsSync(join(ROOT, 'LICENSE'))) notes.push('缺少 LICENSE');

console.log('manifest: v' + manifest.version + ' / MV' + manifest.manifest_version);
console.log('content scripts: ' + contentScripts.length + ' 个文件');
console.log('词典: ' + dict.ENTRIES.length + ' 条，唯一 ' + dict.size + ' 条');
for (const note of notes) console.log('提示: ' + note);

if (errors.length) {
  console.error('\n检查失败：');
  for (const error of errors) console.error('  ✖ ' + error);
  process.exit(1);
}
console.log('\n✔ 扩展结构检查通过');
