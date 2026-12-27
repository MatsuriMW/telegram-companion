# 本地验证与发布门禁

使用 Node.js 22 或更新版本，在 Git 工作树根目录执行 `pnpm install --frozen-lockfile`。开发时运行 `pnpm verify:fast`，交付前运行 `pnpm verify:full`。两者都走 [verify-loop.mjs](../scripts/verify-loop.mjs)。生成样式后再执行验证，避免构建先把不一致的 styles.css 覆盖掉。

## 可复现的调用

```sh
node scripts/verify-loop.mjs --mode fast --dry-run --json
node scripts/verify-loop.mjs --mode fast --worktree-only
node scripts/verify-loop.mjs --mode fast --bench
node scripts/verify-loop.mjs --mode full --json
```

默认 fast。分支比较基线依次取 origin/main、main 的合并基点，无可用主分支时用 HEAD。分支提交差异与工作树状态分别读取再并集去重。即使暂存后在工作树中改回原样，选测仍覆盖该路径。Git 状态按 NUL 切分，保留空格、中文和换行。--worktree-only 只比较 HEAD。--dry-run 不执行门禁，不生成结果文件。--json 只向标准输出写入 JSON，出错详情走标准错误。fast 下 --skip-bench 覆盖 --bench。full 拒绝 --skip-bench，防止缺少基准的报告被当作全量结果。未知模式或参数失败退出。

| 步骤 | fast | full |
|---|---|---|
| TypeScript 和 Oxlint | 全仓类型、生产代码、脚本和测试零警告 | 相同 |
| Obsidian ESLint | 仅针对变更且仍存在的 `src/**/*.ts` 零警告（前置捕获最低宿主 API 与冗余断言） | 全仓零警告 |
| Node 测试 | 架构、契约和涉及的模块，含跨领域路由（`voice`/`chat` → `telegram`、`recall`/`read-vault-source` → `settings`、`models` → `settings`）。共享夹具、`telegram-html.ts`、`desktop-process-environment.ts`、无变更、工具或未映射路径回退全套 | UTC 与 America/Los_Angeles 各跑全套，数量一致、非零，失败、跳过和待办均为零 |
| 构建 | 样式一致性检查 | 生产构建，再加载 main.js 验证默认导出和生命周期 |
| 桌面宿主 | 由 full 执行 | macOS 默认要求已运行、启用 CLI 的 Obsidian 1.13+。其他平台可用 OBSIDIAN_EXECUTABLE 指向 CLI |
| 基准 | --bench 启用 | 默认执行，每次单独进程 |

[桌面探针](../test/support/desktop-obsidian-host.cjs) 通过 Obsidian CLI 调用宿主 SDK，使用内存库、内存配置和离屏设置控件。覆盖两种显示入口、搜索索引、日界非法值和合法值、模型切换、卸载重载、白名单、记录与聊天、命令模板（`commandRecipes === 3`）、私聊工具（`privateCommands === 5`）、旧版 `1.4.1` `data.json` 自动迁移到 `runtime-state.json`、一键绑定按钮（索引 2）与快照体检不泄露摘录、轮询 `idle` 与 `409` 不重试、自动对话超 100 字 `co|chat|<id>` 单次改聊以及顶层 `stt_command` 持久化与空配置语音透传。结束移除控件。只对已审阅的本地源码运行桌面探针。无桌面软件的 Linux 和 Windows CI 验证构建产物与假宿主回放，不能据此宣称真机通过。

## 命令模板验收

- [可执行配方](../test/commands/command-recipes.spec.ts) 从两份上手指南读取表格，核对编辑器生成的触发词、动作、路径和模板，再用内存库和模拟模型经过真实 Telegram 路由回放。覆盖记录、对话、关闭陪伴、同前缀、空正文、自动时间戳、列表模式和自定义收件笔记。
- fast 将 Windows 分隔符、当前目录和父目录段统一为仓库相对路径。改共享触发词时联跑 chat、settings、telegram。fast 在两份指南、README、规格或命令、设置、对话、日记、收取与 Telegram 路由变更时联跑 commands。导入边界限制模板只供设置编辑器和搜索索引使用。默认配置和消息分发不能直接加载模板。
- full 的桌面步骤在离屏控件里选择、预览、连续点击、检查重名拦截、保存、重载、发合成消息和移除命令。检查笔记保留与两次问答，要求报告中的 desktop.commandRecipes 等于 3。

## 私聊工具与公开来源离线门禁

- fast 对私聊工具、日记、路由、模型、读取适配、设置和指南变更联跑 recall、links、contracts 和 architecture。[架构测试](../test/architecture/module-boundaries.spec.ts)限制只读模块的依赖、网络出口和模型确认路径。[规格检查](../test/architecture/spec-contract.spec.ts)核对开关、保留词和文档样本。
- [十个标准查询](../test/recall/decision-search.spec.ts)覆盖六个单一决定、两组冲突、两个空结果。逐一检查出处、数量、时间、私有内容、权限和已授权增量。只使用合成资料。
- [私聊回放](../test/contracts/private-queries.spec.ts)检查未授权零读写、同名冲突、转发、冷却与备用隔离、撤销、过期、重放、停机、草稿、收藏、受保护占位清理与超 4000 字裁剪。用[模拟公开源](../test/links/assess-shared-link.spec.ts)检查地址限制、重定向、循环、超时、大小、缺失正文和注入内容。禁止在这两组测试中访问真实服务。
- macOS 的 full 在现有 Obsidian 宿主中用内存库确认绑定、解绑、一键绑定、默认关闭、合成来源、五条命令回复及快照体检脱敏。要求 desktop.privateCommands 等于 5。所有网络和模型验收均为模拟，不代表第三方服务实时可用。

## Shift Left 静态门禁与防回归

- [路径检查](../test/architecture/repository-paths.spec.ts) 检查大小写冲突、语义目录和文件名。
- [模块边界](../test/architecture/module-boundaries.spec.ts) 限定插件入口、纯路由、进程启动、Telegram 纯字面量日志与跨窗口宿主类型判断，禁止文件级与领域级运行时循环依赖及模块顶层 `tr()` 静态求值；同时强制：
  - **安全 HTML 单一出口**：`src/` 下除 `src/telegram/delivery/send-safe-html.ts` 外禁止手写 `parse_mode: "HTML"`（含计算属性名与模板字面量）。
  - **设置统一写入口**：`src/settings/` 下除 `src/settings/persist-plugin-settings.ts` 外禁止直接调用或访问 `saveData` / `saveSettings`（须经 `plugin.applySettings`）。
  - **逃生口抑制检查**：`src/` 注释禁止 `@ts-ignore` / `@ts-nocheck`，禁止缺少 `-- <理由>` 的 `eslint-disable*` / `oxlint-disable*` / `@ts-expect-error`。
- [Windows 参数测试](../test/architecture/windows-process-options.spec.ts) 同时覆盖 `synthesize()`、`callModel("cli")` 与 `SpeechTranscriber`，确认均设置 `windowsHide: true` 且不使用 shell。
- [日记所有权](../test/architecture/journal-ownership.spec.ts) 限制日记插件访问与日界来源。[输入属性测试](../test/journal/journal-properties.spec.ts) 每轮生成 500 组头部、代码围栏、行尾、预算和日界组合。默认 FUZZ_SEED=20261227。复现夜间失败时将 FUZZ_SEED 指定为工作流 run ID。
- [规格与链接检查](../test/architecture/spec-contract.spec.ts) 对照 TypeScript 字段、宿主命令、插件 ID、最低版本、版本映射，递归校验 `docs/`、`specs/` 与两份 README 内全部相对链接，并拦截本机个人家目录路径泄露。
- [样式检查](../test/architecture/settings-styles.spec.ts) 逐文件核对构建输入、选择器和发布样式。[调度测试](../test/architecture/verify-loop.spec.ts) 覆盖路径分流、局部 ESLint、跨领域路由、回退、CLI、基准选项与 CI 入口。
- [离线回放](../test/contracts/telegram-routing.spec.ts) 用合成事件走实际路由，禁止使用真实消息、凭据和付费模型。
- [日记基准](../scripts/bench-journal.mjs) 读取 1 万条合成任务，夹入分隔线、子项、示例和 CRLF。每轮完整输出须逐字匹配，预热 3 轮后测 20 轮，报告 median、p95、IQR。p95 须小于 500 ms。此阈值用于拦截严重退化，不代表宿主端到端延迟。

## 结果与发布

执行失败即停止，检查首个失败步骤后复跑。普通输出末尾给出 Metrics 和报告路径。系统临时目录下的 telegram-companion-verify-时间戳-进程号/summary.json 含 ok、mode、branch、head、dirty、diffBase、steps、metrics.totalDurationMs 和专项指标，保留最近 10 份。head 标记启动时的提交，dirty 标记是否存在本地未提交内容。核验 PR 时对照提交号和 dirty，避免复用旧报告。报告不收集笔记、消息、模型输入或环境变量快照。

[提交钩子](../.husky/pre-commit) 先运行暂存格式化、差异检查和 fast。部分暂存时 fast 按并集选测，实际执行当前工作树内容。要核验精确提交，请在干净工作树运行 full。推送前运行完整验证并核对 git diff --check。 [CI](../.github/workflows/ci.yml) 对所有目标分支的 PR 和 main 推送在 Ubuntu 与 Windows 上跑 full，堆叠 PR 也会触发。[夜间验证](../.github/workflows/nightly-fuzz.yml) 使用只读权限与变化种子。[发行](../.github/workflows/release.yml) 仅在版本、标签与全量验证都通过后生成证明并上传三个发行文件。版本变更走 [同步脚本](../scripts/sync-plugin-version.mjs)，升级不覆盖旧版本的最低宿主记录。
