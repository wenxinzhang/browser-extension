# 智能体助手（Chrome 扩展 · Manifest V3）

> 侧边栏形态的浏览器 AI 助手。**无需自建后端**，填入你自己的模型 API Key 即可对话，密钥只存本地。
> 具备网页问答、长期记忆、技能快捷指令、MCP 工具接入，以及可自动操作网页的智能体任务模式。

- **技术栈**：Vue 3 + TypeScript（strict）+ Vite + [@crxjs/vite-plugin](https://github.com/crxjs/chrome-extension-tools)
- **形态**：Chrome 侧边栏（Side Panel）+ 独立设置页（Options）+ 内容脚本（划词解释）
- **数据**：全部本地。设置存 `chrome.storage.local`，会话/消息/任务存 IndexedDB

## 界面预览

| 对话助手（侧边栏） | 模型设置 |
|:---:|:---:|
| ![对话助手侧边栏](./screenshots/sidepanel-assistant.png) | ![模型设置](./screenshots/model-settings.png) |
| **Skills 管理** | **记忆中心** |
| ![Skills 管理](./screenshots/skills.png) | ![记忆中心](./screenshots/memory.png) |

> 界面为原型演示图，示例内容与密钥均为占位。

## 核心能力

扩展提供两种工作模式：

### 1. 对话助手
- **多模型流式对话**：OpenAI 兼容（含 Ollama / LM Studio）、Anthropic Claude、Google Gemini，多套配置随时切换。
- **网页问答**：用 Readability 提取当前页正文，一键附加到上下文做问答 / 总结。
- **长期记忆**：自动抽取偏好与事实，按相关性注入后续对话，可在设置页统一管理。
- **技能快捷指令**：内置技能 + 自定义技能（预设指令 + 上下文需求），聊天框斜杠命令触发。
- **工具循环（function calling）**：模型可调用内置工具与 MCP 远程工具，全过程受工具权限闸门约束。
- **意图路由**：输入自动分流到 `chat / knowledge / web / agent` 四条车道，判不准时安全降级到普通对话。

### 2. 智能体任务
一句话下达任务，由 **Planner / Navigator / Validator** 多智能体编排，自动在页面上执行点击、输入、滚动、导航等操作完成目标：
- 全过程时间线可视化，可随时暂停 / 停止；
- 只执行封装好的白名单动作，**不执行任意 JS**；
- 敏感输入（密码 / 验证码 / 银行卡等）拒绝自动填写；
- 高风险操作（点击、支付 / 删除类深链导航）执行前需用户确认。

## 环境要求

| 项目 | 要求 |
|------|------|
| Node.js | ≥ 18（建议 20 LTS）|
| 包管理器 | npm |
| 浏览器 | Chrome / Edge 等 Chromium 内核，**版本 ≥ 116**（`manifest.json` 声明的最低版本）|
| 模型 | 一个可用的模型 API（OpenAI 兼容 / Claude / Gemini），或本地 Ollama / LM Studio |

## 快速开始

所有命令都在**仓库根目录**执行（本仓库根目录即扩展目录，无需 `cd` 子目录）。

```bash
# 1. 安装依赖（crxjs beta 与 Vite 7 存在 peer 依赖差异，需加此标志）
npm install --legacy-peer-deps

# 2. 构建，产物输出到 dist/
npm run build
```

加载到浏览器：

1. 打开 `chrome://extensions`（Edge 为 `edge://extensions`）；
2. 打开右上角「**开发者模式**」；
3. 点「**加载已解压的扩展程序**」，选择项目下的 `dist` 目录；
4. 固定扩展图标，点击即可打开侧边栏。

## 开发调试

```bash
npm run dev          # vite build --watch，改动自动重建
```

监听模式下改动会自动重建 `dist/`，回到 `chrome://extensions` 点该扩展的「刷新」按钮即可生效。

> 提示：`vite build --watch` 每次会重新生成产物哈希，若侧边栏出现白屏，重新打开侧边栏（关闭再点图标）或刷新扩展即可恢复。

可用脚本：

| 命令 | 作用 |
|------|------|
| `npm run build` | 生产构建，输出 `dist/` |
| `npm run dev` | 监听构建（开发热更新）|
| `npm run type-check` | `vue-tsc --noEmit` 全局类型检查 |
| `npm run test` | `vitest run` 运行单元测试 |

## 配置与使用

### 首次配置模型（必需）

1. 点扩展图标打开侧边栏，进入「设置」（或右键扩展图标 → 选项，打开独立设置页）；
2. 在「**模型设置**」新增一套配置，填写：
   - **Provider**：`openai`（含 Ollama / LM Studio 等 OpenAI 兼容服务）/ `claude` / `gemini` / `ollama`；
   - **API 地址（endpoint）**：模型服务地址；
   - **API Key**：你的密钥（本地 Ollama 可留空）；
   - **模型 ID**：如 `gpt-4o` / `claude-3-5-sonnet` / `gemini-1.5-pro` 等；
3. 保存并**选中**该配置作为当前模型。

> 密钥与 MCP 鉴权头只写入 `chrome.storage.local`，不会外发。

### 日常使用

- **对话**：直接提问；点「附加本页」就当前网页做问答 / 总结；用斜杠命令触发技能。
- **网页划词解释**：在任意网页选中文本，触发内容脚本的解释能力。
- **智能体任务**：切到「智能体任务」模式，用一句话下达目标（如"在某站搜索并整理前三条结果"），观察时间线执行，必要时暂停 / 停止。
- **首次操作外部站点**：会弹出该域名的权限请求，允许后才会注入执行（默认不持有站点权限）。

### 设置页分区

独立设置页（Options）包含以下分区：

| 分区 | 说明 |
|------|------|
| 基础设置 | 通用偏好 |
| 模型设置 | 多套模型配置的增删改与切换 |
| Skills 管理 | 内置 / 自定义技能的触发规则、权限、测试与版本 |
| 记忆中心 | 长期记忆的查看、编辑、关系与建议审核 |
| 工具权限 | 内置工具的启停、超时等运行时策略（作用于工具闸门）|
| 运行日志 | 模型调用 / 工具调用 / 任务执行的可观测记录 |
| 安全策略 | 浏览器动作的安全规则引擎 |
| MCP Server | 连接远程 HTTP / SSE MCP Server，其工具并入可调用工具集 |
| 备份与同步 | 本地 / 云端备份（部分能力为骨架，见「已知限制」）|
| 导入 / 导出设置 | 配置迁移 |

## 目录结构

```
browser-extension/
├── manifest.json                # MV3 清单（sidePanel/scripting/tabs/storage/alarms/downloads）
├── vite.config.ts               # crxjs + Vue 构建配置
├── src/
│  ├── background/               # service worker（打开侧边栏等后台入口）
│  ├── content/                  # 内容脚本（划词解释、echarts 渲染）
│  ├── sidepanel/                # 侧边栏应用（聊天 / 任务主界面）
│  │  ├── ui/                    # 视图组件（ChatView/Composer/TaskTimeline 等）
│  │  ├── composables/           # 状态与逻辑单例（useChat/useAgent 等）
│  │  └── commands/              # 斜杠命令注册表
│  ├── options/                  # 独立设置页（options.html）
│  │  └── settings/              # 各分区（models/skills/memory/tools/logs/security…）
│  ├── core/                     # 与 UI 无关的领域核心
│  │  ├── router/                # 意图路由（chat/knowledge/web/agent 四车道）
│  │  ├── agent/                 # 多智能体执行（planner/navigator/validator）
│  │  ├── browser/               # 浏览器动作层（actions/domTree/highlight）
│  │  ├── llm/                   # 模型适配（openai/claude/gemini/ollama）
│  │  ├── tools/                 # 工具注册表 + 权限闸门（toolGate）
│  │  ├── security/              # 安全策略引擎
│  │  ├── memory/                # 长期记忆（抽取/存储/同步/建议）
│  │  ├── skills/                # 技能服务
│  │  ├── mcp/                   # MCP 客户端
│  │  ├── log/                   # 运行日志
│  │  └── store/                 # chrome.storage + IndexedDB 封装
│  └── shared/                   # 跨端共享协议
├── scripts/                     # 构建辅助脚本（如图标生成）
└── tests/                       # vitest 单元测试
```

## 打包与发布

`dist/` 是可直接「加载已解压扩展」的产物。若要分发或上架，按以下方式打包：

### 打包为 ZIP（上架 Chrome 应用商店 / Edge 加载项）

```bash
npm run build
# 将 dist 目录压缩为 zip 后上传到开发者后台
```

- Chrome 应用商店：在 [Chrome Web Store 开发者后台](https://chrome.google.com/webstore/devconsole) 创建条目，上传 `dist/` 打包的 zip。
- Edge 加载项：在 [Microsoft Partner Center](https://partner.microsoft.com/dashboard/microsoftedge) 提交同一份 zip。

### 打包为 .crx（自托管分发）

`.crx` 是带签名的安装包，需要一份私钥（`*.pem`）：

- 首次可用 Chrome「扩展程序」页的「打包扩展程序」生成 `.crx` 与 `.pem`；
- 后续用同一份 `.pem` 保持扩展 ID 稳定。

> ⚠️ **私钥安全**：`*.pem` 已在 `.gitignore` 中忽略，**绝不能入库或泄露**。私钥泄露需重新生成密钥并作废旧包（扩展 ID 会变）。

## 权限说明

`manifest.json` 申请的权限及用途：

| 权限 | 用途 |
|------|------|
| `sidePanel` | 提供侧边栏主界面 |
| `scripting` | 向目标页注入执行浏览器动作 |
| `tabs` | 读取标签页信息、管理导航 |
| `storage` | 本地存储设置与密钥 |
| `alarms` | 定时任务（如备份调度）|
| `downloads` | 导出 / 下载能力 |
| `host_permissions` | 固定授予 `github.com` / `api.github.com`（备份到 GitHub）|
| `optional_host_permissions` | `http(s)://*/*`，**动态按需申请**，默认不持有 |

## 安全与隐私

- **数据本地化**：所有配置、会话、记忆均存本地（`chrome.storage.local` + IndexedDB），不上传到任何第三方服务器。
- **密钥不外发**：模型 API Key、MCP 鉴权头只存本地；请自行注意扩展环境下的密钥保管风险。
- **白名单动作**：智能体只执行封装好的浏览器动作，不执行任意 JS。
- **导航限制**：仅允许 `http(s)`，拒绝 `javascript:` / `data:` / `file:` 及浏览器内部页。
- **敏感输入保护**：密码 / 验证码 / 银行卡 / CVV 等字段拒绝自动填写。
- **危险操作确认**：点击类动作及支付 / 删除类深链导航，开启确认时执行前需用户批准。
- **可立即停止**：对话与任务均可随时中断。

## 已知限制

- 部分「备份与同步」、本地知识库 RAG 等能力当前为骨架，尚未完全接线，请勿据目录 / 类型定义误判为已完备。
- 智能体自动化受站点结构影响，复杂页面可能需要人工介入或多轮尝试。

## 常见问题

**Q：`npm install` 报 peer 依赖冲突？**
A：加 `--legacy-peer-deps`。这是 crxjs beta 与 Vite 7 的已知差异。

**Q：改了代码但扩展没变化？**
A：确认 `npm run dev` 在运行，然后到 `chrome://extensions` 点该扩展的「刷新」；侧边栏白屏时重新打开侧边栏。

**Q：必须联网 / 有后端吗？**
A：扩展本身无后端。是否联网取决于你配置的模型——用本地 Ollama 可完全离线（除非任务需要访问网页）。

**Q：能用在 Edge 上吗？**
A：可以，Chromium 内核 ≥ 116 均可，`edge://extensions` 加载方式相同。

## 贡献

欢迎 Issue 与 PR。提交前请确保：

```bash
npm run type-check   # 无类型错误
npm run test         # 测试通过
npm run build        # 构建成功
```

提交信息遵循 [Conventional Commits](https://www.conventionalcommits.org/)（`feat` / `fix` / `refactor` / `docs` 等）。

## 许可证

本项目基于 [MIT 许可证](./LICENSE) 开源，可自由使用、修改和分发。

## 请作者喝杯咖啡 ☕

如果这个项目帮到了你，欢迎微信扫码请作者喝杯咖啡，你的支持是持续更新的动力 🙏

<p align="center">
  <img src="./screenshots/donate-wechat.jpg" alt="微信收款码" width="260" />
</p>

