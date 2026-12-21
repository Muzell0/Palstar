// The map, drawn on a canvas. Used full size in the hub and as the round
// minimap in the overlay. No game art is shipped: the background is a grid,
// or a picture you choose in Settings.
//
// Screen up = world +X, screen right = world +Y (the game's own map layout).
import { MAIN_MAP, toMap } from '../../core/coords.js';

export const LAYER_STYLE = {
  fastTravel: { color: '#5ee0ff', shape: 'diamond', size: 5, label: 'Fast travel' },
  towers: { color: '#ffd166', shape: 'star', size: 8, label: 'Towers' },
  alphas: { color: '#ff5d73', shape: 'dot', size: 5, label: 'Alphas & bosses' },
  predators: { color: '#ff8c42', shape: 'dot', size: 4, label: 'Predators & bounties' },
  dungeons: { color: '#b48cff', shape: 'square', size: 4, label: 'Dungeons' },
  live: { color: '#ffffff', shape: 'pin', size: 6, label: 'Your markers' },
};

export function pointsFor(game, layers, filterPal = null) {
  const out = [];
  const P = game.places;
  if (layers.fastTravel) for (const f of P.fastTravel) out.push({ layer: 'fastTravel', x: f.x, y: f.y, name: f.name });
  if (layers.towers) for (const t of P.towers) out.push({ layer: 'towers', x: t.x, y: t.y, name: t.name });
  for (const s of P.spawns) {
    if (filterPal && s.pal !== filterPal) continue;
    const alpha = s.type === 'alpha' || s.type === 'boss';
    if (alpha ? !layers.alphas && !filterPal : !layers.predators && !filterPal) continue;
    out.push({ layer: alpha ? 'alphas' : 'predators', x: s.x, y: s.y, name: `${game.palName(s.pal)}${s.level ? ` Lv ${s.level}` : ''}`, pal: s.pal });
  }
  if (layers.dungeons) for (const d of P.dungeons) out.push({ layer: 'dungeons', x: d.x, y: d.y, name: 'Dungeon' });
  return out;
}

export class MapView {
  constructor(canvas, { round = false } = {}) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.round = round;
    this.center = { x: (MAIN_MAP.minX + MAIN_MAP.maxX) / 2, y: (MAIN_MAP.minY + MAIN_MAP.maxY) / 2 };
    this.scale = 0.0006; // px per world unit (cm)
    this.rotation = 0; // degrees, clockwise
    this.points = [];
    this.player = null;
    this.image = null;
    this.hover = null;
    this.labels = true;
  }

  setImage(url) {
    if (!url) { this.image = null; this.draw(); return; }
    const img = new Image();
    img.onload = () => { this.image = img; this.draw(); };
    img.src = url;
  }

  size() {
    const r = this.c.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(r.width * dpr)), hh = Math.max(1, Math.round(r.height * dpr));
    if (this.c.width !== w || this.c.height !== hh) { this.c.width = w; this.c.height = hh; }
    return { w: r.width, h: r.height, dpr };
  }

  // world -> screen (css px)
  toScreen(x, y) {
    const { w, h } = this._dims || this.size();
    let dx = (y - this.center.y) * this.scale, dy = -(x - this.center.x) * this.scale;
    if (this.rotation) {
      const a = (-this.rotation * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
      [dx, dy] = [dx * c - dy * s, dx * s + dy * c];
    }
    return { sx: w / 2 + dx, sy: h / 2 + dy };
  }

  toWorld(sx, sy) {
    const { w, h } = this._dims || this.size();
    let dx = sx - w / 2, dy = sy - h / 2;
    if (this.rotation) {
      const a = (this.rotation * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
      [dx, dy] = [dx * c - dy * s, dx * s + dy * c];
    }
    return { x: this.center.x - dy / this.scale, y: this.center.y + dx / this.scale };
  }

  fit() {
    const { w, h } = this.size();
    this.center = { x: (MAIN_MAP.minX + MAIN_MAP.maxX) / 2, y: (MAIN_MAP.minY + MAIN_MAP.maxY) / 2 };
    this.scale = Math.min(w, h) / (MAIN_MAP.maxX - MAIN_MAP.minX) * 0.95;
  }

  zoomAt(factor, sx, sy) {
    const before = this.toWorld(sx, sy);
    this.scale = Math.min(0.2, Math.max(0.00015, this.scale * factor));
    const after = this.toWorld(sx, sy);
    this.center.x += before.x - after.x;
    this.center.y += before.y - after.y;
  }

  pick(sx, sy, radius = 9) {
    let best = null, bd = radius * radius;
    for (const p of this.points) {
      const { sx: x, sy: y } = this.toScreen(p.x, p.y);
      const d = (x - sx) ** 2 + (y - sy) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  draw() {
    const dims = (this._dims = this.size());
    const { w, h, dpr } = dims;
    const g = this.ctx;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.save();
    if (this.round) {
      g.beginPath();
      g.arc(w / 2, h / 2, Math.min(w, h) / 2 - 1, 0, Math.PI * 2);
      g.fillStyle = 'rgba(8,10,22,0.78)';
      g.fill();
      g.clip();
    } else {
      g.fillStyle = '#0a0d1c';
      g.fillRect(0, 0, w, h);
    }
    this.drawBackground(g, w, h);
    this.drawPoints(g);
    this.drawPlayer(g);
    g.restore();
    if (this.round) {
      g.beginPath();
      g.arc(w / 2, h / 2, Math.min(w, h) / 2 - 1, 0, Math.PI * 2);
      g.strokeStyle = 'rgba(140,170,255,0.55)';
      g.lineWidth = 2;
      g.stroke();
      // north marker
      const a = (-this.rotation * Math.PI) / 180;
      const r = Math.min(w, h) / 2 - 10;
      g.fillStyle = '#ffd166';
      g.font = 'bold 11px system-ui';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('N', w / 2 + Math.sin(a) * r, h / 2 - Math.cos(a) * r);
    }
  }

  drawBackground(g, w, h) {
    if (this.image) {
      const tl = this.toScreen(MAIN_MAP.maxX, MAIN_MAP.minY);
      const size = (MAIN_MAP.maxY - MAIN_MAP.minY) * this.scale;
      g.save();
      if (this.rotation) {
        g.translate(w / 2, h / 2);
        g.rotate((-this.rotation * Math.PI) / 180);
        g.translate(-w / 2, -h / 2);
        const c = this.rotation; this.rotation = 0;
        const t2 = this.toScreen(MAIN_MAP.maxX, MAIN_MAP.minY);
        this.rotation = c;
        g.globalAlpha = 0.9;
        g.drawImage(this.image, t2.sx, t2.sy, size, size);
      } else {
        g.globalAlpha = 0.9;
        g.drawImage(this.image, tl.sx, tl.sy, size, size);
      }
      g.restore();
      return;
    }
    // grid every 100 map units (or 1000 when zoomed out), labelled with
    // in-game coordinates
    const unitPx = 459 * this.scale; // one map unit in px
    let step = 100;
    if (unitPx * step < 60) step = 250;
    if (unitPx * step < 60) step = 500;
    if (unitPx * step > 400) step = 50;
    if (unitPx * step > 400) step = 10;
    const corners = [this.toWorld(0, 0), this.toWorld(w, 0), this.toWorld(0, h), this.toWorld(w, h)].map((p) => toMap(p.x, p.y));
    const mx = corners.map((c) => c.x), my = corners.map((c) => c.y);
    g.lineWidth = 1;
    g.font = '10px system-ui';
    g.fillStyle = 'rgba(150,170,220,0.45)';
    for (let x = Math.floor(Math.min(...mx) / step) * step; x <= Math.max(...mx); x += step) {
      const a = this.mapPt(x, Math.min(...my)), b = this.mapPt(x, Math.max(...my));
      g.strokeStyle = x === 0 ? 'rgba(120,150,255,0.35)' : 'rgba(90,110,180,0.16)';
      g.beginPath(); g.moveTo(a.sx, a.sy); g.lineTo(b.sx, b.sy); g.stroke();
      if (!this.round && !this.rotation) g.fillText(String(x), a.sx + 3, h - 6);
    }
    for (let y = Math.floor(Math.min(...my) / step) * step; y <= Math.max(...my); y += step) {
      const a = this.mapPt(Math.min(...mx), y), b = this.mapPt(Math.max(...mx), y);
      g.strokeStyle = y === 0 ? 'rgba(120,150,255,0.35)' : 'rgba(90,110,180,0.16)';
      g.beginPath(); g.moveTo(a.sx, a.sy); g.lineTo(b.sx, b.sy); g.stroke();
      if (!this.round && !this.rotation) g.fillText(String(y), 4, a.sy - 3);
    }
  }

  mapPt(mx, my) {
    // map coordinate -> world -> screen
    return this.toScreen(my * 459 - 123930, mx * 459 + 157935);
  }

  drawPoints(g) {
    const zoomedIn = this.scale > 0.004;
    g.font = '11px system-ui';
    g.textBaseline = 'middle';
    for (const p of this.points) {
      const st = LAYER_STYLE[p.layer] || LAYER_STYLE.live;
      const { sx, sy } = this.toScreen(p.x, p.y);
      if (sx < -20 || sy < -20 || sx > this._dims.w + 20 || sy > this._dims.h + 20) continue;
      const s = st.size * (p === this.hover ? 1.5 : 1);
      g.fillStyle = p.color || st.color;
      g.strokeStyle = 'rgba(0,0,0,0.6)';
      g.lineWidth = 1.5;
      g.beginPath();
      if (st.shape === 'diamond') { g.moveTo(sx, sy - s); g.lineTo(sx + s, sy); g.lineTo(sx, sy + s); g.lineTo(sx - s, sy); g.closePath(); }
      else if (st.shape === 'square') g.rect(sx - s, sy - s, s * 2, s * 2);
      else if (st.shape === 'star') { for (let i = 0; i < 10; i++) { const r = i % 2 ? s / 2.2 : s, a = (Math.PI / 5) * i - Math.PI / 2; g.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r); } g.closePath(); }
      else if (st.shape === 'pin') { g.arc(sx, sy - s, s * 0.7, 0, Math.PI * 2); }
      else g.arc(sx, sy, s * 0.8, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      if (this.labels && (zoomedIn || p === this.hover || p.layer === 'towers') && p.name) {
        g.fillStyle = 'rgba(230,236,255,0.92)';
        g.strokeStyle = 'rgba(5,7,15,0.85)';
        g.lineWidth = 3;
        g.strokeText(p.name, sx + s + 4, sy);
        g.fillText(p.name, sx + s + 4, sy);
      }
    }
  }

  drawPlayer(g) {
    if (!this.player) return;
    const { sx, sy } = this.toScreen(this.player.x, this.player.y);
    const a = ((this.player.yaw - this.rotation) * Math.PI) / 180;
    g.save();
    g.translate(sx, sy);
    g.rotate(a);
    g.beginPath();
    g.moveTo(0, -11); g.lineTo(7, 8); g.lineTo(0, 4); g.lineTo(-7, 8); g.closePath();
    g.fillStyle = '#ffffff';
    g.strokeStyle = '#2b6bff';
    g.lineWidth = 2.5;
    g.stroke();
    g.fill();
    g.restore();
  }
}
