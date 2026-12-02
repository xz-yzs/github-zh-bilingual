# GitHub 中英助手 · 技术设计文档

- 版本：1.0.1
- 扩展形态：Manifest V3（Edge / Chromium）
- 代码仓库：[xz-yzs/github-zh-bilingual](https://github.com/xz-yzs/github-zh-bilingual)
- 适用范围：`src/`、`tests/`、`scripts/` 的当前实现

---

## 1. 摘要

「GitHub 中英助手」是一个只作用于 `https://github.com/*` 的浏览器扩展。它把页面上的英文界面文本替换为简体中文，并允许用户在「原文 / 中文 / 中英对照」三种模式之间随时切换；对 README、Issue 正文等长文本，可选接入机器翻译。

设计上最重要的两个约束是：

1. **非破坏式**：不插入、不删除、不移动任何页面元素，只修改文本节点（`Text.nodeValue`）和少量属性（`placeholder` / `title` / `aria-label` / `alt` / `input.value`）。
2. **可逆**：每次写入都保存原文；切回「原文」时逐字还原，且只还原仍然等于自己写入值的节点，避免覆盖 GitHub 后续更新的内容。

## 2. 目标与非目标

### 2.1 目标

- 覆盖 GitHub 主要界面的高频术语，翻译一致、符合官方中文叫法。
- 不破坏 GitHub 的布局、代码块、用户名、分支名、文件名等标识符。
- 三种显示模式随时切换，并跟随 GitHub 的 Turbo 局部刷新。
- 默认零联网；只有用户主动启用机器翻译时才发送正文文本。
- 可选多种机器翻译服务商，失败时保留英文，不影响阅读。
- 可测试、可审计、可扩展。

### 2.2 非目标

- 不翻译代码、命令、路径、分支名、用户名、标签名、仓库名等标识符。
- 不修改 GitHub 的业务逻辑、请求、表单值（除展示型 `value`）。
- 不替代浏览器整页翻译，不翻译整页任意文本。
- 不做账号、Cookie、页面 HTML 的上传。
- 不追求 100% 覆盖；未覆盖的文本保持英文，而不是猜测翻译。

## 3. 术语表

| 术语 | 含义 |
| --- | --- |
| 内容脚本（content script） | 注入到 GitHub 页面、运行在隔离世界中的 JS，可读写 DOM，但不能直接访问页面 JS 变量 |
| Service Worker | MV3 的后台脚本，无 DOM，按事件唤醒，负责网络请求与缓存 |
| 隔离世界（isolated world） | 内容脚本与页面共享 DOM，但 JS 全局环境隔离，避免互相污染 |
| Shadow DOM | 悬浮控件使用的封闭样式环境，避免 GitHub CSS 影响控件，也避免控件样式泄漏 |
| Turbo | GitHub 使用的页面导航库，会局部替换 DOM，甚至替换整个 `<body>` |
| 词典 | `src/core/dictionary.js` 中的英文 → 中文精确映射表 |
| 规则 | `src/core/patterns.js` 中对数量、日期、相对时间等结构化文本的正则转换 |
| 正文区 | README、Issue/PR 正文、评论、提交说明等允许机翻的区域 |
| 紧凑控件 | 按钮、导航、标签等空间有限的元素；对照模式下只显示中文 |

## 4. 系统架构

### 4.1 组件图

```text
┌─────────────────────────────────────────────────────────────────┐
│ GitHub 页面 (https://github.com/*)                              │
│                                                                 │
│  ┌──────────────────────────────┐   ┌─────────────────────────┐ │
│  │ 页面 DOM                      │   │ 内容脚本（隔离世界）      │ │
│  │  header / nav / README / ... │◄──│ content.js              │ │
│  │                              │   │  ├─ 悬浮切换器 Shadow DOM │ │
│  └──────────────────────────────┘   │  └─ Engine              │ │
│                                     │      ├─ walker          │ │
│                                     │      ├─ platform        │ │
│                                     │      ├─ dictionary      │ │
│                                     │      └─ patterns        │ │
│                                     └──────────┬──────────────┘ │
└────────────────────────────────────────────────┼────────────────┘
                                                 │ chrome.runtime.sendMessage
                                                 ▼
┌─────────────────────────────────────────────────────────────────┐
│ 扩展后台 Service Worker                                          │
│  background.js                                                   │
│   ├─ 消息路由（translate / test / clear-cache / cache-size）      │
│   ├─ 译文缓存（chrome.storage.local）                             │
│   ├─ 快捷键 cycle-mode                                           │
│   └─ providers.js（Google / DeepL / Azure / OpenAI 兼容）          │
└─────────────────────────────────────────────────────────────────┘
                                                 ▲
                                                 │ 读写设置
┌─────────────────────────────────────────────────────────────────┐
│ 扩展页面                                                         │
│  弹出页 popup.html/js      ── 快速切模式、开关正文翻译             │
│  设置页 options.html/js    ── 选引擎、填密钥、测试连接、清缓存      │
│  共享设置层 settings.js（sync 非敏感 + local 密钥）                │
└─────────────────────────────────────────────────────────────────┘
```

### 4.2 文件职责

| 文件 | 职责 | 运行环境 |
| --- | --- | --- |
| `manifest.json` | 声明权限、内容脚本顺序、后台、命令、页面入口 | 浏览器读取 |
| `src/core/settings.js` | 设置默认值、规范化、读写、模式循环 | 内容脚本 / 后台 / 扩展页 |
| `src/core/dictionary.js` | 967 条术语的精确映射 | 内容脚本（同步加载） |
| `src/core/patterns.js` | 数字、日期、相对时间、分页等规则 | 内容脚本 |
| `src/core/platform.js` | 跳过区域、正文区域、紧凑控件的选择器 | 内容脚本 |
| `src/core/walker.js` | 只读遍历文本节点与属性 | 内容脚本 |
| `src/core/engine.js` | 翻译、渲染、还原、机翻队列、DOM 监听 | 内容脚本 |
| `src/content.js` | 悬浮控件、初始化、消息、Turbo 钩子 | 内容脚本 |
| `src/content.css` | 悬浮控件宿主定位与打印隐藏 | 页面样式 |
| `src/background.js` | 消息路由、缓存、快捷键、安装初始化 | Service Worker |
| `src/providers.js` | 四类翻译服务的请求与响应解析 | Service Worker |
| `src/options/*` | 完整设置页 | 扩展页 |
| `src/popup/*` | 工具栏弹出页 | 扩展页 |
| `tests/*` | 36 项单元测试与渲染验证页 | Node + jsdom / 浏览器 |
| `scripts/*` | 图标生成、结构检查、页面审计 | Node |

### 4.3 加载顺序（由 manifest 保证）

```text
settings.js → dictionary.js → patterns.js → platform.js → walker.js → engine.js → content.js
```

- 每个模块通过 IIFE 把 API 挂到 `globalThis.GHZB_*`，避免污染页面全局（隔离世界本身也隔离）。
- `engine.js` 依赖前五个模块；`content.js` 依赖 engine 与 settings；顺序错误会在启动时直接 return 或报错。
- `validate-extension.mjs` 会检查这个顺序。

## 5. 运行时数据流

### 5.1 页面加载

```text
GitHub 页面完成解析（document_idle）
  → content.js 读取设置（S.load）
  → 创建悬浮控件（Shadow DOM，宿主挂到 documentElement）
  → new Engine(...).start()
      → applyMode(当前模式)
          → scan(document.body)
              → walker 遍历文本节点
              → 逐节点 lookup / render 或入队机翻
          → refreshRecords()（把已记录的节点按当前模式重绘）
      → observe(documentElement)
  → 绑定 storage 变更、runtime 消息、Turbo 事件
```

### 5.2 用户切换模式

```text
点击「中文 / 原文 / 对照」或按 Alt+Shift+Z
  → content.js setMode(mode)
      → 更新按钮 aria-pressed
      → engine.applyMode(mode)
          ├─ en：restoreAll()，逐条还原 records/attrRecords
          └─ zh/bi：scan(body) + refreshRecords() + scheduleFlush()
  → S.setMode(mode) 写入 chrome.storage.sync
  → 其他已打开的 GitHub 标签页通过 storage.onChanged 同步
```

### 5.3 动态内容

```text
GitHub 更新 DOM
  → MutationObserver(documentElement, childList/subtree/characterData)
      ├─ addedNodes：元素入扫描队列（120ms 防抖），文本节点直接翻译
      └─ characterData：
            ├─ 有记录且值等于自己写入的 → 忽略（自己造成的变更）
            ├─ 有记录但值被外部改掉 → 删除旧记录，重新翻译
            └─ 无记录 → 按当前模式翻译
```

### 5.4 正文机器翻译

```text
lookup 失败且属于正文、且不是 URL/邮箱/SHA/路径等
  → enqueue(node)
      → pending：节点级待译信息
      → queued：按英文文本去重
      → scheduleFlush()（320ms 防抖，单批 40 条，最多 2 个并发请求）
  → requestTranslations(texts)
      → content.js 发消息 ghzb:translate
      → background 查缓存 → 调 provider → 写缓存 → 返回等长数组
  → applyMachineText 逐节点写回（节点仍在、原文未变才写）
```

## 6. 非破坏式翻译核心

### 6.1 为什么只改文本节点

整页翻译常见的破坏来自：

- 用 `innerHTML` 重写容器：会丢失事件监听、React 状态、代码高亮结构。
- 在文本外再包一层 `<span>`：会改变 flex/grid 的直接子元素、选择器、React 协调。
- 把代码块也翻译：语义错误。

本实现只改 `Text.nodeValue`，DOM 树结构完全不变；因此：

- 元素数量、层级、兄弟关系不变；
- 事件监听、React fiber 不受影响；
- 还原就是 `node.nodeValue = original`。

### 6.2 记录结构

```js
// records: Map<Text, Record>
Record = {
  original,   // 原始完整文本（含首尾空白）
  core,       // 去掉首尾空白后的英文核心
  lead,       // 前导空白
  trail,      // 尾随空白
  zh,         // 中文译文
  source,     // 'dict' | 'pattern' | 'mt'
  el,         // 父元素（用于判断紧凑/正文）
  applied     // 当前写入节点后的完整值
}
```

属性记录：

```js
// attrRecords: Map<Element, Map<attr, { original, zh, applied }>>
```

### 6.3 渲染矩阵

| 模式 | 紧凑控件（按钮/导航/标签） | 普通文本 / 正文 |
| --- | --- | --- |
| `en` | 英文原文 | 英文原文 |
| `zh` | 中文 | 中文 |
| `bi` | 中文 | `中文 ｜ English` |

“紧凑控件”由 `platform.js` 的 `COMPACT_SELECTOR` 判断。这样对照模式不会把按钮撑成两行，也不会让导航挤压布局；正文仍然可以中英对照。

### 6.4 还原不变量

```text
若 node.isConnected 且 node.nodeValue === record.applied
  → node.nodeValue = record.original
否则
  → 说明 GitHub 已更新该节点，放弃还原，避免覆盖新内容
```

属性同理。还原后清空 `records` / `attrRecords` / `pending` / `queued`。

### 6.5 空白处理

`splitWhitespace(raw)` 用正则拆成 `lead`、`core`、`trail`，渲染时只替换 `core`：

```text
"  Code  "  →  "  代码  "
```

这避免了翻译后文本与相邻内联元素粘在一起，也保证还原逐字一致。

## 7. 查找与决策算法

`Engine.lookup(core, el)` 的优先级：

1. **词典精确匹配**：`GHZB_DICT.exact(core)`。
   - 规范化：NBSP → 空格、`…` → `...`、连续空白折叠、trim、转小写。
2. **结构化规则**：`GHZB_PATTERNS.apply(core)`。
3. **尾随冒号**：若以 `:` / `：` 结尾，去掉冒号再查词典/规则，命中后补中文冒号 `：`。
4. **机器翻译候选**：`canMachineTranslate(core, el)` 为真时返回 `{ pending: true }`。

### 7.1 机器翻译候选条件

```text
settings.translateContent === true
settings.provider 不是 offline
requestTranslations 存在
core 不在 failed 集合（避免失败后无限重试）
el 属于正文区（platform.isContent）
isProse(core) === true
```

`isProse` 的判定：

- 长度 ≥ 6；
- 含英文字母；
- 不含 CJK；
- 不是 URL、邮箱、7–40 位 SHA、`@handle`；
- 不含空白且像路径（`^[\w@./\\-]+$`）→ 不是；
- 不含空白且长度 < 24 → 不是（避免把单词/标识符送去机翻）。

### 7.2 词典规范化细节

```js
canonical = text
  .replace(/\u00a0/g, ' ')   // 不换行空格
  .replace(/…/g, '...')      // 省略号统一
  .replace(/\s+/g, ' ')
  .trim()
  .toLowerCase()
```

因此 `SIGN IN`、`  code  `、`Search or jump to…` 都能命中；普通句子（`Hello world`）不会误命中。

## 8. DOM 遍历与跳过策略

### 8.1 文本遍历

`walker.scanText(root, visit)` 使用 `document.createTreeWalker(root, SHOW_TEXT, filter)`：

- 跳过纯空白文本；
- 跳过 `platform.isSkipped(parent)` 的节点。

### 8.2 跳过规则

`platform.js` 分两层：

**标签层（检查所有祖先）**

```text
SCRIPT STYLE NOSCRIPT TITLE CODE PRE KBD SAMP TEXTAREA INPUT
SVG MATH CANVAS IFRAME VIDEO AUDIO OBJECT EMBED TEMPLATE
```

必须检查祖先，因为语法高亮会把代码包成：

```html
<code><span class="pl-smi">this</span></code>
```

**选择器层**

- 代码/差异视图：`.blob-code`、`.diff-line-row`、`.diff-text`、`.prism-code` 等；
- 用户标识：`.user-mention`、`.team-mention`、`[data-hovercard-type="user"]` 等；
- 分支/SHA/文件：`.branch-name`、`.commit-sha`、`[role="rowheader"]`、`.js-navigation-open` 等；
- 标签/主题：`.IssueLabel`、`.topic-tag`；
- 其他：`relative-time`、`time-ago`、`.octicon`、`[translate="no"]`；
- 扩展自己的控件 `#ghzb-host`。

### 8.3 正文区

`CONTENT_SELECTOR` 覆盖：

```text
.markdown-body .comment-body .js-comment-body .js-issue-title
.markdown-title .repository-description [itemprop="description"]
.commit-title .commit-desc .commit-message [data-testid="issue-body"]
[data-testid="issue-title"] [data-testid="readme"] .release-body
.release-header .discussion-body .gh-header-title .TimelineItem-body
.js-discussion
```

只有命中这些区域的文本才允许机翻；普通界面文本只走词典/规则。

### 8.4 属性扫描

`walker.scanAttributes` 扫描：

```text
placeholder title aria-label alt
input[type=submit|button|reset].value
```

属性只走词典/规则，不做机翻。`<input>` / `<textarea>` 本身被跳过，但其 `placeholder` 允许翻译：`isAttributeSkipped` 对输入元素检查其父元素是否被跳过。

## 9. 动态页面适配

### 9.1 为什么监听 documentElement

GitHub Turbo 导航可能替换整个 `<body>`。如果监听 `document.body`，body 被替换后 observer 仍然绑在旧的、已脱离文档的 body 上，后续内容不会再翻译。

因此：

- `MutationObserver` 监听 `document.documentElement`；
- 悬浮控件也挂到 `documentElement`，body 替换后仍存在；
- `content.js` 在 `turbo:load` / `turbo:render` / `pjax:end` / `popstate` 后重新检查并 `engine.refresh()`。

### 9.2 防抖与批处理

| 用途 | 延迟 | 上限 |
| --- | --- | --- |
| 新增节点扫描 | 120ms | 超过 40 个根节点或包含 body 时改为全页扫描 |
| 机翻请求 | 320ms | 单批 40 条 |
| 缓存落盘 | 700ms | 内存缓存最多 4000 条 |
| 并发请求 | — | 最多 2 个 |

### 9.3 characterData 自变更识别

引擎自己写入时也会触发 `characterData`。处理逻辑通过 `record.applied` 判断：

- 当前值 === `applied`：这是自己刚写的，忽略；
- 否则：GitHub 改了内容，删除旧记录并重新翻译。

这避免了“翻译 → observer → 再翻译”的循环。

## 10. 设置与存储

### 10.1 存储分区

| 键 | 区域 | 内容 |
| --- | --- | --- |
| `ghzb:settings` | `chrome.storage.sync` | mode、provider、translateContent、targetLang、openaiBaseUrl、openaiModel、deeplPlan、azureRegion |
| `ghzb:local` | `chrome.storage.local` | `{ keys: { deepl, azure, openai } }` |
| `ghzb:cache` | `chrome.storage.local` | 译文缓存 `hash → { v, t }` |

密钥只进 `local`，不参与跨设备同步。`settings.normalize` 会：

- 校验 mode / provider，非法值回退默认；
- 把旧版单一 `apiKey` 迁移到对应 provider 的 `keys`；
- 计算当前 provider 的 `apiKey` 供 providers 使用；
- 统一 trim、去掉 baseUrl 末尾 `/`。

### 10.2 消息协议

| 消息 | 方向 | 请求 | 响应 |
| --- | --- | --- | --- |
| `ghzb:translate` | 内容脚本 → 后台 | `{ texts: string[] }` | `{ ok, translations }` / `{ ok:false, error }` |
| `ghzb:test` | 设置页 → 后台 | `{ settings }` | `{ ok, sample }` / `{ ok:false, error }` |
| `ghzb:clear-cache` | 设置页 → 后台 | — | `{ ok }` |
| `ghzb:cache-size` | 设置页 → 后台 | — | `{ ok, size }` |
| `ghzb:mode` | 后台 → 内容脚本 | `{ mode }` | 无 |

### 10.3 快捷键

`manifest.commands.cycle-mode` 绑定 `Alt+Shift+Z`。后台收到 `chrome.commands.onCommand` 后：

1. 读取当前设置；
2. `nextMode` 计算下一档（`en → zh → bi → en`）；
3. 写入 sync；
4. 向当前活动标签页发送 `ghzb:mode`。

内容脚本同时监听 `storage.onChanged`，所以即使消息未送达，模式也会同步。

## 11. 机器翻译子系统

### 11.1 统一接口

```ts
translate(settings, texts: string[]): Promise<string[]> // 必须等长
```

### 11.2 服务差异

| 服务 | 端点 | 鉴权 | 批量 | 备注 |
| --- | --- | --- | --- | --- |
| Google | `translate.googleapis.com/translate_a/single` | 无 | 逐条（每条再按 1400 字符切分） | 公开接口，部分网络不可用 |
| DeepL | `api(-free).deepl.com/v2/translate` | `auth_key` | 表单重复 `text` | Free/Pro 域名不同 |
| Azure | `api.cognitive.microsofttranslator.com/translate` | 订阅密钥 + 区域 | JSON 数组 | `from=en&to=zh-Hans` |
| OpenAI 兼容 | `{baseUrl}/chat/completions` | Bearer | 一次 40 条 | 强制 JSON 数组输出，温度 0 |

### 11.3 超时与错误

- 所有请求 30s 超时（`AbortController`）；
- 401/403 → 密钥无效或权限不足；
- 429 → 请求过于频繁；
- 5xx → 服务不可用；
- 网络异常/超时 → 中文错误消息；
- 任一 provider 抛错 → 本批文本加入 `failed`，保留英文，状态点变黄。

### 11.4 缓存

```text
cacheKey = provider + '|' + targetLang + '|' + djb2Hash(text).toString(36) + '|' + text.length
value    = { v: 译文, t: 时间戳 }
```

- 命中直接返回；
- 只缓存译文与原文不同的结果；
- 超过 4000 条按时间戳淘汰最旧；
- 落盘 700ms 防抖，减少写入次数；
- 设置页可一键清除。

### 11.5 降级策略

- 机翻失败：保留英文，并记录失败，避免反复请求；
- provider 切换 / 正文开关变化：清空 `failed` / 队列并重新扫描；
- 离线模式：`canMachineTranslate` 直接 false，不产生任何网络请求。

## 12. 界面

### 12.1 悬浮控件

- 宿主：`#ghzb-host`，`position: fixed`，右下角，`z-index: 2147483646`；
- Shadow DOM：`attachShadow({ mode: 'open' })`，样式用 `CSSStyleSheet` + `adoptedStyleSheets`，失败时回退 `<style>`；
- 内容：品牌圆点（状态）、原文/中文/对照三个按钮、分隔线、设置齿轮；
- 状态点：灰=离线/就绪，蓝=机翻中，绿=机翻完成，黄=失败；
- 打印时 `display:none`；
- 宽度 < 480px 时缩小。

### 12.2 弹出页

- 320px 宽；
- 三档模式按钮；
- 当前引擎与一句话说明；
- 「翻译正文内容」开关；
- 「设置」按钮打开选项页。

### 12.3 设置页

- 模式卡片（radio）；
- 引擎下拉与按引擎显示的字段；
- 密钥显示/隐藏切换；
- 保存 / 测试连接 / 状态提示；
- 缓存大小 / 清除缓存；
- 隐私说明与安装提示；
- 自定义 OpenAI 兼容地址时通过 `chrome.permissions.request` 申请该域名权限。

### 12.4 可访问性

- 按钮使用原生 `<button>`；
- 模式按钮带 `aria-pressed`；
- 状态区域 `role="status"` + `aria-live="polite"`；
- 焦点可见 `:focus-visible`；
- 支持 `prefers-reduced-motion`。

## 13. 隐私与安全

- **最小权限**：只申请 `storage`；GitHub 内容脚本匹配；翻译服务域名白名单；自定义接口用 `optional_host_permissions` 动态申请。
- **默认零联网**：离线词典完全本地。
- **数据最小化**：机翻只发当前可见、去重后的正文文本，不发 HTML、Cookie、账号。
- **密钥隔离**：只存 `storage.local`，不写 sync；不写日志；不注入页面。
- **DOM 安全**：不使用 `innerHTML` 构造扩展 UI（齿轮 SVG 用 `createElementNS`）；不使用 `eval` / `new Function`；不改页面脚本。
- **还原保护**：只还原仍然等于自己写入值的节点，避免覆盖 GitHub 的新内容。
- **失败安全**：机翻失败保留英文，不展示错误中文。

## 14. 性能

| 场景 | 成本 | 控制手段 |
| --- | --- | --- |
| 首次全页扫描 | O(文本节点数 × 祖先深度) | `closest` 简单选择器；只扫一次 |
| 词典查找 | O(1) Map | 规范化后查表 |
| 规则匹配 | 逐条正则，最多约 20 条 | 先词典后规则；命中即返回 |
| 动态扫描 | 按新增子树 | 120ms 防抖、40 根节点上限 |
| 机翻 | 网络 | 320ms 防抖、40 条/批、2 并发、缓存 |
| 还原 | O(记录数) | 只遍历仍然连接的节点 |

体验目标：普通 GitHub 页面首次翻译不阻塞交互；机翻在后台异步完成，未完成时保持英文。

## 15. 测试与质量

### 15.1 单元测试（36 项）

| 文件 | 覆盖 |
| --- | --- |
| `tests/dictionary.test.js` | 词条数量、重复、译文合法性、核心术语、规范化查找 |
| `tests/patterns.test.js` | 相对时间、日期、数量、分页、Issue/PR 文案、防误伤 |
| `tests/engine.test.js` | 三模式、结构不变、逐字还原、空白、机翻、失败、动态导航、body 替换、代码跳过、option、CJK |
| `tests/settings.test.js` | 默认值、非法值回退、密钥隔离、旧字段迁移、存储读写 |
| `tests/providers.test.js` | Google 拼接/切分、DeepL、Azure、OpenAI、JSON 解析、401 错误 |

运行：

```bash
npm test
```

> 使用 `node --test --test-isolation=none`，因为测试文件在单进程内共享 jsdom 全局；在受限沙箱里避免 worker 进程 spawn 问题。

### 15.2 渲染验证

`tests/harness.html` 加载真实内容脚本，并模拟 `chrome` API：

- 三种模式切换；
- DOM 结构不变；
- 切回原文 `innerHTML` 完全一致；
- 动态插入导航后自动翻译；
- 代码、@用户名、分支名不被改动。

### 15.3 页面审计

- `scripts/audit-dom.mjs`：对单个保存的 GitHub HTML 统计命中率、结构、还原；
- `scripts/audit-untranslated.mjs`：对一批页面列出仍是英文的 UI 候选，用于补词典；
- 两者都使用 jsdom + 真实引擎，不需要登录。

### 15.4 结构检查

```bash
npm run check
```

检查：manifest 引用文件、图标、内容脚本顺序、JS 语法、版本一致、词典唯一性。

## 16. 构建与发布

- 无打包步骤：扩展直接加载仓库根目录。
- 修改代码后：`edge://extensions` → 刷新扩展 → 刷新 GitHub 页面。
- 版本号同步：`manifest.json` 与 `package.json` 必须一致（`npm run check` 校验）。
- 发布：提交并推送 `main`，打语义化 tag（如 `v1.0.1`）。

## 17. 已知限制与风险

1. **GitHub 改版**：class 名变化会导致某些区域漏译；不会产生错误中文，但需要更新选择器。
2. **Shadow DOM**：`<relative-time>` 等自定义元素的时间文本在 Shadow DOM 内，当前不翻译。
3. **登录后页面**：设置、通知、组织后台等需要登录，自动化审计覆盖不足，主要靠词典兜底与用户反馈。
4. **机翻质量**：取决于服务商；术语优先使用词典。
5. **长文本**：对照模式会变长，可能增加换行。
6. **性能**：超大页面（数千节点）首次扫描有一次性成本；已用防抖与批量控制。

## 18. 扩展指南

### 18.1 新增术语

在 `src/core/dictionary.js` 对应区块添加：

```js
['New term', '新术语'],
```

规则：

- 英文整条、中文整条，不要首尾空格；
- 同一英文只保留一条；
- 专有名词可保留英文（如 `Codespaces`）；
- 运行 `npm test` 与 `npm run check`。

### 18.2 新增规则

在 `src/core/patterns.js` 的 `RULES` 中加函数，返回字符串或 `null`；越具体的规则越靠前。

### 18.3 新增翻译服务

1. 在 `src/providers.js` 写 `translate(settings, texts)`；
2. 注册到 `providers`；
3. 在 `manifest.json` 的 `host_permissions` 加域名；
4. 在 `settings.js` 的 `PROVIDERS` / `SECRET_PROVIDERS` 注册；
5. 更新设置页下拉、字段、`popup` 文案；
6. 补 providers 单测。

### 18.4 新增跳过/正文/紧凑选择器

修改 `src/core/platform.js` 的三个数组；补一条引擎测试模拟该结构。

## 19. 关键决策记录

| 决策 | 原因 |
| --- | --- |
| 只改文本节点，不包 `<span>` | 保持 DOM 结构，兼容 React/Turbo，还原简单 |
| 词典整条精确匹配 | 避免把正文普通单词误译成术语 |
| 监听 `documentElement` | Turbo 替换 body 后 observer 不失效 |
| 悬浮控件挂 `documentElement` | body 被替换后控件仍存在 |
| 对照模式紧凑控件只中文 | 防止按钮/导航被英文撑破 |
| 正文才允许机翻 | 控制隐私、成本与误译风险 |
| 密钥只存 local | 不跨设备同步，降低泄露面 |
| 失败保留英文 | 宁可少译，不出错误中文 |
| 缓存按 provider + 文本 | 换引擎不串译文 |

## 20. 文件与行号索引

> 行号基于 v1.0.1 当前提交，修改代码后可能偏移，仅供定位。

| 文件 | 行数 | 关键位置 |
| --- | --- | --- |
| `manifest.json` | 71 | 内容脚本 43–62，命令 63–70 |
| `src/core/settings.js` | 131 | normalize 42–65，save 79–97 |
| `src/core/dictionary.js` | 1047 | 词条 12–1015，查找 1017–1045 |
| `src/core/patterns.js` | 325 | 规则 108–305，入口 307–320 |
| `src/core/platform.js` | 139 | 跳过 7–67，正文 69–90，紧凑 92–119 |
| `src/core/walker.js` | 84 | 文本 27–54，属性 56–79 |
| `src/core/engine.js` | 455 | 渲染 231–245，还原 261–281，监听 393–439 |
| `src/content.js` | 344 | 工具栏 142–222，初始化 299–343 |
| `src/background.js` | 176 | 翻译 56–100，路由 102–150 |
| `src/providers.js` | 204 | 四个 provider 54–193 |
| `src/options/options.js` | 268 | 保存 139–166，测试 168–200 |
| `src/popup/popup.js` | 66 | 初始化 33–63 |
| `tests/engine.test.js` | 230 | 8 个测试 |
| `scripts/make-icons.mjs` | 194 | PNG 编码 18–62，绘制 64–157 |

---

文档随代码维护；修改架构或行为时请同步更新本文件。
