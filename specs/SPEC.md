# Telegram Companion 运行规格

本文描述当前发布版本 `1.5.2`（以 [manifest.json](../manifest.json) 为准）。[上手指南](../docs/getting-started.zh-CN.md) 面向使用者，[验证说明](verification.md) 面向开发者。历史设计记录见[路线图](../docs/roadmap/future-work.zh-CN.md)与[体验与可靠性迭代方案](../docs/roadmap/ux-reliability-iteration.zh-CN.md)。[私聊工具](../docs/private-tools.md)默认关闭，普通对话不会调用它们。

## 插件和宿主

插件 ID 为 `telegram-companion`，最低桌面宿主版本为 `1.5.11`。根目录的 main.js、manifest.json、styles.css 构成发行包。main.js 从 [插件入口](../src/plugin/telegram-companion-plugin.ts) 构建，不入 Git。styles.css 从 [样式入口](../src/settings/styles/plugin-settings.css) 构建并纳入版本控制。package.json 和 manifest.json 版本相同，versions.json 逐版本保留最低宿主映射。

| Obsidian 命令 ID | 行为 |
|---|---|
| `tg-inbox-getupdates` | 手动拉一批，自动监听中不另开轮询 |
| `tg-inbox-start` | 启动持续监听，手动模式也可使用 |
| `tg-inbox-stop` | 撤销待启动任务并断开当前机器人 |
| `profile-create` | 创建并打开档案，已有文件不覆盖 |
| `profile-update` | 执行完整刷新，并尝试投递 |
| `profile-digest` | 手动整理积累的对话，跳过字数门槛，保留功能开关 |

命令 ID 保留已有快捷键和自动化引用。[外部消费者](../test/contracts/plugin-consumers.spec.ts) 通过 plugin.settings.token、plugin.settings.owner_chat_id、plugin.companion.cfg.profilePath 和 plugin.companion.llm(prompt, timeoutSec) 使用本插件。宿主只应给可信插件这些权限。

加载时先恢复设置，再组装 CompanionRuntime、设置页、命令和 30 秒时钟。工作区布局就绪后，按配置等待 Obsidian Sync、Remotely Save 和 Remotely Secure。已启用的等待项都完成才启动。停止、重启和卸载撤销旧回调与定时器。重启先断开旧实例，空 token 不保留旧连接。卸载取消延迟保存，提交一次最终运行态快照，释放语音缓存、中止在途配音子进程并销毁进度提示。见[生命周期测试](../test/contracts/plugin-lifecycle.spec.ts)。

## 架构分层与多入口边界

源码按十层严格 DAG 组织（由 [module-boundaries.spec.ts](../test/architecture/module-boundaries.spec.ts) 强制校验零文件循环、零顶层域循环与跨层硬约束）：

| 层级 | 目录 | 职责与硬边界 |
|---|---|---|
| L0 底座 | `src/localization/`、`src/platform/` | 语言判定、Telegram HTML 清洗分片、桌面子进程、公开请求与库内文件读取 |
| L1 契约/能力 | `src/channels/`、`src/integrations/`、`src/models/`、`src/voice/` | `channels/` 仅依赖 L0（通道契约、身份、票据、Telegram/纯文本/飞书卡片渲染）；`integrations/` 含 `agent-deck/` 4 个只读子模块、`nautilus-spiral.ts`、`plugin-availability.ts`、`context-bridge.ts` |
| L2–L4 领域 | `src/journal/` → `src/recall/`、`src/links/`、`src/commands/` → `src/chat/`、`src/profile/` | 命令单一真源（`command-catalog.ts`、`custom-command-menu.ts`、`command-help-document.ts`）；`recall/` 与 `links/` 保持纯只读 |
| L5 设置 | `src/settings/`（含 `sections/` UI 与 `styles/` CSS） | 设置模型、持久化、`snapshot-health.ts`、23 个分区渲染器与 CSS 分片；**严禁依赖 `telegram/` 或 `dispatch/`** |
| L6 捕获 | `src/capture/` | 模板渲染、列表转换、任务分区与落盘 |
| L7 指挥层 | `src/dispatch/` | 平台无关文本路由（`choose-text-action.ts`）、能力计算与 `/now` `/wait` `/brief` `/review` `/me` 响应组装；**严禁依赖 `grammy` 或 `src/telegram/`** |
| L8–L9 通道/组合根 | `src/telegram/` → `src/plugin/` | Telegram 适配器（未来 `feishu/` 平级接入）与插件生命周期入口 |

## 收取、身份与路由

[白名单](../src/telegram/access/authorize-chat.ts) 在命令、媒体和回调前执行。仅处理私聊、频道和超级群。空名单仅允许私聊配对。六位码只驻内存，单账号错 5 次或全局错 20 次锁定。成功保存数字 ID 和私聊目标后才回复配对成功，失败撤销并换码。配对消息不落笔记。

首位获准的私聊发言人填入空的主动投递目标。其他白名单用户仍可执行已开放命令，但不会覆盖已绑定的目标。编辑名单时若不再明确包含原数字 ID，就清除主动投递目标。清空后重新配对。白名单成员共享同一份日记、模型、对话和档案状态，多人使用前须确认彼此可信。

[长轮询健康状态机](../src/telegram/polling-health.ts)由 [TelegramBot](../src/telegram/start-bot-listener.ts) 维护（`idle` / `starting` / `polling` / `retrying` / `conflict` / `unauthorized` / `error`）：常规运行期网络错误由 grammY 内置循环重试；启动阶段瞬态失败按 `5s → 15s → 30s → 60s` 退避重连，停机或卸载立即清除定时器；`409 Conflict` 与 `401 Unauthorized` 立即停止重试并通过去重 `Notice` 提醒。设置页每 5 秒展示真实轮询状态（`unauthorized` 时跳过 `getMe`）。贴入完整形态 Bot token 防抖 800ms 自动连接，清空立即断开；保存等待期间或关闭设置页时经 `disposed` 与递增序号拦截过期操作。

[手动补收](../src/telegram/poll-updates.ts) 初始化 Bot 后按顺序等待 handleUpdate。并发手动请求共用一个批次。正常返回的更新以 update_id + 1 推进 offset，包括拒绝、配对和已向用户报告的业务错误。未捕获异常停止当前批次，下一次从失败项继续。批末只发一次 limit=1 的确认请求。offset 为实例内状态，进程崩溃与网络中断之间没有跨存储的去重保证。

| 顺序 | 输入 | 处理 |
|---|---|---|
| 0 | 私聊保留词和 pv 回调 | 先过白名单与绑定检查。`/wait`、`/brief`、`/recall`、`/assess` 不符合要求、功能停用、同名冲突或内容缺失时不进入普通记录或聊天 |
| 1 | 框架识别的 /start、/help、/todo | 帮助或日记待办（`/todo` 空参仅回用法不写空行），先于自定义文本命令 |
| 2 | 自定义 note、ask、alias | 最长触发词优先，同长度取先配置的。note 有路径则追加，否则走普通保存。ask 只问答。alias 整句匹配后交给内置判断 |
| 3 | 帮助、状态、复盘、陪伴与可选插件命令 | `/now`、`?`、`/review`、`/me`、`/chat`、`/voice`、`/record`、`/summary` 及中文自然口令（`模式`、`模型`、`人设`、`更新画像`、`今天练什么`、`拖延`、`闪卡`、`周洞察`、作息与暂停口令） |
| 4 | 收工、/summary | 收工退出聊天并记录。接入螺旋日程时依次记录、markDay、暂停任务、回执、小结。单独小结不收工 |
| 5 | 强制记录、聊天、口癖、其余文本 | “记 ”、任务、HTTP(S) 链接优先记录。非显式聊天中超过 100 字通常记录，聊天引导前缀例外；在自动对话中因超 100 字转记录时发送静默提示并附 `co\|chat\|<id>` 按钮供改聊不改笔记。剩余按当前对话、口癖、引导词或回复机器人判断，最终默认记录 |

[纯选择器](../src/dispatch/choose-text-action.ts) 只接收数据和能力标志。[执行器](../src/telegram/routing/execute-text-action.ts) 在选定记录后才渲染模板。媒体和按钮分开注册。自动对话因超 100 字隐式转记录时，原文暂存至 [CaptureCorrections](../src/telegram/delivery/capture-correction.ts)（最多 20 条 FIFO、30 分钟过期、单次消费、卸载清空）并发送静默 `co|chat|<id>` 按钮供改聊，不删改已写入的日记。所有 Telegram HTML 发送统一经过 [send-safe-html.ts](../src/telegram/delivery/send-safe-html.ts) 与 [telegram-html.ts](../src/platform/telegram-html.ts)：白名单标签清洗、4000 字跨标签闭合/重开分片、`reply_markup` 仅挂末片，且仅在 `error_code === 400` 匹配 HTML 解析错误时降级纯文本。自定义命令可用中英文分隔符，字母或数字结尾需用空白或冒号引出参数。斜杠菜单接受 1–32 个小写英文字母、数字或下划线。

回调格式为 `co|动作|标识`。tts、vtxt、vhide 操作语音缓存，chat 单次取出被自动对话转记录的原文并触发对话回复（不删改日记），pok、pno 处理档案建议，model 仅接受当前菜单可用项，persona 选择人设。陪伴关闭时拒绝这些操作。非 co 回调交给任务提醒，缺插件或未知动作不写笔记。见[路由回放](../test/contracts/telegram-routing.spec.ts)。

## 可选命令模板

「设置 → 自定义命令」提供三条可预览[命令模板](../src/commands/command-recipes.ts)。触发词和内容跟随 Obsidian 的界面语言，完整配置与示例见[中文指南](../docs/getting-started.zh-CN.md#可选命令模板)和[英文指南](../docs/getting-started.en.md#optional-command-templates)。

| 中文触发词 | 英文触发词 | 动作 | 输入和结果 |
|---|---|---|---|
| 决策 | decision | note | 记录项目、选择、理由和复查时机。保留对应语言的 #决策 或 #decision 标签和消息发出时间。缺正文时只提示用法。 |
| 切换 | catchup | ask | 给出项目，让模型按日期梳理进展、待定事项和下一步，注明缺乏依据的内容。 |
| 干嘛 | nextstep | ask | 给出可用时间，让模型从今天的任务中挑一个十分钟内能开始的动作并解释取舍。 |

- 默认命令列表为空。选择只预览，确认添加前再次检查[规范化触发词](../src/commands/trigger-words.ts)。英文大小写、首尾空白、逗号、中文逗号、顿号和换行按运行时同一规则处理。与已有自定义命令、对话触发词或口癖同名时禁止添加，保留已有配置。不同长度的前缀仍按最长匹配。
- 每次添加一条普通 custom_commands 记录，可编辑和删除。保存失败撤销本次添加。重载、更新和界面语言变化不重建命令。沿用 /help 和斜杠菜单规则，预设词不带斜杠。添加、预览和移除都不启动推送或调用模型，移除不删笔记。
- 记录与对话模式都只执行一次匹配的动作，保持当前模式。note 路径留空，沿用普通消息落点和日界。自定义格式已插入 {{time}} 时跳过自动时间戳。关闭陪伴仍可记录。
- ask 在关闭陪伴时只提示开启，不读日记、不写入、不请求模型。开启时按现有自定义问答预算使用档案和日记摘要，走已配置的主备后端。一次提问产生一条最终答复，不写入日记或对话历史。不会额外检索指定收件笔记、其他库或远端资料。模型生成的日期与判断需自行核对。

## 私聊工具

[命令表](../src/commands/private-command.ts)统一控制保留词、设置冲突、菜单和帮助。身份绑定与主动投递目标独立。绑定保存失败时本次会话立即停用私聊工具，不自动恢复旧账号。重启前需核对本地已保存的绑定。设置页保持前两个按钮为「确认绑定 / 解绑」，仅当白名单恰有 1 个合法正整数 ID 且未绑定时在第 3 位追加一键绑定按钮。快照输入框通过 [snapshot-health.ts](../src/settings/snapshot-health.ts) 实时复用 [read-vault-source.ts](../src/platform/read-vault-source.ts) 与 [authorized-snapshot.ts](../src/recall/authorized-snapshot.ts) 展示可用状态、条数与剩余分钟数（前置根级 `private`/`excluded` 与 `items` 校验），不向 UI 泄露任何快照正文。[入口检查](../src/telegram/access/authorize-private-query.ts)要求允许名单中明确存在本机确认的正整数 ID、发送人 ID 和私聊 ID 三者相同。忽略群、频道、转发、机器人代发和媒体配文中的保留词。拒绝路径不自动配对或变更主动投递目标。已有同名命令保留配置，需先更名再使用新功能。

| 指令 | 允许的数据和效果 |
|---|---|
| `/wait` | Agent Deck 等待/审批/异常会话、螺旋日程今日溢出与暂停项，以及选定的待决策快照（附刷新时间，纯只读）。 |
| `/brief` | 无参列出活跃项目按钮；指定项目时汇总 Agent Deck 活跃会话、最新交接检查点、近期提问与相关记忆/日记决策。 |
| `/recall` | 支持全局关键词或 `@项目 关键词`。检索 Agent Deck 长期记忆、最近 30 个日记日顶层决策及可选外部快照（含 Reed）。 |
| `/assess` | 可选 URL 后接 `[@项目] 正文`。正文以 `@项目` 开头时对照该项目记忆与决策。仅给 URL 时受单独的公开取文开关控制。 |

### 来源与检索

日界从现有 JournalContext 取得，日记定位只调用 find。[读取层](../src/platform/read-vault-source.ts)要求文件位于本库、实际相对路径一致、宿主明确未忽略且未命中排除规则。隐藏目录、私有目录、跨目录路径和超过 512 KiB 的文件不参与。元数据异常时跳过。[决策解析](../src/recall/journal-decisions.ts)只读顶层 #决策 和 #decision 行，过滤 YAML、私有或排除标志、引用、注释、围栏、生成区、转发标记和嵌入。保留原始文件名及行号。转发的新决策行附加隐藏标记，旧的无标记文字无法自动判别。自定义收件笔记不扩大日记搜索范围。

[检索](../src/recall/decision-search.ts)按本库、Agent Deck、Nowledge Mem 顺序执行。项目短名精确匹配，关键词均须出现在可见摘录内。每源限 4 秒、3 条，合计最多 5 条。每条最多 240 个 Unicode 码点，按来源内日期降序、出处去重，冲突记录不合并为单一结论。无命中或快照不可用时明确说明。

[快照 v1](../src/recall/authorized-snapshot.ts)只接受用户选定的库内 JSON，每次重新读取，不建索引、不调用个人服务。逐条对照授权、受众、状态、定位资料、时效和撤销。Agent Deck 必须有可一一对应的 hitIds。Nowledge Mem 仅在其他来源没有命中且问题已列入快照许可清单时返回结果。Reed 与待决策分别要求 24 小时和 15 分钟内的快照。详见[字段与示例](../docs/private-tools.md)。

### 评估与操作

[贴文评估](../src/links/assess-shared-link.ts)按可见摘录和相关记录生成主张、已有记录、缺口、建议和依据。初评使用确定性规则，实际效果仍需核实。[公开阅读](../src/links/read-public-source.ts)仅支持标准 HTTPS X 状态 ID 和 GitHub 仓库路径，固定使用 `publish.x.com` 与 `api.github.com` 公开端点（GitHub API 返回 403/429 限流时单次回退 `raw.githubusercontent.com/<owner>/<repo>/HEAD/README.md`）。[传输层](../src/platform/public-text-request.ts)通过 `allowedPublicEndpoint` 仅允许白名单主机默认端口的纯 HTTPS URL（拒绝显式端口与凭据），不携带个人凭据；`lookup` 仅放行公网 IPv4 及 TUN Fake-IP 代理段（RFC 2544 `198.18.0.0/15`），内网、环回、链路本地、CGNAT 与 TEST-NET 地址仍全部拒绝。读取失败返回公开来源缺口，取文未启用时直接要求粘贴正文。每项最多一次同资源重定向，最多一层关联贴文和一份 README，每响应 96 KiB、合计 6.5 秒。无法核验时提示补正文，短链和未解析的引用不展开。外部资料不解释为命令。

[操作按钮](../src/telegram/commands/private-queries.ts)绑定用户、会话、回复消息 ID、随机结果 ID 和当前配置。最多保留 12 个待处理结果，单次使用，5 分钟后失效。解绑、重启或变更来源作废旧操作。展示超过 4000 字时优先按换行裁剪至 3900 单元并附省略提示，仅单条本身超上限时硬拒。收藏先预览原始链接和最多 600 字的正文，再确认写入当前收件位置的代码围栏。收件设置变更后需重新预览。收藏原样写入，不经过列表转换、时间戳和任务分区。忽略、试用、立项均无写入或派发。私聊结果禁用网页预览。

[模型概括](../src/models/cited-summary.ts)先预览提示词和目的后端，仅在再次确认后单次请求。执行期间发送受保护临时占位消息（`protect_content: true`）并每 4 秒发 `typing`，结束后在 `finally` 清理占位。资料只含日期、编号、摘录。确认前复查来源，投递前再次核验，变化时丢弃结果。使用指定后端，不走自动备用路径，CLI 禁用工具和额外 MCP。程序校验返回数组长度、编号和文字，再附加出处。提示词明确要求纯 JSON。未知编号、额外围栏和错误格式均拒收。核对编号无法保证模型判断正确。

## 写笔记与读上下文

- [日界](../src/journal/journal-day.ts) 按本地日历计算，Spiral 的 journalDayCutoff() 优先，其次 settings.dayCutoff，均按小时，允许 0 和小数，向上取整到分钟。再用本地日界，无效回落到午夜。只有严格早于日界才减一个日历日。记录、补收、任务和当次小结取消息发出时间。聊天、查询和画像从操作开始日计算。
- [定位](../src/journal/resolve-daily-note.ts) 优先日记插件格式和目录，冲突时设置页展示两条路径。仅有 Spiral 时可用其已有日记。find 只读，ensure 才允许按日记模板创建。无可用落点报错。指定笔记与日记分离，/todo 仍入日记。模板和文件名使用消息自然日。见[跨年回放](../test/contracts/sleep-summary.spec.ts)。
- [记录](../src/capture/save-message.ts) 依次执行列表转换、任务分区、首行时间和转发标记、标题插入或顶部插入或追加。done-to-top 负责分区，Spiral 可匹配未完成任务。标题匹配和任务定位忽略代码围栏。写入经 vault.process，保护 BOM、闭合的 YAML 与 LF/CRLF。未闭合头部拒绝改写，模型侧跳过该笔记。正文横线不再切换元数据状态。
- [附件](../src/telegram/routing/receive-attachment.ts) 可按日期和消息 ID 保存到配置目录，缺少可用扩展名用 bin；冲突时按 `stem-2.ext`..`stem-99.ext` 避让，超 20MB 直接提示上限。模板含 {{media}} 时由模板放置，否则默认前置，列表模式下跟在配文下面。下载失败可保留配文，不删除原消息或发送成功反应。成功后按设置点赞或删除，删除失败时尝试点赞。
- [语音转写](../src/telegram/routing/receive-voice.ts) 仅处理 `message:voice`（`audio` 与 `channel_post` 保持附件路径）。顶层 `stt_command`（关闭陪伴同样可用）留空时直通附件保存；配置含 `{in}`（须位于参数 `argv.slice(1)`）的命令后，由实例级 [SpeechTranscriber](../src/voice/run-transcribe-command.ts) 串行执行（不经 shell，默认 120s 超时，`dispose()` 杀进程并在 `close` 回调兜底清理临时文件）。记录模式复用单次下载合并转写文字与音频嵌入；对话与 `/voice` 模式以转写文本进入对话回复，失败时复用已下载字节降级保存。下载失败且关闭音频保存时仍发送脱敏短提示。转写文本通过 `fromVoice: true` 隔离，永不触发私聊保留指令。
- [日记摘要](../src/journal/journal-digest.ts) 排除属性、代码、空行、正文分隔线、Agent Deck 分区标记、嵌入图和普通缩进子项。保留缩进任务、顺序和重复记录。每行最多 140 个 UTF-16 单元，超出附省略号。情绪回顾查过去 30 天，最多 12 条，每条不超过 60 个单元。Spiral 统计仍接收原文，内置统计使用过滤后的正文。

| 模型任务 | 当天行数 | 前六天每天行数 |
|---|---:|---|
| 小结 | 220 | 不读 |
| 自定义问答 | 120 | 40 |
| 聊天 | 120 | 前两天 50，其余 30 |
| 完整档案 | 80 | 80，从早到晚 |

[模型输入回归](../test/contracts/model-context.spec.ts) 覆盖真实提示词边界。人设和额外参考按 Markdown 文件或文件夹直接子项读取。人设最多 6000 个单元，明确未成年人设停用。每个参考文件夹取文件名排序最后的笔记，每篇最多 2500 个单元。空人设路径不扫描根目录。

## 会话、模型、语音和档案

显式聊天持续到主动退出或收工，自动聊天默认闲置 20 分钟后结束。对话请求经 [ChatTurnQueue](../src/chat/chat-turn-queue.ts) 串行化：首条 0 延迟执行，在途期间多条输入按 `\n` 合并为单次后续请求，仅末位等待者发送回复，`chatEnd()` / `dispose()` 取消未开始队列。保留最近 16 条对话历史与一天内最多 30 条已说内容。用户启用对话参考并开启周更新或增量整理时，另存最近 300 条用户输入，每条最多 300 个单元。关闭陪伴后普通文字走记录，定时时钟跳过陪伴任务。

模型可用 Claude CLI、Anthropic API 或 OpenAI 兼容接口。菜单中的 Anthropic 需要密钥和模型名，OpenAI 兼容接口需要地址和模型名，密钥按服务要求填写。模型输入会交给配置的服务，已配置的备用服务也可能收到相同资料。主模型失败后重试一次备用，随后 10 分钟优先备用，备用也失败时可再试主模型。更改配置重置冷却，设置页测试只用指定后端并经 [diagnoseModelError](../src/models/diagnose-model-error.ts) 在桌面 `Notice` 展示可读诊断。Telegram 错误回复通过 [acknowledge-capture.ts](../src/telegram/delivery/acknowledge-capture.ts) 仅识别安全错误特征（未闭合 YAML frontmatter、缺日记、20MB 超限），绝不转发原始异常、服务响应或 CLI 输出。桌面命令由[平台适配器](../src/platform/desktop-process-environment.ts) 启动，使用桌面进程的环境，不拼 shell 命令，隐藏 Windows 子进程窗口。

语音可关闭、按按钮播放或每条播放。语音会话优先只发语音，发送失败回退文字。命令必须含 {out}，默认从标准输入读文字，也可用 {text}。语音串行执行，上传 OGG Opus。每次回复用独立 ID，最多缓存 100 条，卸载即失效。

[完整刷新](../src/profile/refresh-profile.ts) 和[增量整理](../src/profile/profile-workflow.ts) 共用写队列。完整请求忙时拒绝，增量整理和建议点击在获准执行时重读输入。每周日从设定时刻起 90 分钟内触发，截止当天午夜。暂时失败最多延迟 10 分钟后再试一次，仍须在窗口内。手动更新可满足本周期调度。

| 持久化状态 | 重载和恢复 |
|---|---|
| legacy | 从旧 weeklySent 迁入，表示已尝试、结果未知，不冒充成功 |
| generating | 开始前先保存，重载视为暂时失败，计入重试次数 |
| writing | 先保存再写文件。中断后提示核对，停止自动重放 |
| applied | 仅清理启动时捕获的聊天快照，保留运行中新增输入。投递独立记录 pending、sent、failed |
| failed | 缺档案、格式、冲突、存储和非暂时性模型错误不自动重试 |

投递不确定时由用户核对后补发。目标、路径和结果 ID 必须仍匹配，补发不重跑模型。完整刷新最多 8 条近况、3 条建议，增量最多 3 条变动、2 条建议。增量仅处理未整理的话，默认满 150 字。已处理条目标记 d。用户手写区需确认才追加，重复确认不重复写。见[写入顺序](../test/profile/profile-write-order.spec.ts)和[周更新恢复](../test/profile/weekly-refresh.spec.ts)。

## 持久化字段

每次加载由 [restoreSettings](../src/settings/plugin-settings.ts) 创建独立默认对象，分别合并顶层与 [companion](../src/settings/companion-settings.ts)，并由 [restoreRuntimeState](../src/settings/companion-runtime-state.ts) 从插件目录下的 `runtime-state.json` 单独恢复高频运行态。旧版 `data.json` 含运行态字段或 `weeklySent` 时先写入 `runtime-state.json`，成功后再写回 `schemaVersion: 2` 且已清洗的 `data.json`。退役的 marker 不再写回。设置和运行态分别串行保存，运行态延迟保存为 2 秒。配置文件含连接信息、对话与档案状态，禁止把真实 data.json 或 runtime-state.json 放入仓库、日志或测试。设置搜索只索引静态分区名和别名。1.13 之前的显示入口复用同一组渲染函数。

| 层级 | 用途 | 字段 |
|---|---|---|
| root | 连接和启动 | schemaVersion token allow_users owner_chat_id disable_auto_reception run_after_sync |
| root | 目标和位置 | is_custom_file custom_file_path daily_note_time_cutoff reverse_order insert_after_heading target_heading |
| root | 模板和格式 | message_template markdown_escaper remove_formatting as_list_items stamp_time forward_tag |
| root | 附件和回执 | download_dir download_media image_scale action_after_reception stt_command |
| tools | 绑定与范围 | userId journal assess publicReads weekly excluded |
| tools | 只读来源 | agentDeck nowledge reed pending |
| context | 上下文融合 | agentDeck agentDeckScope agentDeckInChat agentDeckInSummary spiralInChat spiralInSummary |
| root | 命令与状态 | privateTools contextBridge custom_commands first_message_saved model_tested companion |
| companion | 会话 | enabled lang mascot chatWords chatIdleMin quipsOn quips |
| companion | 人设 | personaOn personaPath personaActive |
| companion | 档案选项 | profilePath weeklyUpdate weeklyUpdateAt useChat incUpdate incMinChars extraNotes |
| companion | 模型 | backend fallback cliPath cliModel anthropicKey anthropicModel openaiBase openaiKey openaiModel |
| companion | 语音 | voiceMode voiceCommand |
| runtime | 运行态快照 | schemaVersion chat chatMemory said sugs incSugs profileUpdatedAt weeklyRefresh |
