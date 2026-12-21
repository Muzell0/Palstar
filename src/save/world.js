// Reads a Palworld world folder (the one with Level.sav in it) into a list
// of pals and players. Read-only: it never writes to the save.
//
//   <world>/Level.sav        every pal and player in the world
//   <world>/LevelMeta.sav    the world's name and host
//   <world>/Players/*.sav    each player's party and Palbox container ids

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Reader } from './gvas.js';
import { decompress } from './sav.js';

const MAP = '.worldSaveData.CharacterSaveParameterMap';
const HINTS = { [`${MAP}.Key`]: 'StructProperty', [`${MAP}.Value`]: 'StructProperty' };

async function gvasOf(file, opts) {
  const raw = await decompress(await fs.promises.readFile(file));
  const r = new Reader(raw, opts);
  r.header();
  return r.properties('');
}

const num = (v) => (typeof v === 'number' ? v : v == null ? 0 : Number(v) || 0);
const gender = (g) => (!g ? null : /female/i.test(g) ? 'F' : /male/i.test(g) ? 'M' : null);

// one character's RawData bytes -> its SaveParameter
export function decodeCharacter(raw) {
  const r = new Reader(raw);
  const obj = r.properties('.RawData');
  return obj.SaveParameter || obj;
}

export async function readLevel(file) {
  const props = await gvasOf(file, {
    want: (p) => p === '.worldSaveData' || p.startsWith(MAP),
    hints: HINTS,
  });
  const entries = props.worldSaveData?.CharacterSaveParameterMap || [];
  const out = [];
  for (const [key, value] of entries) {
    let sp;
    try {
      sp = decodeCharacter(value.RawData);
    } catch (e) {
      continue; // one broken entry should not lose the rest
    }
    out.push({ key, sp });
  }
  return out;
}

export async function readPlayer(file) {
  const p = await gvasOf(file);
  const sd = p.SaveData || {};
  return {
    uid: sd.PlayerUId || path.basename(file, '.sav'),
    party: sd.OtomoCharacterContainerId?.ID || null,
    palbox: sd.PalStorageContainerId?.ID || null,
  };
}

export async function readMeta(file) {
  try {
    const p = await gvasOf(file);
    return { name: p.SaveData?.WorldName || null, host: p.SaveData?.HostPlayerName || null };
  } catch {
    return { name: null, host: null };
  }
}

// game: from createGame, to name species. Returns everything the app shows.
export async function readWorld(folder, game) {
  const level = path.join(folder, 'Level.sav');
  if (!fs.existsSync(level)) throw new Error(`No Level.sav in ${folder}. Pick the world folder: it has Level.sav and a Players folder in it.`);

  const meta = await readMeta(path.join(folder, 'LevelMeta.sav'));
  const playersDir = path.join(folder, 'Players');
  const playerFiles = fs.existsSync(playersDir) ? fs.readdirSync(playersDir).filter((f) => /\.sav$/i.test(f) && !/_dps/i.test(f)) : [];
  const playerInfo = [];
  for (const f of playerFiles) {
    try { playerInfo.push(await readPlayer(path.join(playersDir, f))); } catch { /* skip unreadable player */ }
  }
  const containers = new Map();
  for (const p of playerInfo) {
    if (p.party) containers.set(p.party, { where: 'party', uid: p.uid });
    if (p.palbox) containers.set(p.palbox, { where: 'palbox', uid: p.uid });
  }

  const chars = await readLevel(level);
  const players = [];
  const pals = [];
  const unknown = new Set();
  for (const { key, sp } of chars) {
    if (sp.IsPlayer) {
      players.push({ uid: key.PlayerUId, name: sp.NickName || 'Player', level: num(sp.Level) || 1 });
      continue;
    }
    const cid = String(sp.CharacterID || '');
    const alpha = /^boss_/i.test(cid);
    const pal = game?.pal(cid.replace(/^boss_/i, '')) || null;
    if (!pal) { if (cid) unknown.add(cid); continue; } // humans, quest npcs
    const slot = sp.SlotId || sp.SlotID; // 1.x spells it SlotId
    const container = slot?.ContainerId?.ID || null;
    const c = container && containers.get(container);
    pals.push({
      key: key.InstanceId || `${pals.length}`,
      species: pal.id,
      name: pal.name,
      nick: sp.NickName || null,
      gender: gender(sp.Gender),
      level: num(sp.Level) || 1,
      rank: Math.max(0, num(sp.Rank) - 1), // condensation stars, 0..4
      passives: Array.isArray(sp.PassiveSkillList) ? sp.PassiveSkillList : [],
      ivs: { hp: num(sp.Talent_HP), atk: num(sp.Talent_Shot), melee: num(sp.Talent_Melee), def: num(sp.Talent_Defense) },
      lucky: !!sp.IsRarePal,
      alpha,
      owner: sp.OwnerPlayerUId || (Array.isArray(sp.OldOwnerPlayerUIds) ? sp.OldOwnerPlayerUIds[0] : null) || null,
      souls: { hp: num(sp.Rank_HP), atk: num(sp.Rank_Attack), def: num(sp.Rank_Defence), work: num(sp.Rank_CraftSpeed) },
      where: c ? c.where : 'base',
      container,
    });
  }
  const names = new Map(players.map((p) => [p.uid, p.name]));
  for (const p of pals) p.ownerName = names.get(p.owner) || null;
  return {
    folder,
    world: meta,
    players,
    pals,
    unknown: [...unknown],
    readAt: new Date().toISOString(),
    stat: fs.statSync(level).mtimeMs,
  };
}

// Steam (and most PC) saves: %LOCALAPPDATA%/Pal/Saved/SaveGames/<steam id>/<world id>
export function saveRoot() {
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(local, 'Pal', 'Saved', 'SaveGames');
}

export async function findWorlds(root = saveRoot()) {
  const out = [];
  if (!fs.existsSync(root)) return out;
  for (const user of fs.readdirSync(root, { withFileTypes: true })) {
    if (!user.isDirectory()) continue;
    const userDir = path.join(root, user.name);
    for (const w of fs.readdirSync(userDir, { withFileTypes: true })) {
      const dir = path.join(userDir, w.name);
      const level = path.join(dir, 'Level.sav');
      if (!w.isDirectory() || !fs.existsSync(level)) continue;
      const meta = await readMeta(path.join(dir, 'LevelMeta.sav'));
      out.push({ folder: dir, name: meta.name || w.name, host: meta.host, modified: fs.statSync(level).mtimeMs });
    }
  }
  return out.sort((a, b) => b.modified - a.modified);
}
