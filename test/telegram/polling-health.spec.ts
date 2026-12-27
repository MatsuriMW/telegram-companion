import assert from "node:assert/strict";
import { test } from "node:test";
import { GrammyError, HttpError } from "grammy";
import { classifyPollingError } from "../../src/telegram/polling-health";
import { companionHost, deferred } from "../support/companion-host";

test("classifyPollingError distinguishes conflict, unauthorized, transient and fatal errors", () => {
    const apiErr = (code: number, description = "err") =>
        new GrammyError(
            "getUpdates failed",
            { ok: false, error_code: code, description },
            "getUpdates",
            {},
        );
    assert.equal(classifyPollingError(apiErr(409, "Conflict")), "conflict");
    assert.equal(classifyPollingError(apiErr(401, "Unauthorized")), "unauthorized");
    assert.equal(classifyPollingError(apiErr(429, "Too Many Requests")), "transient");
    assert.equal(classifyPollingError(apiErr(502, "Bad Gateway")), "transient");
    assert.equal(classifyPollingError(apiErr(400, "Bad Request")), "fatal");
    assert.equal(
        classifyPollingError(new HttpError("network down", new Error("ECONNRESET"))),
        "transient",
    );
    assert.equal(
        classifyPollingError(Object.assign(new Error("boom"), { code: "ENOTFOUND" })),
        "transient",
    );
    assert.equal(classifyPollingError(new Error("unexpected invariant")), "fatal");
});

test("409 conflict and 401 unauthorized stop polling without retrying and alert once", async (t) => {
    for (const [code, expectedState] of [
        [409, "conflict"],
        [401, "unauthorized"],
    ] as const) {
        t.mock.timers.enable({ apis: ["setTimeout"] });
        const { telegram, bot } = companionHost(t);
        t.mock.method(console, "error", () => {});
        const alerts: string[] = [];
        Object.assign(
            (telegram as unknown as { host: { onPollingAlert: (s: string) => void } }).host,
            {
                onPollingAlert: (state: string) => alerts.push(state),
            },
        );
        const starts = t.mock.method(bot, "start", async () => {
            throw new GrammyError(
                "failed",
                { ok: false, error_code: code, description: "secret-detail" },
                "getUpdates",
                {},
            );
        });
        telegram.start();
        await Promise.resolve();
        await Promise.resolve();
        assert.equal(telegram.getPollingStatus().state, expectedState);
        assert.deepEqual(alerts, [expectedState]);
        t.mock.timers.tick(120_000);
        await Promise.resolve();
        assert.equal(starts.mock.callCount(), 1);
        t.mock.timers.reset();
    }
});

test("transient startup error backs off 5s -> 15s -> 30s -> 60s and resets once polling starts", async (t) => {
    const timers: { delay: number; fn: () => void; cleared: boolean }[] = [];
    const { telegram, bot } = companionHost(t);
    t.mock.method(console, "warn", () => {});
    t.mock.method(window, "setTimeout", (fn: () => void, delay = 0) => {
        const entry = { delay, fn, cleared: false };
        timers.push(entry);
        return timers.length;
    });
    t.mock.method(window, "clearTimeout", (id: number) => {
        if (timers[id - 1]) timers[id - 1].cleared = true;
    });

    const settled = deferred<void>();
    let calls = 0;
    t.mock.method(bot, "start", async (opts?: { onStart?: () => void }) => {
        calls++;
        if (calls <= 4) throw new HttpError("offline", new Error("ETIMEDOUT"));
        opts?.onStart?.();
        await settled.promise;
    });

    telegram.start();
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(telegram.getPollingStatus().state, "retrying");
    assert.equal(telegram.getPollingStatus().retryInSec, 5);

    for (const expectedDelay of [5, 15, 30, 60]) {
        const last = timers[timers.length - 1];
        assert.equal(last.delay, expectedDelay * 1000);
        last.fn();
        await new Promise((r) => setImmediate(r));
        if (calls <= 4) {
            assert.equal(telegram.getPollingStatus().state, "retrying");
        }
    }
    assert.equal(telegram.getPollingStatus().state, "polling");
    assert.equal(telegram.getPollingStatus().retryInSec, undefined);
    settled.resolve();
    await telegram.stop();
});

test("stop() cancels a pending backoff retry timer", async (t) => {
    const timers: { cleared: boolean; fn: () => void }[] = [];
    const { telegram, bot } = companionHost(t);
    t.mock.method(console, "warn", () => {});
    t.mock.method(window, "setTimeout", (fn: () => void) => {
        const entry = { cleared: false, fn };
        timers.push(entry);
        return timers.length;
    });
    t.mock.method(window, "clearTimeout", (id: number) => {
        if (timers[id - 1]) timers[id - 1].cleared = true;
    });
    const start = t.mock.method(bot, "start", async () => {
        throw new HttpError("offline", new Error("ECONNRESET"));
    });
    telegram.start();
    await new Promise((r) => setImmediate(r));
    assert.equal(timers.length, 1);
    assert.equal(telegram.getPollingStatus().state, "retrying");
    await telegram.stop();
    assert.equal(timers[0].cleared, true);
    assert.equal(telegram.getPollingStatus().state, "idle");
    timers[0].fn();
    await new Promise((r) => setImmediate(r));
    assert.equal(start.mock.callCount(), 1);
});
