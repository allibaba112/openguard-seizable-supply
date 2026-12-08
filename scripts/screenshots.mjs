// Real screenshots of the running app (needs `npm run dev` and Chrome).
// Usage: BASE_URL=http://localhost:8787 OUT=docs/screens WALLET=<address> node scripts/screenshots.mjs
import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";
const base = process.env.BASE_URL || "http://localhost:8787";
const out = process.env.OUT || "docs/screens";
const wallet = process.env.WALLET || "";
mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", args: ["--no-sandbox"], headless: true });
const page = await browser.newPage();
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
const shot = async (name, sel) => { if (sel) await page.$eval(sel, (e) => e.scrollIntoView({ block: "start" })); await new Promise((r) => setTimeout(r, 150)); await page.screenshot({ path: `${out}/${name}.png` }); };
for (const [w, h, mobile] of [[360, 780, true], [390, 844, true], [1280, 860, false]]) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
  await page.goto(base + "/", { waitUntil: "networkidle0" });
  await page.waitForSelector(".key");
  await shot(`${w}-1-hero`);
  await shot(`${w}-2-keys`, "#keys");
  if (wallet) {
    await page.$eval("#addr", (e, w) => { e.value = w; }, wallet);
    await page.$eval("#wform", (f) => f.requestSubmit());
    await page.waitForSelector("#wresult .wsum, #wresult .err", { timeout: 20000 });
    await shot(`${w}-3-wallet`, "#wallet");
  }
  await page.click("#ledger-list .row:nth-child(3) summary");
  await shot(`${w}-4-ledger`, "#ledger-list .row:nth-child(3)");
  await shot(`${w}-5-changes`, "#changes");
  const sw = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  console.log(`${w}px: scrollWidth ${sw[0]} / viewport ${sw[1]}`);
}
console.log("console errors:", errors.length ? errors : "none");
await browser.close();
