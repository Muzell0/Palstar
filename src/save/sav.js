// Palworld .sav files: a small header, then GVAS data compressed with zlib
// (older saves, "PlZ") or Oodle ("PlM", what 1.x writes).
//
// Header: u32 uncompressed size, u32 compressed size, 3 magic bytes, 1 type
// byte. Saves synced by the Xbox app can start with an extra "CNK" header.

import zlib from 'node:zlib';

export function parseHeader(buf) {
  if (buf.length < 12) throw new Error('file too small to be a Palworld save');
  let off = 0;
  let raw = buf.readUInt32LE(0), packed = buf.readUInt32LE(4);
  let magic = buf.toString('latin1', 8, 11), type = buf[11];
  off = 12;
  if (magic === 'CNK') {
    raw = buf.readUInt32LE(12); packed = buf.readUInt32LE(16);
    magic = buf.toString('latin1', 20, 23); type = buf[23];
    off = 24;
  }
  if (magic !== 'PlZ' && magic !== 'PlM') throw new Error(`not a Palworld save (magic "${magic}")`);
  return { raw, packed, magic, type, offset: off };
}

let ooz = null;
async function oodle() {
  // ooz-wasm (GPL-3.0) decodes Oodle; loaded only when a save needs it
  ooz ??= await import('ooz-wasm');
  return ooz;
}

export async function decompress(buf) {
  const h = parseHeader(buf);
  const body = buf.subarray(h.offset);
  let out;
  if (h.magic === 'PlM') {
    const { decompress: dec } = await oodle();
    out = Buffer.from(dec(body.subarray(0, h.packed), h.raw));
  } else {
    out = zlib.inflateSync(body);
    if (h.type === 0x32) out = zlib.inflateSync(out); // "PlZ2": zlib twice
  }
  if (out.length !== h.raw) throw new Error(`save decompressed to ${out.length} bytes, expected ${h.raw}`);
  return out;
}

// for tests and tools: wrap GVAS bytes the way the game does (zlib twice)
export function compressZlib(gvas) {
  const once = zlib.deflateSync(gvas);
  const twice = zlib.deflateSync(once);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(gvas.length, 0);
  head.writeUInt32LE(once.length, 4);
  head.write('PlZ', 8, 'latin1');
  head[11] = 0x32;
  return Buffer.concat([head, twice]);
}
