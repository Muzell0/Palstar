// Element matchups. Each element deals double damage to the one it beats and
// half damage to the one that beats it. Dual-element defenders multiply.

export const ELEMENTS = ['Neutral', 'Fire', 'Water', 'Grass', 'Electric', 'Ice', 'Ground', 'Dark', 'Dragon'];

// attacker -> defender it is strong against
export const BEATS = {
  Fire: ['Grass', 'Ice'],
  Water: ['Fire'],
  Grass: ['Ground'],
  Electric: ['Water'],
  Ice: ['Dragon'],
  Ground: ['Electric'],
  Dark: ['Neutral'],
  Dragon: ['Dark'],
  Neutral: [],
};

export const COLORS = {
  Neutral: '#b9b2a6', Fire: '#ff6b3d', Water: '#3fa9ff', Grass: '#5fcf5a', Electric: '#ffd23f',
  Ice: '#7fe3ff', Ground: '#c9945b', Dark: '#b04bd6', Dragon: '#8d6bff',
};

export function multiplier(attack, defenderElements) {
  let m = 1;
  for (const d of defenderElements) {
    if (BEATS[attack]?.includes(d)) m *= 2;
    if (BEATS[d]?.includes(attack)) m *= 0.5;
  }
  return m;
}

// every attacking element, best first, with its damage multiplier
export function counters(defenderElements) {
  return ELEMENTS.map((e) => ({ element: e, x: multiplier(e, defenderElements) }))
    .sort((a, b) => b.x - a.x || ELEMENTS.indexOf(a.element) - ELEMENTS.indexOf(b.element));
}

export function weakTo(defenderElements) {
  return counters(defenderElements).filter((c) => c.x > 1).map((c) => c.element);
}

export function resists(defenderElements) {
  return counters(defenderElements).filter((c) => c.x < 1).map((c) => c.element);
}

// best pals to bring against a defender: their element hits hard, they hit
// hard, and if `owned` is given, pals you actually have come first
export function counterPals(game, defenderElements, { owned = null, limit = 8 } = {}) {
  const ownedSet = owned ? new Set(owned) : null;
  const scored = [];
  for (const p of game.pals) {
    if (!p.elements.length || !p.wild && !ownedSet?.has(p.id)) continue;
    const x = Math.max(...p.elements.map((e) => multiplier(e, defenderElements)));
    if (x <= 1) continue;
    const have = ownedSet ? ownedSet.has(p.id) : false;
    scored.push({ pal: p, x, have, score: x * p.atk + (have ? 10000 : 0) });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}
