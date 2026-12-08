import { HttpError, RateLimiter, json, withSecurityHeaders } from "./lib/http.ts";
import { isSolanaAddress } from "./lib/base58.ts";
import { buildRows, summarize, walletExposure, type Snapshot, type TokenDef } from "./core/snapshot.ts";
import { fingerprint } from "./core/powers.ts";
import { compactUsd } from "./core/format.ts";
import { readMarkets, readMints, walletAtaBalances, type SourceEnv } from "./sources.ts";
import { renderOg } from "./og.ts";
import tokenList from "./tokens.json" with { type: "json" };

export interface Env extends SourceEnv { SNAPSHOTS?: KVNamespace }
interface WorkerEnv extends Env { ASSETS: Fetcher }

const TOKENS = tokenList as TokenDef[];
const SUPPLY_TTL = 300;
const walletLimiter = new RateLimiter(10, 60_000);
const cache = (): Cache | undefined => (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;

export async function buildLive(env: Env, f: typeof fetch = fetch): Promise<Snapshot> {
  const [mints, cg] = await Promise.all([readMints(TOKENS.map((t) => t.mint), env, f), readMarkets([...new Set(TOKENS.map((t) => t.cg))], env, f)]);
  const warnings: string[] = [];
  if (cg.plan === "keyless") warnings.push("CoinGecko keyless mode (public API).");
  const unread = mints.facts.filter((x) => !x).length;
  if (unread) warnings.push(`${unread} mint account(s) could not be read and are not counted.`);
  return summarize(buildRows(TOKENS, mints.facts, cg.markets), new Date().toISOString(), mints.slot, warnings);
}

/** Live snapshot, cached 5 minutes; if a source fails, the last stored daily snapshot, clearly labelled. */
export async function getSnapshot(env: Env, f: typeof fetch = fetch): Promise<Snapshot> {
  const key = new Request("https://cache.seizable.invalid/v1/supply");
  const c = cache();
  const hit = c ? await c.match(key) : undefined;
  if (hit) return (await hit.json()) as Snapshot;
  try {
    const snap = await buildLive(env, f);
    if (c) await c.put(key, new Response(JSON.stringify(snap), { headers: { "cache-control": `max-age=${SUPPLY_TTL}` } }));
    return snap;
  } catch (e) {
    const stored = env.SNAPSHOTS ? await env.SNAPSHOTS.get<Snapshot>("latest", "json") : null;
    if (stored) {
      const why = e instanceof HttpError ? e.message : "live read failed";
      return { ...stored, source: "stored", warnings: [`Live data unavailable (${why}${!(env.CG_API_KEY || "").trim() && /CoinGecko/.test(why) ? "; no CoinGecko key is set on this deployment yet" : ""}). Showing the stored snapshot from ${stored.asOf.slice(0, 16).replace("T", " ")} UTC.`, ...stored.warnings] };
    }
    throw e instanceof HttpError ? e : new HttpError(503, "Live data unavailable");
  }
}

export interface Change { at: string; symbol: string; mint: string; before: string; after: string }

/** Daily cron: store the snapshot, record any change in powers or keys, keep a value history. KV free tier: 4 writes/day. */
export async function recordDaily(env: Env, f: typeof fetch = fetch): Promise<{ changes: number }> {
  if (!env.SNAPSHOTS) return { changes: 0 };
  const snap = await buildLive(env, f);
  const kv = env.SNAPSHOTS;
  const prev = (await kv.get<Record<string, string>>("fp", "json")) ?? null;
  const fp: Record<string, string> = {};
  for (const r of snap.ledger) if (r.program) fp[r.mint] = fingerprint(r.powers);
  const found: Change[] = [];
  if (prev) for (const r of snap.ledger) {
    const now = fp[r.mint];
    if (now !== undefined && prev[r.mint] !== undefined && prev[r.mint] !== now) found.push({ at: snap.asOf, symbol: r.symbol, mint: r.mint, before: prev[r.mint]!, after: now });
  }
  const changes = (await kv.get<Change[]>("changes", "json")) ?? [];
  const history = (await kv.get<{ date: string; killSwitchUsd: number; since?: string }[]>("history", "json")) ?? [];
  const date = snap.asOf.slice(0, 10);
  const nextHistory = [...history.filter((h) => h.date !== date), { date, killSwitchUsd: Math.round(snap.headline.killSwitchUsd) }].slice(-365);
  await Promise.all([
    kv.put("latest", JSON.stringify(snap)),
    kv.put("fp", JSON.stringify(fp)),
    kv.put("history", JSON.stringify(nextHistory)),
    found.length ? kv.put("changes", JSON.stringify([...found, ...changes].slice(0, 200))) : Promise.resolve(),
  ]);
  return { changes: found.length };
}

function errorResponse(e: unknown): Response {
  const status = e instanceof HttpError ? e.status : 500;
  const msg = e instanceof HttpError && status === 503 ? "Live data is unavailable right now (Solana RPC or CoinGecko). Try again in a minute." : "Something went wrong reading live data.";
  return json({ error: msg }, status >= 400 && status < 600 ? status : 500);
}

const publicJson = (body: unknown) => json(body, 200, { "cache-control": "public, max-age=60" });

export async function handleApi(req: Request, url: URL, env: Env, f: typeof fetch = fetch): Promise<Response> {
  if (req.method !== "GET") return json({ error: "Method not allowed" }, 405, { allow: "GET" });
  const p = url.pathname;
  if (p === "/healthz") return json({ ok: true });
  try {
    // Versioned, read-only endpoints. Each maps 1:1 to a future API product (registry, keys, exposure, change feed).
    if (p === "/api/v1/supply") return publicJson(await getSnapshot(env, f));
    if (p === "/api/v1/keys") { const s = await getSnapshot(env, f); return publicJson({ asOf: s.asOf, source: s.source, keys: s.keys }); }
    if (p === "/api/v1/changes") {
      if (!env.SNAPSHOTS) return publicJson({ tracking: false, changes: [], history: [] });
      const [changes, history] = await Promise.all([env.SNAPSHOTS.get("changes", "json"), env.SNAPSHOTS.get("history", "json")]);
      return publicJson({ tracking: true, changes: changes ?? [], history: history ?? [] });
    }
    if (p === "/api/v1/wallet") {
      const address = (url.searchParams.get("address") || "").trim();
      if (!isSolanaAddress(address)) return json({ error: "That is not a Solana wallet address (32 to 44 base58 characters)." }, 400);
      if (!walletLimiter.allow(req.headers.get("cf-connecting-ip") || "local")) return json({ error: "Too many checks. Wait a minute and try again." }, 429, { "retry-after": "60" });
      const snap = await getSnapshot(env, f);
      const tracked = snap.ledger.flatMap((r) => (r.program ? [{ mint: r.mint, program: r.program }] : []));
      const balances = await walletAtaBalances(address, tracked, env, f);
      return json({ ...walletExposure(snap, balances), source: snap.source }); // no-store: wallet results are not cached anywhere
    }
  } catch (e) { return errorResponse(e); }
  return json({ error: "Not found" }, 404);
}

async function ogResponse(env: Env): Promise<Response> {
  const key = new Request("https://cache.seizable.invalid/v1/og.png");
  const c = cache();
  const hit = c ? await c.match(key) : undefined;
  if (hit) return withSecurityHeaders(hit);
  const snap = await getSnapshot(env);
  const res = new Response(await renderOg(snap), { headers: { "content-type": "image/png", "cache-control": "public, max-age=900" } });
  if (c) await c.put(key, res.clone());
  return withSecurityHeaders(res);
}

async function page(req: Request, env: WorkerEnv, url: URL): Promise<Response> {
  const res = await env.ASSETS.fetch(req);
  if (!(res.headers.get("content-type") || "").includes("text/html")) return withSecurityHeaders(res);
  let snap: Snapshot | null = null;
  try { snap = await getSnapshot(env); } catch { snap = null; }
  if (!snap) return withSecurityHeaders(res);
  const n = compactUsd(snap.headline.killSwitchUsd);
  const title = `${n} of Solana stablecoins and tokenized stocks can be frozen or seized by issuer keys`;
  const out = new HTMLRewriter()
    .on("#hl-number", { element(e) { e.setInnerContent(n); } })
    .on("#hl-asof", { element(e) { e.setInnerContent(`as of ${snap.asOf.slice(0, 16).replace("T", " ")} UTC`); } })
    .on('meta[property="og:title"], meta[name="twitter:title"]', { element(e) { e.setAttribute("content", title); } })
    .on('meta[property="og:image"], meta[name="twitter:image"]', { element(e) { e.setAttribute("content", `${url.origin}/og.png?t=${snap.asOf.slice(0, 13)}`); } })
    .on('meta[property="og:url"]', { element(e) { e.setAttribute("content", url.origin + "/"); } })
    .transform(res);
  const r = withSecurityHeaders(out);
  r.headers.set("cache-control", "public, max-age=60");
  return r;
}

export default {
  async fetch(req: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/api/") || url.pathname === "/healthz") return handleApi(req, url, env);
    if (url.pathname === "/og.png") { try { return await ogResponse(env); } catch (e) { return errorResponse(e); } }
    if (url.pathname === "/" || url.pathname === "/index.html") return page(req, env, url);
    return withSecurityHeaders(await env.ASSETS.fetch(req));
  },
  async scheduled(_c: ScheduledController, env: WorkerEnv, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(recordDaily(env).then(() => undefined));
  },
} satisfies ExportedHandler<WorkerEnv>;
