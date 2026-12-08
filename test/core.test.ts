import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMint, uiAmount, fingerprint } from "../src/core/powers.ts";
import { buildRows, summarize, walletExposure, type TokenDef } from "../src/core/snapshot.ts";
import { parseMarkets, decodeTokenAccount } from "../src/sources.ts";
import { compactUsd } from "../src/core/format.ts";
import { renderOg } from "../src/og.ts";
import tokens from "../src/tokens.json" with { type: "json" };
import mints from "./fixtures/mints.json" with { type: "json" };
import markets from "./fixtures/markets.json" with { type: "json" };

const PYUSD = "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo";
const SHARED = "2apBGMsS6ti9RyF5TwQTDswXBWskiJP2LD4cUEDqYJjk";
const acc = mints.accounts as Record<string, unknown>;
const T = tokens as TokenDef[];
const snap = () => summarize(buildRows(T, T.map((t) => parseMint(acc[t.mint])), parseMarkets(markets)), "2026-12-09T00:00:00.000Z", mints.slot, []);

test("token list: 50 unique, valid mints, each with an issuer source", () => {
  assert.equal(T.length, 50);
  assert.equal(new Set(T.map((t) => t.mint)).size, 50);
  for (const t of T) { assert.match(t.mint, /^[1-9A-HJ-NP-Za-km-z]{32,44}$/); assert.match(t.source, /^https:\/\//); }
});

test("PYUSD: permanent delegate and freeze by the shared Paxos key; hook off, fee 0 bps", () => {
  const f = parseMint(acc[PYUSD])!;
  assert.equal(f.program, "token-2022");
  const by = (k: string) => f.powers.find((p) => p.kind === k);
  assert.equal(by("seize")?.key, SHARED);
  assert.equal(by("freeze")?.key, SHARED);
  assert.match(by("hook")!.state, /off today/);
  assert.match(by("fee")!.state, /^0 bps/);
});

test("xStocks: pausable + permanent delegate + scaled multiplier parsed", () => {
  const f = parseMint(acc["Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh"])!;
  assert.ok(f.powers.some((p) => p.kind === "pause"));
  assert.ok(f.powers.some((p) => p.kind === "seize"));
  assert.ok(f.multiplier > 1 && f.multiplier < 2);
  assert.equal(f.paused, false);
});

test("uiAmount keeps precision on big supplies", () => {
  assert.equal(uiAmount("8869829875409115", 6), 8869829875.409115);
  assert.equal(uiAmount("5", 6), 0.000005);
  assert.equal(uiAmount("200", 2, 1.5), 3);
});

test("non-mint accounts are rejected", () => {
  assert.equal(parseMint({ data: { parsed: { type: "account", info: {} } } }), null);
  assert.equal(parseMint(null), null);
});

test("snapshot: headline adds up and the shared key spans PYUSD, USDG and USDP", () => {
  const s = snap();
  const h = s.headline;
  assert.ok(h.killSwitchUsd > 1e9);
  assert.ok(Math.abs(h.seizeUsd + h.freezeOrPauseOnlyUsd - h.killSwitchUsd) < 1);
  const k = s.keys.find((x) => x.key === SHARED)!;
  assert.deepEqual(k.tokens.map((t) => t.symbol).sort(), ["PYUSD", "USDG", "USDP"]);
  // USDe has no freeze or delegate: tracked, not counted as a kill switch.
  assert.deepEqual(s.ledger.find((r) => r.symbol === "USDe")!.killSwitch, []);
});

test("issuer inventory is capped at CoinGecko circulating market cap", () => {
  const r = snap().ledger.filter((x) => x.capped);
  for (const x of r) assert.equal(x.countedUsd, x.cgMarketCapUsd);
});

test("missing price or mint is not counted and is labelled", () => {
  const rows = buildRows(T.slice(0, 2), [null, parseMint(acc[T[1]!.mint])], new Map());
  assert.ok(rows.every((r) => r.countedUsd === 0 && r.note));
});

test("wallet exposure merges accounts and flags frozen ones", () => {
  const s = snap();
  const w = walletExposure(s, [
    { mint: PYUSD, raw: "1000000", frozen: false }, { mint: PYUSD, raw: "2000000", frozen: true },
    { mint: "DEkqHyPN7GMRJ5cArtQFAWefqbZb33Hyf6s5iCwjEonT", raw: "5000000000", frozen: false },
    { mint: "So11111111111111111111111111111111111111112", raw: "9", frozen: false },
  ]);
  assert.equal(w.holdings.length, 2);
  const p = w.holdings.find((x) => x.symbol === "PYUSD")!;
  assert.equal(p.amount, 3); assert.equal(p.frozen, true);
  assert.ok(w.exposedUsd > 2.9 && w.exposedUsd < 3.1);
  assert.ok(w.totalUsd > w.exposedUsd);
});

test("token account decoder reads mint, amount and frozen state", () => {
  const b = new Uint8Array(165);
  b[64] = 0x40; b[65] = 0x42; b[66] = 0x0f; // 1,000,000
  b[108] = 2;
  const d = decodeTokenAccount(btoa(String.fromCharCode(...b)))!;
  assert.equal(d.raw, "1000000"); assert.equal(d.frozen, true); assert.equal(d.mint, "11111111111111111111111111111111");
  assert.equal(decodeTokenAccount(btoa("short")), null);
});

test("fingerprint ignores mint authority, notices key changes", () => {
  const f = parseMint(acc[PYUSD])!;
  const a = fingerprint(f.powers);
  const b = fingerprint(f.powers.map((p) => (p.kind === "seize" ? { ...p, key: "11111111111111111111111111111111" } : p)));
  assert.notEqual(a, b);
  assert.equal(fingerprint(f.powers.filter((p) => p.kind !== "mint")), a);
});

test("compactUsd", () => {
  assert.equal(compactUsd(12_437_000_000), "$12.4B");
  assert.equal(compactUsd(812_000_000), "$812M");
  assert.equal(compactUsd(4_100), "$4.10K");
});

test("OG card is a valid 1200x630 PNG", async () => {
  const png = await renderOg(snap());
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const dv = new DataView(png.buffer, png.byteOffset);
  assert.equal(dv.getUint32(16), 1200); assert.equal(dv.getUint32(20), 630);
  assert.ok(png.length < 60_000);
});

test("associated token address derivation matches the chain (Binance hot wallet USDC account)", async () => {
  const { associatedTokenAddress, jacobi } = await import("../src/lib/pda.ts");
  assert.equal(await associatedTokenAddress("5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"), "FzbcyEZ9m8xjtergWgWDq7mfPoHEbboBF791B6cTpzbq");
  assert.equal(jacobi(4n, 7n), 1); assert.equal(jacobi(3n, 7n), -1); assert.equal(jacobi(0n, 7n), 0);
});
