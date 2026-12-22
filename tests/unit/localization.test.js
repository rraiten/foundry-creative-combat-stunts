// Every key used in the code must exist, and every key in the file must be used.
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";

const ROOT = new URL("../../", import.meta.url);
const keys = Object.keys(JSON.parse(readFileSync(new URL("lang/en.json", ROOT), "utf8")));
const source = ["scripts", "templates"].flatMap(dir =>
  readdirSync(new URL(dir, ROOT), { recursive: true }).filter(f => /\.(js|hbs)$/.test(f)).map(f => `${dir}/${f}`))
  .map(f => readFileSync(new URL(f, ROOT), "utf8")).join("\n");
const used = new Set(source.match(/CCS(?:\.[A-Z0-9]\w*){2,}/g));

describe("lang/en.json", () => {
  it("has every key the code uses", () => {
    expect([...used].filter(k => !keys.includes(k))).toEqual([]);
  });
  it("has no unused keys", () => {
    expect(keys.filter(k => !used.has(k))).toEqual([]);
  });
});
