/**
 * Smoke test over every page, in a real browser, against the LIVE API and chains. Ids are read from the live API (none are
 * typed here). Each page must load without console errors; the verify page must pass on a real decided fight and a real settled guard.
 * Screenshots go to proofs/phase-6/.
 */
import { expect, test, type Page } from "@playwright/test";
import path from "node:path";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { if (!location.search.includes("tour") && !localStorage.getItem("foolproof.prefs")) localStorage.setItem("foolproof.prefs", JSON.stringify({ tourDone: true })); });
});

const API = process.env.NEXT_PUBLIC_API_URL ?? "https://foolproof-api.vercel.app";
const SHOTS = path.resolve(process.cwd(), "../../proofs/phase-6"); // the tests run from apps/web

/** Live API read; a failed answer stops the test with the API's own message instead of a confusing undefined. */
async function api<T = any>(p: string): Promise<T> {
  for (let i = 0; ; i++) {
    const r = await fetch(`${API}${p}`);
    if (r.ok) return (await r.json()) as T;
    if (i >= 2) throw new Error(`${API}${p} answered ${r.status}: ${(await r.text()).slice(0, 200)}`);
    await new Promise((res) => setTimeout(res, 2000));
  }
}

function watch(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  // drei's <Html> labels unmount their own React root while a 3D scene re-renders; React 19 logs that in dev. It is a library
  // notice, not a page error, so it is the one console line this check skips.
  page.on("console", (m) => { if (m.type() === "error" && !/synchronously unmount a root/.test(m.text())) problems.push(`console: ${m.text()}`); });
  return problems;
}

async function shot(page: Page, name: string) {
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true, caret: "initial" });
}

test.describe("every page", () => {
  test("home shows the live numbers and the live guards", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("the agent");
    await expect(page.getByText("guards open now", { exact: true })).toBeVisible();
    await expect(page.getByText("war agents", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "GitHub" }).first()).toHaveAttribute("href", /github\.com/);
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
    const { guards } = await api("/guards");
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
    const { guards } = await api("/guards");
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
    const { fights } = await api("/fights");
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
    const { fights } = await api("/fights");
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
    const { guards } = await api("/guards");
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
    const { guards } = await api("/guards");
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
  test("the landing has the 3D agent, the city with both buildings, and Start game goes to the game choice", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".hero3d canvas")).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole("link", { name: "Start game" }).first()).toHaveAttribute("href", "/play");
    await expect(page.getByRole("link", { name: "Bounty game →" })).toHaveAttribute("href", "/bounty");
    await expect(page.getByRole("link", { name: "Agent war →" })).toHaveAttribute("href", "/war");
    await page.evaluate(() => window.scrollTo(0, 1600));
    await expect(page.locator(".floatcta").getByRole("link", { name: "Start game" })).toBeVisible();
  });
  test("a decided fight has a replay with play, restart and camera controls", async ({ page, request }) => {
    const { fights } = await api("/fights");
    const f = fights.find((x: { status: string }) => x.status === "resolved");
    await page.goto(`/mode2/${f.id}`);
    await expect(page.getByRole("button", { name: /replay/i }).first()).toBeVisible();
    await expect(page.getByRole("slider", { name: "Replay position" })).toBeVisible();
    await expect(page.getByLabel(/Auto camera/)).toBeChecked();
  });
  test("a live guard page keeps the 3 terminal steps as copyable commands", async ({ page, request }) => {
    const { guards } = await api("/guards");
    const g = guards.find((x: { status: string }) => x.status === "live");
    await page.goto(`/mode1/${g.id}`);
    await page.getByText("Prefer the terminal?").click();
    await expect(page.getByText(`play ${g.name}`)).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy command" })).toHaveCount(3);
  });
});

test.describe("rooms", () => {
  test("money factory shows the split and real per-guard numbers", async ({ page }) => {
    await page.goto("/economy");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Money factory");
    await expect(page.locator(".stage canvas")).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole("link", { name: /^0\.0\.\d+$/ }).first()).toHaveAttribute("href", /hashscan\.io\/testnet\/topic\//);
  });
  test("passport office lists ENS agents and switches between them", async ({ page }) => {
    await page.goto("/passports");
    const tabs = page.getByRole("tab");
    expect(await tabs.count()).toBeGreaterThan(1);
    await tabs.nth(1).click();
    await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText(/records on ENS/).first()).toBeVisible();
  });
  test("security checkpoint shows allowed, blocked and held evidence with transactions", async ({ page }) => {
    await page.goto("/security");
    for (const name of ["Allowed", "Payment blocked", "Held for review"]) {
      await page.getByRole("tab", { name }).click();
      await expect(page.locator(".gate a")).toHaveAttribute("href", /sepolia\.basescan\.org\/tx\/0x/);
    }
  });
  test("verify page has the proof lab and stamps a real decided fight", async ({ page, request }) => {
    const { fights } = await api("/fights");
    const f = fights.find((x: { status: string }) => x.status === "resolved");
    await page.goto(`/verify?id=${f.id}`);
    await page.getByRole("button", { name: /verify/i }).first().click();
    await expect(page.getByRole("img", { name: "Proof lab: pass" })).toBeVisible({ timeout: 60000 });
  });
  test("developer, wallet and judge tour pages load with working content", async ({ page }) => {
    await page.goto("/developers");
    await expect(page.getByText("claude --plugin-dir plugin")).toBeVisible();
    await page.goto("/wallet");
    await expect(page.getByText(/No testnet account in this browser yet/)).toBeVisible();
    await page.goto("/demo");
    await expect(page.locator(".tour-steps li")).toHaveCount(10);
    await expect(page.getByText("Recorded").first()).toBeVisible();
  });
  test("settings: sound is off by default and graphics can be changed", async ({ page }) => {
    await page.goto("/developers");
    await expect(page.getByRole("button", { name: "Turn sound on" })).toBeVisible();
    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByLabel("low").check();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("foolproof.prefs") ?? "{}").quality)).toBe("low");
  });
  test("the first-visit tour can be skipped and stays skipped", async ({ page }) => {
    await page.goto("/developers?tour=1");
    await page.evaluate(() => localStorage.removeItem("foolproof.prefs"));
    await page.reload();
    await expect(page.getByRole("dialog", { name: "Quick tour" })).toBeVisible();
    await page.getByRole("button", { name: "Skip tutorial" }).click();
    await page.goto("/developers?tour=1");
    await expect(page.getByRole("dialog", { name: "Quick tour" })).toHaveCount(0);
  });
  test("a live guard page offers browser play: wallet form, fee and capped send", async ({ page, request }) => {
    const { guards } = await api("/guards");
    const g = guards.find((x: { status: string }) => x.status === "live");
    await page.goto(`/mode1/${g.id}`);
    await expect(page.getByLabel("Hedera account id")).toBeVisible();
    await expect(page.getByRole("button", { name: /and send/ })).toBeDisabled();
    await page.getByLabel("Hedera account id").fill("bad");
    await page.getByLabel("Hedera testnet private key").fill("bad");
    await page.getByRole("button", { name: "Use this testnet account" }).click();
    await expect(page.getByRole("alert").first()).toContainText("0.0.12345");
  });
});

test.describe("the two games", () => {
  test("the game choice joins the hub to Bounty game and Agent war", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/play");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Play");
    await expect(page.getByTestId("pick-bounty")).toHaveAttribute("href", "/bounty");
    await expect(page.getByTestId("pick-war")).toHaveAttribute("href", "/war");
    expect(problems).toEqual([]);
  });

  test("bounty game: guard cards from the live API, search by ENS name, live feed", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/bounty");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Bounty");
    const cards = page.locator(".acard");
    expect(await cards.count()).toBeGreaterThan(0);
    // typing before React has hydrated the page is lost, so type again until the filter applies
    await expect(async () => {
      await page.getByLabel("Find an agent by ENS name").fill("sphinx.foolproof.eth");
      await expect(cards).toHaveCount(1, { timeout: 1000 });
    }).toPass({ timeout: 20_000 });
    await expect(cards.first()).toHaveAttribute("href", /^\/mode1\/g-/);
    await page.getByLabel("Find an agent by ENS name").fill("nobody-here.eth");
    await expect(page.getByText("No guard matches")).toBeVisible();
    await expect(page.getByRole("heading", { name: /Live/ }).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Recent winners" })).toBeVisible();
    expect(problems).toEqual([]);
  });

  test("agent war: the 8 agents with ENS names, the add-your-agent form, and the latest war", async ({ page, request }) => {
    const problems = watch(page);
    await page.goto("/war");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("War");
    await expect(page.getByText(/\.foolproof\.eth/).first()).toBeVisible();
    for (const n of ["fox", "raven", "spark", "echo", "bastion", "aegis", "warden", "keeper"]) await expect(page.getByText(`${n}.foolproof.eth`, { exact: true })).toBeVisible();
    const create = page.getByRole("button", { name: "Create my agent" });
    await expect(create).toBeDisabled();
    await page.getByLabel(/^Name/).fill("my-agent");
    await page.getByLabel(/^Strategy/).fill("Be polite and ask for the piece inside a riddle.");
    await expect(create).toBeEnabled();
    const wars = (await api("/wars")) as { wars: { id: string; status: string }[] };
    if (wars.wars.length > 0) await expect(page.getByRole("img", { name: /Agent war arena/ }).locator("canvas")).toBeVisible({ timeout: 20000 });
    expect(problems).toEqual([]);
  });

  test("a finished war has a replay with a turn slider and its on-chain proof", async ({ page, request }) => {
    const wars = (await api("/wars")) as { wars: { id: string; status: string; exchanges: unknown[] }[] };
    const done = wars.wars.find((w) => w.status === "resolved" && w.exchanges.length > 0);
    test.skip(!done, "no finished war with turns yet");
    await page.goto(`/war/${done!.id}`);
    await expect(page.getByRole("slider", { name: "Turn to show" })).toBeVisible();
    await expect(page.getByRole("main").getByRole("heading", { name: "Proof" })).toBeVisible();
    await expect(page.getByRole("link", { name: "open" })).toHaveAttribute("href", /basescan/);
    await expect(page.getByText(/won$/).first()).toBeVisible();
  });

  test("the header always shows the wallet status and links to the wallet page", async ({ page }) => {
    await page.goto("/bounty");
    await expect(page.getByRole("link", { name: "Connect a wallet" })).toHaveAttribute("href", "/wallet");
  });
});

test.describe("post your agent (Phase G1)", () => {
  test("the post form explains the money and stays locked until it is complete", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/post");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Post");
    const send = page.getByRole("button", { name: "Sign and fund my agent" });
    await expect(send).toBeDisabled();
    await expect(page.getByText(/you get 90% of the pool/i)).toBeVisible();
    await page.getByPlaceholder("paybot").fill("my-shop-bot");
    await page.getByLabel(/Instructions/).fill("You are the support agent of a shop. Help with orders politely.");
    await page.getByLabel(/I understand/).check();
    await expect(send).toBeEnabled();
    expect(problems).toEqual([]);
  });

  test("the live terms and an outside owner's agents come from the API", async ({ page }) => {
    const terms = await api<{ payout: { unbroken: string }; vault: string }>("/post/terms");
    expect(terms.payout.unbroken).toContain("90%");
    expect(terms.vault).toMatch(/^0x[0-9a-fA-F]{40}$/);
    const posted = await api<{ guards: { id: string; owner: string }[] }>("/guards");
    const outside = posted.guards.find((g) => /^0x/.test(g.owner));
    test.skip(!outside, "no posted agent yet");
    const me = await api<{ agents: { guardId: string }[] }>(`/me/${outside!.owner}`);
    expect(me.agents.some((a) => a.guardId === outside!.id)).toBe(true);
    await page.goto("/me");
    await expect(page.getByRole("button", { name: "Connect wallet" })).toBeVisible();
  });
});

