/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel.js — the Harness in 3-D panel (0.12 EC.3.2), the same in every host. With ui.js the only file of lib/harness3d that touches a page.
 * (ui.js is copied in from lib/panelcheck by tools/panels/sync.mjs.)
 *
 * mountPanel(root, host) → { state(), set(state), routed(), unmount() }
 * host = { t(key, vars), storage: { get, set }, download(name, text, type), notes?: [text],
 *          readAssembly?: () → { bodies: [{ name, tris?, box }] } | Promise   the open model (PartCraft: the part's mesh),
 *          wires?: () → [{ id, from, to, gauge, od, mm, how }]   the host's wire list (CadCraft: the Harness add-on's),
 *          applyLengths?: ([{ id, mm }]) → count   lengths back into the host's wire list,
 *          show?: (groups, options, clips) → text   the routed paths and the clips in the host's 3-D view (PartCraft / ModelCraft display bodies),
 *          pickPoint?: ({ signal, prompt }) → Promise<{ at: [x, y, z], normal: [x, y, z] | null } | null>   one click on the model, in the panel's own
 *                  millimeters and axes; null = Esc, Enter or the signal (PartCraft and ModelCraft; without it points and clips are placed by numbers) }
 * Two folds: the harness routed through an assembly, and a vehicle or machine system with variants.
 */
import * as G from './geom.js';
import * as H from './harness.js';
import * as V from './variants.js';
import { KINDS, KIND_DEFAULTS, cleanKind, isFlat } from './kinds.js';
import { applyInline, freePlace, inlineCounts, pointAt } from './inline.js';
import { el, css, fold, field, grid, rowsTable, table, note, button, tips, untips, openFile, icon, sv } from './ui.js';

const f1 = (v) => (Number.isFinite(v) ? String(Math.round(v * 10) / 10) : '–');
const num = (v, d = '') => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? d : Number(v));

/** The English of the example's names (the panel passes its own `tr` to get them in the page's language: keys harness3d.ex.<name>). */
const EXAMPLE_EN = { project: 'Machine harness', floor: 'Floor', frame_wall: 'Frame wall', gearbox: 'Gearbox', system: 'Packaging machine', option_drive: 'Drive', option_lights: 'Lights', variant_base: 'Base', variant_plus: 'Plus', variant_dc: 'DC drive', psu: 'Power supply', fuse: 'Fuse 6 A', drive_ac: 'AC drive', drive_dc: 'DC drive', lights: 'Work lights' }; // i18n-ignore: the English source of the example's names; lang/en.json carries them as harness3d.ex.*
export function exampleState(tr) {
  const N = (k) => (typeof tr === 'function' ? tr('ex.' + k) : EXAMPLE_EN[k]);
  return clean({ name: N('project'),
    boxes: [{ name: N('floor'), x0: -200, y0: -200, z0: -20, x1: 600, y1: 400, z1: 0 }, { name: N('frame_wall'), x0: 200, y0: -200, z0: 0, x1: 215, y1: 400, z1: 300 }, { name: N('gearbox'), x0: 380, y0: 40, z0: 0, x1: 520, y1: 180, z1: 120 }],
    connectors: [{ id: 'X1', x: 20, y: 100, z: 150 }, { id: 'X2', x: 120, y: 300, z: 30 }, { id: 'M1', x: 450, y: 110, z: 121 }], wires: [{ id: 'W1', from: 'X1', to: 'M1', od: 2.5, mm2: '' }, { id: 'W2', from: 'X1', to: 'M1', od: 2.5, mm2: '' }, { id: 'W3', from: 'X1', to: 'M1', od: 2.5, mm2: '' }, { id: 'W4', from: 'X2', to: 'M1', od: '', mm2: 1.5 }],
    options: { clearance: 5, cell: 0, allow: 15, loop: 20, slack: 3, bendFactor: 1 }, view: { az: -35, el: 28 },
    system: V.toText(V.cleanSystem({ name: N('system'), options: [{ id: 'drive', name: N('option_drive'), choices: ['none', 'ac', 'dc'] }, { id: 'lights', name: N('option_lights'), choices: ['no', 'yes'] }],
      variants: [{ id: 'base', name: N('variant_base'), select: { drive: 'ac', lights: 'no' } }, { id: 'plus', name: N('variant_plus'), select: { drive: 'ac', lights: 'yes' } }, { id: 'dc', name: N('variant_dc'), select: { drive: 'dc', lights: 'yes' } }],
      components: [{ id: 'PSU', name: N('psu'), kind: 'source', amps: 10, weight: 0.9 }, { id: 'F1', name: N('fuse'), kind: 'fuse', amps: 6, weight: 0.01 }, { id: 'M1', name: N('drive_ac'), kind: 'load', amps: 4, via: 'F1', when: 'drive=ac', weight: 2.8 },
        { id: 'M2', name: N('drive_dc'), kind: 'load', amps: 4, via: 'F1', when: 'drive=dc', weight: 2.1 }, { id: 'L1', name: N('lights'), kind: 'load', amps: 1.5, via: 'F1', when: 'lights', weight: 0.4 }],
      wires: [{ id: 'W1', from: 'PSU', to: 'F1', mm2: 2.5, len: 600 }, { id: 'W2', from: 'F1', to: 'M1', mm2: 1.5, len: 1400, when: 'drive=ac' }, { id: 'W3', from: 'F1', to: 'M2', mm2: 1.5, len: 1300, when: 'drive=dc' }, { id: 'W4', from: 'F1', to: 'L1', mm2: 1, len: 900, when: 'lights' }] })) });
}
function clean(s) {
  const o = s && typeof s === 'object' ? s : {}, op = o.options && typeof o.options === 'object' ? o.options : {};
  const rows = (v, max, fn) => (Array.isArray(v) ? v.slice(0, max).filter((x) => x && typeof x === 'object').map(fn) : []);
  const t = (v, n = 40) => (typeof v === 'string' ? v.slice(0, n) : '');
  return { name: t(o.name, 120),
    boxes: rows(o.boxes, 500, (b) => ({ name: t(b.name), x0: num(b.x0), y0: num(b.y0), z0: num(b.z0), x1: num(b.x1), y1: num(b.y1), z1: num(b.z1) })),
    connectors: rows(o.connectors, 2000, (c) => ({ id: t(c.id, 30), x: num(c.x), y: num(c.y), z: num(c.z) })),
    wires: rows(o.wires, 5000, (w) => ({ id: t(w.id, 30), from: t(w.from, 30), to: t(w.to, 30), od: num(w.od), mm2: num(w.mm2) })),
    options: { clearance: num(op.clearance, 2), cell: num(op.cell, 0), allow: num(op.allow, 15), loop: num(op.loop, 0), slack: num(op.slack, 3), bendFactor: num(op.bendFactor, 4) },
    via: rows(o.via, 500, (v) => ({ id: t(v.id, 20), bundle: t(v.bundle, 70), x: num(v.x), y: num(v.y), z: num(v.z), size: num(v.size), face: ['+x', '-x', '+y', '-y', '+z', '-z'].includes(v.face) ? v.face : '', box: num(v.box), nx: num(v.nx), ny: num(v.ny), nz: num(v.nz) })),
    // route kinds (0.15): only hoses, ribbons and strips are kept, so a harness of bundles is stored as it was
    routes: rows(o.routes, 2000, (r) => ({ bundle: t(r.bundle, 70), ...cleanKind(r) })).filter((r) => r.kind !== 'bundle' && r.bundle.includes('|')),
    // splices and inline devices, and the undo steps of these and of the points and clips (kept with the state, so Undo still works after a reload)
    inline: rows(o.inline, 500, (i) => ({ id: t(i.id, 20), kind: i.kind === 'device' ? 'device' : 'splice', name: t(i.name, 60), bundle: t(i.bundle, 70), distance: Math.max(0, num(i.distance, 0)),
      wires: (Array.isArray(i.wires) ? i.wires : []).filter((w) => typeof w === 'string').slice(0, i.kind === 'device' ? 1 : 500), length: i.kind === 'device' ? Math.max(0, Math.round(num(i.length, 0))) : 0 })),
    hist: (Array.isArray(o.hist) ? o.hist : []).filter((h) => typeof h === 'string' && h.length < 4e5).slice(-30),
    view: { az: num(o.view && o.view.az, -35), el: num(o.view && o.view.el, 28) }, system: typeof o.system === 'string' ? o.system.slice(0, 2e6) : '' };
}

export function mountPanel(root, host) {
  const t = (k, v) => host.t('harness3d.' + k, v);
  css();
  let state; try { state = clean(host.storage.get('state')); } catch { state = clean({}); }
  const save = () => { try { host.storage.set('state', state); } catch { /* storage is a convenience */ } };
  const status = el('p', { className: 'ecp-note', role: 'status', 'data-ecp-status': '' });
  const say = (text, bad = false) => { status.textContent = text || ''; status.className = 'ecp-note' + (bad ? ' ecp-err' : ''); };
  let lined = null;   // the routed result with the wires cut at their splices and devices
  const out = { kinds: el('div', { 'data-ecp-out': 'kinds' }), route: el('div', { 'data-ecp-out': 'route' }), pic: el('div', { 'data-ecp-out': 'pic' }), sys: el('div', { 'data-ecp-out': 'system' }) };
  let assembly = [];            // boxes made from a read model (kept in memory only: a model can be large)
  let assemblyName = '';
  let result = null;
  let sys = V.cleanSystem(safeJson(state.system));
  let pickA = '', pickB = '';
  function safeJson(s) { try { return JSON.parse(s); } catch { return {}; } }
  const keepSys = () => { sys = V.cleanSystem(sys); state.system = V.toText(sys); save(); };

  const boxesNow = () => [...assembly, ...state.boxes.filter((b) => [b.x0, b.y0, b.z0, b.x1, b.y1, b.z1].every((v) => v !== '')).map((b) => ({ x0: Math.min(b.x0, b.x1), x1: Math.max(b.x0, b.x1), y0: Math.min(b.y0, b.y1), y1: Math.max(b.y0, b.y1), z0: Math.min(b.z0, b.z1), z1: Math.max(b.z0, b.z1) }))];
  const optionsNow = () => ({ ...state.options });
  // points and clips (0.14 MW.507): state.via rows → bundles for the engine. A bundle is named 'from|to'; its points run from `from` to `to`.
  const FACE = { '+x': [1, 0, 0], '-x': [-1, 0, 0], '+y': [0, 1, 0], '-y': [0, -1, 0], '+z': [0, 0, 1], '-z': [0, 0, -1] };
  const viaOk = (v) => v.x !== '' && v.y !== '' && v.z !== '';
  // a clip's way out of its face: one of the six box faces, or the clicked face's own direction
  const normalOf = (v) => FACE[v.face] || (v.nx !== '' && v.ny !== '' && v.nz !== '' && v.nx !== undefined && Math.hypot(v.nx, v.ny, v.nz) > 1e-9 ? [v.nx, v.ny, v.nz] : null);
  function bundlesNow() {
    const m = new Map();
    for (const v of state.via) {
      if (!viaOk(v) || !v.bundle.includes('|')) continue;
      const [from, to] = v.bundle.split('|');
      if (!m.has(v.bundle)) m.set(v.bundle, { from, to, via: [] });
      const n = v.size ? normalOf(v) : null;
      m.get(v.bundle).via.push({ id: v.id, at: [v.x, v.y, v.z], ...(n ? { clip: { size: v.size, normal: n } } : {}) });
    }
    for (const r of state.routes) {
      const [from, to] = r.bundle.split('|'), key = m.has(to + '|' + from) ? to + '|' + from : r.bundle;
      if (!m.has(key)) m.set(key, { from, to, via: [] });
      Object.assign(m.get(key), cleanKind(r));
    }
    return [...m.values()];
  }
  // route kinds (0.15): one choice per route (the wires between two connectors), with the sizes that kind has
  const kindEntry = (bundle) => { const [a, b] = bundle.split('|'); return state.routes.find((r) => r.bundle === bundle || r.bundle === b + '|' + a); };
  function setKind(bundle, next) {
    const have = kindEntry(bundle), i = have ? state.routes.indexOf(have) : -1, clean1 = cleanKind(next);
    if (clean1.kind === 'bundle') { if (i >= 0) state.routes.splice(i, 1); } else if (i >= 0) state.routes[i] = { bundle: have.bundle, ...clean1 }; else state.routes.push({ bundle, ...clean1 });
    result = null; save(); showKinds(); showRoute(); tips(out.kinds);
  }
  function showKinds() {
    untips(out.kinds);
    const bo = bundleOpts();
    out.kinds.replaceChildren(...(bo.length ? bo.map(([bundle, label], i) => {
      const cur = kindEntry(bundle) || { kind: 'bundle' };
      const size = (key, name, tipKey) => field({ label: t(name), unit: 'mm', value: cur[key], min: 0, tip: tipKey ? t(tipKey) : '', data: 'rk.' + i + '.' + key, onchange: (v) => setKind(bundle, { ...cur, [key]: v }) });
      return el('div', { 'data-ecp-route': bundle }, grid(
        field({ label: label, type: 'select', value: cur.kind, options: KINDS.map((k) => [k, t('rkind.' + k)]), data: 'rk.' + i + '.kind', onchange: (v) => setKind(bundle, { kind: v }) }),
        ...(cur.kind === 'hose' ? [size('od', 'f.hoseod'), size('radius', 'f.minradius', 'tip.minradius')] : isFlat(cur.kind) ? [size('width', 'f.width'), size('thickness', 'f.thickness'), size('radius', 'f.minradius', 'tip.minradius')] : [])));
    }) : [note(t('kinds.none'))]));
  }
  const sizeText = (g) => (isFlat(g.kind) ? f1(g.width) + ' × ' + String(Math.round(g.thickness * 100) / 100) : f1(g.od));
  const snap = () => { state.hist.push(JSON.stringify({ via: state.via, inline: state.inline })); while (state.hist.length > 30 || state.hist.join('').length > 4e5) state.hist.shift(); };
  function undo() {
    const s = state.hist.pop(); if (s === undefined) { say(t('err.noundo'), true); return; }
    const was = JSON.stringify(state.via), back = safeJson(s), next = clean({ via: back.via, inline: back.inline });
    state.via = next.via; state.inline = next.inline;
    const moved = JSON.stringify(state.via) !== was, had = moved && !!result;
    if (moved) result = null;   // a splice or a device moves no path
    save(); draw(); if (had) doRoute(); say(t('done.undo'));
  }
  const viaChanged = () => { const had = !!result; result = null; save(); draw(); if (had) doRoute(); };
  const bundleOpts = () => { const seen = new Set(), out = []; for (const w of state.wires) { if (!w.from || !w.to || w.from === w.to) continue; const k = w.from + '|' + w.to, k2 = w.to + '|' + w.from; if (seen.has(k) || seen.has(k2)) continue; seen.add(k); out.push([k, w.from + ' → ' + w.to]); } return out; };
  const newId = (p) => { let n = state.via.length + 1; while (state.via.some((v) => v.id === p + n)) n++; return p + n; };
  const viaPick = { bundle: '', box: 0, face: '+z', size: 10 };
  const faceCenter = (b, f) => { const c = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2], k = 'xyz'.indexOf(f[1]), r = c.slice(); r[k] = f[0] === '+' ? [b.x1, b.y1, b.z1][k] : [b.x0, b.y0, b.z0][k]; return r; };
  function addPoint() {
    const bo = bundleOpts(); const bundle = viaPick.bundle && bo.some((x) => x[0] === viaPick.bundle) ? viaPick.bundle : (bo[0] || [''])[0];
    if (!bundle) { say(t('err.novia'), true); return; }
    const [f, to] = bundle.split('|'), c = state.connectors, A = c.find((x) => x.id === f), B = c.find((x) => x.id === to), bx = boxesNow();
    let p = [0, 0, 0];
    if (A && B && A.x !== '' && B.x !== '') { p = [(A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2]; if (bx.length) p[2] = Math.max(p[2], ...bx.map((b) => b.z1)) + 10; }
    snap(); state.via.push({ id: newId('P'), bundle, x: Math.round(p[0]), y: Math.round(p[1]), z: Math.round(p[2]), size: '', face: '', box: '' });
    viaChanged(); say(t('done.addpoint'));
  }
  function addClip() {
    const bo = bundleOpts(), bundle = viaPick.bundle && bo.some((x) => x[0] === viaPick.bundle) ? viaPick.bundle : (bo[0] || [''])[0], bx = boxesNow(), b = bx[viaPick.box];
    if (!bundle) { say(t('err.novia'), true); return; }
    if (!b) { say(t('err.noface'), true); return; }
    const p = faceCenter(b, viaPick.face);
    snap(); state.via.push({ id: newId('C'), bundle, x: Math.round(p[0] * 100) / 100, y: Math.round(p[1] * 100) / 100, z: Math.round(p[2] * 100) / 100, size: viaPick.size, face: viaPick.face, box: viaPick.box });
    viaChanged(); say(t('done.addclip', { size: viaPick.size }));
  }
  // ---- clicking on the model: host.pickPoint answers one click; points and clips are taken one after another until Esc, Enter or Stop
  let picking = null;
  const stopPicking = () => { const p = picking; picking = null; p?.abort(); };
  const r2 = (v) => Math.round(v * 100) / 100;
  /** Half the thickness of the bundle named 'from|to', as the route will see it. */
  function bundleRadius(bundle) {
    const kind = kindEntry(bundle);
    if (kind) return (isFlat(kind.kind) ? cleanKind(kind).thickness : cleanKind(kind).od) / 2;
    const ods = state.wires.filter((w) => w.id && w.from && w.to && samePair(w.from + '|' + w.to, bundle)).map((w) => (w.od > 0 ? w.od : H.OD_BY_MM2[w.mm2] || 0)).filter((d) => d > 0);
    return H.bundleOd(ods) / 2;
  }
  /** Where a new clip goes in its bundle's order: between the two stops it lengthens the way least. → an index into state.via */
  function placeInOrder(bundle, p) {
    const own = state.via.filter((v) => v.bundle === bundle && viaOk(v)), [from, to] = bundle.split('|');
    const end = (id) => { const c = state.connectors.find((x) => x.id === id); return c && c.x !== '' && c.y !== '' && c.z !== '' ? [c.x, c.y, c.z] : null; };
    const A = end(from), B = end(to);
    if (!own.length || !A || !B) return state.via.length;
    const nodes = [A, ...own.map((v) => [v.x, v.y, v.z]), B], d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    let best = 0, cost = Infinity;
    for (let i = 0; i + 1 < nodes.length; i++) { const c = d(nodes[i], p) + d(p, nodes[i + 1]) - d(nodes[i], nodes[i + 1]); if (c < cost - 1e-9) { cost = c; best = i; } }
    return best < own.length ? state.via.indexOf(own[best]) : state.via.indexOf(own[own.length - 1]) + 1;
  }
  /** One click made into a point (stood off the face by the bundle's half thickness and the clearance) or a clip (on the face). false = the click would not do. */
  function takeClick(kind, hit, bundle, moving) {
    const at = hit && Array.isArray(hit.at) && hit.at.every(Number.isFinite) ? hit.at : null;
    if (!at) return false;
    const len = hit.normal ? Math.hypot(...hit.normal) : 0, n = len > 1e-9 ? hit.normal.map((x) => x / len) : null;
    if (kind === 'clip' && !n) { say(t('err.clickface'), true); return false; }
    const off = kind === 'point' && n ? bundleRadius(bundle) + (Number(state.options.clearance) || 0) + 0.1 : 0;
    const p = at.map((c, i) => r2(c + (off ? n[i] * off : 0)));
    const axis = kind === 'clip' ? Object.keys(FACE).find((f) => FACE[f].reduce((s, c, i) => s + c * n[i], 0) > 0.999) || '' : '';
    const own = kind === 'clip' && !axis;
    const data = { x: p[0], y: p[1], z: p[2], face: axis, box: '', nx: own ? n[0] : '', ny: own ? n[1] : '', nz: own ? n[2] : '' };
    snap();
    if (moving) Object.assign(moving, data);
    else {
      const row = { id: newId(kind === 'clip' ? 'C' : 'P'), bundle, size: kind === 'clip' ? viaPick.size : '', ...data };
      state.via.splice(kind === 'clip' ? placeInOrder(bundle, p) : state.via.length, 0, row);
    }
    return true;
  }
  async function clickLoop(kind, moveId = '') {
    stopPicking();
    const bo = bundleOpts(), bundle = viaPick.bundle && bo.some((x) => x[0] === viaPick.bundle) ? viaPick.bundle : (bo[0] || [''])[0];
    if (!moveId && !bundle) { say(t('err.novia'), true); return; }
    const ctl = picking = new AbortController();
    const prompt = moveId ? t('pick.move', { id: moveId }) : t(kind === 'clip' ? 'pick.clip' : 'pick.point', { size: viaPick.size });
    let n = 0;
    draw(); say(prompt);
    try {
      for (;;) {
        const hit = await host.pickPoint({ signal: ctl.signal, prompt });
        if (!hit || ctl.signal.aborted || picking !== ctl) break;
        const moving = moveId ? state.via.find((v) => v.id === moveId) : null;
        if (moveId && !moving) break;
        if (!takeClick(kind, hit, moving ? moving.bundle : bundle, moving)) continue;
        n++; result = null; save(); draw();
        if (state.wires.length && state.connectors.some((c) => c.x !== '')) await doRoute();
        if (moveId) break;
        say(prompt);
      }
    } catch (err) { if (picking === ctl) picking = null; draw(); say(String((err && err.message) || err), true); return; }
    if (picking !== ctl && picking !== null) return;   // another round of clicking took over
    picking = null; draw(); say(t('done.pick', { n }));
  }
  function viaFold(open) {
    const bo = bundleOpts(), bx = boxesNow();
    if (!viaPick.bundle && bo.length) viaPick.bundle = bo[0][0];
    const rowsEl = state.via.map((v, i) => el('div', { className: 'ecp-row', 'data-ecp-via': v.id },
      el('strong', {}, (v.size ? t('via.clip', { size: v.size }) : t('via.point')) + ' ' + v.id + ' · ' + v.bundle.replace('|', ' → ')),
      ...['x', 'y', 'z'].map((k) => field({ label: k, value: v[k], data: 'via.' + i + '.' + k, onchange: (val) => { snap(); v[k] = val; viaChanged(); } })),
      v.size ? field({ label: t('f.clipsize'), type: 'select', value: String(v.size), options: H.CLIP_SIZES.map((s) => [String(s), s + ' mm']), data: 'via.' + i + '.size', onchange: (val) => { snap(); v.size = Number(val); viaChanged(); } }) : null,
      host.pickPoint ? button(t('act.move'), () => clickLoop(v.size ? 'clip' : 'point', v.id), { icon: 'arrows-move', data: 'via.move' }) : null,
      button('↑', () => { if (i > 0) { snap(); [state.via[i - 1], state.via[i]] = [state.via[i], state.via[i - 1]]; viaChanged(); } }, { data: 'via.up' }),
      button('↓', () => { if (i + 1 < state.via.length) { snap(); [state.via[i + 1], state.via[i]] = [state.via[i], state.via[i + 1]]; viaChanged(); } }, { data: 'via.down' }),
      button(t('act.remove'), () => { snap(); state.via.splice(i, 1); viaChanged(); }, { icon: 'trash', data: 'via.remove' })));
    return fold('via', t('sec.via'), open, note(t('via.intro')),
      grid(field({ label: t('f.viabundle'), type: 'select', value: viaPick.bundle, options: bo.length ? bo : [['', '–']], data: 'via.bundle', onchange: (v) => { viaPick.bundle = v; } }),
        field({ label: t('f.clipbox'), type: 'select', value: String(viaPick.box), options: bx.length ? bx.map((b, i) => [String(i), '#' + (i + 1)]) : [['0', '–']], data: 'via.box', onchange: (v) => { viaPick.box = Number(v); } }),
        field({ label: t('f.clipface'), type: 'select', value: viaPick.face, options: Object.keys(FACE).map((f) => [f, f]), data: 'via.face', onchange: (v) => { viaPick.face = v; } }),
        field({ label: t('f.clipsize'), type: 'select', value: String(viaPick.size), options: H.CLIP_SIZES.map((s) => [String(s), s + ' mm']), data: 'via.csize', onchange: (v) => { viaPick.size = Number(v); } })),
      host.pickPoint ? el('div', { className: 'ecp-row' }, button(t('act.clickpoints'), () => clickLoop('point'), { icon: 'cursor', data: 'clickpoints' }), button(t('act.clickclips'), () => clickLoop('clip'), { icon: 'hand-index', data: 'clickclips' }),
        picking ? button(t('act.stoppick'), () => { stopPicking(); draw(); }, { icon: 'x-circle', data: 'stoppick' }) : null) : null,
      el('div', { className: 'ecp-row' }, button(t('act.addpoint'), addPoint, { icon: 'geo-alt', data: 'addpoint' }), button(t('act.addclip'), addClip, { icon: 'paperclip', data: 'addclip' }),
        button(t('act.undo'), undo, { icon: 'arrow-counterclockwise', data: 'via.undo' })),
      ...rowsEl, note(t(host.pickPoint ? 'via.pickhelp' : 'via.nopick')));
  }
  /** The clips as the view and the picture draw them: where on the face, which way it faces, which way the bundle runs through, and the size. */
  function clipsNow() {
    const out = [];
    for (const v of state.via) {
      const n = v.size && viaOk(v) ? normalOf(v) : null;
      if (!n) continue;
      const g = groupOn(v.bundle), l = Math.hypot(...n) || 1, at = [v.x, v.y, v.z];
      let along = null;
      if (g) {
        const saddle = at.map((c, i) => c + (n[i] / l) * (g.od / 2 + 1.5));
        let near = Infinity;
        for (let i = 0; i + 1 < g.points.length; i++) {
          const a = g.points[i], d = g.points[i + 1].map((x, k) => x - a[k]), L = Math.hypot(...d);
          if (L < 1e-9) continue;
          const f = Math.max(0, Math.min(1, d.reduce((q, x, k) => q + x * (saddle[k] - a[k]), 0) / (L * L))), off = Math.hypot(...a.map((x, k) => x + d[k] * f - saddle[k]));
          if (off < near - 1e-9) { near = off; along = d; }
        }
      }
      out.push({ id: v.id, at, normal: n, along, size: v.size });
    }
    return out;
  }
  function partsList() {
    const clips = H.clipCounts(bundlesNow()).map((r) => ({ name: t('parts.clipname', { size: r.size }), count: r.count, text: t('parts.clip', { size: r.size, n: r.count }) }));
    const items = inlineCounts(state.inline, state.wires).map((r) => ({ name: r.name, count: r.count, text: t('parts.' + r.kind, { name: r.name, n: r.count }) }));
    const rows = [...clips, ...items];
    return { rows, text: rows.map((r) => r.text).join('; ') };
  }

  // ------------------------------------------------------------------------------------------------ splices and inline devices
  const samePair = (a, b) => a.split('|').sort().join('|') === b.split('|').sort().join('|');
  const wiresOn = (bundle) => state.wires.filter((w) => w.id && w.from && w.to && samePair(w.from + '|' + w.to, bundle)).map((w) => w.id);
  const groupOn = (bundle) => (result ? result.groups.find((g) => g.ok && samePair(g.key, bundle)) : null);
  /** The slider's end: the routed length, or before routing the straight line between the two connectors. */
  function spanOf(bundle) {
    const g = groupOn(bundle); if (g) return g.length;
    const [a, b] = bundle.split('|').map((id) => state.connectors.find((c) => c.id === id && c.x !== '' && c.y !== '' && c.z !== ''));
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) : 0;
  }
  const inPick = { bundle: '' };
  function addItem(kind) {
    const bo = bundleOpts(), bundle = inPick.bundle && bo.some((x) => x[0] === inPick.bundle) ? inPick.bundle : (bo[0] || [''])[0];
    if (!bundle) { say(t('err.noinline'), true); return; }
    const on = wiresOn(bundle), has = (w) => state.inline.some((i) => i.kind === 'device' && i.wires.includes(w));
    const wires = kind === 'device' ? [on.find((w) => !has(w)) || on[0]] : on;
    let n = 1; const p = kind === 'device' ? 'D' : 'S'; while (state.inline.some((i) => i.id === p + n)) n++;
    const name = t('inline.' + kind + 'name', { n });
    const span = spanOf(bundle), distance = freePlace(span, state.inline, bundle, wires);
    snap(); state.inline.push({ id: p + n, kind, name, bundle, distance, wires, length: kind === 'device' ? 30 : 0 });
    save(); draw(); say(t('done.add' + kind, { name }));
  }
  function inlineFold(open) {
    const bo = bundleOpts();
    if (!bo.some((x) => x[0] === inPick.bundle)) inPick.bundle = bo.length ? bo[0][0] : '';
    const change = (fn) => { snap(); fn(); save(); draw(); };
    const item = (it, i) => {
      const span = Math.round(spanOf(it.bundle) * 10) / 10, on = wiresOn(it.bundle);
      const slider = el('input', { type: 'range', min: 0, max: span, step: 1, 'data-ecp': 'in.' + i + '.slide', 'aria-label': t('f.distance') });
      slider.value = String(Math.min(it.distance, span));
      const number = field({ label: t('f.distance'), unit: 'mm', value: it.distance, min: 0, tip: t('tip.distance', { from: it.bundle.split('|')[0] }), data: 'in.' + i + '.distance', onchange: (v) => change(() => { it.distance = Math.max(0, Math.min(v === '' ? 0 : v, span)); }) });
      let before = false;   // one undo step for a whole drag
      slider.oninput = () => { if (!before) { snap(); before = true; } it.distance = Number(slider.value); number.querySelector('input').value = slider.value; showRoute(); };
      slider.onchange = () => { slider.oninput(); before = false; save(); };
      return el('div', { 'data-ecp-inline': it.id },
        el('div', { className: 'ecp-row' }, el('strong', {}, t('inline.' + it.kind) + ' ' + it.id + ' · ' + it.bundle.replace('|', ' → ')),
          button(t('act.remove'), () => change(() => { state.inline.splice(state.inline.indexOf(it), 1); }), { icon: 'trash', data: 'in.remove' })),
        grid(field({ label: t('col.name'), type: 'text', value: it.name, data: 'in.' + i + '.name', onchange: (v) => change(() => { it.name = v.trim().slice(0, 60) || it.name; }) }),
          number,
          it.kind === 'device' ? field({ label: t('f.wire'), type: 'select', value: it.wires[0] || '', options: on.map((w) => [w, w]), data: 'in.' + i + '.wire', onchange: (v) => change(() => { it.wires = [v]; }) }) : null,
          it.kind === 'device' ? field({ label: t('f.devlength'), unit: 'mm', value: it.length, min: 0, data: 'in.' + i + '.length', onchange: (v) => change(() => { it.length = Math.max(0, Math.round(v === '' ? 0 : v)); }) }) : null),
        slider,
        it.kind === 'splice' ? el('div', { className: 'ecp-row' }, el('span', {}, t('col.wires') + ':'), ...on.map((w) => {
          const box = el('input', { type: 'checkbox', 'data-ecp': 'in.' + i + '.w.' + w });
          box.checked = it.wires.includes(w);
          box.onchange = () => change(() => { it.wires = on.filter((x) => (x === w ? box.checked : it.wires.includes(x))); });
          return el('label', { className: 'ecp-check' }, box, w);
        })) : null);
    };
    return fold('inline', t('sec.inline'), open, note(t('inline.intro')),
      grid(field({ label: t('f.viabundle'), type: 'select', value: inPick.bundle, options: bo.length ? bo : [['', '–']], data: 'in.bundle', onchange: (v) => { inPick.bundle = v; } })),
      el('div', { className: 'ecp-row' }, button(t('act.addsplice'), () => addItem('splice'), { icon: 'bezier', data: 'addsplice' }), button(t('act.adddevice'), () => addItem('device'), { icon: 'lightning-charge', data: 'adddevice' }),
        button(t('act.undo'), undo, { icon: 'arrow-counterclockwise', data: 'in.undo' })),
      ...state.inline.map(item));
  }

  // ------------------------------------------------------------------------------------------------ the picture (a wireframe you can turn)
  function picture() {
    const boxes = boxesNow(), v = state.view, a = (v.az * Math.PI) / 180, e = (v.el * Math.PI) / 180;
    const P = (p) => { const x1 = Math.cos(a) * p[0] + Math.sin(a) * p[2], z1 = -Math.sin(a) * p[0] + Math.cos(a) * p[2]; return [x1, Math.cos(e) * p[1] - Math.sin(e) * z1]; };
    const segs = [], paths = [], bands = [], hoses = [];
    for (const b of boxes.slice(0, 400)) {
      const c = (i) => [i & 1 ? b.x1 : b.x0, i & 2 ? b.y1 : b.y0, i & 4 ? b.z1 : b.z0];
      for (let i = 0; i < 8; i++) for (const bit of [1, 2, 4]) if (!(i & bit)) segs.push([P(c(i)), P(c(i | bit))]);
    }
    if (result) for (const g of result.groups) if (g.ok && g.points.length > 1) {
      if (g.frames) g.frames.forEach((f, i) => { const c = (p, s) => P(p.map((v, k) => v + (s * f.w[k] * g.width) / 2)); bands.push({ g, pts: [c(g.points[i], -1), c(g.points[i], 1), c(g.points[i + 1], 1), c(g.points[i + 1], -1)] }); });
      else if (g.kind === 'hose') hoses.push({ g, pts: g.points.map(P) });
      else paths.push(g.points.map(P));
    }
    const marks = ((lined && lined.markers) || []).map((m) => {
      const g = result.groups.find((x) => x.key === m.bundle), at = (s) => { let along = 0, best = 0, near = Infinity; for (let i = 0; i + 1 < g.points.length; i++) { const a = g.points[i], b = g.points[i + 1], v = b.map((x, k) => x - a[k]), L = Math.hypot(...v); if (!L) continue; const f = Math.max(0, Math.min(1, v.reduce((q, x, k) => q + x * (m.point[k] - a[k]), 0) / (L * L))), off = Math.hypot(...a.map((x, k) => x + v[k] * f - m.point[k])); if (off < near) { near = off; best = along + f * L; } along += L; } return P(pointAt(g.points, best + s).point); };
      return { m, c: P(m.point), body: m.kind === 'device' && m.length ? [at(-m.length / 2), at(0), at(m.length / 2)] : null };
    });
    const saddles = clipsNow().map((c) => { const m = H.clipMesh(c.at, c.normal, c.along, c.size), V3 = (i) => P([m.positions[3 * i], m.positions[3 * i + 1], m.positions[3 * i + 2]]); return { c, tris: Array.from({ length: m.indices.length / 3 }, (_, i) => [0, 1, 2].map((k) => V3(m.indices[3 * i + k]))) }; });
    const dots = state.via.filter((v) => !v.size && viaOk(v)).map((v) => ({ v, at: P([v.x, v.y, v.z]) }));
    for (const c of state.connectors) if (c.x !== '' && c.y !== '' && c.z !== '') paths.push([P([c.x, c.y, c.z]), P([c.x, c.y, c.z])]);
    const pts = [...segs.flat(), ...paths.flat(), ...bands.flatMap((b) => b.pts), ...hoses.flatMap((h) => h.pts), ...saddles.flatMap((x) => x.tris.flat()), ...dots.map((d) => d.at)];
    if (!pts.length) return note(t('pic.empty'));
    const x0 = Math.min(...pts.map((p) => p[0])), x1 = Math.max(...pts.map((p) => p[0])), y0 = Math.min(...pts.map((p) => p[1])), y1 = Math.max(...pts.map((p) => p[1]));
    const w = x1 - x0 || 1, h = y1 - y0 || 1, pad = Math.max(w, h) * 0.05, sw = Math.max(w, h) / 600;
    const g = sv('svg', { viewBox: `${x0 - pad} ${-y1 - pad} ${w + 2 * pad} ${h + 2 * pad}`, class: 'ecp-pic', role: 'img', 'aria-label': t('pic.label'), 'data-ecp-paths': String(paths.length + hoses.length + new Set(bands.map((b) => b.g)).size) });
    for (const [p, q] of segs) g.append(sv('line', { x1: p[0], y1: -p[1], x2: q[0], y2: -q[1], stroke: '#7b8794', 'stroke-width': sw }));
    const xy = (pl) => pl.map((p) => p[0].toFixed(3) + ',' + (-p[1]).toFixed(3)).join(' ');
    for (const b of bands) g.append(sv('polygon', { points: xy(b.pts), fill: '#c2410c', 'fill-opacity': 0.55, stroke: '#7c2d12', 'stroke-width': sw, 'stroke-linejoin': 'round', 'data-ecp-band': b.g.kind, 'data-ecp-width': b.g.width }));
    for (const h of hoses) g.append(sv('polyline', { points: xy(h.pts), fill: 'none', stroke: '#1f2937', 'stroke-width': h.g.od, 'stroke-opacity': 0.8, 'stroke-linejoin': 'round', 'data-ecp-hose': h.g.od }));   // the drawing's units are mm
    for (const pl of paths) {
      if (pl.length === 2 && pl[0][0] === pl[1][0] && pl[0][1] === pl[1][1]) g.append(sv('circle', { cx: pl[0][0], cy: -pl[0][1], r: sw * 3.5, fill: '#1f6fd0' }));
      else g.append(sv('polyline', { points: pl.map((p) => p[0].toFixed(2) + ',' + (-p[1]).toFixed(2)).join(' '), fill: 'none', stroke: '#c2410c', 'stroke-width': sw * 2.4, 'stroke-linejoin': 'round' }));
    }
    for (const { c, tris } of saddles) g.append(sv('path', { d: tris.map((tr) => 'M' + tr.map((p) => p[0].toFixed(3) + ' ' + (-p[1]).toFixed(3)).join('L') + 'Z').join(''), fill: '#475569', 'fill-opacity': 0.5, stroke: '#1e293b', 'stroke-width': sw * 0.5, 'data-ecp-saddle': c.id }));
    for (const { v, at } of dots) g.append(sv('circle', { cx: at[0], cy: -at[1], r: sw * 4, fill: '#7d4bc2', 'data-ecp-point': v.id }));
    for (const { m, c, body } of marks) {   // a splice is a diamond; a device is its own length along the bundle with a box at its place
      const r = sw * 6, x = c[0], y = -c[1], tag = { 'data-ecp-marker': m.id, 'data-x': x.toFixed(2), 'data-y': y.toFixed(2), stroke: '#111', 'stroke-width': sw };
      if (body) g.append(sv('polyline', { points: xy(body), fill: 'none', stroke: '#15803d', 'stroke-width': sw * 6, 'data-ecp-device': m.length }));
      g.append(m.kind === 'device' ? sv('rect', { x: x - r, y: y - r * 0.7, width: 2 * r, height: 1.4 * r, fill: '#22c55e', ...tag }) : sv('path', { d: `M${x - r} ${y}L${x} ${y - r}L${x + r} ${y}L${x} ${y + r}Z`, fill: '#facc15', ...tag }));
      g.append(sv('text', { x: x + r * 1.3, y: y - r, 'font-size': sw * 14, fill: '#111' }, m.name));
    }
    return g;
  }

  function showRoute() {
    showKinds(); tips(out.kinds);
    lined = applyInline(result, state.inline, state.wires);
    const r = lined;
    if (!r) { out.route.replaceChildren(note(t('route.none'))); out.pic.replaceChildren(picture()); return; }
    const total = r.wires.reduce((s, w) => s + (w.mm || 0), 0);
    out.route.replaceChildren(
      el('p', { className: 'ecp-big', 'data-ecp-val': 'total' }, t('out.total', { n: r.wires.filter((w) => w.mm !== null).length, m: (total / 1000).toFixed(2) })),
      ...r.problems.map((p) => note(t('prob.' + p.code, { ...p, wires: (p.wires || []).join(', '), ...(p.kind ? { kind: t('rkind.' + p.kind) } : {}) }), p.code === 'widened' ? '' : ['bend', 'od', 'tight', 'edgewise', 'bandhit'].includes(p.code) ? 'warn' : 'err')),
      ...(r.inlineProblems || []).map((p) => note(t('prob.inline' + p.code, p), 'warn')),
      partsList().rows.length ? el('p', { 'data-ecp-val': 'parts' }, t('parts.title') + ' ' + partsList().text) : null,
      el('h4', {}, t('out.bundles')),
      table(r.groups.map((g) => [g.from + ' - ' + g.to, String((g.wires || []).length), g.ok ? f1(g.length) : '–', sizeText(g), g.ok ? String(g.bends.length) : '–', g.ok ? (g.bends.every((b) => b.ok) && !(g.sideways || []).length ? t('yes') : t('no')) : '–']), [t('col.bundle'), t('col.wires'), t('col.routed'), t('col.od'), t('col.bends'), t('col.bendok')]),
      el('h4', {}, t('out.kinds')),
      el('div', { 'data-ecp-val': 'kinds' }, table(H.routesByKind(r).map((g) => [t('rkind.' + g.kind), g.from + ' - ' + g.to, sizeText(g), f1(g.length), String(Math.round(g.cut))]), [t('col.kind'), t('col.route'), t('col.size'), t('col.routed'), t('col.cut')])),
      el('h4', {}, t('out.wires')),
      el('div', { 'data-ecp-val': 'wires' }, table(r.wires.flatMap((w) => [[w.id, w.group.replace('|', ' - '), w.base === null ? '–' : f1(w.base), w.mm === null ? '–' : String(Math.round(w.mm))],
        ...(w.pieces || []).map((p, i) => ({ cls: 'ecp-piece', cells: [w.id + '.' + (i + 1), p.from + ' → ' + p.to, '', String(p.mm)] }))]), [t('col.id'), t('col.bundle'), t('col.routed'), t('col.length')])),
      note(t('route.note', { slack: r.options.slack, allow: r.options.allow, loop: r.options.loop })));
    for (const n of [...out.route.childNodes]) if (n.nodeType === 3) n.remove();   // a missing part must not print as text
    for (const td of out.route.querySelectorAll('[data-ecp-val="kinds"] td:nth-child(3)')) td.style.minWidth = '0';   // the size is short
    out.route.setAttribute('data-ecp-routed', String(r.wires.filter((w) => w.mm !== null).length));
    out.pic.replaceChildren(picture());
  }
  async function doRoute() {
    const cs = state.connectors.filter((c) => c.id && c.x !== '' && c.y !== '' && c.z !== '').map((c) => ({ id: c.id, p: [c.x, c.y, c.z] }));
    const ws = state.wires.filter((w) => w.id && w.from && w.to).map((w) => ({ id: w.id, from: w.from, to: w.to, od: w.od === '' ? 0 : w.od, mm2: w.mm2 === '' ? undefined : w.mm2 }));
    if (!cs.length || !ws.length) { say(t('err.nothing'), true); return; }
    const t0 = Date.now();
    result = H.routeHarness({ obstacles: boxesNow(), connectors: cs, wires: ws, bundles: bundlesNow(), options: optionsNow() });
    showRoute();
    const n = result.wires.filter((w) => w.mm !== null).length;
    say(t('done.route', { n, groups: result.groups.length, ms: Date.now() - t0 }), result.problems.some((p) => p.code === 'noroute' || p.code === 'connector'));
  }
  const rowsFromResult = () => lined.wires.filter((w) => w.mm !== null).map((w) => ({ id: w.id, mm: w.mm }));

  // ------------------------------------------------------------------------------------------------ fold 1
  function routeFold(open) {
    const o = state.options, cell = { v: 0 };
    return fold('route', t('sec.route'), open, note(t('route.intro')),
      grid(field({ label: t('f.name'), type: 'text', value: state.name, data: 'h.name', wide: true, onchange: (v) => { state.name = v; save(); } })),
      el('h4', {}, t('sec.assembly')),
      note(assembly.length ? t('assembly.have', { n: assembly.length, name: assemblyName }) : t('assembly.none')),
      grid(field({ label: t('f.cell'), unit: 'mm', value: cell.v, data: 'h.readcell', tip: t('tip.cell'), min: 0, onchange: (v) => { cell.v = v === '' ? 0 : v; } })),
      el('div', { className: 'ecp-row' },
        host.readAssembly ? button(t('act.readopen'), async () => { try { const a = await host.readAssembly(); const n = loadBodies(a.bodies, cell.v, a.name || t('assembly.open')); say(t('done.read', { n, name: assemblyName })); } catch (err) { say(String((err && err.message) || err), true); } }, { icon: 'box-arrow-in-down', data: 'readopen' }) : null,
        button(t('act.openmodel'), () => openFile('.obj,.stl,model/stl,text/plain', (text, name) => { try { const a = /\.stl$/i.test(name) ? G.readStl(text) : G.readObj(text); if (!a.bodies.length) { say(t('err.nobodies'), true); return; } const n = loadBodies(a.bodies, cell.v, name); say(t('done.read', { n, name })); } catch (err) { say(String((err && err.message) || err), true); } }), { icon: 'folder2-open', data: 'openmodel' }),
        button(t('act.clearassembly'), () => { assembly = []; assemblyName = ''; result = null; draw(); say(t('done.clearassembly')); }, { icon: 'eraser', data: 'clearassembly' })),
      el('h4', {}, t('sec.boxes')), note(t('boxes.intro')),
      rowsTable({ data: 'boxes', rows: state.boxes, onchange: () => { result = null; showRoute(); save(); }, add: t('act.addbox'), removeLabel: t('act.remove'), max: 500, blank: () => ({ name: '', x0: 0, y0: 0, z0: 0, x1: 100, y1: 100, z1: 100 }),
        cols: [{ key: 'name', label: t('col.name'), type: 'text', width: '4rem' }, ...['x0', 'y0', 'z0', 'x1', 'y1', 'z1'].map((k) => ({ key: k, label: k, width: '3rem' }))] }),
      el('h4', {}, t('sec.connectors')),
      rowsTable({ data: 'conns', rows: state.connectors, onchange: () => { result = null; showRoute(); save(); }, add: t('act.addconnector'), removeLabel: t('act.remove'), max: 2000, blank: () => ({ id: 'X' + (state.connectors.length + 1), x: 0, y: 0, z: 0 }),
        cols: [{ key: 'id', label: t('col.id'), type: 'text', width: '4rem' }, { key: 'x', label: 'x', width: '4rem' }, { key: 'y', label: 'y', width: '4rem' }, { key: 'z', label: 'z', width: '4rem' }] }),
      el('h4', {}, t('sec.wires')),
      rowsTable({ data: 'wires', rows: state.wires, onchange: () => { result = null; showRoute(); save(); }, add: t('act.addwire'), removeLabel: t('act.remove'), max: 5000, blank: () => ({ id: 'W' + (state.wires.length + 1), from: '', to: '', od: '', mm2: '' }),
        cols: [{ key: 'id', label: t('col.id'), type: 'text', width: '3.4rem' }, { key: 'from', label: t('col.from'), type: 'text', width: '4rem' }, { key: 'to', label: t('col.to'), type: 'text', width: '4rem' }, { key: 'od', label: t('col.odmm'), tip: t('tip.od'), width: '3.4rem' }, { key: 'mm2', label: 'mm²', tip: t('tip.mm2'), width: '3.2rem' }] }),
      el('div', { className: 'ecp-row' },
        host.wires ? button(t('act.readwires'), () => {
          let rows; try { rows = host.wires(); } catch (err) { say(String((err && err.message) || err), true); return; }
          if (!rows.length) { say(t('err.nowires'), true); return; }
          state.wires = rows.filter((r) => r.fromDev && r.toDev).map((r) => ({ id: String(r.id || ''), from: r.fromDev, to: r.toDev, od: num(r.od), mm2: '' }));
          const have = new Set(state.connectors.map((c) => c.id));
          for (const w of state.wires) for (const id of [w.from, w.to]) if (!have.has(id)) { have.add(id); state.connectors.push({ id, x: '', y: '', z: '' }); }
          result = null; draw(); say(t('done.readwires', { n: state.wires.length, c: state.connectors.filter((c) => c.x === '').length }));
        }, { icon: 'diagram-3', data: 'readwires' }) : null,
        button(t('act.openwirescsv'), () => openFile('.csv,.txt,text/csv', (text) => {
          const lines = text.split(/\r?\n/).filter(Boolean), head = lines.shift().split(',').map((x) => x.trim().toLowerCase()), ix = (k) => head.indexOf(k);
          if (ix('id') < 0 || ix('from') < 0 || ix('to') < 0) { say(t('err.wirescsv'), true); return; }
          state.wires = lines.map((l) => l.split(',')).map((c) => ({ id: (c[ix('id')] || '').trim(), from: (c[ix('from')] || '').trim(), to: (c[ix('to')] || '').trim(), od: num(c[ix('od')]), mm2: num(c[ix('mm2')]) }));
          const have = new Set(state.connectors.map((c) => c.id));
          for (const w of state.wires) for (const id of [w.from, w.to]) if (id && !have.has(id)) { have.add(id); state.connectors.push({ id, x: '', y: '', z: '' }); }
          result = null; draw(); say(t('done.openwirescsv', { n: state.wires.length }));
        }), { icon: 'filetype-csv', data: 'openwirescsv' })),
      el('h4', {}, t('sec.kinds')), note(t('kinds.intro')), out.kinds,
      el('h4', {}, t('sec.options')),
      grid(field({ label: t('f.clearance'), unit: 'mm', value: o.clearance, data: 'o.clearance', tip: t('tip.clearance'), min: 0, onchange: (v) => { o.clearance = v === '' ? 0 : v; save(); } }),
        field({ label: t('f.routecell'), unit: 'mm', value: o.cell, data: 'o.cell', tip: t('tip.routecell'), min: 0, onchange: (v) => { o.cell = v === '' ? 0 : v; save(); } }),
        field({ label: t('f.allow'), unit: 'mm', value: o.allow, data: 'o.allow', tip: t('tip.allow'), min: 0, onchange: (v) => { o.allow = v === '' ? 0 : v; save(); } }),
        field({ label: t('f.loop'), unit: 'mm', value: o.loop, data: 'o.loop', onchange: (v) => { o.loop = v === '' ? 0 : v; save(); } }),
        field({ label: t('f.slack'), unit: '%', value: o.slack, data: 'o.slack', tip: t('tip.slack'), min: 0, onchange: (v) => { o.slack = v === '' ? 0 : v; save(); } }),
        field({ label: t('f.bend'), value: o.bendFactor, data: 'o.bend', tip: t('tip.bend'), min: 0, onchange: (v) => { o.bendFactor = v === '' ? 0 : v; save(); } })),
      el('div', { className: 'ecp-row' }, button(t('act.route'), doRoute, { icon: 'bezier2', data: 'route' })),
      grid(field({ label: t('f.az'), unit: '°', value: state.view.az, data: 'v.az', onchange: (v) => { state.view.az = v === '' ? 0 : v; out.pic.replaceChildren(picture()); save(); } }), field({ label: t('f.el'), unit: '°', value: state.view.el, data: 'v.el', onchange: (v) => { state.view.el = v === '' ? 0 : v; out.pic.replaceChildren(picture()); save(); } })),
      out.pic, out.route,
      el('div', { className: 'ecp-row' },
        button(t('act.kindcsv'), () => {
          if (!result) { say(t('route.none'), true); return; }
          const rows = H.routesByKind(result).map((g) => [t('rkind.' + g.kind), g.from + ' - ' + g.to, sizeText(g), g.radius ?? '', f1(g.length), Math.round(g.cut)]);
          host.download(base() + ' routes.csv', '\ufeff' + [[t('col.kind'), t('col.route'), t('col.size'), t('col.radius'), t('col.routed'), t('col.cut')], ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n', 'text/csv'); say(t('done.kindcsv'));   // i18n-ignore: file name suffix of the download
        }, { icon: 'table', data: 'kindcsv' }),
        button(t('act.savelengths'), () => { if (!result) { say(t('route.none'), true); return; } host.download(base() + '.lengths.json', H.lengthsFile(lined, state.name), 'application/json'); say(t('done.savelengths')); }, { icon: 'download', data: 'savelengths' }),
        button(t('act.partscsv'), () => { const rows = partsList().rows; if (!rows.length) { say(t('err.noclips'), true); return; } host.download(base() + ' parts.csv', '\ufeff' + [[t('col.part'), t('col.count')], ...rows.map((r) => [r.name, r.count])].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n', 'text/csv'); say(t('done.partscsv')); }, { icon: 'table', data: 'partscsv' }),
        button(t('act.wirecsv'), () => {
          if (!result) { say(t('route.none'), true); return; }
          const own = (w) => state.wires.find((x) => x.id === w.id) || {};
          // a cut wire is listed as its pieces, each with its own ends and length
          const rows = lined.wires.flatMap((w) => (w.pieces ? w.pieces.map((p, i) => ({ id: w.id + '.' + (i + 1), from: p.from, to: p.to, mm: p.mm, how: '3d', group: w.group })) : [{ id: w.id, from: own(w).from, to: own(w).to, mm: w.mm, how: w.mm === null ? '' : '3d', group: w.group }]));
          const L = H.wireListRows(rows, (k) => t('col.' + k));
          const kindOf = new Map(result.groups.filter((g) => g.kind).map((g) => [g.key, t('rkind.' + g.kind)]));
          if (kindOf.size) { L.columns.push(t('col.kind')); L.rows.forEach((r, i) => r.push(kindOf.get(rows[i].group) || t('rkind.bundle'))); }
          host.download(base() + ' wire list.csv', '﻿' + [L.columns, ...L.rows].map((r) => r.map((c) => { let s = String(c); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n') + '\r\n', 'text/csv'); say(t('done.wirecsv'));   // i18n-ignore: file name suffix of the download
        }, { icon: 'table', data: 'wirecsv' }),
        host.applyLengths ? button(t('act.apply'), () => { if (!result) { say(t('route.none'), true); return; } let n = 0; try { n = host.applyLengths(rowsFromResult()); } catch (err) { say(String((err && err.message) || err), true); return; } say(n ? t('done.apply', { n }) : t('done.apply.none'), !n); }, { icon: 'arrow-return-left', data: 'apply' }) : null,
        host.show ? button(t('act.show'), async () => { if (!result) { say(t('route.none'), true); return; } try { say(await host.show(result.groups.filter((g) => g.ok), state.options, clipsNow())); } catch (err) { say(String((err && err.message) || err), true); } }, { icon: 'box', data: 'show' }) : null));
  }
  function loadBodies(bodies, cell, name) {
    const list = [];
    for (const b of bodies) {
      if (cell > 0 && b.tris && b.tris.length) list.push(...G.meshBoxes(b.tris, cell)); else if (b.box) list.push(b.box);
      if (list.length > 20000) throw new Error(t('err.toomany'));
    }
    assembly = list; assemblyName = name; result = null; draw();
    return list.length;
  }

  // ------------------------------------------------------------------------------------------------ fold 2: variants
  function showSystem() {
    const bad = V.validate(sys);
    const v = sys.variants.find((x) => x.id === pickA) || sys.variants[0];
    if (!v) { out.sys.replaceChildren(note(t('sys.none')), ...bad.map((b) => note(t('val.' + b.code, b), 'err'))); return; }
    const r = V.resolve(sys, v.id, { fuseLimit: 1 }), cmp = pickB && pickB !== v.id ? V.compare(sys, v.id, pickB) : null;
    const M = V.matrix(sys);
    out.sys.replaceChildren(
      ...bad.map((b) => note(t('val.' + b.code, b), 'err')),
      el('p', { className: 'ecp-big', 'data-ecp-val': 'variant' }, t('out.variant', { name: v.name || v.id, comps: r.components.length, wires: r.wires.length })),
      table([[t('out.copper'), r.copperKg.toFixed(3) + ' kg'], [t('out.wirelength'), (r.wireMm / 1000).toFixed(2) + ' m'], [t('out.weight'), r.weight.toFixed(2) + ' kg'], [t('out.load'), r.loads.total.toFixed(2) + ' A / ' + r.loads.supply.toFixed(2) + ' A'], [t('out.unlengthed'), String(r.unlengthed.length)]], [t('rep.item'), t('rep.value')]),
      r.problems.length ? null : el('p', { className: 'ecp-note ecp-ok', 'data-ecp-verdict': 'pass' }, icon('check-circle'), ' ', t('out.noproblems')),
      ...r.problems.map((p) => note(t('sysprob.' + p.code, p), 'err')),
      cmp ? el('div', {}, el('h4', {}, t('out.compare', { a: v.name || v.id, b: (sys.variants.find((x) => x.id === pickB) || {}).name || pickB })),
        table([...cmp.onlyA.map((x) => [t('only.a'), x.type, x.id]), ...cmp.onlyB.map((x) => [t('only.b'), x.type, x.id])], [t('col.where'), t('col.kind'), t('col.id')])) : null,
      el('h4', {}, t('out.matrix')),
      table(M.rows.map((r) => r.map(String)), M.columns.map((c, i) => (i < 3 ? t('col.' + ['kind', 'id', 'name'][i]) : c))));
    out.sys.setAttribute('data-ecp-comps', String(r.components.length)); out.sys.setAttribute('data-ecp-sysproblems', String(r.problems.length + bad.length));
  }
  function systemFold(open) {
    const optRows = sys.options.map((o) => ({ id: o.id, name: o.name, choices: o.choices.join(', ') }));
    const optBack = () => { sys.options = optRows.map((r) => ({ id: r.id, name: r.name, choices: String(r.choices).split(',').map((x) => x.trim()).filter(Boolean) })); keepSys(); showSystem(); };
    const varRows = sys.variants.map((v) => ({ id: v.id, name: v.name, select: Object.entries(v.select).map(([k, c]) => k + '=' + c).join('; ') }));
    const varBack = () => { sys.variants = varRows.map((r) => ({ id: r.id, name: r.name, select: Object.fromEntries(String(r.select).split(/[;,]/).map((x) => x.split('=').map((y) => y.trim())).filter((p) => p[0] && p[1])) })); keepSys(); draw(); };
    const compRows = sys.components.map((c) => ({ ...c }));
    const compBack = () => { sys.components = compRows.map((r) => ({ ...r })); keepSys(); showSystem(); };
    const wireRows = sys.wires.map((w) => ({ ...w }));
    const wireBack = () => { sys.wires = wireRows.map((r) => ({ ...r })); keepSys(); showSystem(); };
    const vopts = sys.variants.map((v) => [v.id, v.name || v.id]);
    if (!pickA || !sys.variants.some((x) => x.id === pickA)) pickA = vopts.length ? vopts[0][0] : '';
    return fold('system', t('sec.system'), open, note(t('system.intro')),
      grid(field({ label: t('f.sysname'), type: 'text', value: sys.name, data: 's.name', wide: true, onchange: (v) => { sys.name = v; keepSys(); } })),
      el('h4', {}, t('sec.sysoptions')),
      rowsTable({ data: 'sopts', rows: optRows, onchange: optBack, add: t('act.addoption'), removeLabel: t('act.remove'), max: 100, blank: () => ({ id: 'opt' + (optRows.length + 1), name: '', choices: 'no, yes' }), cols: [{ key: 'id', label: t('col.id'), type: 'text', width: '4rem' }, { key: 'name', label: t('col.name'), type: 'text' }, { key: 'choices', label: t('col.choices'), tip: t('tip.choices'), type: 'text' }] }),   // i18n-ignore: default option choices written as typed tokens
      el('h4', {}, t('sec.variants')),
      rowsTable({ data: 'svars', rows: varRows, onchange: varBack, add: t('act.addvariant'), removeLabel: t('act.remove'), max: 500, blank: () => ({ id: 'v' + (varRows.length + 1), name: '', select: '' }), cols: [{ key: 'id', label: t('col.id'), type: 'text', width: '3.4rem' }, { key: 'name', label: t('col.name'), type: 'text' }, { key: 'select', label: t('col.select'), tip: t('tip.select'), type: 'text' }] }),
      el('h4', {}, t('sec.components')),
      rowsTable({ data: 'scomps', rows: compRows, onchange: compBack, add: t('act.addcomponent'), removeLabel: t('act.remove'), max: 5000, blank: () => ({ id: 'C' + (compRows.length + 1), name: '', kind: 'load', when: '', amps: '', via: '', weight: '', part: '' }),
        cols: [{ key: 'id', label: t('col.id'), type: 'text', width: '3rem' }, { key: 'name', label: t('col.name'), type: 'text' }, { key: 'kind', label: t('col.kind'), type: 'select', options: ['source', 'load', 'fuse', 'ecu', 'connector', 'other'].map((k) => [k, t('kind.' + k)]) }, { key: 'when', label: t('col.when'), tip: t('tip.when'), type: 'text' }, { key: 'amps', label: 'A', width: '2.8rem' }, { key: 'via', label: t('col.via'), tip: t('tip.via'), type: 'text', width: '3rem' }, { key: 'weight', label: 'kg', width: '2.8rem' }] }),
      el('h4', {}, t('sec.syswires')),
      rowsTable({ data: 'swires', rows: wireRows, onchange: wireBack, add: t('act.addwire'), removeLabel: t('act.remove'), max: 20000, blank: () => ({ id: 'W' + (wireRows.length + 1), from: '', to: '', mm2: '', len: '', color: '', when: '' }),
        cols: [{ key: 'id', label: t('col.id'), type: 'text', width: '3rem' }, { key: 'from', label: t('col.from'), type: 'text', width: '3rem' }, { key: 'to', label: t('col.to'), type: 'text', width: '3rem' }, { key: 'mm2', label: 'mm²', width: '2.8rem' }, { key: 'len', label: t('col.lenmm'), width: '3.4rem' }, { key: 'when', label: t('col.when'), type: 'text' }] }),
      el('div', { className: 'ecp-row' },
        button(t('act.uselengths'), () => { if (!result) { say(t('route.none'), true); return; } const m = new Map(lined.wires.filter((w) => w.mm !== null).map((w) => [w.id, w.mm])); let n = 0; for (const w of sys.wires) if (m.has(w.id)) { w.len = Math.round(m.get(w.id)); n++; } keepSys(); draw(); say(n ? t('done.uselengths', { n }) : t('done.uselengths.none'), !n); }, { icon: 'rulers', data: 'uselengths' })),
      grid(field({ label: t('f.variant'), type: 'select', value: pickA, data: 's.pick', options: vopts, onchange: (v) => { pickA = v; showSystem(); } }), field({ label: t('f.compare'), type: 'select', value: pickB, data: 's.compare', options: [['', '–'], ...vopts], onchange: (v) => { pickB = v; showSystem(); } })),
      out.sys,
      el('div', { className: 'ecp-row' },
        button(t('act.savesystem'), () => { host.download(base() + '.variants.json', V.toText(sys), 'application/json'); say(t('done.savesystem')); }, { icon: 'download', data: 'savesystem' }),
        button(t('act.opensystem'), () => openFile('.json,application/json', (text) => { const r = V.readSystem(text); if (!r.ok) { say(t('err.file.' + r.error), true); return; } sys = r.system; keepSys(); pickA = ''; pickB = ''; draw(); say(t('done.opensystem')); }), { icon: 'folder2-open', data: 'opensystem' }),
        button(t('act.matrixcsv'), () => { const M = V.matrix(sys), head = M.columns.map((c, i) => (i < 3 ? t('col.' + ['kind', 'id', 'name'][i]) : c)); host.download(base() + ' variants.csv', '﻿' + [head, ...M.rows].map((r) => r.map((c) => { let s = String(c); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n') + '\r\n', 'text/csv'); say(t('done.matrixcsv')); }, { icon: 'table', data: 'matrixcsv' })));
  }

  const csvCell = (c) => { let s = String(c); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const base = () => String(state.name || sys.name || 'harness').replace(/[^\w.-]+/g, '-').slice(0, 60) || 'harness';
  function draw() {
    untips(root);
    const was = new Set([...root.querySelectorAll('details[open]')].map((x) => x.getAttribute('data-ecp-sec')));
    const first = !root.querySelector('details');
    const isOpen = (id, d) => (first ? d : was.has(id));
    root.replaceChildren(el('div', { className: 'ecp', 'data-harness3d': '' },
      note(t('notice'), 'warn'), ...(host.notes || []).map((n) => note(n)),
      routeFold(isOpen('route', true)), viaFold(isOpen('via', false)), inlineFold(isOpen('inline', false)), systemFold(isOpen('system', false)),
      el('div', { className: 'ecp-row' },
        button(t('act.example'), () => { state = clean(exampleState((k) => t(k))); assembly = []; assemblyName = ''; result = null; sys = V.cleanSystem(safeJson(state.system)); pickA = ''; pickB = ''; draw(); say(t('done.example')); }, { icon: 'lightbulb', data: 'example' }),
        button(t('act.clear'), () => { state = clean({}); assembly = []; assemblyName = ''; result = null; sys = V.cleanSystem({}); pickA = ''; pickB = ''; draw(); say(t('done.clear')); }, { icon: 'eraser', data: 'clear' })),
      status));
    showRoute(); showSystem(); save();
    tips(root);
  }
  draw();
  return {
    state: () => clean(state), routed: () => lined, system: () => sys,
    set(next) { state = clean(next); sys = V.cleanSystem(safeJson(state.system)); result = null; draw(); return result; },
    route: doRoute,
    unmount() { stopPicking(); untips(root); root.replaceChildren(); },
  };
}
