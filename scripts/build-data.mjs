#!/usr/bin/env node
/*
 * Rebuilds data.json from the official Guild Wars 2 API (https://api.guildwars2.com/v2).
 *
 * Usage (Node 18 or newer, no dependencies):
 *   node scripts/build-data.mjs            # writes data.json in the repository root
 *   node scripts/build-data.mjs out.json   # writes somewhere else
 *
 * The same buildData() function also runs in a browser console on any
 * api.guildwars2.com page, for networks where Node cannot reach the API.
 * See README.md, "Refreshing data.json after a game patch".
 */

const API = 'https://api.guildwars2.com/v2/';
const WIKI = 'https://wiki.guildwars2.com/api.php';
// Descriptions are cut at a word boundary to keep data.json small (the model reads it).
const MAX = { trait: 109, weapon: 95, skill: 110 };

// API attribute keys -> names players know
const ATTR = {
  Power: 'Power', Precision: 'Precision', Toughness: 'Toughness', Vitality: 'Vitality',
  CritDamage: 'Ferocity', ConditionDamage: 'Condition Damage', Healing: 'Healing Power',
  BoonDuration: 'Concentration', ConditionDuration: 'Expertise',
};
const SLOT = { Heal: 'H', Utility: 'U', Elite: 'E' };

// Strip the API's markup (<c=@reminder>…</c>, <br>) and squeeze spaces.
const clean = s => String(s || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/\.(?=[A-Z])/g, '. ').replace(/\s+/g, ' ').trim();
const cut = (s, max) => { s = clean(s); return s.length <= max ? s : s.slice(0, max).replace(/\s\S*$/, '').replace(/[,;:]+$/, '').trimEnd() + '…'; };

// Words that make a trait's stat bonus situational (shown as "possible", not added to totals).
const COND = /\b(while|when|whenever|after|under|if|during|below|above|each|per|wield|wielding|attuned|attunement|against|in combat|kill|stacks?|fury|might|shroud|form|stance|signet|aura|overload|carapace|berserk|mech|attacks?|skills? grants?)\b/i;
const ATTR_WORD = { Power: 'power', Precision: 'precision', Toughness: 'toughness', Vitality: 'vitality', Ferocity: 'ferocity', 'Condition Damage': 'condition damage', 'Healing Power': 'healing', Concentration: 'concentration', Expertise: 'expertise' };

/*
 * Stat bonuses a trait gives, from its API facts. Each entry is
 *   [attribute, value, conditional]           flat bonus, e.g. ['Power', 120, 0]
 *   [attribute, percent, conditional, source] conversion, e.g. ['Ferocity', 7, 0, 'Precision']
 *   ['Crit', percent, conditional]            critical chance in percentage points
 * A fifth element, when present, is the value the game lists for another game mode (source is then 0 for flat bonuses).
 * The API does not say which bonuses are always on, so a bonus counts as unconditional only
 * when the sentence that mentions it has no situational wording. Facts that repeat a target
 * without new text are competitive-mode values and are skipped. This is a best effort.
 */
export function traitBonus(t) {
  const desc = clean(t.description), sentences = desc.split(/(?<=\.)\s+/);
  const situational = (word, text) => {
    if (text && /additional|while|when|bonus|per|max/i.test(text)) return 1;
    const sen = sentences.find(x => x.toLowerCase().includes(word));
    return !sen || COND.test(sen) ? 1 : 0;
  };
  // Bonuses that go to pets only are not the player's.
  if (sentences.some(x => /\bpets? gains?\b/i.test(x) && !/\byou\b/i.test(x)) && !/\byou\b.*\bgain/i.test(desc)) return [];
  const out = [], seen = new Set();
  // A repeated fact with a different value is the same bonus in another game mode. The API does not say
  // which mode is which, so the first value is kept and the other is stored as [.., source or 0, other].
  const altValue = (a, src, v) => { const e = out.find(x => x[0] === a && (x[3] || 0) === src); if (e && v !== e[1] && e.length < 5) { e[3] = src; e[4] = v; } };
  for (const f of t.facts || []) {
    if (f.type === 'AttributeAdjust' && ATTR[f.target]) {
      if (f.text && /siphon|life steal|damage|heal|barrier|minion/i.test(f.text)) continue; // damage, heal and barrier amounts, not attributes
      const a = f.target === 'Healing' ? 'Healing Power' : ATTR[f.target], key = 'a' + a + (f.text || '');
      if (seen.has(key) || (!f.text && seen.has('a' + a))) { altValue(a, 0, f.value); continue; } seen.add(key); seen.add('a' + a);
      // "Gain ferocity, and additional ferocity while attuned to air": the plain fact is the always-on part.
      const base = !f.text && (t.facts || []).some(g => g !== f && g.type === 'AttributeAdjust' && g.target === f.target && /additional/i.test(g.text || ''));
      out.push([a, f.value, base ? 0 : situational(ATTR_WORD[a] || a.toLowerCase(), f.text)]);
    } else if (f.type === 'BuffConversion' && ATTR[f.target] && ATTR[f.source]) {
      const a = f.target === 'Healing' ? 'Healing Power' : ATTR[f.target], src = f.source === 'Healing' ? 'Healing Power' : ATTR[f.source];
      if (seen.has('c' + a + src)) { altValue(a, src, f.percent); continue; } seen.add('c' + a + src);
      out.push([a, f.percent, situational(ATTR_WORD[a] || a.toLowerCase(), ''), src]);
    } else if (f.type === 'Percent' && f.text === 'Critical Chance Increase') {
      if (seen.has('crit')) { altValue('Crit', 0, f.percent); continue; } seen.add('crit');
      out.push(['Crit', f.percent, f.percent >= 50 ? 1 : situational('critical', '')]);
    } else if (f.type === 'Percent' && /^Critical Chance Increase (at|on|while|below|above) /i.test(f.text || '')) {
      // e.g. Brutal Momentum: "Critical Chance Increase at Full Endurance" 33. Always situational;
      // the condition goes in the source slot so the page can name it.
      out.push(['Crit', f.percent, 1, f.text.replace(/^Critical Chance Increase /i, '')]);
    }
  }
  return out;
}

// Gear slots whose attribute budget comes from the API (attribute_adjustment on level 80 items).
const GEAR_SLOT = { Helm: 'Helm', Shoulders: 'Shoulders', Coat: 'Coat', Gloves: 'Gloves', Leggings: 'Leggings', Boots: 'Boots', Accessory: 'Accessory', Amulet: 'Amulet', Ring: 'Ring' };
const TWO_HANDED = ['Greatsword', 'Hammer', 'LongBow', 'Rifle', 'ShortBow', 'Staff', 'Spear', 'Harpoon', 'Speargun', 'Trident'];

// Keeps only food and utility lines that matter in a fight (drops experience, karma, gold and
// magic find lines). Returns the lines joined with '; ', or null if nothing useful is left.
export function foodText(nm, raw) {
  const lines = raw.map(clean).filter(l => l && !/experience|karma|magic find|gold (from|find)|fishing|wxp|during (the )?(lunar|halloween|wintersday|dragon bash)/i.test(l));
  const useful = lines.filter(l => /^[+-]\d|^gain /i.test(l));
  if (!useful.length || /slaying/i.test(nm) || lines.every(l => /damage (vs\.?|from) /i.test(l))) return null;
  return lines.join('; ');
}

// Reads the effect lines from a wiki page's {{nourishment|duration|effects|...}} template.
export function wikiNourishment(wikitext) {
  const t = String(wikitext || '').replace(/\[\[(?:[^\]|]*\|)?([^\]|]*)\]\]/g, '$1');
  const m = t.match(/\{\{\s*nourishment\s*\|[^|}]*\|([\s\S]*?)(?:\|\s*\w+\s*=|\}\})/i);
  return m ? m[1].split(/<br\s*\/?>|\n/i) : null;
}

/*
 * Food the API gives no effect text for (feasts, including the ascended gourmet foods, and a few
 * newer foods). The official wiki lists their effects, so read them from there, 50 pages a call.
 * A feast is stored under its own name, which is also the name of the food it serves for gourmet feasts.
 */
export async function wikiFood(names, getWiki, known = {}) {
  const out = {}, todo = names.filter(n => !(n in known));
  for (let i = 0; i < todo.length; i += 50) {
    const r = await getWiki(todo.slice(i, i + 50));
    for (const pg of Object.values(r?.query?.pages || {})) {
      const text = pg.revisions?.[0]?.slots?.main?.['*'] ?? pg.revisions?.[0]?.['*'];
      const lines = wikiNourishment(text), t = lines && foodText(pg.title, lines);
      if (t) out[pg.title] = t;
    }
  }
  return out;
}

async function wikiGet(titles) {
  const q = new URLSearchParams({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', format: 'json', origin: '*', titles: titles.join('|') });
  for (let k = 0; ; k++) {
    try { const r = await fetch(WIKI + '?' + q); if (r.ok) return r.json(); if (k >= 3) throw new Error(r.status); }
    catch (e) { if (k >= 3) throw e; }
    await new Promise(res => setTimeout(res, 1000 * (k + 1)));
  }
}

/*
 * Reads every item once (paged, about 370 requests) and keeps what Build Forge needs:
 * attribute budgets and armor defense per slot, plus the runes, sigils, relics, food,
 * utility consumables and infusions a level 80 character actually uses.
 */
export async function scanItems(get, log = () => {}) {
  const gear = { adj: { Exotic: {}, Ascended: {} }, def: { Exotic: {}, Ascended: {} }, two: TWO_HANDED.slice(0, 7).map(w => w === 'LongBow' ? 'Longbow' : w === 'ShortBow' ? 'Shortbow' : w) };
  const up = { rune: {}, sigil: {}, relic: {}, food: {}, util: {}, inf: {} }, noText = [];
  const take = it => {
    const d = it.details || {}, rar = it.rarity === 'Legendary' ? 'Ascended' : it.rarity;
    if (['Armor', 'Weapon', 'Trinket', 'Back'].includes(it.type) && it.level === 80 && gear.adj[rar] && d.attribute_adjustment) {
      let slot = it.type === 'Back' ? 'Back' : it.type === 'Weapon' ? (TWO_HANDED.includes(d.type) ? 'Two-handed' : 'One-handed') : GEAR_SLOT[d.type];
      // A few old items carry a smaller budget; the current one is the largest.
      if (slot) gear.adj[rar][slot] = Math.max(gear.adj[rar][slot] || 0, d.attribute_adjustment);
      if (it.type === 'Armor' && GEAR_SLOT[d.type] && d.weight_class && d.defense) {
        const w = gear.def[rar][d.weight_class] = gear.def[rar][d.weight_class] || {};
        if (!(d.type in w)) w[d.type] = d.defense;
      }
      if (it.type === 'Weapon' && d.type === 'Shield' && d.defense && !gear.def[rar].Shield) gear.def[rar].Shield = d.defense;
    }
    const nm = it.name;
    if (!nm) return;
    if (it.type === 'UpgradeComponent' && d.type === 'Rune' && it.rarity === 'Exotic' && /^Superior Rune of /.test(nm) && (d.bonuses || []).length === 6) up.rune[nm] = d.bonuses.map(b => clean(b));
    else if (it.type === 'UpgradeComponent' && d.type === 'Sigil' && it.rarity === 'Exotic' && /^Superior Sigil of /.test(nm)) up.sigil[nm] = cut(d.infix_upgrade?.buff?.description, 110);
    else if (it.type === 'Relic' && /^Relic of /.test(nm) && !(nm in up.relic)) up.relic[nm] = cut(it.description, 110);
    else if (it.type === 'UpgradeComponent' && (d.infusion_upgrade_flags || []).includes('Infusion') &&
      /^(\w+ \+\d+ Agony Infusion|\w+ WvW Infusion|(Mighty|Precise|Resilient|Vital|Malign|Healing|Expertise|Concentration|Ferocious|Mystic) Infusion|Crystal Infusion of .+)$/.test(nm)) {
      const at = (d.infix_upgrade?.attributes || []).filter(a => a.attribute !== 'AgonyResistance');
      const ar = (d.infix_upgrade?.attributes || []).find(a => a.attribute === 'AgonyResistance');
      if (at.length === 1 && ATTR[at[0].attribute]) up.inf[nm] = [at[0].attribute === 'Healing' ? 'Healing Power' : ATTR[at[0].attribute], at[0].modifier, ar ? ar.modifier : 0];
    } else if (it.type === 'Consumable' && (d.type === 'Food' || d.type === 'Utility') && it.level >= 80) {
      // Feasts and some newer foods have no effect text in the API; their names go to the wiki step.
      if (!d.description) { noText.push(nm); return; }
      const t = foodText(nm, d.description.split(/\n|<br>/));
      if (t) (d.type === 'Food' ? up.food : up.util)[nm] = t;
    }
  };
  const first = await get('items?page=0&page_size=200', true);
  const total = first.pages; first.list.forEach(take);
  const pages = []; for (let p = 1; p < total; p++) pages.push(p);
  let done = 1;
  const worker = async () => { while (pages.length) { const p = pages.shift(); (await get(`items?page=${p}&page_size=200`)).forEach(take); if (++done % 50 === 0) log(`items page ${done} of ${total}`); } };
  await Promise.all([worker(), worker(), worker()]);
  const sortObj = o => Object.fromEntries(Object.entries(o).sort((a, b) => a[0].localeCompare(b[0])));
  for (const k in up) up[k] = sortObj(up[k]);
  return { gear, up, noText: [...new Set(noText)].sort() };
}

/*
 * Attribute values per stat combination: [attribute, multiplier, trinket bonus] in the same
 * order as data.stats. A slot's value is round(budget * multiplier + bonus); armor and weapons
 * use bonus 0, ascended trinkets and backs use the bonus (checked against real items).
 */
export function statValues(all, chosenIds) {
  const out = {};
  for (const [name, id] of Object.entries(chosenIds)) {
    const s = all.find(x => x.id === id), keyOf = x => x.attributes.map(a => a.attribute).sort().join();
    const t = all.find(x => x.name === name && keyOf(x) === keyOf(s) && x.attributes.some(a => a.value > 0 && a.multiplier > 0));
    out[name] = [...s.attributes].sort((a, b) => (b.multiplier || 0) - (a.multiplier || 0)).map(a => [
      a.attribute === 'Healing' ? 'Healing Power' : ATTR[a.attribute] || a.attribute, a.multiplier,
      t ? t.attributes.find(x => x.attribute === a.attribute)?.value || 0 : 0]);
  }
  return out;
}

// Fetch one API path. With pages set, also return the X-Page-Total header. Retries busy responses.
async function apiGet(path, pages) {
  for (let tryNo = 0; ; tryNo++) {
    const r = await fetch(API + path);
    if (r.ok) { const list = await r.json(); return pages ? { list, pages: +r.headers.get('X-Page-Total') } : list; }
    if (tryNo >= 4 || ![429, 500, 502, 503, 504].includes(r.status)) throw new Error(`${r.status} ${r.statusText} for ${path}`);
    await new Promise(z => setTimeout(z, 2000 * (tryNo + 1)));
  }
}

export async function buildData(get = apiGet, log = () => {}, getWiki = wikiGet) {
  // Fetch many ids in batches of 200 (the API limit).
  async function many(endpoint, ids) {
    ids = [...new Set(ids)].filter(Boolean);
    const out = [];
    for (let i = 0; i < ids.length; i += 200) {
      const part = ids.slice(i, i + 200);
      out.push(...await get(`${endpoint}?ids=${part.join(',')}&v=latest`));
    }
    return out;
  }
  const byId = list => new Map(list.map(x => [x.id, x]));
  // Strip the API's markup (<c=@reminder>…</c>, <br>), then shorten to max characters.
  const text = cut;
  const recharge = sk => (sk?.facts || []).find(f => f.type === 'Recharge')?.value || 0;

  log('build');
  const v = (await get('build')).id;

  log('professions');
  const profs = await get('professions?ids=all&v=latest');

  log('specializations and traits');
  const specs = byId(await many('specializations', profs.flatMap(p => p.specializations)));
  const traits = byId(await many('traits', [...specs.values()].flatMap(s => [...s.minor_traits, ...s.major_traits])));
  const specName = id => (id && specs.get(id)?.name) || 0;

  log('legends');
  const legends = await get('legends?ids=all');

  log('skills');
  const skillIds = [];
  for (const p of profs) {
    for (const s of p.skills) if (SLOT[s.type]) skillIds.push(s.id);
    for (const w of Object.values(p.weapons)) for (const s of w.skills) skillIds.push(s.id);
    for (const [, id] of p.skills_by_palette || []) skillIds.push(id);
  }
  for (const l of legends) skillIds.push(l.swap, l.heal, l.elite, ...(l.utilities || []));
  const skills = byId(await many('skills', skillIds));

  const skillInfo = {};
  const addInfo = sk => { if (sk && !(sk.name in skillInfo)) skillInfo[sk.name] = [text(sk.description, MAX.skill), recharge(sk)]; };

  const prof = {};
  for (const p of profs) {
    const palette = new Map((p.skills_by_palette || []).map(([pal, id]) => [id, pal]));

    const pSpecs = p.specializations.map(id => specs.get(id)).filter(Boolean).sort((a, b) => a.id - b.id).map(s => ({
      id: s.id,
      n: s.name,
      e: s.elite ? 1 : 0,
      mi: s.minor_traits.map(id => traits.get(id)?.name || ''),
      ma: s.major_traits.map(id => { const t = traits.get(id); return [t?.name || '', text(t?.description, MAX.trait)]; }),
      // Stat bonuses by trait name (see traitBonus); only traits that have any.
      b: Object.fromEntries([...s.minor_traits, ...s.major_traits].map(id => traits.get(id)).filter(Boolean)
        .map(t => [t.name, traitBonus(t)]).filter(([, v]) => v.length)),
    }));

    // Heal, utility and elite skills, keyed by palette id (what chat codes use).
    // Skills without a palette id cannot go in a chat code, so they are left out.
    const pSkills = [];
    for (const s of p.skills) {
      if (!SLOT[s.type] || !palette.has(s.id)) continue;
      const sk = skills.get(s.id); if (!sk) continue;
      pSkills.push([palette.get(s.id), sk.name, SLOT[s.type], specName(sk.specialization), (sk.categories || [])[0] || '']);
      addInfo(sk);
    }
    // Revenant legend skills are not all listed under the profession's skills; add any with a palette id.
    if (p.name === 'Revenant') {
      for (const l of legends) {
        for (const [id, slot] of [[l.heal, 'H'], [l.elite, 'E'], ...(l.utilities || []).map(u => [u, 'U'])]) {
          const sk = skills.get(id);
          if (!sk || !palette.has(id) || pSkills.some(x => x[0] === palette.get(id))) continue;
          pSkills.push([palette.get(id), sk.name, slot, specName(sk.specialization), (sk.categories || [])[0] || '']);
          addInfo(sk);
        }
      }
    }
    pSkills.sort((a, b) => a[0] - b[0]);

    // Land weapons. Spear is flagged Aquatic but is also a land weapon since Janthir Wilds.
    const weapons = [], wskills = {};
    for (const [name, w] of Object.entries(p.weapons)) {
      if (w.flags.includes('Aquatic') && name !== 'Spear') continue;
      const f = w.flags;
      const hand = f.includes('TwoHand') ? 2 : (f.includes('Mainhand') ? 'M' : '') + (f.includes('Offhand') ? 'O' : '');
      weapons.push([name, hand, specName(w.specialization)]);
      wskills[name] = w.skills.map(s => {
        const sk = skills.get(s.id);
        return [s.slot.replace('Weapon_', ''), sk?.name || '', text(sk?.description, MAX.weapon), s.attunement || s.offhand || '', recharge(sk)];
      }).sort((a, b) => a[0] - b[0]);
    }

    prof[p.name] = { code: p.code, specs: pSpecs, skills: pSkills, weapons, wskills };
  }

  // Revenant legends. Palette ids come from the Revenant profession; 0 where the API has none.
  const rev = profs.find(p => p.name === 'Revenant');
  const revPal = new Map((rev?.skills_by_palette || []).map(([pal, id]) => [id, pal]));
  const nm = id => skills.get(id)?.name || '';
  const legendsOut = legends
    .map(l => {
      [l.heal, l.elite, ...(l.utilities || [])].forEach(id => addInfo(skills.get(id)));
      return {
        id: l.id,
        code: l.code ?? Number(String(l.id).replace(/\D/g, '')),
        n: nm(l.swap),
        up: (l.utilities || []).map(id => revPal.get(id) || 0),
        hp: revPal.get(l.heal) || 0,
        ep: revPal.get(l.elite) || 0,
        spec: specName(skills.get(l.swap)?.specialization),
        sw: l.swap,
        sk: { h: nm(l.heal), u: (l.utilities || []).map(nm), e: nm(l.elite) },
      };
    })
    .filter(l => l.n)
    .sort((a, b) => a.code - b.code);

  log('pets');
  const pets = (await get('pets?ids=all')).map(p => [p.id, p.name]).sort((a, b) => a[0] - b[0]);

  // Equipment stat combinations: one entry per name with 3 or more attributes, in API order.
  // Combined names such as "Dire and Rabid" are left out. Attributes are listed major first
  // (highest multiplier), taken from the first entry of that name that has multipliers.
  log('itemstats');
  const stats = {}, allStats = await many('itemstats', await get('itemstats'));
  for (const s of allStats) {
    if (!s.name || s.name.includes(' and ') || s.attributes.length < 3) continue;
    if (s.name in stats && stats[s.name].ranked) continue;
    const ranked = s.attributes.some(a => a.multiplier > 0);
    const attrs = [...s.attributes].sort((a, b) => (b.multiplier || 0) - (a.multiplier || 0));
    stats[s.name] = { ranked, id: s.id, list: attrs.map(a => ATTR[a.attribute] || a.attribute) };
  }
  const statv = statValues(allStats, Object.fromEntries(Object.entries(stats).filter(([, x]) => x.ranked).map(([k, x]) => [k, x.id])));
  for (const k in stats) stats[k] = stats[k].list;

  log('items (runes, sigils, relics, food, utility, infusions, gear budgets)');
  const { gear, up, noText } = await scanItems(get, log);
  if (getWiki) {
    log(`wiki effects for ${noText.length} foods without API text`);
    Object.assign(up.food, await wikiFood(noText, getWiki, up.food));
    up.food = Object.fromEntries(Object.entries(up.food).sort((a, b) => a[0].localeCompare(b[0])));
  }

  return { v, prof, legends: legendsOut, pets, skillInfo, stats, statv, gear, up };
}

// Command line entry point (Node only)
if (typeof process !== 'undefined' && process.argv?.[1] && import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href) {
  const { writeFile } = await import('node:fs/promises');
  const { fileURLToPath } = await import('node:url');
  const out = process.argv[2] || fileURLToPath(new URL('../data.json', import.meta.url));
  const data = await buildData(undefined, step => console.error('Fetching ' + step + '…'));
  await writeFile(out, JSON.stringify(data));
  const n = Object.values(data.prof).reduce((a, p) => a + p.specs.length, 0);
  console.error(`Wrote ${out}: API build ${data.v}, ${Object.keys(data.prof).length} professions, ${n} specializations, ${Object.keys(data.skillInfo).length} skill descriptions, ${Object.keys(data.stats).length} stat combos, ` +
    Object.entries(data.up).map(([k, o]) => `${Object.keys(o).length} ${k}`).join(', ') + '.');
}
