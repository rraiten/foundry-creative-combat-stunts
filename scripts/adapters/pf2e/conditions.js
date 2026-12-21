// PF2e condition and effect application

import { applyEffectItem } from "../../core.js";
import { parseEntry, buildTriggerRules } from "../../logic.js";
import { requestGM } from "../../socket.js";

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

export async function applyTriggerEffectLocal(target, trigger, degree) {
  const { rules, conditionsToApply, rounds } = buildTriggerRules(trigger.effect, degree, trigger.label);
  let ok = true;
  for (const c of conditionsToApply) {
    if (await applyConditionLocal(target, c.slug, c.value) === false) ok = false;
  }
  if (rules.length && !(await applyEffectItem(target, `CCS: ${trigger.label}`, rounds, rules))) ok = false;
  return ok;
}

export async function applyCondition(actor, slug, value = null) {
  if (!mustRelay(actor)) return applyConditionLocal(actor, slug, value);
  return reportRelay(await requestGM("condition", { actorUuid: actor.uuid, slug, value }), slug);
}

function reportRelay(res, slug) {
  if (res?.ok) return true;
  ui.notifications?.warn(res?.reason || game.i18n.format("CCS.Notify.ConditionFail", { slug }));
  return false;
}

/** Apply a condition with this client's own permissions. Returns false on failure. */
export async function applyConditionLocal(actor, slug, value = null) {
  try {
    const s = String(slug || "").trim().toLowerCase();

    if (value == null && typeof actor?.toggleCondition === "function") {
      await actor.toggleCondition(s, { active: true });
      return true;
    }
    if (value != null && typeof actor?.increaseCondition === "function") {
      await actor.increaseCondition(s, { value });
      return true;
    }

    // Fallback: lightweight effect so play continues
    return !!(await applyEffectItem(actor, `CCS: ${s}`, 1, [
      { key: "Note", selector: "all", text: `${s} (CCS fallback)`, title: "CCS" },
    ]));
  } catch (e) {
    console.warn("CCS: Failed to apply condition", slug, e);
    ui.notifications?.warn(game.i18n.format("CCS.Notify.ConditionFail", { slug }));
    return false;
  }
}
