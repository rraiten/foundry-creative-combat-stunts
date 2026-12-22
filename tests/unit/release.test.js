// What Foundry needs to install the module
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const file = (path) => join(import.meta.dirname, "../..", path);
const manifest = JSON.parse(readFileSync(file("module.json"), "utf8"));

describe("module.json", () => {
  it("only lists files that exist", () => {
    const paths = [...manifest.esmodules, ...manifest.styles, ...manifest.languages.map(l => l.path)];
    expect(paths.filter(p => !existsSync(file(p)))).toEqual([]);
  });

  it("downloads the version it announces", () => {
    const tag = `v${manifest.version}`;
    expect(manifest.download).toMatch(new RegExp(`/releases/download/${tag}/foundry-creative-combat-stunts-${tag}\\.zip$`));
  });

  it("has a changelog entry for its version", () => {
    expect(readFileSync(file("CHANGELOG.md"), "utf8")).toContain(`## [${manifest.version}]`);
  });
});
