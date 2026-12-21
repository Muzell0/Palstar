// Every pal: filter by name, element or job, sort, and see the details.
import { h, clear, avatar, chips, workList, card, WORKS } from '../../shared/ui.js';
import { ELEMENTS } from '../../../core/elements.js';
import { score } from '../../../core/search.js';

export function render(state, root, preset, { go }) {
  const f = { q: '', element: '', work: preset?.work || '', minWork: 1, sort: 'dex', owned: 'all', variants: true };
  let selected = preset?.pal ? state.game.pal(preset.pal) : null;

  const list = h('div', { class: 'list' });
  const side = h('div', { class: 'sticky' });
  const count = h('span', { class: 'muted small' });

  root.append(
    h('h1', {}, 'Pals'),
    h('p', { class: 'lead' }, 'Filter by a job to find your best worker, or by element to find a counter.'),
    h('div', { class: 'toolbar' },
      h('input', { type: 'search', placeholder: 'Search by name', oninput: (e) => { f.q = e.target.value; draw(); } }),
      select(['', ...ELEMENTS], f.element, (v) => { f.element = v; draw(); }, 'Any element'),
      select(['', ...WORKS], f.work, (v) => { f.work = v; f.sort = v ? 'work' : f.sort; draw(); }, 'Any job'),
      select(['1', '2', '3', '4', '5'], String(f.minWork), (v) => { f.minWork = Number(v); draw(); }, null, (v) => `Job level ${v}+`),
      select(['dex', 'work', 'atk', 'hp', 'def', 'run', 'rarity', 'power'], f.sort, (v) => { f.sort = v; draw(); }, null, (v) => `Sort: ${SORTS[v]}`),
      state.world ? select(['all', 'owned', 'missing'], f.owned, (v) => { f.owned = v; draw(); }, null, (v) => ({ all: 'All pals', owned: 'Pals I have', missing: "Pals I don't have" }[v])) : null,
      count),
    h('div', { class: 'split' }, list, side),
  );

  function draw() {
    const owned = state.ownedSpecies();
    let pals = state.game.pals.filter((p) => {
      if (f.q && !score(f.q, p.name)) return false;
      if (f.element && !p.elements.includes(f.element)) return false;
      if (f.work && (p.work[f.work] || 0) < f.minWork) return false;
      if (f.owned === 'owned' && !owned.has(p.id)) return false;
      if (f.owned === 'missing' && (owned.has(p.id) || !p.wild)) return false;
      return true;
    });
    const key = {
      dex: (p) => p.dex + (p.variant ? 0.5 : 0), work: (p) => -(p.work[f.work] || Math.max(0, ...Object.values(p.work))) * 1000 - p.craft,
      atk: (p) => -p.atk, hp: (p) => -p.hp, def: (p) => -p.def, run: (p) => -p.run, rarity: (p) => -p.rarity, power: (p) => p.power,
    }[f.sort];
    pals = pals.sort((a, b) => key(a) - key(b) || a.dex - b.dex);
    count.textContent = `${pals.length} pals`;
    clear(list);
    for (const p of pals.slice(0, 300)) {
      list.append(h('div', { class: `item${selected?.id === p.id ? ' sel' : ''}`, onclick: () => { selected = p; draw(); } },
        avatar(p, 36),
        h('div', {}, h('div', { class: 'nm' }, p.name, ' ', h('span', { class: 'muted small' }, `#${p.dex}${p.variant ? 'B' : ''}`), owned.has(p.id) ? h('span', { class: 'mini have', style: { marginLeft: '8px' } }, 'have') : null),
          h('div', {}, chips(p.elements), ' ', workList(p.work))),
        h('div', { class: 'muted small', style: { textAlign: 'right' } }, f.sort === 'dex' || f.sort === 'work' ? `ATK ${p.atk}` : `${SORTS[f.sort]} ${f.sort === 'rarity' ? p.rarity : f.sort === 'power' ? p.power : p[f.sort]}`)));
    }
    detail();
  }

  function detail() {
    clear(side);
    if (!selected) { side.append(h('div', { class: 'panel muted' }, 'Pick a pal to see the details.')); return; }
    const p = selected;
    const parents = state.breeding.parentsOf(p.id);
    side.append(
      card(state, { kind: 'pal', ref: p, title: p.name }),
      p.desc ? h('div', { class: 'panel small muted', style: { marginTop: '10px', lineHeight: 1.5 } }, p.desc) : null,
      h('div', { class: 'panel', style: { marginTop: '10px' } },
        h('div', {}, h('b', {}, 'Breeding'), h('span', { class: 'muted small' }, ` · ${parents.length} parent pairs make it`)),
        h('div', { class: 'row', style: { marginTop: '8px' } },
          h('button', { onclick: () => go('breeding', { tab: 'calc', child: p.id }) }, 'Which parents?'),
          h('button', { onclick: () => go('breeding', { tab: 'routes', target: p.id }) }, 'Route to it'),
          h('button', { onclick: () => go('breeding', { tab: 'planner', target: p.id }) }, 'Plan passives'),
          h('button', { onclick: () => go('map', { pal: p.id }) }, 'On the map'))),
    );
  }

  draw();
}

const SORTS = { dex: 'Paldeck no.', work: 'Job level', atk: 'Attack', hp: 'HP', def: 'Defense', run: 'Speed', rarity: 'Rarity', power: 'Breed power' };

function select(values, value, onChange, emptyLabel, label = (v) => v) {
  return h('select', { onchange: (e) => onChange(e.target.value) },
    values.map((v) => h('option', { value: v, selected: v === value }, v === '' ? emptyLabel : label(v))));
}
