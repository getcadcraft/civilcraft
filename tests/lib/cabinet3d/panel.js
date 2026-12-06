/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel.js — the Control panel layout panel (0.12 EC.2.2), the same in every host. With ui.js the only file of lib/cabinet3d that touches a page.
 * (ui.js is copied in from lib/panelcheck by tools/panels/sync.mjs, so this file is not importable from lib/cabinet3d in Node.)
 *
 * mountPanel(root, host) → { state(), set(state), checked(), docSets(), unmount() }
 * host = { t(key, vars), storage: { get, set }, download(name, text, type), notes?: [text],
 *          devices?: () => [{ tag, sym, name }]  the host's schematic devices,   terminals?: () => [{ id, nums: [text] }]  the schematic's terminal strips,
 *          drawFront?: (ents, name) → text  puts the front view into the drawing }
 * Four folds: the cabinet in 3-D (rails, ducts, devices, a view you can turn, checks, STL / OBJ / parts list), the device catalogue (a file format with 2-D and 3-D
 * data; a generic starter set), the terminal strip editor, and the document sets in several languages.
 */
import * as C from './catalog.js';
import * as Ly from './layout.js';
import * as T from './terminals.js';
import * as D from './docsets.js';
import { el, css, fold, field, grid, rowsTable, table, note, button, tips, untips, openFile, icon, sv } from './ui.js';

const f1 = (v) => (Number.isFinite(v) ? String(Math.round(v * 10) / 10) : '–');
const KIND_INK = { rail: '#8a94a0', duct: '#b8c0c8', device: '#4c8bd8', door: '#d98c2b' };

/* i18n-ignore-start: the English source of the example's names; the page reads them from the add-on's lang (panelbuild.ex.*) when the example is loaded */
const EX = { cabinet: 'Motor control cabinet', strip: 'Field terminals', pebar: 'PE bar', motorpe: 'motor PE' };
/* i18n-ignore-end */
/** `tr(key)` (optional) gives the page's word for an example name ('ex.cabinet' …); without it, or for a key it lacks, the English above is used. */
export function exampleState(tr) {
  const w = (k) => { const v = typeof tr === 'function' ? tr('ex.' + k) : ''; return v && !/^panelbuild\.ex\./.test(v) ? v : EX[k]; };
  const cab = Ly.cleanCabinet({ name: w('cabinet'), enclosure: { w: 600, h: 800, d: 250 }, plate: { x: 20, y: 20, w: 560, h: 760, offset: 0 }, wireGap: 15, doorGap: 20,
    rails: [{ id: 'R1', x: 40, y: 660, len: 520 }, { id: 'R2', x: 40, y: 440, len: 520 }], ducts: [{ id: 'D1', x: 40, y: 540, len: 520, w: 40, d: 60 }, { id: 'D2', x: 40, y: 300, len: 520, w: 40, d: 60 }],
    items: [{ id: 'I1', tag: '-Q1', device: 'mcb-3p', rail: 'R1', s: 40, desc: '@main' }, { id: 'I2', tag: '-K1', device: 'contactor-m', rail: 'R1', s: 110, desc: '@motor' }, { id: 'I3', tag: '-F1', device: 'overload', rail: 'R1', s: 165, desc: '@overload' },
      { id: 'I4', tag: '-G1', device: 'psu-24v-5a', rail: 'R2', s: 60, desc: '@supply' }, { id: 'I5', tag: '-A1', device: 'plc-cpu', rail: 'R2', s: 175, desc: '@plc' }, { id: 'I6', tag: '-U1', device: 'drive-0.75kw', x: 420, y: 160, desc: '@drive' },
      { id: 'I7', tag: '-S1', device: 'estop', x: 300, y: 700, desc: '@estop' }] });
  const strips = T.cleanStrips({ strips: [{ id: '-X1', name: w('strip'), endStops: true, terminals: [
    { num: '1', label: '@l1', type: 'feedthrough-4', potential: 'L1', wires: [{ side: 'a', wire: 'W1', to: '-K1:2', mm2: 2.5 }, { side: 'b', wire: 'W4', to: 'motor U', mm2: 2.5 }] },
    { num: '2', label: '@l2', type: 'feedthrough-4', potential: 'L2', wires: [{ side: 'a', wire: 'W2', to: '-K1:4', mm2: 2.5 }, { side: 'b', wire: 'W5', to: 'motor V', mm2: 2.5 }] },
    { num: '3', label: '@l3', type: 'feedthrough-4', potential: 'L3', wires: [{ side: 'a', wire: 'W3', to: '-K1:6', mm2: 2.5 }, { side: 'b', wire: 'W6', to: 'motor W', mm2: 2.5 }] },
    { num: '4', label: '@pe', type: 'ground-4', potential: 'PE', wires: [{ side: 'a', wire: 'W7', to: w('pebar'), mm2: 4 }, { side: 'b', wire: 'W8', to: w('motorpe'), mm2: 4 }] }] }] });
  const rows = (o) => Object.entries(o).map(([key, v]) => ({ key, ...v }));
  return { cabinet: cab, user: [], strips, view: { mode: 'iso', az: -35, el: 25 }, lang: 'de', maxPerSide: 1,
    docs: { name: w('cabinet'), number: 'MC-100', revision: 'A', languages: ['en', 'de', 'fr'],
      // i18n-ignore: the example's text rows are written out in English, German and French on purpose (it shows a document set)
      texts: rows({ main: { en: 'Main switch', de: 'Hauptschalter', fr: 'Interrupteur principal' }, motor: { en: 'Motor contactor', de: 'Motorschütz', fr: 'Contacteur moteur' }, overload: { en: 'Overload relay', de: 'Motorschutzrelais', fr: 'Relais thermique' },
        // i18n-ignore: the example's text rows are written out in English, German and French on purpose (it shows a document set)
        supply: { en: 'Power supply 24 V', de: 'Netzteil 24 V', fr: 'Alimentation 24 V' }, plc: { en: 'Controller', de: 'Steuerung' }, drive: { en: 'Frequency drive', de: 'Frequenzumrichter', fr: 'Variateur de fréquence' },
        // i18n-ignore: the example's text rows are written out in English, German and French on purpose (it shows a document set)
        estop: { en: 'Emergency stop', de: 'Not-Halt', fr: 'Arrêt d\'urgence' }, l1: { en: 'Phase 1', de: 'Phase 1', fr: 'Phase 1' }, l2: { en: 'Phase 2', de: 'Phase 2', fr: 'Phase 2' }, l3: { en: 'Phase 3', de: 'Phase 3', fr: 'Phase 3' }, pe: { en: 'Protective earth', de: 'Schutzleiter', fr: 'Terre de protection' } }),
      wires: [{ id: 'W1', from: '-Q1:2', to: '-K1:1', color: 'black', mm2: 2.5, len: 180 }, { id: 'W2', from: '-Q1:4', to: '-K1:3', color: 'black', mm2: 2.5, len: 180 }] } };
}

const clean = (s) => {
  const o = s && typeof s === 'object' ? s : {};
  const d = o.docs && typeof o.docs === 'object' ? o.docs : {};
  const strs = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  return { cabinet: Ly.cleanCabinet(o.cabinet), user: (Array.isArray(o.user) ? o.user : []).map(C.cleanDevice).filter(Boolean), strips: T.cleanStrips(o.strips),
    view: { mode: ['iso', 'front', 'side'].includes(o.view && o.view.mode) ? o.view.mode : 'iso', az: Number.isFinite(Number(o.view && o.view.az)) ? Number(o.view.az) : -35, el: Number.isFinite(Number(o.view && o.view.el)) ? Number(o.view.el) : 25 },
    lang: D.LANGS[o.lang] ? o.lang : 'en', maxPerSide: Number(o.maxPerSide) >= 1 ? Math.round(Number(o.maxPerSide)) : 1,
    docs: { name: strs(d.name, 120), number: strs(d.number, 40), revision: strs(d.revision, 20), languages: [...new Set(['en', ...(Array.isArray(d.languages) ? d.languages : []).filter((l) => D.LANGS[l])])],
      texts: (Array.isArray(d.texts) ? d.texts : []).slice(0, 500).filter((r) => r && typeof r === 'object').map((r) => ({ key: strs(r.key, 40), ...Object.fromEntries(Object.keys(D.LANGS).map((l) => [l, strs(r[l], 200)])) })),
      wires: (Array.isArray(d.wires) ? d.wires : []).slice(0, 2000).filter((r) => r && typeof r === 'object').map((r) => ({ id: strs(r.id, 30), from: strs(r.from, 40), to: strs(r.to, 40), color: strs(r.color, 20), mm2: r.mm2 === '' || r.mm2 === undefined ? '' : Number(r.mm2), len: r.len === '' || r.len === undefined ? '' : Number(r.len) })) } };
};

export function mountPanel(root, host) {
  const t = (k, v) => host.t('panelbuild.' + k, v);
  css();
  let state; try { state = clean(host.storage.get('state')); } catch { state = clean({}); }
  const save = () => { try { host.storage.set('state', state); } catch { /* storage is a convenience */ } };
  const status = el('p', { className: 'ecp-note', role: 'status', 'data-ecp-status': '' });
  const say = (text, bad = false) => { status.textContent = text || ''; status.className = 'ecp-note' + (bad ? ' ecp-err' : ''); };
  const out = { cab: el('div', { 'data-ecp-out': 'cabinet' }), view: el('div', { 'data-ecp-out': 'view' }), strips: el('div', { 'data-ecp-out': 'strips' }), docs: el('div', { 'data-ecp-out': 'docs' }), cat: el('div', { 'data-ecp-out': 'catalog' }) };
  let checked = null;
  // the state holds what was typed (a blank number stays blank); every calculation reads a cleaned copy of it
  const cabinet = () => Ly.cleanCabinet(state.cabinet), stripsOf = () => T.cleanStrips(state.strips);

  /** The catalogue in use: the generic starter set, the person's own devices (they win by id) and one device for each terminal strip. */
  const catalog = () => {
    const by = new Map(C.starterCatalog().devices.map((d) => [d.id, d]));
    for (const d of state.user) by.set(d.id, d);
    for (const s of stripsOf().strips) { const d = C.cleanDevice(T.stripDevice(s)); if (d) by.set(d.id, d); }
    return { devices: [...by.values()] };
  };
  // a starter device's name by its id (panelbuild.dev.<id>), else the name the catalog holds; a device the person typed keeps what they typed
  const devName = (d) => { if (!d || !d.generic) return d ? d.name : ''; const v = t('dev.' + d.id); return v === 'panelbuild.dev.' + d.id ? d.name : v; };
  const nameById = (id, name) => devName(catalog().devices.find((d) => d.id === id)) || name;
  const devOpts = () => catalog().devices.map((d) => [d.id, devName(d) + ' (' + d.id + ')']);
  const railOpts = () => [['', t('item.plate')], ...cabinet().rails.map((r) => [r.id, r.id])];

  function project() {
    const items = cabinet().items;
    return D.cleanProject({ name: state.docs.name, number: state.docs.number, revision: state.docs.revision, base: 'en', languages: state.docs.languages,
      texts: Object.fromEntries(state.docs.texts.filter((r) => r.key).map((r) => [r.key, r])), devices: items.map((i) => ({ tag: i.tag || i.id, device: i.device, desc: i.desc })), wires: state.docs.wires, strips: stripsOf() });
  }

  // ------------------------------------------------------------------------------------------------ pictures
  function iso(bs) {
    const v = state.view, r = Ly.isoFaces(bs, { az: v.az, el: v.el });
    const [x0, y0, x1, y1] = r.box, w = x1 - x0 || 1, h = y1 - y0 || 1, pad = Math.max(w, h) * 0.04;
    const g = sv('svg', { viewBox: `${x0 - pad} ${-y1 - pad} ${w + 2 * pad} ${h + 2 * pad}`, class: 'ecp-pic', role: 'img', 'aria-label': t('pic.iso'), 'data-ecp-faces': String(r.faces.length) });
    for (const f of r.faces) {
      const base = KIND_INK[f.kind] || '#999', n = parseInt(base.slice(1), 16);
      const col = '#' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(c * f.shade).toString(16).padStart(2, '0')).join('');
      g.append(sv('polygon', { points: f.pts.map((p) => p[0].toFixed(2) + ',' + (-p[1]).toFixed(2)).join(' '), fill: col, stroke: '#1d2733', 'stroke-width': Math.max(w, h) / 1500 }));
    }
    return g;
  }
  function flat(ents, w, h, label, x0 = 0) {
    const pad = Math.max(w, h) * 0.03, g = sv('svg', { viewBox: `${x0 - pad} ${-h - pad} ${w + 2 * pad} ${h + 2 * pad}`, class: 'ecp-pic', role: 'img', 'aria-label': label });
    const sw = Math.max(w, h) / 900;
    for (const e of ents) {
      if (e.type === 'line') g.append(sv('line', { x1: e.x1, y1: -e.y1, x2: e.x2, y2: -e.y2, stroke: '#1d2733', 'stroke-width': sw }));
      else if (e.type === 'poly') g.append(sv('polygon', { points: e.pts.map((p) => p.x + ',' + -p.y).join(' '), fill: e.layer === 'PANEL-3D-RAIL' ? '#d9dee3' : 'none', stroke: '#1d2733', 'stroke-width': sw }));
      else if (e.type === 'circle') g.append(sv('circle', { cx: e.cx, cy: -e.cy, r: e.r, fill: 'none', stroke: '#1d2733', 'stroke-width': sw }));
      else if (e.type === 'text') g.append(sv('text', { x: e.x, y: -e.y + e.h * 0.35, 'font-size': e.h, 'text-anchor': 'middle', fill: '#1d2733' }, e.s));
    }
    return g;
  }

  // ------------------------------------------------------------------------------------------------ cabinet
  function refreshCabinet() {
    const cat = catalog(), K = cabinet();
    checked = Ly.check(K, cat);
    const E = K.enclosure;
    const v = state.view;
    const pic = v.mode === 'iso' ? iso(checked.bodies) : v.mode === 'front' ? flat(Ly.frontEnts(K, cat), E.w, E.h, t('pic.front')) : flat(Ly.sideEnts(K, cat), E.d, E.h, t('pic.side'), -K.plate.offset);
    out.view.replaceChildren(pic);
    const issue = (i) => note(t('issue.' + i.code, i.vars), 'err');
    out.cab.replaceChildren(
      el('p', { className: 'ecp-big', 'data-ecp-val': 'weight' }, t('out.weight') + ': ' + f1(checked.weight) + ' kg · ' + t('out.loss') + ': ' + f1(checked.loss) + ' W'),
      note(t('out.depth', { used: f1(checked.depthUsed), have: f1(Ly.usableDepth(K)), gap: f1(K.doorGap) })),
      checked.issues.length ? null : el('p', { className: 'ecp-note ecp-ok', 'data-ecp-verdict': 'pass' }, icon('check-circle'), ' ', t('out.noissues')),
      ...checked.issues.map(issue),
      table(Ly.partsList(K, cat).map((p) => [p.device, nameById(p.device, p.name), String(p.qty), f1(p.weight), f1(p.loss)]), [t('col.device'), t('col.name'), t('col.qty'), t('col.weight'), t('col.loss')]));
    out.cab.setAttribute('data-ecp-issues', String(checked.issues.length));
    out.cab.setAttribute('data-ecp-bodies', String(checked.bodies.length));
  }
  const cabNum = (obj, key) => (v) => { obj[key] = v; changed(); };

  function cabinetFold(open) {
    const c = state.cabinet, E = c.enclosure, P = c.plate, K0 = cabinet();
    const itemRows = c.items.map((i) => ({ id: i.id, tag: i.tag, device: i.device, desc: i.desc, rail: i.rail || '', s: i.s ?? '', x: i.x ?? '', y: i.y ?? '', rot: i.rot || 0 }));
    const back = () => { c.items = itemRows.map((r) => ({ id: r.id, tag: r.tag, device: r.device, desc: r.desc, ...(r.rail ? { rail: r.rail, s: r.s === '' ? 0 : r.s } : { x: r.x === '' ? 0 : r.x, y: r.y === '' ? 0 : r.y }), rot: Number(r.rot) === 90 ? 90 : 0 })); changed(); };
    const add = { device: devOpts()[0][0], count: 1, tag: '-X' };
    const nextId = (list, p) => { let n = list.length + 1; while (list.some((x) => x.id === p + n)) n++; return p + n; };
    return fold('cabinet', t('sec.cabinet'), open, note(t('cabinet.intro')),
      grid(field({ label: t('f.name'), type: 'text', value: c.name, data: 'cab.name', wide: true, onchange: (v) => { c.name = v; save(); } }),
        field({ label: t('f.encw'), unit: 'mm', value: E.w, data: 'cab.w', onchange: cabNum(E, 'w'), min: 50 }), field({ label: t('f.ench'), unit: 'mm', value: E.h, data: 'cab.h', onchange: cabNum(E, 'h'), min: 50 }),
        field({ label: t('f.encd'), unit: 'mm', value: E.d, data: 'cab.d', tip: t('tip.encd'), onchange: cabNum(E, 'd'), min: 20 }), field({ label: t('f.offset'), unit: 'mm', value: P.offset, data: 'cab.offset', tip: t('tip.offset'), onchange: cabNum(P, 'offset'), min: 0 }),
        field({ label: t('f.platew'), unit: 'mm', value: P.w, data: 'cab.pw', onchange: cabNum(P, 'w'), min: 10 }), field({ label: t('f.plateh'), unit: 'mm', value: P.h, data: 'cab.ph', onchange: cabNum(P, 'h'), min: 10 }),
        field({ label: t('f.platex'), unit: 'mm', value: P.x, data: 'cab.px', onchange: cabNum(P, 'x') }), field({ label: t('f.platey'), unit: 'mm', value: P.y, data: 'cab.py', onchange: cabNum(P, 'y') }),
        field({ label: t('f.doorgap'), unit: 'mm', value: c.doorGap, data: 'cab.doorgap', tip: t('tip.rule'), onchange: cabNum(c, 'doorGap'), min: 0 }), field({ label: t('f.wiregap'), unit: 'mm', value: c.wireGap, data: 'cab.wiregap', tip: t('tip.rule'), onchange: cabNum(c, 'wireGap'), min: 0 })),
      el('h4', {}, t('sec.rails')),
      rowsTable({ data: 'rails', rows: c.rails, onchange: () => changed(true), add: t('act.addrail'), removeLabel: t('act.remove'), blank: () => ({ id: nextId(c.rails, 'R'), x: K0.plate.x + 20, y: K0.plate.y + 100, len: Math.max(50, K0.plate.w - 40), w: 35, h: 7.5 }),
        cols: [{ key: 'id', label: t('col.id'), type: 'text', width: '3rem' }, { key: 'x', label: 'x', width: '3.6rem' }, { key: 'y', label: 'y', width: '3.6rem' }, { key: 'len', label: t('col.len'), width: '3.8rem' }, { key: 'h', label: t('col.railh'), tip: t('tip.railh'), type: 'select', options: [['7.5', '7.5'], ['15', '15']] }] }),
      el('h4', {}, t('sec.ducts')),
      rowsTable({ data: 'ducts', rows: c.ducts, onchange: () => changed(true), add: t('act.addduct'), removeLabel: t('act.remove'), blank: () => ({ id: nextId(c.ducts, 'D'), x: K0.plate.x + 20, y: K0.plate.y + 200, len: Math.max(50, K0.plate.w - 40), w: 40, d: 60, orient: 'h' }),
        cols: [{ key: 'id', label: t('col.id'), type: 'text', width: '3rem' }, { key: 'x', label: 'x', width: '3.6rem' }, { key: 'y', label: 'y', width: '3.6rem' }, { key: 'len', label: t('col.len'), width: '3.8rem' }, { key: 'w', label: t('col.ductw'), width: '3.2rem' }, { key: 'd', label: t('col.ductd'), width: '3.2rem' }, { key: 'orient', label: t('col.orient'), type: 'select', options: [['h', t('orient.h')], ['v', t('orient.v')]] }] }),
      el('h4', {}, t('sec.items')),
      rowsTable({ data: 'items', rows: itemRows, onchange: back, add: t('act.additem'), removeLabel: t('act.remove'), max: 2000, blank: () => ({ id: nextId(itemRows, 'I'), tag: '', device: devOpts()[0][0], desc: '', rail: '', s: '', x: K0.plate.x + 50, y: K0.plate.y + 50, rot: 0 }),
        cols: [{ key: 'tag', label: t('col.tag'), type: 'text', width: '3.4rem' }, { key: 'device', label: t('col.device'), type: 'select', options: devOpts() }, { key: 'rail', label: t('col.rail'), type: 'select', options: railOpts() }, { key: 's', label: t('col.s'), tip: t('tip.s'), width: '3.4rem' },
          { key: 'x', label: 'x', width: '3.2rem' }, { key: 'y', label: 'y', width: '3.2rem' }, { key: 'rot', label: t('col.rot'), type: 'select', options: [['0', '0'], ['90', '90']] }, { key: 'desc', label: t('col.desc'), type: 'text', tip: t('tip.desc') }] }),
      el('h4', {}, t('sec.place')),
      note(t('place.intro')),
      grid(field({ label: t('col.device'), type: 'select', value: add.device, options: devOpts(), data: 'add.device', onchange: (v) => { add.device = v; } }), field({ label: t('col.qty'), value: add.count, data: 'add.count', min: 1, onchange: (v) => { add.count = v || 1; } }), field({ label: t('col.tag'), type: 'text', value: add.tag, data: 'add.tag', onchange: (v) => { add.tag = v; } })),
      el('div', { className: 'ecp-row' },
        button(t('act.place'), () => {
          const before = K0.items.length, r = Ly.autoPlace(K0, catalog(), [{ device: add.device, tag: add.tag, count: add.count }], { margin: 10 });
          state.cabinet = r.cabinet; draw(); say(t('done.place', { n: r.items.length - before, left: r.unplaced.length }), r.unplaced.length > 0);
        }, { icon: 'plus-square', data: 'place' }),
        host.devices ? button(t('act.fromdrawing'), () => {
          const have = new Set(K0.items.map((i) => i.tag)), wants = [];
          for (const d of host.devices()) { const id = C.deviceForSymbol(d.sym); if (id && !have.has(d.tag)) wants.push({ device: id, tag: d.tag, desc: d.name }); }
          let cab = K0, left = 0;
          for (const w of wants) { const r = Ly.autoPlace(cab, catalog(), [{ device: w.device, tag: w.tag }], { margin: 10 }); cab = r.cabinet; left += r.unplaced.length; }
          state.cabinet = cab; draw(); say(wants.length ? t('done.fromdrawing', { n: wants.length - left, left }) : t('done.fromdrawing.none'), left > 0);
        }, { icon: 'diagram-3', data: 'fromdrawing' }) : null),
      el('h4', {}, t('sec.view')),
      grid(field({ label: t('f.view'), type: 'select', value: state.view.mode, data: 'view.mode', options: [['iso', t('view.iso')], ['front', t('view.front')], ['side', t('view.side')]], onchange: (v) => { state.view.mode = v; refreshCabinet(); save(); } }),
        field({ label: t('f.az'), unit: '°', value: state.view.az, data: 'view.az', tip: t('tip.az'), onchange: (v) => { state.view.az = v === '' ? 0 : v; refreshCabinet(); save(); } }), field({ label: t('f.el'), unit: '°', value: state.view.el, data: 'view.el', tip: t('tip.el'), onchange: (v) => { state.view.el = v === '' ? 0 : v; refreshCabinet(); save(); } })),
      el('div', { className: 'ecp-row' },
        button(t('act.turnleft'), () => { state.view.az -= 15; draw(); save(); }, { icon: 'arrow-counterclockwise', data: 'turn:left' }), button(t('act.turnright'), () => { state.view.az += 15; draw(); save(); }, { icon: 'arrow-clockwise', data: 'turn:right' })),
      out.view, out.cab,
      el('div', { className: 'ecp-row' },
        button(t('act.stl'), () => { host.download(base() + '.stl', Ly.toStl(checked.bodies, c.name || 'cabinet'), 'model/stl'); say(t('done.stl', { n: checked.bodies.length })); }, { icon: 'box', data: 'stl' }),
        button(t('act.obj'), () => { host.download(base() + '.obj', Ly.toObj(checked.bodies), 'text/plain'); say(t('done.obj', { n: checked.bodies.length })); }, { icon: 'box', data: 'obj' }),
        button(t('act.parts'), () => { host.download(base() + ' parts.csv', '﻿' + T.toCsv({ columns: [t('col.device'), t('col.name'), t('col.qty'), t('col.weight'), t('col.loss')], rows: Ly.partsList(cabinet(), catalog()).map((p) => [p.device, nameById(p.device, p.name), p.qty, p.weight, p.loss]) }), 'text/csv'); say(t('done.parts')); }, { icon: 'table', data: 'parts' }),
        button(t('act.savecab'), () => { host.download(base() + '.cabinet.json', Ly.cabinetToText(cabinet()), 'application/json'); say(t('done.savecab')); }, { icon: 'download', data: 'savecab' }),
        button(t('act.opencab'), () => openFile('.json,application/json', (text) => { const r = Ly.readCabinet(text); if (!r.ok) { say(t('err.file.' + r.error), true); return; } state.cabinet = r.cabinet; draw(); say(t('done.opencab')); }), { icon: 'folder2-open', data: 'opencab' }),
        host.drawFront ? button(t('act.drawfront'), async () => { try { say(await host.drawFront(Ly.frontEnts(cabinet(), catalog()), c.name || t('f.name'))); } catch (err) { say(String((err && err.message) || err), true); } }, { icon: 'pencil', data: 'drawfront' }) : null));
  }

  // ------------------------------------------------------------------------------------------------ catalogue
  function refreshCatalog() {
    const cat = catalog(), mine = new Set(state.user.map((d) => d.id));
    out.cat.replaceChildren(note(t('catalog.count', { n: cat.devices.length, own: state.user.length })),
      table(cat.devices.map((d) => [d.id, devName(d), d.kind, t('mount.' + d.mount), f1(d.w) + ' × ' + f1(d.h) + ' × ' + f1(d.d), d.generic ? t('catalog.generic') : mine.has(d.id) ? t('catalog.own') : ''].map(String)), [t('col.id'), t('col.name'), t('col.kind'), t('col.mount'), t('col.size'), t('col.source')]));
  }
  function catalogFold(open) {
    const add = { id: '', name: '', kind: 'generic', mount: 'rail', w: 45, h: 90, d: 70, loss: 0, weight: 0, mfr: '', part: '' };
    return fold('catalog', t('sec.catalog'), open, note(t('catalog.intro')), out.cat,
      el('h4', {}, t('sec.adddevice')),
      grid(field({ label: t('col.id'), type: 'text', value: add.id, data: 'dev.id', tip: t('tip.devid'), onchange: (v) => { add.id = v; } }), field({ label: t('col.name'), type: 'text', value: add.name, data: 'dev.name', onchange: (v) => { add.name = v; } }),
        field({ label: t('col.kind'), type: 'text', value: add.kind, data: 'dev.kind', onchange: (v) => { add.kind = v; } }), field({ label: t('col.mount'), type: 'select', value: add.mount, data: 'dev.mount', options: C.MOUNTS.map((m) => [m, t('mount.' + m)]), onchange: (v) => { add.mount = v; } }),
        field({ label: t('col.w'), unit: 'mm', value: add.w, data: 'dev.w', onchange: (v) => { add.w = v; } }), field({ label: t('col.h'), unit: 'mm', value: add.h, data: 'dev.h', onchange: (v) => { add.h = v; } }), field({ label: t('col.d'), unit: 'mm', value: add.d, data: 'dev.d', tip: t('tip.depth'), onchange: (v) => { add.d = v; } }),
        field({ label: t('col.loss'), unit: 'W', value: add.loss, data: 'dev.loss', onchange: (v) => { add.loss = v; } }), field({ label: t('col.weight'), unit: 'kg', value: add.weight, data: 'dev.weight', onchange: (v) => { add.weight = v; } }),
        field({ label: t('col.mfr'), type: 'text', value: add.mfr, data: 'dev.mfr', onchange: (v) => { add.mfr = v; } }), field({ label: t('col.part'), type: 'text', value: add.part, data: 'dev.part', onchange: (v) => { add.part = v; } })),
      el('div', { className: 'ecp-row' },
        button(t('act.adddevice'), () => { const d = C.cleanDevice({ ...add, id: add.id || add.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') }); if (!d) { say(t('err.device'), true); return; } state.user = [...state.user.filter((x) => x.id !== d.id), d]; draw(); say(t('done.adddevice', { name: d.name })); }, { icon: 'plus', data: 'adddevice' }),
        button(t('act.removedevice'), () => { const n = state.user.length; state.user = state.user.filter((x) => x.id !== add.id); draw(); say(n === state.user.length ? t('err.notown') : t('done.removedevice')); }, { icon: 'x-lg', data: 'removedevice' })),
      el('div', { className: 'ecp-row' },
        button(t('act.savecat'), () => { host.download(base() + '.devices.json', C.toText({ ...C.cleanCatalog({ name: state.cabinet.name, devices: state.user }) }), 'application/json'); say(t('done.savecat', { n: state.user.length })); }, { icon: 'download', data: 'savecat' }),
        button(t('act.savestarter'), () => { host.download('generic-devices.devices.json', C.toText(C.starterCatalog()), 'application/json'); say(t('done.savestarter')); }, { icon: 'file-earmark-code', data: 'savestarter' }),
        button(t('act.opencat'), () => openFile('.json,application/json', (text) => { const r = C.readCatalog(text); if (!r.ok) { say(t('err.file.' + r.error), true); return; } const by = new Map(state.user.map((d) => [d.id, d])); for (const d of r.catalog.devices) by.set(d.id, d); state.user = [...by.values()]; draw(); say(t('done.opencat', { n: r.catalog.devices.length, dropped: r.dropped })); }), { icon: 'folder2-open', data: 'opencat' })));
  }

  // ------------------------------------------------------------------------------------------------ terminal strips
  let cur = 0;
  function refreshStrips() {
    const s = stripsOf().strips[cur];
    if (!s) { out.strips.replaceChildren(note(t('strips.none'))); return; }
    const found = T.checks(stripsOf(), { maxPerSide: state.maxPerSide }), mine = found.filter((x) => x.strip === s.id);
    out.strips.replaceChildren(
      el('p', { className: 'ecp-big', 'data-ecp-val': 'stripwidth' }, t('out.stripwidth') + ': ' + f1(T.stripWidth(s)) + ' mm · ' + t('out.terminals', { n: s.terminals.length })),
      mine.length ? null : el('p', { className: 'ecp-note ecp-ok', 'data-ecp-verdict': 'pass' }, icon('check-circle'), ' ', t('out.nofindings')),
      ...found.map((x) => note(t('find.' + x.code, x.vars), 'err')));
    out.strips.setAttribute('data-ecp-findings', String(found.length));
  }
  function stripsFold(open) {
    const list = state.strips.strips, s = list[cur];
    const mk = { start: 1, prefix: '', n: 10, type: 'feedthrough-2.5', from: 1, to: 1 };
    const typeOpts = T.TYPE_KEYS.map((k) => [k, k]);
    const head = [
      grid(field({ label: t('f.strip'), type: 'select', value: String(cur), data: 'strip.pick', options: list.map((x, i) => [String(i), x.id + (x.name ? ' ' + x.name : '')]), onchange: (v) => { cur = Number(v) || 0; draw(); } }),
        field({ label: t('f.maxperside'), value: state.maxPerSide, data: 'strip.max', tip: t('tip.rule'), min: 1, onchange: (v) => { state.maxPerSide = v || 1; refreshStrips(); save(); } })),
      el('div', { className: 'ecp-row' },
        button(t('act.addstrip'), () => { const n = list.length + 1; list.push({ id: '-X' + n, name: '', rail: '', endStops: true, terminals: [] }); cur = list.length - 1; changed(true); draw(); }, { icon: 'plus', data: 'addstrip' }),
        s ? button(t('act.removestrip'), () => { list.splice(cur, 1); cur = Math.max(0, cur - 1); changed(true); draw(); }, { icon: 'trash', data: 'removestrip' }) : null,
        host.terminals ? button(t('act.stripsfromdrawing'), () => {
          const found = host.terminals(), made = [];
          for (const g of found) made.push({ id: g.id, name: '', terminals: g.nums.map((n) => ({ num: n, type: 'feedthrough-2.5' })) });
          if (!made.length) { say(t('done.stripsfromdrawing.none'), true); return; }
          const have = new Set(list.map((x) => x.id)); for (const m of made) if (!have.has(m.id)) list.push(m);
          state.strips = T.cleanStrips({ strips: list }); cur = 0; changed(true); draw(); say(t('done.stripsfromdrawing', { n: made.length }));
        }, { icon: 'diagram-3', data: 'stripsfromdrawing' }) : null)];
    if (!s) return fold('strips', t('sec.strips'), open, note(t('strips.intro')), ...head, out.strips, stripFiles());
    const flatRows = s.terminals.map((x) => { const a = x.wires.find((w) => w.side === 'a') || {}, b = x.wires.find((w) => w.side === 'b') || {}; return { num: x.num, label: x.label, type: x.type, potential: x.potential, jumper: x.jumper ? 'yes' : 'no', wa: a.wire || '', ta: a.to || '', wb: b.wire || '', tb: b.to || '', mm2: a.mm2 ?? b.mm2 ?? '' }; });
    const back = () => {
      s.terminals = flatRows.map((r) => ({ num: r.num, label: r.label, type: r.type, potential: r.potential, jumper: r.jumper === 'yes',
        wires: [...(r.wa || r.ta ? [{ side: 'a', wire: r.wa, to: r.ta, mm2: r.mm2 }] : []), ...(r.wb || r.tb ? [{ side: 'b', wire: r.wb, to: r.tb, mm2: r.mm2 }] : [])] }));
      changed(true);
    };
    return fold('strips', t('sec.strips'), open, note(t('strips.intro')), ...head,
      grid(field({ label: t('f.stripid'), type: 'text', value: s.id, data: 'strip.id', onchange: (v) => { s.id = v || s.id; state.strips = T.cleanStrips({ strips: list }); changed(true); draw(); } }), field({ label: t('col.name'), type: 'text', value: s.name, data: 'strip.name', onchange: (v) => { s.name = v; state.strips = T.cleanStrips({ strips: list }); changed(true); } }),
        field({ label: t('f.railid'), type: 'select', value: s.rail, data: 'strip.rail', options: railOpts().map(([v, l]) => [v, v ? l : '–']), onchange: (v) => { s.rail = v; save(); } }), field({ label: t('f.endstops'), type: 'check', value: s.endStops, data: 'strip.endstops', tip: t('tip.endstops'), onchange: (v) => { s.endStops = v; changed(true); refreshStrips(); } })),
      rowsTable({ data: 'terms', rows: flatRows, onchange: back, add: t('act.addterminal'), removeLabel: t('act.remove'), max: 1000, blank: () => ({ num: String(flatRows.length + 1), label: '', type: 'feedthrough-2.5', potential: '', jumper: 'no', wa: '', ta: '', wb: '', tb: '', mm2: '' }),
        cols: [{ key: 'num', label: t('col.no'), type: 'text', width: '2.6rem' }, { key: 'label', label: t('col.label'), type: 'text' }, { key: 'type', label: t('col.type'), type: 'select', options: typeOpts }, { key: 'potential', label: t('col.potential'), type: 'text', width: '3.4rem' }, { key: 'jumper', label: t('col.jumper'), tip: t('tip.jumper'), type: 'select', options: [['no', t('no')], ['yes', t('yes')]] },
          { key: 'wa', label: t('col.wirea'), type: 'text', width: '3rem' }, { key: 'ta', label: t('col.toa'), type: 'text', width: '3.4rem' }, { key: 'wb', label: t('col.wireb'), type: 'text', width: '3rem' }, { key: 'tb', label: t('col.tob'), type: 'text', width: '3.4rem' }, { key: 'mm2', label: 'mm²', width: '2.8rem' }] }),
      grid(field({ label: t('f.addn'), value: mk.n, data: 'strip.n', min: 1, onchange: (v) => { mk.n = v || 1; } }), field({ label: t('col.type'), type: 'select', value: mk.type, data: 'strip.type', options: typeOpts, onchange: (v) => { mk.type = v; } }),
        field({ label: t('f.start'), value: mk.start, data: 'strip.start', onchange: (v) => { mk.start = v === '' ? 1 : v; } }), field({ label: t('f.prefix'), type: 'text', value: mk.prefix, data: 'strip.prefix', onchange: (v) => { mk.prefix = v; } }),
        field({ label: t('f.movefrom'), value: mk.from, data: 'strip.from', min: 1, tip: t('tip.move'), onchange: (v) => { mk.from = v || 1; } }), field({ label: t('f.moveto'), value: mk.to, data: 'strip.to', min: 1, onchange: (v) => { mk.to = v || 1; } })),
      el('div', { className: 'ecp-row' },
        button(t('act.addterminals'), () => { for (let i = 0; i < Math.min(500, mk.n); i++) s.terminals.push({ num: '', label: '', type: mk.type, potential: '', jumper: false, wires: [] }); T.renumber(s, { start: mk.start, prefix: mk.prefix }); state.strips = T.cleanStrips({ strips: list }); changed(true); draw(); say(t('done.addterminals', { n: mk.n })); }, { icon: 'plus-square', data: 'addterminals' }),
        button(t('act.renumber'), () => { T.renumber(s, { start: mk.start, prefix: mk.prefix }); state.strips = T.cleanStrips({ strips: list }); changed(true); draw(); say(t('done.renumber')); }, { icon: 'sort-numeric-down', data: 'renumber' }),
        button(t('act.move'), () => { T.move(s, mk.from - 1, mk.to - 1); state.strips = T.cleanStrips({ strips: list }); changed(true); draw(); say(t('done.move', { from: mk.from, to: mk.to })); }, { icon: 'arrow-down-up', data: 'move' }),
        button(t('act.stripToRail'), () => {
          const dev = C.cleanDevice(T.stripDevice(T.cleanStrips({ strips: [s] }).strips[0])), cat = catalog();
          const K = cabinet(), had = K.items.filter((i) => i.device === dev.id);
          const r = Ly.autoPlace({ ...K, items: K.items.filter((i) => i.device !== dev.id) }, cat, [{ device: dev.id, tag: s.id }], { margin: 10 });
          if (r.unplaced.length) { say(t('err.striptorail', { w: f1(dev.w) }), true); return; }
          state.cabinet = r.cabinet; draw(); say(t('done.striptorail', { id: s.id, w: f1(dev.w), again: had.length ? 1 : 0 }));
        }, { icon: 'rulers', data: 'striptorail' })),
      out.strips, stripFiles());
  }
  function stripFiles() {
    const rowsOf = () => T.rows(state.strips);
    return el('div', { className: 'ecp-row' },
      button(t('act.savestrips'), () => { host.download(base() + '.strips.json', T.toText(state.strips), 'application/json'); say(t('done.savestrips')); }, { icon: 'download', data: 'savestrips' }),
      button(t('act.openstrips'), () => openFile('.json,application/json', (text) => { const r = T.readStrips(text); if (!r.ok) { say(t('err.file.' + r.error), true); return; } state.strips = r.strips; cur = 0; changed(true); draw(); say(t('done.openstrips', { n: r.strips.strips.length })); }), { icon: 'folder2-open', data: 'openstrips' }),
      button(t('act.openwires'), () => openFile('.csv,.txt,text/csv', (text) => {
        const lines = text.split(/\r?\n/).filter(Boolean), head = lines.shift().split(',').map((x) => x.trim().toLowerCase()), ix = (k) => head.indexOf(k);
        if (ix('wire') < 0 || ix('fromdev') < 0 || ix('todev') < 0) { say(t('err.wirescsv'), true); return; }
        const rows = lines.map((l) => l.split(',')).map((c) => ({ wire: c[ix('wire')], fromDev: c[ix('fromdev')], from: c[ix('from')], toDev: c[ix('todev')], to: c[ix('to')], mm2: c[ix('mm2')] }));
        const r = T.fromConnections(rows);
        state.strips = T.cleanStrips({ strips: [...state.strips.strips.filter((s) => !r.strips.some((x) => x.id === s.id)), ...r.strips] }); changed(true); draw(); say(t('done.openwires', { n: r.strips.length }));
      }), { icon: 'filetype-csv', data: 'openwires' }),
      button(t('act.stripcsv'), () => { host.download(t('file.stripcsv', { name: base() }), '﻿' + T.toCsv({ columns: [t('col.strip'), t('col.no'), t('col.label'), t('col.type'), t('col.potential'), t('col.sidea'), t('col.sideb'), t('col.jumper')], rows: rowsOf().map((r) => [r.strip, r.num, r.label, r.type, r.potential, r.a, r.b, r.jumper ? t('yes') : '']) }), 'text/csv'); say(t('done.stripcsv')); }, { icon: 'table', data: 'stripcsv' }),
      button(t('act.labels'), () => { host.download(base() + ' labels.csv', '﻿' + T.toCsv({ columns: [t('col.strip'), t('col.no'), t('col.label'), t('col.text')], rows: T.labels(state.strips).map((l) => [l.strip, l.num, l.label, l.text]) }), 'text/csv'); say(t('done.labels')); }, { icon: 'tags', data: 'labels' }));
  }

  // ------------------------------------------------------------------------------------------------ document sets
  let lastSet = null;
  function refreshDocs() {
    const p = project(), cat = catalog();
    const lang = p.languages.includes(state.lang) ? state.lang : 'en';
    lastSet = D.build(p, lang, { catalog: cat });
    const comp = D.completeness(p);
    out.docs.replaceChildren(
      el('p', { className: 'ecp-big', 'data-ecp-val': 'docset' }, t('out.docset', { lang: D.LANGS[lang], n: lastSet.documents.length })),
      table(comp.map((c) => [D.LANGS[c.lang], c.have + ' / ' + c.total, c.pct + ' %']), [t('col.language'), t('col.texts'), t('col.done')]),
      lastSet.missing.length ? note(t('out.missing', { n: lastSet.missing.length, list: lastSet.missing.map((m) => m.key).join(', ') }), 'warn') : el('p', { className: 'ecp-note ecp-ok', 'data-ecp-verdict': 'pass' }, icon('check-circle'), ' ', t('out.nomissing')),
      ...lastSet.documents.flatMap((d) => [el('h4', { 'data-ecp-doc': d.id }, d.title), d.rows.length ? table(d.rows.map((r) => r.map(String)), d.columns) : note(t('out.emptydoc'))]),
      note(t('docs.headings')));
    out.docs.setAttribute('data-ecp-lang', lang); out.docs.setAttribute('data-ecp-missing', String(lastSet.missing.length));
  }
  function docsFold(open) {
    const d = state.docs, langs = Object.keys(D.LANGS);
    const textRows = d.texts, cols = [{ key: 'key', label: t('col.key'), type: 'text', width: '4rem' }, ...d.languages.map((l) => ({ key: l, label: D.LANGS[l], type: 'text' }))];
    const pick = d.languages.map((l) => [l, D.LANGS[l]]);
    let docPick = 'terminals';
    return fold('docs', t('sec.docs'), open, note(t('docs.intro')),
      grid(field({ label: t('f.projname'), type: 'text', value: d.name, data: 'doc.name', onchange: (v) => { d.name = v; refreshDocs(); save(); } }), field({ label: t('f.number'), type: 'text', value: d.number, data: 'doc.number', onchange: (v) => { d.number = v; refreshDocs(); save(); } }),
        field({ label: t('f.revision'), type: 'text', value: d.revision, data: 'doc.rev', onchange: (v) => { d.revision = v; refreshDocs(); save(); } })),
      el('h4', {}, t('sec.languages')),
      el('div', { className: 'ecp-grid' }, langs.map((l) => field({ label: D.LANGS[l], type: 'check', value: d.languages.includes(l), data: 'lang.' + l, onchange: (v) => { if (l === 'en') { draw(); return; } d.languages = langs.filter((x) => x === 'en' || (x === l ? v : d.languages.includes(x))); if (!d.languages.includes(state.lang)) state.lang = 'en'; changed(true); draw(); } }))),
      el('h4', {}, t('sec.texts')), note(t('texts.intro')),
      rowsTable({ data: 'texts', rows: textRows, onchange: () => { changed(true); }, add: t('act.addtext'), removeLabel: t('act.remove'), max: 500, blank: () => ({ key: '', ...Object.fromEntries(langs.map((l) => [l, ''])) }), cols }),
      el('h4', {}, t('sec.wires')),
      rowsTable({ data: 'dwires', rows: d.wires, onchange: () => { changed(true); }, add: t('act.addwire'), removeLabel: t('act.remove'), max: 2000, blank: () => ({ id: 'W' + (d.wires.length + 1), from: '', to: '', color: '', mm2: '', len: '' }),
        cols: [{ key: 'id', label: t('col.wire'), type: 'text', width: '3rem' }, { key: 'from', label: t('col.from'), type: 'text' }, { key: 'to', label: t('col.to'), type: 'text' }, { key: 'color', label: t('col.color'), type: 'text', width: '3.6rem' }, { key: 'mm2', label: 'mm²', width: '3rem' }, { key: 'len', label: t('col.len'), width: '3.4rem' }] }),
      grid(field({ label: t('f.setlang'), type: 'select', value: state.lang, data: 'doc.lang', options: pick, onchange: (v) => { state.lang = v; refreshDocs(); save(); } }),
        field({ label: t('f.document'), type: 'select', value: docPick, data: 'doc.pick', options: ['terminals', 'devices', 'wires', 'bom', 'labels'].map((k) => [k, t('doc.' + k)]), onchange: (v) => { docPick = v; } })),
      out.docs,
      el('div', { className: 'ecp-row' },
        button(t('act.setmd'), () => { host.download(base() + ' ' + state.lang + '.md', D.toMarkdown(lastSet), 'text/markdown'); say(t('done.setmd', { lang: D.LANGS[state.lang] })); }, { icon: 'file-earmark-text', data: 'setmd' }),
        button(t('act.allmd'), () => { const p = project(), sets = D.allSets(p, { catalog: catalog() }); host.download(t('file.allmd', { name: base() }), sets.map((x) => D.toMarkdown(x)).join('\n\n---\n\n'), 'text/markdown'); say(t('done.allmd', { n: sets.length })); }, { icon: 'files', data: 'allmd' }),
        button(t('act.setcsv'), () => { const doc = lastSet.documents.find((x) => x.id === docPick) || lastSet.documents[0]; host.download(base() + ' ' + doc.id + ' ' + state.lang + '.csv', '﻿' + D.toCsv(doc), 'text/csv'); say(t('done.setcsv', { name: doc.title })); }, { icon: 'table', data: 'setcsv' }),
        button(t('act.saveproject'), () => { host.download(base() + '.docsets.json', D.toText(project()), 'application/json'); say(t('done.saveproject')); }, { icon: 'download', data: 'saveproject' }),
        button(t('act.openproject'), () => openFile('.json,application/json', (text) => { const r = D.readProject(text); if (!r.ok) { say(t('err.file.' + r.error), true); return; } const q = r.project;
          state.docs = { name: q.name, number: q.number, revision: q.revision, languages: q.languages, texts: Object.entries(q.texts).map(([key, v]) => ({ key, ...Object.fromEntries(langs.map((l) => [l, v[l] || ''])) })), wires: q.wires };
          if (q.strips.strips.length) state.strips = q.strips; draw(); say(t('done.openproject')); }), { icon: 'folder2-open', data: 'openproject' })));
  }

  const base = () => String(state.cabinet.name || state.docs.name || 'cabinet').replace(/[^\w.-]+/g, '-').slice(0, 60) || 'cabinet';
  /** After an edit: the checks and the pictures again, without redrawing the forms being typed in; `lists` also refreshes the pieces that depend on the strips / rails. */
  function changed(lists = false) {
    refreshCabinet(); refreshStrips(); refreshDocs(); refreshCatalog(); save();
    if (!lists) return;
    // the lists that offer the rails and the devices (a rail was added, a strip became a device) are filled again without redrawing the form being typed in
    const fill = (sel, opts) => { const v = sel.value; sel.replaceChildren(...opts.map(([val, lab]) => el('option', { value: val }, lab))); sel.value = opts.some(([val]) => val === v) ? v : opts[0][0]; };
    for (const sel of root.querySelectorAll('select')) {
      const k = sel.getAttribute('data-ecp-cell') || sel.getAttribute('data-ecp') || '';
      if (/^items:\d+:device$|^add\.device$/.test(k)) fill(sel, devOpts()); else if (/^items:\d+:rail$|^strip\.rail$/.test(k)) fill(sel, k === 'strip.rail' ? railOpts().map(([v, l]) => [v, v ? l : '–']) : railOpts());
    }
  }
  function draw() {
    untips(root);
    const was = new Set([...root.querySelectorAll('details[open]')].map((x) => x.getAttribute('data-ecp-sec')));
    const first = !root.querySelector('details');
    const isOpen = (id, d) => (first ? d : was.has(id));
    root.replaceChildren(el('div', { className: 'ecp', 'data-panelbuild': '' },
      note(t('notice'), 'warn'), ...(host.notes || []).map((n) => note(n)),
      cabinetFold(isOpen('cabinet', true)), catalogFold(isOpen('catalog', false)), stripsFold(isOpen('strips', false)), docsFold(isOpen('docs', false)),
      el('div', { className: 'ecp-row' },
        button(t('act.example'), () => { state = clean(exampleState(t)); cur = 0; draw(); say(t('done.example')); }, { icon: 'lightbulb', data: 'example' }),
        button(t('act.clear'), () => { state = clean({}); cur = 0; draw(); say(t('done.clear')); }, { icon: 'eraser', data: 'clear' })),
      status));
    refreshCabinet(); refreshStrips(); refreshDocs(); refreshCatalog(); save();
    tips(root);
  }
  draw();
  return {
    state: () => clean(state), checked: () => checked, docSets: () => D.allSets(project(), { catalog: catalog() }),
    set(next) { state = clean(next); cur = 0; draw(); return checked; },
    example() { state = clean(exampleState(t)); cur = 0; draw(); return checked; },
    unmount() { untips(root); root.replaceChildren(); },
  };
}
