// Shared dialog helpers used by the stunt, rider, and pool dialogs

/**
 * Open a DialogV2.
 * `onRender` receives the root element: rendering is asynchronous, so dlg.element does not exist
 * yet when this function returns.
 */
export function openSimpleDialogV2({ title, content, buttons, onRender, onClose }) {
  const dlg = new foundry.applications.api.DialogV2({
    window: { title, resizable: false },
    position: { width: 420 },
    content,
    buttons,
  });
  if (onClose) dlg.addEventListener("close", onClose, { once: true });
  Promise.resolve(dlg.render(true))
    .then(() => { if (dlg.element) onRender?.(dlg.element); })
    .catch(e => console.error("CCS: Dialog failed to render", e));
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
      <p>${game.i18n.localize(kind === "failure" ? "CCS.UI.RiderPromptSelf" : "CCS.UI.RiderPromptTarget")}</p>
      <select name="rider" aria-label="${game.i18n.localize("CCS.UI.Rider")}">${options}</select>
      <input type="text" name="custom" placeholder="${game.i18n.localize("CCS.UI.RiderCustom")}"/>
    `;
    const dlg = openSimpleDialogV2({
      title: game.i18n.localize("CCS.UI.ChooseRider"),
      content: `<div class="ccs-rider">${content}</div>`,
      buttons: [
        {
          action: "ok", label: game.i18n.localize("CCS.UI.Apply"), default: true,
          callback: () => {
            const read = (name) => dlg.element?.querySelector(`[name="${name}"]`)?.value.trim();
            resolve(read("custom") || read("rider") || null);
          },
        },
        {
          action: "default", callback: () => resolve(null),
          label: game.i18n.format("CCS.UI.UseDefaultRider", { rider: RIDER_PRESETS[kind][0] }),
        },
      ],
      // Closing the window (X or Escape) must also resolve, or the stunt never finishes
      onClose: () => resolve(null),
    });
  });
}
