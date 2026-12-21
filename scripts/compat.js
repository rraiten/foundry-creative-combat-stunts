// Small shims so the module runs on every supported Foundry generation.

/** renderTemplate moved into a namespace in v13; the v12 global was later removed. */
export function renderTemplateCompat(path, data) {
  const fn = globalThis.foundry?.applications?.handlebars?.renderTemplate ?? globalThis.renderTemplate;
  return fn(path, data);
}

/** The V1 FormApplication class (namespaced from v13 on). */
export const FormApplicationV1 =
  globalThis.foundry?.appv1?.api?.FormApplication ?? globalThis.FormApplication ?? class {};

/** The V1 Dialog class (namespaced from v13 on). */
export const getDialogV1 = () => globalThis.foundry?.appv1?.api?.Dialog ?? globalThis.Dialog;
