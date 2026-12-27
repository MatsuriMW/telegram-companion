import assert from "node:assert/strict";
import { test } from "node:test";
import { diagnoseModelError } from "../../src/models/diagnose-model-error";

test("diagnoseModelError maps common failures to actionable diagnostics", () => {
    assert.match(
        diagnoseModelError(Object.assign(new Error("spawn claude ENOENT"), { code: "ENOENT" })),
        /CLI executable not found/,
    );
    assert.match(diagnoseModelError(new Error("Model API 401")), /401\/403/);
    assert.match(diagnoseModelError(new Error("Model API 403")), /401\/403/);
    assert.match(diagnoseModelError(new Error("Model API 404")), /404/);
    assert.match(diagnoseModelError(new Error("Model API 429")), /429/);
    assert.match(diagnoseModelError(new Error("The model timed out")), /timed out/i);
    assert.match(diagnoseModelError(new Error("fetch failed ECONNREFUSED")), /Cannot reach/);
    assert.match(diagnoseModelError(new Error("The model returned nothing")), /empty reply/i);
    const long = diagnoseModelError(new Error("x".repeat(300)));
    assert.ok(long.length <= 161);
});
