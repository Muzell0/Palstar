// Finds Palworld on Steam and installs the Palstar Bridge mod for the game's
// built-in mod loader. Palworld 1.x loads mods from numbered folders in the
// Steam Workshop content folder; the mod needs "UE4SS Experimental
// (Palworld)" from the Workshop, then both are switched on in
// Options > Mod Management.

import fs from 'node:fs';
import path from 'node:path';

export const APP_ID = '1623730';
export const MOD_FOLDER = '3141592653'; // Palworld only loads numeric folder names

const STEAM_GUESSES = [
  'C:\\Program Files (x86)\\Steam',
  'C:\\Program Files\\Steam',
  'D:\\Steam', 'D:\\SteamLibrary', 'E:\\SteamLibrary', 'F:\\SteamLibrary',
];

// libraryfolders.vdf lists every Steam library; pull out the "path" values
export function parseLibraryFolders(vdf) {
  const out = [];
  const re = /"path"\s+"([^"]+)"/g;
  let m;
  while ((m = re.exec(vdf))) out.push(m[1].replace(/\\\\/g, '\\'));
  return out;
}

export function steamLibraries(extra = []) {
  const libs = new Set();
  for (const root of [...extra, ...STEAM_GUESSES]) {
    const vdf = path.join(root, 'steamapps', 'libraryfolders.vdf');
    try {
      for (const p of parseLibraryFolders(fs.readFileSync(vdf, 'utf8'))) libs.add(p);
      libs.add(root);
    } catch { /* not a steam root */ }
    if (fs.existsSync(path.join(root, 'steamapps'))) libs.add(root);
  }
  return [...libs];
}

// { library, game, workshop } or null
export function findPalworld(extra = []) {
  for (const lib of steamLibraries(extra)) {
    const game = path.join(lib, 'steamapps', 'common', 'Palworld');
    if (fs.existsSync(path.join(game, 'Pal'))) {
      return { library: lib, game, workshop: path.join(lib, 'steamapps', 'workshop', 'content', APP_ID) };
    }
  }
  return null;
}

// a game folder the user picked by hand -> the same shape
export function fromGameFolder(game) {
  if (!fs.existsSync(path.join(game, 'Pal'))) return null;
  const lib = path.resolve(game, '..', '..', '..');
  return { library: lib, game, workshop: path.join(lib, 'steamapps', 'workshop', 'content', APP_ID) };
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

export function installBridge(modSource, where) {
  const target = path.join(where.workshop, MOD_FOLDER);
  fs.rmSync(target, { recursive: true, force: true });
  copyDir(modSource, target);
  const ue4ss = fs.existsSync(where.workshop) && fs.readdirSync(where.workshop).some((d) => {
    try {
      const info = JSON.parse(fs.readFileSync(path.join(where.workshop, d, 'Info.json'), 'utf8'));
      return /ue4ss/i.test(info.PackageName || '') || /ue4ss/i.test(info.ModName || '');
    } catch { return false; }
  });
  return { target, ue4ss };
}

export function bridgeInstalled(where) {
  return !!where && fs.existsSync(path.join(where.workshop, MOD_FOLDER, 'Info.json'));
}
