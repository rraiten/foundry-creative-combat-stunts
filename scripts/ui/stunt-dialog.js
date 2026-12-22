import { MODULE_ID, FLAGS } from "../constants.js";
import { getSpellAttackModPF2 } from "../adapters/pf2e/dc.js";
import { getAttackChoices5e, skillLabel5e } from "../adapters/dnd5e.js";
import { getSystemId, isPF2, renderTemplateCompat } from "../compat.js";
import { openSimpleDialogV2 } from "./dialogs.js";
import { buildStuntConfig } from "../logic.js";
import { canUseOncePerCombat, checkPoolSpend } from "../pool.js";

let openDialog = null;

const currentTarget = () => Array.from(game.user?.targets ?? [])[0]?.actor ?? null;

const titleCase = (s) => s.replace(/(^|\s)\p{L}/gu, m => m.toUpperCase());

export function getSkillChoices(actor, sysId) {
  const skills = (sysId === "dnd5e" ? null : actor?.skills) ?? actor?.system?.skills ?? {};
  const systemLabel = (key) => (sysId === "dnd5e" ? skillLabel5e(key) : null);
  return Object.entries(skills).map(([key, val]) => ({
    value: key,
    label: String(val?.label ?? val?.name ?? systemLabel(key) ?? titleCase(key)),
  })).sort((a, b) => a.label.localeCompare(b.label));
}

export function getStrikeChoicesPF2(actor) {
  const raw = actor.system?.actions ?? actor.system?.strikes ?? [];
  const seen = new Set();
  // Weapons that are not in hand are listed by PF2e too, marked as not ready
  const strikes = (Array.isArray(raw) ? raw : []).filter(s => s?.ready !== false).map(s => {
    // Two weapons can share a slug (a plain and a runed longsword); tell the second apart by its id
    const keys = [s?.slug, s?.item?.slug, s?.item?.id, s?.label, s?.item?.name]
      .filter(Boolean).map(k => String(k).toLowerCase());
    const value = keys.find(k => !seen.has(k)) ?? keys[0] ?? "";
    keys.forEach(k => seen.add(k));
    return { value, label: s?.label ?? s?.item?.name ?? "Strike" };
  });
  if (Number.isFinite(getSpellAttackModPF2(actor))) {
    strikes.unshift({ value: "__spell_attack__", label: game.i18n.localize("CCS.UI.SpellAttack") });
  }
  return strikes;
}

function targetText(target) {
  if (target) return target.name;
  return game.i18n.localize(isPF2() ? "CCS.UI.NoTargetPF2e" : "CCS.UI.NoTarget5e");
}

function buildDialogData(actor, target) {
  const sys = getSystemId();
  const combat = game.combat;
  const pool = combat?.getFlag(MODULE_ID, FLAGS.POOL);
  const strikes = isPF2() ? getStrikeChoicesPF2(actor) : getAttackChoices5e(actor);

  const rollSources = [{ value: "skill", label: game.i18n.localize("CCS.UI.Skill") }];
  if (strikes.length) rollSources.push({ value: "attack", label: game.i18n.localize("CCS.UI.AttackStrike") });

  return {
    isPF2: isPF2(),
    targetText: targetText(target),
    showAdvantage: isPF2() && !!combat && game.settings.get(MODULE_ID, "pf2eAdvantageOnce"),
    canUseAdvantage: canUseOncePerCombat(combat, actor.id, FLAGS.ADV_USAGE),
    poolEnabled: !!pool?.enabled,
    canSpendPool: checkPoolSpend(combat, actor.id).ok,
    poolSize: pool?.size ?? 0,
    poolRemaining: pool?.remaining ?? 0,
    triggers: (isPF2() && target?.getFlag(MODULE_ID, FLAGS.TRIGGERS)) || [],
    skills: getSkillChoices(actor, sys),
    strikes, rollSources,
  };
}

/** Turn the rendered form into the options that rollStunt takes. */
export function readStuntForm(root) {
  const value = (name) => root.querySelector(`[name="${name}"]`)?.value;
  const checked = (name) => !!root.querySelector(`[name="${name}"]`)?.checked;
  return {
    ...buildStuntConfig({
      coolStr: value("cool"),
      rollKindStr: value("rollKind"),
      strikeKey: value("strikeKey"),
      rollKey: value("rollKey"),
      risk: checked("risk"),
      plausible: checked("plausible"),
      challengeAdj: value("challengeAdj"),
      advNow: checked("advNow"),
      spendPool: checked("spendPool"),
      triggerId: value("trigger"),
    }),
    traits: (value("traits") ?? "").split(",").map(t => t.trim().toLowerCase()).filter(Boolean),
  };
}

/** Show only the rows that apply to the current choices. */
export function wireRowVisibility(root) {
  const plausible = root.querySelector('[name="plausible"]');
  const cool = root.querySelector('[name="cool"]');
  const rollKind = root.querySelector('[name="rollKind"]');
  const show = (selector, visible) => {
    const row = root.querySelector(selector);
    if (row) row.style.display = visible ? "" : "none";
  };
  const update = () => {
    cool.disabled = !plausible.checked;
    show(".ccs-row-far-fetched", !plausible.checked);
    show(".ccs-row-advantage", plausible.checked && cool.value === "full");
    show(".ccs-row-skill", rollKind.value === "skill");
    show(".ccs-row-attack", rollKind.value === "attack");
  };
  for (const el of [plausible, cool, rollKind]) el.addEventListener("change", update);
  update();
}

export async function openStuntDialog({ token, actor } = {}) {
  if (openDialog?.rendered) openDialog.close(); // Only one at a time
  openDialog = null;

  token ??= globalThis.canvas?.tokens?.controlled?.[0] ?? null;
  actor ??= token?.actor ?? game.user?.character ?? null;
  if (!actor) return ui.notifications?.warn(game.i18n.localize("CCS.Notify.NoActor"));

  const content = await renderTemplateCompat(
    `modules/${MODULE_ID}/templates/stunt-dialog.hbs`, buildDialogData(actor, currentTarget()));

  const onTarget = (user) => {
    const el = dlg.element?.querySelector(".ccs-target-name");
    if (el && user?.id === game.user.id) el.textContent = targetText(currentTarget());
  };

  const dlg = openSimpleDialogV2({
    title: game.i18n.localize("CCS.UI.CreativeStunt"),
    content,
    buttons: [
      {
        action: "roll", label: game.i18n.localize("CCS.UI.Roll"), default: true,
        callback: () => {
          // Not awaited, so the dialog closes at once. The target is read now because PF2e
          // also rolls against whatever is targeted at this moment.
          game.ccf.rollStunt({ actor, target: currentTarget(), options: readStuntForm(dlg.element) });
        },
      },
      { action: "cancel", label: game.i18n.localize("CCS.UI.Cancel") },
    ],
    onRender: (root) => {
      wireRowVisibility(root);
      root.querySelector('[data-action="roll"]')?.focus();
    },
    onClose: () => Hooks.off("targetToken", hookId),
  });
  const hookId = Hooks.on("targetToken", onTarget);
  openDialog = dlg;
}
