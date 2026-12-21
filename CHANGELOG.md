# Changelog – Creative Combat Stunts

All notable changes to this project will be documented here.  
Format: **Added / Changed / Fixed / Removed**

---

## [0.6.1] – 2026-12-21
### Added
- D&D 5e: attack stunts roll one of the actor's real attacks, weaknesses work, and a failed risky stunt applies prone.
- Rider prompt offers a list of common riders, with free text as an option.
- Optional stunt traits field, so trait weaknesses such as Cracked Visor can match.
- GitHub Actions workflow that attaches the module zip to each published release.

### Changed
- Triggers and weaknesses now also apply on a critical success with Tactical Risk, along with the stunt card.
- Only GMs see the Cinematic Pool button and settings.
- The dialog shows how many pool tokens are left.

### Fixed
- PF2e: Acrobatics, Athletics, Crafting, Medicine, Stealth, Survival and Thievery stunts used a modifier of 0 on current system versions.
- PF2e: Stealth and Survival stunts ignored the target's Perception DC.
- PF2e: skill weaknesses such as Shaky Footing never matched those same skills.
- PF2e: the card could show a different result from the PF2e roll, e.g. against an off-guard target.
- D&D 5e: rolls failed or totalled 0 on dnd5e 4.1 and later, and the roll was not shown in chat.
- Players could not spend pool tokens, use up Advantage, or affect enemies. These now go through the connected GM.
- Closing the rider prompt with X left the stunt unfinished.
- The chat card no longer reports an effect that failed to apply.
- Both PF2e settings (once-per-combat Advantage, skip dialog for players only) now do what they say.
- Weakness button on newer (ApplicationV2) actor sheets; Foundry v12 and v14 compatibility fixes.
- Release zip no longer includes tests and development files.

---

## [0.5.2] – 2025-09-22
### Added
- **Actor Weaknesses**: GMs can now attach weaknesses directly to actors via the **CCS** button on the actor sheet.
- **Weakness Templates Manager**: Global manager under *Game Settings → Module Settings → Creative Combat Stunts → Manage Templates*.
- **Starter Templates**:
  - Cracked Visor → `attack + visual` → apply `dazzled`
  - Shaky Footing → `skill + athletics` → apply `prone`
  - Prophet’s Chant → `spell-attack` → degree bump +1
- **README & HOWTO** updated with usage examples and explanations.
- Tooltips & inline hints added to Weakness Manager UI.

### Fixed
- Duplicate **CCS** button bug on actor sheets (now idempotent).

---

## [0.4.x] – Prior releases
- Initial module publication. 
- Core stunt dialog, chat card integration, stable PF2e adapter, beta 5e adapter.
- Cinematic pool Beta (optional party resource).
- Risk/reward DC adjustments.
- Early GM configuration options.

---

## Roadmap (planned)
- More weakness effect types (damage multipliers, resistances, riders).
- Drag-and-drop import/export for templates.
- Expanded 5e adapter support.
- Better validation/UX in Weakness Manager.
