// Cinematic pool and once-per-combat tracking. Failure reasons are localization keys.

import { MODULE_ID, FLAGS, DEFAULT_POOL } from "./constants.js";
import { validatePoolSpend } from "./logic.js";

const DENIED = { ok: false, reason: "CCS.Pool.PermissionDenied" };

/** Write a combat flag. Returns false if the user lacks permission (player vs GM). */
async function safeCombatSetFlag(combat, key, value) {
  try {
    await combat.setFlag(MODULE_ID, key, value);
    return true;
  } catch (e) {
    console.warn("CCS: Flag write failed (likely permission)", key, e);
    return false;
  }
}

export function canUseOncePerCombat(combat, actorId, key) {
  return !!combat && !combat.getFlag(MODULE_ID, key)?.[actorId];
}

export async function markUsedOncePerCombat(combat, actorId, key) {
  if (!combat) return false;
  const usage = combat.getFlag(MODULE_ID, key) || {};
  return safeCombatSetFlag(combat, key, { ...usage, [actorId]: true });
}

/** Read-only check of whether this actor could spend a token now. */
export function checkPoolSpend(combat, actorId) {
  if (!combat) return { ok: false, reason: "CCS.Notify.NoCombat" };
  return validatePoolSpend(
    combat.getFlag(MODULE_ID, FLAGS.POOL),
    combat.getFlag(MODULE_ID, FLAGS.POOL_USAGE),
    actorId,
  );
}

async function spendNow(combat, actorId) {
  const check = checkPoolSpend(combat, actorId);
  if (!check.ok) return check;

  const pool = combat.getFlag(MODULE_ID, FLAGS.POOL);
  const usage = combat.getFlag(MODULE_ID, FLAGS.POOL_USAGE) || {};
  if (!(await safeCombatSetFlag(combat, FLAGS.POOL, { ...pool, remaining: pool.remaining - 1 }))) return DENIED;
  if (!(await safeCombatSetFlag(combat, FLAGS.POOL_USAGE, { ...usage, [actorId]: true }))) {
    await safeCombatSetFlag(combat, FLAGS.POOL, pool); // give the token back
    return DENIED;
  }
  return { ok: true };
}

/** Give back every token and let everyone use the pool again. */
export async function refillPool(combat) {
  const pool = combat.getFlag(MODULE_ID, FLAGS.POOL) ?? DEFAULT_POOL;
  // setFlag merges objects, so writing {} would leave the old entries in place
  await combat.unsetFlag(MODULE_ID, FLAGS.POOL_USAGE);
  await combat.setFlag(MODULE_ID, FLAGS.POOL, { ...pool, remaining: pool.size });
}

let lastSpend = Promise.resolve();

/** Spend a token. Spends run one at a time, so two requests cannot both read the same remaining count. */
export function spendCinematicToken(combat, actorId) {
  const spend = lastSpend.then(() => spendNow(combat, actorId)).catch(e => {
    console.warn("CCS: spendCinematicToken failed", e);
    return { ok: false, reason: "CCS.Notify.PoolSpendFail" };
  });
  lastSpend = spend;
  return spend;
}
