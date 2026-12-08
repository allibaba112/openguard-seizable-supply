import { test } from "node:test";
import assert from "node:assert/strict";
import { handleApi, getSnapshot, recordDaily, type Env } from "../src/worker.ts";
import mints from "./fixtures/mints.json" with { type: "json" };
import markets from "./fixtures/markets.json" with { type: "json" };

const acc = mints.accounts as Record<string, unknown>;
function stub(opts: { rpcDown?: boolean; cgDown?: boolean; mutate?: (a: Record<string, unknown>) => void } = {}): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("coingecko")) return opts.cgDown ? new Response("busy", { status: 429 }) : Response.json(markets);
    if (opts.rpcDown) return new Response("no", { status: 503 });
    const body = JSON.parse(String(init?.body));
    if (body.method === "getMultipleAccounts") {
      if (body.params[1]?.encoding === "base64") return Response.json({ result: { value: (body.params[0] as string[]).map(() => null) } });
      const copy = structuredClone(acc);
      opts.mutate?.(copy);
      return Response.json({ result: { context: { slot: mints.slot }, value: (body.params[0] as string[]).map((m) => copy[m] ?? null) } });
    }
    if (body.method === "getTokenAccountsByOwner") return Response.json({ result: { value: [] } });
    return new Response("?", { status: 400 });
  }) as typeof fetch;
}
class MemKV { m = new Map<string, string>(); async get(k: string, t?: string) { const v = this.m.get(k); return v === undefined ? null : t === "json" ? JSON.parse(v) : v; } async put(k: string, v: string) { this.m.set(k, v); } }
const kv = () => new MemKV() as unknown as KVNamespace;
const call = (path: string, env: Env = {}, f = stub(), init?: RequestInit) => { const u = new URL("https://x.test" + path); return handleApi(new Request(u, init), u, env, f); };

test("supply endpoint returns a live snapshot with security headers", async () => {
  const r = await call("/api/v1/supply");
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-security-policy") ?? "", /default-src 'self'/);
  assert.equal(r.headers.get("x-frame-options"), "DENY");
  const s = (await r.json()) as { source: string; headline: { killSwitchUsd: number }; warnings: string[] };
  assert.equal(s.source, "live");
  assert.ok(s.headline.killSwitchUsd > 1e9);
  assert.ok(s.warnings.some((w) => /keyless/.test(w)));
});

test("input validation and method checks happen before any outbound call", async () => {
  const boom = (() => { throw new Error("no network expected"); }) as unknown as typeof fetch;
  assert.equal((await call("/api/v1/wallet?address=<script>", {}, boom)).status, 400);
  assert.equal((await call("/api/v1/wallet?address=0xabc", {}, boom)).status, 400);
  assert.equal((await call("/api/v1/supply", {}, boom, { method: "POST" })).status, 405);
  assert.equal((await call("/api/v1/nope", {}, boom)).status, 404);
});

test("wallet endpoint is never cached", async () => {
  const r = await call("/api/v1/wallet?address=H8sMJSCQxfKiFTCfDR3DUMLPwcRbM61LGFJ8N4dK3WjS");
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "no-store");
});

test("source down without a stored snapshot: honest 503, no internals leaked", async () => {
  const r = await call("/api/v1/supply", {}, stub({ cgDown: true }));
  assert.equal(r.status, 503);
  assert.match(((await r.json()) as { error: string }).error, /unavailable/);
});

test("source down with a stored snapshot: serves it, labelled as stored", async () => {
  const env: Env = { SNAPSHOTS: kv() };
  await recordDaily(env, stub());
  const s = await getSnapshot(env, stub({ rpcDown: true }));
  assert.equal(s.source, "stored");
  assert.match(s.warnings[0]!, /Live data unavailable/);
});

test("daily recorder logs a key change", async () => {
  const env: Env = { SNAPSHOTS: kv() };
  assert.equal((await recordDaily(env, stub())).changes, 0);
  const res = await recordDaily(env, stub({ mutate: (a) => {
    const info = (a["2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo"] as { data: { parsed: { info: { freezeAuthority: string } } } }).data.parsed.info;
    info.freezeAuthority = "11111111111111111111111111111111";
  } }));
  assert.equal(res.changes, 1);
  const r = await call("/api/v1/changes", env);
  const body = (await r.json()) as { tracking: boolean; changes: { symbol: string }[]; history: unknown[] };
  assert.equal(body.tracking, true);
  assert.equal(body.changes[0]!.symbol, "PYUSD");
  assert.equal(body.history.length, 1);
});

test("CoinGecko key only goes in the outbound header, never in responses", async () => {
  let seen = "";
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).includes("coingecko")) seen = new Headers(init?.headers).get("x-cg-pro-api-key") ?? "";
    return stub()(input, init);
  }) as typeof fetch;
  const r = await call("/api/v1/supply", { CG_API_KEY: "test-secret-123", CG_API_PLAN: "analyst" }, f);
  assert.equal(seen, "test-secret-123");
  assert.doesNotMatch(await r.text(), /test-secret-123/);
});
