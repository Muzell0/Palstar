// Quick Search: one box for pals, passives, places and bosses. Results show
// from the first letter, best match first.

function norm(s) {
  return String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, '');
}

// 0 = no match; higher is better
export function score(query, text) {
  const q = norm(query).trim(), t = norm(text);
  if (!q) return 0;
  if (t === q) return 100;
  if (t.startsWith(q)) return 80 - Math.min(20, t.length - q.length);
  const words = t.split(' ');
  if (words.some((w) => w.startsWith(q))) return 60;
  if (t.includes(q)) return 40;
  // letters in order (so "rnjsh" finds Renjishi)
  let i = 0;
  for (const ch of t) if (ch === q[i]) i++;
  return i === q.length && q.length >= 3 ? 15 : 0;
}

export function buildIndex(game) {
  const items = [];
  for (const p of game.pals) {
    items.push({ kind: 'pal', id: p.id, title: p.name, sub: `#${p.dex}${p.variant ? 'B' : ''} · ${p.elements.join(' / ') || 'Unknown'}`, ref: p });
  }
  for (const s of game.passives) {
    items.push({ kind: 'passive', id: s.id, title: s.name, sub: s.desc.replace(/\n/g, ' · '), ref: s });
  }
  for (const f of game.places.fastTravel) {
    items.push({ kind: 'place', id: `ft:${f.name}`, title: f.name, sub: f.unlock ? 'Map point' : 'Fast travel', ref: f });
  }
  for (const t of game.places.towers) {
    items.push({ kind: 'tower', id: `tower:${t.name}`, title: t.name, sub: 'Tower', ref: t });
  }
  for (const b of game.bosses) {
    const p = game.pal(b.pal);
    if (!p) continue;
    items.push({ kind: 'boss', id: `boss:${b.kind}:${b.pal}`, title: `${p.name} (${b.kind === 'raid' ? 'raid' : 'tower'} boss)`, sub: b.elements.join(' / '), ref: { ...b, palRef: p } });
  }
  return items;
}

const KIND_BONUS = { pal: 3, boss: 2, place: 1, tower: 2, passive: 0 };

export function search(index, query, limit = 8) {
  if (!query || !query.trim()) return [];
  const out = [];
  for (const it of index) {
    const s = score(query, it.title);
    if (s > 0) out.push({ ...it, score: s + (KIND_BONUS[it.kind] || 0) });
  }
  return out.sort((a, b) => b.score - a.score || a.title.length - b.title.length).slice(0, limit);
}
