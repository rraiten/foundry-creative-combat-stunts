// A small stand-in for a running Foundry client, for tests of the code that talks to it.
// Templates are rendered with the real .hbs files and lang/en.json.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { vi } from "vitest";
import Handlebars from "handlebars";

const read = (path) => readFileSync(join(import.meta.dirname, "../..", path), "utf8");
export const lang = JSON.parse(read("lang/en.json"));

const localize = (key) => lang[key] ?? key;
const format = (key, data = {}) => localize(key).replace(/\{(\w+)\}/g, (_m, k) => data[k]);

Handlebars.registerHelper("localize", localize);
Handlebars.registerHelper("eq", (a, b) => a === b);

export const renderTemplate = async (path, data) =>
  Handlebars.compile(read(path.replace(/^modules\/creative-combat-stunts\//, "")))(data);

function setProperty(obj, path, value) {
  const keys = path.split(".");
  const last = keys.pop();
  keys.reduce((o, k) => (o[k] ??= {}), obj)[last] = value;
}

/** DialogV2 renders asynchronously: `element` does not exist until the render promise resolves. */
class DialogV2 extends EventTarget {
  static opened = [];
  constructor(options) { super(); this.options = options; this.rendered = false; DialogV2.opened.push(this); }
  async render() {
    await Promise.resolve();
    this.element = document.createElement("dialog");
    this.element.innerHTML = this.options.content
      + this.options.buttons.map(b => `<button data-action="${b.action}">${b.label}</button>`).join("");
    document.body.append(this.element);
    this.rendered = true;
    return this;
  }
  close() {
    this.rendered = false;
    this.element?.remove();
    this.dispatchEvent(new Event("close"));
  }
  async press(action) {
    const button = this.options.buttons.find(b => b.action === action);
    if (!button) throw new Error(`no button ${action}`);
    await button.callback?.();
    this.close();
  }
}

/** A document whose flags can be read and written. */
export function withFlags(flags = {}, extra = {}) {
  return {
    flags,
    getFlag: (_module, key) => flags[key],
    setFlag: vi.fn(async (_module, key, value) => { flags[key] = structuredClone(value); }),
    unsetFlag: vi.fn(async (_module, key) => { delete flags[key]; }),
    ...extra,
  };
}

export function installFoundry({ system = "pf2e", version = "7.9.1", isGM = true, combat = null, generation = 13 } = {}) {
  DialogV2.opened = [];
  const hooks = new Map();
  const add = (name, fn) => { const id = Symbol(name); hooks.set(id, { name, fn }); return id; };
  const settings = { pf2eAdvantageOnce: true, skipPlayerDialog: false, weaknessTemplates: [] };

  globalThis.Hooks = {
    on: vi.fn(add), once: vi.fn(add),
    off: vi.fn((_name, id) => hooks.delete(id)),
    call: (name, ...args) => Promise.all([...hooks.values()].filter(h => h.name === name).map(h => h.fn(...args))),
  };
  globalThis.foundry = {
    applications: { api: { DialogV2 }, handlebars: { renderTemplate } },
    utils: { randomID: () => Math.random().toString(36).slice(2), setProperty, mergeObject: (a, b) => ({ ...a, ...b }) },
  };
  globalThis.ui = { notifications: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } };
  globalThis.CONFIG = { statusEffects: [{ id: "prone" }, { id: "blinded" }] };
  // Every d4 comes up 3
  globalThis.Roll = class { constructor(f) { this.formula = f; } async evaluate() { this.total = 3; return this; } };
  globalThis.ChatMessage = { create: vi.fn(), getSpeaker: () => ({}) };
  const user = { id: isGM ? "gm" : "player", isGM, targets: new Set(), character: null };
  globalThis.game = {
    system: { id: system, version },
    release: { generation },
    user,
    users: { activeGM: { id: "gm" }, get: (id) => ({ id }) },
    combat,
    combats: { get: (id) => (combat?.id === id ? combat : undefined) },
    actors: { get: () => undefined },
    modules: new Map([["creative-combat-stunts", {}]]),
    socket: { emit: vi.fn(), on: vi.fn() },
    i18n: { localize, format },
    settings: {
      get: (_module, key) => settings[key],
      set: vi.fn(async (_module, key, value) => { settings[key] = value; }),
      register: vi.fn(), registerMenu: vi.fn(),
    },
    pf2e: { Modifier: class { constructor(d) { Object.assign(this, d); } } },
    time: { worldTime: 0 },
  };
  return { settings, dialogs: DialogV2.opened, hooks };
}

export function uninstallFoundry() {
  for (const k of ["Hooks", "foundry", "ui", "CONFIG", "ChatMessage", "Roll", "game", "fromUuid", "canvas"]) delete globalThis[k];
}

export const flush = () => new Promise(r => setTimeout(r));
export const target = (actor) => { game.user.targets = new Set(actor ? [{ actor }] : []); };
