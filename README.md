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

It takes a few seconds and prints the API build number and counts when it finishes. Pass a path to write somewhere else, for example `node scripts/build-data.mjs /tmp/data.json`, if you want to compare before replacing the real file.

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
- `/v2/itemstats` (stat combinations used for equipment)

The script makes a few choices worth knowing if you edit it:

- Descriptions are stripped of the API's markup and cut at a word boundary (traits at 109 characters, weapon skills at 95, other skills at 110) to keep the file small, since Claude reads it on every request.
- Heal, utility, and elite skills are keyed by palette id, because chat codes use palette ids. Skills with no palette id can't go in a chat code, so they are left out.
- Underwater-only weapons are left out. Spear is kept because it is a land weapon too.
- Equipment stats are one entry per stat name with three or more attributes, listed major attribute first. Combined names such as "Dire and Rabid" are skipped.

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
  "stats": { "Berserker's": ["Power", "Precision", "Ferocity"] }
}
```

### Refresh checklist

1. Run the build script (above). Check that `v` changed to the new game build.
2. Serve the folder locally and open it. The footer should show the new build number and the right profession and specialization counts.
3. In the hand editor, pick each profession and spot-check that new specializations, traits, and skills appear.
4. Paste a generated chat code into the game's build template panel and confirm it loads.
5. Open a pull request that says which game patch the data matches.

If the game adds something the script doesn't understand (a new profession mechanic, a new weapon flag), fix the script in the same pull request rather than hand-editing `data.json`, so the next refresh doesn't undo your fix.

### Known data limits

- Revenant legend skill palette ids are not exposed by the API, so Revenant chat codes set the legends but not individual utility skill slots.
- Rune, sigil, relic, food, and utility consumable names are suggested by the model and are not validated, because the API offers no clean way to list them. Treat them as suggestions.

## Contributing

1. Fork this repository and create a branch for your change.
2. Make the change and test it by serving the folder locally (see above). Hand editing, validation, and chat codes work without Claude, so most changes can be tested anywhere.
3. If you change the prompt or the tools in `index.html`, note in your pull request that it needs testing inside claude.ai. The owner will publish it to the artifact and check that generation still works.
4. Keep `core.js` free of page code so it stays testable on its own.
5. Open a pull request against `main` describing what changed and why. For data refreshes, name the game patch.

Good first contributions: rune and sigil name validation, Revenant legend skill ids, and a standalone backend for generation outside claude.ai.

Report wrong builds or bad data as an issue. Include the request you typed, the chat code, and what was wrong.

## License

The code in this repository is released under the [MIT License](LICENSE). Game data in `data.json` comes from the official Guild Wars 2 API and remains the property of ArenaNet; the MIT License does not cover it.
