// GM relay: players cannot write to Combat documents or to actors they do not own,
// so those writes are sent to the active GM's client, which validates and performs them.

import { MODULE_ID, FLAGS } from "./constants.js";
import { markUsedOncePerCombat, spendCinematicToken } from "./pool.js";
import { applyConditionLocal, applyTriggerEffectLocal } from "./adapters/pf2e/conditions.js";
import { applyStatus5eLocal } from "./adapters/dnd5e-status.js";

const CHANNEL = `module.${MODULE_ID}`;
const TIMEOUT_MS = 5000;
const pending = new Map();

const failed = (reason) => ({ ok: false, reason });

function ownsActor(userId, actorId) {
  const user = game.users.get(userId);
  const actor = game.actors.get(actorId) ?? game.combat?.combatants?.find?.(c => c.actor?.id === actorId)?.actor;
  return !!user && !!actor?.testUserPermission?.(user, "OWNER");
}

const HANDLERS = {
  async markAdvantage({ combatId, actorId }, userId) {
    if (!ownsActor(userId, actorId)) return failed("Not the actor's owner");
    return { ok: await markUsedOncePerCombat(game.combats.get(combatId), actorId, FLAGS.ADV_USAGE) };
  },
  async spendPool({ combatId, actorId }, userId) {
    if (!ownsActor(userId, actorId)) return failed("Not the actor's owner");
    return spendCinematicToken(game.combats.get(combatId), actorId);
  },
  async condition({ actorUuid, slug, value }) {
    const actor = await fromUuid(actorUuid);
    if (!actor) return failed("Actor not found");
    const apply = game.system.id === "dnd5e" ? applyStatus5eLocal : applyConditionLocal;
    return { ok: (await apply(actor, slug, value)) !== false };
  },
  async trigger({ actorUuid, triggerId, degree }) {
    const actor = await fromUuid(actorUuid);
    // Look the trigger up here rather than trusting effect data sent by a client.
    const trigger = (actor?.getFlag(MODULE_ID, FLAGS.TRIGGERS) ?? []).find(t => t.id === triggerId);
    if (!trigger) return failed("Trigger not found");
    return { ok: (await applyTriggerEffectLocal(actor, trigger, degree)) !== false };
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
    result = handler ? await handler(msg.payload ?? {}, msg.userId) : failed("Unknown action");
  } catch (e) {
    console.warn("CCS: GM relay failed", msg.action, e);
    result = failed("The GM's client could not complete the request");
  }
  game.socket.emit(CHANNEL, { type: "response", id: msg.id, result });
}

export function registerSocket() {
  game.socket.on(CHANNEL, onSocketMessage);
}

/** Ask the active GM's client to do something. Always resolves to { ok, reason? }. */
export function requestGM(action, payload) {
  if (!game.users?.activeGM) return Promise.resolve(failed(game.i18n.localize("CCS.Notify.NeedGM")));
  const id = foundry.utils.randomID();
  return new Promise((resolve) => {
    const finish = (result) => {
      clearTimeout(timer);
      pending.delete(id);
      resolve(result ?? failed(null));
    };
    const timer = setTimeout(() => finish(failed(game.i18n.localize("CCS.Notify.NeedGM"))), TIMEOUT_MS);
    pending.set(id, finish);
    game.socket.emit(CHANNEL, { type: "request", id, action, payload, userId: game.user.id });
  });
}
