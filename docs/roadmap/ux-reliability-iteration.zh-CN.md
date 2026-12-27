# Telegram Companion 体验与可靠性迭代技术方案

> **已归档（1.5.0）**：本文 PR-1（#16）、PR-2（#17）、PR-3（#18）均已合入并随 `1.5.0` 发布。当前运行时契约以[运行规格](../../specs/SPEC.md)为准，下文保留当时审校与施工记录。

基线提交：`main@6566e7c`（已完成 PR #9–#15：批次 5–8 私聊工具、领域边界与 AST 门禁清零、`runtime-state.json` 运行态拆分与实例级 `SpeechQueue`）。

本文档为经过两轮用户第一性原理审视 + 一轮源码/契约二次技术审校后的**可直接施工方案**，按 PR-1 → PR-2 → PR-3 三个内聚切片串行交付。相关总纲见[运行规格](../../specs/SPEC.md)、[验证说明](../../specs/verification.md)与[路线图](future-work.zh-CN.md)。

---

## 一、背景、两轮审视与二次技术审校修正

### 两轮审视摘要
- **第一轮（核心承诺与可靠性）**：长轮询异常退出无感知且设置页“假在线”；模型回复 HTML 未转义/未按 4096 字符分片导致整条被吞；对话模式连发消息并发竞态覆盖 `c.history`；本地测试与捕获报错黑盒化；附件同名直接报错；语音模式只能发不能收。
- **第二轮（心智负荷与闭环）**：自动对话超 100 字隐式转记录静默无提示且无法补救；私聊工具点击 `summarize` 后长时间死寂、`/assess` 的 `@项目` 语法不可发现、结果超 4000 字直接硬拒；快照过期与外部路径缺少实时体检；贴入 Bot token 后不自动连接、唯一白名单数字 ID 仍需手抄绑定。

### 本轮二次技术审校的关键修正
1. **轮询重连以 grammY 源码行为为准**：实测 `node_modules/grammy/out/bot.js` 的 `loop()` / `fetchUpdates()` / `handlePollingError()` 已会对常规网络错误自动重试，只有 **`start()` 阶段失败（如 `deleteWebhook`/`getMe`）、`401 Unauthorized` 与 `409 Conflict`** 会 reject 并停止轮询。因此不需要重复包一层盲目轮询循环，且 **`409 Conflict` 绝不能自动重试互抢**，须停机报警提示多端冲突。
2. **`private-queries.ts` 不能直接复用 `withThinking`**：[private-queries.ts](../../src/telegram/commands/private-queries.ts) 要求 `protect_content: true`、`link_preview_options: { is_disabled: true }` 及投递前二次核验，且 [module-boundaries.spec.ts](../../test/architecture/module-boundaries.spec.ts) 对该文件有严格 AST 禁词。改为直接用 `progress.start(...)` + 带 `options` 的受保护临时占位消息。
3. **放弃破坏性 `/undo`，改用零风险轻纠错**：撤销写进日记的段落存在误删用户后续手写内容/并发编辑的风险。改为在 `auto` 对话被“超 100 字”隐式拦截为记录时发送静默短提示并附 `co|chat|<id>` 按钮（只触发一次对话回复，不删改已落盘日记）。
4. **不在本仓编写邻仓导出器**：严格遵守[运行规格](../../specs/SPEC.md)中“只消费逐条授权 v1 JSON 快照、不连接个人服务”的边界，改为在设置页复用 [authorized-snapshot.ts](../../src/recall/authorized-snapshot.ts) 的 `decodeSnapshot` + [read-vault-source.ts](../../src/platform/read-vault-source.ts) 做实时新鲜度与条目体检。
5. **保持桌面宿主烟雾脚本兼容**：[desktop-obsidian-host.cjs](../../test/support/desktop-obsidian-host.cjs) 里通过 `const [bind, unbind] = binding.querySelectorAll("button")` 定位绑定/解绑按钮。`renderPrivateTools` 新增的一键绑定按钮必须追加在**第 3 位（索引 2）之后**。
6. **`stt_command` 放顶层 `PluginSettings` 且仅拦截 `message:voice`**：纯收件箱用户同样受益于语音转日记，故 `stt_command` 不应挂在 `companion` 下；同时只对 `message:voice` 触发转写，避免把用户转发的音乐/音频文件（`audio`）或频道帖子（`channel_post`）误送去转写。

---

## 二、全局红线与既有 AST / 契约门禁（开工必读）

动任何代码前须先对照以下门禁（全部由 `verify:full` 强校验）：

1. **模块边界门禁**（[module-boundaries.spec.ts](../../test/architecture/module-boundaries.spec.ts)）
   - `src/` 下保持 **0 文件级、0 顶级领域级运行时循环依赖**。
   - **禁止模块顶层调用 `tr(...)`**，所有多语言文案必须惰性求值。
   - **`src/telegram/` 内所有 `console.*(...)` 参数只能是纯字符串字面量**（不得传入错误对象或模板变量）。
   - `src/telegram/commands/private-queries.ts` 与 `src/models/cited-summary.ts` 禁止出现 `llm`、`llmFull`、`runner`、`FallbackRunner`、`sendOwnerMessage`、`pushInsight`、`fetch`、`requestUrl`。
   - 所有外部子进程必须通过 [desktop-process-environment.ts](../../src/platform/desktop-process-environment.ts) 的 `spawnDesktopCommand` 启动，禁止直接引入 `child_process`。
   - 禁止 `instanceof TFile / TFolder / MarkdownView`。
   - 应用代码不得反向导入 `src/plugin/telegram-companion-plugin.ts`（仅 `src/plugin/` 与 `src/settings/` 可依赖）。
   - [choose-text-action.ts](../../src/dispatch/choose-text-action.ts) 保持纯函数，禁止 `Date`、`window`、`fetch`、`globalThis` 与额外导入。
2. **文件命名门禁**（[repository-paths.spec.ts](../../test/architecture/repository-paths.spec.ts)）
   - `src/` 与 `test/` 下所有文件路径必须全小写 `kebab-case`。
   - 禁用模糊文件名：`bot`、`companion`、`utils`、`common`、`misc`、`index`、`types`、`type`、`handlers`、`io`、`file`、`main`、`node`、`msgs`。
3. **规格契约门禁**（[spec-contract.spec.ts](../../test/architecture/spec-contract.spec.ts)）
   - 增删 `PluginSettings` / `PrivateTools` / `CompanionSettings` / `CompanionRuntimeState` 字段必须同步更新[运行规格](../../specs/SPEC.md)持久化字段表。
   - 新增/删除宿主命令必须同步更新[运行规格](../../specs/SPEC.md)命令表。
   - 修改 `docs/` 或 `specs/` 后确认所有相对链接真实存在。
4. **编译与格式化禁忌**
   - `tsconfig.json` 目标库不支持 `Object.hasOwn`；如需自有属性检查，统一写 `Boolean(Object.prototype.hasOwnProperty.call(obj, key))`（包裹 `Boolean(...)` 以通过 `@typescript-eslint/no-unsafe-return`）。
   - **严禁对整个 `src` 运行 `pnpm oxfmt --write src`**（会误改 `src/settings/styles/*.css` 缩进）；只对本次修改的 `.ts`/`.cjs`/`.mjs` 文件执行 `oxfmt`。
   - `eslint-plugin-obsidianmd` 禁止在 `src/` 硬编码 `.obsidian` 目录名。
5. **安全、隐私与发布边界**
   - 发往 Telegram 的任何错误消息不得包含原始异常、HTTP 响应体或 CLI 输出。
   - 个人化内容（口癖、人设、token、真实 `data.json` / `runtime-state.json`）禁止入库。
   - 全部 PR 使用常规 `gh pr merge <N> --merge`，**严禁 `--admin`**。
   - 本轮迭代**不创建 GitHub Release、不升级插件版本号、不拷贝构建产物到用户 Obsidian 主库**。

---

## 三、PR-1：`fix/reliable-polling-and-delivery`（可靠性止血）

**范围与目标**：消除“假在线 / 静默掉线”、HTML/超长回复被吞、对话连发竞态、报错黑盒与附件同名失败。

### 1.1 真实轮询状态 + 启动断网退避重连 + 409/401 诊断
- **新建** `src/telegram/polling-health.ts`：
  - 定义 `PollingState`：`"idle" | "starting" | "polling" | "retrying" | "conflict" | "unauthorized" | "error"`。
  - 定义 `PollingStatus { state: PollingState; since: number; retryInSec?: number }`。
  - 实现 `classifyPollingError(err: unknown): "conflict" | "unauthorized" | "transient" | "fatal"`（识别 grammY `error_code === 409` / `401`，不向 Telegram 透传原始错误文本）。
- **修改** [start-bot-listener.ts](../../src/telegram/start-bot-listener.ts)：
  - 维护 `pollingStatus` 与 `stopController: AbortController`、退避定时器句柄与重试计数。
  - 手动模式（未调用 `start()`）保持 `state: "idle"`。
  - `start()` 调用 `this.bot.start({ onStart: () => ... })`：
    - 进入 `onStart` 时设为 `"polling"` 并清零退避计数。
    - `catch` 中用 `classifyPollingError` 分类：
      - `"conflict"` → 设为 `"conflict"`，**停止自动重试**，回调 `onFatal("conflict")` 触发一次性 `Notice` 提示“另一台设备正在使用同一个 Bot token”。
      - `"unauthorized"` → 设为 `"unauthorized"`，**停止自动重试**，回调 `onFatal("unauthorized")` 触发一次性 `Notice` 提示 token 无效。
      - `"transient"`（如启动 `deleteWebhook`/`getMe` 网络失败）→ 按 `5s → 15s → 30s → 60s` 退避重试，状态置 `"retrying"` 并记录 `retryInSec`；`stop()` / 卸载时立即清除定时器并中止。
      - `"fatal"` → 设为 `"error"`，记录纯字符串字面量日志。
- **修改** [telegram-companion-plugin.ts](../../src/plugin/telegram-companion-plugin.ts)：
  - `detachBot()` 确保清理退避重试定时器；给 `TelegramBot` 注入一次性 `onPollingAlert` 通知（按状态去重，避免刷屏）。
  - 暴露只读方法 `getPollingStatus()` 供设置页查询。
- **修改** [plugin-settings-tab.ts](../../src/settings/plugin-settings-tab.ts)：
  - 每 5 秒刷新时结合 `getBotInfo()` 与 `getPollingStatus()` 显示真实状态：
    - `polling` → `✅ 已连接 @name（自动接收中）`
    - `idle`（手动模式）→ `✅ 已连接 @name（手动模式）`
    - `starting` → `⏳ 正在启动长轮询…`
    - `retrying` → `🔄 连接中断，Xs 后重试`
    - `conflict` → `⚠️ 冲突：另一台设备正在使用同一个 Bot token`
    - `unauthorized` → `❌ Token 无效或已撤销`
    - `error` → `❌ 轮询已停止，请点「重启」`
- **测试**：
  - 新建 `test/telegram/polling-health.spec.ts`（覆盖 409/401 不重试、启动瞬态退避、`stop()` 取消定时器）。
  - 扩展 [plugin-lifecycle.spec.ts](../../test/contracts/plugin-lifecycle.spec.ts)（卸载/重启清理退避状态、不污染新实例）。

### 1.2 安全 HTML 清洗、4000 字自动分片与纯文本降级
- **扩展** [telegram-html.ts](../../src/platform/telegram-html.ts)：
  - 保留既有 `esc`、`tgHtml` 兼容签名，并在 `tgHtml` 内部复用 `sanitizeTelegramHtml`。
  - 实现 `sanitizeTelegramHtml(raw: string): string`：
    - 去掉外层代码围栏、`**粗体**` 转 `<b>...</b>`、`<br>` 转换行。
    - 保护合法白名单标签（`b`、`strong`、`i`、`em`、`u`、`s`、`code`、`pre`、`a` 仅允许 `http://`/`https://` `href`、`blockquote`），其余裸 `<`、`>`、`&` 全部转义；扫描栈自动补全未闭合标签，丢弃多余闭标签。
  - 实现 `splitTelegramHtml(html: string, limit = 4000): string[]`：
    - 超长时优先按 `\n\n`、其次 `\n`、最后按码点边界切分；保证跨片处正确闭合当前打开标签并在下一片开头重开，避免破坏 Telegram HTML 解析。
- **新建** `src/telegram/delivery/send-safe-html.ts`：
  - 提供 `replySafeHtml(ctx, html, opts?)` 与 `sendSafeHtml(bot, chatId, html, opts?)`。
  - `reply_markup` 仅挂在**最后一片**。
  - 若 Telegram 返回 `400` 且错误描述含 `parse entities` / `entity` / `can't parse`，自动剥离 HTML 标签以纯文本降级重试（日志只写纯字符串字面量）。
- **接入**：
  - [show-progress.ts](../../src/telegram/delivery/show-progress.ts)（正式回复发送）
  - [send-owner-message.ts](../../src/telegram/delivery/send-owner-message.ts)
  - [reply-to-chat.ts](../../src/telegram/delivery/reply-to-chat.ts)（`voiceOnly` 回退文本）
  - [dispatch-callback.ts](../../src/telegram/routing/dispatch-callback.ts)（`vtxt` 长文回复、`editMessageText` 若失败降级纯文本）
  - [register-update-routes.ts](../../src/telegram/routing/register-update-routes.ts)（`/help` 可选接入）
- **测试**：
  - 新建 `test/platform/telegram-html.spec.ts`（裸 `Array<T>`、`a < b & c`、未闭合 `<b>`、超 4000 字跨标签分片、400 纯文本降级、末片挂按钮）。
  - 扩展 [show-progress.spec.ts](../../test/telegram/delivery/show-progress.spec.ts)。

### 1.3 对话连发串行队列与排队合句
- **新建** `src/chat/chat-turn-queue.ts`（纯逻辑、零 Obsidian 依赖，方便单测）：
  - `enqueue(text, run)`:
    - 空闲时**0 延迟立即执行**第一条。
    - 执行期间到达的多条文本按顺序缓冲在 `pending: string[]` 中；当前轮次结束后，若 `pending` 非空，用 `\n` 合并为一条继续执行一次，防止并发读写 `c.history`。
    - `clear()`: 丢弃尚未开始执行的排队文本（让排队 promise 以 cancelled 标志结束，不写历史）。
- **修改** [chat-session.ts](../../src/chat/chat-session.ts)：
  - 内部持有 `queue = new ChatTurnQueue()`；`chatReply(text)` 经队列串行调用 `compose`，`chatEnd()` 与外部清理调用 `queue.clear()`。
  - 若被 `clear()` 取消，返回空或交由上层忽略而不向用户发错误提示。
- **修改** [companion-runtime.ts](../../src/plugin/companion-runtime.ts)：
  - `dispose()` 调用 `this.chat.clearPending?.()`（或在 `chatEnd` / 单独 `dispose()` 方法里清理）。
- **测试**：新建 `test/chat/chat-turn-queue.spec.ts`（首条即发、在途 3 条合并成 1 次、history 不丢、清空取消不发错）。

### 1.4 本地测试可读诊断、脱敏捕获报错与附件同名避让
- **新建** `src/models/diagnose-model-error.ts`：
  - 将常见错误分类为中英双语可读提示：`ENOENT` / 命令不存在、`401`/`403` 鉴权失败、`404` 地址或模型名不存在、`429` 额度/限流、超时、网络不可达、空回复；未知错误仅截断返回短摘要。
- **修改** [render-model-test.ts](../../src/settings/sections/render-model-test.ts)：
  - 本地 `Notice` 使用 `diagnoseModelError(err)`（**只用于桌面设置页**，Telegram 端仍严禁透传原始异常）。
- **修改** [acknowledge-capture.ts](../../src/telegram/delivery/acknowledge-capture.ts)：
  - `reportMessageFailure(ctx, err?)` 仅识别安全错误特征（如未闭合 frontmatter、找不到日记/无可用落点、附件超过 20MB / `file is too big`），输出对应的动作化短提示；其余仍返回统一通用失败文案。
- **修改** [save-attachment.ts](../../src/telegram/media/save-attachment.ts) 与 [receive-attachment.ts](../../src/telegram/routing/receive-attachment.ts)：
  - 下载前/中若命中文件大小限制报错，传递安全标记给 `receiveAttachment` 提示“超过 Telegram Bot API 20MB 上限”。
  - `downloadAndSaveFile` 落盘前检查 `vault.getAbstractFileByPath(target)`，冲突时按 `stem-2.ext`..`stem-99.ext` 避让，并返回实际保存的 `filename` 供 `mediaEmbed(...)` 使用。
- **测试**：
  - 新建 `test/models/diagnose-model-error.spec.ts`。
  - 扩展 [receive-attachment.spec.ts](../../test/telegram/routing/receive-attachment.spec.ts)（同名避让返回 `stem-2.ext`、20MB 提示）。

### 1.5 文档纳入
- PR-1 同步提交本方案文档 `docs/roadmap/ux-reliability-iteration.zh-CN.md`，确保 `verify:full --json` 满足 `dirty: false`。

---

## 四、PR-2：`feat/improve-interaction-and-setup`（交互闭环与配置体验打磨）

**范围与目标**：消除隐式模式切换焦虑、补齐私聊工具反馈与可发现性、给设置页加上实时体检并降低绑定/连接摩擦。

### 2.1 自动对话超 100 字隐式转记录轻提示 + `co|chat|<id>` 改为聊天按钮
- **修改** [choose-text-action.ts](../../src/dispatch/choose-text-action.ts)：
  - 保持纯函数；在 `capture` 返回分支增加可选字段 `implicitFromAutoChat?: true`（仅当 `inChat === "auto"` 且由 `said.length > 100` 分支触发时置 `true`，显式 `记 `、任务口令、链接不置）。
- **新建** `src/telegram/delivery/capture-correction.ts`：
  - `CaptureCorrections` 类：内存 `Map<string, string>` 最多保留 20 条（FIFO 淘汰，30 分钟过期），提供 `keep(text): id`、`take(id): string | undefined`（单次消费）、`clear()`。
- **修改** [companion-runtime.ts](../../src/plugin/companion-runtime.ts)：
  - 挂接 `readonly corrections = new CaptureCorrections()`，并在 `dispose()` 中调用 `clear()`。
- **修改** [execute-text-action.ts](../../src/telegram/routing/execute-text-action.ts)：
  - 当 `action.kind === "capture" && action.implicitFromAutoChat && co` 时，完成记录和 `executePostAction` 后，另发一条静默短提示（如 `📝 较长内容已记入 M-DD 日记`）并挂按钮 `co|chat|<id>`（`💬 其实我想聊这条`）。
- **修改** [dispatch-callback.ts](../../src/telegram/routing/dispatch-callback.ts)：
  - 处理 `co|chat|<id>`：取出原文（过期则 toast 提示）→ `answerCallbackQuery` → 开启 `auto` 对话并调 `chatAnswer(ctx, co, text)`（**不删改已写入日记的原文**）。
- **同步** [SPEC.md](../../specs/SPEC.md) 回调表与路由说明。
- **测试**：
  - 扩展 [choose-text-action.spec.ts](../../test/dispatch/choose-text-action.spec.ts)（`auto` 超 100 字置 `implicitFromAutoChat`；`explicit` / `记 ` / 链接不置）。
  - 扩展 [telegram-routing.spec.ts](../../test/contracts/telegram-routing.spec.ts)（点 `co|chat|<id>` 单次触发聊天回复、重放失效、不改日记）。

### 2.2 私聊工具交互补齐
- **修改** [private-queries.ts](../../src/telegram/commands/private-queries.ts)（严格避开 AST 禁词）：
  - 点击 `summarize` 回调时，在 `citedSummary(...)` 之前发一条受保护临时占位消息（带 `options`，含 `protect_content: true`），启动 `this.plugin.companion.progress.start(...)` 每 4 秒发 `typing`；在 `finally` 中停止进度并尝试删除占位消息，**不改变现有二次核验逻辑**。
  - `present()` 遇到 `text.length > 4000` 时，优先按换行裁剪条目至 3900 码点以内并附 `\n（其余条目已省略，可加关键词缩小范围）`，仅当单条本身超过上限时才回退为硬拒提示。
  - `/assess` 空参提示、`command-help.ts` 与 `command-menu.ts` 明确写出 `[@项目 ]正文` 语法。
- **测试**：扩展 [private-queries.spec.ts](../../test/contracts/private-queries.spec.ts)（覆盖 `summarize` 占位与清理、超 4000 字裁剪省略、`@项目` 引导文案）。

### 2.3 设置页实时体检与降摩擦
- **新建** `src/settings/snapshot-health.ts`：
  - `inspectSnapshotHealth(app, path, source, userId, excluded): Promise<SnapshotHealth>`：复用 [read-vault-source.ts](../../src/platform/read-vault-source.ts) 与 [authorized-snapshot.ts](../../src/recall/authorized-snapshot.ts) 的 `decodeSnapshot`（传入空/通配检查或仅解析头与过滤有效项），返回状态（`empty` / `missing` / `expired` / `invalid` / `ok`）、有效条数与距过期剩余分钟数，**绝不在 UI 中泄露快照内容正文**。
- **修改** [render-private-tools.ts](../../src/settings/sections/render-private-tools.ts)：
  - 为 4 个快照输入框实时渲染一行简洁健康状态（未找到 / 已过期 / 字段无效 / 正常：N 条 · 剩 M 分钟）。
  - **保持既有按钮 0 =「确认绑定」、按钮 1 =「解绑」顺序不变**（兼容 [desktop-obsidian-host.cjs](../../test/support/desktop-obsidian-host.cjs)）。仅当 `allow_users` 中有且仅有 1 个合法正整数 ID 且当前未绑定时，在索引 2 追加第 3 个按钮「绑定 `<id>`」，点击仍走显式 `applySettings` 绑定流程。
- **修改** [render-telegram-connection.ts](../../src/settings/sections/render-telegram-connection.ts)：
  - `Bot token` 变更且符合完整形态（`/^\d{6,}:[A-Za-z0-9_-]{25,}$/`）时，防抖 800ms 自动调用 `plugin.initBot()`（仍保留手动「重启」按钮；清空 token 仍立即断开）。
- **修改** [render-persona-options.ts](../../src/settings/sections/render-persona-options.ts) 与 [render-profile-options.ts](../../src/settings/sections/render-profile-options.ts)：
  - 在输入框描述中附加轻量路径存在性体检（存在 / 未找到）。
- **测试**：新建 `test/settings/snapshot-health.spec.ts`；全量回归 [desktop-obsidian-host.cjs](../../test/support/desktop-obsidian-host.cjs)。

---

## 五、PR-3：`feat/voice-input-transcription`（可选语音转写与双向语音闭环）

**范围与目标**：补齐 Telegram 语音输入闭环——在配置本地/API 转写命令（如 Whisper CLI）后，记录模式可“转写 + 存音频”，对话与 `/voice` 模式可真正“用语音对话”。

### 3.1 配置字段与规格
- **修改** [plugin-settings.ts](../../src/settings/plugin-settings.ts)：
  - 顶层 `PluginSettings` 新增 `stt_command: string`（默认 `""`），`DEFAULT_SETTINGS` 与 `restoreSettings` 同步处理。
  - **同步** [SPEC.md](../../specs/SPEC.md) 持久化字段表（`root` 行）及 [settings-roundtrip.spec.ts](../../test/contracts/settings-roundtrip.spec.ts)。

### 3.2 实例级语音转写器
- **新建** `src/voice/run-transcribe-command.ts`（与 [run-speech-command.ts](../../src/voice/run-speech-command.ts) 对称）：
  - `SpeechTranscriber` 类：实例级串行队列、模板必须包含 `{in}`（不经 shell 拼接，通过 `spawnDesktopCommand` 执行）、默认 120s 超时、`dispose()` 中止活跃子进程并在 `close` 回调里再次兜底清理临时文件（兼容 Windows 句柄延迟释放）。
  - 返回 `stdout.trim()`；无输出或非零退出抛可读错误。
- **修改** [companion-runtime.ts](../../src/plugin/companion-runtime.ts)（或在插件实例持有并在 `onunload`/`dispose()` 销毁，确保卸载无泄漏）。

### 3.3 语音消息路由
- **新建** `src/telegram/routing/receive-voice.ts`：
  - 仅处理 `message:voice`（`audio` 与 `channel_post` 保持原有附件逻辑）。
  - 若 `settings.stt_command.trim()` 为空 → 直接委托给既有 `receiveAttachment(...)`。
  - 若已配置 `stt_command`：
    - 若当前处于对话/语音模式（`co?.chat.chatActive()`）：下载语音到临时文件 → `transcribe` → 构造带转写文本的逻辑上下文进入 `executeTextAction`（`/voice` 模式下自动以语音回复）→ `finally` 清理临时文件；失败则回退 `receiveAttachment` 并发送脱敏提示。
    - 若当前处于记录模式：先走 `receiveAttachment` 存下音频（若启用 `download_media`）或下载到临时文件 → 转写 → 成功则写入转写文字（及 `![[audio]]` 链接，避免重复插两条无关联记录）；转写失败则保留原音频附件并给出脱敏短提示。
    - **私聊安全红线**：转写结果视为普通消息文本，若转写内容意外以 `/recall` 等私聊保留词开头，须遵守 `authorizePrivate` 与 `isPrivateRequest` 边界（建议默认不把语音转写结果作为私聊保留指令执行，防止误触发外部快照/模型概括）。
- **修改** [register-update-routes.ts](../../src/telegram/routing/register-update-routes.ts)：
  - 在 `bot.on(["message:media", "channel_post:media"], ...)` 之前注册 `bot.on("message:voice", ...)`（未配置 `stt_command` 时直接透传 `receiveAttachment`）。

### 3.4 设置页与双语文档
- **修改** [render-voice-options.ts](../../src/settings/sections/render-voice-options.ts)（或 `render-capture-options.ts`）：新增 `stt_command` 输入框与模板占位符 `{in}` 说明（注意：`stt_command` 读写顶层 `plugin.settings.stt_command`，不挂在 `companion` 下，关闭陪伴时同样可配置）。
- **同步文档**：[README.md](../../README.md)、[README.zh-CN.md](../../README.zh-CN.md)、[getting-started.zh-CN.md](../../docs/getting-started.zh-CN.md)、[getting-started.en.md](../../docs/getting-started.en.md)、[SPEC.md](../../specs/SPEC.md)。
- **测试**：
  - 新建 `test/voice/run-transcribe-command.spec.ts`（串行、超时、`dispose()` 杀进程与延迟 `close` 清理临时文件、缺 `{in}` 报错）。
  - 新建 `test/telegram/routing/receive-voice.spec.ts`（未配置直通附件、记录模式转写+附件、失败回退、`/voice` 双向触发、保留词不误触发私聊工具）。
  - 扩展 [settings-roundtrip.spec.ts](../../test/contracts/settings-roundtrip.spec.ts)。

---

## 六、标准交付与验收流程

按 PR-1 → PR-2 → PR-3 **串行**执行（每个 PR 合并入 `main` 后再切下一个分支）：

1. 开分支：`git checkout main && git pull --ff-only origin main && git checkout -b <branch>`
2. 实现 + 补确定性回归测试；只对修改的 `.ts`/`.cjs`/`.mjs` 文件执行 `pnpm oxfmt --write <files...>`。
3. 快速验证：`node scripts/verify-loop.mjs --mode fast`
4. 提交（中文清晰提交信息）并确认 `test -z "$(git status --porcelain)"` 工作区干净。
5. 全量验收：`node scripts/verify-loop.mjs --mode full --json`，确认 `ok: true`、`dirty: false`、`head === HEAD`、`tests === timezone`、`desktop.ok === true`、`bench.ok === true`。
6. 推送并先建草稿 PR：`git push -u origin <branch> && gh pr create --draft ...`
7. 验证全绿后转 ready：`gh pr ready <PR>`
8. 等待 Ubuntu/Windows CI 全绿及云端 Gemini `review-loop` 审查回执（用 `schedule` 工具定时复查，**禁止 shell `sleep`**）：
   - `python3 <review-loop-fix>/scripts/fetch_gemini_review.py --repo MatsuriMW/telegram-companion --pr <PR>`
   - `python3 <review-loop-ops>/scripts/pr-merge-gate.py check --repo MatsuriMW/telegram-companion --pr <PR>`
   - 处理全部有效行内意见并 resolve 线程；若有正文非阻塞观察项，逐条核对代码证据后发带 `<!-- review-loop-body-ack: head_sha=<40位SHA> -->` 的 PR 评论。
9. `pr-merge-gate.py check` 返回 `Allowed` 后常规合并：`gh pr merge <PR> --repo MatsuriMW/telegram-companion --merge`（**严禁 `--admin`**）。
10. 全部完成后切回 `main` 拉取最新并汇报（**不创建 Release、不改版本号、不动用户 Obsidian 主库**）。
