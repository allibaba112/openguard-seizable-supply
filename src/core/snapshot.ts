// Pure aggregation: tokens + mint facts + prices -> headline, ledger, key map.
import { KILL_SWITCH, uiAmount, type MintFacts, type Power, type PowerKind } from "./powers.ts";

export interface TokenDef { symbol: string; name: string; kind: "stablecoin" | "stock" | "rwa"; cg: string; mint: string; source: string }
export interface Market { priceUsd: number | null; marketCapUsd: number | null; lastUpdated: string | null }

export interface LedgerRow {
  symbol: string; name: string; kind: TokenDef["kind"]; mint: string; cg: string; source: string;
  program: MintFacts["program"] | null; decimals: number | null; multiplier: number;
  supply: number | null; priceUsd: number | null; cgMarketCapUsd: number | null; priceAsOf: string | null;
  /** Solana supply x CoinGecko price. */
  solanaValueUsd: number | null;
  /** Value counted in the headline: solanaValue, capped at CoinGecko's circulating market cap (issuer inventory is not circulating). */
  countedUsd: number;
  capped: boolean;
  paused: boolean;
  powers: Power[];
  killSwitch: PowerKind[];
  note: string | null;
}

export interface KeyRow { key: string; usd: number; tokens: { symbol: string; mint: string; kinds: PowerKind[] }[]; kinds: PowerKind[] }

export interface Snapshot {
  version: 1;
  asOf: string;
  slot: number | null;
  source: "live" | "stored";
  headline: { killSwitchUsd: number; seizeUsd: number; freezeOrPauseOnlyUsd: number; noPowerUsd: number; trackedUsd: number; tokens: number; tokensWithKillSwitch: number };
  ledger: LedgerRow[];
  keys: KeyRow[];
  warnings: string[];
}

export function buildRows(tokens: TokenDef[], mints: (MintFacts | null)[], markets: Map<string, Market>): LedgerRow[] {
  return tokens.map((t, i) => {
    const f = mints[i] ?? null;
    const m = markets.get(t.cg) ?? null;
    const supply = f ? uiAmount(f.supplyRaw, f.decimals, f.multiplier) : null;
    const price = m?.priceUsd ?? null;
    const solanaValueUsd = supply !== null && price !== null ? supply * price : null;
    const cap = m?.marketCapUsd && m.marketCapUsd > 0 ? m.marketCapUsd : null;
    const capped = solanaValueUsd !== null && cap !== null && solanaValueUsd > cap;
    const countedUsd = solanaValueUsd === null ? 0 : capped ? (cap as number) : solanaValueUsd;
    const powers = f?.powers ?? [];
    const killSwitch = KILL_SWITCH.filter((k) => powers.some((p) => p.kind === k));
    let note: string | null = null;
    if (!f) note = "Mint account could not be read; not counted.";
    else if (price === null) note = "No CoinGecko price right now; not counted.";
    else if (capped) note = "Solana supply is larger than CoinGecko's circulating market cap (issuer inventory), so the market cap is counted.";
    return { symbol: t.symbol, name: t.name, kind: t.kind, mint: t.mint, cg: t.cg, source: t.source, program: f?.program ?? null, decimals: f?.decimals ?? null, multiplier: f?.multiplier ?? 1,
      supply, priceUsd: price, cgMarketCapUsd: cap, priceAsOf: m?.lastUpdated ?? null, solanaValueUsd, countedUsd, capped,
      paused: f?.paused ?? false, powers, killSwitch, note };
  }).sort((a, b) => b.countedUsd - a.countedUsd);
}

export function keyMap(rows: LedgerRow[]): KeyRow[] {
  const by = new Map<string, KeyRow>();
  for (const r of rows) {
    const perKey = new Map<string, PowerKind[]>();
    for (const p of r.powers) if (p.kind !== "mint") perKey.set(p.key, [...(perKey.get(p.key) ?? []), p.kind]);
    for (const [key, kinds] of perKey) {
      const k = by.get(key) ?? { key, usd: 0, tokens: [], kinds: [] };
      k.tokens.push({ symbol: r.symbol, mint: r.mint, kinds });
      if (kinds.some((x) => KILL_SWITCH.includes(x))) k.usd += r.countedUsd;
      for (const x of kinds) if (!k.kinds.includes(x)) k.kinds.push(x);
      by.set(key, k);
    }
  }
  return [...by.values()].filter((k) => k.kinds.some((x) => KILL_SWITCH.includes(x))).sort((a, b) => b.usd - a.usd || b.tokens.length - a.tokens.length);
}

export function summarize(rows: LedgerRow[], asOf: string, slot: number | null, warnings: string[], source: Snapshot["source"] = "live"): Snapshot {
  let kill = 0, seize = 0, other = 0, none = 0;
  for (const r of rows) {
    if (r.killSwitch.includes("seize")) seize += r.countedUsd;
    else if (r.killSwitch.length) other += r.countedUsd;
    else none += r.countedUsd;
    if (r.killSwitch.length) kill += r.countedUsd;
  }
  return { version: 1, asOf, slot, source,
    headline: { killSwitchUsd: kill, seizeUsd: seize, freezeOrPauseOnlyUsd: other, noPowerUsd: none, trackedUsd: kill + none, tokens: rows.length, tokensWithKillSwitch: rows.filter((r) => r.killSwitch.length).length },
    ledger: rows, keys: keyMap(rows), warnings };
}

/** Wallet exposure: pure function over a snapshot and the wallet's raw balances. */
export interface WalletHolding { symbol: string; mint: string; amount: number; usd: number; frozen: boolean; killSwitch: PowerKind[]; keys: { key: string; kinds: PowerKind[] }[] }
export function walletExposure(snap: Snapshot, balances: { mint: string; raw: string; frozen: boolean }[]) {
  const rows = new Map(snap.ledger.map((r) => [r.mint, r]));
  const merged = new Map<string, { raw: bigint; frozen: boolean }>();
  for (const b of balances) {
    if (!rows.has(b.mint) || b.raw === "0") continue;
    const m = merged.get(b.mint) ?? { raw: 0n, frozen: false };
    merged.set(b.mint, { raw: m.raw + BigInt(b.raw), frozen: m.frozen || b.frozen });
  }
  const holdings: WalletHolding[] = [];
  for (const [mint, { raw, frozen }] of merged) {
    const r = rows.get(mint)!;
    if (r.decimals === null) continue;
    const amount = uiAmount(raw.toString(), r.decimals, r.multiplier);
    const keys = new Map<string, PowerKind[]>();
    for (const p of r.powers) if (KILL_SWITCH.includes(p.kind)) keys.set(p.key, [...(keys.get(p.key) ?? []), p.kind]);
    holdings.push({ symbol: r.symbol, mint, amount, usd: r.priceUsd !== null ? amount * r.priceUsd : 0, frozen, killSwitch: r.killSwitch, keys: [...keys].map(([key, kinds]) => ({ key, kinds })) });
  }
  holdings.sort((a, b) => b.usd - a.usd);
  const exposedUsd = holdings.filter((h) => h.killSwitch.length).reduce((s, h) => s + h.usd, 0);
  const totalUsd = holdings.reduce((s, h) => s + h.usd, 0);
  return { exposedUsd, totalUsd, holdings, asOf: snap.asOf };
}
