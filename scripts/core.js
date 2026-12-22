import { MODULE_ID, FLAGS } from "./constants.js";
import { clampDegree, buildChatCardData } from "./logic.js";
import { renderTemplateCompat, isPF2 } from "./compat.js";
import { canReachGM, requestGM } from "./socket.js";
import { canUseOncePerCombat, checkPoolSpend, markUsedOncePerCombat, spendCinematicToken } from "./pool.js";

const warn = (key) => ui.notifications?.warn(game.i18n.localize(key));

// Advantage and pool tokens are checked before the roll but only used up after it,
// so a cancelled roll costs nothing.

function advantageAvailable(combat, actor) {
  if (!combat) return { ok: false, reason: "CCS.Notify.AdvantageNoCombat" };
  if (!canUseOncePerCombat(combat, actor.id, FLAGS.ADV_USAGE)) return { ok: false, reason: "CCS.Notify.AdvantageUsed" };
  // Without a GM the use could not be recorded, which would make it unlimited
  return canReachGM() ? { ok: true } : { ok: false, reason: "CCS.Notify.NeedGM" };
}

function poolAvailable(combat, actor) {
  const check = checkPoolSpend(combat, actor.id);
  return check.ok && !canReachGM() ? { ok: false, reason: "CCS.Notify.NeedGM" } : check;
}

async function useAdvantage(combat, actor) {
  const ok = game.user?.isGM
    ? await markUsedOncePerCombat(combat, actor.id, FLAGS.ADV_USAGE)
    : (await requestGM("markAdvantage", { combatId: combat.id, actorId: actor.id })).ok;
  if (!ok) warn("CCS.Notify.AdvantagePermission");
  return ok;
}

async function usePoolToken(combat, actor) {
  const spend = game.user?.isGM
    ? await spendCinematicToken(combat, actor.id)
    : await requestGM("spendPool", { combatId: combat.id, actorId: actor.id });
  if (!spend.ok) warn(spend.reason || "CCS.Notify.PoolSpendFail");
  return spend.ok;
}

/** True if the option was asked for and can be used; tells the user why if it cannot. */
function reserve(wanted, check) {
  if (!wanted) return false;
  const { ok, reason } = check();
  if (!ok) warn(reason);
  return ok;
}

export class CCF {
  constructor() { this.adapter = null; }
  setAdapter(adapter) { this.adapter = adapter; }

  async rollStunt({ actor, target, options }) {
    if (!this.adapter) {
      ui.notifications?.error(game.i18n.localize("CCS.Notify.UnsupportedSystem"));
      return;
    }
    if (!actor) {
      warn("CCS.Notify.NoActor");
      return;
    }

    const { coolTier, tacticalRisk, plausible, chooseAdvNow, spendPoolNow, triggerId } = options ?? {};
    const combat = game.combat;
    // Far-fetched stunts get no flavor bonus and backfire on a failure. Macros that say nothing are plausible.
    const farFetched = plausible === false;

    try {
      const withAdvantage = reserve(chooseAdvNow && !farFetched, () => advantageAvailable(combat, actor));
      const withPool = reserve(spendPoolNow, () => poolAvailable(combat, actor));

      const ctx = await this.adapter.buildContext({ actor, target, options });
      ctx.tacticalRisk = !!tacticalRisk;
      ctx.farFetched = farFetched;
      if (triggerId && target) {
        ctx.trigger = (target.getFlag(MODULE_ID, FLAGS.TRIGGERS) ?? []).find(t => t.id === triggerId) ?? null;
      }
      await this.adapter.applyPreRollAdjustments(ctx, { coolTier: farFetched ? 0 : coolTier, chooseAdvNow: withAdvantage });

      const result = await this.adapter.roll(ctx);
      if (!result) return; // cancelled, or the adapter already said what went wrong

      const advUsed = withAdvantage && await useAdvantage(combat, actor);
      const poolSpent = withPool && await usePoolToken(combat, actor);

      let degree = await this.adapter.degreeOfSuccess(result, ctx);
      if (poolSpent) degree = clampDegree(degree, 1);

      const applied = await this.adapter.applyOutcome({ actor, target, ctx, degree });
      // Weaknesses can bump the degree further
      await this.postChat({ actor, target, ctx, result, applied, degree: applied?.degree ?? degree, poolSpent, advUsed });
    } catch (e) {
      console.error("CCS: rollStunt failed", e);
      ui.notifications?.error(game.i18n.localize("CCS.Notify.RollFailed"));
    }
  }

  async postChat({ actor, target, ctx, result, applied, degree, poolSpent, advUsed }) {
    // PF2e posts its own roll card; the 5e roll is only shown here
    const showRoll = !isPF2();
    const content = await renderTemplateCompat(`modules/${MODULE_ID}/templates/chat-card.hbs`, {
      ...buildChatCardData({ degree, ctx, applied, poolSpent, advUsed }),
      actorName: actor.name,
      targetName: target?.name ?? null,
      showRoll,
      total: result.total,
      formula: result.formula,
      rollTooltip: showRoll ? ((await result.roll?.getTooltip?.()) ?? null) : null,
    });
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content,
      ...(showRoll && result.roll && { rolls: [result.roll, ...(result.extraRolls ?? [])] }),
    });
  }
}
