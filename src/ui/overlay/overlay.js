// The overlay over the game: Quick Search, the cards it opens, the "Next
// up" list and the minimap. The window ignores the mouse except while
// search is open (the main process switches that).
import { boot } from '../shared/app.js';
import { h, clear, avatar, card } from '../shared/ui.js';
import { search } from '../../core/search.js';
import { MapView, pointsFor } from '../shared/map.js';
import { toMap } from '../../core/coords.js';

const state = await boot();
const $ = (id) => document.getElementById(id);
const q = $('q');
let hits = [], hi = 0;
let lastCard = null;

// ---------------------------------------------------------------- search
function openSearch() {
  $('search').classList.remove('hidden');
  q.value = '';
  renderResults();
  setTimeout(() => q.focus(), 0);
}

function closeSearch() {
  $('search').classList.add('hidden');
  q.blur();
  state.api?.closeSearch();
  // the last card stays for a few seconds after you are back in the game
  if (lastCard) fadeLater(lastCard);
}

const ICON = { pal: '◈', boss: '✦', passive: '❋', place: '⌖', tower: '♜' };
function renderResults() {
  hits = search(state.index, q.value, 7);
  hi = 0;
  const box = clear($('results'));
  hits.forEach((r, i) => {
    box.append(h('div', { class: `res${i === hi ? ' hi' : ''}`, onmousedown: (e) => { e.preventDefault(); choose(r); } },
      r.kind === 'pal' ? avatar(r.ref, 28) : r.kind === 'boss' ? avatar(r.ref.palRef, 28) : h('span', { class: 'ic' }, ICON[r.kind]),
      h('div', {}, h('div', { class: 't' }, r.title), h('div', { class: 'muted small' }, r.sub)),
      h('span', { class: 'k' }, r.kind)));
  });
}

function choose(r) {
  showCard(r);
  closeSearch();
}

function showCard(r) {
  const cards = $('cards');
  const el = card(state, r, { compact: true });
  if (lastCard) lastCard.remove();
  cards.prepend(el);
  lastCard = el;
}

function fadeLater(el) {
  const secs = state.settings.cardSeconds || 6;
  clearTimeout(el._t);
  el._t = setTimeout(() => {
    if ($('search').classList.contains('hidden')) {
      el.classList.add('fade');
      setTimeout(() => { el.remove(); if (lastCard === el) lastCard = null; }, 450);
    }
  }, secs * 1000);
}

q.addEventListener('input', renderResults);
q.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.preventDefault(); closeSearch(); }
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (!hits.length) return;
    hi = (hi + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length;
    [...$('results').children].forEach((c, i) => c.classList.toggle('hi', i === hi));
    showCard(hits[hi]); // preview while you browse
  } else if (e.key === 'Enter' && hits[hi]) { e.preventDefault(); choose(hits[hi]); }
  else if (e.key === 'Tab' && hits[hi]) {
    // Tab: open it in the full window
    e.preventDefault();
    const r = hits[hi];
    const mod = r.kind === 'pal' ? ['pals', { pal: r.id }] : r.kind === 'boss' ? ['bosses', null] : r.kind === 'passive' ? ['breeding', { tab: 'planner', passives: [r.id] }] : ['map', null];
    $('search').classList.add('hidden');
    state.api?.openHub(...mod);
  }
});
window.addEventListener('blur', () => { if (!$('search').classList.contains('hidden')) closeSearch(); });
state.api?.onSearchOpen(openSearch);

// for the smoke test: type a query and pick the first result
window.__smokeSearch = (text) => { openSearch(); q.value = text; renderResults(); if (hits[0]) showCard(hits[0]); };

// ---------------------------------------------------------------- widgets
let forced = {}; // hotkey toggles this session
function widgetOn(name) {
  if (name in forced) return forced[name];
  const plan = state.plan();
  return state.settings.widgets?.[name] ?? plan.widgets[name];
}

function drawNextUp() {
  const box = $('nextup');
  const on = widgetOn('nextUp');
  box.classList.toggle('hidden', !on);
  if (!on) return;
  const done = new Set(state.settings.done);
  const steps = state.plan().steps.filter((s) => !done.has(s.id)).slice(0, 3);
  clear(box).append(h('div', { class: 'h' }, h('span', {}, 'Next up'), h('span', {}, state.settings.hotkeys.nextUp || '')),
    ...(steps.length ? steps.map((s) => h('div', { class: 's' }, s.title)) : [h('div', { class: 's muted' }, 'All done. Nice.')]));
}

const mmEl = $('minimap');
const mm = new MapView(mmEl.querySelector('canvas'), { round: true });
mm.labels = false;
mm.scale = 0.0035;
function drawMinimap() {
  const live = state.live || {};
  const on = widgetOn('minimap') && (live.status === 'live' || 'minimap' in forced);
  mmEl.className = on && !live.inMenu ? (state.settings.minimap.corner || 'TR') : 'hidden';
  if (!on) return;
  const info = mmEl.querySelector('.mm-info');
  if (live.status !== 'live' || !live.player) {
    info.textContent = 'Live mode is off';
    mm.player = null;
    mm.points = [];
    mm.draw();
    return;
  }
  mm.player = live.player;
  mm.center = { x: live.player.x, y: live.player.y };
  mm.rotation = state.settings.minimap.rotate ? live.player.yaw : 0;
  if (!mm._base) mm._base = pointsFor(state.game, { fastTravel: true, towers: true, alphas: true, dungeons: true });
  mm.points = [...mm._base, ...(live.markers || []).filter((m) => !/fasttravel/i.test(m.kind || '')).map((m) => ({ layer: 'live', x: m.x, y: m.y, name: m.name || m.kind }))];
  const m = toMap(live.player.x, live.player.y);
  info.textContent = `${m.x}, ${m.y}`;
  mm.draw();
}

state.api?.onWidgetToggle((name) => {
  forced[name] = !widgetOn(name);
  drawNextUp();
  drawMinimap();
});

state.on((what) => {
  if (what === 'live') drawMinimap();
  if (what === 'settings' || what === 'world') { forced = {}; drawNextUp(); drawMinimap(); }
});

drawNextUp();
drawMinimap();
