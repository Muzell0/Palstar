import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { lua, lauxlib, lualib, to_luastring, to_jsstring } from 'fengari';
import { parseLive } from '../src/main/live.js';

// runs mod/PalstarBridge/Scripts/main.lua in a Lua VM against a fake UE4SS
// world (test/lua/harness.lua) and reads back the file it writes
function runMod() {
  const mod = fileURLToPath(new URL('../mod/PalstarBridge/Scripts/main.lua', import.meta.url));
  const harness = fs.readFileSync(new URL('./lua/harness.lua', import.meta.url), 'utf8');
  const L = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(L);
  const code = `MOD = ${JSON.stringify(mod)}\n${harness}`;
  if (lauxlib.luaL_dostring(L, to_luastring(code)) !== 0) throw new Error(lua.lua_tojsstring(L, -1));
  const files = {};
  lua.lua_getglobal(L, to_luastring('RESULT'));
  lua.lua_pushnil(L);
  while (lua.lua_next(L, -2) !== 0) {
    files[to_jsstring(lua.lua_tostring(L, -2))] = to_jsstring(lua.lua_tostring(L, -1));
    lua.lua_pop(L, 1);
  }
  return files;
}

describe('Palstar Bridge mod', () => {
  it('writes a live file Palstar can read', () => {
    const files = runMod();
    const names = Object.keys(files);
    expect(names).toEqual(['C:\\Users\\x\\AppData\\Local\\Palstar\\live.json']); // no leftover .tmp
    const text = files[names[0]];
    const s = parseLive(text, JSON.parse(text).t * 1000);
    expect(s.fresh).toBe(true);
    expect(s.player.yaw).toBe(42.5);
    // the point at 0,0 is dropped, and the one whose GetLocation throws is skipped
    expect(s.markers).toEqual([{ x: 1000, y: 2000, kind: 'FastTravel' }, { x: -5, y: 7, kind: 'CustomMarker' }]);
  });
});
