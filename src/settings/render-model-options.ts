import { renderModelTest } from "./render-model-test";
import { renderBackendFields } from "./render-backend-fields";
import type { CompanionControls } from "./companion-controls";
import { type Backend, BACKEND_NAMES, backendReady } from "../models/model-backends";
import { tr } from "../localization/select-interface-language";
import { Setting } from "obsidian";

export function renderModelOptions(controls: CompanionControls) {
    const { containerEl, cc, save, redraw } = controls;
    new Setting(containerEl).setName(tr("背后的模型", "Model")).setHeading();
    new Setting(containerEl)
        .setName(tr("用哪个后端", "Backend"))
        .setDesc(
            tr(
                "陪聊、小结、更新档案都走这里。日记摘要和陪伴档案会发给你选的这家服务。也可以在 Telegram 里发「模型」切换",
                "Used for chat, summaries and profile updates. Your daily-note summary and profile are sent to the service you pick. You can also switch with /model in Telegram",
            ),
        )
        .addDropdown((d) => {
            for (const k of Object.keys(BACKEND_NAMES) as Backend[])
                d.addOption(k, BACKEND_NAMES[k]);
            d.setValue(cc.backend).onChange(async (v) => {
                cc.backend = v as Backend;
                await save();
                redraw();
            });
        });
    renderBackendFields(controls, cc.backend);
    // 备用后端：主后端报错时自动换过去重试一次
    const others = (Object.keys(BACKEND_NAMES) as Backend[]).filter((k) => k !== cc.backend);
    const picked = cc.fallback && cc.fallback !== cc.backend ? cc.fallback : "";
    new Setting(containerEl)
        .setName(tr("备用后端", "Fallback backend"))
        .setDesc(
            (picked && !backendReady(cc, picked)
                ? tr(
                      "⚠️ 选的这个备用后端参数还没填全，现在不会生效。",
                      "⚠️ The fallback backend is not fully set up, so it is not used yet. ",
                  )
                : "") +
                tr(
                    "上面的后端报错时（额度用完、超时、登录失效），自动用备用的重试一次，回复末尾会注明这次是谁回的；之后 10 分钟直接走备用。用到备用时，日记摘要和陪伴档案也会发给备用的那家服务。选好后在下面填它的参数，比如选 OpenAI 兼容接口、接口地址选 DeepSeek，再填 key 和模型名",
                    "When the backend above fails (quota, timeout, expired login), it retries once with the fallback and notes who answered; for the next 10 minutes it goes straight to the fallback. Your daily-note summary and profile are then sent to that service too. Fill in its settings below once picked, e.g. OpenAI-compatible with DeepSeek as the address, then a key and a model name",
                ),
        )
        .addDropdown((d) => {
            d.addOption("", tr("不用备用", "No fallback"));
            for (const k of others)
                d.addOption(
                    k,
                    BACKEND_NAMES[k] +
                        (backendReady(cc, k) ? "" : tr("（参数没填全）", " (not set up)")),
                );
            d.setValue(picked).onChange(async (v) => {
                cc.fallback = v as Backend | "";
                await save();
                redraw();
            });
        });
    if (picked) renderBackendFields(controls, picked);
    renderModelTest(controls, picked);
}
