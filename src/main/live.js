// Live mode: the Palstar Bridge mod (mod/PalstarBridge) writes a small JSON
// file a few times a second while you play. This watches that file and
// passes your position and nearby markers to the windows.
//
// The mod writes to %LOCALAPPDATA%\Palstar\live.json when it can read
// environment variables, and otherwise next to the game's Mods folder.

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export function liveCandidates(settings) {
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const list = [];
  if (settings.liveFile) list.push(settings.liveFile);
  list.push(path.join(local, 'Palstar', 'live.json'));
  if (settings.gameFolder) list.push(path.join(settings.gameFolder, 'Mods', 'PalstarBridge.live.json'));
  return list;
}

// parse and sanity-check what the mod wrote; null if it's not usable
export function parseLive(text, now = Date.now()) {
  let s;
  try { s = JSON.parse(text); } catch { return null; }
  if (!s || s.v !== 1 || !s.player) return null;
  const p = s.player;
  if (![p.x, p.y].every(Number.isFinite)) return null;
  const age = now - (s.t || 0) * 1000;
  return {
    player: { x: p.x, y: p.y, z: p.z || 0, yaw: Number.isFinite(p.yaw) ? p.yaw : 0 },
    markers: Array.isArray(s.markers) ? s.markers.filter((m) => Number.isFinite(m.x) && Number.isFinite(m.y)).slice(0, 500) : [],
    inMenu: !!s.inMenu,
    fresh: age < 5000,
    t: s.t,
  };
}

export function startLive(getSettings, onState) {
  let timer = null;
  let lastText = '';
  let lastFile = null;
  let lastAt = 0;
  let status = 'off';

  function tick() {
    const files = liveCandidates(getSettings());
    let best = null;
    for (const f of files) {
      try {
        const st = fs.statSync(f);
        if (!best || st.mtimeMs > best.mtime) best = { f, mtime: st.mtimeMs };
      } catch { /* not there */ }
    }
    if (!best) { setStatus('off'); return; }
    if (Date.now() - best.mtime > 5000) { setStatus('stale'); return; }
    let text;
    try { text = fs.readFileSync(best.f, 'utf8'); } catch { return; }
    if (text === lastText) return;
    lastText = text;
    const s = parseLive(text);
    if (!s) return;
    lastFile = best.f;
    lastAt = Date.now();
    setStatus('live');
    onState({ status, file: lastFile, ...s });
  }

  function setStatus(s) {
    if (s === status) return;
    status = s;
    onState({ status, file: lastFile, at: lastAt });
  }

  timer = setInterval(tick, 250);
  return { stop: () => clearInterval(timer), status: () => status };
}
