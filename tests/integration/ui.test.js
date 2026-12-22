// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { installFoundry, uninstallFoundry, withFlags, renderTemplate, flush, target } from "../helpers/foundry-env.js";

// The V1 base class is looked up when the module loads, so it has to exist first
globalThis.FormApplication = class {
  static get defaultOptions() { return {}; }
  constructor(object) { this.object = object; }
  activateListeners() {}
  render = vi.fn();
};

const { openStuntDialog, getSkillChoices, getStrikeChoicesPF2 } = await import("../../scripts/ui/stunt-dialog.js");
const { openPoolConfig } = await import("../../scripts/ui/pool-dialog.js");
const { registerUI, addPoolButton, addTokenHudButton, onRenderChatMessage } = await import("../../scripts/ui/hooks.js");
const { CCSWeaknessManager, addHeaderButtonV1, addHeaderControlV2 } = await import("../../scripts/weakness/actor-ui.js");
const { CCSWeaknessTemplatesManager } = await import("../../scripts/weakness/templates-ui.js");

const fragment = (html) => { const el = document.createElement("div"); el.innerHTML = html; return el; };
const change = (el, value) => { el.value = value; el.dispatchEvent(new Event("change")); };

let env;
const setup = (opts) => { env = installFoundry(opts); game.ccf = { rollStunt: vi.fn() }; };
afterEach(() => { document.body.innerHTML = ""; uninstallFoundry(); });

describe("stunt dialog", () => {
  const actor = {
    id: "a1", name: "Ezren",
    skills: { athletics: { label: "Athletics" }, stealth: { label: "Stealth" } },
    system: { actions: [{ slug: "fist", label: "Fist" }, { slug: "longsword", label: "Longsword" }] },
  };
  const open = async (args = { actor }) => {
    await openStuntDialog(args);
    await flush();
    const dlg = env.dialogs.at(-1);
    return { dlg, field: (name) => dlg.element.querySelector(`[name="${name}"]`), row: (cls) => dlg.element.querySelector(`.ccs-row-${cls}`) };
  };
  const combat = (flags) => withFlags(flags, { id: "c1" });

  beforeEach(() => setup());

  it("shows the strike list only when rolling an attack", async () => {
    const { field, row } = await open();
    expect(row("skill").style.display).toBe("");
    expect(row("attack").style.display).toBe("none");
    change(field("rollKind"), "attack");
    expect(row("skill").style.display).toBe("none");
    expect(row("attack").style.display).toBe("");
  });

  it("offers Advantage only for a So Cool stunt during combat", async () => {
    expect((await open()).row("advantage")).toBeNull();
    setup({ combat: combat({}) });
    const { field, row } = await open();
    expect(row("advantage").style.display).toBe("none");
    change(field("cool"), "full");
    expect(row("advantage").style.display).toBe("");
    expect(field("advNow").disabled).toBe(false);
  });

  it("disables Advantage and the pool once this character has used them", async () => {
    setup({ combat: combat({ advUsage: { a1: true }, cinematicPool: { enabled: true, size: 4, remaining: 3 }, poolUsage: { a1: true } }) });
    const { field, dlg } = await open();
    expect(field("advNow").disabled).toBe(true);
    expect(field("spendPool").disabled).toBe(true);
    expect(dlg.element.textContent).toContain("(3/4)");
    expect(dlg.element.textContent).toContain("already used this combat");
  });

  it("sends the choices, against whoever is targeted when Roll is pressed", async () => {
    const { dlg, field } = await open();
    expect(dlg.element.textContent).toContain("Target a creature before rolling");

    const ogre = { name: "Ogre" };
    target(ogre);
    await Hooks.call("targetToken", game.user);
    expect(dlg.element.querySelector(".ccs-target-name").textContent).toBe("Ogre");

    field("rollKind").value = "attack";
    field("strikeKey").value = "longsword";
    field("cool").value = "light";
    field("risk").checked = true;
    field("challengeAdj").value = "-2";
    field("traits").value = " Visual, ,trip ";
    await dlg.press("roll");
    expect(game.ccf.rollStunt).toHaveBeenCalledWith({
      actor, target: ogre,
      options: {
        rollKind: "attack", rollKey: "longsword", coolTier: 1, tacticalRisk: true, plausible: true,
        chooseAdvNow: false, spendPoolNow: false, triggerId: null, challengeAdj: -2, traits: ["visual", "trip"],
      },
    });
  });

  it("ignores other users' targets and stops listening when closed", async () => {
    const { dlg } = await open();
    target({ name: "Ogre" });
    await Hooks.call("targetToken", { id: "someone-else" });
    expect(dlg.element.textContent).not.toContain("Ogre");
    dlg.close();
    expect(env.hooks.size).toBe(0);
  });

  it("explains a far-fetched stunt and turns Flavor off", async () => {
    const { field, row } = await open();
    expect(row("far-fetched").style.display).toBe("none");
    field("plausible").checked = false;
    field("plausible").dispatchEvent(new Event("change"));
    expect(row("far-fetched").style.display).toBe("");
    expect(field("cool").disabled).toBe(true);
  });

  it.each([["pf2e", "So Cool (+2)", "(−2)"], ["dnd5e", "So Cool (Advantage)", "(−1d4)"]])("%s shows its own bonuses", async (system, cool, risk) => {
    setup({ system });
    const { dlg } = await open();
    expect(dlg.element.textContent).toContain(cool);
    expect(dlg.element.textContent).toContain(risk);
  });

  it("lists the target's triggers", async () => {
    target(withFlags({ weaknessTriggers: [{ id: "t1", label: "Cracked Core" }] }, { name: "Golem" }));
    const { field } = await open();
    expect([...field("trigger").options].map(o => o.text)).toEqual(["—", "Cracked Core"]);
  });

  it("closes the previous dialog when opened again", async () => {
    const first = await open();
    await open();
    expect(first.dlg.rendered).toBe(false);
  });

  it("falls back to the selected token, then the user's character", async () => {
    globalThis.canvas = { tokens: { controlled: [{ actor }] } };
    await open({});
    expect(env.dialogs).toHaveLength(1);
    delete globalThis.canvas;
    await openStuntDialog();
    expect(ui.notifications.warn).toHaveBeenCalledWith("Select a token or set a player character, then try again.");
  });

  it("hides the attack option from a 5e actor with no attacks", async () => {
    setup({ system: "dnd5e" });
    const { field, dlg } = await open({ actor: { id: "x", items: [], system: { skills: { slt: {} } } } });
    expect([...field("rollKind").options].map(o => o.value)).toEqual(["skill"]);
    expect(dlg.element.textContent).toContain("DC 12");
  });
});

describe("choices", () => {
  beforeEach(() => setup());

  it("leaves localized labels alone", () => {
    expect(getSkillChoices({ skills: { x: { label: "Überleben in der Wildnis" } } }, "pf2e")[0].label).toBe("Überleben in der Wildnis");
  });

  it("names 5e skills from the system's config", () => {
    CONFIG.DND5E = { skills: { slt: { label: "Sleight of Hand" } } };
    expect(getSkillChoices({ system: { skills: { slt: {} } } }, "dnd5e")).toEqual([{ value: "slt", label: "Sleight of Hand" }]);
  });

  it("gives weapons that share a slug different values", () => {
    const strikes = getStrikeChoicesPF2({ system: { actions: [
      { slug: "longsword", label: "Longsword", item: { id: "I1" } },
      { slug: "longsword", label: "+1 Longsword", item: { id: "I2" } },
    ] } });
    expect(strikes.map(s => s.value)).toEqual(["longsword", "i2"]);
  });

  it("leaves out weapons that are not in hand", () => {
    const strikes = getStrikeChoicesPF2({ system: { actions: [{ slug: "bow", ready: false }, { slug: "fist", ready: true }] } });
    expect(strikes.map(s => s.value)).toEqual(["fist"]);
  });

  it("offers a spell attack to casters", () => {
    const [first] = getStrikeChoicesPF2({ getStatistic: () => ({ mod: 9 }) });
    expect(first).toEqual({ value: "__spell_attack__", label: "Spell Attack" });
  });
});

describe("pool dialog", () => {
  let combat;
  beforeEach(() => {
    combat = withFlags({ cinematicPool: { enabled: false, size: 4, remaining: 4 } }, { id: "c1" });
    setup({ combat });
  });
  const open = async () => { openPoolConfig(); await flush(); return env.dialogs.at(-1); };

  it("enables a full pool of the chosen size", async () => {
    const dlg = await open();
    dlg.element.querySelector('[name="enabled"]').checked = true;
    dlg.element.querySelector('[name="size"]').value = "6";
    await dlg.press("save");
    expect(combat.flags.cinematicPool).toEqual({ enabled: true, size: 6, remaining: 6 });
    expect(ui.notifications.info).toHaveBeenCalledWith("Cinematic Pool enabled (6/6).");
  });

  it("does not give back tokens spent while it was open", async () => {
    combat.flags.cinematicPool = { enabled: true, size: 4, remaining: 4 };
    const dlg = await open();
    combat.flags.cinematicPool = { enabled: true, size: 4, remaining: 2 };
    await dlg.press("save");
    expect(combat.flags.cinematicPool.remaining).toBe(2);
  });

  it("gives a second wind: full pool, everyone can spend again, and players are told", async () => {
    combat.flags.cinematicPool = { enabled: true, size: 4, remaining: 0 };
    combat.flags.poolUsage = { a1: true };
    await (await open()).press("secondWind");
    expect(combat.flags.poolUsage).toBeUndefined();
    expect(ChatMessage.create.mock.calls[0][0].content).toContain("Second wind!");
    expect(combat.flags.cinematicPool).toEqual({ enabled: true, size: 4, remaining: 4 });
  });

  it("does nothing if the combat ended meanwhile", async () => {
    const dlg = await open();
    game.combats.get = () => undefined;
    await dlg.press("save");
    await dlg.press("secondWind");
    expect(combat.setFlag).not.toHaveBeenCalled();
    expect(ui.notifications.info).not.toHaveBeenCalled();
  });

  it("is only for GMs, and only in combat", async () => {
    game.user.isGM = false;
    openPoolConfig();
    game.user.isGM = true;
    game.combat = null;
    openPoolConfig();
    expect(env.dialogs).toHaveLength(0);
    expect(ui.notifications.warn).toHaveBeenCalledTimes(1);
  });
});

describe("render hooks", () => {
  beforeEach(() => setup({ combat: withFlags({}, { id: "c1" }) }));

  const message = () => fragment(`
    <div class="ccs-card"><span class="ccs-dc" data-dc="22">??</span></div>
    <div class="tags modifiers"><span class="tag">Stunt (skill→strike: ath) +4</span><span class="tag">Stunt (defense map 22→AC 20) -2</span><span class="tag">Stunt (cool) +2</span></div>`);

  // Markup from PF2e's check-modifiers-dialog.hbs
  const pf2eDialog = () => fragment(["Stunt (skill→strike: ath)", "Stunt (defense map 22→AC 20)", "Stunt (cool)"]
    .map(label => `<div class="dialog-row"><span class="mod">${label}</span><span class="value">+2</span></div>`).join(""));

  it("shows the DC and every modifier to the GM", () => {
    const html = message();
    onRenderChatMessage({}, [html]); // v12 passes a jQuery object
    expect(html.querySelector(".ccs-dc").textContent).toBe("22");
    expect(html.querySelectorAll(".tag")).toHaveLength(3);
  });

  it("hides the DC and the modifiers that reveal it from players", () => {
    game.user.isGM = false;
    const html = message();
    onRenderChatMessage({}, html);
    expect(html.querySelector(".ccs-dc").outerHTML).toBe('<span class="ccs-dc">??</span>');
    expect([...html.querySelectorAll(".tag")].map(el => el.textContent)).toEqual(["Stunt (cool) +2"]);
  });

  it("also hides them in PF2e's roll dialog", async () => {
    registerUI();
    game.user.isGM = false;
    const dialog = pf2eDialog();
    await Hooks.call("renderApplication", {}, [dialog]);
    expect([...dialog.querySelectorAll(".mod")].map(el => el.textContent)).toEqual(["Stunt (cool)"]);
  });

  it.each([[12, "renderChatMessage"], [13, "renderChatMessageHTML"]])("on v%i listens to %s", (generation, name) => {
    game.release.generation = generation;
    registerUI();
    expect(Hooks.on.mock.calls.map(c => c[0])).toContain(name);
  });

  it("publishes the API for macros", async () => {
    registerUI();
    await Hooks.call("ready");
    expect(game.modules.get("creative-combat-stunts").api).toEqual({ openStuntDialog, openPoolConfig });
  });

  it("adds one pool button for the GM, and none for players", () => {
    const html = fragment('<nav class="directory-footer"></nav>');
    addPoolButton({}, html);
    addPoolButton({}, html);
    expect(html.querySelectorAll(".directory-footer .ccs-pool-button")).toHaveLength(1);
    html.querySelector(".ccs-pool-button").click();
    expect(env.dialogs).toHaveLength(1);
    game.user.isGM = false;
    addPoolButton({}, html);
    expect(html.querySelector(".ccs-pool-button")).toBeNull();
  });

  it("adds one button to the last token HUD column", () => {
    const html = fragment('<div class="col left"></div><div class="col right"></div>');
    const app = { object: { document: {}, actor: null } };
    addTokenHudButton(app, html);
    addTokenHudButton(app, html);
    expect(html.querySelectorAll(".control-icon.ccs")).toHaveLength(1);
    expect(html.querySelector(".col.right .ccs")).not.toBeNull();
  });
});

describe("weakness windows", () => {
  const entry = (over = {}) => ({ id: "w1", label: "Visor", enabled: true, trigger: { kind: "skill", key: "athletics" }, effect: { type: "degree-bump", value: 1 }, ...over });
  let actor;
  beforeEach(() => { setup(); actor = withFlags({ weaknesses: [entry()] }); });

  const open = async (app, template) => {
    const html = fragment(await renderTemplate(`templates/${template}.hbs`, await app.getData()));
    app.activateListeners([html]);
    return { html, click: async (action) => { html.querySelector(`[data-action="${action}"]`).click(); await flush(); } };
  };
  const openActor = () => open(new CCSWeaknessManager(actor), "weakness-manager");

  it("shows the stored values", async () => {
    const { html } = await openActor();
    expect(html.querySelector('[data-field="trigger.kind"]').value).toBe("skill");
    expect(html.querySelector('[data-field="effect.type"]').value).toBe("degree-bump");
  });

  it("says so when the list is empty", async () => {
    actor.flags.weaknesses = [];
    expect((await openActor()).html.textContent).toContain("Nothing here yet.");
  });

  it("saves an edited field", async () => {
    const { html } = await openActor();
    change(html.querySelector('[data-field="trigger.key"]'), "stealth");
    await flush();
    expect(actor.flags.weaknesses[0].trigger).toEqual({ kind: "skill", key: "stealth" });
  });

  it("only writes known fields", async () => {
    const app = new CCSWeaknessManager(actor);
    await app.editField("w1", "__proto__.polluted", "yes");
    await app.editField("missing", "label", "x");
    expect(actor.setFlag).not.toHaveBeenCalled();
    expect({}.polluted).toBeUndefined();
  });

  it("adds, toggles and deletes", async () => {
    const { click } = await openActor();
    await click("add-custom");
    expect(actor.flags.weaknesses.map(w => w.label)).toEqual(["Visor", "New Weakness"]);
    await click("toggle");
    expect(actor.flags.weaknesses[0].enabled).toBe(false);
    await click("delete");
    expect(actor.flags.weaknesses.map(w => w.label)).toEqual(["New Weakness"]);
  });

  it("imports a template as an independent copy", async () => {
    env.settings.weaknessTemplates = [entry({ id: "tpl", label: "Armor Gaps" })];
    const { html, click } = await openActor();
    await click("add-template"); // nothing chosen
    expect(actor.flags.weaknesses).toHaveLength(1);
    html.querySelector('[name="templateId"]').value = "tpl";
    await click("add-template");
    expect(actor.flags.weaknesses[1].label).toBe("Armor Gaps");
    expect(actor.flags.weaknesses[1].id).not.toBe("tpl");
  });

  it("edits templates in the world setting", async () => {
    const app = new CCSWeaknessTemplatesManager();
    await (await open(app, "weakness-templates-manager")).click("add");
    expect(env.settings.weaknessTemplates[0].label).toBe("New Template");
    await (await open(app, "weakness-templates-manager")).click("delete");
    expect(env.settings.weaknessTemplates).toEqual([]);
  });

  it("adds one button to a V1 sheet header", () => {
    const html = fragment('<div class="app"><header class="window-header"><h4 class="window-title"></h4></header></div>');
    addHeaderButtonV1({ actor }, [html.querySelector(".window-title")]);
    addHeaderButtonV1({ actor }, [html.querySelector(".window-title")]);
    expect(html.querySelectorAll(".ccs-weaknesses-btn")).toHaveLength(1);
  });

  it("adds one control to a V2 actor sheet, for the GM", () => {
    const controls = [];
    const app = { document: { documentName: "Actor" }, options: { actions: {} } };
    addHeaderControlV2(app, controls);
    addHeaderControlV2(app, controls);
    addHeaderControlV2({ document: { documentName: "Item" } }, controls);
    expect(controls).toHaveLength(1);
    expect(app.options.actions.ccsWeaknesses).toBeTypeOf("function");
    game.user.isGM = false;
    addHeaderControlV2({ document: { documentName: "Actor" } }, []);
    expect(controls).toHaveLength(1);
  });
});
