// Program-derived addresses (for associated token accounts), so a wallet check needs only
// getMultipleAccounts, which free public RPCs allow, instead of indexed owner scans.
import { base58Decode, base58Encode } from "./base58.ts";

const P = 2n ** 255n - 19n;
const D = (-121665n * modInv(121666n)) % P + P;
export const ATA_PROGRAM = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";

function mod(a: bigint): bigint { const r = a % P; return r < 0n ? r + P : r; }
function modPow(b: bigint, e: bigint): bigint { let r = 1n; b = mod(b); while (e > 0n) { if (e & 1n) r = (r * b) % P; b = (b * b) % P; e >>= 1n; } return r; }
function modInv(a: bigint): bigint { return modPow(((a % P) + P) % P, P - 2n); }

/** True if 32 bytes decompress to an ed25519 point (same rule as curve25519-dalek's decompress). */
export function isOnCurve(b: Uint8Array): boolean {
  let y = 0n;
  for (let i = 31; i >= 0; i--) y = (y << 8n) | BigInt(i === 31 ? (b[i]! & 0x7f) : b[i]!);
  y = mod(y);
  const y2 = (y * y) % P;
  const u = mod(y2 - 1n), v = mod(D * y2 + 1n);
  // u/v is a square iff the Jacobi symbol of u*v is not -1 (0 counts: x = 0).
  return jacobi((u * v) % P, P) !== -1;
}

/** Jacobi symbol (a/n) for odd n, by the binary algorithm: no big multiplications, fast enough for 50 PDAs per request. */
export function jacobi(a: bigint, n: bigint): number {
  a %= n; let t = 1;
  while (a !== 0n) {
    while ((a & 1n) === 0n) { a >>= 1n; const r = n & 7n; if (r === 3n || r === 5n) t = -t; }
    [a, n] = [n, a];
    if ((a & 3n) === 3n && (n & 3n) === 3n) t = -t;
    a %= n;
  }
  return n === 1n ? t : 0;
}

const enc = new TextEncoder();
export async function findProgramAddress(seeds: Uint8Array[], programId: string): Promise<string> {
  const pid = base58Decode(programId)!;
  const marker = enc.encode("ProgramDerivedAddress");
  for (let bump = 255; bump >= 0; bump--) {
    const parts = [...seeds, Uint8Array.of(bump), pid, marker];
    const buf = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
    let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", buf));
    if (!isOnCurve(h)) return base58Encode(h).padStart(32, "1");
  }
  throw new Error("no viable bump");
}

export function associatedTokenAddress(owner: string, mint: string, tokenProgram: string): Promise<string> {
  return findProgramAddress([base58Decode(owner)!, base58Decode(tokenProgram)!, base58Decode(mint)!], ATA_PROGRAM);
}
