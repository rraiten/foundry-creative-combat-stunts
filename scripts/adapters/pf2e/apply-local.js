// PF2e writes made with this client's own permissions.
// conditions.js decides whether to call these directly or through the GM relay.

import { buildTriggerRules } from "../../logic.js";

async function applyEffectItem(target, name, rounds, rules) {
  const effect = {
    type: "effect",
    name,
    system: {
      description: { value: "Creative Combat Stunts temporary effect" },
      duration: { unit: "rounds", value: rounds },
      start: { value: game.time.worldTime },
      tokenIcon: { show: true },
      rules,
    },
  };
  try {
    const created = await target.createEmbeddedDocuments("Item", [effect]);
    return !!created?.[0];
  } catch (e) {
    console.warn("CCS: Failed creating effect item", e);
    ui.notifications?.warn(game.i18n.localize("CCS.Notify.EffectItemFail"));
    return false;
  }
}

/** Returns false on failure. */
export async function applyConditionLocal(actor, slug, value = null) {
  const s = String(slug || "").trim().toLowerCase();
  if (!s) return false;
  try {
    if (value == null && typeof actor?.toggleCondition === "function") {
      await actor.toggleCondition(s, { active: true });
      return true;
    }
    if (value != null && typeof actor?.increaseCondition === "function") {
      // PF2e adds the value to the one already there, but the rules keep the higher of the two
      const current = actor.itemTypes?.condition?.find(c => c.slug === s && !c.isLocked)?.value ?? 0;
      if (value > current) await actor.increaseCondition(s, { value: value - current });
      return true;
    }
  } catch (e) {
    console.warn("CCS: Failed to apply condition", slug, e);
    ui.notifications?.warn(game.i18n.format("CCS.Notify.ConditionFail", { slug }));
    return false;
  }

  // Fallback: lightweight effect so play continues
  return applyEffectItem(actor, `CCS: ${s}`, 1, [
    { key: "Note", selector: "all", text: `${s} (CCS fallback)`, title: "CCS" },
  ]);
}

/** Returns false if any part of the trigger could not be applied. */
export async function applyTriggerEffectLocal(target, trigger, degree) {
  const { rules, conditionsToApply, rounds } = buildTriggerRules(trigger.effect, degree, trigger.label);
  let ok = true;
  for (const c of conditionsToApply) {
    if (!(await applyConditionLocal(target, c.slug, c.value))) ok = false;
  }
  if (rules.length && !(await applyEffectItem(target, `CCS: ${trigger.label}`, rounds, rules))) ok = false;
  return ok;
}
