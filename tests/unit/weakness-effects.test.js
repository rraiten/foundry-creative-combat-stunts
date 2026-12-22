import { describe, it, expect } from "vitest";
import { computeWeaknessEffects } from "../../scripts/logic.js";

describe("computeWeaknessEffects", () => {
  it("applies degree bump", () => {
    const weaknesses = [{ effect: { type: "degree-bump", value: 1 } }];
    const { degree, degreeBumpTexts } = computeWeaknessEffects(weaknesses, 2);
    expect(degree).toBe(3);
    expect(degreeBumpTexts).toHaveLength(1);
  });

  it("collects conditions to apply without executing", () => {
    const weaknesses = [{ effect: { type: "apply-condition", value: "prone" } }];
    const { conditionsToApply, degreeBumpTexts } = computeWeaknessEffects(weaknesses, 2);
    expect(conditionsToApply).toHaveLength(1);
    expect(conditionsToApply[0].slug).toBe("prone");
    expect(conditionsToApply[0].text).toBe("prone (Actor Weakness)");
    expect(degreeBumpTexts).toHaveLength(0);
  });

  it("handles multiple weaknesses", () => {
    const weaknesses = [
      { effect: { type: "degree-bump", value: 1 } },
      { effect: { type: "apply-condition", value: "dazzled" } },
      { effect: { type: "degree-bump", value: 1 } },
    ];
    const { degree, degreeBumpTexts, conditionsToApply } = computeWeaknessEffects(weaknesses, 1);
    expect(degree).toBe(3);
    expect(degreeBumpTexts).toHaveLength(2);
    expect(conditionsToApply).toHaveLength(1);
  });

  it("clamps degree at 3", () => {
    const weaknesses = [
      { effect: { type: "degree-bump", value: 5 } },
    ];
    const { degree } = computeWeaknessEffects(weaknesses, 2);
    expect(degree).toBe(3);
  });

  it("ignores unknown effect types", () => {
    const weaknesses = [{ effect: { type: "teleport", value: "mars" } }];
    const { degree, degreeBumpTexts, conditionsToApply } = computeWeaknessEffects(weaknesses, 2);
    expect(degree).toBe(2);
    expect(degreeBumpTexts).toHaveLength(0);
    expect(conditionsToApply).toHaveLength(0);
  });

  it("handles null/empty effect", () => {
    const weaknesses = [{ effect: null }, { effect: {} }, {}];
    const { degree } = computeWeaknessEffects(weaknesses, 2);
    expect(degree).toBe(2);
  });

  it("skips empty condition slug", () => {
    const weaknesses = [{ effect: { type: "apply-condition", value: "" } }];
    const { conditionsToApply } = computeWeaknessEffects(weaknesses, 2);
    expect(conditionsToApply).toHaveLength(0);
  });
});

describe("computeWeaknessEffects: degree bump + condition interaction", () => {
  it("degree bump applies before condition collection", () => {
    const weaknesses = [
      { effect: { type: "degree-bump", value: 1 } },
      { effect: { type: "apply-condition", value: "prone" } },
    ];
    const result = computeWeaknessEffects(weaknesses, 1);
    expect(result.degree).toBe(2); // bumped from 1 to 2
    expect(result.degreeBumpTexts).toHaveLength(1);
    expect(result.conditionsToApply).toHaveLength(1);
  });

  it("all degree bumps apply sequentially", () => {
    const weaknesses = [
      { effect: { type: "degree-bump", value: 1 } },
      { effect: { type: "degree-bump", value: 1 } },
      { effect: { type: "degree-bump", value: 1 } },
    ];
    const result = computeWeaknessEffects(weaknesses, 0);
    expect(result.degree).toBe(3); // 0 → 1 → 2 → 3
  });

  it("empty weakness list returns unchanged degree", () => {
    const result = computeWeaknessEffects([], 2);
    expect(result.degree).toBe(2);
    expect(result.degreeBumpTexts).toHaveLength(0);
    expect(result.conditionsToApply).toHaveLength(0);
  });
});

describe("computeWeaknessEffects: values typed by the GM", () => {
  const bump = (value) => computeWeaknessEffects([{ effect: { type: "degree-bump", value } }], 1);

  it.each([["2", 3], ["", 2], [undefined, 2], ["dazzled", 2], ["-1", 0], ["0", 1]])("bump %j gives degree %d", (value, degree) => {
    expect(bump(value).degree).toBe(degree);
  });

  it("signs the bump once", () => {
    expect(bump(1).degreeBumpTexts).toEqual(["Degree +1 (Actor Weakness)"]);
    expect(bump(-1).degreeBumpTexts).toEqual(["Degree -1 (Actor Weakness)"]);
  });

  it("reads a condition value", () => {
    const { conditionsToApply } = computeWeaknessEffects([{ effect: { type: "apply-condition", value: "frightened:2" } }], 2);
    expect(conditionsToApply).toEqual([{ slug: "frightened", value: 2, text: "frightened 2 (Actor Weakness)" }]);
  });
});
