import { getWeaknessTemplates, setWeaknessTemplates } from "./logic.js";
import { MODULE_ID } from "../constants.js";
import { WeaknessListApp } from "./list-app.js";

export class CCSWeaknessTemplatesManager extends WeaknessListApp {
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "ccs-weakness-templates-manager",
      title: game.i18n.localize("CCS.UI.WeaknessTemplatesTitle"),
      template: `modules/${MODULE_ID}/templates/weakness-templates-manager.hbs`,
      width: 600,
      height: "auto",
    });
  }

  loadList() { return getWeaknessTemplates(); }
  async saveList(list) { await setWeaknessTemplates(list); }

  async getData() { return { templates: this.loadList() }; }

  activateListeners(html) {
    super.activateListeners(html);
    this.onAction(html, "add", () => this.addEntry(game.i18n.localize("CCS.UI.NewTemplate")));
  }
}
