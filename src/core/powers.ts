// Pure parsing of a jsonParsed SPL / Token-2022 mint account into issuer powers.
// No I/O here, so the same code can back the page, a paid API, alerts or a widget.

export type PowerKind = "seize" | "freeze" | "pause" | "hook" | "fee" | "rescale" | "mint";
export const KILL_SWITCH: readonly PowerKind[] = ["seize", "freeze", "pause"];

export interface Power {
  kind: PowerKind;
  key: string;
  /** Plain-language current state, e.g. "off (no program set)" or "0 bps today". */
  state: string;
}

export interface MintFacts {
  program: "spl-token" | "token-2022";
  supplyRaw: string;
  decimals: number;
  /** Token-2022 scaled UI multiplier (xStocks use it for corporate actions). 1 when absent. */
  multiplier: number;
  paused: boolean;
  powers: Power[];
}

const TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const isKey = (v: unknown): v is string => typeof v === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v);
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});

/** Parse one getMultipleAccounts(jsonParsed) entry. Returns null if it is not a mint. */
export function parseMint(account: unknown): MintFacts | null {
  const acc = obj(account);
  const parsed = obj(obj(acc.data).parsed);
  if (parsed.type !== "mint") return null;
  const info = obj(parsed.info);
  const decimals = Number(info.decimals);
  const supplyRaw = typeof info.supply === "string" && /^\d+$/.test(info.supply) ? info.supply : null;
  if (!Number.isInteger(decimals) || supplyRaw === null) return null;

  const powers: Power[] = [];
  let multiplier = 1;
  let paused = false;
  if (isKey(info.mintAuthority)) powers.push({ kind: "mint", key: info.mintAuthority, state: "can mint new supply" });
  if (isKey(info.freezeAuthority)) powers.push({ kind: "freeze", key: info.freezeAuthority, state: "can freeze any holder's account" });

  for (const raw of Array.isArray(info.extensions) ? info.extensions : []) {
    const e = obj(raw);
    const s = obj(e.state);
    switch (e.extension) {
      case "permanentDelegate":
        if (isKey(s.delegate)) powers.push({ kind: "seize", key: s.delegate, state: "can move or burn tokens from any account" });
        break;
      case "pausableConfig":
        paused = s.paused === true;
        if (isKey(s.authority)) powers.push({ kind: "pause", key: s.authority, state: paused ? "PAUSED now" : "can halt all transfers (not paused)" });
        break;
      case "transferHook":
        if (isKey(s.authority)) powers.push({ kind: "hook", key: s.authority, state: isKey(s.programId) ? `hook program set: ${s.programId}` : "off today, can be switched on" });
        break;
      case "transferFeeConfig": {
        const bps = Number(obj(s.newerTransferFee).transferFeeBasisPoints);
        if (isKey(s.transferFeeConfigAuthority))
          powers.push({ kind: "fee", key: s.transferFeeConfigAuthority, state: Number.isFinite(bps) ? `${bps} bps fee today, can be raised` : "fee can be changed" });
        break;
      }
      case "scaledUiAmountConfig": {
        const m = Number(s.multiplier);
        if (Number.isFinite(m) && m > 0) multiplier = m;
        if (isKey(s.authority)) powers.push({ kind: "rescale", key: s.authority, state: `can change the balance multiplier (now ${Number.isFinite(m) ? m : "?"})` });
        break;
      }
    }
  }
  return { program: acc.owner === TOKEN_2022 ? "token-2022" : "spl-token", supplyRaw, decimals, multiplier, paused, powers };
}

/** Whole-token UI amount from a raw u64 string, without float overflow on the integer part. */
export function uiAmount(raw: string, decimals: number, multiplier = 1): number {
  const s = raw.padStart(decimals + 1, "0");
  const whole = s.slice(0, s.length - decimals);
  const frac = decimals ? s.slice(s.length - decimals) : "0";
  return Number(`${whole}.${frac}`) * multiplier;
}

/** Stable fingerprint of a token's powers, used by the change log. */
export function fingerprint(powers: Power[]): string {
  return powers.filter((p) => p.kind !== "mint").map((p) => `${p.kind}:${p.key}:${p.kind === "pause" || p.kind === "fee" || p.kind === "hook" ? p.state : ""}`).sort().join("|");
}
