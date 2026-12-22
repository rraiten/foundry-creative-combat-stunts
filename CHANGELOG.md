# Changelog – Creative Combat Stunts

All notable changes to this project will be documented here.  
Format: **Added / Changed / Fixed / Removed**

---

## [0.7.0] – 2026-12-22
### Added
- The stunt dialog follows your target as it changes, and says so when nothing is targeted.
- The chat card shows the Flavor and Challenge adjustments.
- Weakness conditions can have a value, e.g. `frightened:2`.
- Weaknesses can name an attack or skill as it appears on the sheet, e.g. `longsword` or `persuasion` on D&D 5e.

### Changed
- Unticking "Plausible?" now makes a stunt far-fetched: no Flavor bonus or Advantage, and a failure backfires on you even without Tactical Risk.
- D&D 5e: Flavor gives +1d4 (Nice) or Advantage (So Cool) instead of +1/+2, and Tactical Risk costs 1d4 instead of 2.
- "Reset Remaining" is now **Second Wind**: it refills the pool, lets everyone spend again, and announces it in chat.
- Flavor and Tactical Risk show their bonus or penalty in the dialog.
- Advantage and the pool are greyed out once a character has used them. Advantage is only offered during combat.
- The rider prompt says who is affected, and its second button names the default it applies.
- Pool and relay messages, degrees of success and the weakness windows are now localizable.

### Fixed
- The list of strikes never appeared when "Attack" was chosen, so the first one was always rolled.
- PF2e: choosing the second of two weapons with the same base type rolled the first.
- PF2e: skill stunts against a target without an AC always failed.
- PF2e: "Skip dialog for players" had no effect on current system versions.
- PF2e: applying a valued condition, e.g. `frightened:2`, added to the existing value instead of keeping the higher one.
- PF2e: skill stunts could pick a ranged attack and be refused as out of range.
- PF2e: weapons that are not in hand are no longer offered.
- PF2e: the internal modifiers of skill stunts were still shown in the roll dialog and chat.
- Stunts now use the current target at the moment of the roll.
- A new pool larger than 4 started with only 4 tokens.
- Saving the pool settings could give back tokens spent while the window was open.
- Two players spending pool tokens at the same moment could use up only one.
- Players could use Advantage without limit when no GM was connected.
- A `degree-bump` weakness with a non-numeric value broke the outcome.
- D&D 5e: a risky success without a target claimed to have applied an effect.
- D&D 5e: skills without a stored name are listed by name instead of by code.
- Skill names in some languages were given stray capital letters.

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
