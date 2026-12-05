# Build Forge

Build Forge is an unofficial Guild Wars 2 build generator. You describe the character you want in plain English ("a tanky condi Necromancer for open-world solo play," "a heal Firebrand for raids with easy rotation") and it produces a complete build: profession, three specializations with traits, heal, utility, and elite skills (or Revenant legends), weapon sets with a plan for each, full equipment stats, runes, sigils, relic, and consumables, plus an in-game chat code you can paste into the build template panel.

Every build is checked against game data from the official Guild Wars 2 Application Programming Interface (API) before it is shown, so trait, skill, weapon, and stat names are real ones from the current game. You can also edit any build by hand, save builds in your browser, and ask for refinements ("swap to a ranged weapon set," "more stability").

Guild Wars 2 is a trademark of ArenaNet. This is a fan project and is not affiliated with or endorsed by ArenaNet or NCSOFT.

## Read this first: where the AI part runs

The build generator calls Claude through the `sample` capability that claude.ai provides to artifact pages (`window.claude.use('sample')` in `index.html`). That capability only exists when the page is opened as a claude.ai artifact.

If you open `index.html` anywhere else (from disk, GitHub Pages, your own server), **the Forge button will not generate builds.** The page detects this and falls back to hand editing: you can still browse the game data, build by hand, validate, save, and get chat codes. To generate builds outside claude.ai, someone has to write a backend that does what `sample` does today: send the prompt plus the two tools (`get_profession_data` and `check_build`, defined in `index.html`) to a language model with tool use, run the tool calls in the page, and return the final text. That backend would need its own API key and would cost money per request. It does not exist yet, and a pull request for it is welcome as long as it keeps the claude.ai path working.

The live version runs as a claude.ai artifact owned by the repository owner. Changes merged here get published to that artifact by the owner.

## Files

| File | What it does |
| --- | --- |
| `index.html` | The whole user interface: request box, build sheet, hand editor, saved builds, the prompt sent to Claude, and the two tools Claude uses. |
| `core.js` | Pure logic with no page code: data lookup, the text summaries Claude reads, build validation (`validate`), and chat code encoding (`encode`). Exposed as `window.Forge`. |
| `data.json` | Compacted game data from the official API. The page loads it at startup. |

There is no build step. Serve the folder with any static file server and open `index.html`:

```
python3 -m http.server 8000
# then open http://localhost:8000
```

Opening the file directly with `file://` will fail to load `data.json` in most browsers, so use a server.

## Refreshing data.json after a game patch

Claude artifact pages cannot fetch outside hosts, so game data is baked into `data.json` and has to be refreshed by hand when ArenaNet ships new traits, skills, specializations, or balance changes. The `v` field at the top of `data.json` records the game build it came from (currently 210914). Compare it with `https://api.guildwars2.com/v2/build` to see whether you are behind.

### Run the build script

`scripts/build-data.mjs` fetches everything from the official API and writes `data.json`. It needs Node 18 or newer and has no dependencies.

```
node scripts/build-data.mjs
```

It takes two to four minutes (most of it is reading every item in the game, about 370 pages, to find runes, sigils, relics, food, utility consumables, infusions, and gear stat budgets) and prints the API build number and counts when it finishes. Pass a path to write somewhere else, for example `node scripts/build-data.mjs /tmp/data.json`, if you want to compare before replacing the real file.

### If Node can't reach the API

`api.guildwars2.com` is blocked from some cloud sandboxes and corporate networks (including the environments Claude runs code in). If the script fails with `fetch failed`, run the same code in your browser instead:

1. Open `https://api.guildwars2.com/v2/build` in Chrome, Edge, or Firefox.
2. Open the developer console (F12, then the Console tab).
3. Paste this and press Enter. It loads the script from this repository, runs it, and downloads `data.json`:

```js
const src = await fetch('https://raw.githubusercontent.com/dennisgperryPhD/gw2-build-forge/main/scripts/build-data.mjs').then(r => r.text());
const { buildData } = await import(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
const data = await buildData(undefined, step => console.log('Fetching', step));
const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([JSON.stringify(data)])), download: 'data.json' });
a.click();
```

Move the downloaded file into the repository root, replacing the old one.

### Where the data comes from

All of it comes from the official API at `https://api.guildwars2.com/v2`:

- `/v2/build` (the game build number, stored as `v`)
- `/v2/professions?v=latest` (skills, palette ids, weapons, and weapon skills per profession)
- `/v2/specializations` and `/v2/traits` (specializations, minor and major traits)
- `/v2/skills` (skill names, types, descriptions, and recharge times)
- `/v2/legends` (Revenant legends)
- `/v2/pets` (Ranger pets)
- `/v2/itemstats` (stat combinations used for equipment, with the multipliers that turn them into attribute values)
- `/v2/items?page=N` (every item, read once: Superior runes with their six bonuses, Superior sigils, relics, level 80 food and utility consumables with combat effects, stat infusions, and the attribute budget and armor defense of each level 80 gear slot)
- The official wiki's `api.php` (only for level 80 food the item API leaves without effect text: feasts, including every ascended gourmet food such as Cilantro and Cured Meat Flatbread, and a few newer foods such as Plate of Eggs Benedict and Red-Lentil Saobosa; the script reads each page's nourishment template)

The script makes a few choices worth knowing if you edit it:

- Descriptions are stripped of the API's markup and cut at a word boundary (traits at 109 characters, weapon skills at 95, other skills at 110) to keep the file small, since Claude reads it on every request.
- Heal, utility, and elite skills are keyed by palette id, because chat codes use palette ids. Skills with no palette id can't go in a chat code, so they are left out.
- Underwater-only weapons are left out. Spear is kept because it is a land weapon too.
- Equipment stats are one entry per stat name with three or more attributes, listed major attribute first. Combined names such as "Dire and Rabid" are skipped.
- A gear slot's attribute value is `round(budget * multiplier + bonus)`. `budget` is the item's `attribute_adjustment` for that slot and rarity; `bonus` is the itemstat `value`, which only ascended trinkets and backs use. This formula was checked against the real stats of every sampled level 80 item.
- Food and utility items keep only lines that matter in a fight (experience, karma, gold, and magic find lines are dropped). Feasts and other food with no API effect text are filled in from the wiki and stored under the item's own name. Older feasts whose wiki page only points to the single serving are left out; use the single serving's name. Slaying potions are skipped.
- Infusions are limited to stat infusions: `+N Agony` infusions, WvW infusions, and the plain stat infusions. Cosmetic infusions give the same +5 as a WvW infusion of that stat.
- Trait stat bonuses come from each trait's API facts (`AttributeAdjust`, `BuffConversion`, and "Critical Chance Increase"). The API does not say which bonuses are always on, so a bonus is treated as always on only when the sentence that describes it has no situational wording ("while", "when", "wielding", "attuned", and so on). The rest show as possible bonuses. When the API lists two values for the same bonus (one per game mode), the first is kept and the other is stored so the page can say so.

### The data.json shape

`core.js` depends on this exact shape. If you change it, update `core.js` in the same pull request.

```
{
  "v": 210914,                          // game build number from /v2/build
  "prof": {
    "Guardian": {
      "code": 1,                        // profession code used in chat codes
      "specs": [{
        "id": 13, "n": "Valor", "e": 0, // e = 1 for elite specializations
        "w": "...",                     // optional weapon trait note
        "mi": ["minor trait", ...],     // 3 minor traits
        "ma": [["name", "description"], ...]  // 9 major traits, 3 per tier (Adept, Master, Grandmaster)
      }],
      "skills": [[id, "name", "H|U|E", "required elite spec" or 0, "skill type"]],
      "weapons": [["Axe", "M", "Firebrand"]],  // name, hand (M main, O off, MO either, 2 two-handed), required elite spec or 0
      "wskills": { "Axe": [["slot", "name", "description", "attunement or note", recharge]] }
    }
  },
  "legends": [{ "id": "Legend1", "code": 1, "n": "...", "spec": "...", "sw": 28085,
                "sk": { "h": "heal", "u": ["u1", "u2", "u3"], "e": "elite" } }],
  "pets": [[id, "name"]],
  "skillInfo": { "skill name": ["short description", rechargeSeconds] },
  "stats": { "Berserker's": ["Power", "Precision", "Ferocity"] },
  "statv": { "Berserker's": [["Power", 0.35, 32], ["Precision", 0.25, 18], ["Ferocity", 0.25, 18]] },  // attribute, multiplier, ascended trinket bonus
  "gear": {
    "adj": { "Ascended": { "Helm": 179.256, "Coat": 403.326, "Amulet": 358.512, "Two-handed": 717.024, ... }, "Exotic": { ... } },
    "def": { "Ascended": { "Heavy": { "Helm": 127, ... }, "Medium": { ... }, "Light": { ... }, "Shield": 64 }, "Exotic": { ... } },
    "two": ["Greatsword", "Hammer", "Longbow", "Rifle", "Shortbow", "Staff", "Spear"]
  },
  "up": {
    "rune": { "Superior Rune of the Scholar": ["+25 Power", "+35 Ferocity", ...six bonuses] },
    "sigil": { "Superior Sigil of Accuracy": "+7% Critical Chance" },
    "relic": { "Relic of Fireworks": "effect text" },
    "food": { "Bowl of Sweet and Spicy Butternut Squash Soup": "+100 Power; +70 Ferocity" },
    "util": { "Superior Sharpening Stone": "Gain Power Equal to 3% of Your Precision; ..." },
    "inf": { "Mighty WvW Infusion": ["Power", 5, 0] }   // attribute, amount, agony resistance
  }
}

Each specialization also has `"b": { "trait name": [[attribute, value, situational 0/1, source attribute or 0, other-mode value]] }` for traits with stat bonuses. `attribute` can be `"Crit"` (critical chance in percentage points). A source attribute means a conversion: value is a percent of that attribute.
```

### Refresh checklist

1. Run the build script (above). Check that `v` changed to the new game build.
2. Serve the folder locally and open it. The footer should show the new build number and the right profession and specialization counts.
3. In the hand editor, pick each profession and spot-check that new specializations, traits, and skills appear.
4. Paste a generated chat code into the game's build template panel and confirm it loads.
5. Open a pull request that says which game patch the data matches.

If the game adds something the script doesn't understand (a new profession mechanic, a new weapon flag), fix the script in the same pull request rather than hand-editing `data.json`, so the next refresh doesn't undo your fix.

### Reference builds

`builds.json` holds published meta builds (from Snow Crows and MetaBattle) in the same shape the generator returns, plus a `source` object with the site, URL, benchmark or rating, and update date. The page lists them under Reference builds; Open loads one onto the sheet. Each entry must pass `Forge.validate` with no errors. Update them by hand after balance patches.

### Weapons from elite specializations

Since Secrets of the Obscure, Weaponmaster Training lets any specialization use weapons that came with an elite specialization (for example Shield on a Conduit Revenant). `validate` gives a warning, not an error, when such a weapon is used without its elite specialization.

### Known data limits

- Revenant legend skill palette ids are not exposed by the API, so Revenant chat codes set the legends but not individual utility skill slots.
- Signet passives (for example Signet of Fire's precision) change attributes, but the API gives no amounts for them, so the attribute panel lists them as not counted.
- Bonuses tied to an attunement, stance, or form are shown as possible bonuses, not counted.
- Mists-Infused food stats apply only in WvW (World versus World), but the attribute panel counts them in every mode and shows the "Stats only apply in WvW" line as a note.
- Food effects read from the wiki are community-maintained text, not official API data.
- Some traits have a different value per game mode and the API does not label which is which. The page counts the first value and says so (for example Power of the Virtuous lists 13% and 7%; 7% is the PvE value).

## How attribute totals are computed

`Forge.attributes(build, set)` in `core.js` returns totals for one weapon set:

1. Level 80 base: 1000 Power, Precision, Toughness, and Vitality.
2. Gear: each slot's stat combination at the chosen rarity (ascended by default), using the formula above.
3. Rune (six pieces), sigil stat bonuses on the active set, infusions, food, and utility.
4. Always-on trait bonuses from the three chosen specializations (minor traits plus the chosen majors).
5. Conversions (traits like "gain ferocity based on precision" and utilities like sharpening stones). They read gear, rune, infusion, and food stats, not trait bonuses, which is how gw2skills.net does it.

Derived values: health is the profession's base (1,645, 5,922, or 9,212) plus 10 per Vitality; armor is Toughness plus armor and shield defense; critical chance is 5% + (Precision - 1000) / 21 plus flat bonuses; critical damage is 150% + Ferocity / 15; condition and boon duration are Expertise or Concentration / 15 plus flat bonuses, capped at 100%.

Checked against gw2skills.net on 2026-12-05 with two builds (a power Weaver in full ascended Berserker's and a heal Firebrand in full ascended Harrier's). Every value matched once these known differences were accounted for: gw2skills counts Signet of Fire's +180 Precision and the fire-attunement Power bonuses, which Build Forge lists but does not count, and gw2skills uses the PvE 7% for Power of the Virtuous where Build Forge counts the API's first value, 13%.

## Contributing

1. Fork this repository and create a branch for your change.
2. Make the change and test it by serving the folder locally (see above). Hand editing, validation, and chat codes work without Claude, so most changes can be tested anywhere.
3. If you change the prompt or the tools in `index.html`, note in your pull request that it needs testing inside claude.ai. The owner will publish it to the artifact and check that generation still works.
4. Keep `core.js` free of page code so it stays testable on its own.
5. Open a pull request against `main` describing what changed and why. For data refreshes, name the game patch.

Good first contributions: signet passive amounts, game-mode labels for split trait values, Revenant legend skill ids, and a standalone backend for generation outside claude.ai.

Report wrong builds or bad data as an issue. Include the request you typed, the chat code, and what was wrong.

## License

The code in this repository is released under the [MIT License](LICENSE). Game data in `data.json` comes from the official Guild Wars 2 API and remains the property of ArenaNet; the MIT License does not cover it.
