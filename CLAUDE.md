# Creative Combat Stunts

Foundry VTT module for PF2e and D&D 5e. Plain ES modules, no build step.

## QA every change, without being asked

A change is not finished until this is done. Do it before saying so, and before proposing a merge or release.

1. Run `npm run qa`: lint, unit and integration tests with coverage, the browser tests, and the system checks.
2. If something players or the GM see has changed, open it in the browser (the setup in `tests/qa/browser.test.js` works for this) and look at a screenshot.
3. If the code calls PF2e, D&D 5e or Foundry in a new way, read how that call works in the system's current source. Do not trust memory or the existing fakes. Then add the behavior to `tests/qa/systems.test.js` and `tests/qa/fake-foundry.js`.
4. If QA finds a bug, add a test that fails without the fix, and check that it does.
5. Report what was run, what was found, and what was not tested. Foundry itself is licensed and is not available in CI or cloud sessions.

## Tests

- `tests/unit`, `tests/integration`: fast, against the stand-in in `tests/helpers/foundry-env.js`.
- `tests/qa/browser.test.js`: plays whole stunts in Chromium. `fake-foundry.js` imitates the systems as their source works, quirks included. Never bend it to make a test pass.
- `tests/qa/systems.test.js`: compares what we rely on with the systems' published source. Also runs weekly in CI. A failure means the system changed: read the new source, then update module, fake and check together.

## Releases

- `main`'s `module.json` is what Foundry reads. Once a new version is merged, installs fail until its zip exists, so only merge a version bump when the release can be published right after.
- In the same pull request: `version` and `download` in `module.json`, and the changelog's `[Unreleased]` section renamed.
- Publishing the GitHub release `vX.Y.Z` builds and attaches the zip. Cloud sessions cannot publish releases; the owner does. Prepare a pre-filled release link before merging.
- Afterwards, check that the zip downloads and matches the tested files.
