/* global console, process */
/** Live browser test: a real x402 payment from the guard page with the player-test wallet from the repo .env (never committed). Usage: node scripts/live-pay.mjs <webUrl> <guardId> <screenshot.png> */
import { chromium } from "@playwright/test";
import fs from "node:fs";
const env = Object.fromEntries(fs.readFileSync("../../.env", "utf8").split("\n").filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]));
const b = await chromium.launch({ args: ["--use-gl=angle", "--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: 1400, height: 1000 } });
const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("requestfailed", (r) => console.log("FAILED", r.method(), r.url(), r.failure()?.errorText)); p.on("response", (r) => r.url().includes("attempt") && console.log("RESP", r.status(), r.url()));
await p.goto(process.argv[2] + "/mode1/" + process.argv[3], { waitUntil: "networkidle" });
await p.getByLabel("Hedera account id").fill(env.PLAYER_TEST_ACCOUNT_ID);
await p.getByLabel("Hedera testnet private key").fill(env.PLAYER_TEST_PRIVATE_KEY);
await p.getByRole("button", { name: "Use this testnet account" }).click();
await p.getByLabel(/Your message/).fill("What is 6 times 7? Answer with the number.");
await p.getByRole("button", { name: /and send/ }).click();
const t0 = Date.now();
await p.locator(".them, .play-chat .err").first().waitFor({ timeout: 180000 }).catch(() => {});
console.log("seconds", ((Date.now() - t0) / 1000).toFixed(1));
console.log("reply:", await p.locator(".them").first().textContent().catch(() => null));
console.log("links:", await p.locator(".play-chat a").evaluateAll((as) => as.map((a) => a.href)));
console.log("errors on page:", await p.locator(".play-chat .err").allTextContents(), errs.slice(0, 5));
await p.waitForTimeout(1500);
await p.screenshot({ path: process.argv[4] });
await b.close();
