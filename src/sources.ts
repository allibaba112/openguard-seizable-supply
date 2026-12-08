// Outbound data: Solana RPC (mint + token accounts) and CoinGecko markets. Keys never leave the Worker.
import { base58Encode } from "./lib/base58.ts";
import { associatedTokenAddress } from "./lib/pda.ts";
import { HttpError, fetchWithTimeout } from "./lib/http.ts";
import { parseMint, type MintFacts } from "./core/powers.ts";
import type { Market } from "./core/snapshot.ts";

export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const DEFAULT_RPC = "https://api.mainnet-beta.solana.com";

export interface SourceEnv { RPC_URLS?: string; SOLANA_RPC_URL?: string; CG_API_KEY?: string; CG_API_PLAN?: string }

export function rpcUrls(env: SourceEnv): string[] {
  const list = [env.SOLANA_RPC_URL || "", ...(env.RPC_URLS || DEFAULT_RPC).split(",")].map((s) => s.trim()).filter((s) => s.startsWith("https://"));
  return list.length ? list : [DEFAULT_RPC];
}

async function rpc<T>(env: SourceEnv, method: string, params: unknown[], f: typeof fetch): Promise<T> {
  let last = 0;
  for (const url of rpcUrls(env)) {
    const res = await fetchWithTimeout(f, url, {
      method: "POST", redirect: "error", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }, 10000).catch(() => null);
    if (!res) { last = 504; continue; }
    if (res.status === 403 || res.status === 429 || res.status >= 500) { last = res.status; continue; }
    if (!res.ok) throw new HttpError(502, `Solana RPC ${res.status}`);
    const body = (await res.json()) as { result?: T; error?: unknown };
    if (body.error || body.result === undefined) throw new HttpError(502, "Solana RPC error");
    return body.result;
  }
  throw new HttpError(503, `Solana RPC unavailable (${last})`);
}

/** getMultipleAccounts(jsonParsed) in batches of 10 (the free publicnode limit), run in parallel. */
export async function readMints(mints: string[], env: SourceEnv, f: typeof fetch = fetch): Promise<{ facts: (MintFacts | null)[]; slot: number | null }> {
  const batches: string[][] = [];
  for (let i = 0; i < mints.length; i += 10) batches.push(mints.slice(i, i + 10));
  const results = await Promise.all(batches.map((b) => rpc<{ context?: { slot?: number }; value: unknown[] }>(env, "getMultipleAccounts", [b, { encoding: "jsonParsed", commitment: "confirmed" }], f)));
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
 * Balances in the wallet's associated token accounts for the tracked mints. Uses only
 * getMultipleAccounts (free public RPCs block indexed owner scans), in batches of 10.
 */
export async function walletAtaBalances(owner: string, tokens: { mint: string; program: "spl-token" | "token-2022" }[], env: SourceEnv, f: typeof fetch = fetch) {
  const atas = await Promise.all(tokens.map((t) => associatedTokenAddress(owner, t.mint, t.program === "token-2022" ? TOKEN_2022_PROGRAM : TOKEN_PROGRAM)));
  const batches: string[][] = [];
  for (let i = 0; i < atas.length; i += 10) batches.push(atas.slice(i, i + 10));
  type R = { value: ({ data: [string, string] } | null)[] };
  const opts = { encoding: "base64", dataSlice: { offset: 0, length: 109 }, commitment: "confirmed" };
  const results = await Promise.all(batches.map((b) => rpc<R>(env, "getMultipleAccounts", [b, opts], f)));
  return results.flatMap((r) => r.value).map((a) => (a ? decodeTokenAccount(a.data[0]) : null)).filter((x): x is NonNullable<typeof x> => !!x);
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
    const res = await fetchWithTimeout(f, `${cfg.base}/coins/markets?${q}`, { headers: cfg.headers, redirect: "error" }, 10000);
    if (res.status === 429) throw new HttpError(503, "CoinGecko rate limit");
    if (!res.ok) throw new HttpError(502, `CoinGecko ${res.status}`);
    for (const [k, v] of parseMarkets(await res.json())) markets.set(k, v);
  }
  return { plan: cfg.plan, markets };
}
