// The hub window: a sidebar of tools, ordered by your plan, and the views.
import { boot } from '../shared/app.js';
import { h, clear } from '../shared/ui.js';
import { MODULES } from '../../core/plan.js';
import * as onboarding from './views/onboarding.js';
import * as plan from './views/plan.js';
import * as pals from './views/pals.js';
import * as breeding from './views/breeding.js';
import * as mypals from './views/mypals.js';
import * as map from './views/map.js';
import * as bosses from './views/bosses.js';
import * as settings from './views/settings.js';

const VIEWS = { onboarding, plan, pals, breeding, mypals, map, bosses, settings };

const state = await boot();
let current = null, cleanup = null;

export function toast(msg, ms = 2600) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('on'), ms);
}
state.toast = toast;

function nav() {
  const tabs = clear(document.getElementById('tabs'));
  const p = state.plan();
  const open = p.steps.filter((s) => !state.settings.done.includes(s.id)).length;
  for (const id of p.order) {
    const m = MODULES[id];
    tabs.append(h('button', { class: `tab${current === id ? ' on' : ''}`, onclick: () => go(id) },
      h('span', { class: 'ic' }, m.icon), m.title, id === 'plan' && open ? h('span', { class: 'badge' }, open) : null));
  }
  const foot = clear(document.getElementById('nav-foot'));
  const live = state.live?.status || 'off';
  foot.append(
    h('div', {}, h('span', { class: `dot ${live}` }), live === 'live' ? 'Live: in game' : live === 'stale' ? 'Live: game paused or closed' : 'Live: off'),
    h('div', {}, h('span', { class: `dot ${state.world ? 'live' : ''}` }), state.world ? `Save: ${state.world.world?.name || 'loaded'}` : 'Save: not loaded'),
    h('div', { class: 'small', style: { marginTop: '6px' } }, h('span', { class: 'kbd' }, state.settings.hotkeys.search || 'Alt+K'), ' search in game'),
  );
}

export function go(id, preset = null) {
  if (!VIEWS[id]) id = 'plan';
  cleanup?.();
  cleanup = null;
  current = id;
  const root = clear(document.getElementById('view'));
  root.scrollTop = 0;
  try {
    cleanup = VIEWS[id].render(state, root, preset, { go, toast }) || null;
  } catch (e) {
    root.append(h('div', { class: 'callout' }, `Something went wrong drawing this page: ${e.message}`));
    window.__errors.push(e.stack);
  }
  nav();
}
state.go = go;
window.__go = go;

state.on((what) => {
  if (what === 'live') { nav(); return; }
  if (what === 'world-error') toast(state.worldError, 6000);
  if (what === 'world') toast(`Save loaded: ${state.world.pals.length} pals`);
  if (['world', 'settings'].includes(what) && current && VIEWS[current].refresh) VIEWS[current].refresh(what);
  else if (what === 'world' && current) go(current);
  nav();
});

state.api?.onGoto((module, preset) => go(module, preset));
state.api?.onHotkeysFailed((names) => toast(`Some hotkeys are taken by another app: ${names.join(', ')}. Change them in Settings.`, 7000));

go(state.settings.onboarded ? 'plan' : 'onboarding');
