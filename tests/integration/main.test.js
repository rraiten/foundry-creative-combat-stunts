import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { installFoundry, uninstallFoundry, withFlags } from "../helpers/foundry-env.js";

const load = async (opts) => {
  installFoundry(opts);
  vi.resetModules();
  await import("../../scripts/main.js");
  await Hooks.call("init");
  await Hooks.call("ready");
};
afterEach(uninstallFoundry);

describe("startup", () => {
  it.each([["pf2e", "PF2eAdapter"], ["dnd5e", "DnD5eAdapter"]])("picks the adapter for %s", async (system, adapter) => {
    await load({ system });
    expect(game.ccf.adapter.constructor.name).toBe(adapter);
    expect(game.socket.on).toHaveBeenCalledWith("module.creative-combat-stunts", expect.any(Function));
    expect(game.settings.register).toHaveBeenCalledTimes(3);
  });

  it("warns on any other system", async () => {
    await load({ system: "swade" });
    expect(game.ccf.adapter).toBeNull();
    expect(ui.notifications.warn).toHaveBeenCalled();
  });
});

describe("createCombat", () => {
  let combat;
  beforeEach(async () => { await load(); combat = withFlags(); });

  it("sets up the pool", async () => {
    await Hooks.call("createCombat", combat);
    expect(combat.flags).toEqual({ cinematicPool: { enabled: false, size: 4, remaining: 4 }, poolUsage: {}, advUsage: {} });
  });

  it("is left to the active GM", async () => {
    game.users.activeGM = { id: "other" };
    await Hooks.call("createCombat", combat);
    expect(combat.setFlag).not.toHaveBeenCalled();
  });
});
