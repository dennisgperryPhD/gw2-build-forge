/* Build Forge core: data access, validation and chat code encoding. No DOM. */
(function (root) {
  const PCODE = { Guardian: 1, Warrior: 2, Engineer: 3, Ranger: 4, Thief: 5, Elementalist: 6, Mesmer: 7, Necromancer: 8, Revenant: 9 };
  const TIER = ['Adept', 'Master', 'Grandmaster'];
  let D = null;
  const norm = s => String(s || '').toLowerCase().replace(/[“”"'’!.]/g, '').replace(/^juvenile /, '').replace(/^legendary /, '').replace(/\s+/g, ' ').trim();

  function load(data) { D = data; return D; }
  const profs = () => Object.keys(D.prof);
  const P = name => D.prof[name];
  const specByName = (prof, n) => P(prof).specs.find(s => norm(s.n) === norm(n));
  const elites = prof => P(prof).specs.filter(s => s.e).map(s => s.n);
  const legendsFor = () => D.legends;
  const legendLabel = l => ({ 1: 'Glint (Dragon)', 2: 'Shiro (Assassin)', 3: 'Jalis (Dwarf)', 4: 'Mallyx (Demon)', 5: 'Kalla (Renegade)', 6: 'Ventari (Centaur)', 7: 'Alliance', 8: 'Entity' })[l.code] || l.n;
  const findLegend = n => D.legends.find(l => norm(l.n) === norm(n) || norm(legendLabel(l)) === norm(n) || norm(legendLabel(l)).startsWith(norm(n)) || norm(l.n).includes(norm(n)));
  const findPet = n => D.pets.find(p => norm(p[1]) === norm(n));

  const info = n => (D.skillInfo || {})[n] || (D.skillInfo || {})[Object.keys(D.skillInfo || {}).find(k => norm(k) === norm(n))];
  const statKey = n => norm(n).replace(/s$/, '');
  const findStat = n => Object.keys(D.stats || {}).find(k => statKey(k) === statKey(n));
  const statsText = () => Object.entries(D.stats || {}).map(([k, a]) => `${k} (${a.join(', ')})`).join('; ');
  const ARMOR = ['Helm', 'Shoulders', 'Coat', 'Gloves', 'Leggings', 'Boots'], TRINK = ['Back', 'Accessory 1', 'Accessory 2', 'Amulet', 'Ring 1', 'Ring 2'];

  function overview() {
    return profs().map(p => `${p}: elites ${elites(p).join(', ')}; core ${P(p).specs.filter(s => !s.e).map(s => s.n).join(', ')}`).join('\n');
  }

  function profText(prof) {
    const p = P(prof); if (!p) throw new Error('Unknown profession ' + prof + '. Use one of ' + profs().join(', '));
    const L = [`PROFESSION ${prof} (API build ${D.v}). Pick exactly 3 specializations; at most one elite, and it goes in slot 3. Pick exactly one major trait per tier.`];
    for (const s of p.specs) {
      L.push(`\n## ${s.n} [${s.e ? 'ELITE' : 'core'}]${s.w ? ' weapon trait: ' + s.w : ''}  minors: ${s.mi.join('; ')}`);
      for (let t = 0; t < 3; t++) L.push(`  ${TIER[t]}: ` + s.ma.slice(t * 3, t * 3 + 3).map(m => `${m[0]} (${m[1]})`).join(' | '));
    }
    if (prof !== 'Revenant') {
      for (const [k, lab] of [['H', 'Heal'], ['U', 'Utility'], ['E', 'Elite']])
        L.push(`\n${lab} skills:\n` + p.skills.filter(s => s[2] === k).map(s => { const i = info(s[1]); return '- ' + s[1] + (s[3] ? ` [needs ${s[3]}]` : '') + (s[4] ? ` {${s[4]}}` : '') + (i ? ` ${i[1] ? i[1] + 's' : ''}: ${i[0]}` : ''); }).join('\n'));
    } else {
      L.push('\nRevenant skills come from 2 legends. Legends: ' + D.legends.map(l => `${l.n} = ${legendLabel(l)}${l.spec ? ` [needs ${l.spec}]` : ''}`).join('; ') + '. Leave heal, utilities and elite_skill empty.');
      for (const l of D.legends) if (l.sk) L.push(`- ${legendLabel(l)} skills: ` + [['heal', l.sk.h], ...l.sk.u.map(u => ['utility', u]), ['elite', l.sk.e]].map(([t, n]) => { const i = info(n); return `${n} (${t}${i && i[1] ? ', ' + i[1] + 's' : ''}${i ? ': ' + i[0] : ''})`; }).join(' | '));
    }
    L.push('\nWeapons (M main hand, O off hand, MO either, 2 two-handed; [from X] weapons came with elite spec X and any specialization can use them through Weaponmaster Training, which needs Secrets of the Obscure): ' + p.weapons.map(w => `${w[0]} ${w[1]}${w[2] ? ` [from ${w[2]}]` : ''}`).join('; '));
    L.push('\nWEAPON SKILLS (slot: name, cooldown s, effect). Main hand gives 1-3, off hand 4-5, two-handed 1-5.' +
      (prof === 'Elementalist' ? ' Elementalist skills change by attunement.' : '') + (prof === 'Thief' ? ' Thief skill 3 depends on the off hand (dual wield).' : '') + (prof === 'Engineer' || prof === 'Elementalist' ? ' No weapon swap: set 2 stays empty.' : ''));
    for (const [w, ss] of Object.entries(p.wskills || {}))
      L.push(`- ${w}: ` + ss.map(s => `${s[0]}${s[3] ? '/' + s[3] : ''} ${s[1]}${s[4] ? ` ${s[4]}s` : ''} (${s[2]})`).join(' | '));
    if (prof === 'Ranger') L.push('\nPets: ' + D.pets.map(x => x[1].replace(/^Juvenile /, '')).join('; '));
    return L.join('\n');
  }

  function validate(b) {
    const E = [], W = [];
    const out = { prof: null, specs: [], pals: [0, 0, 0, 0, 0], pets: [0, 0], legends: [0, 0], legendObjs: [] };
    if (!b || typeof b !== 'object') return { errors: ['Build is not an object'], warnings: W, out };
    const prof = profs().find(p => norm(p) === norm(b.profession));
    if (!prof) return { errors: [`Unknown profession "${b.profession}"`], warnings: W, out };
    out.prof = prof; const p = P(prof);
    let specs = Array.isArray(b.specializations) ? b.specializations.slice(0, 3) : [];
    if (specs.length !== 3) E.push('Need exactly 3 specializations');
    const resolved = specs.map(x => ({ x, s: specByName(prof, x && x.name) }));
    resolved.forEach(r => { if (!r.s) E.push(`"${r.x && r.x.name}" is not a ${prof} specialization`); });
    const el = resolved.filter(r => r.s && r.s.e);
    if (el.length > 1) E.push('Only one elite specialization is allowed');
    if (el.length === 1 && resolved[2] !== el[0]) { resolved.splice(resolved.indexOf(el[0]), 1); resolved.push(el[0]); W.push('Moved the elite specialization to slot 3'); }
    const ids = resolved.filter(r => r.s).map(r => r.s.id);
    if (new Set(ids).size !== ids.length) E.push('A specialization is used twice');
    const chosen = resolved.filter(r => r.s).map(r => r.s.n);
    for (const r of resolved) {
      if (!r.s) continue;
      const tr = Array.isArray(r.x.traits) ? r.x.traits : [];
      const choice = [0, 0, 0];
      for (let t = 0; t < 3; t++) {
        const want = tr[t]; const tier = r.s.ma.slice(t * 3, t * 3 + 3);
        const i = tier.findIndex(m => norm(m[0]) === norm(want));
        if (i < 0) {
          const any = r.s.ma.findIndex(m => norm(m[0]) === norm(want));
          E.push(any >= 0 ? `${r.s.n}: "${want}" is a ${TIER[Math.floor(any / 3)]} trait, not ${TIER[t]}` : `${r.s.n} ${TIER[t]}: "${want || '(empty)'}" is not one of ${tier.map(m => m[0]).join(', ')}`);
        } else choice[t] = i + 1;
      }
      out.specs.push({ id: r.s.id, name: r.s.n, elite: r.s.e, choice });
    }
    const eliteSpec = el[0] && el[0].s.n;
    if (b.elite && norm(b.elite) !== norm(eliteSpec || 'core') && !(norm(b.elite) === 'none' && !eliteSpec)) W.push(`Header says ${b.elite} but the specializations say ${eliteSpec || 'core'}`);
    if (prof !== 'Revenant') {
      const want = [['H', b.heal, 'Heal'], ['U', (b.utilities || [])[0], 'Utility 1'], ['U', (b.utilities || [])[1], 'Utility 2'], ['U', (b.utilities || [])[2], 'Utility 3'], ['E', b.elite_skill, 'Elite']];
      want.forEach(([k, n, lab], i) => {
        const s = p.skills.find(x => x[2] === k && norm(x[1]) === norm(n));
        if (!s) { const o = p.skills.find(x => norm(x[1]) === norm(n)); E.push(o ? `${lab}: "${n}" is not a ${lab.replace(/ \d/, '').toLowerCase()} skill` : `${lab}: "${n || '(empty)'}" is not a ${prof} skill`); return; }
        if (s[3] && !chosen.includes(s[3])) E.push(`${lab}: ${s[1]} needs the ${s[3]} specialization`);
        out.pals[i] = s[0];
      });
      const u = out.pals.slice(1, 4).filter(Boolean); if (new Set(u).size !== u.length) E.push('A utility skill is slotted twice');
    } else {
      const lg = (b.legends || []).slice(0, 2).map(findLegend);
      if (lg.length < 2 || lg.some(x => !x)) E.push('Revenant needs 2 valid legends: ' + D.legends.map(legendLabel).join(', '));
      else {
        if (lg[0] === lg[1]) E.push('The two legends must differ');
        lg.forEach(l => { if (l.spec && !chosen.includes(l.spec)) E.push(`${legendLabel(l)} needs the ${l.spec} specialization`); });
        out.legends = lg.map(l => l.code); out.legendObjs = lg; out.pals = [lg[0].hp, ...lg[0].up, lg[0].ep];
        if (!lg[0].hp) W.push('The chat code sets the legends; slot your legend skills in game if they show empty');
      }
    }
    if (prof === 'Ranger') {
      const pt = (b.pets || []).slice(0, 2).map(findPet);
      if (pt.length < 2 || pt.some(x => !x)) E.push('Ranger needs 2 valid pets');
      else out.pets = pt.map(x => x[0]);
    }
    const ws = b.weapons || {};
    ['set1', 'set2'].forEach((k, si) => {
      const set = (ws[k] || []).filter(Boolean);
      if (!set.length) { if (si === 0) E.push('Weapon set 1 is empty'); return; }
      const w = set.map(n => p.weapons.find(x => norm(x[0]) === norm(n)));
      w.forEach((x, i) => { if (!x) E.push(`${prof} cannot use "${set[i]}"`); else if (x[2] && !chosen.includes(x[2])) W.push(`${x[0]} comes from the ${x[2]} specialization; without it equipped you need Weaponmaster Training (Secrets of the Obscure)`); });
      if (w.every(Boolean)) {
        if (w.length === 1 && w[0][1] !== 2 && !(prof === 'Elementalist' || prof === 'Engineer')) W.push(`Set ${si + 1}: ${w[0][0]} is one-handed and has no off hand`);
        if (w.length === 2) {
          if (w[0][1] === 2 || w[1][1] === 2) E.push(`Set ${si + 1}: a two-handed weapon cannot be paired`);
          if (!String(w[0][1]).includes('M')) E.push(`Set ${si + 1}: ${w[0][0]} is not a main hand weapon for ${prof}`);
          if (!String(w[1][1]).includes('O')) E.push(`Set ${si + 1}: ${w[1][0]} is not an off hand weapon for ${prof}`);
        }
      }
    });
    if ((prof === 'Elementalist' || prof === 'Engineer') && (ws.set2 || []).filter(Boolean).length) W.push(`${prof} has no weapon swap outside special cases; set 2 is ignored in game`);
    const eq = b.equipment;
    if (eq) {
      for (const [grp, slots] of [['armor', ARMOR], ['trinkets', TRINK]]) slots.forEach(sl => {
        const v = eq[grp] && eq[grp][sl];
        if (!v) W.push(`Equipment: ${sl} has no stats`); else if (!findStat(v)) E.push(`Equipment ${sl}: "${v}" is not a stat combination in game data`);
      });
      Object.entries(eq.weapons || {}).forEach(([sl, v]) => { if (v && !findStat(v)) E.push(`Equipment ${sl}: "${v}" is not a stat combination in game data`); });
      checkUpgrades(eq, prof, [ws.set1 || [], ws.set2 || []], E, W);
    }
    if (prof !== 'Revenant') (b.utility_swaps || []).forEach(sw => {
      const s = p.skills.find(x => norm(x[1]) === norm(sw.in));
      if (!s) W.push(`Utility swap: "${sw.in}" is not a ${prof} skill`); else if (s[3] && !chosen.includes(s[3])) W.push(`Utility swap: ${s[1]} needs ${s[3]}`);
    });
    const plan = Array.isArray(b.weapon_plan) ? b.weapon_plan : [];
    plan.forEach((wp, i) => {
      const set = ws[i === 0 ? 'set1' : 'set2'] || []; const names = kit(prof, set).map(k => norm(k.name));
      (wp.key_skills || []).forEach(k => { if (!names.includes(norm(k))) W.push(`Weapon plan ${i + 1}: "${k}" is not a skill on ${set.filter(Boolean).join(' + ') || 'that set'}`); });
    });
    (b.weapon_alternatives || []).forEach(a => (a.set || []).forEach(n => { if (n && !p.weapons.some(x => norm(x[0]) === norm(n))) W.push(`Alternative loadout: ${prof} cannot use "${n}"`); }));
    return { errors: E, warnings: W, out };
  }

  /* ---------- Upgrades and consumables (runes, sigils, relics, food, utility, infusions) ---------- */
  const UPK = { rune: 'rune', sigil: 'sigil', relic: 'relic', food: 'food', utility: 'util', util: 'util', infusion: 'inf', inf: 'inf' };
  const upList = kind => (D.up || {})[UPK[kind]] || {};
  const upNorm = n => norm(n).replace(/^superior /, '').replace(/^(rune|sigil|relic) of (the )?/, '$1 of ');
  // Canonical game name for an upgrade, or undefined if the game has no such item.
  function findUp(kind, n) {
    if (!n) return; const L = upList(kind), k = upNorm(n);
    return Object.keys(L).find(x => upNorm(x) === k) || Object.keys(L).find(x => upNorm(x) === upNorm((kind === 'rune' ? 'Rune of ' : kind === 'sigil' ? 'Sigil of ' : kind === 'relic' ? 'Relic of ' : '') + n));
  }
  const splitList = v => (Array.isArray(v) ? v : String(v || '').split(/\s+\+\s+|\s*[,;\/]\s*|\s+and\s+/)).map(x => String(x).trim()).filter(Boolean);
  // "16x Mighty WvW Infusion, 2 Precise WvW Infusion" or [{name, count}] -> [{name, count, given}]
  function parseInfusions(v) {
    const parts = Array.isArray(v) ? v.map(x => typeof x === 'string' ? x : `${x.count || ''}x ${x.name || ''}`) : String(v || '').split(/\s*[,;]\s*|\s+and\s+/);
    return parts.map(x => String(x).trim()).filter(Boolean).map(x => {
      let m = x.match(/^(\d+)\s*[x×]?\s+(.+)$/i) || x.match(/^(.+?)\s*[x×]\s*(\d+)$/i);
      if (m && /^\d+$/.test(m[2])) m = [m[0], m[2], m[1]];
      return m ? { name: m[2].trim(), count: +m[1], given: true } : { name: x, count: 0, given: false };
    });
  }
  function upgradesText(kind) {
    const L = upList(kind);
    if (UPK[kind] === 'rune') return Object.entries(L).map(([n, b]) => `${n}: ${b.join(', ')}`).join('\n');
    if (UPK[kind] === 'inf') return Object.entries(L).map(([n, a]) => `${n}: +${a[1]} ${a[0]}${a[2] ? `, +${a[2]} Agony Resistance` : ''}`).join('\n');
    return Object.entries(L).map(([n, t]) => `${n}: ${t}`).join('\n');
  }
  function checkUpgrades(eq, prof, sets, E, W) {
    if (!D.up) return;
    if (eq.rune && !findUp('rune', eq.rune)) E.push(`Equipment rune: "${eq.rune}" is not a Superior Rune in game data`);
    [['sigils_set1', 0], ['sigils_set2', 1]].forEach(([k, i]) => {
      const list = splitList(eq[k]); if (!list.length) return;
      if (i === 1 && !(sets[1] || []).filter(Boolean).length) return;
      list.forEach(n => { if (!findUp('sigil', n)) E.push(`Equipment sigils, set ${i + 1}: "${n}" is not a Superior Sigil in game data`); });
      if (list.length > 2) E.push(`Equipment sigils, set ${i + 1}: a weapon set holds at most 2 sigils`);
      const c = list.map(n => findUp('sigil', n)).filter(Boolean); if (new Set(c).size < c.length) W.push(`Sigils, set ${i + 1}: the same sigil twice does not stack`);
    });
    if (eq.relic && !findUp('relic', eq.relic)) E.push(`Equipment relic: "${eq.relic}" is not a relic in game data`);
    if (eq.food && !findUp('food', eq.food)) E.push(`Equipment food: "${eq.food}" is not a level 80 food with combat effects in game data`);
    if (eq.utility && !findUp('utility', eq.utility)) E.push(`Equipment utility: "${eq.utility}" is not a level 80 utility consumable in game data`);
    const inf = parseInfusions(eq.infusions);
    inf.forEach(x => { if (!findUp('infusion', x.name)) E.push(`Equipment infusions: "${x.name}" is not a stat infusion in game data (use e.g. "18x Mighty WvW Infusion")`); });
    const n = inf.reduce((a, x) => a + (x.count || 0), 0); if (n > 18) W.push(`Infusions: ${n} listed, but a full ascended set has 18 slots`);
  }

  /* ---------- Attribute totals ---------- */
  // Base health at level 80 and armor weight by profession (from the GW2 wiki; the API does not list them).
  const PBASE = { Guardian: [1645, 'Heavy'], Warrior: [9212, 'Heavy'], Revenant: [5922, 'Heavy'], Engineer: [5922, 'Medium'], Ranger: [5922, 'Medium'], Thief: [1645, 'Medium'], Elementalist: [1645, 'Light'], Mesmer: [5922, 'Light'], Necromancer: [9212, 'Light'] };
  const ATTRS = ['Power', 'Precision', 'Toughness', 'Vitality', 'Ferocity', 'Condition Damage', 'Expertise', 'Concentration', 'Healing Power'];
  const ANAME = s => { const k = norm(s).replace(/^healing$/, 'healing power'); return ATTRS.find(a => norm(a) === k); };
  const SLOTADJ = { Helm: 'Helm', Shoulders: 'Shoulders', Coat: 'Coat', Gloves: 'Gloves', Leggings: 'Leggings', Boots: 'Boots', Back: 'Back', 'Accessory 1': 'Accessory', 'Accessory 2': 'Accessory', Amulet: 'Amulet', 'Ring 1': 'Ring', 'Ring 2': 'Ring' };
  // One bonus line ("+100 Power", "+10% Boon Duration", "Gain Power Equal to 3% of Your Precision") -> effect, or null.
  function parseLine(l) {
    l = String(l || '').trim().replace(/\.$/, ''); let m;
    if ((m = l.match(/^\+(\d+) to All (Stats|Attributes)$/i))) return { all: +m[1] };
    if ((m = l.match(/^\+(\d+) ([A-Za-z ]+)$/)) && ANAME(m[2])) return { a: ANAME(m[2]), v: +m[1] };
    if ((m = l.match(/^\+(\d+)% (Boon|Condition) Duration$/i))) return { [m[2].toLowerCase() === 'boon' ? 'bd' : 'cd']: +m[1] };
    if ((m = l.match(/^\+(\d+)% Critical (Hit )?Chance$/i))) return { crit: +m[1] };
    if ((m = l.match(/^Gain ([A-Za-z ]+?) Equal to (\d+(?:\.\d+)?)% of Your ([A-Za-z ]+)$/i)) && ANAME(m[1]) && ANAME(m[3])) return { conv: [ANAME(m[1]), +m[2], ANAME(m[3])] };
    return null;
  }

  /*
   * Attribute totals for a build at level 80 with one weapon set active.
   * Order: base 1000/0 -> gear -> runes, infusions, food -> unconditional trait bonuses ->
   * conversions (traits and utility), which read the totals before trait bonuses and conversions.
   */
  function attributes(b, setNo = 1) {
    const out = { total: {}, derived: {}, parts: [], possible: [], effects: [], notes: [], approx: [] };
    const prof = profs().find(p => norm(p) === norm(b && b.profession)); if (!prof || !D.statv) return null;
    const eq = b.equipment || {}, rar = norm(eq.rarity) === 'exotic' ? 'Exotic' : 'Ascended', adj = D.gear.adj[rar];
    const T = Object.fromEntries(ATTRS.map(a => [a, ['Power', 'Precision', 'Toughness', 'Vitality'].includes(a) ? 1000 : 0]));
    const pct = { bd: 0, cd: 0, crit: 0 }, part = (label, add) => { const o = {}; for (const [a, v] of Object.entries(add)) if (v) { T[a] += v; o[a] = (o[a] || 0) + v; } if (Object.keys(o).length) out.parts.push([label, o]); };
    out.parts.push(['Level 80 base', { Power: 1000, Precision: 1000, Toughness: 1000, Vitality: 1000 }]);
    // Gear
    const g = {}, addStat = (stat, budget) => { const k = findStat(stat); const sv = k && D.statv[k]; if (!sv) return false;
      sv.forEach(([a, m, tv]) => { g[a] = (g[a] || 0) + Math.round(budget * m + (budget && tv && trinket ? tv : 0)); }); return true; };
    let trinket = false, missing = [];
    for (const sl of ARMOR) { const v = eq.armor && eq.armor[sl]; if (!v || !addStat(v, adj[SLOTADJ[sl]])) missing.push(sl); }
    trinket = rar === 'Ascended';
    for (const sl of TRINK) { const v = eq.trinkets && eq.trinkets[sl]; if (!v || !addStat(v, adj[SLOTADJ[sl]])) missing.push(sl); }
    trinket = false;
    const set = ((b.weapons || {})['set' + setNo] || []).filter(Boolean), p = P(prof);
    const wInfo = set.map(n => p.weapons.find(x => norm(x[0]) === norm(n))).filter(Boolean);
    wInfo.forEach((w, i) => { const two = w[1] === 2, key = `Set ${setNo} ${i ? 'off' : 'main'}`, v = eq.weapons && eq.weapons[key];
      if (!v || !addStat(v, adj[two ? 'Two-handed' : 'One-handed'])) missing.push(key + ' weapon'); });
    if (wInfo.length === 1 && wInfo[0][1] !== 2) out.notes.push(`Set ${setNo} has no off-hand weapon, so its stats are missing from the total.`);
    part(`Gear (${rar.toLowerCase()})`, g);
    if (missing.length) out.notes.push('No stats set for: ' + missing.join(', ') + '.');
    // Rune (6 pieces)
    const rune = findUp('rune', eq.rune), effects = [];
    const apply = (label, lines) => { const add = {}; lines.forEach(l => { const r = parseLine(l);
      if (!r) { if (l) effects.push(`${label}: ${l}`); return; }
      if (r.all) ATTRS.slice(0, 9).forEach(a => add[a] = (add[a] || 0) + r.all);
      if (r.a) add[r.a] = (add[r.a] || 0) + r.v; if (r.bd) pct.bd += r.bd; if (r.cd) pct.cd += r.cd; if (r.crit) pct.crit += r.crit;
      if (r.conv) conv.push([label, ...r.conv]); }); part(label, add); };
    const conv = [];
    if (rune) apply(rune.replace(/^Superior /, '') + ' (6)', D.up.rune[rune]);
    // Sigils on the active set
    splitList(eq['sigils_set' + setNo]).map(n => findUp('sigil', n)).filter(Boolean).forEach(sg => {
      const r = parseLine(D.up.sigil[sg]); if (r && (r.bd || r.cd || r.crit)) { if (r.bd) pct.bd += r.bd; if (r.cd) pct.cd += r.cd; if (r.crit) pct.crit += r.crit; out.parts.push([sg.replace(/^Superior /, ''), r.bd ? { 'Boon duration': r.bd + '%' } : r.cd ? { 'Condition duration': r.cd + '%' } : { 'Critical chance': r.crit + '%' }]); }
      else if (/charge of \+\d+/i.test(D.up.sigil[sg])) out.possible.push(`${sg.replace(/^Superior /, '')}: up to 25 stacks on kills (${D.up.sigil[sg].match(/\+\d+ [a-z ]+?(?= each)/i)?.[0] || 'stat'} each)`); });
    // Infusions
    let ar = 0; const infAdd = {};
    parseInfusions(eq.infusions).forEach(x => { const k = findUp('infusion', x.name); if (!k) return; const [a, v, agony] = D.up.inf[k];
      const n = x.given ? x.count : 18; if (!x.given) out.approx.push(`Infusions: no count given for ${k}, so 18 are assumed.`);
      infAdd[a] = (infAdd[a] || 0) + v * n; ar += agony * n; });
    part('Infusions', infAdd);
    // Food and utility
    const food = findUp('food', eq.food), util = findUp('utility', eq.utility);
    if (food) apply(food, D.up.food[food].split('; '));
    if (util) apply(util, D.up.util[util].split('; '));
    // Conversions read gear, runes, sigils, infusions and food, not trait bonuses (as gw2skills.net does).
    const before = { ...T };
    // Traits: minors of each chosen spec plus the chosen majors
    const tAdd = {}, chosen = (b.specializations || []).map(x => ({ x, s: specByName(prof, x && x.name) })).filter(r => r.s);
    for (const { x, s } of chosen) {
      const names = [...s.mi, ...(x.traits || []).map(t => { const m = s.ma.find(q => norm(q[0]) === norm(t)); return m && m[0]; }).filter(Boolean)];
      for (const tn of names) for (const bo of (s.b || {})[tn] || []) {
        const [a, v, cond, s0, alt] = bo, src = s0 || '';
        if (cond) { out.possible.push(`${tn} (${s.n}): ${a === 'Crit' ? `+${v}% critical chance${src ? ' ' + src.toLowerCase() : ''}` : src ? `+${v}% of ${src} as ${a}` : `+${v} ${a}`}, situational`); continue; }
        if (alt !== undefined) out.approx.push(`${tn}: the game data lists ${v}${src ? '%' : ''} and ${alt}${src ? '%' : ''} for different game modes without saying which is which; ${v}${src ? '%' : ''} is counted.`);
        if (src && a !== 'Crit') conv.push([tn, a, v, src]); else if (a === 'Crit') pct.crit += v; else tAdd[a] = (tAdd[a] || 0) + v;
      }
    }
    part('Traits (always on)', tAdd);
    // Signet passives change attributes, but the API gives no amounts for them, so they are listed, not counted.
    if (prof !== 'Revenant') [b.heal, ...(b.utilities || []), b.elite_skill].filter(Boolean).forEach(n => { const i = info(n);
      if (i && /signet passive/i.test(i[0])) out.possible.push(`${n} passive: ${(i[0].match(/Signet Passive:\s*(.*?)(?:\.|\s+Signet Active|$)/i) || [])[1] || 'stat bonus'} (amount not in game data, not counted)`); });
    const cAdd = {};
    conv.forEach(([label, a, v, src]) => { cAdd[a] = (cAdd[a] || 0) + Math.round(before[src] * v / 100); });
    if (conv.length) part('Conversions: ' + conv.map(c => `${c[0]} (${c[2]}% of ${c[3]} as ${c[1]})`).join('; '), cAdd);
    out.total = T;
    const [hp, weight] = PBASE[prof] || [5922, 'Medium'], dw = D.gear.def[rar][weight] || {};
    const shield = wInfo.some(w => w[0] === 'Shield') ? D.gear.def[rar].Shield || 0 : 0;
    const defense = ARMOR.reduce((a, sl) => a + (dw[sl] || 0), 0) + shield;
    out.derived = {
      Health: hp + 10 * T.Vitality, Armor: T.Toughness + defense,
      'Critical chance': Math.min(100, 5 + (T.Precision - 1000) / 21 + pct.crit),
      'Critical damage': 150 + T.Ferocity / 15,
      'Condition duration': Math.min(100, T.Expertise / 15 + pct.cd),
      'Boon duration': Math.min(100, T.Concentration / 15 + pct.bd),
      'Agony resistance': ar,
    };
    out.meta = { rarity: rar, weight, baseHealth: hp, defense, shield, set: setNo };
    out.possible.push('Fury: +25% critical chance (PvE value)', 'Might at 25 stacks: +750 Power and +750 Condition Damage (PvE value, 30 each per stack)');
    out.effects = effects;
    out.approx.push('Situational trait bonuses are sorted from the game\'s trait text, so a few may be misfiled.',
      'Not counted: signet passives and other skill bonuses (the API has no amounts), and bonuses tied to a stance, attunement, or form.',
      'Conversions (such as a sharpening stone or a "gain ferocity based on precision" trait) read gear, rune, infusion, and food stats only, matching gw2skills.net.');
    return out;
  }

  function kit(prof, set) {
    const p = P(prof); if (!p || !p.wskills) return [];
    const ws = (set || []).filter(Boolean).map(n => p.weapons.find(x => norm(x[0]) === norm(n))).filter(Boolean);
    const out = [];
    ws.forEach((w, i) => {
      const two = w[1] === 2, main = !two && i === 0 && ws.length > 0, slots = two ? ['1', '2', '3', '4', '5'] : (i === 0 ? ['1', '2', '3'] : ['4', '5']);
      const off = ws[1] ? ws[1][0] : 'Nothing';
      (p.wskills[w[0]] || []).forEach(s => {
        if (!slots.includes(s[0])) return;
        if (prof === 'Thief' && s[0] === '3' && main && s[3] && s[3] !== off && !(s[3] === 'Nothing' && !ws[1])) return;
        out.push({ slot: s[0], name: s[1], desc: s[2], att: ['Fire', 'Water', 'Air', 'Earth'].includes(s[3]) ? s[3] : '', cd: s[4], weapon: w[0] });
      });
    });
    return out;
  }

  function encode(o) {
    const a = [];
    const u8 = v => a.push(v & 255), u16 = v => { a.push(v & 255, (v >> 8) & 255); };
    u8(13); u8(PCODE[o.prof]);
    for (let i = 0; i < 3; i++) { const s = o.specs[i] || { id: 0, choice: [0, 0, 0] }; u8(s.id); u8(s.choice[0] | (s.choice[1] << 2) | (s.choice[2] << 4)); }
    for (let i = 0; i < 5; i++) { u16(o.pals[i] || 0); u16(0); }
    if (o.prof === 'Ranger') { u8(o.pets[0]); u8(o.pets[1]); u8(0); u8(0); for (let i = 0; i < 6; i++) u16(0); }
    else if (o.prof === 'Revenant') {
      u8(o.legends[0]); u8(o.legends[1]); u8(0); u8(0);
      const inact = o.legendObjs[1] ? o.legendObjs[1].up : [0, 0, 0];
      inact.forEach(v => u16(v || 0)); for (let i = 0; i < 3; i++) u16(0);
    } else for (let i = 0; i < 8; i++) u16(0);
    u8(0); u8(0);
    let bin = ''; a.forEach(c => bin += String.fromCharCode(c));
    return '[&' + (typeof btoa === 'function' ? btoa(bin) : Buffer.from(a).toString('base64')) + ']';
  }

  root.Forge = { attributes, findUp, upList, upgradesText, parseInfusions, splitList, ATTRS, load, profs, P, overview, profText, validate, encode, kit, info, findStat, statsText, ARMOR, TRINK, elites, legendLabel, findLegend, norm, TIER };
})(typeof window !== 'undefined' ? window : globalThis);
