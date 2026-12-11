/* SPDX-License-Identifier: Apache-2.0 */
/**
 * wifipanel.js — the Wi-Fi coverage panel of one level (0.14 MW.431). The only file of the Wi-Fi part that touches a page. Text is set as text; every word is a key rf.wifi.* of lang/en.json.
 * mountWifi(root, { t, wifi }) → { unmount(), state, compute(), … }
 * wifi = { levels() → [{ guid, name }], plan(guid) → the level plan of wifi.js (walls, openings, rooms; mm), load() → saved state | null, save(state) → Promise,
 *          roomName?(room, i) → words, overlay?(storey, { canvas, bounds: [x0, y0, x1, y1] (plan mm), opacity } | null) → the map as a picture under the host's plan walls }.   The calculation is wifi.js; nothing is sent anywhere.
 */
import * as W from './wifi.js';

const CSS = `
.wf-panel{display:flex;flex-direction:column;gap:.5rem;font-size:.9em;min-width:0;max-width:100%;overflow-wrap:anywhere}
.wf-panel p{margin:.2rem 0}.wf-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(8rem,1fr));gap:.3rem .5rem}
.wf-f{display:flex;flex-direction:column;gap:.1rem;min-width:0}.wf-f>span{font-size:.9em;opacity:.85}.wf-f input,.wf-f select{width:100%;box-sizing:border-box}
.wf-row{display:flex;flex-wrap:wrap;gap:.4rem;align-items:center}.wf-note{font-size:.85em;opacity:.9}.wf-warn{color:#b45309}.wf-err{color:#b91c1c}
.wf-table{width:100%;border-collapse:collapse;font-size:.88em}.wf-table td,.wf-table th{text-align:left;padding:.12rem .3rem;border-bottom:1px solid rgba(128,128,128,.25)}
.wf-table td.wf-v{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}.wf-table input,.wf-table select{width:100%;min-width:3rem;box-sizing:border-box}
.wf-map{width:100%;max-width:44rem;height:auto;border:1px solid rgba(128,128,128,.4);cursor:crosshair;background:#fff}.wf-map.wf-idle{cursor:default}
.wf-leg{display:flex;flex-wrap:wrap;gap:.3rem .8rem}.wf-leg i{display:inline-block;width:.9rem;height:.9rem;vertical-align:middle;margin-right:.25rem;border:1px solid rgba(0,0,0,.3)}
`;
const SERVER_COLORS = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#14b8a6', '#6b7280'];
export const defaultState = () => ({ storey: '', band: '5', cell: 0.25, limits: { ...W.DEFAULT_LIMITS }, losses: JSON.parse(JSON.stringify(W.DEFAULT_LOSSES)), overrides: {}, aps: [], server: false, nextId: 1 });

export function mountWifi(root, { t, wifi }) {
  const doc = root.ownerDocument || document;
  const h = (tag, attrs = {}, kids = []) => { const e = doc.createElement(tag); for (const k in attrs) { if (k === 'text') e.textContent = attrs[k]; else if (attrs[k] !== false && attrs[k] !== undefined && attrs[k] !== null) e.setAttribute(k, attrs[k] === true ? '' : attrs[k]); } for (const c of [].concat(kids)) if (c) e.append(c); return e; };
  const state = defaultState(); let plan = null, map = null, walls = [], tables = [], ties = [], busy = false, cancel = false, placing = false, unmounted = false;
  const style = h('style', { text: CSS }), panel = h('div', { class: 'wf-panel', 'data-wifi-panel': '' });
  root.append(style, panel);
  const field = (key, label, input) => h('label', { class: 'wf-f' }, [h('span', { text: t(label) }), input]);
  const mk = (tag, key, attrs = {}) => h(tag, { 'data-wifi': key, ...attrs });
  const sel = (key, opts, value) => { const s = mk('select', key); for (const [v, label] of opts) s.append(h('option', { value: v, text: label })); s.value = value; return s; };
  const inp = (key, value, attrs = {}) => { const i = mk('input', key, { type: 'text', inputmode: 'decimal', ...attrs }); i.value = String(value); return i; };
  const btn = (key, label, run) => { const b = mk('button', key, { type: 'button', class: 'btn-line btn-xs-cc', text: t(label) }); b.addEventListener('click', async () => { try { await run(); } catch (e) { say(String(e && e.message || e).startsWith('rf.') ? t(e.message) : t('rf.wifi.err.' + (e && e.message === 'tooManyCells' ? 'tooMany' : 'generic'), { msg: e && e.message }), true); } }); return b; };
  const saveSoon = () => { if (wifi.save) Promise.resolve(wifi.save(JSON.parse(JSON.stringify(state)))).catch(() => { /* kept in the page only */ }); };
  const say = (text, bad) => { msg.textContent = text; msg.className = 'wf-note' + (bad ? ' wf-err' : ''); };
  const levels = wifi.levels();

  // ---- level, band, cell
  const levelSel = sel('level', levels.map((l) => [l.guid, l.name]), levels[0] ? levels[0].guid : ''), bandSel = sel('band', [['2.4', '2.4 GHz'], ['5', '5 GHz'], ['6', '6 GHz']], state.band), cellIn = inp('cell', state.cell), serverBox = mk('input', 'server', { type: 'checkbox' });
  const msg = h('p', { class: 'wf-note', 'data-wifi': 'msg', role: 'status' });
  const top = h('div', { class: 'wf-grid' }, [field('level', 'rf.wifi.level', levelSel), field('band', 'rf.wifi.band', bandSel), field('cell', 'rf.wifi.cell', cellIn)]);
  const lossBox = h('details', { class: 'wf-fold', 'data-wifi': 'lossbox' }, [h('summary', { text: t('rf.wifi.losses') })]), typeBox = h('details', { class: 'wf-fold', 'data-wifi': 'typebox' }, [h('summary', { text: t('rf.wifi.types') })]);
  const apBox = h('div', { 'data-wifi': 'aps' }), canvas = mk('canvas', 'map', { class: 'wf-map wf-idle', width: '720', height: '480' });
  const legBox = h('div', { class: 'wf-leg', 'data-wifi': 'legend' }), roomBox = h('div', { 'data-wifi': 'rooms' }), tieBox = h('div', { 'data-wifi': 'shared' });
  const prog = mk('progress', 'progress', { max: '1', value: '0', hidden: true });
  const calcBtn = btn('calc', 'rf.wifi.calc', () => compute()), cancelBtn = btn('cancel', 'rf.wifi.cancel', () => { cancel = true; }), placeBtn = btn('place', 'rf.wifi.place', () => { placing = !placing; placeBtn.setAttribute('aria-pressed', String(placing)); canvas.classList.toggle('wf-idle', !placing); say(placing ? t('rf.wifi.placing') : ''); });
  cancelBtn.hidden = true;
  const limRow = h('div', { class: 'wf-grid' }, ['good', 'usable', 'none'].map((k) => field(k, 'rf.wifi.lim.' + k, inp('lim-' + k, state.limits[k]))));
  const serverLbl = h('label', { class: 'wf-row' }, [serverBox, h('span', { text: t('rf.wifi.server') })]);
  panel.append(h('p', { class: 'wf-note', text: t('rf.wifi.aid') }), top, lossBox, typeBox, h('h4', { text: t('rf.wifi.aps') }), apBox,
    h('div', { class: 'wf-row' }, [placeBtn, btn('addap', 'rf.wifi.addap', () => addAp(null)), calcBtn, cancelBtn, prog]), msg, canvas, limRow, serverLbl, legBox,
    h('h4', { text: t('rf.wifi.rooms') }), roomBox, tieBox, h('p', { class: 'wf-note', text: t('rf.wifi.leaves') }));

  function num(v, d) { const x = Number(String(v).replace(',', '.')); return Number.isFinite(x) ? x : d; }
  function renderLosses() {
    const tb = h('table', { class: 'wf-table' }, [h('tr', {}, [h('th', { text: t('rf.wifi.class') }), ...['2.4', '5', '6'].map((b) => h('th', { text: b + ' GHz' }))])]);
    for (const c of W.CLASSES) {
      const tr = h('tr', {}, [h('td', { text: t('rf.wifi.cls.' + c) })]);
      for (const b of ['2.4', '5', '6']) { const i = inp('loss-' + c + '-' + b, state.losses[c][b], { 'aria-label': t('rf.wifi.cls.' + c) + ' ' + b + ' GHz' }); i.addEventListener('change', () => { state.losses[c][b] = num(i.value, W.DEFAULT_LOSSES[c][b]); saveSoon(); }); tr.append(h('td', {}, i)); }
      tb.append(tr);
    }
    const reset = btn('lossreset', 'rf.wifi.lossreset', () => { state.losses = JSON.parse(JSON.stringify(W.DEFAULT_LOSSES)); renderLosses(); saveSoon(); });
    lossBox.replaceChildren(h('summary', { text: t('rf.wifi.losses') }), h('p', { class: 'wf-note', text: t('rf.wifi.lossnote') }), tb, reset);
  }
  function renderTypes() {
    const seen = new Map(); for (const w of (plan && plan.walls) || []) if (!seen.has(w.typeKey)) seen.set(w.typeKey, w);
    const tb = h('table', { class: 'wf-table' }, [h('tr', {}, [h('th', { text: t('rf.wifi.type') }), h('th', { text: t('rf.wifi.core') }), h('th', { text: t('rf.wifi.class') })])]);
    for (const [key, w] of seen) {
      const s = sel('type-' + key, W.CLASSES.slice(0, 5).map((c) => [c, t('rf.wifi.cls.' + c)]), W.wallClass(w, state.overrides));
      s.addEventListener('change', () => { state.overrides[key] = s.value; saveSoon(); });
      tb.append(h('tr', {}, [h('td', { text: w.typeName || key || '–' }), h('td', { text: w.coreMat || '–' }), h('td', {}, s)]));
    }
    typeBox.replaceChildren(h('summary', { text: t('rf.wifi.types') }), h('p', { class: 'wf-note', text: t('rf.wifi.typenote') }), tb);
  }
  function renderAps() {
    const tb = h('table', { class: 'wf-table' }, [h('tr', {}, ['x', 'y', 'band', 'channel', 'power', 'gain', 'height'].map((k) => h('th', { text: t('rf.wifi.ap.' + k) })).concat(h('th')))]);
    state.aps.forEach((ap, i) => {
      const f = (k, v, num_) => { const x = inp('ap' + i + '-' + k, v, { 'aria-label': t('rf.wifi.ap.' + k) }); x.addEventListener('change', () => { ap[k] = num_ ? num(x.value, ap[k]) : x.value; saveSoon(); if (k === 'channel') renderTies(); draw(); }); return h('td', {}, x); };
      const bs = sel('ap' + i + '-band', [['2.4', '2.4'], ['5', '5'], ['6', '6']], ap.band); bs.addEventListener('change', () => { ap.band = bs.value; saveSoon(); });
      tb.append(h('tr', {}, [f('x', ap.x, true), f('y', ap.y, true), h('td', {}, bs), f('channel', ap.channel, false), f('ptDbm', ap.ptDbm, true), f('gainDb', ap.gainDb, true), f('height', ap.height, true),
        h('td', {}, btn('apdel' + i, 'rf.wifi.apdel', () => { state.aps.splice(i, 1); renderAps(); renderTies(); draw(); saveSoon(); }))]));
    });
    apBox.replaceChildren(state.aps.length ? tb : h('p', { class: 'wf-note', text: t('rf.wifi.noaps') }), h('p', { class: 'wf-note', text: t('rf.wifi.apunits') }));
  }
  function addAp(at) {
    const b = W.boundsOf(walls) || [0, 0, 10, 10], ap = { id: state.nextId++, x: at ? at[0] : (b[0] + b[2]) / 2, y: at ? at[1] : (b[1] + b[3]) / 2, band: state.band, channel: state.band === '2.4' ? '1' : '36', ptDbm: 20, gainDb: 3, height: 2.5 };
    ap.x = Math.round(ap.x * 100) / 100; ap.y = Math.round(ap.y * 100) / 100; state.aps.push(ap); renderAps(); renderTies(); draw(); saveSoon();
  }
  const bandAps = () => state.aps.filter((a) => a.band === state.band);
  const rooms = () => ((plan && plan.rooms) || []).map((r, i) => ({ name: wifi.roomName ? wifi.roomName(r, i) : t('rf.wifi.room', { n: i + 1 }), poly: r.poly.map((p) => [p[0] / 1000, p[1] / 1000]) }));
  function renderTies() {
    ties = W.sharedChannels(bandAps(), walls, { band: state.band, limits: state.limits });
    tieBox.replaceChildren(...ties.map((x) => h('p', { class: 'wf-note wf-warn', 'data-wifi': 'tie', text: t('rf.wifi.shared', { a: bandAps()[x.a].id, b: bandAps()[x.b].id, ch: bandAps()[x.a].channel, dbm: x.dbm.toFixed(0) }) })));
  }
  function renderRooms() {
    if (!map) { roomBox.replaceChildren(); return; }
    tables = W.roomTable(map, rooms(), state.limits); const aps = bandAps();
    const tb = h('table', { class: 'wf-table', 'data-wifi': 'roomtable' }, [h('tr', {}, ['room', 'weakest', 'mean', 'server', 'usable'].map((k) => h('th', { text: t('rf.wifi.col.' + k) })))]);
    tables.forEach((r, i) => tb.append(h('tr', { 'data-room': i }, [h('td', { text: r.name }), h('td', { class: 'wf-v', text: r.weakest === null ? '–' : r.weakest.toFixed(1) }), h('td', { class: 'wf-v', text: r.mean === null ? '–' : r.mean.toFixed(1) }),
      h('td', { text: r.server >= 0 && aps[r.server] ? t('rf.wifi.apn', { n: aps[r.server].id }) : '–' }), h('td', { class: 'wf-v', text: Math.round(r.usable * 100) + ' %' })])));
    roomBox.replaceChildren(tables.length ? tb : h('p', { class: 'wf-note', text: t('rf.wifi.norooms') }));
  }
  function renderLegend() {
    legBox.replaceChildren(...(state.server ? bandAps().map((a, i) => h('span', {}, [h('i', { style: 'background:' + SERVER_COLORS[i % SERVER_COLORS.length] }), t('rf.wifi.apn', { n: a.id })]))
      : W.legend(state.limits).map((e) => h('span', {}, [h('i', { style: 'background:' + e.color }), t('rf.wifi.leg.' + e.key, { dbm: e.from }) ]))));
  }
  /** The coloured cells of the map: one fill per cell run (or per serving access point), X / Y map metres to the canvas. */
  function paintMap(g, X, Y, sc) {
    if (state.server) for (const row of map.rows) for (let i = 0; i < map.nx; i++) { g.fillStyle = SERVER_COLORS[Math.max(0, row.server[i]) % SERVER_COLORS.length]; g.globalAlpha = 0.25 + 0.75 * Math.max(0, Math.min(1, (row.dbm[i] + 90) / 40)); g.fillRect(X(map.x0 + i * map.cell), Y(map.y0 + (row.j + 1) * map.cell), map.cell * sc + 0.6, map.cell * sc + 0.6); }
    else for (const r of W.colorRects(map, state.limits)) { g.fillStyle = r.color; g.fillRect(X(r.x0), Y(r.y1), (r.x1 - r.x0) * sc + 0.6, (r.y1 - r.y0) * sc + 0.6); }
    g.globalAlpha = 1;
  }
  /** MW.431: the same map as a transparent picture for the host's plan (under the walls), in the level's plan millimetres; null takes it away. */
  function sendOverlay() {
    if (typeof wifi.overlay !== 'function' || !state.storey) return;
    if (!map) { wifi.overlay(state.storey, null); return; }
    const w = map.nx * map.cell, hh = map.ny * map.cell, px = Math.max(1, Math.min(4, Math.floor(2000 / Math.max(map.nx, map.ny))));
    const c = document.createElement('canvas'); c.width = map.nx * px; c.height = map.ny * px;
    const g = c.getContext('2d'), sc = px / map.cell;
    paintMap(g, (x) => (x - map.x0) * sc, (y) => c.height - (y - map.y0) * sc, sc);
    wifi.overlay(state.storey, { canvas: c, bounds: [map.x0 * 1000, map.y0 * 1000, (map.x0 + w) * 1000, (map.y0 + hh) * 1000], opacity: 0.55 });
  }
  function draw() {
    const g = canvas.getContext('2d'); g.clearRect(0, 0, canvas.width, canvas.height); g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
    const b = (map ? [map.x0, map.y0, map.x0 + map.nx * map.cell, map.y0 + map.ny * map.cell] : W.boundsOf(walls)); if (!b) return;
    const sc = Math.min((canvas.width - 20) / (b[2] - b[0]), (canvas.height - 20) / (b[3] - b[1])), X = (x) => 10 + (x - b[0]) * sc, Y = (y) => canvas.height - 10 - (y - b[1]) * sc;
    canvas._tf = { b, sc };
    if (map) paintMap(g, X, Y, sc);
    for (const w of walls) { g.strokeStyle = w.opening ? '#6b7280' : '#111'; g.lineWidth = w.opening ? 1.5 : 3; g.setLineDash(w.opening ? [4, 3] : []); g.beginPath(); g.moveTo(X(w.a[0]), Y(w.a[1])); g.lineTo(X(w.b[0]), Y(w.b[1])); g.stroke(); }
    g.setLineDash([]);
    for (const ap of state.aps) { if (ap.band !== state.band) continue; g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 2; g.beginPath(); g.arc(X(ap.x), Y(ap.y), 6, 0, 2 * Math.PI); g.fill(); g.stroke(); g.fillStyle = '#000'; g.font = '11px sans-serif'; g.fillText(String(ap.id), X(ap.x) + 8, Y(ap.y) - 8); }
    sendOverlay();
  }
  canvas.addEventListener('click', (e) => {
    if (!placing || !canvas._tf) return;
    const r = canvas.getBoundingClientRect(), px = (e.clientX - r.left) * (canvas.width / r.width), py = (e.clientY - r.top) * (canvas.height / r.height), { b, sc } = canvas._tf;
    addAp([b[0] + (px - 10) / sc, b[1] + (canvas.height - 10 - py) / sc]);
  });
  async function loadLevel() {
    state.storey = levelSel.value; plan = state.storey ? wifi.plan(state.storey) : null; map = null; rebuild(); renderTypes(); renderRooms(); renderTies(); draw(); saveSoon();
  }
  function rebuild() { walls = plan ? W.levelWalls(plan, { band: state.band, losses: state.losses, overrides: state.overrides }) : []; }
  async function compute() {
    if (busy || !plan) return; const aps = bandAps();
    if (!aps.length) { say(t('rf.wifi.noaps'), true); return; }
    busy = true; cancel = false; calcBtn.hidden = true; cancelBtn.hidden = false; prog.hidden = false; prog.value = 0; rebuild();
    try {
      const bounds = W.boundsOf(walls); if (!bounds) throw new Error('noWalls');
      const m = await W.computeMap(aps, walls, { bounds, cell: state.cell, band: state.band }, { onProgress: (f) => { prog.value = f; }, cancelled: () => cancel || unmounted });
      if (m) { map = m; say(t('rf.wifi.done', { n: m.nx * m.ny })); } else say(t('rf.wifi.cancelled'));
      renderRooms(); renderTies(); renderLegend(); draw();
    } finally { busy = false; calcBtn.hidden = false; cancelBtn.hidden = true; prog.hidden = true; }
  }
  const refreshLevels = () => { const ls = wifi.levels(), cur = levelSel.value; if (ls.map((l) => l.guid).join() === [...levelSel.options].map((o) => o.value).join()) return; levelSel.replaceChildren(...ls.map((l) => h('option', { value: l.guid, text: l.name }))); levelSel.value = ls.some((l) => l.guid === cur) ? cur : (ls[0] ? ls[0].guid : ''); if (levelSel.value !== cur) loadLevel(); nolv.hidden = ls.length > 0; };
  const nolv = h('p', { class: 'wf-note wf-err', 'data-wifi': 'nolevels', text: t('rf.wifi.nolevels'), hidden: levels.length > 0 }); panel.prepend(nolv);
  levelSel.addEventListener('mousedown', refreshLevels); levelSel.addEventListener('focus', refreshLevels);
  levelSel.addEventListener('change', loadLevel);
  bandSel.addEventListener('change', () => { state.band = bandSel.value; map = null; rebuild(); renderRooms(); renderTies(); renderLegend(); draw(); saveSoon(); });
  cellIn.addEventListener('change', () => { state.cell = Math.max(0.05, num(cellIn.value, 0.25)); cellIn.value = String(state.cell); saveSoon(); });
  serverBox.addEventListener('change', () => { state.server = serverBox.checked; renderLegend(); draw(); saveSoon(); });
  for (const k of ['good', 'usable', 'none']) { const i = limRow.querySelector('[data-wifi="lim-' + k + '"]'); i.addEventListener('change', () => { state.limits[k] = num(i.value, state.limits[k]); renderLegend(); renderRooms(); renderTies(); draw(); saveSoon(); }); }

  // ---- saved state comes back with the model
  Promise.resolve(wifi.load ? wifi.load() : null).then((s) => {
    if (unmounted) return;
    if (s && typeof s === 'object') { Object.assign(state, defaultState(), s, { limits: { ...W.DEFAULT_LIMITS, ...(s.limits || {}) }, losses: { ...JSON.parse(JSON.stringify(W.DEFAULT_LOSSES)), ...(s.losses || {}) } }); }
    if (levels.some((l) => l.guid === state.storey)) levelSel.value = state.storey; else state.storey = levelSel.value;
    bandSel.value = state.band; cellIn.value = String(state.cell); serverBox.checked = !!state.server;
    for (const k of ['good', 'usable', 'none']) limRow.querySelector('[data-wifi="lim-' + k + '"]').value = String(state.limits[k]);
    plan = state.storey ? wifi.plan(state.storey) : null; rebuild(); renderLosses(); renderTypes(); renderAps(); renderLegend(); renderTies(); draw();
    if (s && state.aps.some((a) => a.band === state.band)) compute().catch(() => { /* the person can press Calculate */ });
  }).catch((e) => say(String(e && e.message || e), true));
  renderLosses(); renderAps(); renderLegend();
  return { state, compute, addAp, get map() { return map; }, get rooms() { return tables; }, get walls() { return walls; }, unmount() { unmounted = true; cancel = true; if (typeof wifi.overlay === 'function') for (const l of levels) wifi.overlay(l.guid, null); panel.remove(); style.remove(); } };
}
