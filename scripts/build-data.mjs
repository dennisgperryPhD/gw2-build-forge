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
// Descriptions are cut at a word boundary to keep data.json small (the model reads it).
const MAX = { trait: 109, weapon: 95, skill: 110 };

// API attribute keys -> names players know
const ATTR = {
  Power: 'Power', Precision: 'Precision', Toughness: 'Toughness', Vitality: 'Vitality',
  CritDamage: 'Ferocity', ConditionDamage: 'Condition Damage', Healing: 'Healing Power',
  BoonDuration: 'Concentration', ConditionDuration: 'Expertise',
};
const SLOT = { Heal: 'H', Utility: 'U', Elite: 'E' };

export async function buildData(get = path => fetch(API + path).then(r => {
  if (!r.ok) throw new Error(`${r.status} ${r.statusText} for ${path}`);
  return r.json();
}), log = () => {}) {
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
  const text = (s, max) => {
    s = String(s || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/\.(?=[A-Z])/g, '. ').replace(/\s+/g, ' ').trim();
    if (s.length <= max) return s;
    return s.slice(0, max).replace(/\s\S*$/, '').replace(/[,;:]+$/, '').trimEnd() + '…';
  };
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
  const stats = {};
  for (const s of await many('itemstats', await get('itemstats'))) {
    if (!s.name || s.name.includes(' and ') || s.attributes.length < 3) continue;
    if (s.name in stats && stats[s.name].ranked) continue;
    const ranked = s.attributes.some(a => a.multiplier > 0);
    const attrs = [...s.attributes].sort((a, b) => (b.multiplier || 0) - (a.multiplier || 0));
    stats[s.name] = { ranked, list: attrs.map(a => ATTR[a.attribute] || a.attribute) };
  }
  for (const k in stats) stats[k] = stats[k].list;

  return { v, prof, legends: legendsOut, pets, skillInfo, stats };
}

// Command line entry point (Node only)
if (typeof process !== 'undefined' && process.argv?.[1] && import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href) {
  const { writeFile } = await import('node:fs/promises');
  const { fileURLToPath } = await import('node:url');
  const out = process.argv[2] || fileURLToPath(new URL('../data.json', import.meta.url));
  const data = await buildData(undefined, step => console.error('Fetching ' + step + '…'));
  await writeFile(out, JSON.stringify(data));
  const n = Object.values(data.prof).reduce((a, p) => a + p.specs.length, 0);
  console.error(`Wrote ${out}: API build ${data.v}, ${Object.keys(data.prof).length} professions, ${n} specializations, ${Object.keys(data.skillInfo).length} skill descriptions, ${Object.keys(data.stats).length} stat combos.`);
}
