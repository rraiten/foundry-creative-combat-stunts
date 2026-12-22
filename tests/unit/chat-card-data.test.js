import { describe, it, expect } from "vitest";
import { buildChatCardData, effectToText } from "../../scripts/logic.js";

describe("effectToText", () => {
  it.each([
    [["prone", null, "", "off-guard"], "prone, off-guard"],
    ["  prone  ", "prone"],
    [null, ""],
    [undefined, ""],
  ])("turns %j into %j", (input, text) => {
    expect(effectToText(input)).toBe(text);
  });
});

describe("buildChatCardData", () => {
  const ctx = { rollKind: "skill", rollKey: "ath", rollLabel: "Athletics", dc: 20, _dcStrike: 22 };
  const build = (over = {}) => buildChatCardData({ degree: 2, ctx, ...over });

  it.each([
    [0, "CCS.Degree.CriticalFailure"], [1, "CCS.Degree.Failure"],
    [2, "CCS.Degree.Success"], [3, "CCS.Degree.CriticalSuccess"],
    [null, null], [5, null], [-1, null],
  ])("degree %s has label key %s", (degree, key) => {
    expect(build({ degree }).degreeKey).toBe(key);
  });

  it("shows the defense DC for skills and the AC for attacks", () => {
    expect(build().dc).toBe(20);
    expect(build({ ctx: { ...ctx, rollKind: "attack" } }).dc).toBe(22);
    expect(build({ ctx: { ...ctx, rollKind: "attack", _dcStrike: null } }).dc).toBe(20);
  });

  it("names the action by label, then key, then a generic name", () => {
    expect(build().actionName).toBe("Athletics");
    expect(build({ ctx: { rollKey: "ath" } }).actionName).toBe("ATH");
    expect(build({ ctx: null }).actionName).toBe("Skill");
  });

  it("signs the flavor and challenge adjustments, and omits zeros", () => {
    const data = build({ ctx: { ...ctx, coolBonus: 2, challengeAdj: -4 } });
    expect(data).toMatchObject({ coolText: "+2", challengeText: "-4" });
    expect(build()).toMatchObject({ coolText: null, challengeText: null });
  });

  it("joins the applied effects", () => {
    expect(build({ applied: { targetEffect: ["off-guard", "prone"] } }).appliedTargetText).toBe("off-guard, prone");
    expect(build({ applied: { selfEffect: "prone (default)" } }).appliedSelfText).toBe("prone (default)");
    expect(build({ applied: { targetEffect: [] } }).appliedTargetText).toBeNull();
  });

  it("only claims Advantage if it was both used up and rolled", () => {
    const rolled = { ...ctx, rollTwice: "keep-higher" };
    expect(build({ ctx: rolled, advUsed: true }).advantageUsed).toBe(true);
    expect(build({ ctx: rolled, advUsed: false }).advantageUsed).toBe(false);
    expect(build({ advUsed: true }).advantageUsed).toBe(false);
  });

  describe("stunt card", () => {
    it.each([
      ["critical with nothing applied", 3, undefined, true],
      ["critical failure with nothing applied", 0, { degree: 0 }, true],
      ["critical with an effect already applied", 3, { targetEffect: "prone" }, false],
      ["critical where the adapter asks for a card as well", 3, { targetEffect: "prone", drawCard: true }, true],
      ["plain success", 2, undefined, false],
    ])("%s", (_name, degree, applied, drawCard) => {
      expect(build({ degree, applied }).drawCard).toBe(drawCard);
    });
  });
});
