import { MODULE_ID, FLAGS, DEFAULT_POOL, MAX_POOL_SIZE } from "../constants.js";
import { resizePool } from "../logic.js";
import { refillPool } from "../pool.js";
import { openSimpleDialogV2 } from "./dialogs.js";

let openDialog = null;

export function openPoolConfig() {
  if (openDialog?.rendered) openDialog.close(); // Only one at a time
  openDialog = null;

  if (!game.user?.isGM) return;
  const combat = game.combat;
  if (!combat) return ui.notifications?.warn(game.i18n.localize("CCS.Notify.NoCombat"));

  // Read again whenever it is needed: players can spend tokens while this dialog is open
  const readPool = () => combat.getFlag(MODULE_ID, FLAGS.POOL) ?? DEFAULT_POOL;
  const stillFighting = () => {
    if (game.combats.get(combat.id)) return true;
    ui.notifications?.warn(game.i18n.localize("CCS.Notify.NoCombat")); // ended while the dialog was open
    return false;
  };

  const save = async () => {
    if (!stillFighting()) return;
    const field = (name) => dlg.element.querySelector(`[name="${name}"]`);
    const pool = resizePool(readPool(), { enabled: field("enabled").checked, size: field("size").value });
    await combat.setFlag(MODULE_ID, FLAGS.POOL, pool);
    ui.notifications?.info(pool.enabled
      ? game.i18n.format("CCS.Notify.PoolEnabled", pool)
      : game.i18n.localize("CCS.Notify.PoolDisabled"));
  };
  const secondWind = async () => {
    if (!stillFighting()) return;
    await refillPool(combat);
    // Tell the players too, unless they do not know about the pool yet
    if (readPool().enabled) await ChatMessage.create({ content: game.i18n.localize("CCS.UI.SecondWindMessage") });
    else ui.notifications?.info(game.i18n.localize("CCS.Notify.PoolReset"));
  };

  const t = (key) => game.i18n.localize(key);
  const pool = readPool();
  const dlg = openSimpleDialogV2({
    title: t("CCS.UI.CinematicPool"),
    content: `
      <div class="form-group"><label for="ccs-pool-enabled">${t("CCS.UI.Enabled")}</label>
        <input type="checkbox" id="ccs-pool-enabled" name="enabled" ${pool.enabled ? "checked" : ""}/>
      </div>
      <div class="form-group"><label for="ccs-pool-size">${t("CCS.UI.PoolSize")}</label>
        <input type="number" id="ccs-pool-size" name="size" value="${pool.size}" min="1" max="${MAX_POOL_SIZE}"/>
      </div>
      <p>${game.i18n.format("CCS.UI.PoolRemaining", pool)}</p>
      <p>${t("CCS.UI.PoolDescription")}</p>
      <p>${t("CCS.UI.SecondWindDescription")}</p>
    `,
    buttons: [
      { action: "save", label: t("CCS.UI.Save"), default: true, callback: save },
      { action: "secondWind", label: t("CCS.UI.SecondWind"), callback: secondWind },
      { action: "cancel", label: t("CCS.UI.Close") },
    ],
  });
  openDialog = dlg;
}
