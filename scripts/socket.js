// GM relay: players cannot write to Combat documents or to actors they do not own,
// so those writes are sent to the active GM's client, which validates and performs them.
// Failure reasons are localization keys, so each client shows them in its own language.

import { MODULE_ID, FLAGS } from "./constants.js";
import { markUsedOncePerCombat, spendCinematicToken } from "./pool.js";
import { applyConditionLocal, applyTriggerEffectLocal } from "./adapters/pf2e/apply-local.js";
import { applyStatus5eLocal } from "./adapters/dnd5e-status.js";

const CHANNEL = `module.${MODULE_ID}`;
const TIMEOUT_MS = 5000;
const pending = new Map();

const failed = (reason) => ({ ok: false, reason });

/** Find the actor through the combat first: an unlinked token's actor differs from the world actor. */
function ownsActor(userId, actorId, combat) {
  const user = game.users.get(userId);
  const actor = combat?.combatants?.find?.(c => c.actor?.id === actorId)?.actor ?? game.actors.get(actorId);
  return !!user && !!actor?.testUserPermission?.(user, "OWNER");
}

const HANDLERS = {
  async markAdvantage({ combatId, actorId }, userId) {
    const combat = game.combats.get(combatId);
    if (!ownsActor(userId, actorId, combat)) return failed("CCS.Relay.NotOwner");
    return { ok: await markUsedOncePerCombat(combat, actorId, FLAGS.ADV_USAGE) };
  },
  async spendPool({ combatId, actorId }, userId) {
    const combat = game.combats.get(combatId);
    if (!ownsActor(userId, actorId, combat)) return failed("CCS.Relay.NotOwner");
    return spendCinematicToken(combat, actorId);
  },
  async condition({ actorUuid, slug, value }) {
    const actor = await fromUuid(actorUuid);
    if (!actor) return failed("CCS.Relay.NotFound");
    const apply = game.system.id === "dnd5e" ? applyStatus5eLocal : applyConditionLocal;
    return { ok: await apply(actor, slug, value) };
  },
  async trigger({ actorUuid, triggerId, degree }) {
    const actor = await fromUuid(actorUuid);
    // Look the trigger up here rather than trusting effect data sent by a client.
    const trigger = (actor?.getFlag(MODULE_ID, FLAGS.TRIGGERS) ?? []).find(t => t.id === triggerId);
    if (!trigger) return failed("CCS.Relay.NotFound");
    return { ok: await applyTriggerEffectLocal(actor, trigger, degree) };
  },
};

export async function onSocketMessage(msg) {
  if (msg?.type === "response") {
    pending.get(msg.id)?.(msg.result);
    return;
  }
  if (msg?.type !== "request" || !game.user.isGM || game.users.activeGM?.id !== game.user.id) return;

  let result;
  try {
    const handler = Object.hasOwn(HANDLERS, msg.action) ? HANDLERS[msg.action] : null;
    result = handler ? await handler(msg.payload ?? {}, msg.userId) : failed("CCS.Relay.Failed");
  } catch (e) {
    console.warn("CCS: GM relay failed", msg.action, e);
    result = failed("CCS.Relay.Failed");
  }
  game.socket.emit(CHANNEL, { type: "response", id: msg.id, result });
}

export function registerSocket() {
  game.socket.on(CHANNEL, onSocketMessage);
}

/** True if this client can get a GM-only write done, itself or through the relay. */
export const canReachGM = () => !!game.user?.isGM || !!game.users?.activeGM;

/** Ask the active GM's client to do something. Always resolves to { ok, reason? }. */
export function requestGM(action, payload) {
  if (!game.users?.activeGM) return Promise.resolve(failed("CCS.Notify.NeedGM"));
  const id = foundry.utils.randomID();
  return new Promise((resolve) => {
    const finish = (result) => {
      clearTimeout(timer);
      pending.delete(id);
      resolve(result ?? failed(null));
    };
    const timer = setTimeout(() => finish(failed("CCS.Notify.NeedGM")), TIMEOUT_MS);
    pending.set(id, finish);
    game.socket.emit(CHANNEL, { type: "request", id, action, payload, userId: game.user.id });
  });
}
