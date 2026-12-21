// Settings: hotkeys, overlay widgets, live mode, the map picture, about.
import { h, clear } from '../../shared/ui.js';

const KEYS = [['search', 'Quick Search'], ['hub', 'Open Palstar'], ['nextUp', 'Show/hide Next up'], ['minimap', 'Show/hide minimap']];

export function render(state, root, _preset, { go }) {
  const s = state.settings;
  const plan = state.plan();
  const modBox = h('div', { class: 'muted' }, 'Checking…');
  const about = h('div', { class: 'muted small' });

  root.append(
    h('h1', {}, 'Settings'),

    h('h2', {}, 'Your answers'),
    h('div', { class: 'panel row' }, h('span', { class: 'grow muted' }, 'Your plan and the order of the tools come from the setup questions.'), h('button', { onclick: () => go('onboarding') }, 'Retake setup')),

    h('h2', {}, 'Hotkeys'),
    h('div', { class: 'panel' },
      h('table', {}, KEYS.map(([id, label]) => h('tr', {}, h('td', {}, label), h('td', {}, keyInput(state, id))))),
      h('div', { class: 'muted small', style: { marginTop: '8px' } }, 'Click a box and press the new keys. Use Alt, Ctrl or Shift with a letter so it does not clash with the game.')),

    h('h2', {}, 'Overlay'),
    h('div', { class: 'panel' },
      toggle('Next up list', state.settings.widgets?.nextUp ?? plan.widgets.nextUp, (v) => setWidget(state, 'nextUp', v)),
      toggle('Minimap (needs Live mode)', state.settings.widgets?.minimap ?? plan.widgets.minimap, (v) => setWidget(state, 'minimap', v)),
      toggle('Minimap turns with you', s.minimap.rotate, (v) => state.save({ minimap: { ...state.settings.minimap, rotate: v } }).then(() => state.api?.planChanged())),
      h('div', { class: 'row', style: { marginTop: '8px' } }, 'Search cards stay for',
        h('input', { type: 'number', min: 2, max: 60, value: s.cardSeconds, style: { width: '70px' }, onchange: (e) => state.save({ cardSeconds: Math.max(2, Math.min(60, Number(e.target.value) || 6)) }).then(() => state.api?.planChanged()) }), 'seconds'),
      state.settings.widgets ? h('button', { style: { marginTop: '8px' }, onclick: async () => { await state.save({ widgets: null }); state.api?.planChanged(); go('settings'); } }, 'Back to what my plan suggests') : null),

    h('h2', {}, 'Live mode'),
    h('div', { class: 'panel' },
      h('p', { style: { marginTop: 0, lineHeight: 1.55 } }, 'The live minimap needs a small mod, the Palstar Bridge. It only reads where you are and writes it to a file for Palstar. It does not change the game.'),
      h('ol', { class: 'muted', style: { lineHeight: 1.7 } },
        h('li', {}, 'Subscribe to "UE4SS Experimental (Palworld)" on the Steam Workshop.'),
        h('li', {}, 'Click Install below.'),
        h('li', {}, 'In Palworld: Options > Mod Management, turn on UE4SS and Palstar Bridge, save, restart the game.')),
      modBox),

    h('h2', {}, 'Save'),
    h('div', { class: 'panel' },
      toggle('Reload my pals when the game saves', s.autoReload, (v) => state.save({ autoReload: v })),
      h('div', { class: 'muted small' }, state.world ? `Using ${state.world.folder}` : 'No save loaded.')),

    h('h2', {}, 'Map picture'),
    h('div', { class: 'panel row' },
      h('span', { class: 'grow muted' }, s.mapImage ? 'Using your picture under the map.' : 'Palstar does not ship game art. You can pick a square picture of the world map (for example a screenshot of the full map) to draw under the points.'),
      h('button', { onclick: async () => { const r = await state.api?.pickMapImage(); if (r) { state.settings.mapImage = r; state.toast('Map picture set.'); } } }, 'Pick picture'),
      s.mapImage ? h('button', { onclick: async () => { await state.save({ mapImage: null }); go('settings'); } }, 'Remove') : null),

    h('h2', {}, 'About'),
    h('div', { class: 'panel' }, about,
      h('div', { class: 'row', style: { marginTop: '10px' } },
        toggle('Check for updates on start', s.checkUpdates, (v) => state.save({ checkUpdates: v })),
        h('button', { onclick: async () => { const r = await state.api?.checkUpdates(); state.toast(r?.ok ? (r.version && r.version !== r.current ? `Downloading ${r.version}…` : 'You have the latest version.') : (r?.reason || 'Could not check.'), 5000); } }, 'Check now'))),
  );

  (async () => {
    const info = await state.api?.info();
    const m = state.game.meta;
    clear(about).append(
      h('div', {}, `Palstar ${info?.version || ''} · game data for Palworld ${m.gameVersion}, built ${m.builtAt}`),
      h('div', {}, 'Free and open source (GPL-3.0). Not affiliated with Pocketpair. Palworld is a trademark of Pocketpair, Inc.'),
      h('div', {}, 'Game data: ', m.sources.map((src, i) => [i ? ', ' : '', h('a', { href: '#', onclick: (e) => { e.preventDefault(); state.api?.openExternal(`https://github.com/${src.repo}`); } }, src.name), ` (${src.license})`])),
    );
    const st = await state.api?.modStatus();
    clear(modBox);
    if (!st) return;
    const live = state.live?.status;
    modBox.append(h('div', { class: 'row' },
      h('span', { class: 'grow' }, st.installed ? '✓ Palstar Bridge is installed.' : st.where ? `Palworld found at ${st.where.game}.` : 'Palworld was not found automatically. You can pick its folder.',
        live === 'live' ? h('span', { class: 'mini have', style: { marginLeft: '8px' } }, 'Live now') : null),
      h('button', { class: st.installed ? '' : 'primary', onclick: async () => {
        const r = await state.api.installMod();
        if (r.ok) state.toast(r.ue4ss ? 'Installed. Turn it on in Options > Mod Management.' : 'Installed. Now subscribe to UE4SS Experimental (Palworld) on the Workshop.', 7000);
        else if (r.reason !== 'cancelled') state.toast(r.reason, 6000);
        go('settings');
      } }, st.installed ? 'Reinstall' : 'Install')));
  })();
}

function setWidget(state, w, v) {
  const plan = state.plan();
  const cur = state.settings.widgets || { nextUp: plan.widgets.nextUp, minimap: plan.widgets.minimap };
  return state.save({ widgets: { ...cur, [w]: v } }).then(() => state.api?.planChanged());
}

function toggle(label, on, onChange) {
  return h('label', { class: 'row', style: { gap: '8px', margin: '4px 0' } }, h('input', { type: 'checkbox', checked: !!on, onchange: (e) => onChange(e.target.checked) }), label);
}

function keyInput(state, id) {
  const input = h('input', { type: 'text', value: state.settings.hotkeys[id] || '', readonly: true, style: { width: '160px' } });
  input.addEventListener('keydown', async (e) => {
    e.preventDefault();
    if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return;
    if (e.key === 'Backspace' || e.key === 'Delete') { input.value = ''; }
    else {
      const parts = [];
      if (e.ctrlKey) parts.push('Ctrl');
      if (e.altKey) parts.push('Alt');
      if (e.shiftKey) parts.push('Shift');
      const k = e.key.length === 1 ? e.key.toUpperCase() : e.key.replace(/^Arrow/, '');
      parts.push(k);
      input.value = parts.join('+');
    }
    const r = await state.save({ hotkeys: { ...state.settings.hotkeys, [id]: input.value } });
    if (r?.failed?.length) state.toast(`That key is taken by another app: ${input.value}`, 5000);
    else state.toast('Saved.');
  });
  return input;
}
