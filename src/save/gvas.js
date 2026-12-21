// A reader for Unreal Engine GVAS save data, the format inside Palworld's
// .sav files, ported from palworld-save-tools (MIT, cheahjs and oMaN-Rod).
//
// It reads only what it is asked for. Every property records its size, so a
// property nobody wants is skipped in one jump: that is what makes a big
// Level.sav quick to read.
//
// Values come back as plain JS: numbers, strings, booleans, objects for
// structs, arrays for arrays, [key, value] pairs for maps. Guids are strings
// in the same format the save tools print.

export class Reader {
  constructor(buf, { want = null, hints = {} } = {}) {
    this.b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
    this.o = 0;
    this.want = want; // (path) => boolean; null reads everything
    this.hints = hints; // path -> struct type for map keys/values
  }

  eof() { return this.o >= this.b.length; }
  need(n) { if (this.o + n > this.b.length) throw new Error(`unexpected end of save data at ${this.o} (+${n})`); }
  skip(n) { this.need(n); this.o += n; }
  u8() { this.need(1); return this.b[this.o++]; }
  bool() { return this.u8() !== 0; }
  i16() { this.need(2); const v = this.b.readInt16LE(this.o); this.o += 2; return v; }
  u16() { this.need(2); const v = this.b.readUInt16LE(this.o); this.o += 2; return v; }
  i32() { this.need(4); const v = this.b.readInt32LE(this.o); this.o += 4; return v; }
  u32() { this.need(4); const v = this.b.readUInt32LE(this.o); this.o += 4; return v; }
  i64() { this.need(8); const v = this.b.readBigInt64LE(this.o); this.o += 8; return Number(v); }
  u64() { this.need(8); const v = this.b.readBigUInt64LE(this.o); this.o += 8; return Number(v); }
  f32() { this.need(4); const v = this.b.readFloatLE(this.o); this.o += 4; return v; }
  f64() { this.need(8); const v = this.b.readDoubleLE(this.o); this.o += 8; return v; }
  bytes(n) { this.need(n); const v = this.b.subarray(this.o, this.o + n); this.o += n; return v; }

  fstring() {
    const size = this.i32();
    if (size === 0) return '';
    if (size < 0) {
      const n = -size * 2;
      return this.bytes(n).toString('utf16le', 0, n - 2);
    }
    return this.bytes(size).toString('latin1', 0, size - 1);
  }

  guid() {
    const b = this.bytes(16);
    const h = (i) => b[i].toString(16).padStart(2, '0');
    // same byte order as palworld-save-tools' UUID.__str__
    return `${h(3)}${h(2)}${h(1)}${h(0)}-${h(7)}${h(6)}-${h(5)}${h(4)}-${h(11)}${h(10)}-${h(9)}${h(8)}${h(15)}${h(14)}${h(13)}${h(12)}`;
  }

  optionalGuid() { return this.u8() ? this.guid() : null; }

  header() {
    const h = {};
    h.magic = this.bytes(4).toString('latin1');
    if (h.magic !== 'GVAS') throw new Error('not a GVAS save (bad magic)');
    h.saveGameVersion = this.i32();
    h.ue4 = this.i32();
    h.ue5 = h.saveGameVersion >= 3 ? this.i32() : 0;
    h.engine = [this.u16(), this.u16(), this.u16()].join('.');
    h.changelist = this.u32();
    h.branch = this.fstring();
    h.customFormat = this.i32();
    const n = this.u32();
    for (let i = 0; i < n; i++) { this.guid(); this.i32(); }
    h.className = this.fstring();
    return h;
  }

  wanted(path) { return !this.want || this.want(path); }

  properties(path = '') {
    const out = {};
    for (;;) {
      const name = this.fstring();
      if (name === 'None' || name === '') break;
      const type = this.fstring();
      const size = this.u32();
      this.u32(); // array index
      const p = `${path}.${name}`;
      if (this.wanted(p)) out[name] = this.property(type, size, p);
      else this.skipProperty(type, size);
    }
    return out;
  }

  // jump over a property's tag extras and value
  skipProperty(type, size) {
    switch (type) {
      case 'StructProperty': this.fstring(); this.skip(16); this.optionalGuid(); break;
      case 'BoolProperty': this.u8(); this.optionalGuid(); return;
      case 'ByteProperty': case 'EnumProperty': case 'ArrayProperty': case 'SetProperty': this.fstring(); this.optionalGuid(); break;
      case 'MapProperty': this.fstring(); this.fstring(); this.optionalGuid(); break;
      default: this.optionalGuid();
    }
    this.skip(size);
  }

  property(type, size, path) {
    switch (type) {
      case 'StructProperty': {
        const structType = this.fstring();
        this.skip(16);
        this.optionalGuid();
        return this.structValue(structType, path);
      }
      case 'IntProperty': this.optionalGuid(); return this.i32();
      case 'UInt16Property': this.optionalGuid(); return this.u16();
      case 'UInt32Property': this.optionalGuid(); return this.u32();
      case 'Int64Property': this.optionalGuid(); return this.i64();
      case 'UInt64Property': this.optionalGuid(); return this.u64();
      case 'FixedPoint64Property': this.optionalGuid(); return this.i32();
      case 'FloatProperty': this.optionalGuid(); return this.f32();
      case 'DoubleProperty': this.optionalGuid(); return this.f64();
      case 'StrProperty': case 'NameProperty': this.optionalGuid(); return this.fstring();
      case 'EnumProperty': { this.fstring(); this.optionalGuid(); return this.fstring(); }
      case 'BoolProperty': { const v = this.bool(); this.optionalGuid(); return v; }
      case 'ByteProperty': {
        const enumType = this.fstring();
        this.optionalGuid();
        return enumType === 'None' ? this.u8() : this.fstring();
      }
      case 'ArrayProperty': {
        const inner = this.fstring();
        this.optionalGuid();
        return this.arrayValue(inner, size, path);
      }
      case 'MapProperty': {
        const keyType = this.fstring();
        const valueType = this.fstring();
        this.optionalGuid();
        this.u32();
        const count = this.u32();
        const kp = `${path}.Key`, vp = `${path}.Value`;
        const kst = keyType === 'StructProperty' ? (this.hints[kp] || 'Guid') : null;
        const vst = valueType === 'StructProperty' ? (this.hints[vp] || 'StructProperty') : null;
        const out = [];
        for (let i = 0; i < count; i++) out.push([this.propValue(keyType, kst, kp), this.propValue(valueType, vst, vp)]);
        return out;
      }
      case 'SetProperty': {
        const inner = this.fstring();
        this.optionalGuid();
        this.u32();
        const count = this.u32();
        const st = inner === 'StructProperty' ? (this.hints[`${path}.StructProperty`] || 'StructProperty') : null;
        const out = [];
        for (let i = 0; i < count; i++) out.push(this.propValue(inner, st, path));
        return out;
      }
      default:
        throw new Error(`unknown property type ${type} at ${path}`);
    }
  }

  propValue(type, structType, path) {
    switch (type) {
      case 'StructProperty': return this.structValue(structType, path);
      case 'EnumProperty': case 'NameProperty': case 'StrProperty': return this.fstring();
      case 'IntProperty': return this.i32();
      case 'Int64Property': return this.i64();
      case 'UInt32Property': return this.u32();
      case 'BoolProperty': return this.bool();
      case 'ByteProperty': return this.u8();
      case 'FloatProperty': return this.f32();
      default: throw new Error(`unknown map/set value type ${type} at ${path}`);
    }
  }

  structValue(type, path) {
    switch (type) {
      case 'Vector': return { x: this.f64(), y: this.f64(), z: this.f64() };
      case 'Quat': return { x: this.f64(), y: this.f64(), z: this.f64(), w: this.f64() };
      case 'DateTime': return this.u64();
      case 'Guid': return this.guid();
      case 'LinearColor': return { r: this.f32(), g: this.f32(), b: this.f32(), a: this.f32() };
      case 'Color': { const b = this.u8(), g = this.u8(), r = this.u8(), a = this.u8(); return { r, g, b, a }; }
      default: return this.properties(path);
    }
  }

  arrayValue(inner, size, path) {
    const count = this.u32();
    if (inner === 'StructProperty') {
      const propName = this.fstring();
      this.fstring(); // prop type
      this.u64(); // size
      const typeName = this.fstring();
      this.skip(16);
      this.u8();
      const out = [];
      for (let i = 0; i < count; i++) out.push(this.structValue(typeName, `${path}.${propName}`));
      return out;
    }
    if (inner === 'ByteProperty') {
      if (size - 4 === count) return this.bytes(count);
      throw new Error(`labelled byte array at ${path}`);
    }
    const read = {
      EnumProperty: () => this.fstring(), NameProperty: () => this.fstring(), StrProperty: () => this.fstring(),
      Guid: () => this.guid(), IntProperty: () => this.i32(), UInt32Property: () => this.u32(),
      Int64Property: () => this.i64(), FloatProperty: () => this.f32(), BoolProperty: () => this.bool(),
    }[inner];
    if (!read) throw new Error(`unknown array type ${inner} at ${path}`);
    const out = [];
    for (let i = 0; i < count; i++) out.push(read());
    return out;
  }
}

// read a whole GVAS buffer: header plus the properties you want
export function readGvas(buf, opts) {
  const r = new Reader(buf, opts);
  const header = r.header();
  const properties = r.properties('');
  return { header, properties };
}
