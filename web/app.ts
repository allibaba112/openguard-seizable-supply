// Renders everything with textContent / createElement only. No innerHTML anywhere.
import { compactUsd, fullUsd } from "../src/core/format.ts";
import type { Snapshot, LedgerRow, KeyRow } from "../src/core/snapshot.ts";
import type { PowerKind } from "../src/core/powers.ts";

type Attrs = Record<string, string>;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs | null, ...kids: (Node | string | null | undefined | false)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) el.setAttribute(k, v);
  for (const c of kids) if (c !== null && c !== undefined && c !== false) el.append(typeof c === "string" ? document.createTextNode(c) : c);
  return el;
}
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const short = (k: string) => `${k.slice(0, 4)}…${k.slice(-4)}`;
const explorer = (a: string) => `https://explorer.solana.com/address/${encodeURIComponent(a)}`;
const cgPage = (id: string) => `https://www.coingecko.com/en/coins/${encodeURIComponent(id)}`;
const ext = (href: string, text: string, label?: string) => h("a", { href, target: "_blank", rel: "noopener noreferrer", ...(label ? { "aria-label": label } : {}) }, text);
const VERB: Record<PowerKind, string> = { seize: "seize", freeze: "freeze", pause: "pause", hook: "hook", fee: "fee", rescale: "rescale", mint: "mint" };
const LABEL: Record<PowerKind, string> = { seize: "Permanent delegate (seize or burn)", freeze: "Freeze authority", pause: "Pause authority", hook: "Transfer hook authority", fee: "Transfer fee authority", rescale: "Balance multiplier authority", mint: "Mint authority" };
const asOf = (iso: string) => `${iso.slice(0, 16).replace("T", " ")} UTC`;

function hero(s: Snapshot) {
  const hl = s.headline;
  $("hl-number").textContent = compactUsd(hl.killSwitchUsd);
  $("hl-asof").textContent = `${fullUsd(hl.killSwitchUsd)} across ${hl.tokensWithKillSwitch} of ${hl.tokens} tokens · as of ${asOf(s.asOf)}${s.slot ? ` · slot ${s.slot.toLocaleString("en-US")}` : ""}`;
  const total = Math.max(hl.trackedUsd, 1);
  $("seg-seize").style.width = `${(hl.seizeUsd / total) * 100}%`;
  $("seg-frz").style.width = `${(hl.freezeOrPauseOnlyUsd / total) * 100}%`;
  $("split-bar").setAttribute("aria-label", `${compactUsd(hl.seizeUsd)} seizable, ${compactUsd(hl.freezeOrPauseOnlyUsd)} freeze or pause only, ${compactUsd(hl.noPowerUsd)} with no kill switch`);
  $("lg-seize").textContent = compactUsd(hl.seizeUsd);
  $("lg-frz").textContent = compactUsd(hl.freezeOrPauseOnlyUsd);
  $("lg-none").textContent = compactUsd(hl.noPowerUsd);
  $("split").hidden = false;
  const text = `${compactUsd(hl.killSwitchUsd)} of Solana stablecoins and tokenized stocks can be frozen or seized by an issuer key, without the holder signing.\n\nWhich keys, and is your wallet exposed?`;
  $<HTMLAnchorElement>("share").href = `https://x.com/intent/post?${new URLSearchParams({ text, url: location.origin + "/" })}`;
  const st = $("status");
  st.textContent = s.source === "live" ? "live" : "stored snapshot";
  st.className = `status ${s.source}`;
  if (s.warnings.length) { const w = $("warn"); w.textContent = s.warnings.join(" "); w.hidden = false; }
}

function keyItem(k: KeyRow, max: number) {
  const fill = h("span", { class: "key-fill" });
  fill.style.width = `${Math.max(0.5, (k.usd / max) * 100)}%`;
  const shown = k.tokens.slice(0, 8);
  return h("li", { class: "key" },
    h("div", { class: "key-top" },
      h("span", null, ext(explorer(k.key), short(k.key), `Key ${k.key} on Solana Explorer`), k.tokens.length > 1 ? h("span", { class: "shared" }, `${k.tokens.length} tokens`) : null),
      h("span", { class: "key-usd" }, compactUsd(k.usd))),
    h("div", { class: "key-track", "aria-hidden": "true" }, fill),
    h("p", { class: "key-meta" }, keyMeta(k)),
    h("div", { class: "chips" }, ...shown.map((t) => h("span", { class: "chip" }, `${t.symbol} `, h("i", null, t.kinds.map((x) => VERB[x]).join("·")))),
      k.tokens.length > shown.length ? h("span", { class: "chip" }, `+${k.tokens.length - shown.length} more`) : null));
}

const KILL: PowerKind[] = ["seize", "freeze", "pause"];
function keyMeta(k: KeyRow): string {
  const kill = k.kinds.filter((x) => KILL.includes(x)).map((x) => VERB[x]);
  const later = k.kinds.filter((x) => !KILL.includes(x)).map((x) => VERB[x]);
  return `Can ${kill.join(", ")} ${fullUsd(k.usd)}${later.length ? `; can also switch on: ${later.join(", ")}` : ""}.`;
}

function sharedCallout(keys: KeyRow[]) {
  const shared = keys.filter((k) => k.tokens.length > 1);
  if (!shared.length) return null;
  return h("div", { class: "callout" },
    h("p", { class: "callout-h" }, `${shared.length} single keys each hold kill-switch powers over several tokens`),
    h("ul", null, ...shared.slice(0, 4).map((k) => h("li", null, ext(explorer(k.key), short(k.key)), ` ${k.kinds.filter((x) => KILL.includes(x)).map((x) => VERB[x]).join(" + ")} on ${k.tokens.length <= 4 ? k.tokens.map((t) => t.symbol).join(", ") : `${k.tokens.length} tokens`}: `, h("b", null, compactUsd(k.usd))))));
}

const GLYPHS: [PowerKind, string][] = [["seize", "S"], ["freeze", "F"], ["pause", "P"], ["hook", "H"], ["fee", "%"]];
function ledgerItem(r: LedgerRow) {
  const has = (k: PowerKind) => r.powers.some((p) => p.kind === k);
  const glyphs = h("span", { class: "glyphs", "aria-label": r.killSwitch.length ? `Kill switch: ${r.killSwitch.join(", ")}` : "No kill switch" },
    ...GLYPHS.map(([k, g]) => h("span", { class: `g${has(k) ? (k === "hook" || k === "fee" ? " sw2" : " on") : ""}`, title: LABEL[k], "aria-hidden": "true" }, g)));
  const rows = r.powers.map((p) => h("tr", null, h("th", null, LABEL[p.kind]), h("td", null, h("span", { class: "k" }, ext(explorer(p.key), p.key)), h("br", null), p.state)));
  const facts = [
    ["Solana supply", r.supply !== null ? r.supply.toLocaleString("en-US", { maximumFractionDigits: 2 }) : "unavailable"],
    ["CoinGecko price", r.priceUsd !== null ? `$${r.priceUsd.toLocaleString("en-US", { maximumFractionDigits: 4 })}${r.priceAsOf ? ` (as of ${asOf(r.priceAsOf)})` : ""}` : "unavailable"],
    ["Value on Solana", r.solanaValueUsd !== null ? fullUsd(r.solanaValueUsd) : "unavailable"],
    ["CoinGecko market cap (all chains)", r.cgMarketCapUsd !== null ? fullUsd(r.cgMarketCapUsd) : "unavailable"],
    ["Counted here", fullUsd(r.countedUsd)],
    ["Program", r.program ?? "unread"],
  ].map(([a, b]) => h("tr", null, h("th", null, a!), h("td", null, b!)));
  return h("li", { class: "row" }, h("details", null,
    h("summary", null, h("span", { class: "sym" }, r.symbol), h("span", { class: "name" }, r.name), h("span", { class: "val" }, compactUsd(r.countedUsd)), glyphs),
    h("div", { class: "detail" },
      r.note ? h("p", { class: "note" }, r.note) : null,
      h("table", null, h("tbody", null, ...facts, ...(rows.length ? rows : [h("tr", null, h("th", null, "Powers"), h("td", null, "None found on the mint account"))]))),
      h("p", { class: "verify" }, ext(explorer(r.mint), "Mint on Solana Explorer ↗"), ext(cgPage(r.cg), "CoinGecko ↗"), ext(r.source, "Issuer's published address ↗")))));
}

function render(s: Snapshot) {
  hero(s);
  const max = Math.max(...s.keys.map((k) => k.usd), 1);
  $("key-list").replaceChildren(...s.keys.slice(0, 12).map((k) => keyItem(k, max)));
  const c = sharedCallout(s.keys);
  if (c) $("key-list").before(c);
  const top = s.ledger.slice(0, 12), rest = s.ledger.slice(12);
  $("ledger-list").replaceChildren(...top.map(ledgerItem));
  if (rest.length) { $("ledger-rest").replaceChildren(...rest.map(ledgerItem)); $("ledger-more").hidden = false; $("ledger-more").querySelector("summary")!.textContent = `Show all ${s.ledger.length} tokens`; }
}

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { headers: { accept: "application/json" } });
  const body = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(body.error || `Request failed (${r.status})`);
  return body;
}

async function loadChanges() {
  const box = $("change-body");
  try {
    const c = await getJson<{ tracking: boolean; changes: { at: string; symbol: string; mint: string; before: string; after: string }[]; history: { date: string; killSwitchUsd: number }[] }>("/api/v1/changes");
    if (!c.tracking) { box.textContent = "Change tracking is not switched on for this deployment."; return; }
    const first = c.history[0];
    const kids: Node[] = [h("p", null, first ? `Tracking daily since ${first.date}. ` : "Tracking starts with the first daily snapshot. ", c.changes.length ? `${c.changes.length} change(s) recorded.` : "No changes to powers or keys so far.")];
    if (c.history.length > 1) kids.push(h("p", null, `Kill-switch value by day: ${c.history.slice(-7).map((x) => `${x.date.slice(5)} ${compactUsd(x.killSwitchUsd)}`).join(" · ")}`));
    if (c.changes.length) kids.push(h("ol", { class: "ledger" }, ...c.changes.slice(0, 20).map((x) => h("li", { class: "row detail" }, h("p", null, h("b", null, `${x.symbol} `), `changed on ${asOf(x.at)}. `, ext(explorer(x.mint), "Check the mint ↗")), h("p", { class: "muted" }, `Before: ${x.before || "none"}`), h("p", { class: "muted" }, `After: ${x.after || "none"}`)))));
    box.replaceChildren(...kids);
    box.classList.remove("muted");
  } catch { box.textContent = "Change log unavailable right now."; }
}

function wallet() {
  const form = $<HTMLFormElement>("wform"), input = $<HTMLInputElement>("addr"), out = $("wresult");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const a = input.value.trim();
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a)) { out.replaceChildren(h("p", { class: "err" }, "That doesn't look like a Solana address (32 to 44 letters and numbers).")); return; }
    out.replaceChildren(h("p", { class: "muted" }, "Reading token accounts…"));
    try {
      const w = await getJson<{ exposedUsd: number; totalUsd: number; asOf: string; holdings: { symbol: string; mint: string; usd: number; amount: number; frozen: boolean; killSwitch: PowerKind[]; keys: { key: string; kinds: PowerKind[] }[] }[] }>(`/api/v1/wallet?address=${encodeURIComponent(a)}`);
      if (!w.holdings.length) { out.replaceChildren(h("p", null, "This wallet holds none of the 50 tracked stablecoins or tokenized stocks.")); return; }
      out.replaceChildren(
        h("p", { class: "wsum" }, h("span", { class: "big" }, compactUsd(w.exposedUsd)), `of this wallet's ${fullUsd(w.totalUsd)} in tracked tokens sits under an issuer kill switch.`),
        h("ol", { class: "ledger" }, ...w.holdings.map((x) => h("li", { class: "row detail" },
          h("p", null, h("b", null, x.symbol), ` · ${x.amount.toLocaleString("en-US", { maximumFractionDigits: 4 })} · ${fullUsd(x.usd)}`, x.frozen ? h("b", { class: "err" }, " · FROZEN now") : null),
          h("p", { class: "muted" }, x.keys.length ? "Held by: " : "No kill switch.", ...x.keys.flatMap((k, i) => [i ? ", " : "", ext(explorer(k.key), short(k.key)), ` (${k.kinds.join(", ")})`]))))),
        h("p", { class: "asof" }, `Prices as of ${asOf(w.asOf)}. Balances read live, not stored.`));
    } catch (err) { out.replaceChildren(h("p", { class: "err" }, err instanceof Error ? err.message : "Check failed.")); }
  });
}

wallet();
getJson<Snapshot>("/api/v1/supply").then(render).catch((e: unknown) => {
  $("hl-asof").textContent = "Live data unavailable right now";
  const w = $("warn"); w.textContent = e instanceof Error ? e.message : "Live data unavailable."; w.hidden = false;
  $("key-list").replaceChildren(h("li", { class: "muted" }, "Unavailable."));
  $("ledger-list").replaceChildren(h("li", { class: "muted" }, "Unavailable."));
});
loadChanges();
