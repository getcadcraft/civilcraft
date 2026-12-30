/* SPDX-License-Identifier: Apache-2.0 */
/**
 * point-create-ui.js — the Create points panel (MW.485). The arithmetic is point-create.js (bin/test-civilcraft-pointcreate.mjs); this is the panel,
 * the preview on the plan and the Accept button.
 *
 *   createPointCreate(ctx) → { command(c) → handled, isOn(), updateTools(), overlay(c2d, toScreen, C), open(), close() }
 *   ctx = { root, el, project: () => Project, units, say, ground(x, y) → z | null, groundBox() → { minX, minY, maxX, maxY } | null, select(number), redraw(), planEl, relayout, refocus, updateTools }
 *
 * Command `create-points` (typed CREATEPOINTS, a switch). Panel `[data-cp-panel]`: Way `[data-cp-way]` (bearing and distance · angle turned · two
 * bearings · two distances · bearing and distance to a point · station and offset · every interval · between two points · bearing and distance on the earth (MW.1161) ·
 * slope to the ground (MW.1161)), the boxes of that way
 * (`[data-cp-f="<name>"]`), Elevation `[data-cp-z]` (a number, a slope as 2.5%, or empty = the profile, else the ground, else none), Answer
 * `[data-cp-answer]` (two distances and a bearing against a distance have two answers: both are drawn, you choose), Description `[data-cp-d]`,
 * `[data-cp-where]` (the points, as they will be numbered), Accept `[data-cp-accept]` (ONE undo step). A point is "5" (a number in the table) or
 * "x, y" (easting, northing). A slope in percent is taken over the horizontal distance from the first point. Nothing is placed until Accept.
 */
import { t } from './i18n.js';
import { fixed, formatStation, unitOf, readLength, bearing, readCommas } from './units.js';
import { frame, crsProblem, METRES_PER } from './crs.js';
import { floatPanel } from './float-panel.js';
import { parseBearing, parseAngle } from './parcels.js';
import * as SO from './station-offset.js';
import * as PC from './point-create.js';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);

export function createPointCreate(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  const U = () => ctx.units();
  let dlg = null, fp = null, off = null, heard = null, wayIn, zIn, dIn, ansIn, where, acceptBtn, fieldsBox, preview = null;
  const inputs = {};

  const WAYS = {
    bd: ['from', 'brg', 'dist'],
    turn: ['from', 'back', 'angle', 'side', 'dist'],
    bb: ['p1', 'brg1', 'p2', 'brg2'],
    dd: ['p1', 'dist1', 'p2', 'dist2'],
    bdist: ['p1', 'brg1', 'p2', 'dist2'],
    so: ['al', 'sta', 'off'],
    iv: ['al', 'sta1', 'sta2', 'step', 'off'],
    bt: ['p1', 'p2', 'count', 'spacing'],
    geo: ['from', 'az', 'dist'],   // MW.1161: on the earth
    daylight: ['from', 'brg', 'slope', 'updown'],   // MW.1161: a slope to the existing ground
  };
  const RAD = Math.PI / 180;

  /** MW.1161: bearing and true distance on the ellipsoid of the file's system. → { error } or { x, y, notes } */
  function onEarth(from, theta, d) {
    const crs = P().state.crs;
    if (!crs) return { error: t('cp.err.geo.nocrs') };
    const problem = crsProblem(crs, U());
    if (problem) return { error: problem };
    const ell = PC.ellipsoidOf(crs.proj4), per = METRES_PER[crs.unit];
    if (!ell) return { error: t('cp.err.geo.ellipsoid') };
    let lon, lat, q, back, f;
    try {
      f = frame(crs);
      [lon, lat] = f.toLonLat(from.x, from.y);
    } catch { return { error: t('cp.err.geo.far') }; }
    const az = (((90 - theta / RAD) % 360) + 360) % 360;
    q = PC.geodeticDirect(lat, lon, az, d * per, ell);
    if (!q.ok) return { error: t('cp.err.geo.far') };
    try { back = f.fromLonLat(q.lon, q.lat); } catch { return { error: t('cp.err.geo.far') }; }
    if (!fin(back[0]) || !fin(back[1])) return { error: t('cp.err.geo.far') };
    const [x, y] = back;
    const g1 = f.toGrid(from.x, from.y), g2 = f.toGrid(x, y), gx = g2[0] - g1[0], gy = g2[1] - g1[1];
    const u = unitOf(U()).short;
    const notes = [
      t('cp.geo.earth', { d: fixed(d, 3) + ' ' + u, b: bearing(theta) }),
      t('cp.geo.grid', { d: fixed(Math.hypot(gx, gy), 3) + ' ' + u, b: Math.hypot(gx, gy) > 0 ? bearing(Math.atan2(gy, gx)) : t('cp.noz') }),
      t('cp.geo.lonlat', { lon: fixed(q.lon, 8), lat: fixed(q.lat, 8) }),
    ];
    return { x, y, notes };
  }

  /** MW.1161: from a point, along a slope, to where it first meets the existing ground. → { error } or { row, notes } */
  function toGround(from, theta, v, typedZ) {
    const b = ctx.groundBox?.();
    if (!b) return { error: t('cp.err.day.noground') };
    const start = { x: from.x, y: from.y, z: typedZ ?? from.z };
    if (!fin(start.z)) return { error: t('cp.err.day.noz') };
    const slope = PC.slopeRatio(v('slope'));
    if (slope === null) return { error: t('cp.err.day.slope') };
    const max = Math.max(...[[b.minX, b.minY], [b.minX, b.maxY], [b.maxX, b.minY], [b.maxX, b.maxY]].map(([x, y]) => Math.hypot(x - start.x, y - start.y))) + 1;
    const per = METRES_PER[P().state.crs?.unit] || METRES_PER[U()] || 1;
    const r = PC.slopeToGround(start, theta, slope, v('updown'), (x, y) => ctx.ground?.(x, y) ?? null, { max, onTol: PC.ON_GROUND / per });
    const u = unitOf(U()).short;
    if (!r.ok) return { error: t('cp.err.day.' + (['noz', 'flat', 'off', 'on', 'edge'].includes(r.why) ? r.why : 'noground'), { d: fixed(r.run ?? 0, 2) + ' ' + u }) };
    return { row: { x: r.x, y: r.y, z: r.z }, notes: [t(r.up ? 'cp.day.up' : 'cp.day.down', { run: fixed(r.run, 3) + ' ' + u, rise: fixed(Math.abs(r.rise), 3) + ' ' + u })] };
  }

  function readPoint(text) {
    const s = String(text ?? '').trim();
    if (!s) return null;
    const m = /^([+-]?[\d.]+)\s*[, ]\s*([+-]?[\d.]+)$/.exec(s);
    if (m) { const x = Number(m[1]), y = Number(m[2]); return fin(x) && fin(y) ? { x, y, z: null } : null; }
    const T = P().pointTable, i = T.indexOfName(s);
    if (i < 0) return null;
    const p = T.get(i);
    return fin(p.x) && fin(p.y) ? { x: p.x, y: p.y, z: fin(p.z) ? p.z : null } : null;
  }
  const dist = (s) => { const r = readLength(String(s ?? ''), U()); return r.ok && r.value >= 0 ? r.value : null; };
  const alOf = (id) => { const a = (P().state.alignments || []).find((x) => x.id === id); const al = a && P().alignment(a); return al?.ok ? { a, al } : null; };

  /** What the boxes make: { rows: [{x, y, z, sta?}] (every candidate), pick: [indexes to place] } or { error }. */
  function compute() {
    const way = wayIn.value, v = (k) => inputs[k]?.value ?? '';
    const bad = (why) => ({ error: t('cp.err.' + why) });
    const pt = (k) => readPoint(v(k));
    const zText = zIn.value.trim();
    let z = null, pct = null;
    if (/%$/.test(zText)) { pct = Number(readCommas(zText.slice(0, -1))); if (!fin(pct)) return bad('z'); }
    else if (zText !== '') { z = Number(readCommas(zText)); if (!fin(z)) return bad('z'); }
    const withZ = (r, from, run) => ({ ...r, z: pct !== null ? PC.slopeZ(from?.z, run, pct) : z });
    const ground = (r) => (r.z !== null && r.z !== undefined ? r : { ...r, z: (() => { const g = ctx.ground?.(r.x, r.y); return fin(g) ? g : null; })() });
    if (pct !== null && !['bd', 'turn', 'geo'].includes(way)) return way === 'daylight' ? { error: t('cp.err.day.startz') } : bad('slope');
    let rows = [], pick = [0], notes = [];
    if (way === 'geo') {
      const from = pt('from'); if (!from) return bad('from');
      const d = dist(v('dist')); if (d === null) return bad('dist');
      const th = parseBearing(v('az')); if (th === null) return bad('brg');
      const r = onEarth(from, th, d); if (r.error) return r;
      rows = [withZ({ x: r.x, y: r.y }, from, d)]; notes = r.notes;
    } else if (way === 'daylight') {
      const from = pt('from'); if (!from) return bad('from');
      const th = parseBearing(v('brg')); if (th === null) return bad('brg');
      const r = toGround(from, th, v, z); if (r.error) return r;
      rows = [r.row]; notes = r.notes;
    } else
    if (way === 'bd' || way === 'turn') {
      const from = pt('from'); if (!from) return bad('from');
      const d = dist(v('dist')); if (d === null) return bad('dist');
      let th;
      if (way === 'bd') { const b = parseBearing(v('brg')); if (b === null) return bad('brg'); th = b; }
      else {
        const back = pt('back'); if (!back) return bad('back');
        const ang = parseAngle(v('angle')); if (ang === null || ang > 360) return bad('angle');
        const bt = Math.atan2(back.y - from.y, back.x - from.x);
        if (Math.hypot(back.x - from.x, back.y - from.y) < PC.PARALLEL) return bad('same');
        th = PC.turned(bt, ang, v('side') === 'left' ? 'left' : 'right');
      }
      rows = [withZ(PC.polar(from, th, d), from, d)];
    } else if (way === 'bb') {
      const p1 = pt('p1'), p2 = pt('p2'), b1 = parseBearing(v('brg1')), b2 = parseBearing(v('brg2'));
      if (!p1 || !p2) return bad('from'); if (b1 === null || b2 === null) return bad('brg');
      const r = PC.bearingBearing(p1, b1, p2, b2); if (!r.ok) return bad(r.why);
      rows = r.points.map((q) => ({ x: q.x, y: q.y, z }));
    } else if (way === 'dd' || way === 'bdist') {
      const p1 = pt('p1'), p2 = pt('p2');
      if (!p1 || !p2) return bad('from');
      let r;
      if (way === 'dd') { const a = dist(v('dist1')), b = dist(v('dist2')); if (a === null || b === null) return bad('dist'); r = PC.distanceDistance(p1, a, p2, b); }
      else { const b1 = parseBearing(v('brg1')), d2 = dist(v('dist2')); if (b1 === null) return bad('brg'); if (d2 === null) return bad('dist'); r = PC.bearingDistance(p1, b1, p2, d2); }
      if (!r.ok) return bad(r.why);
      rows = r.points.map((q) => ({ x: q.x, y: q.y, z }));
      pick = [Math.min(rows.length - 1, Number(ansIn.value) || 0)];
    } else if (way === 'so' || way === 'iv') {
      const h = alOf(v('al')); if (!h) return bad('line');
      const prof = P().designProfile(h.a), zAt = prof?.ok ? (s) => prof.elevationAt(s) : null;
      const offs = v(way === 'so' ? 'off' : 'off').trim() === '' ? 0 : SO.readOffset(v('off'));
      if (offs === null) return bad('off');
      if (way === 'so') {
        const sta = SO.readStation(v('sta'), U()); if (sta === null) return bad('sta');
        const r = PC.stationOffsetPoint(h.al, sta, offs); if (!r.ok) return bad(r.why === 'range' ? 'range' : 'sta');
        rows = [{ x: r.x, y: r.y, z, sta, prof: zAt ? zAt(sta) : null }];
      } else {
        const s1 = SO.readStation(v('sta1'), U()), s2 = SO.readStation(v('sta2'), U()), st = dist(v('step'));
        if (s1 === null || s2 === null) return bad('sta'); if (st === null) return bad('step');
        const r = PC.atInterval(h.al, s1, s2, st, offs, zAt); if (!r.ok) return bad(r.why);
        rows = r.rows.map((q) => ({ x: q.x, y: q.y, z, sta: q.sta, prof: q.z }));
      }
      rows = rows.map((r) => (r.z === null && fin(r.prof) ? { ...r, z: r.prof } : r));
      pick = rows.map((_, i) => i);
    } else if (way === 'bt') {
      const a = pt('p1'), b = pt('p2'); if (!a || !b) return bad('from');
      const c = v('count').trim(), sp = v('spacing').trim();
      const r = c !== '' ? PC.between(a, b, { count: Number(c) }) : PC.between(a, b, { spacing: dist(sp) });
      if (!r.ok) return bad(r.why);
      rows = r.rows.map((q) => ({ x: q.x, y: q.y, z: z !== null ? z : q.z }));
      pick = rows.map((_, i) => i);
    }
    rows = rows.map(ground);
    return { rows, pick, notes };
  }

  function recompute() {
    const r = compute();
    preview = r.error ? null : r;
    if (!where) return r;
    if (r.error) where.textContent = r.error;
    else {
      const T = P().pointTable, nums = PC.numberFor(T, P().state.designRange || null, r.pick.length);
      const u = unitOf(U()).short;
      where.textContent = r.pick.map((i, k) => t('cp.row', { n: nums[k], x: fixed(r.rows[i].x, 3), y: fixed(r.rows[i].y, 3), z: r.rows[i].z === null ? t('cp.noz') : fixed(r.rows[i].z, 2) + ' ' + u })).join('\n');
      if (r.rows.length > 1 && WAYS[wayIn.value].includes('dist2') && ['dd', 'bdist'].includes(wayIn.value)) where.textContent = t('cp.two') + '\n' + where.textContent;
      if (r.notes?.length) where.textContent += '\n' + r.notes.join('\n');
    }
    if (acceptBtn) acceptBtn.disabled = !!r.error;
    ctx.redraw();
    return r;
  }

  function accept() {
    const r = recompute();
    if (r.error) { ctx.say(r.error); return; }
    const res = PC.addPoints(P(), r.pick.map((i) => r.rows[i]), { d: dIn.value });
    if (!res.ok) { ctx.say(res.message); return; }
    ctx.select?.(res.points[0].n);
    ctx.say(t(res.points.length === 1 ? 'cp.done.one' : 'cp.done.many', { n: res.points[0].n, count: res.points.length }));
    recompute();
  }

  const lab = (i, text, id) => el('label', { className: 'cv-curvebar-r', for: id, style: 'display:grid;gap:.2rem' }, el('span', {}, text), i);
  function alignmentSelect() {
    const s = el('select', { className: 'cv-select', 'data-cp-f': 'al', id: 'cv-cp-al', 'aria-label': t('cp.f.al') });
    s.replaceChildren(...(P().state.alignments || []).map((a) => el('option', { value: a.id }, a.name)));
    s.addEventListener('change', recompute);
    return s;
  }
  function drawFields() {
    for (const k of Object.keys(inputs)) delete inputs[k];
    const kids = [];
    for (const k of WAYS[wayIn.value]) {
      const id = 'cv-cp-' + k;
      let i;
      if (k === 'al') i = alignmentSelect();
      else if (k === 'side') {
        i = el('select', { className: 'cv-select', 'data-cp-f': k, id, 'aria-label': t('cp.f.side') }, el('option', { value: 'right' }, t('cp.side.right')), el('option', { value: 'left' }, t('cp.side.left')));
        i.addEventListener('change', recompute);
      } else if (k === 'updown') {
        i = el('select', { className: 'cv-select', 'data-cp-f': k, id, 'aria-label': t('cp.f.updown') }, ...['either', 'up', 'down'].map((d) => el('option', { value: d }, t('cp.updown.' + d))));
        i.addEventListener('change', recompute);
      } else {
        i = el('input', { type: 'text', autocomplete: 'off', className: 'cv-input', 'data-cp-f': k, id, 'aria-label': t('cp.f.' + k), placeholder: t('cp.ph.' + k), style: 'width:100%' });
        i.addEventListener('input', recompute);
        i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); accept(); } if (e.key === 'Escape') { e.preventDefault(); i.blur(); ctx.refocus?.(); } });
      }
      inputs[k] = i;
      kids.push(lab(i, t('cp.f.' + k), id));
    }
    fieldsBox.replaceChildren(...kids);
    const two = ['dd', 'bdist'].includes(wayIn.value);
    ansIn.value = '0';   // a new way starts on its first answer
    ansIn.closest('label').hidden = !two;
    // MW.1161: for a slope to the ground the box holds the START point's elevation; the new point takes the ground's
    const start = wayIn.value === 'daylight';
    zIn.placeholder = t(start ? 'cp.z.ph.start' : 'cp.z.ph');
    zIn.setAttribute('aria-label', t(start ? 'cp.z.start' : 'cp.z'));
    zIn.closest('label').querySelector('span').textContent = t(start ? 'cp.z.start' : 'cp.z');
    recompute();
  }

  function open() {
    if (dlg) return;
    const hid = 'cv-cp-h';
    const close = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('cp.close'), 'data-cp-close': '', onclick: () => shut() }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    wayIn = el('select', { className: 'cv-select', 'data-cp-way': '', id: 'cv-cp-way', 'aria-label': t('cp.way') }, ...Object.keys(WAYS).map((k) => el('option', { value: k }, t('cp.way.' + k))));
    wayIn.addEventListener('change', drawFields);
    zIn = el('input', { type: 'text', autocomplete: 'off', className: 'cv-input', 'data-cp-z': '', id: 'cv-cp-z', 'aria-label': t('cp.z'), placeholder: t('cp.z.ph'), style: 'width:100%' });
    dIn = el('input', { type: 'text', autocomplete: 'off', maxLength: 200, className: 'cv-input', 'data-cp-d': '', id: 'cv-cp-d', 'aria-label': t('cp.d'), placeholder: t('cp.d.ph'), style: 'width:100%' });
    ansIn = el('select', { className: 'cv-select', 'data-cp-answer': '', id: 'cv-cp-ans', 'aria-label': t('cp.answer') }, el('option', { value: '0' }, t('cp.answer.1')), el('option', { value: '1' }, t('cp.answer.2')));
    for (const i of [zIn, dIn]) { i.addEventListener('input', recompute); i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); accept(); } if (e.key === 'Escape') { e.preventDefault(); i.blur(); ctx.refocus?.(); } }); }
    ansIn.addEventListener('change', recompute);
    fieldsBox = el('div', { 'data-cp-fields': '', style: 'display:grid;gap:.5rem' });
    where = el('p', { className: 'cv-note', 'data-cp-where': '', 'aria-live': 'polite', style: 'white-space:pre-line' }, '');
    acceptBtn = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-cp-accept': '', onclick: () => accept() }, t('cp.accept'));
    dlg = el('div', { className: 'cv-dialog dlg-cc cv-gisv cv-tnx', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': hid, 'data-cp-panel': '', 'data-popfit': 'off', open: '', style: 'width:min(24rem,calc(100vw - 2rem));inset:7rem auto auto 19rem' },
      el('div', { className: 'cv-dlg' }, el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: hid }, t('cp.title')), close),
        el('div', { className: 'cv-dlg-body', 'data-cp-body': '', style: 'display:grid;gap:.5rem' },
          el('p', { className: 'cv-note' }, t('cp.lede')),
          lab(wayIn, t('cp.way'), 'cv-cp-way'), fieldsBox, lab(ansIn, t('cp.answer'), 'cv-cp-ans'), lab(zIn, t('cp.z'), 'cv-cp-z'), lab(dIn, t('cp.d'), 'cv-cp-d'),
          where, el('div', { className: 'cv-actions' }, acceptBtn))));
    dlg.addEventListener('keydown', (e) => { if (e.target.closest('button, summary, input, select, a')) e.stopPropagation(); });
    const hear = () => { if (heard !== P()) { off?.(); heard = P(); off = heard.on?.(hear2) || null; } recompute(); };
    const hear2 = () => recompute();
    heard = P(); off = heard.on?.(hear) || null;
    ctx.root.append(dlg);
    fp = floatPanel(dlg, { handle: dlg.querySelector('.cv-dlg-head'), key: 'cc-civil-cp-panel', plan: ctx.planEl, onChange: () => ctx.relayout?.(), labels: { left: t('cp.dock.left'), right: t('cp.dock.right'), float: t('cp.dock.float') } });
    drawFields();
    ctx.say(t('cp.on'));
    ctx.updateTools?.();
  }
  function shut() {
    if (!dlg) return;
    fp?.destroy(); fp = null; off?.(); off = null; heard = null; dlg.remove(); dlg = null; preview = null;
    ctx.say(t('cp.off')); ctx.refocus?.(); ctx.redraw(); ctx.updateTools?.();
  }
  function command(c) {
    if (c !== 'create-points') return false;
    if (dlg) shut(); else open();
    return true;
  }
  function updateTools() {
    for (const b of ctx.root.querySelectorAll('[data-cmd="create-points"]')) b.setAttribute(b.getAttribute('role') === 'menuitemcheckbox' ? 'aria-checked' : 'aria-pressed', String(!!dlg));
  }
  /** Every candidate is drawn; the ones that will be placed are drawn solid. */
  function overlay(c2d, S, C) {
    if (!dlg || !preview) return;
    c2d.save(); c2d.lineWidth = 2;
    preview.rows.forEach((r, i) => {
      const q = S(r.x, r.y), on = preview.pick.includes(i);
      c2d.strokeStyle = C.orange; c2d.globalAlpha = on ? 1 : 0.5;
      c2d.beginPath(); c2d.arc(q.x, q.y, 7, 0, Math.PI * 2); c2d.moveTo(q.x - 11, q.y); c2d.lineTo(q.x + 11, q.y); c2d.moveTo(q.x, q.y - 11); c2d.lineTo(q.x, q.y + 11); c2d.stroke();
      if (on) { c2d.fillStyle = C.orange; c2d.beginPath(); c2d.arc(q.x, q.y, 2.5, 0, Math.PI * 2); c2d.fill(); }
    });
    c2d.restore();
  }
  return { command, isOn: () => !!dlg, updateTools, overlay, open, close: shut };
}
