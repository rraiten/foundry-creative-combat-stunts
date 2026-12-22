import { MODULE_ID } from "../constants.js";
import { toElement } from "../compat.js";
import { openStuntDialog } from "./stunt-dialog.js";
import { registerActorSheetButton } from "../weakness/actor-ui.js";
import { openPoolConfig } from "./pool-dialog.js";

export function registerUI() {
  registerActorSheetButton();
  // The chat hook was renamed in v13
  Hooks.on(Number(game.release?.generation) >= 13 ? "renderChatMessageHTML" : "renderChatMessage", onRenderChatMessage);
  Hooks.on("renderCombatTracker", addPoolButton);
  Hooks.on("renderTokenHUD", addTokenHudButton);
  Hooks.on("renderDialog", (_app, html) => hideStuntShims(html, "li"));
  Hooks.on("renderApplication", (app, html) => {
    if (/Statistic|Check|Attack|Dialog/i.test(app?.constructor?.name ?? "")) hideStuntShims(html, "li");
  });

  Hooks.once("ready", () => {
    const mod = game.modules.get(MODULE_ID);
    if (mod) mod.api = { openStuntDialog, openPoolConfig };
  });
}

/**
 * Remove the modifiers that turn a Strike into a skill roll from players' view.
 * They are bookkeeping, and give away the target's defenses.
 */
export function hideStuntShims(html, selector) {
  if (game.user?.isGM) return;
  for (const el of toElement(html)?.querySelectorAll?.(selector) ?? []) {
    if (/stunt \((skill|defense map)/i.test(el.textContent ?? "")) el.remove();
  }
}

/** Fill in DCs for the GM; players keep the "??" from the template. */
export function onRenderChatMessage(_message, html) {
  for (const el of toElement(html)?.querySelectorAll?.(".ccs-card .ccs-dc") ?? []) {
    if (game.user?.isGM) el.textContent = el.dataset.dc;
    else delete el.dataset.dc;
  }
  hideStuntShims(html, ".dice-tooltip li, .dice-modifiers li");
}

function boltButton(tag, className) {
  const el = document.createElement(tag);
  el.className = className;
  el.innerHTML = '<i class="fas fa-bolt"></i>';
  return el;
}

/** Combat tracker button. Only the GM can change the pool. */
export function addPoolButton(_app, html) {
  const root = toElement(html);
  if (!root?.querySelectorAll) return;
  root.querySelectorAll(".ccs-pool-button").forEach(el => el.remove());
  if (!game.combat || !game.user?.isGM) return;

  const btn = boltButton("button", "ccs-pool-button");
  btn.type = "button";
  btn.append(` ${game.i18n.localize("CCS.UI.CinematicPool")}`);
  btn.addEventListener("click", () => openPoolConfig());
  (root.querySelector(".directory-footer, .sidebar-tab .footer") ?? root).append(btn);
}

export function addTokenHudButton(app, html) {
  const root = toElement(html);
  const token = app?.object;
  if (!root?.querySelectorAll || !token?.document) return;
  root.querySelectorAll(".control-icon.ccs").forEach(el => el.remove());

  const btn = boltButton("div", "control-icon ccs");
  btn.title = game.i18n.localize("CCS.UI.TokenHUDTooltip");
  btn.addEventListener("click", () => openStuntDialog({ token }));
  (Array.from(root.querySelectorAll(".col")).at(-1) ?? root).append(btn);
}
