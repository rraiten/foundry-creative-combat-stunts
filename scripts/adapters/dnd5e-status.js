/** Apply a D&D 5e condition directly. Returns false if it could not be applied. */
export async function applyStatus5eLocal(actor, slug) {
  const id = String(slug || "").trim().toLowerCase();
  const known = Object.values(CONFIG.statusEffects ?? {}).some(s => s?.id === id);
  if (!known || typeof actor?.toggleStatusEffect !== "function") {
    ui.notifications?.warn(game.i18n.format("CCS.Notify.ConditionFail", { slug }));
    return false;
  }
  try {
    await actor.toggleStatusEffect(id, { active: true });
    return true;
  } catch (e) {
    console.warn("CCS: Failed to apply 5e condition", slug, e);
    ui.notifications?.warn(game.i18n.format("CCS.Notify.ConditionFail", { slug }));
    return false;
  }
}
