import js from "@eslint/js";
import globals from "globals";

const foundry = Object.fromEntries(
  ["game", "ui", "foundry", "Hooks", "CONFIG", "ChatMessage", "Roll", "fromUuid"].map(name => [name, "readonly"]));

export default [
  { ignores: ["coverage/"] },
  js.configs.recommended,
  {
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-empty": ["error", { allowEmptyCatch: true }],
    },
  },
  { files: ["scripts/**"], languageOptions: { globals: { ...globals.browser, ...foundry } } },
  { files: ["tests/**"], languageOptions: { globals: { ...globals.browser, ...globals.node, ...globals.vitest, ...foundry, qa: "readonly" } } },
];
