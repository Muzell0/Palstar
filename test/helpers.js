import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGame } from '../src/core/game.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => JSON.parse(fs.readFileSync(path.join(root, 'data', f), 'utf8'));

let game;
export function loadGame() {
  game ??= createGame({
    pals: read('pals.json'), passives: read('passives.json'), breeding: read('breeding.json'),
    places: read('places.json'), bosses: read('bosses.json'), meta: read('meta.json'),
  });
  return game;
}
