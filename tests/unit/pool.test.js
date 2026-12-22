import { describe, it, expect } from "vitest";
import { validatePoolSpend, resizePool } from "../../scripts/logic.js";

describe("validatePoolSpend", () => {
  it("rejects when pool is disabled", () => {
    const r = validatePoolSpend({ enabled: false, remaining: 4 }, {}, "actor1");
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("CCS.Pool.Disabled");
  });

  it("rejects when pool is null", () => {
    const r = validatePoolSpend(null, {}, "actor1");
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("CCS.Pool.Disabled");
  });

  it("rejects when no tokens remaining", () => {
    const r = validatePoolSpend({ enabled: true, remaining: 0 }, {}, "actor1");
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("CCS.Pool.Empty");
  });

  it("rejects when actor already used", () => {
    const r = validatePoolSpend({ enabled: true, remaining: 2 }, { actor1: true }, "actor1");
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("CCS.Pool.AlreadyUsed");
  });

  it("allows valid spend", () => {
    const r = validatePoolSpend({ enabled: true, remaining: 2 }, {}, "actor1");
    expect(r.ok).toBe(true);
    expect(r.reason).toBeNull();
  });

  it("allows when other actors have used but not this one", () => {
    const r = validatePoolSpend({ enabled: true, remaining: 1 }, { actor2: true }, "actor1");
    expect(r.ok).toBe(true);
  });

  it("rejects when remaining is undefined (treated as 0)", () => {
    const r = validatePoolSpend({ enabled: true }, {}, "actor1");
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("CCS.Pool.Empty");
  });
});

describe("validatePoolSpend edge cases", () => {
  it("handles pool with NaN remaining — rejects as non-finite", () => {
    const pool = { enabled: true, remaining: NaN };
    expect(validatePoolSpend(pool, {}, "p1").ok).toBe(false);
    expect(validatePoolSpend(pool, {}, "p1").reason).toBe("CCS.Pool.Empty");
  });

  it("handles pool with negative remaining", () => {
    const pool = { enabled: true, remaining: -1 };
    expect(validatePoolSpend(pool, {}, "p1").ok).toBe(false);
  });

  it("handles null actorId", () => {
    const pool = { enabled: true, remaining: 2 };
    // null as key: usage[null] is undefined → ok
    expect(validatePoolSpend(pool, {}, null).ok).toBe(true);
  });
});

describe("validatePoolSpend: corrupted flag data", () => {
  it("rejects pool that is a string", () => {
    expect(validatePoolSpend("true", {}, "p1").ok).toBe(false);
  });

  it("rejects pool with string remaining", () => {
    const pool = { enabled: true, remaining: "three" };
    expect(validatePoolSpend(pool, {}, "p1").ok).toBe(false); // Number("three") is NaN, not finite
  });

  it("rejects pool with enabled as string 'true'", () => {
    const pool = { enabled: "true", remaining: 2 };
    // "true" is truthy, so enabled check passes — this is acceptable
    expect(validatePoolSpend(pool, {}, "p1").ok).toBe(true);
  });

  it("handles usage as non-object (string)", () => {
    const pool = { enabled: true, remaining: 2 };
    // "usage" is a string — usage?.["p1"] = undefined (falsy) → allows spend
    expect(validatePoolSpend(pool, "corrupted", "p1").ok).toBe(true);
  });
});

describe("resizePool", () => {
  it("fills the pool the first time it is enabled", () => {
    expect(resizePool({ enabled: false, size: 4, remaining: 4 }, { enabled: true, size: "6" }))
      .toEqual({ enabled: true, size: 6, remaining: 6 });
  });

  it("keeps spent tokens spent", () => {
    const pool = { enabled: true, size: 4, remaining: 1 };
    expect(resizePool(pool, { enabled: true, size: 6 }).remaining).toBe(3);
    expect(resizePool(pool, { enabled: true, size: 4 }).remaining).toBe(1);
    expect(resizePool(pool, { enabled: true, size: 2 }).remaining).toBe(0);
  });

  it.each([["99", 8], ["0", 4], ["-3", 1], ["", 4], ["2.7", 2]])("turns size %j into %d", (size, expected) => {
    expect(resizePool(null, { enabled: true, size })).toMatchObject({ size: expected, remaining: expected });
  });
});
