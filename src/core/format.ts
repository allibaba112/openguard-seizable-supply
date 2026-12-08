/** "$12.4B", "$812M", "$4.1K". Shared by the Worker (OG card, meta tags) and the page. */
export function compactUsd(n: number): string {
  if (!Number.isFinite(n)) return "$-";
  const a = Math.abs(n);
  const [d, s] = a >= 1e12 ? [1e12, "T"] : a >= 1e9 ? [1e9, "B"] : a >= 1e6 ? [1e6, "M"] : a >= 1e3 ? [1e3, "K"] : [1, ""];
  const v = n / d;
  return `$${v >= 100 || d === 1 ? v.toFixed(0) : v.toFixed(v >= 10 ? 1 : 2)}${s}`;
}
export function fullUsd(n: number): string {
  return "$" + Math.round(n).toLocaleString("en-US");
}
