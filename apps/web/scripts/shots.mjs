import { chromium } from "@playwright/test";
const base = process.argv[2] ?? "http://localhost:3110";
const out = process.argv[3] ?? "../../proofs/redesign2";
const pages = (process.argv[4] ?? "/,/play,/bounty,/war").split(",");
const b = await chromium.launch({ channel: "chrome" });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => localStorage.setItem("foolproof.prefs", JSON.stringify({ tourDone: true })));
const p = await ctx.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message}`));
p.on("console", (m) => { if (m.type() === "error") errors.push(`${p.url()} console: ${m.text().slice(0, 200)}`); });
for (const path of pages) {
  await p.goto(base + path, { waitUntil: "networkidle", timeout: 120000 }).catch((e) => errors.push(`${path}: ${e.message}`));
  await p.waitForTimeout(6000);
  const name = path === "/" ? "home" : path.slice(1).replace(/\//g, "-");
  const h = await p.evaluate(() => document.body.scrollHeight);
  for (let y = 0, k = 0; y < h && k < 6; y += 860, k++) {
    await p.evaluate((yy) => window.scrollTo(0, yy), y);
    await p.waitForTimeout(2500);
    await p.screenshot({ path: `${out}/${name}-${k}.png`, timeout: 90000 });
  }
  console.log("shot", name, h);
}
console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "no page errors");
await b.close();
