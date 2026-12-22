import { FormApplicationV1, toElement } from "../compat.js";

const EDITABLE_FIELDS = new Set([
  "label", "trigger.kind", "trigger.key", "trigger.trait", "effect.type", "effect.value",
]);

/** Base window for editing a list of weaknesses. Every change is saved straight away. */
export class WeaknessListApp extends FormApplicationV1 {
  /** Subclasses return an editable copy of the list. */
  loadList() { throw new Error("not implemented"); }
  /** Subclasses store the list. */
  async saveList(_list) { throw new Error("not implemented"); }

  /** Run a handler when an element with this data-action is clicked. */
  onAction(html, action, handler) {
    toElement(html).querySelectorAll(`[data-action="${action}"]`)
      .forEach(el => el.addEventListener("click", () => handler(el.dataset.id)));
  }

  activateListeners(html) {
    super.activateListeners(html);
    this.onAction(html, "delete", (id) => this.deleteEntry(id));
    toElement(html).querySelectorAll("[data-field]")
      .forEach(el => el.addEventListener("change", () => this.editField(el.dataset.id, el.dataset.field, el.value)));
  }

  async addEntry(label) {
    await this.saveList([...this.loadList(), {
      id: foundry.utils.randomID(),
      label,
      trigger: { kind: "attack", key: "" },
      effect: { type: "apply-condition", value: "dazzled" },
      enabled: true,
    }]);
    this.render(true);
  }

  async deleteEntry(id) {
    await this.saveList(this.loadList().filter(w => w.id !== id));
    this.render(true);
  }

  async editField(id, path, value) {
    if (!EDITABLE_FIELDS.has(path)) return;
    const list = this.loadList();
    const entry = list.find(w => w.id === id);
    if (!entry) return;
    foundry.utils.setProperty(entry, path, value);
    await this.saveList(list);
  }
}
