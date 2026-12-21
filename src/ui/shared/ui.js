// Small DOM helpers and the pieces both windows draw: element chips, pal
// avatars, info cards.
import { COLORS, weakTo, resists, counterPals } from '../../core/elements.js';
import { fmt, distance, nearest } from '../../core/coords.js';

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; }
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k instanceof Node ? k : String(k));
  return el;
}

export const clear = (el) => { while (el.firstChild) el.firstChild.remove(); return el; };

export function chip(element) {
  return h('span', { class: 'chip', style: { '--c': COLORS[element] || '#888' } }, element);
}

export function chips(elements) {
  return h('span', { class: 'chips' }, (elements.length ? elements : ['Unknown']).map(chip));
}

// no game art: a monogram in the pal's element colours
export function avatar(pal, size = 40) {
  const [a, b] = [COLORS[pal?.elements?.[0]] || '#556', COLORS[pal?.elements?.[1] || pal?.elements?.[0]] || '#334'];
  const letters = (pal?.name || '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 2);
  return h('span', { class: 'avatar', style: { width: `${size}px`, height: `${size}px`, fontSize: `${size * 0.38}px`, background: `linear-gradient(135deg, ${a}, ${b})` } }, letters);
}

export function stars(n) {
  return h('span', { class: 'stars', title: `${n} condensed` }, '★'.repeat(n) + '☆'.repeat(Math.max(0, 4 - n)));
}

export function passiveTag(game, id, want = null) {
  const s = game.passive(id);
  const rank = s?.rank ?? 0;
  return h('span', {
    class: `ptag r${rank < 0 ? 'neg' : Math.min(rank, 5)}${want?.includes(id) ? ' want' : ''}`,
    title: s?.desc || id,
  }, s?.name || id);
}

const WORK_ICON = { Kindling: '🔥', Watering: '💧', Planting: '🌱', Electricity: '⚡', Handiwork: '🔨', Gathering: '🧺', Lumbering: '🪓', Mining: '⛏', Medicine: '💊', Cooling: '❄', Transporting: '📦', Farming: '🐄' };
export const WORKS = Object.keys(WORK_ICON);

export function workList(work) {
  const items = Object.entries(work).sort((a, b) => b[1] - a[1]);
  if (!items.length) return h('span', { class: 'muted' }, 'No base work');
  return h('span', { class: 'works' }, items.map(([k, v]) => h('span', { class: 'work', title: k }, `${WORK_ICON[k] || '•'} ${k} ${v}`)));
}

// ---------------------------------------------------------------- cards
// one card per thing you can search; used by the overlay and the hub
export function card(state, item, { compact = false } = {}) {
  const { game } = state;
  const here = state.live?.status === 'live' ? state.live.player : null;
  switch (item.kind) {
    case 'pal': case 'boss': {
      const p = item.kind === 'boss' ? item.ref.palRef : item.ref;
      const els = item.kind === 'boss' && item.ref.elements.length ? item.ref.elements : p.elements;
      const owned = state.owned().filter((o) => o.species === p.id);
      const spawns = game.places.spawns.filter((s) => s.pal === p.id);
      const near = here ? nearest(spawns, here, 2) : spawns.slice(0, 2);
      const cnt = counterPals(game, els, { owned: state.ownedSpecies(), limit: compact ? 3 : 5 });
      return h('div', { class: 'card' },
        h('div', { class: 'card-head' }, avatar(p, 48), h('div', {},
          h('div', { class: 'card-title' }, item.kind === 'boss' ? item.title : p.name),
          h('div', { class: 'muted' }, `#${p.dex}${p.variant ? 'B' : ''} · Rarity ${p.rarity}${p.nocturnal ? ' · Nocturnal' : ''}`),
          chips(els))),
        h('div', { class: 'card-row' }, h('b', {}, 'Weak to '), chips(weakTo(els)), resists(els).length ? [h('b', { class: 'gap' }, ' Resists '), chips(resists(els))] : null),
        item.kind === 'pal' ? h('div', { class: 'card-row' }, workList(p.work)) : null,
        item.kind === 'pal' ? h('div', { class: 'card-row stats' }, `HP ${p.hp} · ATK ${p.atk} · DEF ${p.def} · Breed power ${p.power}`) : null,
        cnt.length ? h('div', { class: 'card-row' }, h('b', {}, 'Bring '), cnt.map((c) => h('span', { class: `mini${c.have ? ' have' : ''}`, title: c.have ? 'You have this one' : '' }, `${c.pal.name}${c.have ? ' ✓' : ''}`))) : null,
        near.length ? h('div', { class: 'card-row' }, h('b', {}, 'Alpha / boss spawns '), near.map((s) => h('span', { class: 'mini' }, `Lv ${s.level ?? '?'} at ${fmt(s.x, s.y)}${here ? ` · ${Math.round(distance(s, here))} m` : ''}`))) : null,
        owned.length ? h('div', { class: 'card-row' }, h('b', {}, `You have ${owned.length}`), ' ', owned.slice(0, 2).map((o) => h('span', { class: 'mini have' }, `Lv ${o.level} ${o.gender === 'F' ? '♀' : o.gender === 'M' ? '♂' : ''}`))) : null,
      );
    }
    case 'passive': {
      const s = item.ref;
      const owners = state.owned().filter((o) => o.passives.includes(s.id));
      return h('div', { class: 'card' },
        h('div', { class: 'card-title' }, s.name, ' ', passiveTag(game, s.id)),
        h('div', { class: 'card-row pre' }, s.desc),
        h('div', { class: 'card-row muted' }, s.random ? 'Can appear on any pal at random.' : 'Never appears at random: only from parents or a pal that comes with it.'),
        state.world ? h('div', { class: 'card-row' }, owners.length ? `${owners.length} of your pals have it: ${[...new Set(owners.map((o) => o.name))].slice(0, 5).join(', ')}` : 'None of your pals have it yet.') : null,
      );
    }
    case 'place': case 'tower': {
      const r = item.ref;
      return h('div', { class: 'card' },
        h('div', { class: 'card-title' }, r.name),
        h('div', { class: 'muted' }, item.kind === 'tower' ? 'Tower' : r.unlock ? 'Map point' : 'Fast travel'),
        h('div', { class: 'card-row' }, h('b', {}, 'Coordinates '), fmt(r.x, r.y)),
        here ? h('div', { class: 'card-row' }, `${Math.round(distance(r, here))} m from you`) : null,
      );
    }
    default:
      return h('div', { class: 'card' }, item.title);
  }
}
