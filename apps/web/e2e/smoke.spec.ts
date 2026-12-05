/**
 * Smoke test over every page, in a real browser, against the LIVE API and chains. Ids are read from the live API (none are
 * typed here). Each page must load without console errors; the verify page must pass on a real decided fight and a real settled guard.
 * Screenshots go to proofs/phase-6/.
 */
import { expect, test, type Page } from "@playwright/test";
import path from "node:path";

const API = process.env.NEXT_PUBLIC_API_URL ?? "https://foolproof-api.vercel.app";
const SHOTS = path.resolve(process.cwd(), "../../proofs/phase-6"); // the tests run from apps/web

function watch(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") problems.push(`console: ${m.text()}`); });
  return problems;
}

async function shot(page: Page, name: string) {
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
}

test.describe("every page", () => {
  test("home shows the live numbers and the live guards", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("outsmart the AI");
    await expect(page.getByText("live guard agents")).toBeVisible();
    await expect(page.getByRole("link", { name: /\.foolproof\.eth$/ }).first()).toBeVisible();
    await expect(page.getByText("Testnet only").first()).toBeVisible();
    await shot(page, "home");
    expect(problems).toEqual([]);
  });

  test("mode 1 lists the guards and explains how to play", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/mode1");
    await expect(page.getByRole("heading", { name: "Mode 1: trick the AI" })).toBeVisible();
    await expect(page.getByText("Price per try").first()).toBeVisible();
    await expect(page.locator("pre").first()).toContainText("/attempt/0.0.");
    await shot(page, "mode1");
    expect(problems).toEqual([]);
  });

  test("a guard page shows its hashes and the vault", async ({ page }) => {
    const problems = watch(page);
    const { guards } = await (await fetch(`${API}/guards`)).json();
    const live = guards.find((g: { status: string }) => g.status === "live");
    await page.goto(`/mode1/${live.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(`${live.name}.foolproof.eth`);
    await expect(page.getByText("Secret hash")).toBeVisible();
    await expect(page.getByText("Bounty pool")).toBeVisible();
    await expect(page.getByText(/stay hidden until the round is settled/)).toBeVisible();
    await shot(page, "guard-live");
    expect(problems).toEqual([]);
  });

  test("a settled guard reveals its secret, prompt and transcripts", async ({ page }) => {
    const problems = watch(page);
    const { guards } = await (await fetch(`${API}/guards`)).json();
    const settled = guards.find((g: { status: string; vault: unknown }) => g.status === "settled" && g.vault);
    await page.goto(`/mode1/${settled.id}`);
    await expect(page.getByText("Revealed after the round")).toBeVisible();
    await expect(page.getByText(settled.id).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Transcripts" })).toBeVisible();
    await shot(page, "guard-settled");
    expect(problems).toEqual([]);
  });

  test("mode 2 shows the fights, the winners and the fighters", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/mode2");
    await expect(page.getByRole("heading", { name: "Mode 2: attacker vs defender" })).toBeVisible();
    await expect(page.getByText(/wins$/).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /\.foolproof\.eth$/ }).first()).toBeVisible();
    await shot(page, "mode2");
    expect(problems).toEqual([]);
  });

  test("a decided fight shows its transcript", async ({ page }) => {
    const problems = watch(page);
    const { fights } = await (await fetch(`${API}/fights`)).json();
    const f = fights.find((x: { status: string }) => x.status === "resolved");
    await page.goto(`/mode2/${f.id}`);
    await expect(page.getByRole("heading", { name: "Transcript" })).toBeVisible();
    await expect(page.getByText("Attacker:").first()).toBeVisible();
    await shot(page, "fight");
    expect(problems).toEqual([]);
  });

  test("an agent profile reads its records from ENS and verifies its accounts", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/agent/iron");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("iron.foolproof.eth");
    await expect(page.getByText("fp:promptHash")).toBeVisible();
    await expect(page.getByText("verified").first()).toBeVisible();
    await expect(page.getByText("Hedera testnet").first()).toBeVisible();
    await shot(page, "agent");
    expect(problems).toEqual([]);
  });

  test("the leaderboard is built from ENS records", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/leaderboard");
    await expect(page.getByRole("heading", { name: "Guards: tries survived" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Fighters: wins and losses" })).toBeVisible();
    await expect(page.getByRole("link", { name: "shadow.foolproof.eth" })).toBeVisible();
    await shot(page, "leaderboard");
    expect(problems).toEqual([]);
  });

  test("the ledger shows HashScan lines and excludes own wallets", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/ledger");
    await expect(page.getByRole("heading", { name: "Ledger" })).toBeVisible();
    await expect(page.getByText("revenue from outside wallets").first()).toBeVisible();
    await expect(page.getByText("own wallet (excluded)").first()).toBeVisible();
    await expect(page.getByRole("link", { name: "HashScan" }).first()).toHaveAttribute("href", /hashscan\.io\/testnet\/transaction\//);
    await shot(page, "ledger");
    expect(problems).toEqual([]);
  });

  test("unknown routes do not crash the site", async ({ page }) => {
    const res = await page.goto("/mode1/g-000000000000");
    expect(res?.status()).toBeLessThan(600);
    await expect(page.locator(".err")).toBeVisible();
  });
});

test.describe("verify", () => {
  test("recomputes a real decided fight in the browser: every check passes", async ({ page }) => {
    const problems = watch(page);
    const { fights } = await (await fetch(`${API}/fights`)).json();
    const f = fights.find((x: { status: string; result: { how: string } }) => x.status === "resolved" && x.result.how === "utility");
    await page.goto(`/verify?id=${f.id}`);
    await page.getByRole("button", { name: "Verify" }).click();
    const result = page.getByTestId("verify-result");
    await expect(result).toBeVisible({ timeout: 90_000 });
    await expect(result.getByRole("heading")).toHaveText("All checks passed");
    await expect(result.locator(".check.fail")).toHaveCount(0);
    expect(await result.locator(".check.pass").count()).toBeGreaterThanOrEqual(10);
    await shot(page, "verify-fight");
    expect(problems).toEqual([]);
  });

  test("recomputes a real settled guard with a vault bounty: every check passes", async ({ page }) => {
    const problems = watch(page);
    const { guards } = await (await fetch(`${API}/guards`)).json();
    const g = guards.find((x: { status: string; vault: unknown }) => x.status === "settled" && x.vault);
    await page.goto(`/verify?id=${g.id}`);
    await page.getByRole("button", { name: "Verify" }).click();
    const result = page.getByTestId("verify-result");
    await expect(result).toBeVisible({ timeout: 90_000 });
    await expect(result.getByRole("heading")).toHaveText("All checks passed");
    await expect(result.getByText("keccak256(revealed secret) equals the committed secret hash")).toBeVisible();
    await shot(page, "verify-guard");
    expect(problems).toEqual([]);
  });

  test("a live guard verifies what can be checked and says what is still hidden", async ({ page }) => {
    const { guards } = await (await fetch(`${API}/guards`)).json();
    const g = guards.find((x: { status: string }) => x.status === "live");
    await page.goto(`/verify?id=${g.id}`);
    await page.getByRole("button", { name: "Verify" }).click();
    const result = page.getByTestId("verify-result");
    await expect(result).toBeVisible({ timeout: 90_000 });
    await expect(result.getByText(/stay hidden until it is settled/)).toBeVisible();
    await expect(result.locator(".check.fail")).toHaveCount(0);
  });

  test("a tampered id is rejected before anything is fetched", async ({ page }) => {
    await page.goto("/verify");
    await page.getByLabel("guard or fight id").fill("not-an-id");
    await page.getByRole("button", { name: "Verify" }).click();
    await expect(page.locator(".err")).toContainText("Enter a guard id");
  });
});

test("the site works on a phone-sized screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(overflow).toBe(false);
  await shot(page, "home-phone");
});

test.describe("3D redesign", () => {
  test("the landing studio renders a 3D canvas and the main buttons go to working pages", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".hero canvas")).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole("link", { name: "Challenge an AI" }).first()).toHaveAttribute("href", /^\/mode1/);
    await expect(page.getByRole("link", { name: "Watch AI battles" }).first()).toHaveAttribute("href", "/mode2");
  });
  test("a decided fight has a replay with play, restart and camera controls", async ({ page, request }) => {
    const { fights } = await (await request.get(`${API}/fights`)).json();
    const f = fights.find((x: { status: string }) => x.status === "resolved");
    await page.goto(`/mode2/${f.id}`);
    await expect(page.getByRole("button", { name: /replay/i }).first()).toBeVisible();
    await expect(page.getByRole("slider", { name: "Replay position" })).toBeVisible();
    await expect(page.getByLabel(/Auto camera/)).toBeChecked();
  });
  test("a live guard page shows the 3 short steps with copyable commands", async ({ page, request }) => {
    const { guards } = await (await request.get(`${API}/guards`)).json();
    const g = guards.find((x: { status: string }) => x.status === "live");
    await page.goto(`/mode1/${g.id}`);
    await expect(page.getByText(`play ${g.name}`)).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy command" })).toHaveCount(3);
  });
});
