// Adapter tests against actors shaped like current PF2e and dnd5e data.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { PF2eAdapter } from "../../scripts/adapters/pf2e/adapter.js";
import { DnD5eAdapter } from "../../scripts/adapters/dnd5e.js";
import { getDefenseDC } from "../../scripts/adapters/pf2e/dc.js";
import { getSkillModifier, buildChatCardData } from "../../scripts/logic.js";
import { getActorWeaknesses, matchesWeakness } from "../../scripts/weakness/logic.js";
import { onSocketMessage, requestGM } from "../../scripts/socket.js";
import { chooseRiderDialog } from "../../scripts/ui/dialogs.js";

let dialogs;
beforeEach(() => {
  dialogs = [];
  class DialogV2 extends EventTarget {
    constructor(o) { super(); this.options = o; dialogs.push(this); }
    render() {}
  }
  globalThis.foundry = { applications: { api: { DialogV2 } }, utils: { randomID: () => Math.random().toString(36) } };
  globalThis.ui = { notifications: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } };
  globalThis.Roll = class { async evaluate() { return { total: 2 }; } };
  globalThis.CONFIG = { statusEffects: [{ id: "prone" }, { id: "blinded" }] };
  globalThis.game = {
    system: { id: "pf2e", version: "7.9.1" },
    user: { id: "gm", isGM: true },
    users: { activeGM: { id: "gm" }, get: (id) => ({ id }) },
    socket: { emit: vi.fn(), on: vi.fn() },
    i18n: { localize: (k) => k, format: (k) => k },
    settings: { get: () => false },
    pf2e: { Modifier: class { constructor(d) { Object.assign(this, d); } } },
  };
});
afterEach(() => { for (const k of ["foundry", "ui", "CONFIG", "Roll", "game", "fromUuid"]) delete globalThis[k]; });

const flush = () => new Promise(r => setTimeout(r));

function pf2eTarget(extra = {}) {
  return {
    uuid: "Actor.t", isOwner: true,
    system: {
      attributes: { ac: { value: 20 } },
      perception: { value: 9, totalModifier: 9, dc: 19 },
      saves: { fortitude: { value: 12, totalModifier: 12, dc: 22 } },
    },
    toggleCondition: vi.fn(), increaseCondition: vi.fn(),
    getFlag: () => undefined,
    ...extra,
  };
}

describe("PF2e: full-slug skills", () => {
  const actor = {
    skills: { athletics: { label: "Athletics", check: { mod: 14 }, mod: 14 } },
    system: { skills: { athletics: { value: 14, totalModifier: 14, label: "Athletics" } } },
  };

  it("finds the modifier for an Athletics stunt", () => {
    expect(getSkillModifier(actor, "ath")).toBe(14);
    expect(getSkillModifier(actor, "athletics")).toBe(14);
  });

  it("feeds that modifier into the strike roll", async () => {
    const attack = vi.fn(async () => ({ total: 25, degreeOfSuccess: 2, dice: [{ faces: 20, results: [{ result: 11 }] }] }));
    const a = { ...actor, system: { ...actor.system, actions: [{ slug: "fist", totalModifier: 10, attack }] } };
    const adapter = new PF2eAdapter();
    const ctx = await adapter.buildContext({ actor: a, target: pf2eTarget(), options: { rollKind: "skill", rollKey: "athletics" } });
    const result = await adapter.roll(ctx);
    // skill 14 - strike 10 = +4; AC 20 - Fortitude DC 22 = -2
    expect(attack.mock.calls[0][0].modifiers.map(m => m.modifier)).toEqual([4, -2]);
    expect(await adapter.degreeOfSuccess(result, ctx)).toBe(2);
  });

  it("reads the Perception DC from system.perception", () => {
    expect(getDefenseDC(pf2eTarget(), "perception")).toBe(19);
  });

  it("matches a weakness whichever way the skill is spelled", () => {
    expect(matchesWeakness({ rollKind: "skill", rollKey: "ath" }, { trigger: { kind: "skill", key: "athletics" } })).toBe(true);
    expect(matchesWeakness({ rollKind: "skill", rollKey: "ste" }, { trigger: { kind: "skill", key: "athletics" } })).toBe(false);
  });

  it("carries declared traits and target conditions into matching", async () => {
    const target = pf2eTarget({ itemTypes: { condition: [{ slug: "prone" }] } });
    const ctx = await new PF2eAdapter().buildContext({ actor, target, options: { rollKind: "attack", traits: ["visual"] } });
    expect(matchesWeakness(ctx, { trigger: { kind: "attack", trait: "visual" } })).toBe(true);
    expect(matchesWeakness(ctx, { trigger: { kind: "condition", key: "prone" } })).toBe(true);
  });
});

describe("PF2e: outcomes", () => {
  const weakness = { id: "w", enabled: true, trigger: { kind: "skill", key: "athletics" }, effect: { type: "apply-condition", value: "prone" } };

  it("applies weaknesses on a critical success and still draws a card", async () => {
    const target = pf2eTarget({ getFlag: (_m, k) => (k === "weaknesses" ? [weakness] : undefined) });
    const ctx = { rollKind: "skill", rollKey: "ath", tacticalRisk: true };
    const applied = await new PF2eAdapter().applyOutcome({ actor: {}, target, ctx, degree: 3 });
    expect(target.toggleCondition).toHaveBeenCalledWith("prone", { active: true });
    expect(applied.targetEffect).toEqual(["prone (Actor Weakness)"]);
    expect(buildChatCardData({ degree: 3, ctx, applied }).drawCard).toBe(true);
  });

  it("does not claim an effect that failed to apply", async () => {
    const target = pf2eTarget({ toggleCondition: vi.fn(async () => { throw new Error("no"); }) });
    const p = new PF2eAdapter().applyOutcome({ actor: {}, target, ctx: { tacticalRisk: true }, degree: 2 });
    await flush();
    dialogs[0].dispatchEvent(new Event("close"));
    expect((await p).targetEffect).toEqual([]);
  });

  it("resolves the rider prompt when its window is closed", async () => {
    const p = chooseRiderDialog("success");
    dialogs[0].dispatchEvent(new Event("close"));
    expect(await p).toBeNull();
  });
});

describe("weakness storage", () => {
  it("returns a copy, not the live flag", () => {
    const live = [{ id: "a", label: "x" }];
    const list = getActorWeaknesses({ getFlag: () => live });
    list[0].label = "changed";
    list.push({});
    expect(live).toEqual([{ id: "a", label: "x" }]);
  });
});

describe("GM relay for players", () => {
  it("sends a condition on an unowned enemy to the GM", async () => {
    game.user = { id: "p1", isGM: false };
    const target = pf2eTarget({ isOwner: false });
    const p = new PF2eAdapter().applyCondition(target, "off-guard");
    const req = game.socket.emit.mock.calls[0][1];
    expect(req).toMatchObject({ type: "request", action: "condition", payload: { actorUuid: "Actor.t", slug: "off-guard" } });
    await onSocketMessage({ type: "response", id: req.id, result: { ok: true } });
    expect(await p).toBe(true);
    expect(target.toggleCondition).not.toHaveBeenCalled();
  });

  it("fails straight away when no GM is connected", async () => {
    game.users.activeGM = null;
    expect((await requestGM("spendPool", {})).ok).toBe(false);
  });

  describe("on the GM's client", () => {
    let flags;
    beforeEach(() => {
      flags = { cinematicPool: { enabled: true, size: 4, remaining: 4 }, poolUsage: {} };
      const combat = { getFlag: (_m, k) => flags[k], setFlag: async (_m, k, v) => { flags[k] = v; } };
      game.combats = { get: () => combat };
      game.actors = { get: () => ({ testUserPermission: (u) => u.id === "owner" }) };
    });
    const send = async (msg) => {
      await onSocketMessage({ type: "request", id: "1", ...msg });
      return game.socket.emit.mock.calls.at(-1)?.[1].result;
    };

    it("spends a pool token for the actor's owner", async () => {
      expect(await send({ action: "spendPool", payload: { actorId: "a" }, userId: "owner" })).toEqual({ ok: true });
      expect(flags.cinematicPool.remaining).toBe(3);
      expect(flags.poolUsage).toEqual({ a: true });
    });

    it("refuses someone who does not own the actor", async () => {
      expect((await send({ action: "spendPool", payload: { actorId: "a" }, userId: "other" })).ok).toBe(false);
      expect(flags.cinematicPool.remaining).toBe(4);
    });

    it("refuses unknown actions", async () => {
      expect((await send({ action: "constructor", userId: "owner" })).ok).toBe(false);
    });

    it("is ignored by GMs other than the active one", async () => {
      game.users.activeGM = { id: "other-gm" };
      await send({ action: "spendPool", payload: { actorId: "a" }, userId: "owner" });
      expect(game.socket.emit).not.toHaveBeenCalled();
    });
  });
});

describe("dnd5e: roll methods", () => {
  const d20 = (total, face) => ({ total, formula: "1d20 + 5", dice: [{ faces: 20, results: [{ result: face }] }] });
  beforeEach(() => { game.system = { id: "dnd5e", version: "5.3.3" }; });

  it("reads the roll out of the array returned since 4.1", async () => {
    const actor = { rollSkill: vi.fn(async () => [d20(17, 12)]) };
    const r = await new DnD5eAdapter().roll({ actor, rollKind: "skill", rollKey: "ath", rollMode: "advantage" });
    expect(actor.rollSkill).toHaveBeenCalledWith({ skill: "ath", advantage: true }, { configure: false }, { create: false });
    expect(r.total).toBe(17);
  });

  it("uses the old signature before 4.1", async () => {
    game.system.version = "3.3.1";
    const actor = { rollSkill: vi.fn(async () => d20(17, 12)) };
    const r = await new DnD5eAdapter().roll({ actor, rollKind: "skill", rollKey: "ath" });
    expect(actor.rollSkill.mock.calls[0][0]).toBe("ath");
    expect(r.total).toBe(17);
  });

  it("stops quietly when the roll is cancelled", async () => {
    const actor = { rollSkill: async () => null };
    expect(await new DnD5eAdapter().roll({ actor, rollKind: "skill", rollKey: "ath" })).toBeNull();
  });

  it("rolls a real attack for attack stunts", async () => {
    const rollAttack = vi.fn(async () => [d20(19, 13)]);
    const item = { id: "AbC123", name: "Longsword", system: { activities: { getByType: () => [{ rollAttack }] } } };
    const ctx = { actor: { items: [item] }, rollKind: "attack", rollKey: "abc123", tacticalRisk: true };
    const r = await new DnD5eAdapter().roll(ctx);
    expect(rollAttack).toHaveBeenCalled();
    expect(r.total).toBe(17); // 19 - 1d4 risk, which rolls 2 here
    expect(ctx.rollLabel).toBe("Longsword");
  });

  it("really applies prone on a failed risky stunt", async () => {
    const actor = { isOwner: true, toggleStatusEffect: vi.fn() };
    await new DnD5eAdapter().applyOutcome({ actor, ctx: { tacticalRisk: true }, degree: 1 });
    expect(actor.toggleStatusEffect).toHaveBeenCalledWith("prone", { active: true });
  });
});
