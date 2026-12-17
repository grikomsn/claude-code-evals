import assert from "node:assert/strict";
import test from "node:test";
import { fetchModels } from "../src/index.ts";
import { withFetch } from "./helpers.ts";

const ok = () => new Response(JSON.stringify({ data: [{ id: "poolside/ok" }] }), { status: 200 });

test("hidden: transient statuses are retried and discarded bodies released", async () => {
  const statuses = [503, 429];
  let calls = 0;
  let released = 0;
  await withFetch((async () => {
    calls += 1;
    const status = statuses.shift();
    if (status === undefined) return ok();
    return new Response(new ReadableStream({ cancel() { released += 1; } }), { status, headers: { "retry-after": "0" } });
  }) as typeof fetch, async () => {
    assert.equal((await fetchModels("secret"))[0]?.id, "poolside/ok");
    assert.equal(calls, 3);
    assert.equal(released, 2);
  });
});

test("hidden: gives up after three attempts", async () => {
  let calls = 0;
  await withFetch((async () => {
    calls += 1;
    return new Response("busy", { status: 502, headers: { "retry-after": "0" } });
  }) as typeof fetch, async () => {
    await assert.rejects(fetchModels("secret"), /502/);
    assert.equal(calls, 3);
  });
});

test("hidden: connection failures are retried, refused redirects and client errors are not", async () => {
  let calls = 0;
  await withFetch((async () => {
    calls += 1;
    if (calls === 1) throw new TypeError("fetch failed", { cause: new Error("connect ECONNREFUSED") });
    return ok();
  }) as typeof fetch, async () => {
    assert.equal((await fetchModels("secret"))[0]?.id, "poolside/ok");
    assert.equal(calls, 2);
  });
  calls = 0;
  await withFetch((async (_input: unknown, init?: RequestInit) => {
    calls += 1;
    if (init?.redirect === "manual") return new Response(null, { status: 302, headers: { location: "https://elsewhere.invalid/" } });
    throw new TypeError("fetch failed", { cause: new Error("unexpected redirect") });
  }) as typeof fetch, async () => {
    await assert.rejects(fetchModels("secret"));
    assert.equal(calls, 1);
  });
  calls = 0;
  await withFetch((async () => { calls += 1; return new Response("nope", { status: 401 }); }) as typeof fetch, async () => {
    await assert.rejects(fetchModels("secret"), /401/);
    assert.equal(calls, 1);
  });
});

test("hidden: an abort while waiting to retry stops promptly", async () => {
  const controller = new AbortController();
  let calls = 0;
  await withFetch((async () => {
    calls += 1;
    setTimeout(() => controller.abort(new Error("cancelled")), 10);
    return new Response("busy", { status: 503, headers: { "retry-after": "5" } });
  }) as typeof fetch, async () => {
    const started = Date.now();
    await assert.rejects(fetchModels("secret", controller.signal));
    assert.equal(calls, 1);
    assert.ok(Date.now() - started < 1_000);
  });
});
