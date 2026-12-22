// A stand-in for Foundry with PF2e or D&D 5e, loaded in a real browser by browser.test.js.
//
// The two systems are imitated as their source works, not as our module expects them to work.
// systems.test.js checks that the behaviour marked [source] still holds; keep the two in step.
/* global Handlebars */

const wait = (ms) => new Promise(r => setTimeout(r, ms));

function withFlags(flags, extra) {
  return {
    flags, ...extra,
    getFlag: (_m, key) => flags[key],
    setFlag: async (_m, key, value) => { flags[key] = value; },
    unsetFlag: async (_m, key) => { delete flags[key]; },
  };
}

function append(tag, className, html) {
  const el = document.createElement(tag);
  el.className = className;
  el.innerHTML = html;
  document.body.append(el);
  return el;
}

class DialogV2 extends EventTarget {
  constructor(options) { super(); this.options = options; }
  async render() {
    await wait(10); // rendering is asynchronous: there is no element yet when render() returns
    const { window: { title }, content, buttons } = this.options;
    this.element = append("dialog", "application",
      `<form><h3>${title}</h3>${content}<footer>${buttons.map(b =>
        `<button type="button" data-action="${b.action}">${b.label}</button>`).join("")}</footer></form>`);
    this.element.setAttribute("open", "");
    for (const b of buttons) {
      this.element.querySelector(`[data-action="${b.action}"]`).onclick = async () => { await b.callback?.(); this.close(); };
    }
    this.rendered = true;
    return this;
  }
  close() {
    this.element?.remove();
    this.rendered = false;
    this.dispatchEvent(new Event("close"));
  }
}

function evaluated({ formula, bonus = 0, twice = false }) {
  const faces = twice ? [1, qa.d20] : [qa.d20];
  const best = Math.max(...faces);
  return {
    formula, total: best + bonus, getTooltip: async () => "",
    dice: [{ faces: 20, results: faces.map(result => ({ result, active: result === best })) }],
  };
}

async function postMessage(content) {
  const el = append("div", "chat-message", content);
  await Hooks.call("renderChatMessageHTML", {}, el);
}

/* PF2e */

/** [source] The user's preference decides, and Shift reverses it. */
const pf2eSkipsDialog = (event) => event?.shiftKey ? game.user.settings.showCheckDialogs : !game.user.settings.showCheckDialogs;

/** [source] check-modifiers-dialog.hbs: one .dialog-row per modifier, in an ApplicationV1 window. */
function pf2eRollDialog(modifiers) {
  const el = append("form", "pf2e-roll-dialog", modifiers.map(m =>
    `<div class="dialog-row"><span class="mod">${m.label}</span><span class="value">${m.modifier}</span></div>`).join("")
    + `<button type="button">Roll</button>`);
  Hooks.call("renderApplication", {}, [el]);
  return new Promise(resolve => { el.querySelector("button").onclick = () => { el.remove(); resolve(true); }; });
}

function pf2eStrike({ slug, label, totalModifier, range = null, ready = true }) {
  return {
    slug, label, totalModifier, ready,
    item: { isRanged: !!range, system: { range, traits: { value: [] } } },
    attack: async ({ event, modifiers = [], rollTwice } = {}) => {
      const [target] = [...game.user.targets].map(t => t.actor);
      // [source] a ranged attack beyond its range is refused
      if (range && target.distance > range) { ui.notifications.warn("out of range"); return null; }
      if (!pf2eSkipsDialog(event)) await pf2eRollDialog(modifiers);
      const bonus = modifiers.reduce((sum, m) => sum + m.modifier, totalModifier);
      const roll = evaluated({ formula: "1d20", bonus, twice: rollTwice === "keep-higher" });
      const ac = target.system.attributes.ac.value;
      const step = qa.d20 === 20 ? 1 : qa.d20 === 1 ? -1 : 0;
      const base = roll.total >= ac + 10 ? 3 : roll.total >= ac ? 2 : roll.total > ac - 10 ? 1 : 0;
      roll.degreeOfSuccess = Math.min(3, Math.max(0, base + step));
      // [source] the chat card lists modifiers as .tag
      await postMessage(`<div class="pf2e-check">${label} ${roll.total}
        ${modifiers.map(m => `<span class="tag">${m.label} ${m.modifier}</span>`).join("")}</div>`);
      return roll;
    },
  };
}

function pf2eConditions() {
  const condition = [];
  return {
    itemTypes: { condition },
    toggleCondition: async (slug) => { if (!condition.some(c => c.slug === slug)) condition.push({ slug, value: null }); },
    // [source] adds the value to a condition that is already there
    increaseCondition: async (slug, { value = 1 } = {}) => {
      const existing = condition.find(c => c.slug === slug);
      if (existing) existing.value += value;
      else condition.push({ slug, value });
    },
  };
}

/* D&D 5e */

/** [source] Opens a roll window unless told not to, and returns an array of rolls. */
const dnd5eRoll = (bonus) => async (config, dialog, message) => {
  if (dialog?.configure !== false) throw new Error("dnd5e would open its own roll window");
  if (message?.create !== false) throw new Error("dnd5e would post its own message");
  return [evaluated({ formula: `${config.advantage ? "2d20kh" : "1d20"} + ${bonus}`, bonus, twice: !!config.advantage })];
};

function dnd5eConditions() {
  const statuses = new Set();
  return {
    statuses,
    // [source] switches the status, unless `active` says which way
    toggleStatusEffect: async (id, { active } = {}) => {
      if (!CONFIG.statusEffects[id]) throw new Error(`unknown status ${id}`);
      if (active ?? !statuses.has(id)) statuses.add(id); else statuses.delete(id);
    },
  };
}

const ACTORS = {
  pf2e: () => ({
    hero: {
      ...pf2eConditions(), items: [],
      skills: { athletics: { label: "Athletics", mod: 12 } },
      system: {
        actions: [
          pf2eStrike({ slug: "shortbow", label: "Shortbow", totalModifier: 8, range: 60 }),
          pf2eStrike({ slug: "longsword", label: "Longsword", totalModifier: 9 }),
          pf2eStrike({ slug: "dagger", label: "Dagger", totalModifier: 9, ready: false }),
        ],
      },
    },
    foe: { ...pf2eConditions(), distance: 100, system: { attributes: { ac: { value: 20 } }, saves: { fortitude: { dc: 22 } } } },
  }),
  dnd5e: () => ({
    hero: {
      ...dnd5eConditions(), rollSkill: dnd5eRoll(5), system: { skills: { slt: {} } },
      items: [{ id: "Abc", name: "Dagger", system: { activities: { getByType: () => [{ rollAttack: dnd5eRoll(6) }] } } }],
    },
    foe: { ...dnd5eConditions(), system: { attributes: { ac: { value: 15 } } } },
  }),
};

window.startFoundry = async function startFoundry({ system, isGM = true, settings = {} }) {
  const lang = await (await fetch("/lang/en.json")).json();
  const localize = (key) => lang[key] ?? key;
  Handlebars.registerHelper("localize", localize);
  Handlebars.registerHelper("eq", (a, b) => a === b);

  const hooks = [];
  const on = (name, fn) => hooks.push({ name, fn });
  const notify = (message) => qa.notices.push(message);
  const user = { id: "me", isGM, targets: new Set(), settings: { showCheckDialogs: true } };
  const combat = withFlags({ cinematicPool: { enabled: true, size: 4, remaining: 4 } }, { id: "c" });
  const { hero, foe } = ACTORS[system]();

  Object.assign(window, {
    qa: {
      d20: 10, notices: [], combat, user,
      hero: withFlags({}, { id: "hero", name: "Ezren", isOwner: true, ...hero }),
      foe: withFlags({}, { id: "foe", name: "Ogre", isOwner: true, ...foe }),
    },
    Hooks: {
      on, once: on,
      off: (_name, id) => { if (hooks[id - 1]) hooks[id - 1] = { name: null }; },
      call: (name, ...args) => Promise.all(hooks.filter(h => h.name === name).map(h => h.fn(...args))),
    },
    foundry: {
      applications: {
        api: { DialogV2 },
        handlebars: {
          renderTemplate: async (path, data) => {
            const source = await (await fetch(path.replace("modules/creative-combat-stunts", ""))).text();
            return Handlebars.compile(source)(data);
          },
        },
      },
      utils: { randomID: () => crypto.randomUUID(), mergeObject: (a, b) => ({ ...a, ...b }) },
    },
    FormApplication: class {},
    ui: { notifications: { warn: notify, info: notify, error: notify } },
    // [source] dnd5e keeps statuses in an object, PF2e uses its own conditions
    CONFIG: { statusEffects: { prone: { id: "prone" } }, DND5E: { skills: { slt: { label: "Sleight of Hand" } } } },
    Roll: class { constructor(formula) { this.formula = formula; } async evaluate() { this.total = 2; return this; } },
    ChatMessage: { getSpeaker: () => ({}), create: async ({ content }) => postMessage(content) },
    game: {
      system: { id: system, version: "99.0.0" }, release: { generation: 14 },
      user, users: { activeGM: { id: "gm" }, get: () => user },
      combat, combats: new Map([["c", combat]]),
      modules: new Map([["creative-combat-stunts", {}]]),
      socket: { on() {}, emit() {} },
      i18n: { localize, format: (key, data = {}) => localize(key).replace(/\{(\w+)\}/g, (_m, k) => data[k]) },
      settings: { register() {}, registerMenu() {}, get: (_m, key) => ({ pf2eAdvantageOnce: true, ...settings })[key] },
      pf2e: { Modifier: class { constructor(data) { Object.assign(this, data); } } },
      time: { worldTime: 0 },
    },
  });

  // Load the module the way Foundry does
  const { esmodules } = await (await fetch("/module.json")).json();
  for (const path of esmodules) await import(`/${path}`);
  await Hooks.call("init");
  await Hooks.call("ready");
  user.targets.add({ actor: qa.foe });
};
