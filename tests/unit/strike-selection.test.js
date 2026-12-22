import { describe, it, expect } from "vitest";
import { selectStrike } from "../../scripts/logic.js";

describe("selectStrike", () => {
  const strikes = [
    { slug: "longsword", label: "Longsword", item: { slug: "longsword", name: "Longsword", system: { traits: { value: [] } } } },
    { slug: "fist", label: "Fist", item: { slug: "fist", name: "Fist", system: { traits: { value: ["unarmed"] } } } },
    { slug: "shortbow", label: "Shortbow", item: { slug: "shortbow", name: "Shortbow", system: { range: { value: 60 }, traits: { value: [] } } } },
  ];

  it("matches strike by slug when rollKind is attack", () => {
    const { strike, isSpellAttack } = selectStrike(strikes, "attack", "longsword");
    expect(strike.slug).toBe("longsword");
    expect(isSpellAttack).toBe(false);
  });

  it("matches strike by item name", () => {
    const { strike } = selectStrike(strikes, "attack", "Fist");
    expect(strike.slug).toBe("fist");
  });

  it("detects spell attack choice", () => {
    const { strike, isSpellAttack } = selectStrike(strikes, "attack", "__spell_attack__");
    expect(isSpellAttack).toBe(true);
    // falls back since __spell_attack__ doesn't match any slug
    expect(strike.slug).toBe("fist"); // unarmed fallback
  });

  it("falls back to unarmed when no match", () => {
    const { strike } = selectStrike(strikes, "attack", "nonexistent");
    expect(strike.slug).toBe("fist");
  });

  it("falls back to melee (no range) when no unarmed", () => {
    const noUnarmed = [
      { slug: "longsword", item: { slug: "longsword", system: { traits: { value: [] } } } },
      { slug: "shortbow", item: { slug: "shortbow", system: { range: { value: 60 }, traits: { value: [] } } } },
    ];
    const { strike } = selectStrike(noUnarmed, "attack", "nonexistent");
    expect(strike.slug).toBe("longsword");
  });

  it("falls back to first strike when nothing matches", () => {
    const rangedOnly = [
      { slug: "shortbow", item: { slug: "shortbow", system: { range: { value: 60 }, traits: { value: [] } } } },
    ];
    const { strike } = selectStrike(rangedOnly, "attack", "nonexistent");
    expect(strike.slug).toBe("shortbow");
  });

  it("returns null strike for empty array", () => {
    const { strike } = selectStrike([], "attack", "longsword");
    expect(strike).toBeNull();
  });

  it("skips strike matching for skill rollKind (uses fallback)", () => {
    const { strike, isSpellAttack } = selectStrike(strikes, "skill", "longsword");
    // doesn't try to match by key, just falls back
    expect(strike.slug).toBe("fist"); // unarmed fallback
    expect(isSpellAttack).toBe(false);
  });
});

describe("selectStrike: match precedence", () => {
  it("matches by slug first", () => {
    const strikes = [
      { slug: "target", label: "NotThis", item: { slug: "other", name: "Other" } },
    ];
    const { strike } = selectStrike(strikes, "attack", "target");
    expect(strike.slug).toBe("target");
  });

  it("matches by item.slug when slug differs", () => {
    const strikes = [
      { slug: "different", item: { slug: "target", name: "Other" } },
    ];
    const { strike } = selectStrike(strikes, "attack", "target");
    expect(strike.slug).toBe("different"); // found via item.slug
  });

  it("matches by item.id", () => {
    const strikes = [
      { slug: "a", item: { slug: "b", id: "target", name: "c" } },
    ];
    const { strike } = selectStrike(strikes, "attack", "target");
    expect(strike.slug).toBe("a");
  });

  it("matches by label", () => {
    const strikes = [
      { slug: "a", label: "target", item: { slug: "b", name: "c" } },
    ];
    const { strike } = selectStrike(strikes, "attack", "target");
    expect(strike.slug).toBe("a");
  });

  it("matches by item.name", () => {
    const strikes = [
      { slug: "a", label: "b", item: { slug: "c", name: "target" } },
    ];
    const { strike } = selectStrike(strikes, "attack", "target");
    expect(strike.slug).toBe("a");
  });
});

describe("selectStrike edge cases", () => {
  it("handles null entries in strikes array", () => {
    const strikes = [null, undefined, { slug: "fist", item: { system: { traits: { value: ["unarmed"] } } } }];
    const { strike } = selectStrike(strikes, "attack", "fist");
    expect(strike?.slug).toBe("fist");
  });

  it("handles strikes with missing item field", () => {
    const strikes = [{ slug: "punch" }];
    const { strike } = selectStrike(strikes, "attack", "nonexistent");
    expect(strike?.slug).toBe("punch"); // falls through to first
  });

  it("handles empty rollKey", () => {
    const strikes = [{ slug: "fist", item: { system: { traits: { value: ["unarmed"] } } } }];
    const { strike, isSpellAttack } = selectStrike(strikes, "attack", "");
    expect(strike?.slug).toBe("fist");
    expect(isSpellAttack).toBe(false);
  });

  it("handles null rollKey", () => {
    const strikes = [{ slug: "fist", item: { system: { traits: { value: ["unarmed"] } } } }];
    const { strike } = selectStrike(strikes, "attack", null);
    expect(strike?.slug).toBe("fist");
  });
});

describe("PF2e skill resolution edge cases", () => {
  it("selectStrike with all null items still works (fallback to first)", () => {
    const strikes = [
      { slug: "a", item: null },
      { slug: "b" },
    ];
    const { strike } = selectStrike(strikes, "skill", "acr");
    // Fallback chain: unarmed check → melee check → first
    // null items won't match unarmed/melee, falls through to first
    expect(strike.slug).toBe("a");
  });
});

describe("selectStrike: skill stunts are rolled with a melee attack", () => {
  // A ranged attack would be refused when the target is out of range
  it.each([
    ["a weapon", { system: { range: 60 } }],
    ["an NPC attack", { system: { range: { increment: 30, max: null } } }],
    ["a document", { isRanged: true, system: {} }],
  ])("skips %s with a range", (_name, item) => {
    const strikes = [{ slug: "bow", item }, { slug: "sword", item: { system: { range: null } } }];
    expect(selectStrike(strikes, "skill", "ath").strike.slug).toBe("sword");
  });
});
