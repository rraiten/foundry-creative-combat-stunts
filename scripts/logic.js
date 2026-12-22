// Pure logic functions — zero FoundryVTT dependencies, fully testable.
import { DEFAULT_POOL, DEGREE_KEYS, MAX_POOL_SIZE, SHORT_TO_LABEL } from "./constants.js";

/**
 * Parse a cool tier value (string or number) into a numeric tier (0, 1, 2).
 */
export function parseCoolTier(value) {
  if (value === "full") return 2;
  if (value === "light") return 1;
  return Math.min(2, Math.max(0, Math.trunc(Number(value)) || 0));
}

/**
 * PF2e degree of success calculation.
 * Rules: >=dc+10 = crit success, >=dc = success, <=dc-10 = crit fail, else fail.
 * Nat 20 bumps +1 (capped at 3), nat 1 bumps -1 (floored at 0).
 */
export function computeDegree(total, dc, d20) {
  let degree = (total >= dc + 10) ? 3
             : (total >= dc)      ? 2
             : (total <= dc - 10) ? 0
             : 1;
  if (d20 === 20) degree = Math.min(3, degree + 1);
  else if (d20 === 1) degree = Math.max(0, degree - 1);
  return degree;
}

/**
 * 5e degree of success (simple): nat1=0, nat20=3, >=dc=2, else 1.
 */
export function compute5eDegree(total, dc, nat) {
  if (nat === 1) return 0;
  if (nat === 20) return 3;
  return total >= dc ? 2 : 1;
}

/** A failed stunt hits the roller if it was risky or far-fetched. */
export const backfires = (ctx, degree) => degree < 2 && !!(ctx?.tacticalRisk || ctx?.farFetched);

/**
 * Clamp a degree after applying a bump (+/-), keeping it in [0, 3].
 */
export function clampDegree(degree, bump) {
  return Math.min(3, Math.max(0, degree + bump));
}

/**
 * Build stunt roll options from raw form values.
 */
export function buildStuntConfig({ coolStr, rollKindStr, strikeKey, rollKey, risk, plausible, challengeAdj, advNow, spendPool, triggerId }) {
  const coolTier = parseCoolTier(coolStr);
  const rollKind = (rollKindStr || "skill").toLowerCase();
  return {
    rollKind,
    rollKey: ((rollKind === "attack" ? strikeKey : rollKey || "acr") || "").toLowerCase(),
    coolTier,
    tacticalRisk: !!risk,
    plausible: !!plausible,
    chooseAdvNow: !!advNow && coolTier === 2, // Advantage replaces the So Cool bonus
    spendPoolNow: !!spendPool,
    triggerId: triggerId || null,
    challengeAdj: Number(challengeAdj) || 0,
  };
}

/**
 * Validate whether a cinematic pool spend is allowed (no side effects).
 * The reason is a localization key.
 */
export function validatePoolSpend(pool, usage, actorId) {
  if (!pool?.enabled) return { ok: false, reason: "CCS.Pool.Disabled" };
  const remaining = Number(pool.remaining ?? 0);
  if (!Number.isFinite(remaining) || remaining <= 0) return { ok: false, reason: "CCS.Pool.Empty" };
  if (usage?.[actorId]) return { ok: false, reason: "CCS.Pool.AlreadyUsed" };
  return { ok: true, reason: null };
}

/**
 * Change the pool's settings while keeping count of the tokens already spent.
 */
export function resizePool(pool, { enabled, size }) {
  const newSize = Math.min(MAX_POOL_SIZE, Math.max(1, Math.trunc(Number(size)) || DEFAULT_POOL.size));
  const oldSize = Number(pool?.size) || newSize;
  const spent = Math.max(0, oldSize - Number(pool?.remaining ?? oldSize));
  return { enabled: !!enabled, size: newSize, remaining: Math.max(0, newSize - spent) };
}

/**
 * Normalize a PF2e skill key to its 3-letter short code.
 * Accepts both long names ("acrobatics") and short codes ("acr").
 */
export function normalizeSkillKey(k) {
  const v = String(k || "").toLowerCase();
  return shortSkillKey(v) ?? v;
}

/** The 3-letter code for either spelling of a skill, or undefined if it is not one. */
function shortSkillKey(k) {
  return Object.keys(SHORT_TO_LABEL).find(s => s === k || SHORT_TO_LABEL[s].toLowerCase() === k);
}

/**
 * Every spelling a PF2e skill may be stored under, preferred first.
 * Current PF2e keys skills by full slug ("athletics"); older versions used "ath".
 */
export function skillKeyVariants(k) {
  const raw = String(k ?? "").toLowerCase();
  const short = shortSkillKey(raw);
  return short ? [SHORT_TO_LABEL[short].toLowerCase(), short] : [raw];
}

/** True if two skill keys name the same skill, whichever spelling each uses. */
export function sameSkill(a, b) {
  return skillKeyVariants(a)[0] === skillKeyVariants(b)[0];
}

/** Look up a skill by any spelling of its key. */
export function findSkill(skills, key) {
  for (const k of [String(key ?? ""), ...skillKeyVariants(key)]) {
    if (skills?.[k]) return skills[k];
  }
  return null;
}

/** Weapons store their range as a number, NPC attacks as an object. */
function isRangedStrike(strike) {
  const range = strike?.item?.system?.range;
  return strike?.item?.isRanged ?? !!(range?.value ?? range?.increment ?? range?.max ?? (typeof range === "number" && range));
}

/**
 * Select a strike from the strikes array based on rollKind and rollKey.
 * Returns { strike, isSpellAttack }.
 */
export function selectStrike(strikes, rollKind, rollKey) {
  const norm = (s) => (s ?? "").toString().toLowerCase();
  const kind = (rollKind || "").toLowerCase();
  const key = norm(rollKey);

  let strike = null;
  let isSpellAttack = false;

  if (kind === "attack" && rollKey) {
    isSpellAttack = (key === "__spell_attack__");
    if (!isSpellAttack) {
      strike = strikes.find(s =>
        norm(s?.slug) === key ||
        norm(s?.item?.slug) === key ||
        norm(s?.item?.id) === key ||
        norm(s?.label) === key ||
        norm(s?.item?.name) === key
      ) || null;
    }
  }

  // fallback: unarmed → melee → first
  strike = strike ||
    strikes.find(s => s?.item?.system?.traits?.value?.includes?.("unarmed")) ||
    strikes.find(s => !isRangedStrike(s)) ||
    strikes[0] || null;

  return { strike, isSpellAttack };
}

/**
 * Build an array of stunt modifier descriptors (plain objects).
 * Each descriptor has { label, modifier, type }.
 * PF2e Modifier objects are instantiated by the caller (rolling.js).
 */
export function buildStuntModifiers({ skillMod, currentAttack, spellAttackMod, rollKind, rollKey, coolBonus, tacticalRisk, challengeAdj, targetAC, mappedDC, isSpellAttack }) {
  const mods = [];
  const kind = String(rollKind || "").toLowerCase();
  const isAttack = kind === "attack";

  // Spell attack shim
  if (isSpellAttack && Number.isFinite(spellAttackMod)) {
    const delta = spellAttackMod - (Number(currentAttack) || 0);
    if (delta) {
      mods.push({ label: "Stunt (spell attack→strike)", modifier: delta, type: "untyped" });
    }
  }

  // Skill→strike remap (only for skill-based stunts)
  if (!isAttack) {
    const delta = Number(skillMod || 0) - Number(currentAttack || 0);
    if (delta) {
      mods.push({ label: `Stunt (skill→strike: ${rollKey || "skill"})`, modifier: delta, type: "untyped" });
    }
  }

  // Cool bonus
  if (coolBonus) {
    mods.push({ label: "Stunt (cool)", modifier: Number(coolBonus) || 0, type: "circumstance" });
  }

  // Tactical risk: -2
  if (tacticalRisk) {
    mods.push({ label: "Stunt (risk)", modifier: -2, type: "untyped" });
  }

  // Challenge adjustment
  const challenge = Number(challengeAdj) || 0;
  if (challenge !== 0) {
    const tag = challenge > 0
      ? (challenge === 4 ? "major weakness" : "weakness")
      : (challenge === -4 ? "major resistance" : "resistance");
    mods.push({ label: `Stunt (challenge: ${tag})`, modifier: challenge, type: "untyped" });
  }

  // Defense map shim (skill stunts only). Without an AC there is nothing to map onto.
  if (!isAttack && Number.isFinite(mappedDC) && targetAC) {
    const dcAdj = targetAC - mappedDC;
    if (dcAdj) {
      mods.push({ label: `Stunt (defense map ${mappedDC}→AC ${targetAC})`, modifier: dcAdj, type: "untyped" });
    }
  }

  return mods;
}

/**
 * Normalize an applied effect value to display text.
 */
export function effectToText(v) {
  if (Array.isArray(v)) return v.filter(Boolean).join(", ");
  return (v ?? "").toString().trim();
}

const signed = (n) => (n > 0 ? `+${n}` : `${n}`);

/**
 * Build the data object for the chat card template (pure data transformation).
 */
export function buildChatCardData({ degree, ctx, applied, poolSpent, advUsed }) {
  const isAttack = String(ctx?.rollKind ?? "").toLowerCase() === "attack";
  const isCritical = degree === 0 || degree === 3;
  const appliedTargetText = effectToText(applied?.targetEffect) || null;
  const appliedSelfText = effectToText(applied?.selfEffect) || null;
  const cool = Number(ctx?.coolBonus) || 0;
  const challenge = Number(ctx?.challengeAdj) || 0;

  return {
    actionName: ctx?.rollLabel ?? (ctx?.rollKey ? String(ctx.rollKey).toUpperCase() : "Skill"),
    dc: isAttack ? (ctx?._dcStrike ?? ctx?.dc) : ctx?.dc,
    degreeKey: DEGREE_KEYS[degree] ?? null,
    coolText: ctx?.flavorText ?? (cool ? signed(cool) : null),
    challengeText: challenge ? signed(challenge) : null,
    tacticalRisk: !!ctx?.tacticalRisk,
    farFetched: !!ctx?.farFetched,
    triggerLabel: ctx?.trigger?.label || null,
    poolSpent: !!poolSpent,
    advantageUsed: !!advUsed && ctx?.rollTwice === "keep-higher",
    appliedTargetText, appliedSelfText,
    drawCard: isCritical && (!!applied?.drawCard || !(appliedTargetText || appliedSelfText)),
  };
}

/**
 * Parse a condition entry string like "prone" or "frightened:2" or "drop-item".
 */
export function parseEntry(entry) {
  const t = (entry || "").trim();
  if (!t) return null;
  if (t === "drop-item") return { text: "drop-item" };
  const [slug, value] = t.split(":").map(s => s.trim());
  return { slug, value: Number(value) || null };
}

/**
 * Build a roll label from actor skill data (pure string lookup).
 * `systemLabel` is used when the actor's own data has no label for the skill.
 */
export function buildRollLabel(actor, rollKey, systemLabel = null) {
  const skill = findSkill(actor?.system?.skills ?? actor?.skills, rollKey);
  return skill?.label ?? skill?.name ?? systemLabel ?? SHORT_TO_LABEL[normalizeSkillKey(rollKey)] ?? "Skill";
}

/**
 * Extract skill modifier from actor data (pure numeric extraction).
 */
export function getSkillModifier(actor, rollKey, fallbackStat = null) {
  const skillObj = findSkill(actor?.system?.skills, rollKey) ?? findSkill(actor?.skills, rollKey);
  return Number(
    skillObj?.mod ?? skillObj?.check?.mod ?? skillObj?.totalModifier ?? skillObj?.value ??
    fallbackStat?.check?.mod ?? fallbackStat?.mod ?? 0
  );
}

/**
 * Extract strike attack modifier (pure numeric extraction).
 */
export function getStrikeAttackModifier(strike) {
  return Number(strike?.totalModifier ?? strike?.attack?.totalModifier ?? strike?.mod) || 0;
}

/**
 * Build trigger effect rules (pure data construction, no Foundry calls).
 * Returns { rules, conditionsToApply } where conditionsToApply is an array of
 * {slug, value} objects that need async applyCondition calls.
 */
export function buildTriggerRules(triggerEffect, degree, triggerLabel = "CCS Trigger") {
  const eff = triggerEffect || {};
  const rules = [];
  const conditionsToApply = [];

  const applyList = [...(Array.isArray(eff.apply) ? eff.apply : [])];
  if (degree === 3 && Array.isArray(eff.critApply)) applyList.push(...eff.critApply);

  for (const ap of applyList) {
    if (ap.type === "condition") {
      conditionsToApply.push({ slug: ap.value, value: ap.amount ?? null });
    } else if (ap.type === "off-guard" && ap.value) {
      conditionsToApply.push({ slug: "off-guard", value: null });
    } else if (ap.type === "acMod") {
      rules.push({ key: "FlatModifier", selector: "ac", type: ap.modType || "circumstance", value: ap.value ?? -2, label: triggerLabel });
    } else if (ap.type === "saveMods") {
      const v = Number(ap.value) || 0;
      const modType = ap.modType || "circumstance";
      for (const sel of ["fortitude", "reflex", "will"]) {
        rules.push({ key: "FlatModifier", selector: sel, type: modType, value: v, label: triggerLabel });
      }
    } else if (ap.type === "removeReaction") {
      rules.push({ key: "Note", selector: "all", text: `No reactions: ${ap.value}`, title: "CCS" });
    } else if (ap.type === "suppressResistance") {
      rules.push({ key: "Note", selector: "all", text: "Resistances suppressed (CCS)", title: "CCS" });
    } else if (ap.type === "note") {
      rules.push({ key: "Note", selector: "all", text: ap.value, title: "CCS" });
    }
  }

  return { rules, conditionsToApply, rounds: eff.durationRounds ?? 1 };
}

/**
 * Pure weakness effect application (degree bumps only, no async condition calls).
 * Returns { degree, degreeBumpTexts, conditionsToApply }.
 */
export function computeWeaknessEffects(weaknesses, degree) {
  const degreeBumpTexts = [];
  const conditionsToApply = [];
  let newDegree = degree;

  for (const w of weaknesses) {
    const eff = w.effect || {};
    if (eff.type === "degree-bump") {
      // The value is free text, and may be left over from another effect type
      const parsed = Number.parseInt(eff.value, 10);
      const bump = Number.isNaN(parsed) ? 1 : parsed;
      newDegree = clampDegree(newDegree ?? 1, bump);
      degreeBumpTexts.push(`Degree ${signed(bump)} (Actor Weakness)`);
    } else if (eff.type === "apply-condition") {
      const { slug, value = null } = parseEntry(String(eff.value ?? "")) ?? {};
      if (slug) conditionsToApply.push({ slug, value, text: `${slug}${value ? ` ${value}` : ""} (Actor Weakness)` });
    }
  }

  return { degree: newDegree, degreeBumpTexts, conditionsToApply };
}
