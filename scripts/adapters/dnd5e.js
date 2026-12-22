// D&D 5e system adapter
import { backfires, compute5eDegree, buildRollLabel, parseCoolTier } from "../logic.js";
import { extractKeptD20 } from "../dice.js";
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

/** dnd5e keeps skill names in its config, not on the actor. */
export const skillLabel5e = (key) => globalThis.CONFIG?.DND5E?.skills?.[key]?.label ?? null;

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
    const rollKey = options?.rollKey ?? (rollKind === "perception" ? "prc" : "acr");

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
      rollLabel: buildRollLabel(actor, rollKey, skillLabel5e(rollKey)),
      dc,
      rollMode: "normal",
      rollTwice: null,
      trigger: null,
      challengeAdj: Number(options?.challengeAdj) || 0,
      traits: [
        ...(options?.traits ?? []),
        ...Array.from(target?.statuses ?? [], st => `cond:${st}`),
      ],
    };
  }

  async applyPreRollAdjustments(ctx, { coolTier, chooseAdvNow }) {
    // Flavor uses 5e's own bonuses: a d4 as Guidance gives, or Advantage
    const tier = parseCoolTier(coolTier);
    if (tier === 2 || chooseAdvNow) {
      ctx.rollMode = "advantage";
      ctx.rollTwice = "keep-higher";
      ctx.flavorText = game.i18n.localize("CCS.UI.Advantage");
    } else if (tier === 1) {
      ctx.flavorDie = true;
      ctx.flavorText = "+1d4";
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

    let total = Number(roll.total ?? 0);
    let formula = roll.formula ?? "d20";
    const extraRolls = [];
    const addD4 = async (sign, label) => {
      const die = await new Roll("1d4").evaluate();
      extraRolls.push(die);
      total += sign * die.total;
      formula += ` ${sign > 0 ? "+" : "-"} 1d4 [${die.total}] (${label})`;
    };
    if (ctx.flavorDie) await addD4(1, "Cool");
    if (ctx.tacticalRisk) await addD4(-1, "Risk"); // as Bane does

    const challengeAdj = Number(ctx.challengeAdj ?? 0);
    total += challengeAdj;
    if (challengeAdj) formula += ` ${challengeAdj > 0 ? "+" : "-"} ${Math.abs(challengeAdj)} (Challenge)`;

    return { total, formula, roll, extraRolls, _ccsD20: extractKeptD20({ roll }) ?? undefined };
  }

  async degreeOfSuccess(result, ctx) {
    if (!result) return null;
    return compute5eDegree(result.total, Number(ctx?.dc ?? 12), extractKeptD20(result));
  }

  async applyOutcome({ actor, target, ctx, degree }) {
    if (degree >= 2) {
      if (!ctx.tacticalRisk || !target) return { degree };
      ui.notifications?.info(game.i18n.format("CCS.Notify.OffBalance", { target: target.name }));
      const texts = ["Off-balance (CCS)"];
      if (actorHasWeaknesses(target)) {
        const wr = await applyActorWeaknesses(this, ctx, target, degree);
        degree = wr.degree;
        texts.push(...wr.texts);
      }
      return { targetEffect: texts, degree };
    }
    if (backfires(ctx, degree)) {
      ui.notifications?.warn(game.i18n.format("CCS.Notify.FallProne", { actor: actor?.name ?? "Actor" }));
      const ok = await this.applyCondition(actor, "prone");
      return { selfEffect: ok ? "Prone (CCS)" : null, degree };
    }
    return { degree };
  }

  async applyCondition(actor, slug) {
    if (game.user?.isGM || actor?.isOwner !== false) return applyStatus5eLocal(actor, slug);
    const res = await requestGM("condition", { actorUuid: actor.uuid, slug });
    if (!res.ok) {
      ui.notifications?.warn(res.reason
        ? game.i18n.localize(res.reason)
        : game.i18n.format("CCS.Notify.ConditionFail", { slug }));
    }
    return !!res.ok;
  }
}
