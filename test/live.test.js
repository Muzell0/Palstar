import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseLive, liveCandidates } from '../src/main/live.js';
import { parseLibraryFolders, installBridge, bridgeInstalled, fromGameFolder, MOD_FOLDER } from '../src/main/mod.js';
import { toMap } from '../src/core/coords.js';

const fixture = fs.readFileSync(new URL('./fixtures/bridge-live.json', import.meta.url), 'utf8');

describe('live file', () => {
  it('reads what the bridge mod writes', () => {
    const t = JSON.parse(fixture).t;
    const s = parseLive(fixture, t * 1000 + 1000);
    expect(s.fresh).toBe(true);
    expect(s.player).toEqual({ x: -167230, y: 96430, z: 500, yaw: 42.5 });
    expect(s.markers.map((m) => m.kind)).toEqual(['FastTravel', 'CustomMarker']);
    // the position in the fixture is near the Anubis alpha's map coordinates
    const { x: mx, y: my } = toMap(s.player.x, s.player.y);
    expect(Math.abs(mx)).toBeLessThan(1000);
    expect(Math.abs(my)).toBeLessThan(1000);
  });

  it('marks old files as not fresh and rejects junk', () => {
    const t = JSON.parse(fixture).t;
    expect(parseLive(fixture, t * 1000 + 60000).fresh).toBe(false);
    expect(parseLive('{"v":1,"t":1,"play')).toBeNull();
    expect(parseLive('{"v":2,"player":{"x":1,"y":2}}')).toBeNull();
    expect(parseLive('{"v":1,"player":{"x":"a","y":2}}')).toBeNull();
    const s = parseLive('{"v":1,"t":1,"player":{"x":1,"y":2},"markers":[{"x":null,"y":1},{"x":3,"y":4}]}', 2000);
    expect(s.markers).toHaveLength(1);
    expect(s.player.yaw).toBe(0);
  });

  it('looks in the custom file first, then LOCALAPPDATA, then the game folder', () => {
    const list = liveCandidates({ liveFile: '/x/custom.json', gameFolder: '/games/Palworld' });
    expect(list[0]).toBe('/x/custom.json');
    expect(list[1]).toMatch(/Palstar[\\/]live\.json$/);
    expect(list[2]).toBe(path.join('/games/Palworld', 'Mods', 'PalstarBridge.live.json'));
  });
});

describe('mod install', () => {
  it('parses Steam library folders', () => {
    const vdf = `"libraryfolders"\n{\n\t"0"\n\t{\n\t\t"path"\t\t"C:\\\\Program Files (x86)\\\\Steam"\n\t}\n\t"1"\n\t{\n\t\t"path"\t\t"D:\\\\SteamLibrary"\n\t}\n}`;
    expect(parseLibraryFolders(vdf)).toEqual(['C:\\Program Files (x86)\\Steam', 'D:\\SteamLibrary']);
  });

  it('copies the bridge into a numeric workshop folder and spots UE4SS', () => {
    const lib = fs.mkdtempSync(path.join(os.tmpdir(), 'palstar-lib-'));
    const game = path.join(lib, 'steamapps', 'common', 'Palworld');
    fs.mkdirSync(path.join(game, 'Pal'), { recursive: true });
    const where = fromGameFolder(game);
    expect(where.workshop).toBe(path.join(lib, 'steamapps', 'workshop', 'content', '1623730'));
    fs.mkdirSync(path.join(where.workshop, '111'), { recursive: true });
    fs.writeFileSync(path.join(where.workshop, '111', 'Info.json'), JSON.stringify({ ModName: 'UE4SS Experimental (Palworld)', PackageName: 'UE4SSExperimentalPW' }));
    expect(bridgeInstalled(where)).toBe(false);
    const src = fileURLToPathSafe(new URL('../mod/PalstarBridge', import.meta.url));
    const r = installBridge(src, where);
    expect(r.ue4ss).toBe(true);
    expect(/^\d+$/.test(MOD_FOLDER)).toBe(true);
    expect(fs.existsSync(path.join(r.target, 'Scripts', 'main.lua'))).toBe(true);
    const info = JSON.parse(fs.readFileSync(path.join(r.target, 'Info.json'), 'utf8'));
    expect(info.Dependencies).toContain('UE4SSExperimentalPW');
    expect(info.InstallRule[0].Type).toBe('Lua');
    expect(bridgeInstalled(where)).toBe(true);
    fs.rmSync(lib, { recursive: true, force: true });
  });
});

function fileURLToPathSafe(u) { return decodeURIComponent(u.pathname); }
