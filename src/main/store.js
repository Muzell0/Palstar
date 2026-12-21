// Settings and answers, kept as one JSON file in the app's user data folder
// (%APPDATA%\Palstar). Written atomically so a crash can't leave half a file.

import fs from 'node:fs';
import path from 'node:path';

export const DEFAULTS = {
  onboarded: false,
  answers: {},
  done: [], // plan step ids ticked off
  hotkeys: { search: 'Alt+K', minimap: 'Alt+V', hub: 'Alt+C', nextUp: 'Alt+N' },
  widgets: null, // null = follow the plan; else { nextUp, minimap }
  cardSeconds: 6,
  minimap: { rotate: false, zoom: 1, corner: 'TR' },
  worldFolder: null,
  autoReload: true,
  liveFile: null, // where the bridge mod writes; found automatically when null
  gameFolder: null, // Palworld install folder, for installing the bridge mod
  mapImage: null, // optional picture under the map
  layers: { fastTravel: true, towers: true, alphas: true, dungeons: false, predators: false },
  checkUpdates: true,
};

export function createStore(dir) {
  const file = path.join(dir, 'settings.json');
  let data = { ...DEFAULTS };
  try {
    data = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
    data.hotkeys = { ...DEFAULTS.hotkeys, ...data.hotkeys };
    data.layers = { ...DEFAULTS.layers, ...data.layers };
    data.minimap = { ...DEFAULTS.minimap, ...data.minimap };
  } catch {
    // first run, or an unreadable file: start from defaults
  }
  const listeners = new Set();

  function save() {
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, file);
  }

  return {
    get: () => data,
    set(patch) {
      data = { ...data, ...patch };
      save();
      for (const l of listeners) l(data);
      return data;
    },
    onChange: (fn) => (listeners.add(fn), () => listeners.delete(fn)),
    file,
  };
}
