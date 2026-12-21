// The map: fast travel, towers, alphas, dungeons, and you (in Live mode).
import { h, clear } from '../../shared/ui.js';
import { MapView, LAYER_STYLE, pointsFor } from '../../shared/map.js';
import { palPicker } from '../widgets.js';
import { toMap, toWorld } from '../../../core/coords.js';

export function render(state, root, preset) {
  let filterPal = preset?.pal || null;
  const canvas = h('canvas');
  const tip = h('div', { class: 'map-tip', style: { display: 'none' } });
  const coord = h('div', { class: 'map-coord' }, '—');
  const view = new MapView(canvas);
  const layers = { ...state.settings.layers };
  const legend = h('div', { class: 'legend' });
  const filterBox = h('div', { class: 'row' });

  root.append(
    h('div', { class: 'row', style: { justifyContent: 'space-between', marginBottom: '10px' } },
      h('h1', { style: { margin: 0 } }, 'Map'),
      h('div', { class: 'row' }, filterBox,
        h('input', { type: 'text', placeholder: 'Go to x, y', style: { width: '120px' }, onkeydown: (e) => {
          if (e.key !== 'Enter') return;
          const m = e.target.value.match(/(-?\d+)\s*[, ]\s*(-?\d+)/);
          if (!m) return;
          const w = toWorld(Number(m[1]), Number(m[2]));
          view.center = w; view.scale = Math.max(view.scale, 0.005); view.draw();
        } }),
        h('button', { onclick: () => { view.fit(); view.draw(); } }, 'Whole map'),
        h('button', { onclick: () => { if (view.player) { view.center = { ...view.player }; view.scale = Math.max(view.scale, 0.006); view.draw(); } else state.toast('Live mode is off: the map does not know where you are.'); } }, 'Where am I'))),
    h('div', { class: 'toolbar' }, legend),
    h('div', { class: 'mapwrap' }, canvas, tip, coord),
  );

  function drawFilter() {
    clear(filterBox);
    if (filterPal) {
      filterBox.append(h('span', { class: 'tag-x' }, `Showing ${state.game.palName(filterPal)}`, h('button', { onclick: () => { filterPal = null; drawFilter(); refreshPoints(); } }, '×')));
    } else {
      filterBox.append(h('div', { style: { width: '200px' } }, palPicker(state, { placeholder: 'Find a pal’s alphas', onPick: (p) => { filterPal = p.id; drawFilter(); refreshPoints(true); } })));
    }
  }

  function drawLegend() {
    clear(legend);
    for (const [id, st] of Object.entries(LAYER_STYLE)) {
      if (id === 'live') continue;
      legend.append(h('label', {}, h('input', { type: 'checkbox', checked: !!layers[id], onchange: (e) => { layers[id] = e.target.checked; state.save({ layers }); refreshPoints(); } }),
        h('span', { class: 'sw', style: { background: st.color } }), st.label));
    }
    legend.append(h('span', { class: 'muted small' }, state.settings.mapImage ? '' : 'Tip: add a map picture in Settings to see terrain.'));
  }

  function refreshPoints(focus = false) {
    view.points = pointsFor(state.game, layers, filterPal);
    if (state.live?.markers) for (const m of state.live.markers) if (!/fasttravel/i.test(m.kind || '')) view.points.push({ layer: 'live', x: m.x, y: m.y, name: m.name || m.kind || 'Marker' });
    if (focus && filterPal) {
      const pts = view.points.filter((p) => p.pal === filterPal);
      if (pts.length) { view.center = { x: pts[0].x, y: pts[0].y }; view.scale = Math.max(view.scale, 0.002); }
    }
    view.draw();
  }

  // pan and zoom
  let drag = null;
  canvas.addEventListener('mousedown', (e) => { drag = { x: e.offsetX, y: e.offsetY, c: { ...view.center } }; canvas.classList.add('drag'); });
  window.addEventListener('mouseup', onUp);
  function onUp() { drag = null; canvas.classList.remove('drag'); }
  canvas.addEventListener('mousemove', (e) => {
    if (drag) {
      view.center = { x: drag.c.x + (e.offsetY - drag.y) / view.scale, y: drag.c.y - (e.offsetX - drag.x) / view.scale };
      view.draw();
    }
    const w = view.toWorld(e.offsetX, e.offsetY);
    const m = toMap(w.x, w.y);
    coord.textContent = `${m.x}, ${m.y}`;
    const p = drag ? null : view.pick(e.offsetX, e.offsetY);
    if (p !== view.hover) { view.hover = p; view.draw(); }
    if (p) {
      const pm = toMap(p.x, p.y);
      tip.style.display = '';
      tip.style.left = `${e.offsetX + 14}px`;
      tip.style.top = `${e.offsetY + 10}px`;
      tip.textContent = `${p.name} · ${pm.x}, ${pm.y}`;
    } else tip.style.display = 'none';
  });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); view.zoomAt(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.offsetX, e.offsetY); view.draw(); }, { passive: false });
  const ro = new ResizeObserver(() => view.draw());
  ro.observe(canvas);

  const off = (what) => {
    if (what === 'live' && state.live?.status === 'live') { view.player = state.live.player; view.draw(); }
  };
  state.on(off);

  view.fit();
  if (state.live?.status === 'live') view.player = state.live.player;
  state.api?.mapImage().then((url) => view.setImage(url));
  drawFilter();
  drawLegend();
  refreshPoints(true);

  return () => { ro.disconnect(); window.removeEventListener('mouseup', onUp); state.listeners.delete(off); };
}
