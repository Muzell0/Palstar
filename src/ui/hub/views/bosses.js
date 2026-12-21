// Bosses: tower and raid bosses, alpha pals, what beats them, and which of
// your pals to bring.
import { h, clear, avatar, chips } from '../../shared/ui.js';
import { counters, counterPals } from '../../../core/elements.js';
import { fmt } from '../../../core/coords.js';

export function render(state, root, _preset, { go }) {
  const hard = state.settings.answers.hard === 'yes';
  let tab = 'towers';
  const body = h('div');
  root.append(
    h('h1', {}, 'Bosses'),
    h('p', { class: 'lead' }, hard
      ? 'You play on Hard: bosses barely feel elements that are not their weakness. Bring the element at the top of each card.'
      : 'What each boss is weak to, and the best pals to bring. Pals you own are marked ✓.'),
    h('div', { class: 'toolbar' }, h('div', { class: 'seg' }, [['towers', 'Tower & raid bosses'], ['alphas', 'Alpha pals']].map(([id, l]) =>
      h('button', { class: tab === id ? 'on' : '', onclick: (e) => { tab = id; [...e.target.parentNode.children].forEach((b) => b.classList.toggle('on', b === e.target)); draw(); } }, l)))),
    body,
  );

  function bossCard(pal, elements, sub, extra = null) {
    const owned = state.world ? state.ownedSpecies() : null;
    const list = counters(elements).filter((c) => c.x > 1);
    const bring = counterPals(state.game, elements, { owned, limit: 5 });
    return h('div', { class: 'card' },
      h('div', { class: 'card-head' }, avatar(pal, 46), h('div', {}, h('div', { class: 'card-title' }, pal.name), h('div', { class: 'muted small' }, sub), chips(elements))),
      h('div', { class: 'card-row' }, h('b', {}, 'Weak to'), list.length ? list.map((c) => h('span', { class: 'mini' }, `${c.element} ×${c.x}`)) : h('span', { class: 'muted' }, 'Nothing in particular')),
      bring.length ? h('div', { class: 'card-row' }, h('b', {}, 'Bring'), bring.map((c) => h('span', { class: `mini${c.have ? ' have' : ''}` }, `${c.pal.name}${c.have ? ' ✓' : ''}`))) : null,
      extra);
  }

  function draw() {
    clear(body);
    if (tab === 'towers') {
      const g = h('div', { class: 'grid cols2' });
      for (const b of state.game.bosses) {
        const pal = state.game.pal(b.pal);
        if (!pal) continue;
        const els = b.elements.length ? b.elements : pal.elements;
        if (!els.length) continue;
        g.append(bossCard(pal, els, b.kind === 'raid' ? 'Raid boss' : 'Tower boss'));
      }
      body.append(g, h('h2', {}, 'Towers'), h('div', { class: 'grid cols3' }, state.game.places.towers.map((t) =>
        h('div', { class: 'panel' }, h('b', {}, t.name), h('div', { class: 'muted small' }, `At ${fmt(t.x, t.y)}`)))));
      return;
    }
    // alphas: one card per pal, its spawns listed
    const by = new Map();
    for (const s of state.game.places.spawns) {
      if (s.type !== 'alpha' && s.type !== 'boss') continue;
      if (!by.has(s.pal)) by.set(s.pal, []);
      by.get(s.pal).push(s);
    }
    const entries = [...by.entries()].map(([id, sp]) => ({ pal: state.game.pal(id), sp })).filter((e) => e.pal).sort((a, b) => (a.sp[0].level ?? 99) - (b.sp[0].level ?? 99));
    const g = h('div', { class: 'grid cols2' });
    for (const e of entries) {
      g.append(bossCard(e.pal, e.pal.elements, `Alpha · Lv ${e.sp.map((s) => s.level).filter(Boolean).join(', ') || '?'}`,
        h('div', { class: 'card-row' }, h('b', {}, 'Where'), e.sp.slice(0, 3).map((s) => h('span', { class: 'mini' }, fmt(s.x, s.y))),
          h('button', { style: { marginLeft: '6px' }, onclick: () => go('map', { pal: e.pal.id }) }, 'Map'))));
    }
    body.append(g);
  }
  draw();
}
