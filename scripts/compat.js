// Small shims so the module runs on every supported Foundry generation.

/** renderTemplate moved into a namespace in v13; the v12 global was later removed. */
export function renderTemplateCompat(path, data) {
  const fn = globalThis.foundry?.applications?.handlebars?.renderTemplate ?? globalThis.renderTemplate;
  return fn(path, data);
}

/** The V1 FormApplication class (namespaced from v13 on). */
export const FormApplicationV1 =
  globalThis.foundry?.appv1?.api?.FormApplication ?? globalThis.FormApplication ?? class {};

/** Render hooks pass a jQuery object from V1 applications and an HTMLElement from V2 ones. */
export const toElement = (html) => html?.[0] ?? html ?? null;

export const getSystemId = () => globalThis.game?.system?.id ?? "";
export const isPF2 = () => getSystemId() === "pf2e";
