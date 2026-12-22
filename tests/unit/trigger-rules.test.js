import { describe, it, expect } from "vitest";
import { buildTriggerRules } from "../../scripts/logic.js";

describe("buildTriggerRules", () => {
  it("builds acMod rule", () => {
    const eff = { apply: [{ type: "acMod", value: -2 }] };
    const { rules, conditionsToApply } = buildTriggerRules(eff, 2, "Test");
    expect(rules).toHaveLength(1);
    expect(rules[0].key).toBe("FlatModifier");
    expect(rules[0].selector).toBe("ac");
    expect(rules[0].value).toBe(-2);
    expect(conditionsToApply).toHaveLength(0);
  });

  it("builds saveMods rules (3 saves)", () => {
    const eff = { apply: [{ type: "saveMods", value: -4 }] };
    const { rules } = buildTriggerRules(eff, 2);
    expect(rules).toHaveLength(3);
    expect(rules.map(r => r.selector)).toEqual(["fortitude", "reflex", "will"]);
    rules.forEach(r => expect(r.value).toBe(-4));
  });

  it("builds condition entry (not rule)", () => {
    const eff = { apply: [{ type: "condition", value: "stunned", amount: 2 }] };
    const { rules, conditionsToApply } = buildTriggerRules(eff, 2);
    expect(rules).toHaveLength(0);
    expect(conditionsToApply).toHaveLength(1);
    expect(conditionsToApply[0]).toEqual({ slug: "stunned", value: 2 });
  });

  it("builds off-guard condition", () => {
    const eff = { apply: [{ type: "off-guard", value: true }] };
    const { conditionsToApply } = buildTriggerRules(eff, 2);
    expect(conditionsToApply).toHaveLength(1);
    expect(conditionsToApply[0].slug).toBe("off-guard");
  });

  it("builds removeReaction note", () => {
    const eff = { apply: [{ type: "removeReaction", value: "reaction name" }] };
    const { rules } = buildTriggerRules(eff, 2);
    expect(rules).toHaveLength(1);
    expect(rules[0].text).toContain("No reactions");
  });

  it("builds suppressResistance note", () => {
    const eff = { apply: [{ type: "suppressResistance" }] };
    const { rules } = buildTriggerRules(eff, 2);
    expect(rules[0].text).toContain("Resistances suppressed");
  });

  it("builds generic note", () => {
    const eff = { apply: [{ type: "note", value: "Custom note" }] };
    const { rules } = buildTriggerRules(eff, 2);
    expect(rules[0].text).toBe("Custom note");
  });

  it("includes critApply on degree 3", () => {
    const eff = {
      apply: [{ type: "acMod", value: -2 }],
      critApply: [{ type: "condition", value: "blinded" }],
    };
    const { rules, conditionsToApply } = buildTriggerRules(eff, 3);
    expect(rules).toHaveLength(1);
    expect(conditionsToApply).toHaveLength(1);
    expect(conditionsToApply[0].slug).toBe("blinded");
  });

  it("does NOT include critApply on degree 2", () => {
    const eff = {
      apply: [{ type: "acMod", value: -2 }],
      critApply: [{ type: "condition", value: "blinded" }],
    };
    const { conditionsToApply } = buildTriggerRules(eff, 2);
    expect(conditionsToApply).toHaveLength(0);
  });

  it("handles null/empty effect", () => {
    const { rules, conditionsToApply } = buildTriggerRules(null, 2);
    expect(rules).toHaveLength(0);
    expect(conditionsToApply).toHaveLength(0);
  });

  it("handles mixed rule types", () => {
    const eff = {
      apply: [
        { type: "condition", value: "prone" },
        { type: "acMod", value: -4 },
        { type: "note", value: "Extra" },
      ],
    };
    const { rules, conditionsToApply } = buildTriggerRules(eff, 2, "Boss");
    expect(conditionsToApply).toHaveLength(1);
    expect(rules).toHaveLength(2);
    expect(rules[0].label).toBe("Boss");
  });

  it("returns rounds from effect", () => {
    const { rounds } = buildTriggerRules({ durationRounds: 3 }, 2);
    expect(rounds).toBe(3);
  });

  it("defaults rounds to 1", () => {
    const { rounds } = buildTriggerRules({}, 2);
    expect(rounds).toBe(1);
  });
});

describe("buildTriggerRules: off-guard trigger", () => {
  it("applies off-guard when value is true", () => {
    const eff = { apply: [{ type: "off-guard", value: true }] };
    const { conditionsToApply } = buildTriggerRules(eff, 2);
    expect(conditionsToApply).toHaveLength(1);
    expect(conditionsToApply[0].slug).toBe("off-guard");
  });

  it("skips off-guard when value is false", () => {
    const eff = { apply: [{ type: "off-guard", value: false }] };
    const { conditionsToApply } = buildTriggerRules(eff, 2);
    expect(conditionsToApply).toHaveLength(0);
  });

  it("skips off-guard when value is 0", () => {
    const eff = { apply: [{ type: "off-guard", value: 0 }] };
    const { conditionsToApply } = buildTriggerRules(eff, 2);
    expect(conditionsToApply).toHaveLength(0);
  });

  it("applies off-guard when value is 1", () => {
    const eff = { apply: [{ type: "off-guard", value: 1 }] };
    const { conditionsToApply } = buildTriggerRules(eff, 2);
    expect(conditionsToApply).toHaveLength(1);
  });
});

describe("buildTriggerRules: acMod defaults", () => {
  it("defaults acMod value to -2", () => {
    const eff = { apply: [{ type: "acMod" }] };
    const { rules } = buildTriggerRules(eff, 2);
    expect(rules[0].value).toBe(-2);
  });

  it("defaults acMod type to circumstance", () => {
    const eff = { apply: [{ type: "acMod", value: -3 }] };
    const { rules } = buildTriggerRules(eff, 2);
    expect(rules[0].type).toBe("circumstance");
  });

  it("uses custom modType when provided", () => {
    const eff = { apply: [{ type: "acMod", value: -2, modType: "status" }] };
    const { rules } = buildTriggerRules(eff, 2);
    expect(rules[0].type).toBe("status");
  });
});
