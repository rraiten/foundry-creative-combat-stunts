// Plays stunts in a real browser: the module's own scripts, templates, styles and texts,
// with fake-foundry.js in place of Foundry.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { chromium } from "playwright";

const ROOT = join(import.meta.dirname, "../..");
const TYPES = { ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".html": "text/html" };
const PAGE = `<!doctype html><link rel="icon" href="data:,"><link rel="stylesheet" href="/styles/ccf.css">
  <style>dialog { position: static }</style><script src="/node_modules/handlebars/dist/handlebars.js"></script>
  <script type="module" src="/tests/qa/fake-foundry.js"></script><body>`;

let server, browser, page, problems;

beforeAll(async () => {
  server = createServer(async ({ url }, res) => {
    try {
      const body = url === "/" ? PAGE : await readFile(join(ROOT, url));
      res.setHeader("content-type", TYPES[extname(url) || ".html"] ?? "text/plain");
      res.end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  browser = await chromium.launch();
});
afterAll(async () => { await browser?.close(); server?.close(); });

const start = (options) => page.evaluate(o => window.startFoundry(o), options);
const field = (name) => page.locator(`dialog [name="${name}"]`);
const press = (action) => page.click(`dialog [data-action="${action}"]`);
const card = () => page.locator(".chat-message .ccs-card").last().innerText();
const pool = () => page.evaluate(() => qa.combat.flags.cinematicPool.remaining);

async function openStunt() {
  await page.evaluate(() => game.modules.get("creative-combat-stunts").api.openStuntDialog({ actor: qa.hero }));
  await field("plausible").waitFor();
}
const roll = async (d20) => {
  await page.evaluate((n) => { qa.d20 = n; }, d20);
  await press("roll");
};

beforeEach(async () => {
  problems = [];
  page = await browser.newPage();
  page.setDefaultTimeout(4000);
  page.on("pageerror", e => problems.push(e.message));
  page.on("console", m => { if (["error", "warning"].includes(m.type())) problems.push(m.text()); });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
});
afterEach(async () => {
  await page.close();
  expect(problems).toEqual([]);
});

describe("PF2e", () => {
  it("rolls the chosen weapon with flavor, risk and a pool token", async () => {
    await start({ system: "pf2e" });
    await openStunt();
    await field("rollKind").selectOption("attack");
    expect(await field("strikeKey").locator("option").allInnerTexts()).toEqual(["Shortbow", "Longsword"]);
    await field("strikeKey").selectOption({ label: "Longsword" });
    await field("cool").selectOption("full");
    await field("risk").check();
    await field("spendPool").check();
    await roll(11); // 11 + 9 + 2 - 2 = 20 against AC 20
    await page.click(".pf2e-roll-dialog button");
    await expect.poll(card).toContain("Critical Success");
    expect(await page.locator(".pf2e-check").innerText()).toContain("Longsword 20");
    expect(await card()).toContain("vs DC 20");
    expect(await pool()).toBe(3);
  });

  // Athletics +12 against Fortitude DC 22: the die has to show a 10
  it.each([[9, "Failure"], [10, "Success"]])("a player's skill stunt with a %i is a %s", async (d20, outcome) => {
    await start({ system: "pf2e", isGM: false });
    await openStunt();
    await roll(d20);
    await page.locator(".pf2e-roll-dialog").waitFor();
    expect(await page.locator(".pf2e-roll-dialog .dialog-row").count()).toBe(0); // would give away the DC
    await page.click(".pf2e-roll-dialog button");
    await expect.poll(card).toContain(`Outcome: ${outcome}`);
    expect(await page.locator(".pf2e-check .tag").count()).toBe(0);
    expect(await card()).toContain("vs DC ??");
  });

  it("skips the PF2e roll window for players when the setting says so", async () => {
    await start({ system: "pf2e", isGM: false, settings: { skipPlayerDialog: true } });
    await openStunt();
    await roll(10);
    await expect.poll(card).toContain("Outcome: Success");
  });

  it("raises an existing condition to the weakness's value, not by it", async () => {
    await start({ system: "pf2e", isGM: false, settings: { skipPlayerDialog: true } });
    await page.evaluate(async () => {
      await qa.foe.increaseCondition("frightened", { value: 1 });
      qa.foe.flags.weaknesses = [{ id: "w", label: "Coward", enabled: true,
        trigger: { kind: "skill", key: "athletics" }, effect: { type: "apply-condition", value: "frightened:2" } }];
    });
    await openStunt();
    await field("risk").check();
    await roll(13);
    await press("ok"); // the rider prompt
    await expect.poll(() => page.evaluate(() => qa.foe.itemTypes.condition.find(c => c.slug === "frightened")?.value)).toBe(2);
    expect(await page.evaluate(() => qa.foe.itemTypes.condition.map(c => c.slug))).toContain("off-guard");
  });

  it("makes a failed far-fetched stunt backfire", async () => {
    await start({ system: "pf2e", settings: { skipPlayerDialog: true } });
    await page.evaluate(() => { qa.user.settings.showCheckDialogs = false; });
    await openStunt();
    await field("plausible").uncheck();
    expect(await field("cool").isDisabled()).toBe(true);
    await roll(5);
    await press("default");
    await expect.poll(card).toContain("Far-fetched");
    expect(await page.evaluate(() => qa.hero.itemTypes.condition.map(c => c.slug))).toEqual(["prone"]);
  });
});

describe("D&D 5e", () => {
  it("rolls the chosen attack with Advantage, and the pool turns a miss into a hit", async () => {
    await start({ system: "dnd5e" });
    await openStunt();
    await field("rollKind").selectOption("attack");
    await field("strikeKey").selectOption({ label: "Dagger" });
    await field("cool").selectOption("full");
    await field("spendPool").check();
    await roll(8); // 8 + 6 against AC 15
    await expect.poll(card).toContain("Outcome: Success");
    expect(await card()).toMatch(/Dagger[^]*Advantage[^]*2d20kh/);
    expect(await pool()).toBe(3);
  });

  it("knocks you prone on a failed risky skill stunt, also when you already are", async () => {
    await start({ system: "dnd5e" });
    for (let i = 0; i < 2; i++) {
      await openStunt();
      await field("risk").check();
      await roll(3);
      await expect.poll(() => page.locator(".ccs-card").count()).toBe(i + 1);
      expect(await card()).toMatch(/Sleight of Hand[^]*Outcome: Failure/);
      expect(await page.evaluate(() => [...qa.hero.statuses])).toEqual(["prone"]);
    }
  });
});

it("Second Wind refills the pool and tells everyone", async () => {
  await start({ system: "pf2e" });
  await page.evaluate(() => {
    qa.combat.flags.cinematicPool.remaining = 0;
    return game.modules.get("creative-combat-stunts").api.openPoolConfig();
  });
  await press("secondWind");
  await expect.poll(pool).toBe(4);
  await expect.poll(() => page.locator(".chat-message").innerText()).toContain("Second wind!");
});
