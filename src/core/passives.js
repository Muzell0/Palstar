// Passive inheritance odds and a planner that stacks the passives you want
// onto the species you want, using pals you own.
//
// The rules (PalCalc's write-up, checked against game 1.1):
//   1. Pool the parents' passives (no duplicates).
//   2. Roll how many to inherit: 1/2/3/4 with weights 4/3/2/1, take that
//      many at random from the pool (all of them if the pool is smaller).
//   3. Roll random extra passives: 0/1/2/3 with weights 4/3/2/1, up to 4.
//   Special Cake: both rolls become "4 passives".
//
// Two targets: "at least" (the passives you want, extras are fine) and
// "exact" (only the passives you want).

const W = [4, 3, 2, 1]; // weights for 1..4 inherited and for 0..3 random adds
const SUM = 10;

function choose(n, k) {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

// pool: the parents' combined passive ids; want: the ones you need (all must
// be in the pool for a non-zero chance)
export function inheritChance(pool, want, { exact = false, cake = false } = {}) {
  const P = [...new Set(pool)];
  const D = [...new Set(want)];
  const n = P.length, k = D.length;
  // wanting nothing: always fine, unless "exact" (then no passive at all)
  if (k === 0) return exact ? (n === 0 && !cake ? W[0] / SUM : 0) : 1;
  if (k > 4 || D.some((d) => !P.includes(d))) return 0;
  // chance that taking m distinct passives from the pool includes all of D
  const includesAll = (m) => (m < k ? 0 : choose(n - k, m - k) / choose(n, m));
  if (cake) {
    const m = Math.min(4, n);
    if (exact) return n === k && k === 4 ? 1 : 0;
    return includesAll(m);
  }
  let p = 0;
  for (let c = 1; c <= 4; c++) {
    const m = Math.min(c, n);
    const w = W[c - 1] / SUM;
    if (exact) {
      if (m !== k) continue;
      // took exactly D, then no random extras (no room left when k is 4)
      p += (w / choose(n, k)) * (k === 4 ? 1 : W[0] / SUM);
    } else {
      p += w * includesAll(m);
    }
  }
  return p;
}

// chance the egg is the gender you need next (male probability in %)
export function genderChance(pal, gender) {
  if (!gender || pal?.maleChance == null) return 1;
  const m = pal.maleChance / 100;
  return gender === 'M' ? m : 1 - m;
}

export const eggs = (p) => (p > 0 ? Math.ceil(1 / p) : Infinity);

// owned: [{ key, species, gender: 'M'|'F'|null, passives: [ids], level, name }]
// Returns plans, best first. Each plan is a list of breeding steps.
export function planPassives(game, breeding, owned, target, want, { exact = false, cake = false, limit = 5 } = {}) {
  want = [...new Set(want)].slice(0, 4);
  const plans = [];
  const opposite = (a, b) => !a.gender || !b.gender || a.gender !== b.gender;
  const useful = (pal) => pal.passives.filter((s) => want.includes(s));
  const junk = (pal) => pal.passives.filter((s) => !want.includes(s)).length;

  // pals worth breeding with: they carry something we want, or they are of
  // a species that leads to the target
  const carriers = owned
    .filter((p) => useful(p).length > 0)
    .sort((a, b) => useful(b).length - useful(a).length || junk(a) - junk(b))
    .slice(0, 80);
  const all = owned.slice(0, 600);

  const stepFor = (a, b, childSpecies, goal) => {
    const pool = [...a.passives, ...b.passives];
    const p = inheritChance(pool, goal, { exact, cake });
    return { a, b, child: childSpecies, goal, chance: p, eggs: eggs(p) };
  };

  // one step: two pals you own make the target with everything you want
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j];
      if (!opposite(a, b)) continue;
      if (breeding.child(a.species, b.species, a.gender, b.gender) !== target) continue;
      const s = stepFor(a, b, target, want);
      if (s.chance > 0) plans.push({ steps: [s], eggs: s.eggs, chance: s.chance });
    }
  }

  // two steps: stack some of the passives into a first child, then cross
  // that child with a third pal to reach the target
  if (want.length > 1) {
    for (let i = 0; i < carriers.length; i++) {
      for (let j = i + 1; j < carriers.length; j++) {
        const a = carriers[i], b = carriers[j];
        if (!opposite(a, b)) continue;
        const mid = breeding.child(a.species, b.species, a.gender, b.gender);
        if (!mid) continue;
        const got = want.filter((s) => a.passives.includes(s) || b.passives.includes(s));
        if (got.length < 2) continue;
        const s1 = stepFor(a, b, mid, got);
        if (!s1.chance) continue;
        for (const z of all) {
          if (z === a || z === b) continue;
          if (breeding.child(mid, z.species) !== target) continue;
          const midPal = { key: `child:${mid}`, species: mid, gender: z.gender === 'M' ? 'F' : z.gender === 'F' ? 'M' : null, passives: got, bred: true };
          const s2 = stepFor(midPal, z, target, want);
          if (!s2.chance) continue;
          const g = genderChance(game.pal(mid), midPal.gender);
          const total = Math.ceil(s1.eggs / g) + s2.eggs;
          plans.push({ steps: [s1, s2], eggs: total, chance: s1.chance * s2.chance });
        }
      }
    }
  }

  plans.sort((x, y) => x.eggs - y.eggs || x.steps.length - y.steps.length);
  // drop plans that reuse the same first pair as a better one
  const seen = new Set();
  const out = [];
  for (const p of plans) {
    const key = p.steps.map((s) => `${s.a.key}+${s.b.key}`).join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
    if (out.length >= limit) break;
  }
  return out;
}

// what's missing: which wanted passives none of your pals has
export function missingPassives(owned, want) {
  const have = new Set(owned.flatMap((p) => p.passives));
  return want.filter((w) => !have.has(w));
}
