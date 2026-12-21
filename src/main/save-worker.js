// Reads a world in a worker thread, so a big Level.sav never freezes the
// hotkeys or the overlay.
import { parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs';
import path from 'node:path';
import { createGame } from '../core/game.js';
import { readWorld } from '../save/world.js';

const read = (f) => JSON.parse(fs.readFileSync(path.join(workerData.dataDir, f), 'utf8'));
const game = createGame({
  pals: read('pals.json'), passives: read('passives.json'), breeding: { species: [], table: [], gendered: [] },
  places: { fastTravel: [], towers: [], spawns: [], dungeons: [] }, bosses: [], meta: {},
});

parentPort.on('message', async ({ id, folder }) => {
  try {
    const world = await readWorld(folder, game);
    parentPort.postMessage({ id, world });
  } catch (e) {
    parentPort.postMessage({ id, error: e.message });
  }
});
