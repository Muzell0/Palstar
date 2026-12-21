// Shared state for both windows: the game data, the save, the plan.
import { createGame } from '../../core/game.js';
import { createBreeding } from '../../core/breeding.js';
import { buildIndex } from '../../core/search.js';
import { buildPlan } from '../../core/plan.js';

// catch page errors so the smoke test can fail on them
window.__errors = [];
window.addEventListener('error', (e) => window.__errors.push(String(e.message || e)));
window.addEventListener('unhandledrejection', (e) => window.__errors.push(String(e.reason?.stack || e.reason)));

const api = window.palstar || null;

async function json(f) {
  const r = await fetch(`palstar://app/data/${f}`);
  if (!r.ok) throw new Error(`could not load ${f}`);
  return r.json();
}

export async function boot() {
  const [pals, passives, breeding, places, bosses, meta] = await Promise.all(
    ['pals.json', 'passives.json', 'breeding.json', 'places.json', 'bosses.json', 'meta.json'].map(json),
  );
  const game = createGame({ pals, passives, breeding, places, bosses, meta });
  const br = createBreeding(game);
  const state = {
    api,
    game,
    breeding: br,
    index: buildIndex(game),
    settings: api ? await api.settings() : { answers: {}, done: [], hotkeys: {}, layers: {}, minimap: {} },
    world: api ? await api.world() : null,
    live: api ? await api.live() : { status: 'off' },
    listeners: new Set(),
  };
  state.plan = () => buildPlan(state.settings.answers, saveFacts(state.world), game);
  state.emit = (what) => { for (const l of state.listeners) l(what); };
  state.on = (fn) => state.listeners.add(fn);
  state.save = async (patch) => {
    const r = await api?.setSettings(patch);
    state.settings = r?.settings || { ...state.settings, ...patch };
    state.emit('settings');
    return r;
  };
  state.owned = () => state.world?.pals || [];
  state.ownedSpecies = () => new Set(state.owned().map((p) => p.species));
  if (api) {
    api.onWorld((w) => { state.world = w; state.emit('world'); });
    api.onWorldLoading(() => state.emit('world-loading'));
    api.onWorldError((m) => { state.worldError = m; state.emit('world-error'); });
    api.onLive((s) => { state.live = { ...state.live, ...s }; state.emit('live'); });
    api.onPlanChanged(async () => { state.settings = await api.settings(); state.emit('settings'); });
  }
  return state;
}

export function saveFacts(world) {
  if (!world) return null;
  const me = world.players[0];
  return { level: me?.level || null, owned: world.pals };
}
