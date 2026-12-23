import { describe, it, expect } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { loadGame } from './helpers.js';
import { readWorld, findWorlds } from '../src/save/world.js';
import { parseHeader, decompress, compressZlib } from '../src/save/sav.js';
import { Reader } from '../src/save/gvas.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const fx = (p) => path.join(here, 'fixtures', p);
const game = loadGame();

describe('sav container', () => {
  it('reads Oodle (1.x) and zlib headers', () => {
    expect(parseHeader(fs.readFileSync(fx('world1-oodle/Level.sav'))).magic).toBe('PlM');
    expect(parseHeader(fs.readFileSync(fx('world-zlib/Level.sav'))).magic).toBe('PlZ');
  });
  it('zlib round trip', async () => {
    const gvas = Buffer.from('GVAS some bytes');
    expect((await decompress(compressZlib(gvas))).toString()).toBe('GVAS some bytes');
  });
  it('rejects files that are not saves', () => {
    expect(() => parseHeader(Buffer.alloc(32))).toThrow(/not a Palworld save/);
  });
});

describe('gvas', () => {
  it('reads the header of a real save', async () => {
    const raw = await decompress(fs.readFileSync(fx('world1-oodle/Level.sav')));
    const h = new Reader(raw).header();
    expect(h.magic).toBe('GVAS');
    expect(h.className).toMatch(/PalWorldSaveGame/);
  });
});

describe('world', () => {
  it('reads a 1.x world: players, pals, passives, where they are', async () => {
    const w = await readWorld(fx('world1-oodle'), game);
    expect(w.players.map((p) => p.name).sort()).toEqual(['O', 'sky']);
    expect(w.pals.length).toBe(11);
    const jet = w.pals.find((p) => p.species === 'JetDragon');
    expect(jet.name).toBe('Jetragon');
    expect(jet.passives).toContain('Legend');
    expect(jet.ivs.hp).toBe(100);
    expect(jet.gender).toBe('F');
    expect(new Set(w.pals.map((p) => p.where))).toEqual(new Set(['party', 'palbox']));
    expect(w.pals.every((p) => p.ownerName)).toBe(true);
  });
  it('reads an older zlib world with unicode names', async () => {
    const w = await readWorld(fx('world-zlib'), game);
    expect(w.players).toHaveLength(1);
    expect(w.world.host).toContain('测试');
  });
  it('explains a wrong folder', async () => {
    await expect(readWorld(here, game)).rejects.toThrow(/Level\.sav/);
  });
  it('finds worlds in a save folder', async () => {
    const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'palstar-'));
    const w = path.join(tmp, '76561198000000000', 'ABCDEF');
    fs.mkdirSync(w, { recursive: true });
    for (const f of ['Level.sav', 'LevelMeta.sav']) fs.copyFileSync(fx(`world1-oodle/${f}`), path.join(w, f));
    const found = await findWorlds(tmp);
    expect(found).toHaveLength(1);
    expect(found[0].name).toBe('Autosave_W');
    fs.rmSync(tmp, { recursive: true });
  });
});
