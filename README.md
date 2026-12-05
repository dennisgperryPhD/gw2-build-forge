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

### Where the data comes from

All of it comes from the official API at `https://api.guildwars2.com/v2`. The endpoints used:

- `/v2/professions` (skills, weapons, and weapon skills per profession)
- `/v2/specializations` and `/v2/traits` (specializations, minor and major traits)
- `/v2/skills` (skill names, types, descriptions, and recharge times)
- `/v2/legends` (Revenant legends)
- `/v2/pets` (Ranger pets)
- `/v2/itemstats` (stat combinations used for equipment)

Use `?ids=all` where the endpoint allows it, or batches of up to 200 ids.

### Network gotcha

When this project was built, `api.guildwars2.com` was blocked from cloud sandboxes (including the environments Claude runs code in). The working route was to fetch the API from a normal web browser on a home connection, save the result as a file, and process it locally. If a script cannot reach the API, run it on your own machine or fetch from the browser console.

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

1. Fetch the endpoints above and rebuild `data.json` in the same shape. Bump `v`.
2. Serve the folder locally and open it. The footer should show the new build number and the right profession and specialization counts.
3. In the hand editor, pick each profession and spot-check that new specializations, traits, and skills appear.
4. Paste a generated chat code into the game's build template panel and confirm it loads.
5. Open a pull request that says which game patch the data matches.

**Known gap:** the script that produced the current `data.json` was run ad hoc in a browser session and is not in this repository yet. A repeatable `scripts/build-data` script is the most useful contribution anyone could make right now.

### Known data limits

- Revenant legend skill palette ids are not exposed by the API, so Revenant chat codes set the legends but not individual utility skill slots.
- Rune, sigil, relic, food, and utility consumable names are suggested by the model and are not validated, because the API offers no clean way to list them. Treat them as suggestions.

## Contributing

1. Fork this repository and create a branch for your change.
2. Make the change and test it by serving the folder locally (see above). Hand editing, validation, and chat codes work without Claude, so most changes can be tested anywhere.
3. If you change the prompt or the tools in `index.html`, note in your pull request that it needs testing inside claude.ai. The owner will publish it to the artifact and check that generation still works.
4. Keep `core.js` free of page code so it stays testable on its own.
5. Open a pull request against `main` describing what changed and why. For data refreshes, name the game patch.

Good first contributions: a repeatable data refresh script, rune and sigil name validation, Revenant legend skill ids, and a standalone backend for generation outside claude.ai.

Report wrong builds or bad data as an issue. Include the request you typed, the chat code, and what was wrong.

## License

The code in this repository is released under the [MIT License](LICENSE). Game data in `data.json` comes from the official Guild Wars 2 API and remains the property of ArenaNet; the MIT License does not cover it.
