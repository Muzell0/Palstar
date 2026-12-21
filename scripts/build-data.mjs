// Builds the compact game data in data/ from two open-source projects,
// pinned to exact commits so a rebuild gives the same result:
//
//   tylercamp/palcalc (MIT)                pal stats, work, breeding power,
//                                          passives, the full breeding table
//   oMaN-Rod/palworld-save-pal (GPL-3.0)   elements, map points (fast travel,
//                                          towers, alphas, dungeons), names
//
// Run: node scripts/build-data.mjs            (downloads from GitHub)
//      SOURCES=/path/to/clones node scripts/build-data.mjs
//      (SOURCES holds tylercamp_palcalc/ and sp/ checkouts at those commits)
//
// To update after a game patch: bump the commits below, run it, run the tests.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PALCALC = { repo: 'tylercamp/palcalc', commit: 'e83083f33d8cb03bcf23ccfc617a97f569af2883', dir: 'tylercamp_palcalc' };
const SAVEPAL = { repo: 'oMaN-Rod/palworld-save-pal', commit: '5640d560e81878210a58692e0a75fa63162da58a', dir: 'sp' };

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'data');

async function load(src, file) {
  if (process.env.SOURCES) {
    const p = path.join(process.env.SOURCES, src.dir, file);
    return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
  }
  const url = `https://raw.githubusercontent.com/${src.repo}/${src.commit}/${file}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return JSON.parse((await res.text()).replace(/^\uFEFF/, ''));
}

const WORK = {
  Kindling: 'Kindling', Watering: 'Watering', Planting: 'Planting', GenerateElectricity: 'Electricity',
  Handiwork: 'Handiwork', Gathering: 'Gathering', Lumbering: 'Lumbering', Mining: 'Mining',
  MedicineProduction: 'Medicine', Cooling: 'Cooling', Transporting: 'Transporting', Farming: 'Farming',
};
const ELEMENT = (e) => (e === 'Normal' ? 'Neutral' : e === 'Leaf' ? 'Grass' : e === 'Electricity' ? 'Electric' : e === 'Earth' ? 'Ground' : e);
const round = (n) => Math.round(n);

const [db, breeding, spPals, spPalNames, ftp, ftpNames, towers, towerNames, bosses, dungeons] = await Promise.all([
  load(PALCALC, 'PalCalc.Model/db.json'),
  load(PALCALC, 'PalCalc.Model/breeding.json'),
  load(SAVEPAL, 'data/json/pals.json'),
  load(SAVEPAL, 'data/json/l10n/en/pals.json'),
  load(SAVEPAL, 'data/json/fast_travel_points.json'),
  load(SAVEPAL, 'data/json/l10n/en/fast_travel_points.json'),
  load(SAVEPAL, 'data/json/towers.json'),
  load(SAVEPAL, 'data/json/l10n/en/towers.json'),
  load(SAVEPAL, 'data/json/bosses.json'),
  load(SAVEPAL, 'data/json/dungeons.json'),
]);

// save-pal keys pals by tribe; match case-insensitively
const spByLower = new Map(Object.entries(spPals).map(([k, v]) => [k.toLowerCase(), { key: k, ...v }]));

// ---------------------------------------------------------------- pals
const pals = db.Pals.map((p) => {
  const sp = spByLower.get(p.InternalName.toLowerCase());
  const work = {};
  for (const [k, v] of Object.entries(p.WorkSuitability || {})) if (v > 0) work[WORK[k] || k] = v;
  return {
    id: p.InternalName,
    name: p.Name,
    dex: p.Id.PalDexNo,
    variant: !!p.Id.IsVariant,
    elements: (sp?.element_types || []).map(ELEMENT),
    rarity: p.Rarity,
    size: p.Size,
    power: p.BreedingPower,
    prio: p.BreedingPowerPriority,
    nocturnal: !!p.Nocturnal,
    hp: p.Hp, atk: p.Attack, def: p.Defense,
    run: p.RunSpeed, ride: p.RideSprintSpeed,
    craft: p.CraftSpeed,
    food: p.FoodAmount,
    wild: p.MinWildLevel ? [p.MinWildLevel, p.MaxWildLevel] : null,
    work,
    guaranteed: p.GuaranteedPassivesInternalIds || [],
    maleChance: sp?.male_probability ?? null,
    desc: spPalNames[sp?.key]?.description || '',
  };
});
pals.sort((a, b) => a.dex - b.dex || Number(a.variant) - Number(b.variant) || a.name.localeCompare(b.name));
const missingElements = pals.filter((p) => p.elements.length === 0).map((p) => p.id);
if (missingElements.length) console.warn(`no elements for ${missingElements.length} pals: ${missingElements.join(', ')}`);

// ---------------------------------------------------------------- passives
const passives = db.PassiveSkills.filter((s) => s.IsStandardPassiveSkill).map((s) => ({
  id: s.InternalName,
  name: s.Name.replace(/\u2019/g, "'"),
  rank: s.Rank,
  desc: s.Description || '',
  random: !!s.RandomInheritanceAllowed,
  weight: s.RandomInheritanceWeight ?? 0,
  surgery: !!s.SupportsSurgery,
}));

// ---------------------------------------------------------------- breeding
// The full pair -> child table, packed: species are listed once, and the
// wildcard-gender table is a flat triangle of child indexes. A few pairs
// depend on parent genders; those are listed on their own.
const ids = [...new Set(breeding.Breeding.flatMap((b) => [b.Parent1InternalName, b.Parent2InternalName, b.ChildInternalName]))].sort();
const index = new Map(ids.map((id, i) => [id, i]));
const n = ids.length;
const tri = (i, j) => (i <= j ? i * n - (i * (i - 1)) / 2 + (j - i) : tri(j, i));
const table = new Array((n * (n + 1)) / 2).fill(-1);
const gendered = [];
for (const b of breeding.Breeding) {
  const a = index.get(b.Parent1InternalName), c = index.get(b.Parent2InternalName), child = index.get(b.ChildInternalName);
  if (b.Parent1Gender === 'WILDCARD' && b.Parent2Gender === 'WILDCARD') table[tri(a, c)] = child;
  else gendered.push([a, b.Parent1Gender[0], c, b.Parent2Gender[0], child]);
}
const breedingOut = { species: ids, table, gendered, mechanics: db.BreedingMechanics };

// ---------------------------------------------------------------- map points
const nameOfPal = new Map(pals.map((p) => [p.id.toLowerCase(), p.id]));
const palKey = (cid) => {
  if (!cid) return null;
  const k = String(cid).replace(/^(boss|gym|raid)_/i, '').toLowerCase();
  return nameOfPal.get(k) || null;
};
const places = {
  fastTravel: Object.entries(ftp).map(([k, v]) => ({ name: ftpNames[k]?.localized_name || v.id, x: round(v.x), y: round(v.y), z: round(v.z), unlock: /UnlockMapPoint/.test(v.class) })),
  towers: Object.entries(towers).map(([k, v]) => ({ name: /^[?？]+$/.test(towerNames[k]?.localized_name || '?') ? v.boss_type.replace(/Boss\d*$/, ' tower').replace(/([a-z])([A-Z])/g, '$1 $2') : towerNames[k].localized_name, x: round(v.x), y: round(v.y), z: round(v.z) })),
  spawns: Object.values(bosses).filter((v) => (v.character_id || v.pal) && (v.character_id || v.pal) !== 'None').map((v) => ({ pal: palKey(v.character_id || v.pal), type: v.spawn_type, level: v.level ?? null, x: round(v.x), y: round(v.y), z: round(v.z) })).filter((s) => s.pal),
  dungeons: Object.values(dungeons).map((v) => ({ x: round(v.x), y: round(v.y), z: round(v.z) })),
};

// tower and raid bosses: the game lists them as their own species (GYM_*, RAID_*)
const bossPals = [];
for (const [k, v] of Object.entries(spPals)) {
  const m = /^(GYM|RAID)_([A-Za-z]+(?:_(?!\d)[A-Za-z]+)?)$/.exec(k);
  if (!m) continue;
  const base = nameOfPal.get(m[2].toLowerCase());
  if (!base || bossPals.some((b) => b.pal === base && b.kind === m[1])) continue;
  bossPals.push({ pal: base, kind: m[1] === 'GYM' ? 'tower' : 'raid', elements: (v.element_types || []).map(ELEMENT) });
}

const meta = {
  builtAt: new Date().toISOString().slice(0, 10),
  gameVersion: '1.1',
  sources: [
    { name: 'PalCalc', repo: PALCALC.repo, commit: PALCALC.commit, license: 'MIT' },
    { name: 'Palworld Save Pal', repo: SAVEPAL.repo, commit: SAVEPAL.commit, license: 'GPL-3.0' },
  ],
  counts: { pals: pals.length, passives: passives.length, species: n, pairs: table.filter((x) => x >= 0).length, gendered: gendered.length, fastTravel: places.fastTravel.length, spawns: places.spawns.length, bossPals: bossPals.length },
};

fs.mkdirSync(out, { recursive: true });
const write = (f, v) => fs.writeFileSync(path.join(out, f), JSON.stringify(v));
write('pals.json', pals);
write('passives.json', passives);
write('breeding.json', breedingOut);
write('places.json', places);
write('bosses.json', bossPals);
write('meta.json', meta);
console.log(meta.counts);
