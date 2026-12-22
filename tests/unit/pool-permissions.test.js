import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { setupFoundryMocks, teardownFoundryMocks } from "../helpers/foundry-mocks.js";
import { spendCinematicToken, canUseOncePerCombat, markUsedOncePerCombat } from "../../scripts/pool.js";

/**
 * Tests for pool operations with mock combat objects.
 * Covers permission failures and edge cases.
 */

function mockCombat(flags = {}, throwOnWrite = false) {
  return {
    _flags: { ...flags },
    getFlag(moduleId, key) {
      return this._flags[key];
    },
    async setFlag(moduleId, key, value) {
      if (throwOnWrite) throw new Error("Permission denied");
      this._flags[key] = value;
    },
  };
}

describe("spendCinematicToken", () => {
  beforeEach(() => setupFoundryMocks());
  afterEach(() => teardownFoundryMocks());

  it("spends token when permitted", async () => {
    const combat = mockCombat({
      cinematicPool: { enabled: true, size: 4, remaining: 3 },
      poolUsage: {},
    });
    const result = await spendCinematicToken(combat, "player1");
    expect(result.ok).toBe(true);
    expect(combat._flags.cinematicPool.remaining).toBe(2);
    expect(combat._flags.poolUsage.player1).toBe(true);
  });

  it("returns error when pool is disabled", async () => {
    const combat = mockCombat({
      cinematicPool: { enabled: false, size: 4, remaining: 4 },
      poolUsage: {},
    });
    const result = await spendCinematicToken(combat, "player1");
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("CCS.Pool.Disabled");
  });

  it("returns error when no tokens remaining", async () => {
    const combat = mockCombat({
      cinematicPool: { enabled: true, size: 4, remaining: 0 },
      poolUsage: {},
    });
    const result = await spendCinematicToken(combat, "player1");
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("CCS.Pool.Empty");
  });

  it("returns error when actor already spent", async () => {
    const combat = mockCombat({
      cinematicPool: { enabled: true, size: 4, remaining: 3 },
      poolUsage: { player1: true },
    });
    const result = await spendCinematicToken(combat, "player1");
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("CCS.Pool.AlreadyUsed");
  });

  it("handles permission denied gracefully (player can't write combat flags)", async () => {
    const combat = mockCombat({
      cinematicPool: { enabled: true, size: 4, remaining: 3 },
      poolUsage: {},
    }, true); // throwOnWrite = true
    const result = await spendCinematicToken(combat, "player1");
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("CCS.Pool.PermissionDenied");
  });

  it("returns error when combat is null", async () => {
    const result = await spendCinematicToken(null, "player1");
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("CCS.Notify.NoCombat");
  });
});

describe("canUseOncePerCombat", () => {
  it("returns true when actor hasn't used", async () => {
    const combat = mockCombat({ advUsage: {} });
    expect(await canUseOncePerCombat(combat, "actor1", "advUsage")).toBe(true);
  });

  it("returns false when actor has used", async () => {
    const combat = mockCombat({ advUsage: { actor1: true } });
    expect(await canUseOncePerCombat(combat, "actor1", "advUsage")).toBe(false);
  });

  it("returns false when combat is null", async () => {
    expect(await canUseOncePerCombat(null, "actor1", "advUsage")).toBe(false);
  });

  it("returns true when flag is missing (first use ever)", async () => {
    const combat = mockCombat({});
    expect(await canUseOncePerCombat(combat, "actor1", "advUsage")).toBe(true);
  });
});

describe("markUsedOncePerCombat", () => {
  it("writes usage flag when permitted", async () => {
    const combat = mockCombat({ advUsage: {} });
    const result = await markUsedOncePerCombat(combat, "actor1", "advUsage");
    expect(result).toBe(true);
    expect(combat._flags.advUsage.actor1).toBe(true);
  });

  it("handles permission denied gracefully", async () => {
    const combat = mockCombat({ advUsage: {} }, true);
    const result = await markUsedOncePerCombat(combat, "actor1", "advUsage");
    expect(result).toBe(false);
  });

  it("returns false when combat is null", async () => {
    const result = await markUsedOncePerCombat(null, "actor1", "advUsage");
    expect(result).toBe(false);
  });
});

describe("spendCinematicToken: rollback on partial failure", () => {
  beforeEach(() => setupFoundryMocks());
  afterEach(() => teardownFoundryMocks());

  it("rolls back pool decrement if usage write fails", async () => {
    let writeCount = 0;
    const combat = {
      _flags: {
        cinematicPool: { enabled: true, size: 4, remaining: 3 },
        poolUsage: {},
      },
      getFlag(_, key) { return this._flags[key]; },
      async setFlag(_, key, value) {
        writeCount++;
        if (writeCount === 2) throw new Error("Permission denied"); // usage write fails
        this._flags[key] = value;
      },
    };

    const result = await spendCinematicToken(combat, "player1");
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("CCS.Pool.PermissionDenied");
    expect(combat._flags.cinematicPool.remaining).toBe(3); // token given back
  });

  it("succeeds when both writes succeed", async () => {
    const combat = {
      _flags: {
        cinematicPool: { enabled: true, size: 4, remaining: 2 },
        poolUsage: {},
      },
      getFlag(_, key) { return this._flags[key]; },
      async setFlag(_, key, value) { this._flags[key] = value; },
    };

    const result = await spendCinematicToken(combat, "player1");
    expect(result.ok).toBe(true);
    expect(combat._flags.cinematicPool.remaining).toBe(1);
    expect(combat._flags.poolUsage.player1).toBe(true);
  });
});

describe("spendCinematicToken: simultaneous requests", () => {
  it("counts every spend", async () => {
    const combat = mockCombat({ cinematicPool: { enabled: true, size: 2, remaining: 2 }, poolUsage: {} });
    const setFlag = combat.setFlag;
    combat.setFlag = async function (...args) { await new Promise(r => setTimeout(r)); return setFlag.apply(this, args); };
    const results = await Promise.all(["a", "b", "c"].map(id => spendCinematicToken(combat, id)));
    expect(results.map(r => r.ok)).toEqual([true, true, false]);
    expect(combat._flags.cinematicPool.remaining).toBe(0);
    expect(combat._flags.poolUsage).toEqual({ a: true, b: true });
  });

  it("keeps working after a spend throws", async () => {
    const broken = { getFlag() { throw new Error("boom"); } };
    expect((await spendCinematicToken(broken, "a")).ok).toBe(false);
    const combat = mockCombat({ cinematicPool: { enabled: true, size: 1, remaining: 1 } });
    expect((await spendCinematicToken(combat, "a")).ok).toBe(true);
  });
});
