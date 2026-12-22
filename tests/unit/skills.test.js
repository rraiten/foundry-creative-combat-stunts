import { describe, it, expect } from "vitest";
import { buildRollLabel, getSkillModifier, getStrikeAttackModifier } from "../../scripts/logic.js";

describe("buildRollLabel", () => {
  it("returns skill label when present", () => {
    const actor = { skills: { acr: { label: "Acrobatics" } } };
    expect(buildRollLabel(actor, "acr")).toBe("Acrobatics");
  });

  it("returns skill name when label missing", () => {
    const actor = { skills: { acr: { name: "Acrobatics Skill" } } };
    expect(buildRollLabel(actor, "acr")).toBe("Acrobatics Skill");
  });

  it("falls back to SHORT_TO_LABEL for known key", () => {
    const actor = { skills: {} };
    expect(buildRollLabel(actor, "acr")).toBe("Acrobatics");
    expect(buildRollLabel(actor, "ath")).toBe("Athletics");
    expect(buildRollLabel(actor, "med")).toBe("Medicine");
  });

  it("returns 'Skill' when nothing matches", () => {
    const actor = { skills: {} };
    expect(buildRollLabel(actor, "unknownskill")).toBe("Skill");
  });

  it("falls back to SHORT_TO_LABEL for null actor with known key", () => {
    expect(buildRollLabel(null, "acr")).toBe("Acrobatics");
  });

  it("returns 'Skill' for null actor with unknown key", () => {
    expect(buildRollLabel(null, "xyzzy")).toBe("Skill");
  });

  it("normalizes long key names", () => {
    const actor = { skills: { acr: { label: "Acrobatics" } } };
    expect(buildRollLabel(actor, "acrobatics")).toBe("Acrobatics");
  });

  it("checks system.skills fallback", () => {
    const actor = { system: { skills: { ste: { label: "Stealth" } } } };
    expect(buildRollLabel(actor, "ste")).toBe("Stealth");
  });

  it("prefers the system's own label over the built-in English one", () => {
    expect(buildRollLabel({}, "ath", "Athletik")).toBe("Athletik");
    expect(buildRollLabel(null, "slt", "Sleight of Hand")).toBe("Sleight of Hand");
  });
});

describe("buildRollLabel: additional edge cases", () => {
  it("handles rollKey=null", () => {
    const actor = { skills: {} };
    expect(buildRollLabel(actor, null)).toBe("Skill");
  });

  it("handles rollKey=undefined", () => {
    const actor = { skills: {} };
    expect(buildRollLabel(actor, undefined)).toBe("Skill");
  });

  it("handles actor with empty system.skills", () => {
    const actor = { system: { skills: {} } };
    expect(buildRollLabel(actor, "acr")).toBe("Acrobatics"); // from SHORT_TO_LABEL
  });
});

describe("getSkillModifier", () => {
  it("reads from system.skills[key].mod", () => {
    const actor = { system: { skills: { acr: { mod: 8 } } } };
    expect(getSkillModifier(actor, "acr")).toBe(8);
  });

  it("reads from system.skills[key].totalModifier", () => {
    const actor = { system: { skills: { acr: { totalModifier: 10 } } } };
    expect(getSkillModifier(actor, "acr")).toBe(10);
  });

  it("reads from skills[key].value", () => {
    const actor = { skills: { acr: { value: 6 } } };
    expect(getSkillModifier(actor, "acr")).toBe(6);
  });

  it("reads from fallback stat.check.mod", () => {
    const actor = {};
    const stat = { check: { mod: 12 } };
    expect(getSkillModifier(actor, "acr", stat)).toBe(12);
  });

  it("reads from fallback stat.mod", () => {
    const actor = {};
    const stat = { mod: 7 };
    expect(getSkillModifier(actor, "acr", stat)).toBe(7);
  });

  it("returns 0 when nothing found", () => {
    expect(getSkillModifier({}, "acr")).toBe(0);
    expect(getSkillModifier(null, "acr")).toBe(0);
  });

  it("prefers system.skills over actor.skills", () => {
    const actor = { system: { skills: { acr: { mod: 10 } } }, skills: { acr: { mod: 5 } } };
    expect(getSkillModifier(actor, "acr")).toBe(10);
  });
});

describe("getSkillModifier: precedence", () => {
  it("prefers mod over totalModifier", () => {
    const actor = { system: { skills: { acr: { mod: 10, totalModifier: 8 } } } };
    expect(getSkillModifier(actor, "acr")).toBe(10);
  });

  it("prefers totalModifier over value", () => {
    const actor = { system: { skills: { acr: { totalModifier: 8, value: 5 } } } };
    expect(getSkillModifier(actor, "acr")).toBe(8);
  });
});

describe("getStrikeAttackModifier", () => {
  it("reads totalModifier", () => {
    expect(getStrikeAttackModifier({ totalModifier: 15 })).toBe(15);
  });

  it("reads attack.totalModifier", () => {
    expect(getStrikeAttackModifier({ attack: { totalModifier: 12 } })).toBe(12);
  });

  it("reads mod fallback", () => {
    expect(getStrikeAttackModifier({ mod: 8 })).toBe(8);
  });

  it("returns 0 for null strike", () => {
    expect(getStrikeAttackModifier(null)).toBe(0);
  });

  it("returns 0 for empty object", () => {
    expect(getStrikeAttackModifier({})).toBe(0);
  });

  it("returns 0 for undefined", () => {
    expect(getStrikeAttackModifier(undefined)).toBe(0);
  });
});

describe("getStrikeAttackModifier: precedence", () => {
  it("prefers totalModifier over attack.totalModifier", () => {
    expect(getStrikeAttackModifier({ totalModifier: 15, attack: { totalModifier: 10 } })).toBe(15);
  });

  it("prefers attack.totalModifier over mod", () => {
    expect(getStrikeAttackModifier({ attack: { totalModifier: 12 }, mod: 8 })).toBe(12);
  });
});
