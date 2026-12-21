// Inputs used across the hub: a pal picker and a passive picker, both type
// to search with arrow keys and Enter.
import { h, clear, avatar, passiveTag } from '../shared/ui.js';
import { score } from '../../core/search.js';

function typeahead({ placeholder, items, render, onPick, value = '' }) {
  const input = h('input', { type: 'text', placeholder, value });
  const drop = h('div', { class: 'drop', style: { display: 'none' } });
  let hits = [], hi = 0;
  const refresh = () => {
    const q = input.value.trim();
    hits = q ? items().map((it) => ({ it, s: score(q, it.label) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 12).map((x) => x.it) : [];
    hi = 0;
    clear(drop);
    hits.forEach((it, i) => drop.append(h('div', { class: i === hi ? 'hi' : '', onmousedown: (e) => { e.preventDefault(); pick(it); } }, render(it))));
    drop.style.display = hits.length ? '' : 'none';
  };
  const pick = (it) => { onPick(it, input); drop.style.display = 'none'; };
  input.addEventListener('input', refresh);
  input.addEventListener('focus', refresh);
  input.addEventListener('blur', () => setTimeout(() => (drop.style.display = 'none'), 120));
  input.addEventListener('keydown', (e) => {
    if (!hits.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      hi = (hi + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length;
      [...drop.children].forEach((c, i) => c.classList.toggle('hi', i === hi));
    } else if (e.key === 'Enter') { e.preventDefault(); pick(hits[hi]); }
  });
  return h('div', { class: 'picker' }, input, drop);
}

export function palPicker(state, { placeholder = 'Type a pal name', value = '', onPick, filter = null }) {
  const items = () => state.game.pals.filter((p) => !filter || filter(p)).map((p) => ({ label: p.name, pal: p }));
  return typeahead({
    placeholder, value, items, onPick: (it, input) => { input.value = it.pal.name; onPick(it.pal); },
    render: (it) => [avatar(it.pal, 22), it.pal.name, h('span', { class: 'muted small' }, it.pal.elements.join('/'))],
  });
}

export function passivePicker(state, { placeholder = 'Add a passive', onPick }) {
  const items = () => state.game.passives.filter((s) => s.rank > 0).map((s) => ({ label: s.name, s }));
  return typeahead({
    placeholder, items, onPick: (it, input) => { input.value = ''; onPick(it.s); },
    render: (it) => [passiveTag(state.game, it.s.id), h('span', { class: 'muted small' }, it.s.desc.split('\n')[0])],
  });
}

export function seg(options, value, onChange) {
  const el = h('div', { class: 'seg' });
  const draw = (v) => {
    clear(el);
    for (const [id, label] of options) el.append(h('button', { class: id === v ? 'on' : '', onclick: () => { draw(id); onChange(id); } }, label));
  };
  draw(value);
  return el;
}

export function palMini(state, palOrOwned) {
  const owned = palOrOwned.species ? palOrOwned : null;
  const pal = owned ? state.game.pal(owned.species) : palOrOwned;
  return h('div', { class: 'pal-mini' }, avatar(pal, 30), h('div', {},
    h('div', {}, h('b', {}, owned?.nick && !/^🆕/.test(owned.nick) ? owned.nick : pal?.name || '?'),
      owned ? h('span', { class: 'muted small' }, ` ${owned.gender === 'F' ? '♀' : owned.gender === 'M' ? '♂' : ''} Lv ${owned.level}`) : null),
    owned ? h('div', {}, owned.passives.map((id) => passiveTag(state.game, id))) : null));
}
