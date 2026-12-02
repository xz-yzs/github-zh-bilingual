<p align="center">
  <img src="src/icons/icon128.png" width="88" height="88" alt="GitHub 中英助手图标" />
</p>

<h1 align="center">GitHub 中英助手</h1>

<p align="center">
  GitHub 网页中英双语 Edge 扩展：随时切换「原文 / 中文 / 中英对照」，只换文字，不动页面结构。
</p>

<p align="center">
  <a href="https://github.com/xz-yzs/github-zh-bilingual">github.com/xz-yzs/github-zh-bilingual</a>
  · MIT License · Manifest V3
</p>

---

## 文档

- [技术设计文档](docs/TECHNICAL.md)：架构、翻译算法、存储与消息协议、隐私安全、测试与扩展指南。

## 为什么做这个扩展

GitHub 的界面术语（Repository、Pull request、Issue、Fork、Rebase…）对中文用户并不总是直观，而浏览器整页翻译经常会：

- 把代码、用户名、分支名一起翻掉；
- 打乱按钮宽度、表格和代码块布局；
- 把同一个术语翻成好几种说法。

这个扩展只做一件事：**精确替换可见文字，随时可逆，绝不插入或删除页面元素**。

## 功能

- **三档随时切换**：右下角悬浮按钮，或 `Alt + Shift + Z`，或点击工具栏图标。
- **界面术语精准**：内置 900+ 条 GitHub 官方中文术语，不联网、不误译。
- **原文逐字还原**：切回「原文」时，文本与属性恢复原样，不残留翻译痕迹。
- **不破坏格式**：只修改文本节点和少量属性（placeholder / title / aria-label / alt），不增删 DOM。
- **正文可选机翻**：README、议题、评论、提交说明等长文本，可接入 Google / DeepL / Azure / OpenAI 兼容接口。
- **代码安全**：代码块、行内代码、用户名、分支名、提交 SHA、标签、文件名一律跳过。
- **隐私优先**：默认离线；只有你主动启用机器翻译后，才会发送待翻译的可见文本。
- **本地缓存**：译文缓存在本机，可一键清除。

## 安装（Edge）

1. 克隆或下载本仓库：
   ```bash
   git clone https://github.com/xz-yzs/github-zh-bilingual.git
   ```
2. 打开 `edge://extensions`。
3. 打开左下角「开发人员模式」。
4. 点击「加载解压缩的扩展」，选择包含 `manifest.json` 的仓库根目录。
5. 建议点击工具栏的拼图图标，把「GitHub 中英助手」固定到工具栏。
6. 打开任意 GitHub 页面，右下角会出现切换器。

Chrome 安装方式相同：`chrome://extensions` → 开发人员模式 → 加载已解压的扩展程序。

> 未上架扩展商店，因此需要以「解压扩展」方式加载。更新代码后，在扩展管理页点击刷新即可。

## 使用

| 入口 | 操作 |
| --- | --- |
| 悬浮按钮 | 右下角「原文 / 中文 / 对照」，点击立即切换 |
| 快捷键 | `Alt + Shift + Z` 循环切换三档 |
| 工具栏图标 | 打开弹出页，切换模式、开关正文翻译 |
| 设置页 | 选择机器翻译引擎、填写密钥、清除缓存 |

### 三种模式

| 模式 | 界面术语 | 正文内容 | 适用场景 |
| --- | --- | --- | --- |
| **原文** | 英文 | 英文 | 对照、复制、截图 |
| **中文** | 中文 | 中文（启用引擎后） | 日常阅读 |
| **中英对照** | 中文 | `中文 ｜ English` | 学习术语、核对翻译 |

对照模式下有一个刻意设计：**按钮、导航、标签等紧凑控件只显示中文**，正文才显示中英对照。否则英文会把按钮撑成两行，反而破坏原布局。所有英文都可以通过切回「原文」完整看到。

## 机器翻译（可选）

默认是「离线词典」：只翻译界面术语，不联网。要翻译 README、议题正文、评论这类自由文本，请在设置中选择引擎：

| 引擎 | 是否需要密钥 | 说明 |
| --- | --- | --- |
| 离线词典 | 否 | 默认。900+ 条术语 + 数量/日期/相对时间规则，零联网 |
| Google 翻译 | 否 | 使用公开接口，部分网络环境不可用 |
| DeepL | 是 | 支持 Free / Pro，质量稳定 |
| Azure Translator | 是 | 需要密钥，可选区域 |
| OpenAI 兼容接口 | 是 | 支持 OpenAI、DeepSeek 等兼容 `/chat/completions` 的服务 |

启用后，扩展只会翻译**正文区域**：README、议题/PR 标题与正文、评论、提交说明、讨论、发行说明。并且：

- 代码块、行内代码、链接 URL、用户名、分支名、SHA、文件名不会发送；
- 单次最多 40 条、80 条总上限，避免一次性发送整页；
- 请求失败时保留英文原文，并在悬浮按钮上用黄点提示；
- 译文按「引擎 + 文本」缓存在本地，重复页面直接命中缓存。

### 配置示例

**DeepSeek**（OpenAI 兼容）：

- 接口地址：`https://api.deepseek.com`
- 模型：`deepseek-chat`
- API Key：在 DeepSeek 控制台创建

**OpenAI**：

- 接口地址：`https://api.openai.com/v1`
- 模型：`gpt-4o-mini` 或其他可用模型

保存自定义接口地址时，浏览器会申请访问该域名的权限，这是 MV3 的正常流程。

## 隐私

- 选择「离线词典」时，扩展**不会发起任何网络请求**。
- 启用机器翻译后，只发送需要翻译的可见文本，不发送账号、Cookie 或整页 HTML。
- API Key 只保存在本机 `chrome.storage.local`，不参与跨设备同步。
- 译文缓存保存在本机，可在设置页清除。
- 扩展不包含分析、埋点或远程配置。

## 项目结构

```text
github-zh-bilingual/
├── manifest.json              # MV3 清单
├── docs/
│   └── TECHNICAL.md           # 技术设计文档
├── src/
│   ├── background.js          # Service Worker：翻译调度、缓存、快捷键
│   ├── providers.js           # Google / DeepL / Azure / OpenAI 适配
│   ├── content.js             # 内容脚本：悬浮按钮、消息、Turbo 导航
│   ├── content.css            # 仅作用于扩展悬浮控件
│   ├── core/
│   │   ├── settings.js        # 设置读写（sync + local）
│   │   ├── dictionary.js      # GitHub 术语词典
│   │   ├── patterns.js        # 数量 / 日期 / 相对时间规则
│   │   ├── platform.js        # 跳过区域、正文区域、紧凑控件选择器
│   │   ├── walker.js          # 只读 DOM 遍历
│   │   └── engine.js          # 非破坏式替换、还原、机翻队列
│   ├── options/               # 设置页
│   ├── popup/                 # 工具栏弹出页
│   └── icons/                 # 图标（脚本生成）
├── scripts/
│   ├── make-icons.mjs         # 纯 Node 生成 PNG/SVG 图标
│   ├── validate-extension.mjs # manifest / 文件 / 语法检查
│   └── audit-untranslated.mjs # 漏译排查（对保存的页面跑词典）
└── tests/
    ├── *.test.js              # 36 项单元测试
    └── harness.html           # 真实浏览器渲染验证
```

## 开发

需要 Node.js 20+。

```bash
npm install       # 安装 jsdom（仅测试用）
npm test          # 运行单元测试
npm run check     # 检查 manifest、文件引用、JS 语法、词典唯一性
npm run icons     # 重新生成图标
```

### 设计约束

1. **只改文本**：`Text.nodeValue` 与 4 类属性；不 `innerHTML`、不包裹元素、不复制节点。
2. **可逆**：每条修改都记录原文，切回「原文」时逐条还原；元素被 GitHub 替换时自动放弃旧记录。
3. **只译确定的**：词典整条匹配才翻译，规则只匹配完整结构；其余正文才交给机翻。
4. **跳过标识符**：代码、用户名、分支、标签、文件路径、SHA 永不翻译。
5. **跟随 Turbo**：MutationObserver + `turbo:load` 处理 GitHub 的局部刷新。

### 渲染验证

打开 `tests/harness.html`（本地文件即可），页面会加载真实的内容脚本，并用模拟 `chrome` API 验证：

- 三种模式切换；
- DOM 结构不变；
- 切回原文后 `innerHTML` 完全一致；
- 动态插入的导航能被翻译；
- 代码、@用户名、分支名不被改动。

页面底部会输出 JSON 报告，全部为 `true` 即通过。

## 已知限制

- GitHub 会不定期改版，若某块区域漏译，通常是选择器需要更新；**漏译时保留英文，不会出现错误中文**。
- 时间戳使用 GitHub 的 `<relative-time>` 自定义元素（Shadow DOM），部分场景保持英文。
- 用户自定义的标签、主题、仓库名、issue 标题中的专有名词不会被词典翻译。
- 中英对照模式下，长段正文会明显变长，可能增加换行；这是对照模式本身的取舍。
- 机器翻译质量取决于所选服务商；术语类文本优先使用内置词典。

## 常见问题

**为什么 README / 议题正文没有翻译？**  
默认是离线词典，只覆盖界面术语。到设置页选择机器翻译引擎并填写密钥，再开启「翻译正文内容」。

**Google 引擎测试失败？**  
该公开接口在部分网络环境不可用，属于预期情况；可改用 DeepL、Azure 或 OpenAI 兼容接口。

**切换模式后按钮变宽了？**  
请使用「中文」模式；「对照」模式为保护布局，只对正文显示双语，按钮仍为中文。

**会不会把我的页面内容传到服务器？**  
只有你主动启用机器翻译时，才会发送正文中需要翻译的文本；默认离线，不发送任何内容。

**更新代码后要重新加载扩展吗？**  
需要。在 `edge://extensions` 中点击该扩展的刷新按钮，然后刷新 GitHub 页面。

## 参与贡献

欢迎提交 Issue 或 PR 补充 GitHub 术语、修复选择器、增加新的翻译引擎。修改词典后请运行：

```bash
npm test && npm run check
```

## License

[MIT](LICENSE)
