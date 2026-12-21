// Which species two parents make, which parents make a species, and routes
// from a pal you have to the one you want. Uses the full pair table from
// PalCalc, which already includes the special recipes.

export function createBreeding(game) {
  const { species, table, gendered } = game.breeding;
  const n = species.length;
  const idx = new Map(species.map((s, i) => [s, i]));
  const tri = (i, j) => (i <= j ? i * n - (i * (i - 1)) / 2 + (j - i) : tri(j, i));

  // reverse lookup, built the first time it is needed
  let parentsByChild = null;
  function buildReverse() {
    parentsByChild = new Map();
    for (let i = 0; i < n; i++) {
      for (let j = i; j < n; j++) {
        const c = table[tri(i, j)];
        if (c < 0) continue;
        let l = parentsByChild.get(c);
        if (!l) parentsByChild.set(c, (l = []));
        l.push([i, j]);
      }
    }
  }

  // genders: 'M' / 'F' / undefined. A few recipes depend on them.
  function child(a, b, ga, gb) {
    const i = idx.get(a), j = idx.get(b);
    if (i === undefined || j === undefined) return null;
    if (ga && gb) {
      for (const [p1, g1, p2, g2, c] of gendered) {
        if ((p1 === i && g1 === ga && p2 === j && g2 === gb) || (p1 === j && g1 === gb && p2 === i && g2 === ga)) return species[c];
      }
    }
    const c = table[tri(i, j)];
    return c >= 0 ? species[c] : null;
  }

  function parentsOf(target) {
    if (!parentsByChild) buildReverse();
    const c = idx.get(target);
    if (c === undefined) return [];
    const pairs = (parentsByChild.get(c) || []).map(([i, j]) => [species[i], species[j]]);
    for (const [p1, g1, p2, g2, cc] of gendered) {
      if (cc === c) pairs.push([species[p1], species[p2], `${g1}${g2}`]);
    }
    return pairs;
  }

  // How easy a partner is to get: pals you own are free, low rarity wild
  // pals are easy, everything else costs more. Lower is better.
  function partnerCost(id, owned) {
    if (owned?.has(id)) return 0;
    const p = game.pal(id);
    if (!p) return 50;
    if (!p.wild) return 40; // not found in the wild: has to be bred
    return 2 + p.rarity + p.wild[0] / 10;
  }

  // Routes from `start` to `target`: at each generation the current pal is
  // paired with one partner. Returns the shortest routes (fewest
  // generations), easiest partners first.
  function routes(start, target, { owned = null, maxGen = 4, limit = 6, partners = null } = {}) {
    if (!idx.has(start) || !idx.has(target)) return [];
    if (start === target) return [{ steps: [], cost: 0 }];
    const pool = (partners || species).filter((s) => idx.has(s));
    // best known way to reach each species: list of { prev, partner, cost }
    let frontier = new Map([[start, [{ steps: [], cost: 0 }]]]);
    const seenAt = new Map([[start, 0]]);
    const found = [];
    for (let gen = 1; gen <= maxGen && !found.length; gen++) {
      const next = new Map();
      for (const [cur, paths] of frontier) {
        for (const partner of pool) {
          const c = child(cur, partner);
          if (!c || c === cur) continue;
          const prevGen = seenAt.get(c);
          if (prevGen !== undefined && prevGen < gen) continue;
          const cost = partnerCost(partner, owned);
          for (const path of paths) {
            const np = { steps: [...path.steps, { parent: cur, partner, child: c }], cost: path.cost + cost };
            if (c === target) found.push(np);
            else {
              let l = next.get(c);
              if (!l) next.set(c, (l = []));
              l.push(np);
            }
          }
          seenAt.set(c, gen);
        }
      }
      // keep only the cheapest few ways into each species so it stays fast
      for (const [k, l] of next) next.set(k, l.sort((a, b) => a.cost - b.cost).slice(0, 3));
      frontier = next;
    }
    return found.sort((a, b) => a.cost - b.cost).slice(0, limit);
  }

  return { child, parentsOf, routes, partnerCost, species };
}
