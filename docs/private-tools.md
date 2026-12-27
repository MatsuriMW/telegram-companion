# 私聊工具与授权快照

[中文上手](getting-started.zh-CN.md#私聊工具) · [English setup](getting-started.en.md#private-tools) · [运行规格](../specs/SPEC.md#私聊工具)

## 设置和撤销

默认全部关闭。在白名单中加入本人 Telegram 数字 ID，再到「私聊工具」输入完整 ID 并点「确认绑定」。只接受该账号与机器人之间的私聊。用户名、群聊、频道、转发和主动投递目标都不能代替绑定。改动前先处理同名的自定义命令。冲突配置会保留，保留词优先拦截，查询内容不会按普通消息保存。

可以单独开启日记检索、每周候选、贴文评估和公开取文。每个外部来源各填一个库内 JSON 相对路径，清空即停用。不需要的路径保持空白。点「解绑」可以撤销全部私聊工具的访问，移除白名单数字 ID 也会解绑。停止访问不会删除你自己的快照、原笔记或已发送的 Telegram 消息。换人前清空旧路径并检查开关。

| 试发的消息 | 返回内容 |
|---|---|
| `/wait` | 汇总 Agent Deck 中等待回复/审批/异常的会话、螺旋日程今日溢出与暂停项，以及授权 `pending` 快照（纯只读）。 |
| `/brief [项目]` | 无参弹出活跃项目按钮；指定项目时输出活跃会话、最新交接检查点（硬约束/已否定/下一步）、近期提问与相关记忆/日记决策。 |
| `/recall [@项目] 关键词` | 支持全局检索或按 `@项目` 精确限定，融合 Agent Deck 已确认长期记忆、近 30 天日记决策及可选外部 JSON 快照（Agent Deck / Nowledge Mem / Reed）。 |
| `/assess [URL] [@项目] 正文` | 对照已授权的项目记忆与日记决策，列出主张、已有基础、缺口、建议与依据。收藏前二次确认，试用和立项只给草稿。 |

日记示例为 `- #决策 14:05 Atlas 先发布桌面版，月底复查`。项目名为第一个词，推荐用无空格短名，后接空格或冒号。也识别 `#decision`。代码、缩进子项、引用、带转发标记的内容和标记为生成区的内容不作为决策。旧笔记里没有任何转发标记的文字无法推断作者，请先检查或排除。可在设置中按相对路径排除文件和目录。不要把敏感文档标成可共享决策。

`/assess` 可以写成 `/assess URL 正文`。单发链接仍然只记录。只有明确开启公开取文，并且命令只给了 URL，才会请求 X 公开嵌入或 GitHub 仓库 README。无法取得正文时，请直接贴文。初评按原文摘录、已有项目记录和关键词提示生成，不能验证作者的承诺。试用和立项只产生文字草稿。收藏先显示将写入的原始链接和正文摘录，再点确认写到普通记录位置。每个结果只可操作一次，五分钟后或重启后失效。

模型概括另需开启陪伴并配置后端。点「预览模型输入」可查看目的后端和将发送的提示词。再点「仅发送这一次」才会调用该后端。不会自动切换备用后端。编号只说明对应的材料，模型的概括可能有误，需对照原文。待决策状态不提供模型按钮。

## 只读 JSON v1

这是 Telegram Companion 的导入格式。用受信任的导出流程在库内生成独立快照，或先用自己审过的合成样本。插件不会扫描其他插件目录、解析排版文本、登录邮箱、自动安装工具或自行刷新快照。文件中的授权声明由导出方负责，格式校验无法认证导出者身份。只选你能控制写入权限的路径，避免同步到公开库。无法提供逐条授权的来源请保持关闭。

以下是合成样本。示例 ID 和时间需要替换，过期数据会被拒绝。

```json
{
  "version": 1,
  "source": "agentDeck",
  "audience": "123456789",
  "revoked": false,
  "refreshedAt": "2026-01-14T08:00:00Z",
  "expiresAt": "2026-01-14T09:00:00Z",
  "hitIds": ["d1"],
  "items": [{
    "id": "d1",
    "ref": "atlas-note-42",
    "project": "Atlas",
    "date": "2026-01-13",
    "state": "active",
    "visibility": "shared",
    "approved": true,
    "revoked": false,
    "excerpt": "先发布桌面版，月底复查。"
  }]
}
```

- `audience` 为绑定的数字 ID 字符串。时间采用 UTC，刷新时间不能在未来，快照必须尚未过期。普通来源刷新后 24 小时失效，待决策快照 15 分钟失效。条目可以另设更早的 `expiresAt`。
- 每份最多 500 条、512 KiB。每条 `id` 在文件内唯一，最多 64 个英文字母、数字、下划线或连字符。打开指定文件并搜索该 ID 即可核对。原始出处 `ref` 最多 70 个字符，可额外包含点号和冒号。每个出处使用稳定 ID。项目名不含空白，最多 60 个字符。
- `agentDeck` 要求 `hitIds` 与条目 ID 一一对应。仅有一段 brief 和一串 ID 无法验证摘录，不能直接使用。
- `nowledge` 用 `"questions": ["Atlas 发布"]` 替换 `hitIds`，只在先前来源无命中且问题在许可清单中时使用。
- `reed` 不需要 `hitIds`，只放人工允许共享的消息、邮件或项目摘录。可用 `ref` 定位选定来源。
- `pending` 不需要 `hitIds`。每条 `state` 必须为 `awaiting_decision`，摘录中写清需要决定的事项。其他来源只接受 `active`。
- 快照或条目含有 `private` 或 `excluded` 时，只有布尔值 `false` 才允许读取。
- 每条都必须明确标记为 shared、已批准、未撤销。撤销一条记录时，将该条的 `revoked` 改为 true。撤销全源时，修改顶层标志或在设置中清空对应路径。

## English snapshot contract

If a snapshot or item includes `private` or `excluded`, each flag must be the boolean `false`.

Use a trusted, independently prepared JSON file inside this vault per source. The example above is synthetic and expires. Replace the timestamps and use the bound Telegram ID as a string in `audience`. The plugin checks declared permissions and freshness, but cannot authenticate the exporter. Do not use a file that untrusted parties can modify. Native search output and free-form briefs are unsupported.

The maximum age is 24 hours for memory feeds and 15 minutes for pending decisions. All items require a unique ID, a stable source reference, project, date, excerpt, shared visibility, explicit approval and no revocation. Use `agentDeck` with a matching set of `hitIds`, `nowledge` with a list of exact allowed `questions`, or `reed` without either field. For `pending`, set each item's state to `awaiting_decision`. Other sources require `active`. Clear a file path to turn off that source. The plugin never refreshes these files or signs into external accounts.
