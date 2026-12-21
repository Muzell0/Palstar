// My pals: load your save, see everything you own, and what is missing.
import { h, clear, avatar, chips, passiveTag, stars } from '../../shared/ui.js';
import { score } from '../../../core/search.js';
import { fmt } from '../../../core/coords.js';

export function render(state, root, _preset, { go }) {
  const top = h('div');
  const body = h('div');
  root.append(h('h1', {}, 'My pals'), top, body);
  const f = { q: '', where: 'all', owner: 'all', passive: '', view: 'pals' };

  async function drawTop() {
    clear(top);
    if (state.world) {
      const w = state.world;
      top.append(h('div', { class: 'panel row' },
        h('div', { class: 'grow' }, h('b', {}, w.world?.name || 'World'), h('span', { class: 'muted' }, ` · ${w.pals.length} pals · ${w.players.map((p) => `${p.name} (Lv ${p.level})`).join(', ')}`),
          h('div', { class: 'muted small' }, `Read ${new Date(w.readAt).toLocaleTimeString()} · reloads by itself when the game saves`)),
        h('button', { onclick: () => state.api.loadWorld(w.folder) }, 'Reload'),
        h('button', { onclick: () => pick() }, 'Other world')));
      return;
    }
    top.append(h('p', { class: 'lead' }, 'Palstar reads your save to plan with the pals you really have. It only reads: your save is never changed.'));
    const box = h('div', { class: 'panel' }, h('span', { class: 'muted' }, 'Looking for your worlds…'));
    top.append(box);
    if (!state.api) return;
    const { root: saveDir, worlds } = await state.api.findWorlds();
    clear(box);
    if (worlds.length) {
      box.append(h('div', { class: 'muted small' }, `Found in ${saveDir}`));
      for (const w of worlds.slice(0, 8)) {
        box.append(h('div', { class: 'item', style: { gridTemplateColumns: '1fr auto' }, onclick: () => load(w.folder) },
          h('div', {}, h('div', { class: 'nm' }, w.name), h('div', { class: 'muted small' }, `${w.host ? `Host ${w.host} · ` : ''}saved ${new Date(w.modified).toLocaleString()}`)),
          h('button', { class: 'primary' }, 'Load')));
      }
    } else {
      box.append(h('div', {}, 'No worlds found in the usual place. ', h('span', { class: 'muted' }, state.settings.answers.mode === 'guest' ? "If a friend hosts, the world is on their PC: ask them for the world folder." : 'Pick the world folder by hand (it has Level.sav in it).')));
    }
    box.append(h('div', { style: { marginTop: '10px' } }, h('button', { onclick: () => pick() }, 'Pick a world folder…')));
  }

  async function load(folder) {
    state.toast('Reading your save…');
    try { await state.api.loadWorld(folder); } catch (e) { state.toast(e.message, 6000); }
  }
  async function pick() {
    try { await state.api.pickWorld(); } catch (e) { state.toast(e.message, 6000); }
  }

  function drawBody() {
    clear(body);
    if (!state.world) return;
    const w = state.world;
    const owners = [...new Map(w.players.map((p) => [p.uid, p.name])).entries()];
    body.append(h('div', { class: 'toolbar', style: { marginTop: '16px' } },
      h('div', { class: 'seg' }, ['pals', 'missing', 'stats'].map((v) => h('button', { class: f.view === v ? 'on' : '', onclick: () => { f.view = v; drawBody(); } }, { pals: 'My pals', missing: 'Missing', stats: 'Overview' }[v]))),
      f.view === 'pals' ? [
        h('input', { type: 'search', placeholder: 'Name or passive', value: f.q, oninput: (e) => { f.q = e.target.value; drawList(); } }),
        sel([['all', 'Everywhere'], ['party', 'Party'], ['palbox', 'Palbox'], ['base', 'Bases and storage']], f.where, (v) => { f.where = v; drawList(); }),
        owners.length > 1 ? sel([['all', 'Everyone'], ...owners], f.owner, (v) => { f.owner = v; drawList(); }) : null,
      ] : null));
    const list = h('div', { class: 'list' });
    body.append(list);

    function drawList() {
      clear(list);
      if (f.view === 'missing') return missing(list);
      if (f.view === 'stats') return stats(list);
      const q = f.q.trim();
      const pals = w.pals.filter((p) => (f.where === 'all' || p.where === f.where) && (f.owner === 'all' || p.owner === f.owner) &&
        (!q || score(q, p.name) || (p.nick && score(q, p.nick)) || p.passives.some((id) => score(q, state.game.passiveName(id)) >= 40)))
        .sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));
      list.append(h('div', { class: 'muted small' }, `${pals.length} pals`));
      for (const p of pals.slice(0, 400)) {
        const pal = state.game.pal(p.species);
        list.append(h('div', { class: 'item', style: { gridTemplateColumns: '40px 1fr 220px' } },
          avatar(pal, 36),
          h('div', {},
            h('div', { class: 'nm' }, p.nick && !/^🆕/.test(p.nick) && p.nick !== p.name ? `${p.nick} ` : '', p.name, ' ', h('span', { class: 'muted small' }, `${p.gender === 'F' ? '♀' : p.gender === 'M' ? '♂' : ''} Lv ${p.level}`), ' ', stars(p.rank), p.lucky ? h('span', { class: 'mini', style: { marginLeft: '6px' } }, 'Lucky') : null, p.alpha ? h('span', { class: 'mini', style: { marginLeft: '6px' } }, 'Alpha') : null),
            h('div', {}, p.passives.length ? p.passives.map((id) => passiveTag(state.game, id)) : h('span', { class: 'muted small' }, 'No passives'))),
          h('div', { class: 'small muted', style: { textAlign: 'right' } },
            h('div', {}, `IV HP ${p.ivs.hp} · ATK ${p.ivs.atk} · DEF ${p.ivs.def}`),
            h('div', {}, `${{ party: 'Party', palbox: 'Palbox', base: 'Base / storage' }[p.where]}${owners.length > 1 && p.ownerName ? ` · ${p.ownerName}` : ''}`))));
      }
    }

    function missing(list) {
      const have = state.ownedSpecies();
      const miss = state.game.pals.filter((p) => p.wild && !have.has(p.id)).sort((a, b) => a.wild[0] - b.wild[0]);
      list.append(h('p', { class: 'muted' }, `${miss.length} pals you can catch in the wild that are not in this save. Lowest level first.`));
      for (const p of miss) {
        const sp = state.game.places.spawns.filter((s) => s.pal === p.id);
        list.append(h('div', { class: 'item', onclick: () => go('pals', { pal: p.id }) },
          avatar(p, 36),
          h('div', {}, h('div', { class: 'nm' }, p.name), chips(p.elements)),
          h('div', { class: 'muted small', style: { textAlign: 'right' } }, `Wild Lv ${p.wild[0]}–${p.wild[1]}`, sp.length ? h('div', {}, `Alpha at ${fmt(sp[0].x, sp[0].y)}`) : null)));
      }
    }

    function stats(list) {
      const by = {};
      for (const p of w.pals) by[p.where] = (by[p.where] || 0) + 1;
      const passCount = {};
      for (const p of w.pals) for (const id of p.passives) passCount[id] = (passCount[id] || 0) + 1;
      const topPass = Object.entries(passCount).sort((a, b) => b[1] - a[1]).slice(0, 16);
      const have = state.ownedSpecies();
      const catchable = state.game.pals.filter((p) => p.wild);
      list.append(h('div', { class: 'grid cols3' },
        stat('Pals', w.pals.length), stat('Species', `${have.size}`), stat('Catchable species caught', `${catchable.filter((p) => have.has(p.id)).length} / ${catchable.length}`),
        stat('Party', by.party || 0), stat('Palbox', by.palbox || 0), stat('Bases and storage', by.base || 0)),
      h('h2', {}, 'Most common passives'),
      h('div', {}, topPass.map(([id, n]) => h('span', { style: { marginRight: '8px' } }, passiveTag(state.game, id), h('span', { class: 'muted small' }, `×${n}`)))));
    }

    drawList();
  }

  drawTop();
  drawBody();
  return null;
}

function stat(label, value) {
  return h('div', { class: 'panel' }, h('div', { class: 'muted small' }, label), h('div', { class: 'big-num' }, value));
}

function sel(options, value, onChange) {
  return h('select', { onchange: (e) => onChange(e.target.value) }, options.map(([v, l]) => h('option', { value: v, selected: v === value }, l)));
}
