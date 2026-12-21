// PF2e system adapter

import { SKILL_TO_DEF } from "../../constants.js";
import { parseCoolTier, computeDegree, clampDegree, normalizeSkillKey, findSkill, buildRollLabel } from "../../logic.js";
import { chooseRiderDialog } from "../../ui/dialogs.js";
import { actorHasWeaknesses, applyActorWeaknesses } from "../../weakness/index.js";
import { getLevelBasedDC, getDefenseDC } from "./dc.js";
import { extractKeptD20, rollAsStrike } from "./rolling.js";
import { applyCondition, applyConfiguredEffect, applyTriggerEffect } from "./conditions.js";

export class PF2eAdapter {
  async buildContext({ actor, target, options }) {
    const rollKind = (options?.rollKind ?? "skill").toLowerCase();
    const rollKey = normalizeSkillKey(options?.rollKey ?? "acr");

    let dc;
    if (target) {
      const def = SKILL_TO_DEF[rollKey] ?? "will";
      dc = getDefenseDC(target, def) ?? 20;
    } else {
      dc = getLevelBasedDC(actor);
    }

    return {
      actor, target, rollKind, rollKey,
      rollLabel: buildRollLabel(actor, rollKey),
      stat: this.pickStatistic(actor, rollKind, rollKey),
      dc,
      rollTwice: null,
      coolBonus: 0,
      trigger: null,
      traits: [
        ...(options?.traits ?? []),
        ...Array.from(target?.itemTypes?.condition ?? [], c => `cond:${c.slug}`),
      ],
      challengeAdj: Number(options?.challengeAdj) || 0,
    };
  }

  pickStatistic(actor, rollKind = "skill", rollKey = "acr") {
    if (rollKind !== "skill") return null;
    const skills = actor?.skills ?? actor?.system?.skills ?? {};
    const chosen = findSkill(skills, rollKey) ?? findSkill(skills, "acr");
    return chosen?.check ?? (typeof chosen?.roll === "function" ? chosen : null);
  }

  async roll(ctx) {
    return await rollAsStrike(ctx);
  }

  async degreeOfSuccess(result, ctx) {
    if (Number.isInteger(result?.degree)) return result.degree;

    const dc = (ctx?._dcStrike ?? ctx?.dc) || 20;
    const total = Number(result?.total ?? 0);

    const api =
      (game.pf2e?.Check && game.pf2e.Check.degreeOfSuccess) ||
      game.pf2e?.degreeOfSuccess ||
      CONFIG?.PF2E?.degreeOfSuccess ||
      null;

    if (typeof api === "function") {
      try { return api(total, dc, { modifier: 0 }); } catch { /* fall through */ }
    }

    const d20 = Number(extractKeptD20(result) ?? 0);
    return computeDegree(total, dc, d20);
  }

  async applyOutcome({ actor, target, ctx, degree, tacticalRisk }) {
    if (!tacticalRisk) return { degree };
    if (degree === 0) return { degree }; // critical failure: draw a stunt card

    if (degree === 1) {
      const rider = await chooseRiderDialog("failure");
      const ok = await applyConfiguredEffect(actor, rider ?? "prone");
      return { selfEffect: ok ? (rider ?? "prone (default)") : null, degree };
    }

    // Success. A critical success draws a stunt card in place of the rider,
    // but triggers and weaknesses still apply.
    const drawCard = degree === 3;
    const texts = [];
    if (ctx.trigger) {
      if (await applyTriggerEffect(target, ctx.trigger, degree)) texts.push(ctx.trigger.label);
    } else if (!drawCard) {
      const rider = await chooseRiderDialog("success");
      if (await applyConfiguredEffect(target, rider ?? "off-guard")) texts.push(rider ?? "off-guard (default)");
    }
    if (actorHasWeaknesses(target)) {
      const wr = await applyActorWeaknesses(this, ctx, target, degree);
      degree = wr.degree;
      texts.push(...wr.texts);
    }
    return { targetEffect: texts, degree, drawCard };
  }

  // Exposed as instance method for use by weakness logic (adapter.applyCondition)
  async applyCondition(actor, slug, value = null) {
    return applyCondition(actor, slug, value);
  }

  async applyPreRollAdjustments(ctx, { coolTier, chooseAdvNow }) {
    ctx.coolBonus = parseCoolTier(coolTier);

    if (chooseAdvNow) {
      if (game.combat) {
        ctx.rollTwice = "keep-higher";
        ctx.coolBonus = 0;
      } else {
        ui.notifications.warn(game.i18n.localize("CCS.Notify.AdvantageNoCombat"));
      }
    }
    return ctx;
  }

  async applyCinematicUpgrade(degree, ctx, { poolSpent }) {
    if (!poolSpent) return degree;
    return clampDegree(degree, 1);
  }

  async applyTacticalUpgrade(degree, ctx) {
    return degree;
  }
}
