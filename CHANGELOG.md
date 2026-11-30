# 更新日志

## 1.0.1 — 2026-12-01

- 修复语法高亮把代码包在 `<code><span>` 中时跳过失效的问题：代码与 diff 中的标识符不再被误译。
- 原生 `<select>` 下拉选项现在也会翻译（`value` 保持不变）。
- 新增 300+ 条界面术语：Issue / PR / Release、提交对比、分支表格、文件树、Actions 运行、Security、设置页、Marketplace 分类、错误提示等。
- 新增「N 个表情 / N 人回应 / Copy full SHA / Lines changed / 工作流运行 / 自动刷新」等结构化规则。
- 新增漏译审计脚本 `scripts/audit-untranslated.mjs`。
- 测试增至 36 项。

## 1.0.0 — 2026-11-30

首个版本。

- 悬浮按钮三档切换：原文 / 中文 / 中英对照，快捷键 `Alt + Shift + Z`。
- 700+ 条 GitHub 界面术语词典，覆盖导航、仓库、议题、PR、Actions、设置、通知、发行版、官网导航等。
- 数量、日期、相对时间、分页等结构化文案规则。
- 非破坏式 DOM 翻译：只替换文本节点与 placeholder/title/aria-label/alt，支持逐字还原。
- 跳过代码、用户名、分支名、提交 SHA、标签、文件名等标识符。
- 可选机器翻译：Google / DeepL / Azure / OpenAI 兼容接口，正文按需翻译，失败保留英文。
- 本地译文缓存、缓存清理、连接测试。
- 跟随 GitHub Turbo 局部刷新，动态内容自动翻译；即使整个 `body` 被替换也能继续工作。
- 36 项单元测试与真实浏览器渲染验证。
