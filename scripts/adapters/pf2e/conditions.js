// PF2e condition and effect application, relayed through the GM where needed

import { parseEntry } from "../../logic.js";
import { requestGM } from "../../socket.js";
import { applyConditionLocal, applyTriggerEffectLocal } from "./apply-local.js";

const mustRelay = (actor) => !game.user?.isGM && actor?.isOwner === false;

/** Returns false if the effect could not be applied. */
export async function applyConfiguredEffect(actor, entry) {
  const parsed = parseEntry(entry);
  if (!parsed) return false;
  if (parsed.text === "drop-item") {
    ui.notifications?.info(game.i18n.format("CCS.Notify.DropItem", { name: actor.name }));
    return true;
  }
  return applyCondition(actor, parsed.slug, parsed.value);
}

export async function applyTriggerEffect(target, trigger, degree) {
  if (!trigger || !target) return false;
  if (!mustRelay(target)) return applyTriggerEffectLocal(target, trigger, degree);
  const res = await requestGM("trigger", { actorUuid: target.uuid, triggerId: trigger.id, degree });
  return reportRelay(res, trigger.label);
}

export async function applyCondition(actor, slug, value = null) {
  if (!mustRelay(actor)) return applyConditionLocal(actor, slug, value);
  return reportRelay(await requestGM("condition", { actorUuid: actor.uuid, slug, value }), slug);
}

function reportRelay(res, slug) {
  if (res?.ok) return true;
  ui.notifications?.warn(res?.reason
    ? game.i18n.localize(res.reason)
    : game.i18n.format("CCS.Notify.ConditionFail", { slug }));
  return false;
}
