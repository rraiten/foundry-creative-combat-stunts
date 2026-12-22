import { getActorWeaknesses, setActorWeaknesses, importTemplatesToActor, getWeaknessTemplates } from "./logic.js";
import { MODULE_ID } from "../constants.js";
import { toElement } from "../compat.js";
import { WeaknessListApp } from "./list-app.js";

export class CCSWeaknessManager extends WeaknessListApp {
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "ccs-weakness-manager",
      title: game.i18n.localize("CCS.UI.ActorWeaknessesTitle"),
      template: `modules/${MODULE_ID}/templates/weakness-manager.hbs`,
      width: 600,
      height: "auto",
    });
  }

  get actor() { return this.object; }

  loadList() { return getActorWeaknesses(this.actor); }
  async saveList(list) { await setActorWeaknesses(this.actor, list); }

  async getData() {
    return { weaknesses: this.loadList(), templates: getWeaknessTemplates() };
  }

  activateListeners(html) {
    super.activateListeners(html);
    const select = toElement(html).querySelector('select[name="templateId"]');
    this.onAction(html, "add-template", () => this.importTemplate(select?.value));
    this.onAction(html, "add-custom", () => this.addEntry(game.i18n.localize("CCS.UI.NewWeakness")));
    this.onAction(html, "toggle", (id) => this.toggleEntry(id));
  }

  async importTemplate(id) {
    if (!id) return;
    await importTemplatesToActor(this.actor, [id]);
    this.render(true);
  }

  async toggleEntry(id) {
    await this.saveList(this.loadList().map(w => (w.id === id ? { ...w, enabled: !w.enabled } : w)));
    this.render(true);
  }
}

export function registerActorSheetButton() {
  Hooks.on("renderActorSheet", addHeaderButtonV1);
  Hooks.on("getHeaderControlsApplicationV2", addHeaderControlV2);
}

// ApplicationV2 sheets (current D&D 5e): entry in the header's controls menu
export function addHeaderControlV2(app, controls) {
  const actor = app?.document;
  if (!game.user?.isGM || actor?.documentName !== "Actor") return;
  if (controls.some(c => c.action === "ccsWeaknesses")) return;
  const onClick = () => new CCSWeaknessManager(actor).render(true);
  if (app.options?.actions) app.options.actions.ccsWeaknesses = onClick;
  controls.push({ icon: "fas fa-bolt", label: "CCS.UI.ActorWeaknessesTitle", action: "ccsWeaknesses", onClick });
}

// Idempotent header button (prevents duplicates on re-render)
export function addHeaderButtonV1(sheet, html) {
  if (!game.user?.isGM) return;
  const app = toElement(html)?.closest?.(".app");
  const title = app?.querySelector(".window-header .window-title");
  if (!title) return;
  app.querySelectorAll(".ccs-weaknesses-btn").forEach(el => el.remove());

  const btn = document.createElement("a");
  btn.className = "ccs-weaknesses-btn";
  btn.title = game.i18n.localize("CCS.UI.ActorSheetTooltip");
  btn.innerHTML = '<i class="fas fa-bolt"></i> ';
  btn.append(game.i18n.localize("CCS.UI.ActorSheetButton"));
  btn.addEventListener("click", () => new CCSWeaknessManager(sheet.actor).render(true));
  title.after(btn);
}
