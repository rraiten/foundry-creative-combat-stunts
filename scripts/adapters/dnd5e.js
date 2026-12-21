// D&D 5e system adapter
import { compute5eDegree, clampDegree, buildRollLabel } from "../logic.js";
import { extractKeptD20 } from "./pf2e/rolling.js";
import { applyStatus5eLocal } from "./dnd5e-status.js";
import { requestGM } from "../socket.js";
import { actorHasWeaknesses, applyActorWeaknesses } from "../weakness/logic.js";

/** dnd5e 4.1 changed the roll methods to take (config, dialog, message). */
function usesConfigRolls() {
  const [major = 0, minor = 0] = String(game.system?.version ?? "").split(".").map(Number);
  return major > 4 || (major === 4 && minor >= 1);
}

const attackActivity = (item) => item?.system?.activities?.getByType?.("attack")?.[0] ?? null;
const attackItems = (actor) => Array.from(actor?.items ?? [])
  .filter(i => attackActivity(i) || (!i.system?.activities && i.hasAttack));

export function getAttackChoices5e(actor) {
  return attackItems(actor).map(i => ({ value: i.id, label: i.name }));
}

// Form values are lower-cased on the way here, so compare ids the same way
export function findAttackItem(actor, key) {
  const k = String(key ?? "").toLowerCase();
  return attackItems(actor).find(i => i.id.toLowerCase() === k) ?? null;
}

function rollSkill5e(actor, skill, advantage) {
  if (!usesConfigRolls()) return actor.rollSkill(skill, { advantage, fastForward: true, chatMessage: false });
  // Only pass advantage when set, so the actor's own advantage is not overridden
  return actor.rollSkill({ skill, ...(advantage && { advantage }) }, { configure: false }, { create: false });
}

function rollAttack5e(item, advantage) {
  const activity = attackActivity(item);
  if (!activity) return item.rollAttack({ advantage, fastForward: true, chatMessage: false });
  if (!usesConfigRolls()) return activity.rollAttack({ advantage, fastForward: true, chatMessage: false });
  return activity.rollAttack(advantage ? { advantage } : {}, { configure: false }, { create: false });
}

export class DnD5eAdapter {
  async buildContext({ actor, target, options }) {
    const rollKind = (options?.rollKind ?? "skill").toLowerCase();
    let rollKey = options?.rollKey ?? (rollKind === "perception" ? "prc" : "acr");

    // DC: override > auto (AC) > 12
    const autoDC =
      target?.system?.attributes?.ac?.value ??
      target?.system?.attributes?.ac ??
      12;
    const dc = options?.dcOverride != null ? Number(options.dcOverride) : Number(autoDC) || 12;

    return {
      actor,
      target,
      rollKind,
      rollKey,
      rollLabel: buildRollLabel(actor, rollKey),
      dc,
      rollMode: "normal",
      rollTwice: null,
      coolBonus: 0,
      challengeAdj: Number(options?.challengeAdj) || 0,
      traits: [
        ...(options?.traits ?? []),
        ...Array.from(target?.statuses ?? [], st => `cond:${st}`),
      ],
    };
  }

  async applyPreRollAdjustments(ctx, { coolTier, chooseAdvNow }) {
    const tier = Number(coolTier ?? 0);
    ctx.coolBonus = tier === 2 ? 2 : tier === 1 ? 1 : 0;
    if (chooseAdvNow) {
      ctx.rollMode = "advantage";
      ctx.rollTwice = "keep-higher";
      ctx.coolBonus = 0;
    } else {
      ctx.rollMode = "normal";
    }
    return ctx;
  }

  async roll(ctx = {}) {
    const actor = ctx?.actor;
    if (!actor) { ui.notifications?.error(game.i18n.localize("CCS.Notify.5eNoActor")); return null; }

    const isAttack = ctx.rollKind === "attack";
    const advantage = ctx.rollMode === "advantage";
    const skill = (ctx.rollKind === "perception" ? "prc" : (ctx.rollKey ?? "acr")).toLowerCase();

    let roll;
    try {
      if (isAttack) {
        const item = findAttackItem(actor, ctx.rollKey);
        if (!item) {
          ui.notifications?.error(game.i18n.localize("CCS.Notify.5eNoAttack"));
          return null;
        }
        ctx.rollLabel = item.name;
        roll = await rollAttack5e(item, advantage);
      } else {
        roll = await rollSkill5e(actor, skill, advantage);
      }
    } catch (e) {
      console.warn("CCS 5e roll failed", e);
      ui.notifications?.error(game.i18n.localize("CCS.Notify.RollFailed"));
      return null;
    }
    roll = Array.isArray(roll) ? roll[0] : roll; // dnd5e 4.1+ returns an array
    if (!roll) return null; // cancelled

    const baseTotal = Number(roll?.total ?? 0);
    const riskPenalty = ctx.tacticalRisk ? -2 : 0;
    const challengeAdj = Number(ctx.challengeAdj ?? 0);
    const total = baseTotal + Number(ctx.coolBonus ?? 0) + riskPenalty + challengeAdj;
    let formula = roll?.formula ?? "d20";
    if (ctx.coolBonus) formula += ` + ${ctx.coolBonus} (Cool)`;
    if (riskPenalty) formula += ` - 2 (Risk)`;
    if (challengeAdj > 0) formula += ` + ${challengeAdj} (Challenge)`;
    if (challengeAdj < 0) formula += ` - ${Math.abs(challengeAdj)} (Challenge)`;

    // Extract kept d20 for advantage/disadvantage handling
    const d20 = extractKeptD20({ roll }) ?? Number(roll?.dice?.find?.(d => d.faces === 20)?.results?.[0]?.result ?? NaN);

    // Modifier the system applied, for the card's display math
    ctx._skillMod = ctx._attackMod = Number.isFinite(d20) ? baseTotal - d20 : 0;

    return { total, formula, roll, _ccsD20: Number.isFinite(d20) ? d20 : undefined };
  }

  async degreeOfSuccess(result, ctx) {
    if (!result) return null;
    // Use extractKeptD20 for proper advantage/disadvantage d20 extraction
    const nat = Number(result?._ccsD20 ?? extractKeptD20(result) ?? NaN);
    const dc = Number(ctx?.dc ?? 12);
    return compute5eDegree(result.total, dc, nat);
  }

  async applyCinematicUpgrade(degree, ctx, { poolSpent } = {}) {
    if (!poolSpent || degree == null) return degree;
    return clampDegree(degree, 1);
  }
  async applyTacticalUpgrade(degree, ctx) { return degree; }

  async applyOutcome({ actor, target, ctx, degree, tacticalRisk }) {
    if (!tacticalRisk) return { degree };
    if (degree >= 2) {
      ui.notifications?.info(game.i18n.format("CCS.Notify.OffBalance", { target: target?.name ?? "Target" }));
      const texts = ["Off-balance (CCS)"];
      if (actorHasWeaknesses(target)) {
        const wr = await applyActorWeaknesses(this, ctx, target, degree);
        degree = wr.degree;
        texts.push(...wr.texts);
      }
      return { targetEffect: texts, degree };
    } else {
      ui.notifications?.warn(game.i18n.format("CCS.Notify.FallProne", { actor: actor?.name ?? "Actor" }));
      const ok = await this.applyCondition(actor, "prone");
      return { selfEffect: ok ? "Prone (CCS)" : null, degree };
    }
  }

  async applyCondition(actor, slug) {
    if (game.user?.isGM || actor?.isOwner !== false) return applyStatus5eLocal(actor, slug);
    const res = await requestGM("condition", { actorUuid: actor.uuid, slug });
    if (!res.ok) ui.notifications?.warn(res.reason || game.i18n.format("CCS.Notify.ConditionFail", { slug }));
    return !!res.ok;
  }
}

export default DnD5eAdapter;
