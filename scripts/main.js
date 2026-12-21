import { CCF } from "./core.js";
import { registerUI } from "./ui/hooks.js";
import { registerAllSettings } from "./settings.js";
import { PF2eAdapter } from "./adapters/pf2e/adapter.js";
import { DnD5eAdapter } from "./adapters/dnd5e.js";
import { registerSocket } from "./socket.js";
import { MODULE_ID, FLAGS, DEFAULT_POOL } from "./constants.js";

Hooks.once("init", () => {
  game.ccf = new CCF();
  registerAllSettings();
  registerUI();
});

Hooks.once("ready", () => {
  registerSocket();
  const sys = game.system?.id;
  if (sys === "pf2e") game.ccf.setAdapter(new PF2eAdapter());
  else if (sys === "dnd5e") game.ccf.setAdapter(new DnD5eAdapter());
  else ui.notifications?.warn(game.i18n.localize("CCS.Notify.UnsupportedSystem"));
});

Hooks.on("createCombat", async (combat) => {
  // Runs on every client; only one GM should initialize the flags
  if (game.users.activeGM?.id !== game.user.id) return;
  try {
    await Promise.all([
      combat.setFlag(MODULE_ID, FLAGS.POOL, { ...DEFAULT_POOL }),
      combat.setFlag(MODULE_ID, FLAGS.POOL_USAGE, {}),
      combat.setFlag(MODULE_ID, FLAGS.ADV_USAGE, {}),
    ]);
  } catch (e) {
    console.warn("CCS: Failed to initialize combat flags", e);
  }
});
