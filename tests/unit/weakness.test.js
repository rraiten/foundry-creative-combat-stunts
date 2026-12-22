import { describe, it, expect } from "vitest";
import { matchesWeakness } from "../../scripts/weakness/logic.js";

describe("matchesWeakness", () => {
  // Skill triggers
  it("matches skill trigger with matching key", () => {
    const ctx = { rollKind: "skill", rollKey: "athletics", traits: [] };
    const w = { trigger: { kind: "skill", key: "athletics" } };
    expect(matchesWeakness(ctx, w)).toBe(true);
  });

  it("matches skill trigger with no key (any skill)", () => {
    const ctx = { rollKind: "skill", rollKey: "stealth", traits: [] };
    const w = { trigger: { kind: "skill" } };
    expect(matchesWeakness(ctx, w)).toBe(true);
  });

  it("rejects skill trigger with wrong key", () => {
    const ctx = { rollKind: "skill", rollKey: "stealth", traits: [] };
    const w = { trigger: { kind: "skill", key: "athletics" } };
    expect(matchesWeakness(ctx, w)).toBe(false);
  });

  it("rejects skill trigger when rollKind is attack", () => {
    const ctx = { rollKind: "attack", rollKey: "athletics", traits: [] };
    const w = { trigger: { kind: "skill", key: "athletics" } };
    expect(matchesWeakness(ctx, w)).toBe(false);
  });

  // Attack triggers
  it("matches attack trigger with matching trait", () => {
    const ctx = { rollKind: "attack", rollKey: "longsword", traits: ["visual", "trip"] };
    const w = { trigger: { kind: "attack", trait: "visual" } };
    expect(matchesWeakness(ctx, w)).toBe(true);
  });

  it("matches attack trigger with matching key (no trait specified)", () => {
    const ctx = { rollKind: "attack", rollKey: "longsword", traits: [] };
    const w = { trigger: { kind: "attack", key: "longsword" } };
    expect(matchesWeakness(ctx, w)).toBe(true);
  });

  it("matches attack trigger with no key or trait (any attack)", () => {
    const ctx = { rollKind: "attack", rollKey: "dagger", traits: [] };
    const w = { trigger: { kind: "attack" } };
    expect(matchesWeakness(ctx, w)).toBe(true);
  });

  it("rejects attack trigger when rollKind is skill", () => {
    const ctx = { rollKind: "skill", rollKey: "longsword", traits: ["visual"] };
    const w = { trigger: { kind: "attack", trait: "visual" } };
    expect(matchesWeakness(ctx, w)).toBe(false);
  });

  // Spell triggers
  it("matches spell trigger with matching key", () => {
    const ctx = { rollKind: "spell", rollKey: "spell-attack", traits: [] };
    const w = { trigger: { kind: "spell", key: "spell-attack" } };
    expect(matchesWeakness(ctx, w)).toBe(true);
  });

  it("matches spell trigger with no key (any spell)", () => {
    const ctx = { rollKind: "spell", rollKey: "fireball", traits: [] };
    const w = { trigger: { kind: "spell" } };
    expect(matchesWeakness(ctx, w)).toBe(true);
  });

  it("rejects spell trigger when rollKind is attack", () => {
    const ctx = { rollKind: "attack", rollKey: "spell-attack", traits: [] };
    const w = { trigger: { kind: "spell", key: "spell-attack" } };
    expect(matchesWeakness(ctx, w)).toBe(false);
  });

  // Trait triggers
  it("matches trait trigger when trait is in ctx.traits", () => {
    const ctx = { rollKind: "attack", rollKey: "axe", traits: ["trip", "forceful"] };
    const w = { trigger: { kind: "trait", trait: "trip" } };
    expect(matchesWeakness(ctx, w)).toBe(true);
  });

  it("rejects trait trigger when trait not in ctx.traits", () => {
    const ctx = { rollKind: "attack", rollKey: "axe", traits: ["forceful"] };
    const w = { trigger: { kind: "trait", trait: "trip" } };
    expect(matchesWeakness(ctx, w)).toBe(false);
  });

  // Condition triggers
  it("matches condition trigger when cond: prefix in traits", () => {
    const ctx = { rollKind: "skill", rollKey: "ath", traits: ["cond:prone"] };
    const w = { trigger: { kind: "condition", key: "prone" } };
    expect(matchesWeakness(ctx, w)).toBe(true);
  });

  it("rejects condition trigger when cond: not in traits", () => {
    const ctx = { rollKind: "skill", rollKey: "ath", traits: [] };
    const w = { trigger: { kind: "condition", key: "prone" } };
    expect(matchesWeakness(ctx, w)).toBe(false);
  });

  // Case insensitivity
  it("is case insensitive for keys", () => {
    const ctx = { rollKind: "skill", rollKey: "ATHLETICS", traits: [] };
    const w = { trigger: { kind: "skill", key: "athletics" } };
    expect(matchesWeakness(ctx, w)).toBe(true);
  });

  // Unknown trigger kind
  it("returns false for unknown trigger kind", () => {
    const ctx = { rollKind: "skill", rollKey: "ath", traits: [] };
    const w = { trigger: { kind: "unknown" } };
    expect(matchesWeakness(ctx, w)).toBe(false);
  });

  // Null safety
  it("returns false for null weakness", () => {
    const ctx = { rollKind: "skill", rollKey: "ath", traits: [] };
    expect(matchesWeakness(ctx, null)).toBe(false);
  });
});

describe("matchesWeakness: traits edge cases", () => {
  it("handles ctx.traits = undefined", () => {
    const ctx = { rollKind: "skill", rollKey: "ath", traits: undefined };
    const w = { trigger: { kind: "trait", trait: "trip" } };
    expect(matchesWeakness(ctx, w)).toBe(false);
  });

  it("handles ctx.traits = null", () => {
    const ctx = { rollKind: "skill", rollKey: "ath", traits: null };
    const w = { trigger: { kind: "trait", trait: "trip" } };
    expect(matchesWeakness(ctx, w)).toBe(false);
  });

  it("handles ctx without traits property", () => {
    const ctx = { rollKind: "attack", rollKey: "sword" };
    const w = { trigger: { kind: "attack", trait: "visual" } };
    expect(matchesWeakness(ctx, w)).toBe(false);
  });
});

describe("matchesWeakness: spell attack via __spell_attack__ key", () => {
  it("matches spell trigger when rollKind=attack and rollKey=__spell_attack__", () => {
    const ctx = { rollKind: "attack", rollKey: "__spell_attack__", traits: [] };
    const w = { trigger: { kind: "spell", key: "spell-attack" } };
    expect(matchesWeakness(ctx, w)).toBe(true);
  });

  it("matches spell trigger with no key when using __spell_attack__", () => {
    const ctx = { rollKind: "attack", rollKey: "__spell_attack__", traits: [] };
    const w = { trigger: { kind: "spell" } };
    expect(matchesWeakness(ctx, w)).toBe(true);
  });

  it("does NOT match attack trigger for __spell_attack__ (spell trigger only)", () => {
    const ctx = { rollKind: "attack", rollKey: "__spell_attack__", traits: [] };
    const w = { trigger: { kind: "attack", key: "longsword" } };
    expect(matchesWeakness(ctx, w)).toBe(false);
  });

  it("matches spell trigger with key=__spell_attack__", () => {
    const ctx = { rollKind: "attack", rollKey: "__spell_attack__", traits: [] };
    const w = { trigger: { kind: "spell", key: "__spell_attack__" } };
    expect(matchesWeakness(ctx, w)).toBe(true);
  });

  it("still matches normal spell rollKind", () => {
    const ctx = { rollKind: "spell", rollKey: "fireball", traits: [] };
    const w = { trigger: { kind: "spell" } };
    expect(matchesWeakness(ctx, w)).toBe(true);
  });
});

describe("matchesWeakness: attack trigger vs spell attack", () => {
  it("attack trigger with no key matches __spell_attack__ (any attack)", () => {
    const ctx = { rollKind: "attack", rollKey: "__spell_attack__", traits: [] };
    const w = { trigger: { kind: "attack" } };
    expect(matchesWeakness(ctx, w)).toBe(true);
  });

  it("attack trigger with specific key does NOT match __spell_attack__", () => {
    const ctx = { rollKind: "attack", rollKey: "__spell_attack__", traits: [] };
    const w = { trigger: { kind: "attack", key: "longsword" } };
    expect(matchesWeakness(ctx, w)).toBe(false);
  });
});

describe("weakness accessor functions", () => {
  // These are thin wrappers around getFlag — test through matchesWeakness integration
  it("matchesWeakness returns false when weakness has no trigger", () => {
    const ctx = { rollKind: "skill", rollKey: "ath", traits: [] };
    expect(matchesWeakness(ctx, {})).toBe(false);
    expect(matchesWeakness(ctx, { trigger: null })).toBe(false);
  });

  it("matchesWeakness handles trigger with no kind", () => {
    const ctx = { rollKind: "skill", rollKey: "ath", traits: [] };
    expect(matchesWeakness(ctx, { trigger: {} })).toBe(false);
    expect(matchesWeakness(ctx, { trigger: { kind: null } })).toBe(false);
  });
});

describe("matchesWeakness: condition trigger edge cases", () => {
  it("condition trigger with empty key matches cond: prefix", () => {
    const ctx = { rollKind: "skill", rollKey: "ath", traits: ["cond:"] };
    const w = { trigger: { kind: "condition", key: "" } };
    expect(matchesWeakness(ctx, w)).toBe(true);
  });

  it("condition trigger with key matches specific condition", () => {
    const ctx = { rollKind: "skill", rollKey: "ath", traits: ["cond:frightened"] };
    const w = { trigger: { kind: "condition", key: "frightened" } };
    expect(matchesWeakness(ctx, w)).toBe(true);
  });

  it("condition trigger does not match without cond: prefix", () => {
    const ctx = { rollKind: "skill", rollKey: "ath", traits: ["frightened"] };
    const w = { trigger: { kind: "condition", key: "frightened" } };
    expect(matchesWeakness(ctx, w)).toBe(false);
  });
});

describe("matchesWeakness: what GMs type", () => {
  it("matches a 5e attack by weapon name, as the roll key is an item id", () => {
    const ctx = { rollKind: "attack", rollKey: "abc123", rollLabel: "Longsword" };
    expect(matchesWeakness(ctx, { trigger: { kind: "attack", key: " longsword " } })).toBe(true);
    expect(matchesWeakness(ctx, { trigger: { kind: "attack", key: "dagger" } })).toBe(false);
  });

  it("matches a 5e-only skill by name", () => {
    const ctx = { rollKind: "skill", rollKey: "per", rollLabel: "Persuasion" };
    expect(matchesWeakness(ctx, { trigger: { kind: "skill", key: "persuasion" } })).toBe(true);
  });

  it("accepts a trait typed into the key box", () => {
    expect(matchesWeakness({ traits: ["visual"] }, { trigger: { kind: "trait", key: "visual" } })).toBe(true);
    expect(matchesWeakness({ traits: ["visual"] }, { trigger: { kind: "trait" } })).toBe(false);
  });
});
