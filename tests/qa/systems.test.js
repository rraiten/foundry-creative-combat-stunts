// Checks that PF2e and D&D 5e still work the way this module relies on, by reading their published source.
// A failure means that the system changed (or moved the code): read the new source, then fix the module,
// fake-foundry.js and the entry below together. Needs access to raw.githubusercontent.com.
const FACTS = {
  "foundryvtt/pf2e": {
    "src/module/sheet/helpers.ts": {
      "Shift reverses the user's roll window preference": /skipDialog: event\.shiftKey \? !skipDefault : skipDefault/,
      "the preference is showCheckDialogs": /"showCheckDialogs"/,
    },
    "src/module/system/check/dialog.ts": {
      "the roll window is an ApplicationV1 (renderApplication hook)": /class CheckModifiersDialog extends fav1\.api\.Application/,
    },
    "static/templates/chat/check-modifiers-dialog.hbs": {
      "the roll window has a .dialog-row per modifier": /\{\{#each modifiers[^]*?class="dialog-row[^]*?modifier\.label/,
    },
    "src/module/system/check/check.ts": {
      "chat lists modifiers as .tag": /classList\.add\("tag"\)[^]*?`\$\{modifier\.label\} /,
      "keep-higher rolls 2d20kh": /rollTwice === "keep-higher"\) return \["2d20kh"/,
      "the roll carries its degree of success": /roll\.options\.degreeOfSuccess = degree\.value/,
    },
    "src/module/system/check/roll.ts": {
      "degreeOfSuccess can be read from the roll": /get degreeOfSuccess\(\)/,
    },
    "src/module/system/rolls.ts": {
      "strikes accept event, modifiers, createMessage and rollTwice":
        /interface RollParameters[^]*?event\?:[^]*?modifiers\?:[^]*?createMessage\?:[^]*?interface AttackRollParams[^]*?rollTwice\?:/,
    },
    "src/module/actor/character/document.ts": {
      "characters' strikes are in system.actions": /system\.actions = this\.prepareAttacks\(\)/,
      "strikes have an attack function": /action\.attack = action\.roll = action\.variants\[0\]\.roll/,
      "out of range attacks are refused": /distance > maxRange[^]{0,200}return null/,
    },
    "src/module/actor/helpers.ts": {
      "NPC strikes have an attack function": /strike\.roll = strike\.attack = strike\.variants\[0\]\.roll/,
    },
    "src/module/actor/data/base.ts": { "strikes say whether they are ready": /ready: boolean/ },
    "src/module/item/weapon/document.ts": { "weapons have isRanged": /get isRanged\(\)/ },
    "src/module/item/melee/document.ts": { "NPC attacks have isRanged": /get isRanged\(\)/ },
    "src/module/actor/base.ts": {
      "increaseCondition adds to an existing value": /const addend = value \?\? 1;\s*return Math\.clamp\(currentValue \+ addend/,
      "toggleCondition takes active": /toggleCondition\([^)]*active\?: boolean/,
    },
    "src/scripts/set-game-pf2e.ts": { "game.pf2e.Modifier exists": /Modifier: Modifier/ },
  },
  "foundryvtt/dnd5e": {
    "module/documents/actor/actor.mjs": {
      "rollSkill takes config, dialog and message": /async rollSkill\(config=\{\}, dialog=\{\}, message=\{\}\)/,
      "rollSkill returns an array": /return oldFormat \? rolls\[0\] : rolls;/,
      "toggleStatusEffect takes options": /async toggleStatusEffect\(statusId, options=\{\}\)/,
    },
    "module/documents/activity/attack.mjs": {
      "rollAttack takes config, dialog and message": /async rollAttack\(config=\{\}, dialog=\{\}, message=\{\}\)/,
    },
    "module/dice/basic-roll.mjs": {
      "configure: false skips the roll window": /dialog\.configure === false/,
      "create: false skips the message": /message\.create !== false/,
    },
    "module/dice/d20-roll.mjs": { "advantage is read from the config": /roll\.options\.advantage \|\| config\.advantage/ },
    "module/data/fields/activities-field.mjs": { "activities have getByType": /getByType\(type/ },
    "module/config.mjs": { "skills have a label": /slt: \{\s*label:/ },
  },
};

describe.each(Object.entries(FACTS))("%s", (repo, files) => {
  describe.concurrent.each(Object.entries(files))("%s", (path, facts) => {
    let source;
    beforeAll(async () => {
      const res = await fetch(`https://raw.githubusercontent.com/${repo}/HEAD/${path}`);
      if (!res.ok) throw new Error(`${path}: HTTP ${res.status}. Has the file moved?`);
      source = await res.text();
    });
    it.each(Object.entries(facts))("%s", (_name, pattern) => {
      expect(pattern.test(source)).toBe(true);
    });
  });
});
