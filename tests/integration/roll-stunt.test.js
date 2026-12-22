// @vitest-environment jsdom
// rollStunt from options to chat card, with the real adapters and templates.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { installFoundry, uninstallFoundry, withFlags, flush } from "../helpers/foundry-env.js";
import { CCF } from "../../scripts/core.js";
import { PF2eAdapter } from "../../scripts/adapters/pf2e/adapter.js";
import { DnD5eAdapter } from "../../scripts/adapters/dnd5e.js";
import { onSocketMessage } from "../../scripts/socket.js";

const d20 = (face, total, extra = {}) => ({ total, formula: "1d20", dice: [{ faces: 20, results: [{ result: face }] }], ...extra });
const makeCombat = (flags) => withFlags(
  { cinematicPool: { enabled: true, size: 4, remaining: 4 }, poolUsage: {}, advUsage: {}, ...flags }, { id: "c1" });

const card = () => {
  const el = document.createElement("div");
  el.innerHTML = ChatMessage.create.mock.calls.at(-1)[0].content;
  return el.textContent.replace(/\s+/g, " ");
};
const warnings = () => ui.notifications.warn.mock.calls.map(c => c[0]);

afterEach(() => { vi.restoreAllMocks(); uninstallFoundry(); });

describe("PF2e", () => {
  let combat, attack, actor, target, ccf, env;
  const setup = (opts = {}) => {
    combat = makeCombat(opts.flags);
    env = installFoundry({ combat, isGM: opts.isGM ?? true });
    attack = vi.fn(async () => d20(11, 25, { degreeOfSuccess: 1 }));
    actor = {
      id: "a1", name: "Ezren", isOwner: true, toggleCondition: vi.fn(),
      skills: { athletics: { label: "Athletics", mod: 14 } },
      system: { actions: [{ slug: "fist", label: "Fist", totalModifier: 10, attack }] },
    };
    target = withFlags({}, {
      uuid: "Actor.t", name: "Ogre", isOwner: opts.isGM ?? true, toggleCondition: vi.fn(), increaseCondition: vi.fn(),
      system: { attributes: { ac: { value: 20 } }, saves: { fortitude: { dc: 22 } } },
    });
    ccf = new CCF();
    ccf.setAdapter(new PF2eAdapter());
  };
  const roll = (options) => ccf.rollStunt({ actor, target, options: { rollKind: "skill", rollKey: "athletics", plausible: true, ...options } });

  beforeEach(() => setup());

  it("posts a card with the outcome and what changed the roll", async () => {
    await roll({ coolTier: 2, challengeAdj: -2 });
    expect(card()).toContain("Ezren vs Ogre");
    expect(card()).toContain("Action: Athletics • vs DC ??");
    expect(card()).toContain("Outcome: Failure • Flavor +2 • Challenge -2");
    expect(ChatMessage.create.mock.calls[0][0].rolls).toBeUndefined(); // PF2e posts its own roll
  });

  it("spends a pool token to raise the degree", async () => {
    await roll({ spendPoolNow: true });
    expect(combat.flags.cinematicPool.remaining).toBe(3);
    expect(card()).toContain("Outcome: Success • 🎬 Cinematic Pool spent");
  });

  it("uses Advantage in place of the flavor bonus, once per combat", async () => {
    await roll({ coolTier: 2, chooseAdvNow: true });
    expect(attack.mock.calls[0][0].rollTwice).toBe("keep-higher");
    expect(attack.mock.calls[0][0].modifiers.map(m => m.label)).not.toContain("Stunt (cool)");
    expect(combat.flags.advUsage).toEqual({ a1: true });
    expect(card()).toContain("🎲 Advantage used");

    await roll({ coolTier: 2, chooseAdvNow: true });
    expect(attack.mock.calls[1][0].rollTwice).toBeUndefined();
    expect(attack.mock.calls[1][0].modifiers.map(m => m.label)).toContain("Stunt (cool)");
    expect(warnings()).toContain("You have already used Advantage this combat.");
  });

  it("costs nothing when the roll is cancelled", async () => {
    attack.mockResolvedValue(null);
    await roll({ coolTier: 2, chooseAdvNow: true, spendPoolNow: true });
    expect(combat.setFlag).not.toHaveBeenCalled();
    expect(ChatMessage.create).not.toHaveBeenCalled();
  });

  it("explains why the pool cannot be used, and still rolls", async () => {
    setup({ flags: { poolUsage: { a1: true } } });
    await roll({ spendPoolNow: true });
    expect(warnings()).toContain("This character has already used the Cinematic Pool this encounter.");
    expect(card()).toContain("Outcome: Failure");
  });

  it("does not hand out Advantage that no GM can record", async () => {
    setup({ isGM: false });
    game.users.activeGM = null;
    await roll({ coolTier: 2, chooseAdvNow: true, spendPoolNow: true });
    expect(attack.mock.calls[0][0].rollTwice).toBeUndefined();
    expect(warnings().filter(w => w.includes("needs a GM"))).toHaveLength(2);
  });

  it("asks the GM to spend for a player", async () => {
    setup({ isGM: false });
    const done = roll({ spendPoolNow: true });
    await flush();
    const req = game.socket.emit.mock.calls[0][1];
    expect(req).toMatchObject({ action: "spendPool", payload: { combatId: "c1", actorId: "a1" } });
    await onSocketMessage({ type: "response", id: req.id, result: { ok: true } });
    await done;
    expect(card()).toContain("Outcome: Success");
  });

  it("shows the GM's reason in words when a spend is refused", async () => {
    setup({ isGM: false });
    const done = roll({ spendPoolNow: true });
    await flush();
    await onSocketMessage({ type: "response", id: game.socket.emit.mock.calls[0][1].id, result: { ok: false, reason: "CCS.Relay.NotOwner" } });
    await done;
    expect(warnings()).toContain("You do not own that character.");
    expect(card()).toContain("Outcome: Failure");
  });

  describe("tactical risk", () => {
    it("applies the chosen rider to the target on a success", async () => {
      attack.mockResolvedValue(d20(15, 25, { degreeOfSuccess: 2 }));
      const done = roll({ tacticalRisk: true });
      await flush();
      const dlg = env.dialogs[0];
      expect(dlg.element.textContent).toContain("your target");
      dlg.element.querySelector('[name="custom"]').value = "frightened:2";
      await dlg.press("ok");
      await done;
      expect(target.increaseCondition).toHaveBeenCalledWith("frightened", { value: 2 });
      expect(card()).toContain("Applied to Target: frightened:2");
    });

    it("applies the default rider to the roller on a failure", async () => {
      const done = roll({ tacticalRisk: true });
      await flush();
      expect(env.dialogs[0].element.textContent).toContain("what happens to you");
      await env.dialogs[0].press("default");
      await done;
      expect(actor.toggleCondition).toHaveBeenCalledWith("prone", { active: true });
      expect(card()).toContain("Applied to Self: prone (default)");
    });

    it("applies the chosen trigger instead of asking for a rider", async () => {
      attack.mockResolvedValue(d20(15, 25, { degreeOfSuccess: 2 }));
      target.createEmbeddedDocuments = vi.fn(async (_type, docs) => docs);
      target.flags.weaknessTriggers = [{ id: "t1", label: "Cracked Core", effect: { apply: [{ type: "acMod", value: -2 }] } }];
      await roll({ tacticalRisk: true, triggerId: "t1" });
      expect(env.dialogs).toHaveLength(0);
      expect(target.createEmbeddedDocuments.mock.calls[0][1][0].system.rules[0]).toMatchObject({ selector: "ac", value: -2 });
      expect(card()).toContain("Trigger: Cracked Core");
    });
  });

  it("checks a target without an AC against the defense DC", async () => {
    target.system.attributes = {};
    attack.mockResolvedValue(d20(11, 25));
    await roll();
    expect(attack.mock.calls[0][0].modifiers.map(m => m.modifier)).toEqual([4]); // skill 14 - strike 10 only
    expect(card()).toContain("Outcome: Success"); // 25 against Fortitude DC 22
  });

  it("lets the setting skip the PF2e dialog for players only", async () => {
    env.settings.skipPlayerDialog = true;
    game.user.settings = { showCheckDialogs: true };
    const shift = async () => { await roll(); return attack.mock.calls.at(-1)[0].event?.shiftKey; };
    expect(await shift()).toBeUndefined(); // GM
    game.user.isGM = false;
    expect(await shift()).toBe(true);
    game.user.settings.showCheckDialogs = false; // already skipped; Shift would bring it back
    expect(await shift()).toBeUndefined();
  });

  it.each([[1, { value: 1 }], [2, null], [3, null]])("raises frightened %i to 2 at most", async (value, added) => {
    target.itemTypes = { condition: [{ slug: "frightened", value }] };
    expect(await new PF2eAdapter().applyCondition(target, "frightened", 2)).toBe(true);
    expect(target.increaseCondition.mock.calls).toEqual(added ? [["frightened", added]] : []);
  });

  it("rolls the second of two weapons that share a slug", async () => {
    const second = vi.fn(async () => d20(11, 25, { degreeOfSuccess: 2 }));
    actor.system.actions = [
      { slug: "longsword", label: "Longsword", item: { id: "I1" }, attack },
      { slug: "longsword", label: "+1 Longsword", item: { id: "I2" }, attack: second },
    ];
    await roll({ rollKind: "attack", rollKey: "i2" });
    expect(second).toHaveBeenCalled();
    expect(card()).toContain("+1 Longsword");
  });

  describe("far-fetched", () => {
    it("gets no flavor bonus or Advantage, and does not use Advantage up", async () => {
      attack.mockResolvedValue(d20(15, 25, { degreeOfSuccess: 2 }));
      await roll({ plausible: false, coolTier: 2, chooseAdvNow: true });
      expect(attack.mock.calls[0][0].rollTwice).toBeUndefined();
      expect(attack.mock.calls[0][0].modifiers.map(m => m.label)).not.toContain("Stunt (cool)");
      expect(combat.flags.advUsage).toEqual({});
      expect(card()).toContain("Outcome: Success • Far-fetched");
    });

    it("backfires on a failure without Tactical Risk", async () => {
      const done = roll({ plausible: false });
      await flush();
      await env.dialogs[0].press("default");
      await done;
      expect(actor.toggleCondition).toHaveBeenCalledWith("prone", { active: true });
    });

    it("is not assumed when a macro says nothing", async () => {
      await roll({ plausible: undefined, coolTier: 2 });
      expect(env.dialogs).toHaveLength(0);
      expect(card()).toContain("Flavor +2");
    });
  });

  it("needs a target", async () => {
    await ccf.rollStunt({ actor, target: null, options: { plausible: true } });
    expect(warnings()[0]).toMatch(/target/);
    expect(ChatMessage.create).not.toHaveBeenCalled();
  });

  it("reports an error instead of throwing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    attack.mockRejectedValue(new Error("boom"));
    await roll();
    expect(ui.notifications.error).toHaveBeenCalled();
  });
});

describe("D&D 5e", () => {
  let actor, ccf;
  beforeEach(() => {
    installFoundry({ system: "dnd5e", version: "5.3.3", combat: makeCombat() });
    CONFIG.DND5E = { skills: { slt: { label: "Sleight of Hand" } } };
    actor = {
      id: "a1", name: "Lidda", isOwner: true, toggleStatusEffect: vi.fn(),
      system: { skills: { slt: {} } }, rollSkill: vi.fn(async () => [d20(10, 14)]),
    };
    ccf = new CCF();
    ccf.setAdapter(new DnD5eAdapter());
  });
  const roll = (options, target = null) => ccf.rollStunt({ actor, target, options: { rollKind: "skill", rollKey: "slt", plausible: true, ...options } });

  it("gives Advantage for a So Cool stunt", async () => {
    await roll({ coolTier: 2 });
    expect(actor.rollSkill.mock.calls[0][0]).toEqual({ skill: "slt", advantage: true });
    expect(card()).toContain("Flavor Advantage");
    expect(card()).not.toContain("1d4");
  });

  it("subtracts a d4 for Tactical Risk", async () => {
    await roll({ tacticalRisk: true });
    expect(card()).toContain("1d20 - 1d4 [3] (Risk) 11");
    expect(actor.toggleStatusEffect).toHaveBeenCalledWith("prone", { active: true }); // 11 misses DC 12
  });

  it("makes a far-fetched failure backfire, but not a plausible one", async () => {
    actor.rollSkill.mockResolvedValue([d20(3, 7)]);
    await roll({ coolTier: 2 });
    expect(actor.toggleStatusEffect).not.toHaveBeenCalled();
    await roll({ coolTier: 2, plausible: false });
    expect(actor.rollSkill.mock.calls[1][0]).toEqual({ skill: "slt" });
    expect(actor.toggleStatusEffect).toHaveBeenCalledWith("prone", { active: true });
  });

  it("shows its own roll, with every adjustment in the formula", async () => {
    await roll({ coolTier: 1, challengeAdj: 2 });
    expect(card()).toContain("Sleight of Hand");
    expect(card()).toContain("1d20 + 1d4 [3] (Cool) + 2 (Challenge) 19");
    expect(ChatMessage.create.mock.calls[0][0].rolls).toHaveLength(2);
  });

  it("does not claim to affect a target that is not there", async () => {
    await roll({ coolTier: 1, tacticalRisk: true });
    expect(card()).toContain("Outcome: Success");
    expect(card()).not.toContain("Applied to Target");
    expect(card()).not.toContain(" vs vs");
    expect(ui.notifications.info).not.toHaveBeenCalled();
  });

  it("applies weaknesses on a risky success", async () => {
    const target = withFlags({
      weaknesses: [{ enabled: true, trigger: { kind: "skill", key: "sleight of hand" }, effect: { type: "apply-condition", value: "blinded" } }],
    }, { name: "Troll", isOwner: true, toggleStatusEffect: vi.fn(), system: { attributes: { ac: { value: 10 } } } });
    await roll({ tacticalRisk: true }, target);
    expect(target.toggleStatusEffect).toHaveBeenCalledWith("blinded", { active: true });
    expect(card()).toContain("Off-balance (CCS), blinded (Actor Weakness)");
  });

  it("warns about a condition that 5e does not have", async () => {
    expect(await new DnD5eAdapter().applyCondition(actor, "off-guard")).toBe(false);
    expect(warnings()).toEqual(["CCS: Could not apply condition off-guard."]);
  });

  it("relays a condition for a player and reports a refusal", async () => {
    game.user.isGM = false;
    game.users.activeGM = null;
    expect(await new DnD5eAdapter().applyCondition({ uuid: "Actor.x", isOwner: false }, "prone")).toBe(false);
    expect(warnings()[0]).toContain("needs a GM");
  });
});

describe("before the roll", () => {
  beforeEach(() => installFoundry());

  it("reports an unsupported system", async () => {
    await new CCF().rollStunt({ actor: {}, options: {} });
    expect(ui.notifications.error).toHaveBeenCalled();
  });

  it("reports a missing actor", async () => {
    const ccf = new CCF();
    ccf.setAdapter({});
    await ccf.rollStunt({ options: {} });
    expect(warnings()[0]).toMatch(/Select a token/);
  });
});

describe("GM relay handlers that change actors", () => {
  const request = async (msg) => {
    await onSocketMessage({ type: "request", id: "1", userId: "player", ...msg });
    return game.socket.emit.mock.calls.at(-1)[1].result;
  };
  let target;
  beforeEach(() => {
    installFoundry({ combat: makeCombat() });
    target = withFlags({ weaknessTriggers: [{ id: "t1", label: "T", effect: { apply: [{ type: "condition", value: "prone" }] } }] }, { toggleCondition: vi.fn() });
    globalThis.fromUuid = async (uuid) => (uuid === "Actor.t" ? target : null);
  });

  it("applies a condition or a stored trigger", async () => {
    expect(await request({ action: "condition", payload: { actorUuid: "Actor.t", slug: "off-guard" } })).toEqual({ ok: true });
    expect(await request({ action: "trigger", payload: { actorUuid: "Actor.t", triggerId: "t1", degree: 2 } })).toEqual({ ok: true });
    expect(target.toggleCondition.mock.calls.map(c => c[0])).toEqual(["off-guard", "prone"]);
  });

  it("reports what it could not find", async () => {
    const reason = "CCS.Relay.NotFound";
    expect(await request({ action: "condition", payload: { actorUuid: "x" } })).toEqual({ ok: false, reason });
    expect(await request({ action: "trigger", payload: { actorUuid: "Actor.t", triggerId: "nope" } })).toEqual({ ok: false, reason });
  });

  it("answers even when the handler throws", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    globalThis.fromUuid = async () => { throw new Error("boom"); };
    expect((await request({ action: "condition", payload: {} })).reason).toBe("CCS.Relay.Failed");
  });

  it("records Advantage for the owner of a token that is only in the combat", async () => {
    game.combat.combatants = [{ actor: { id: "a9", testUserPermission: (u) => u.id === "player" } }];
    expect(await request({ action: "markAdvantage", payload: { combatId: "c1", actorId: "a9" } })).toEqual({ ok: true });
    expect(game.combat.flags.advUsage).toEqual({ a9: true });
    expect((await request({ action: "markAdvantage", payload: { combatId: "c1", actorId: "a1" } })).reason).toBe("CCS.Relay.NotOwner");
  });
});
