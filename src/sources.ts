// Outbound data: Solana RPC (mint + token accounts) and CoinGecko markets. Keys never leave the Worker.
import { base58Encode } from "./lib/base58.ts";
import { associatedTokenAddress } from "./lib/pda.ts";
import { HttpError, fetchWithTimeout } from "./lib/http.ts";
import { parseMint, type MintFacts } from "./core/powers.ts";
import type { Market } from "./core/snapshot.ts";

export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const DEFAULT_RPC = "https://solana-mainnet.gateway.tatum.io,https://solana-rpc.publicnode.com";
export const USER_AGENT = "OpenGuard-SeizableSupply/0.1 (+https://github.com/allibaba112/openguard-seizable-supply)";

export interface SourceEnv { RPC_URLS?: string; SOLANA_RPC_URL?: string; CG_API_KEY?: string; CG_API_PLAN?: string }

export function rpcUrls(env: SourceEnv): string[] {
  const list = [env.SOLANA_RPC_URL || "", ...(env.RPC_URLS || DEFAULT_RPC).split(",")].map((s) => s.trim()).filter((s) => s.startsWith("https://"));
  return list.length ? list : [DEFAULT_RPC];
}

const SMALL_BATCH_RPCS = ["solana-rpc.publicnode.com"]; // free tier: max 10 accounts per getMultipleAccounts

async function rpc<T>(env: SourceEnv, method: string, params: unknown[], f: typeof fetch, accounts = 0): Promise<T> {
  let last = 0;
  for (const url of rpcUrls(env)) {
    if (accounts > 10 && SMALL_BATCH_RPCS.some((h) => url.includes(h))) continue;
    const res = await fetchWithTimeout(f, url, {
      method: "POST", redirect: "error", headers: { "content-type": "application/json", "user-agent": USER_AGENT },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }, 10000).catch(() => null);
    if (!res) { last = 504; continue; }
    if (res.status === 403 || res.status === 429 || res.status >= 500) { last = res.status; continue; }
    if (!res.ok) { last = res.status; continue; }
    const body = (await res.json().catch(() => ({}))) as { result?: T; error?: unknown };
    if (body.error || body.result === undefined) { last = 502; continue; }
    return body.result;
  }
  throw new HttpError(503, `Solana RPC unavailable (${last})`);
}

/**
 * getMultipleAccounts(jsonParsed) for the mint list. Tries all mints in one call first (Tatum's free
 * gateway allows 100); if every RPC that allows large batches fails, falls back to batches of 10 in
 * parallel (the free publicnode limit).
 */
export async function readMints(mints: string[], env: SourceEnv, f: typeof fetch = fetch): Promise<{ facts: (MintFacts | null)[]; slot: number | null }> {
  type R = { context?: { slot?: number }; value: unknown[] };
  const opts = { encoding: "jsonParsed", commitment: "confirmed" };
  let results: R[];
  try {
    results = [await rpc<R>(env, "getMultipleAccounts", [mints, opts], f, mints.length)];
  } catch {
    const batches: string[][] = [];
    for (let i = 0; i < mints.length; i += 10) batches.push(mints.slice(i, i + 10));
    results = await Promise.all(batches.map((b) => rpc<R>(env, "getMultipleAccounts", [b, opts], f)));
  }
  const slots = results.map((r) => r.context?.slot).filter((x): x is number => typeof x === "number");
  return { facts: results.flatMap((r) => r.value.map((a) => (a ? parseMint(a) : null))), slot: slots.length ? Math.min(...slots) : null };
}

/** Decode the first 109 bytes of a token account: mint 0..32, amount 64..72, state at 108 (2 = frozen). */
export function decodeTokenAccount(b64: string): { mint: string; raw: string; frozen: boolean } | null {
  const bin = atob(b64);
  if (bin.length < 109) return null;
  const b = new Uint8Array(109);
  for (let i = 0; i < 109; i++) b[i] = bin.charCodeAt(i);
  let amount = 0n;
  for (let i = 71; i >= 64; i--) amount = (amount << 8n) + BigInt(b[i] as number);
  return { mint: base58Encode(b.subarray(0, 32)), raw: amount.toString(), frozen: b[108] === 2 };
}

/**
 * Balances in the wallet's associated token accounts for the tracked mints, under both token programs
 * (100 accounts for 50 mints), in ONE getMultipleAccounts call. Free publicnode allows 10 accounts per
 * call and blocks indexed owner scans; Tatum's free gateway allows 100 per call.
 */
export async function walletAtaBalances(owner: string, tokens: { mint: string }[], env: SourceEnv, f: typeof fetch = fetch) {
  const atas = (await Promise.all(tokens.map((t) => Promise.all([associatedTokenAddress(owner, t.mint, TOKEN_PROGRAM), associatedTokenAddress(owner, t.mint, TOKEN_2022_PROGRAM)])))).flat();
  type R = { value: ({ data: [string, string] } | null)[] };
  const opts = { encoding: "base64", dataSlice: { offset: 0, length: 109 }, commitment: "confirmed" };
  let r: R;
  try {
    r = await rpc<R>(env, "getMultipleAccounts", [atas, opts], f, 100);
  } catch {
    // Fallback: batches of 10 on any public RPC (publicnode's free limit).
    const batches: string[][] = [];
    for (let i = 0; i < atas.length; i += 10) batches.push(atas.slice(i, i + 10));
    const rs = await Promise.all(batches.map((b) => rpc<R>(env, "getMultipleAccounts", [b, opts], f)));
    r = { value: rs.flatMap((x) => x.value) };
  }
  return r.value.map((a) => (a ? decodeTokenAccount(a.data[0]) : null)).filter((x): x is NonNullable<typeof x> => !!x);
}

export type CgPlan = "analyst" | "demo" | "keyless";
export function cgConfig(env: SourceEnv): { plan: CgPlan; base: string; headers: Record<string, string> } {
  const key = (env.CG_API_KEY || "").trim();
  const plan = (env.CG_API_PLAN || "demo").trim().toLowerCase();
  if (key && ["analyst", "lite", "pro", "enterprise"].includes(plan)) return { plan: "analyst", base: "https://pro-api.coingecko.com/api/v3", headers: { "x-cg-pro-api-key": key, accept: "application/json" } };
  if (key) return { plan: "demo", base: "https://api.coingecko.com/api/v3", headers: { "x-cg-demo-api-key": key, accept: "application/json" } };
  return { plan: "keyless", base: "https://api.coingecko.com/api/v3", headers: { accept: "application/json" } };
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function parseMarkets(body: unknown): Map<string, Market> {
  const out = new Map<string, Market>();
  for (const c of Array.isArray(body) ? body : []) {
    const o = (c ?? {}) as Record<string, unknown>;
    if (typeof o.id !== "string") continue;
    out.set(o.id, { priceUsd: num(o.current_price), marketCapUsd: num(o.market_cap), lastUpdated: typeof o.last_updated === "string" ? o.last_updated.slice(0, 30) : null });
  }
  return out;
}

/** CoinGecko /coins/markets for up to 250 ids per call. */
export async function readMarkets(ids: string[], env: SourceEnv, f: typeof fetch = fetch): Promise<{ plan: CgPlan; markets: Map<string, Market> }> {
  const cfg = cgConfig(env);
  const markets = new Map<string, Market>();
  for (let i = 0; i < ids.length; i += 250) {
    const q = new URLSearchParams({ vs_currency: "usd", ids: ids.slice(i, i + 250).join(","), per_page: "250", page: "1" });
    const res = await fetchWithTimeout(f, `${cfg.base}/coins/markets?${q}`, { headers: { ...cfg.headers, "user-agent": USER_AGENT }, redirect: "error" }, 10000);
    if (res.status === 429) throw new HttpError(503, "CoinGecko rate limit");
    if (!res.ok) throw new HttpError(502, `CoinGecko ${res.status}`);
    for (const [k, v] of parseMarkets(await res.json())) markets.set(k, v);
  }
  return { plan: cfg.plan, markets };
}
