// Shared dialog helpers used by stunt, rider, and pool dialogs

export function openSimpleDialogV2({ title, content, buttons = [] }) {
  const D2 = foundry?.applications?.api?.DialogV2;
  if (!D2) return null;

  const btns = (buttons || [])
    .filter(b => b && b.action && b.label)
    .map(b => ({
      action: b.action,
      label:  b.label,
      default: !!b.default,
      callback: typeof b.callback === "function" ? b.callback : undefined
    }));

  if (btns.length === 0) {
    btns.push({ action: "ok", label: "OK", default: true });
  }

  const dlg = new D2({
    window: { title, resizable: false },
    position: { width: 420 },
    content,
    buttons: btns,
  });
  dlg.render(true);
  try { setTimeout(() => { const el = dlg?.element?.querySelector?.('[data-action="roll"],[data-button="roll"],button.primary,button.default'); el?.focus?.(); }, 10); } catch(_) {}
  return dlg;
}

const RIDER_PRESETS = {
  success: ["off-guard", "prone", "frightened:1", "dazzled", "clumsy:1", "enfeebled:1", "stupefied:1", "slowed:1", "grabbed", "drop-item"],
  failure: ["prone", "off-guard", "frightened:1", "clumsy:1", "enfeebled:1", "stunned:1", "drop-item"],
};

/** Ask for a rider. Resolves to its entry string, or null for the default. */
export function chooseRiderDialog(kind = "success") {
  return new Promise(resolve => {
    const options = RIDER_PRESETS[kind]
      .map(r => `<option value="${r}">${r.replace(":", " ")}</option>`).join("");
    const content = `
      <p>${game.i18n.localize("CCS.UI.RiderPrompt")}</p>
      <select name="rider" style="width:100%">${options}</select>
      <input type="text" name="custom" placeholder="${game.i18n.localize("CCS.UI.RiderCustom")}" style="width:100%"/>
    `;
    let dlg = null;
    const read = (name) => dlg?.element?.querySelector?.(`[name="${name}"]`)?.value?.trim();
    dlg = openSimpleDialogV2({
      title: game.i18n.format("CCS.UI.ChooseRider", { kind }),
      content,
      buttons: [
        {
          action: "ok", label: game.i18n.localize("CCS.UI.Apply"), default: true,
          callback: () => resolve(read("custom") || read("rider") || null),
        },
        { action: "cancel", label: game.i18n.localize("CCS.UI.Cancel"), callback: () => resolve(null) },
      ],
    });
    // Closing the window (X or Escape) must also resolve, or the stunt never finishes
    if (dlg) dlg.addEventListener("close", () => resolve(null), { once: true });
    else resolve(null);
  });
}
