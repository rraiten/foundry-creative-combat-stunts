/**
 * Weakness logic (storage, matching, applying)
 * Flags: actor.flags["creative-combat-stunts"].weaknesses = Array<CCSWeakness>
 */
import { MODULE_ID, FLAGS } from "../constants.js";
import { computeWeaknessEffects, sameSkill } from "../logic.js";

export function getActorWeaknesses(actor) {
  if (!actor) return [];
  // Copy: callers edit the list, and editing the live flag in place can stop the change being saved
  return structuredClone(actor.getFlag(MODULE_ID, FLAGS.WEAKNESSES) ?? []);
}
export async function setActorWeaknesses(actor, list) {
  await actor.setFlag(MODULE_ID, FLAGS.WEAKNESSES, list);
}
export function actorHasWeaknesses(actor) {
  return getActorWeaknesses(actor).some(w => w && w.enabled);
}
export function getWeaknessTemplates() {
  return structuredClone(game.settings.get(MODULE_ID, "weaknessTemplates") ?? []);
}
export async function setWeaknessTemplates(list) {
  await game.settings.set(MODULE_ID, "weaknessTemplates", list ?? []);
}
export async function importTemplatesToActor(actor, ids) {
  const tmpl = getWeaknessTemplates();
  const toAdd = tmpl.filter(t => ids.includes(t.id));
  const existing = getActorWeaknesses(actor);
  await setActorWeaknesses(actor,
    [...existing, ...toAdd.map(t => ({ ...t, id: foundry.utils.randomID(), enabled: true }))]);
}

const lower = (v) => String(v ?? "").trim().toLowerCase();

const SPELL_KEYS = ["spell-attack", "__spell_attack__"];

/** Does a weakness match the declared stunt? `ctx.rollKind` is "skill", "attack" or "spell". */
export function matchesWeakness(ctx, w) {
  const kind = lower(ctx?.rollKind);
  const rollKey = lower(ctx?.rollKey);
  const traits = (ctx?.traits ?? []).map(lower);
  const key = lower(w?.trigger?.key);
  const trait = lower(w?.trigger?.trait);
  // GMs type the name they see; the roll key may be an item id (5e attacks) or a short code (5e skills)
  const namesRoll = () => key === rollKey || key === lower(ctx?.rollLabel);

  switch (w?.trigger?.kind) {
    case "skill":
      return kind === "skill" && (!key || sameSkill(key, rollKey) || namesRoll());
    case "attack":
      return kind === "attack" && (trait ? traits.includes(trait) : !key || namesRoll());
    case "spell":
      return (kind === "spell" || (kind === "attack" && rollKey === "__spell_attack__"))
        && (!key || key === rollKey || SPELL_KEYS.includes(rollKey));
    case "trait": // the key box is accepted too, as both boxes are shown for every kind
      return !!(trait || key) && traits.includes(trait || key);
    case "condition":
      return traits.includes(`cond:${key}`);
    default:
      return false;
  }
}

// Application, for either system's adapter (degree bump + condition)
export async function applyActorWeaknesses(adapter, ctx, target, degree) {
  const list = getActorWeaknesses(target).filter(w => w?.enabled);
  if (!list.length) return { degree, texts: [] };
  const hits = list.filter(w => matchesWeakness(ctx, w));
  if (!hits.length) return { degree, texts: [] };

  // Pure computation: degree bumps + condition list
  const { degree: newDegree, degreeBumpTexts, conditionsToApply } = computeWeaknessEffects(hits, degree);

  // Async: apply conditions via adapter
  const conditionTexts = [];
  for (const c of conditionsToApply) {
    try {
      if (await adapter.applyCondition(target, c.slug, c.value) === false) continue;
      conditionTexts.push(c.text);
    } catch (e) {
      console.warn("CCS Weakness apply-condition failed", e);
    }
  }

  return { degree: newDegree, texts: [...degreeBumpTexts, ...conditionTexts] };
}
