import { describe, it, expect } from "vitest";
import { normalizeSkillKey } from "../../scripts/logic.js";

describe("normalizeSkillKey", () => {
  it("converts long name to short code", () => {
    expect(normalizeSkillKey("acrobatics")).toBe("acr");
    expect(normalizeSkillKey("athletics")).toBe("ath");
    expect(normalizeSkillKey("crafting")).toBe("cra");
    expect(normalizeSkillKey("medicine")).toBe("med");
    expect(normalizeSkillKey("stealth")).toBe("ste");
    expect(normalizeSkillKey("survival")).toBe("sur");
    expect(normalizeSkillKey("thievery")).toBe("thi");
  });

  it("passes through short codes unchanged", () => {
    expect(normalizeSkillKey("acr")).toBe("acr");
    expect(normalizeSkillKey("ath")).toBe("ath");
  });

  it("is case insensitive", () => {
    expect(normalizeSkillKey("ACROBATICS")).toBe("acr");
    expect(normalizeSkillKey("Athletics")).toBe("ath");
    expect(normalizeSkillKey("ATH")).toBe("ath");
  });

  it("shortens every PF2e skill", () => {
    expect(normalizeSkillKey("arcana")).toBe("arc");
    expect(normalizeSkillKey("Occultism")).toBe("occ");
  });

  it("passes through anything else, such as lore skills, in lower case", () => {
    expect(normalizeSkillKey("Warfare-Lore")).toBe("warfare-lore");
  });

  it("handles null/undefined/empty", () => {
    expect(normalizeSkillKey(null)).toBe("");
    expect(normalizeSkillKey(undefined)).toBe("");
    expect(normalizeSkillKey("")).toBe("");
  });
});

describe("normalizeSkillKey: substrings and near-matches", () => {
  it("does not match substring 'acro' (not a valid key)", () => {
    expect(normalizeSkillKey("acro")).toBe("acro"); // pass-through
  });

  it("does not match 'ath1' (not a valid key)", () => {
    expect(normalizeSkillKey("ath1")).toBe("ath1");
  });

  it("does not match 'stealthy' (substring of stealth)", () => {
    expect(normalizeSkillKey("stealthy")).toBe("stealthy");
  });
});

describe("normalizeSkillKey edge cases", () => {
  it("handles numeric input", () => {
    expect(normalizeSkillKey(42)).toBe("42");
  });

  it("handles object input", () => {
    expect(normalizeSkillKey({})).toBe("[object object]");
  });
});
