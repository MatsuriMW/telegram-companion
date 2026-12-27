import type { CompanionControls } from "../companion-controls";
import { diagnoseModelError } from "../../models/diagnose-model-error";
import {
    type Backend,
    backendName,
    fallbackBackend,
    backendLabel,
} from "../../models/model-backends";
import { tr } from "../../localization/select-interface-language";
import { Notice, Setting, type ButtonComponent } from "obsidian";

export function renderModelTest(
    { containerEl, plugin, co, cc }: CompanionControls,
    picked: Backend | "",
) {
    const fb = fallbackBackend(cc);
    const tryOn = (b: ButtonComponent, backend: Backend, label: string) =>
        b.setButtonText(label).onClick(async () => {
            b.setDisabled(true).setButtonText(tr("在等回复…", "Waiting for a reply…"));
            try {
                const out = await co.llmOn(
                    backend,
                    tr("只回答两个字：收到", "Reply with just the word: received"),
                    60,
                );
                new Notice(
                    tr(
                        `${backendName(backend)}回了：${out.slice(0, 60)}`,
                        `${backendName(backend)} answered: ${out.slice(0, 60)}`,
                    ),
                );
                if (!plugin.settings.model_tested) {
                    await plugin.applySettings((s) => {
                        s.model_tested = true;
                    });
                }
            } catch (err) {
                const detail = diagnoseModelError(err);
                new Notice(
                    tr(
                        `${backendName(backend)}测试失败：${detail}`,
                        `${backendName(backend)} test failed: ${detail}`,
                    ),
                    8000,
                );
            }
            b.setDisabled(false).setButtonText(label);
        });
    const test = new Setting(containerEl)
        .setName(tr("试一下", "Test"))
        .setDesc(
            tr(
                `现在：${backendLabel(co.cfg)}${fb ? `；备用：${backendLabel(cc, fb)}` : ""}`,
                `Now: ${backendLabel(co.cfg)}${fb ? `; fallback: ${backendLabel(cc, fb)}` : ""}`,
            ),
        )
        .addButton((b) => tryOn(b, cc.backend, tr("发一句测试", "Send a test")));
    // 刚在上面填完备用的参数还没重画，按钮也要在；没填全时点了会说缺什么
    if (picked) test.addButton((b) => tryOn(b, picked, tr("测备用", "Test fallback")));
}
