// Open Graph card (1200x630 PNG) drawn with a 5x7 pixel font and encoded with the
// runtime's own CompressionStream. No image libraries, no fonts to fetch, tiny CPU cost.
import type { Snapshot } from "./core/snapshot.ts";
import { compactUsd } from "./core/format.ts";

const W = 1200, H = 630;
const PALETTE = [0x101114, 0xf2efe8, 0xd4b996, 0x6c8cff, 0x8a8678, 0x24262c];
const G: Record<string, number[]> = {
  "0": [14,17,19,21,25,17,14], "1": [4,12,4,4,4,4,14], "2": [14,17,1,2,4,8,31], "3": [31,2,4,2,1,17,14],
  "4": [2,6,10,18,31,2,2], "5": [31,16,30,1,1,17,14], "6": [6,8,16,30,17,17,14], "7": [31,1,2,4,8,8,8],
  "8": [14,17,17,14,17,17,14], "9": [14,17,17,15,1,2,12], A: [14,17,17,31,17,17,17], B: [30,17,17,30,17,17,30],
  C: [14,17,16,16,16,17,14], D: [28,18,17,17,17,18,28], E: [31,16,16,30,16,16,31], F: [31,16,16,30,16,16,16],
  G: [14,17,16,23,17,17,15], H: [17,17,17,31,17,17,17], I: [14,4,4,4,4,4,14], J: [7,2,2,2,2,18,12],
  K: [17,18,20,24,20,18,17], L: [16,16,16,16,16,16,31], M: [17,27,21,21,17,17,17], N: [17,17,25,21,19,17,17],
  O: [14,17,17,17,17,17,14], P: [30,17,17,30,16,16,16], Q: [14,17,17,17,21,18,13], R: [30,17,17,30,20,18,17],
  S: [15,16,16,14,1,1,30], T: [31,4,4,4,4,4,4], U: [17,17,17,17,17,17,14], V: [17,17,17,17,17,10,4],
  W: [17,17,17,21,21,21,10], X: [17,17,10,4,10,17,17], Y: [17,17,10,4,4,4,4], Z: [31,1,2,4,8,16,31],
  $: [4,15,20,14,5,30,4], ".": [0,0,0,0,0,12,12], ",": [0,0,0,0,12,4,8], "-": [0,0,0,31,0,0,0],
  ":": [0,12,12,0,12,12,0], "%": [24,25,2,4,8,19,3], "/": [0,1,2,4,8,16,0], "(": [2,4,8,8,8,4,2],
  ")": [8,4,2,2,2,4,8], "+": [0,4,4,31,4,4,0], " ": [0,0,0,0,0,0,0],
};

export function textWidth(s: string, scale: number): number { return s.length * 6 * scale - scale; }

export function drawText(px: Uint8Array, s: string, x0: number, y0: number, scale: number, color: number): void {
  let x = x0;
  for (const ch of s.toUpperCase()) {
    const g = G[ch] ?? G[" "]!;
    for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) {
      if (!((g[r]! >> (4 - c)) & 1)) continue;
      for (let dy = 0; dy < scale; dy++) {
        const y = y0 + r * scale + dy;
        if (y < 0 || y >= H) continue;
        const start = y * W + x + c * scale;
        px.fill(color, Math.max(start, y * W), Math.min(start + scale, (y + 1) * W));
      }
    }
    x += 6 * scale;
  }
}

function rect(px: Uint8Array, x: number, y: number, w: number, h: number, color: number): void {
  for (let r = Math.max(0, y); r < Math.min(H, y + h); r++) px.fill(color, r * W + Math.max(0, x), r * W + Math.min(W, x + w));
}

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b: Uint8Array): number { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function encodePng(px: Uint8Array): Promise<Uint8Array> {
  const raw = new Uint8Array(H * (W + 1));
  for (let y = 0; y < H; y++) raw.set(px.subarray(y * W, (y + 1) * W), y * (W + 1) + 1);
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, W); dv.setUint32(4, H); ihdr[8] = 8; ihdr[9] = 3;
  const plte = new Uint8Array(PALETTE.length * 3);
  PALETTE.forEach((c, i) => { plte[i * 3] = c >> 16; plte[i * 3 + 1] = (c >> 8) & 255; plte[i * 3 + 2] = c & 255; });
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("PLTE", plte), chunk("IDAT", await deflate(raw)), chunk("IEND", new Uint8Array())];
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export async function renderOg(snap: Pick<Snapshot, "asOf" | "headline">): Promise<Uint8Array> {
  const px = new Uint8Array(W * H);
  const h = snap.headline;
  rect(px, 0, 0, 12, H, 2);
  drawText(px, "OPENGUARD / SEIZABLE SUPPLY", 72, 60, 4, 4);
  const big = compactUsd(h.killSwitchUsd);
  const scale = Math.min(24, Math.floor((W - 144) / (big.length * 6)));
  drawText(px, big, 66, 130, scale, 2);
  drawText(px, "OF SOLANA STABLECOINS AND STOCKS", 72, 330, 5, 1);
  drawText(px, "CAN BE FROZEN OR SEIZED BY ISSUERS", 72, 382, 5, 1);
  const total = Math.max(h.trackedUsd, 1);
  const barW = W - 144;
  const seizeW = Math.round((h.seizeUsd / total) * barW);
  const otherW = Math.round((h.freezeOrPauseOnlyUsd / total) * barW);
  rect(px, 72, 460, barW, 24, 5);
  rect(px, 72, 460, seizeW, 24, 2);
  rect(px, 72 + seizeW, 460, otherW, 24, 3);
  drawText(px, `SEIZE ${compactUsd(h.seizeUsd)}`, 72, 500, 3, 2);
  const fz = `FREEZE/PAUSE ${compactUsd(h.freezeOrPauseOnlyUsd)}`;
  drawText(px, fz, 72 + barW - textWidth(fz, 3), 500, 3, 3);
  drawText(px, `AS OF ${snap.asOf.slice(0, 16).replace("T", " ")} UTC  -  SOLANA RPC + COINGECKO`, 72, 568, 3, 4);
  return encodePng(px);
}
