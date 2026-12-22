// PF2e strike rolling: every stunt is rolled as a Strike, with modifiers that turn it into the declared roll

import { MODULE_ID } from "../../constants.js";
import { extractKeptD20 } from "../../dice.js";
import { selectStrike, buildStuntModifiers, getSkillModifier, getStrikeAttackModifier } from "../../logic.js";
import { getSpellAttackModPF2 } from "./dc.js";

/**
 * PF2e takes no "skip dialog" option for strikes. It follows the user's own PF2e preference, and holding
 * Shift reverses that. So to skip the dialog for a user who normally sees it, roll with a Shift-click.
 */
function skipDialogEvent() {
  const skip = !game.user?.isGM && game.settings.get(MODULE_ID, "skipPlayerDialog");
  if (!skip || game.user.settings?.showCheckDialogs === false) return null;
  return new MouseEvent("click", { shiftKey: true });
}

function toPF2eModifiers(descriptors) {
  const Mod = game.pf2e?.Modifier ?? game.pf2e?.modifiers?.Modifier;
  return Mod ? descriptors.map(d => new Mod(d)) : [];
}

export async function rollAsStrike(ctx) {
  const { actor, target } = ctx;
  if (!actor || !target) {
    ui.notifications?.warn(game.i18n.localize("CCS.Notify.PF2eNoActorTarget"));
    return null;
  }

  const rollKey = String(ctx.rollKey || "").toLowerCase();
  const isAttack = String(ctx.rollKind || "").toLowerCase() === "attack";

  const strikes = actor.system?.actions ?? actor.system?.strikes ?? [];
  const { strike, isSpellAttack } = selectStrike(Array.isArray(strikes) ? strikes : [], ctx.rollKind, ctx.rollKey);
  const attackFn = strike?.attack ?? strike?.variants?.[0]?.roll;
  if (typeof attackFn !== "function") {
    ui.notifications?.warn(game.i18n.localize("CCS.Notify.PF2eNoStrikeRoll"));
    return null;
  }

  if (isSpellAttack) {
    ctx.rollLabel = game.i18n.localize("CCS.UI.SpellAttack");
  } else if (isAttack) {
    ctx.rollLabel = strike.label ?? strike.item?.name ?? ctx.rollLabel ?? "Strike";
    ctx.rollKey = strike.slug ?? ctx.rollKey; // the dialog may have sent an item id
    // Weaknesses can match on the weapon's traits as well as the traits declared for the stunt
    ctx.traits = [...(ctx.traits ?? []), ...(strike.item?.system?.traits?.value ?? [])];
  }

  // PF2e resolves the Strike against AC, so a skill stunt is adjusted by the difference between AC and
  // the defense it really targets. A target without an AC (some hazards) is checked against ctx.dc directly.
  const targetAC = Number(target.system?.attributes?.ac?.value ?? target.attributes?.ac?.value) || null;
  ctx._dcStrike = targetAC;

  const modifiers = toPF2eModifiers(buildStuntModifiers({
    skillMod: getSkillModifier(actor, rollKey, ctx.stat),
    currentAttack: getStrikeAttackModifier(strike),
    spellAttackMod: isSpellAttack ? getSpellAttackModPF2(actor) : null,
    rollKind: ctx.rollKind, rollKey, isSpellAttack,
    coolBonus: ctx.coolBonus, tacticalRisk: ctx.tacticalRisk, challengeAdj: ctx.challengeAdj,
    targetAC, mappedDC: Number.isFinite(ctx.dc) ? ctx.dc : null,
  }));

  const event = skipDialogEvent();
  const r = await attackFn({
    createMessage: true,
    ...(event && { event }),
    ...(ctx.rollTwice === "keep-higher" && { rollTwice: "keep-higher" }),
    ...(modifiers.length && { modifiers }),
  });
  if (!r) return null; // roll was cancelled or failed

  return {
    total: r.total ?? r.roll?.total ?? 0,
    formula: r.formula ?? r.roll?.formula ?? "d20",
    roll: r.roll ?? r,
    _ccsD20: extractKeptD20(r) ?? undefined,
    degree: r.degreeOfSuccess ?? null, // PF2e's own result, includes situational AC and adjustments
  };
}
