import { clip, type Findings, showFindings } from "../recall/decision-search";
import { tr } from "../localization/select-interface-language";

export function parseAssessment(argument: string) {
    const first = argument.match(/^https?:\/\/\S+/i)?.[0] ?? "";
    return { url: first, body: argument.slice(first.length).trim() };
}

export function assessSharedLink(body: string, findings: Findings, gaps: string[]) {
    const match = findings.hits.length > 0;
    const overlap = findings.hits
        .map((h) => h.excerpt)
        .filter((text) =>
            text
                .toLowerCase()
                .split(/\s+/)
                .slice(1)
                .some((word) => word.length >= 3 && body.toLowerCase().includes(word)),
        );
    const signals =
        tr("对照记录", "Compare records") +
        " · " +
        findings.hits.map((_, i) => "[" + (i + 1) + "]").join(" ");
    const check = /(?:oauth|credentials|token|密钥|账号|权限|登录)/i.test(body)
        ? tr("需要核实账户和最小访问权限。", "Check the account and minimum permissions.")
        : /(?:cost|pricing|paid|付费|价格|费用|收费)/i.test(body)
          ? tr("需要核实计费单位和试用额度。", "Check billing units and trial limits.")
          : tr(
                "尚未验证效果、成本和权限要求。",
                "Effectiveness, cost and permissions are unverified.",
            );
    return [
        tr("原文声称", "Source claims") + " · " + clip(body, 420),
        tr("已有能力", "Existing evidence") +
            " · " +
            (match
                ? signals +
                  (overlap.length
                      ? tr(
                            "，有相同用词，需核实功能是否相同。",
                            ". Shared wording needs a functional check.",
                        )
                      : tr("，暂无直接对应的描述。", ". No direct description found."))
                : tr("暂无可验证的相关记录。", "No related evidence verified.")),
        tr("缺口", "Gaps") + " · " + [...gaps, check].join(" "),
        tr("建议", "Recommendation") +
            " · " +
            (match
                ? tr(
                      "先对照已有方案，避免重复建设。",
                      "Compare against existing work before adopting.",
                  )
                : tr(
                      "先用一个合成案例验证核心主张。",
                      "Test the claim on one synthetic example first.",
                  )),
        tr("依据", "Evidence") + "\n" + showFindings(findings),
    ].join("\n\n");
}

export function draft(kind: "trial" | "project", subject: string) {
    const label = clip(subject, 180);
    return kind === "trial"
        ? tr(
              `试用草稿 · ${label}\n用同一份合成输入分别跑现有流程和候选方案，记录时间、错误和权限。无改善或需额外授权就停止。`,
              `Trial draft · ${label}\nCompare both approaches on one synthetic input. Record time, errors and permissions. Stop if there is no improvement or new access is required.`,
          )
        : tr(
              `立项草稿 · ${label}\n目标是验证一个可量化的改进。范围限离线原型，交付可复现实例、对照数据和回退步骤。负责人和预算待定。`,
              `Project draft · ${label}\nValidate one measurable improvement in an offline prototype. Deliver a repeatable example, baseline and rollback plan. Owner and budget are open.`,
          );
}
