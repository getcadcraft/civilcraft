/* SPDX-License-Identifier: Apache-2.0 */
/**
 * layout.js — a control cabinet in 3-D: devices on rails and plates as bodies, checked against each other and the enclosure (0.12 EC.2.2). DOM-free, mm.
 *
 * Frame: the mounting plate's lower-left corner is the origin; x to the right, y up, z out of the plate toward the door (the cabinet seen from the front).
 *   cabinet = { name, enclosure: { w, h, d } (inside size), plate: { x, y, w, h, offset } (offset = how far the plate surface stands off the back wall),
 *               doorGap (mm kept free in front of the devices, your rule), wireGap (mm kept between a device and a duct, your rule; 0 = off),
 *               rails: [{ id, x, y, len, w (35), h (7.5 or 15) }]  (horizontal; y = the centre line), ducts: [{ id, x, y, len, w (the size across), d, orient 'h' | 'v' }] (x, y = lower-left),
 *               items: [{ id, tag, device, desc? (a text, or @key into the document sets' texts), rail?, s? (mm along the rail to the device centre), x?, y? (centre; plate and door devices), rot? (0 | 90, plate and door devices) }] }
 *   The usable depth in front of the plate is enclosure.d − plate.offset. A door device hangs inward from the door's inside face at that depth.
 * No value here is from a standard: clearances are the person's own rules.
 *
 *   cleanCabinet(obj) → cabinet · usableDepth(cab) · cabinetToText(cab) · readCabinet(text) → { ok, cabinet, error }  (file 'cadcraft-cabinet', version 1)
 *   bodies(cab, catalog) → [{ id, kind ('rail' | 'duct' | 'device' | 'door'), tag, item, box: { x0, y0, z0, x1, y1, z1 } }]
 *   check(cab, catalog) → { issues: [{ code, ids, vars }], bodies, weight, loss, depthUsed }   codes: nodevice norail past overlap outside depth collide wiregap
 *   autoPlace(cab, catalog, wants:[{ device, tag?, count? }], { gap, margin }) → { items, unplaced }   (items are added to a copy; first fit)
 *   frontEnts(cab, catalog) · sideEnts(cab, catalog) → neutral entities { type: line | poly | circle | text, layer, … }
 *   isoFaces(bodies, { az, el }) → { faces: [{ pts, shade, id, kind, tag }], box: [x0, y0, x1, y1] }
 *   toStl(bodies, name) · parseStl(text) → triangles · volumeOf(triangles) · toObj(bodies) · partsList(cab, catalog) → [{ device, name, qty, weight, loss }]
 */
const num = (v, lo, hi, d) => { const n = Number(v); return v !== '' && v !== null && Number.isFinite(n) && n >= lo && n <= hi ? n : d; };
const str = (v, n = 60) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n) : '');
const EPS = 0.01;

export function cleanCabinet(o) {
  o = o && typeof o === 'object' ? o : {};
  const E = o.enclosure || {}, P = o.plate || {};
  const w = num(E.w, 50, 10000, 800), h = num(E.h, 50, 10000, 1000), d = num(E.d, 20, 3000, 300);
  const rows = (v, max, fn) => (Array.isArray(v) ? v.slice(0, max).filter((x) => x && typeof x === 'object').map(fn) : []);
  return {
    name: str(o.name, 100), enclosure: { w, h, d },
    plate: { x: num(P.x, -1e4, 1e4, 0), y: num(P.y, -1e4, 1e4, 0), w: num(P.w, 10, 10000, w - 40), h: num(P.h, 10, 10000, h - 40), offset: num(P.offset, 0, 2000, 0) },
    doorGap: num(o.doorGap, 0, 1000, 0), wireGap: num(o.wireGap, 0, 500, 0),
    rails: rows(o.rails, 100, (r, i) => ({ id: str(r.id) || 'R' + (i + 1), x: num(r.x, -1e4, 1e4, 0), y: num(r.y, -1e4, 1e4, 0), len: num(r.len, 10, 10000, 500), w: num(r.w, 5, 100, 35), h: num(r.h, 1, 50, 7.5) })),
    ducts: rows(o.ducts, 100, (r, i) => ({ id: str(r.id) || 'D' + (i + 1), x: num(r.x, -1e4, 1e4, 0), y: num(r.y, -1e4, 1e4, 0), len: num(r.len, 10, 10000, 500), w: num(r.w, 5, 400, 40), d: num(r.d, 5, 400, 60), orient: r.orient === 'v' ? 'v' : 'h' })),
    items: rows(o.items, 2000, (r, i) => {
      const it = { id: str(r.id) || 'I' + (i + 1), tag: str(r.tag, 40), device: str(r.device, 48), desc: str(r.desc, 200) };
      if (r.rail) { it.rail = str(r.rail); it.s = num(r.s, -1e4, 1e5, 0); } else { it.x = num(r.x, -1e4, 1e4, 0); it.y = num(r.y, -1e4, 1e4, 0); }
      if (Number(r.rot) === 90) it.rot = 90;
      return it;
    }),
  };
}
export const usableDepth = (cab) => cab.enclosure.d - cab.plate.offset;
export const CABINET_FORMAT = 'cadcraft-cabinet';
export const cabinetToText = (cab) => JSON.stringify({ format: CABINET_FORMAT, version: 1, cabinet: cab }, null, 1);
export function readCabinet(text) {
  let o; try { o = JSON.parse(String(text)); } catch { return { ok: false, error: 'json', cabinet: null }; }
  if (!o || o.format !== CABINET_FORMAT) return { ok: false, error: 'format', cabinet: null };
  if (!(Number(o.version) >= 1) || Number(o.version) > 1) return { ok: false, error: 'version', cabinet: null };
  return { ok: true, error: '', cabinet: cleanCabinet(o.cabinet) };
}

const rotBox = (b, rot) => (rot === 90 ? { x: -b.y, y: b.x, z: b.z, w: b.h, h: b.w, d: b.d } : b);

/** The 3-D bodies of a cabinet: rails, ducts and the boxes of every device. Items that cannot be placed (no device, no rail) are left out here and reported by check(). */
export function bodies(cab, catalog) {
  const out = [], dev = new Map((catalog.devices || []).map((d) => [d.id, d]));
  const rail = new Map(cab.rails.map((r) => [r.id, r]));
  for (const r of cab.rails) out.push({ id: r.id, kind: 'rail', tag: r.id, box: { x0: r.x, x1: r.x + r.len, y0: r.y - r.w / 2, y1: r.y + r.w / 2, z0: 0, z1: r.h } });
  for (const d of cab.ducts) {
    const [dx, dy] = d.orient === 'v' ? [d.w, d.len] : [d.len, d.w];
    out.push({ id: d.id, kind: 'duct', tag: d.id, box: { x0: d.x, x1: d.x + dx, y0: d.y, y1: d.y + dy, z0: 0, z1: d.d } });
  }
  const zDoor = usableDepth(cab);
  for (const it of cab.items) {
    const d = dev.get(it.device); if (!d) continue;
    let cx, cy, z0 = 0, door = d.mount === 'door';
    if (it.rail) { const r = rail.get(it.rail); if (!r) continue; cx = r.x + it.s; cy = r.y; z0 = r.h; }
    else { cx = it.x; cy = it.y; }
    const rot = it.rail ? 0 : it.rot || 0;
    d.body3d.forEach((raw, n) => {
      const b = rotBox(raw, rot);
      const zb = door ? zDoor - (raw.z + raw.d) : z0 + raw.z;
      out.push({ id: it.id + '#' + n, kind: door ? 'door' : 'device', tag: it.tag, item: it.id, box: { x0: cx + b.x - b.w / 2, x1: cx + b.x + b.w / 2, y0: cy + b.y - b.h / 2, y1: cy + b.y + b.h / 2, z0: zb, z1: zb + raw.d } });
    });
  }
  return out;
}

const ov = (a, b, k) => Math.min(a[k + '1'], b[k + '1']) - Math.max(a[k + '0'], b[k + '0']);
const gap2 = (a, b) => { const g = (k) => Math.max(0, Math.max(a[k + '0'], b[k + '0']) - Math.min(a[k + '1'], b[k + '1'])); return Math.hypot(g('x'), g('y')); };

export function check(cab, catalog) {
  const issues = [], dev = new Map((catalog.devices || []).map((d) => [d.id, d]));
  const rail = new Map(cab.rails.map((r) => [r.id, r]));
  let weight = 0, loss = 0;
  for (const it of cab.items) {
    const d = dev.get(it.device);
    if (!d) { issues.push({ code: 'nodevice', ids: [it.id], vars: { tag: it.tag || it.id, device: it.device } }); continue; }
    weight += d.weight || 0; loss += d.loss || 0;
    if (it.rail) {
      const r = rail.get(it.rail);
      if (!r) { issues.push({ code: 'norail', ids: [it.id], vars: { tag: it.tag || it.id, rail: it.rail } }); continue; }
      if (it.s - d.w / 2 < -EPS || it.s + d.w / 2 > r.len + EPS) issues.push({ code: 'past', ids: [it.id], vars: { tag: it.tag || it.id, rail: r.id, len: r.len } });
    }
  }
  // two devices on one rail that overlap along it (the 3-D check would also report them; this one names the rail)
  for (const r of cab.rails) {
    const on = cab.items.filter((i) => i.rail === r.id && dev.get(i.device)).map((i) => ({ i, d: dev.get(i.device) })).sort((a, b) => a.i.s - b.i.s);
    for (let a = 0; a < on.length; a++) for (let b = a + 1; b < on.length && on[b].i.s - on[b].d.w / 2 < on[a].i.s + on[a].d.w / 2 - EPS; b++) issues.push({ code: 'overlap', ids: [on[a].i.id, on[b].i.id], vars: { a: on[a].i.tag || on[a].i.id, b: on[b].i.tag || on[b].i.id, rail: r.id } });
  }
  const bs = bodies(cab, catalog), zDoor = usableDepth(cab), P = cab.plate;
  let depthUsed = 0;
  const seen = new Set();
  for (const b of bs) {
    if (b.kind === 'device' || b.kind === 'duct') depthUsed = Math.max(depthUsed, b.box.z1);
    if (b.kind === 'device' && b.box.z1 + cab.doorGap > zDoor + EPS && !seen.has('d' + b.item)) { seen.add('d' + b.item); issues.push({ code: 'depth', ids: [b.item], vars: { tag: b.tag, need: Math.round((b.box.z1 + cab.doorGap) * 10) / 10, have: Math.round(zDoor * 10) / 10 } }); }
    const inside = b.kind === 'door' ? [0, cab.enclosure.w, 0, cab.enclosure.h] : [P.x, P.x + P.w, P.y, P.y + P.h];
    if (b.kind !== 'rail' && b.kind !== 'duct' && (b.box.x0 < inside[0] - EPS || b.box.x1 > inside[1] + EPS || b.box.y0 < inside[2] - EPS || b.box.y1 > inside[3] + EPS) && !seen.has('o' + (b.item || b.id))) { seen.add('o' + (b.item || b.id)); issues.push({ code: 'outside', ids: [b.item || b.id], vars: { tag: b.tag || b.id } }); }
  }
  const pair = new Set();
  for (let a = 0; a < bs.length; a++) for (let b = a + 1; b < bs.length; b++) {
    const A = bs[a], B = bs[b];
    if (A.item && A.item === B.item) continue;
    if ((A.kind === 'rail' && B.kind === 'rail') || (A.kind === 'rail' && B.kind === 'device' && cab.items.find((i) => i.id === B.item)?.rail === A.id) || (B.kind === 'rail' && A.kind === 'device' && cab.items.find((i) => i.id === A.item)?.rail === B.id)) continue;
    if (ov(A.box, B.box, 'x') > EPS && ov(A.box, B.box, 'y') > EPS && ov(A.box, B.box, 'z') > EPS) {
      const ids = [A.item || A.id, B.item || B.id], key = ids.slice().sort().join('|');
      if (!pair.has(key) && !issues.some((x) => x.code === 'overlap' && x.ids.slice().sort().join('|') === key)) { pair.add(key); issues.push({ code: 'collide', ids, vars: { a: A.tag || A.id, b: B.tag || B.id } }); }
    } else if (cab.wireGap > 0 && ((A.kind === 'duct' && B.kind === 'device') || (B.kind === 'duct' && A.kind === 'device')) && ov(A.box, B.box, 'z') > EPS && gap2(A.box, B.box) < cab.wireGap - EPS) {
      const ids = [A.item || A.id, B.item || B.id], key = 'g' + ids.slice().sort().join('|');
      if (!pair.has(key)) { pair.add(key); issues.push({ code: 'wiregap', ids, vars: { a: A.tag || A.id, b: B.tag || B.id, gap: Math.round(gap2(A.box, B.box) * 10) / 10, need: cab.wireGap } }); }
    }
  }
  return { issues, bodies: bs, weight: Math.round(weight * 1000) / 1000, loss: Math.round(loss * 100) / 100, depthUsed };
}

/** First-fit placement. Rail devices go onto the first rail with room (rails by height, top first); plate devices and door devices onto the first free spot of a grid. */
export function autoPlace(cab0, catalog, wants, { gap = 0, margin = 10 } = {}) {
  const cab = JSON.parse(JSON.stringify(cab0)), dev = new Map((catalog.devices || []).map((d) => [d.id, d]));
  const unplaced = [];
  let n = cab.items.length;
  const rails = [...cab.rails].sort((a, b) => b.y - a.y);
  for (const want of wants) {
    const d = dev.get(want.device);
    for (let c = 0; c < Math.max(1, Math.floor(Number(want.count) || 1)); c++) {
      if (!d) { unplaced.push({ ...want, why: 'nodevice' }); continue; }
      const base = { id: 'I' + (++n), tag: want.tag ? (Number(want.count) > 1 ? want.tag + (c + 1) : want.tag) : '', device: d.id };
      let placed = null;
      if (d.mount === 'rail') {
        for (const r of rails) {
          const on = cab.items.filter((i) => i.rail === r.id && dev.get(i.device)).map((i) => [i.s - dev.get(i.device).w / 2, i.s + dev.get(i.device).w / 2]).sort((a, b) => a[0] - b[0]);
          let at = margin;
          for (const [s0, s1] of on) { if (s0 - at >= d.w - EPS) break; at = Math.max(at, s1 + gap); }
          if (at + d.w <= r.len - margin + EPS) { placed = { ...base, rail: r.id, s: at + d.w / 2 }; break; }
        }
      } else {
        const P = cab.plate, area = d.mount === 'door' ? { x: 0, y: 0, w: cab.enclosure.w, h: cab.enclosure.h } : P, step = 10;
        for (let y = area.y + margin + d.h / 2; y + d.h / 2 <= area.y + area.h - margin + EPS && !placed; y += step) {
          for (let x = area.x + margin + d.w / 2; x + d.w / 2 <= area.x + area.w - margin + EPS; x += step) {
            const trial = { ...cab, items: [...cab.items, { ...base, x, y }] };
            const bs = bodies(trial, catalog).filter((b) => b.item === base.id), others = bodies(cab, catalog);
            const hit = bs.some((b) => others.some((o) => ov(b.box, o.box, 'x') > -gap + EPS && ov(b.box, o.box, 'y') > -gap + EPS && ov(b.box, o.box, 'z') > EPS && (d.mount !== 'door' || o.kind === 'door')));
            if (!hit) { placed = { ...base, x, y }; break; }
          }
        }
      }
      if (placed) cab.items.push(placed); else { n--; unplaced.push({ ...want, why: 'nospace' }); }
    }
  }
  return { cabinet: cab, items: cab.items, unplaced };
}

// ------------------------------------------------------------------------------------------------ views
const L = (layer, x1, y1, x2, y2) => ({ type: 'line', layer, x1, y1, x2, y2 });
const R = (layer, x0, y0, x1, y1) => ({ type: 'poly', layer, closed: true, pts: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }] });
export const LAYERS = { 'PANEL-3D-FRAME': { color: 7 }, 'PANEL-3D-RAIL': { color: 8 }, 'PANEL-3D-DEVICE': { color: 3 }, 'PANEL-3D-TEXT': { color: 2 } };

/** The front view in the plate's frame (mm): enclosure, plate, rails, ducts, devices with their 2-D shapes and tags. */
export function frontEnts(cab, catalog) {
  const out = [R('PANEL-3D-FRAME', 0, 0, cab.enclosure.w, cab.enclosure.h), R('PANEL-3D-FRAME', cab.plate.x, cab.plate.y, cab.plate.x + cab.plate.w, cab.plate.y + cab.plate.h)];
  for (const r of cab.rails) { out.push(R('PANEL-3D-RAIL', r.x, r.y - r.w / 2, r.x + r.len, r.y + r.w / 2), L('PANEL-3D-RAIL', r.x, r.y, r.x + r.len, r.y)); }
  for (const d of cab.ducts) { const [dx, dy] = d.orient === 'v' ? [d.w, d.len] : [d.len, d.w]; out.push(R('PANEL-3D-RAIL', d.x, d.y, d.x + dx, d.y + dy)); }
  const dev = new Map((catalog.devices || []).map((d) => [d.id, d])), rail = new Map(cab.rails.map((r) => [r.id, r]));
  for (const it of cab.items) {
    const d = dev.get(it.device); if (!d) continue;
    let cx, cy, rot = it.rot || 0;
    if (it.rail) { const r = rail.get(it.rail); if (!r) continue; cx = r.x + it.s; cy = r.y; rot = 0; } else { cx = it.x; cy = it.y; }
    const T = (x, y) => (rot === 90 ? [cx - y, cy + x] : [cx + x, cy + y]);
    for (const s of d.shape2d) {
      if (s.t === 'rect') { const p = [[-s.w / 2, -s.h / 2], [s.w / 2, -s.h / 2], [s.w / 2, s.h / 2], [-s.w / 2, s.h / 2]].map(([x, y]) => T(s.x + x, s.y + y)); out.push({ type: 'poly', layer: 'PANEL-3D-DEVICE', closed: true, pts: p.map(([x, y]) => ({ x, y })) }); }
      else if (s.t === 'line') { const a = T(s.x1, s.y1), b = T(s.x2, s.y2); out.push(L('PANEL-3D-DEVICE', a[0], a[1], b[0], b[1])); }
      else if (s.t === 'circle') { const c = T(s.x, s.y); out.push({ type: 'circle', layer: 'PANEL-3D-DEVICE', cx: c[0], cy: c[1], r: s.r }); }
      else if (s.t === 'text') { const c = T(s.x, s.y); out.push({ type: 'text', layer: 'PANEL-3D-TEXT', x: c[0], y: c[1], h: s.h, s: s.s, ha: 'center' }); }
    }
    if (it.tag) out.push({ type: 'text', layer: 'PANEL-3D-TEXT', x: cx, y: cy, h: Math.max(3, Math.min(8, Math.min(d.w, d.h) * 0.25)), s: it.tag, ha: 'center' });
  }
  return out;
}

/** The side view (looking at the plate's left edge): z across (to the right), y up. Door and plate shown as lines, every body as its box. */
export function sideEnts(cab, catalog) {
  const zD = usableDepth(cab), out = [R('PANEL-3D-FRAME', -cab.plate.offset, 0, zD, cab.enclosure.h), L('PANEL-3D-FRAME', 0, cab.plate.y, 0, cab.plate.y + cab.plate.h), L('PANEL-3D-FRAME', zD, 0, zD, cab.enclosure.h)];
  for (const b of bodies(cab, catalog)) out.push(R(b.kind === 'device' || b.kind === 'door' ? 'PANEL-3D-DEVICE' : 'PANEL-3D-RAIL', b.box.z0, b.box.y0, b.box.z1, b.box.y1));
  return out;
}

/** A parallel (orthographic) view. az turns the cabinet about the vertical axis, el tips it toward the viewer; faces are returned back to front. */
export function isoFaces(bs, { az = -35, el = 25 } = {}) {
  const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), ce = Math.cos(e), se = Math.sin(e);
  const P = (x, y, z) => { const x1 = ca * x + sa * z, z1 = -sa * x + ca * z; return { x: x1, y: ce * y - se * z1, z: se * y + ce * z1 }; };
  const faces = [];
  for (const b of bs) {
    const { x0, x1, y0, y1, z0, z1 } = b.box;
    const V = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]].map((p) => P(...p));
    const F = [[[4, 5, 6, 7], [0, 0, 1], 1.0], [[1, 0, 3, 2], [0, 0, -1], 0.6], [[5, 1, 2, 6], [1, 0, 0], 0.8], [[0, 4, 7, 3], [-1, 0, 0], 0.7], [[7, 6, 2, 3], [0, 1, 0], 0.9], [[0, 1, 5, 4], [0, -1, 0], 0.5]];
    const c = P((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    for (const [idx, n, shade] of F) {
      const nz = se * n[1] + ce * (-sa * n[0] + ca * n[2]);   // z of the rotated normal: positive = toward the viewer
      if (nz <= 1e-9) continue;
      faces.push({ pts: idx.map((i) => [V[i].x, V[i].y]), shade, id: b.id, kind: b.kind, tag: b.tag, depth: c.z + 1e-6 * nz });
    }
  }
  faces.sort((p, q) => p.depth - q.depth);
  const xs = faces.flatMap((f) => f.pts.map((p) => p[0])), ys = faces.flatMap((f) => f.pts.map((p) => p[1]));
  return { faces, box: faces.length ? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] : [0, 0, 1, 1] };
}

// ------------------------------------------------------------------------------------------------ files
const f = (v) => String(Math.round(v * 1e6) / 1e6);
function triangles(bs) {
  const T = [];
  for (const b of bs) {
    const { x0, x1, y0, y1, z0, z1 } = b.box;
    const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    // outward, counter-clockwise seen from outside
    for (const q of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 4, 7, 3]]) { T.push([v[q[0]], v[q[1]], v[q[2]]], [v[q[0]], v[q[2]], v[q[3]]]); }
  }
  return T;
}
const normal = (t) => { const u = t[1].map((c, i) => c - t[0][i]), w = t[2].map((c, i) => c - t[0][i]); const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...n) || 1; return n.map((c) => c / l); };
export function toStl(bs, name = 'cabinet') {
  const out = ['solid ' + str(name, 40).replace(/\s+/g, '_')];
  // i18n-ignore: STL file keywords
  for (const t of triangles(bs)) { const n = normal(t); out.push(' facet normal ' + n.map(f).join(' '), '  outer loop', ...t.map((p) => '   vertex ' + p.map(f).join(' ')), '  endloop', ' endfacet'); }
  out.push('endsolid');
  return out.join('\n') + '\n';
}
export function parseStl(text) {
  const T = [], re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
  let m, cur = [];
  while ((m = re.exec(String(text)))) { cur.push([Number(m[1]), Number(m[2]), Number(m[3])]); if (cur.length === 3) { T.push(cur); cur = []; } }
  return T;
}
/** Volume of a closed triangle mesh by the divergence theorem (mm³). */
export const volumeOf = (T) => Math.abs(T.reduce((s, [a, b, c]) => s + (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6, 0));
export function toObj(bs) {
  const out = ['# control cabinet, mm; y is up'];
  let n = 0;
  for (const b of bs) {
    const { x0, x1, y0, y1, z0, z1 } = b.box;
    out.push('o ' + str(b.tag || b.id, 30).replace(/\s+/g, '_') + '_' + b.id.replace(/[^\w#-]/g, '_'));
    for (const p of [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]) out.push('v ' + p.map(f).join(' '));
    for (const q of [[1, 4, 3, 2], [5, 6, 7, 8], [1, 2, 6, 5], [3, 4, 8, 7], [2, 3, 7, 6], [1, 5, 8, 4]]) out.push('f ' + q.map((i) => i + n).join(' '));
    n += 8;
  }
  return out.join('\n') + '\n';
}

export function partsList(cab, catalog) {
  const dev = new Map((catalog.devices || []).map((d) => [d.id, d])), by = new Map();
  for (const it of cab.items) { const d = dev.get(it.device); if (!d) continue; const g = by.get(d.id) || by.set(d.id, { device: d.id, name: d.name, qty: 0, weight: 0, loss: 0 }).get(d.id); g.qty++; g.weight += d.weight || 0; g.loss += d.loss || 0; }
  return [...by.values()].map((g) => ({ ...g, weight: Math.round(g.weight * 1000) / 1000, loss: Math.round(g.loss * 100) / 100 })).sort((a, b) => a.device.localeCompare(b.device, 'en', { numeric: true }));
}
