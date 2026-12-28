/**
 * row-vary.js — a right of way whose width changes along the alignment, each side on its own station and offset table (s-3194),
 * left open at the ends if asked, as one parcel or as a parcel for each side. The constant-width one is parcels.js rightOfWay().
 *
 *   parseOffsets(text, unit) → { ok, list: [{ sta, off, straight }] } | { ok: false, line }
 *   varyingRow(al, { left: { width, list }, right: { width, list }, sta0, sta1, tol, open, split }) →
 *     { ok: true, parts: [{ side: 'both'|'left'|'right', pts, area }], leftArea, rightArea, area, sta0, sta1 } | { ok: false, code, … }
 *
 * Between two table lines the offset changes evenly with the station (so the line follows the alignment); "straight" after a line
 * makes one straight line from the line before it to that one; two lines at one station make a step. A side with no table keeps its
 * one width. A side of the outline that is not to be drawn carries h: 1 on the corner it starts at.
 */
import { MAX_CORNERS, ROW_TOL, signedParcelArea, flattenOutline, crosses } from './parcels.js';
import { readStation } from './station-box.js';
import { readLength } from './units.js';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
export const MAX_ROWS = 500;

export function parseOffsets(text, unit = 'ft') {
  const list = [];
  const lines = String(text ?? '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const w = lines[i].trim().split(/[\s,;]+/).filter(Boolean);
    if (!w.length) continue;
    const straight = /^(straight|line)$/i.test(w[2] || '');
    const sta = readStation(w[0], unit), off = w.length > 1 ? readLength(w[1], unit) : null;
    if (sta === null || sta === undefined || !off?.ok || !(off.value >= 0) || off.value > 1e6 || (w.length > 2 && !straight) || w.length > 3 || list.length >= MAX_ROWS) return { ok: false, line: i + 1 };
    list.push({ sta, off: off.value, straight });
  }
  list.sort((a, b) => a.sta - b.sta);   // (stable: two lines at one station keep their order)
  return { ok: true, list };
}

/** The offset at station s of a side; dir +1 = just after s, -1 = just before it (they differ at a step). */
export function offsetAt({ width = 0, list = [] }, s, dir = 1) {
  if (!list.length) return width;
  const n = list.length, at = 1e-7;
  if (s < list[0].sta - at || (dir < 0 && s <= list[0].sta + at)) return list[0].off;
  if (s > list[n - 1].sta + at || (dir > 0 && s >= list[n - 1].sta - at)) return list[n - 1].off;
  for (let i = 1; i < n; i++) {
    const a = list[i - 1], b = list[i];
    if (b.sta - a.sta <= at) continue;
    if (s >= a.sta - at && s <= b.sta + at) {
      if (dir > 0 && s >= b.sta - at) continue;
      if (dir < 0 && s <= a.sta + at) continue;
      return a.off + ((b.off - a.off) * (s - a.sta)) / (b.sta - a.sta);
    }
  }
  return list[n - 1].off;
}

export function varyingRow(al, { left = {}, right = {}, sta0 = null, sta1 = null, tol = ROW_TOL, open = false, split = false } = {}) {
  const no = (code, extra = {}) => ({ ok: false, code, ...extra });
  if (!al?.ok) return no('alignment');
  for (const side of [left, right]) if (!side.list?.length && !(fin(side.width) && side.width >= 0 && side.width <= 1e6)) return no('width');
  if (!fin(tol) || !(tol > 0)) return no('tol');
  let a = sta0 ?? al.start, b = sta1 ?? al.end;
  const slack = 0.0051;
  if (!fin(a) || !fin(b) || a < al.start - slack || b > al.end + slack || a > al.end || b < al.start) return no('range', { start: al.start, end: al.end });
  a = Math.max(a, al.start); b = Math.min(b, al.end);
  if (!(b - a > 1e-6)) return no('empty');
  const els = al.elements.filter((e) => Math.min(e.len, b - e.sta) - Math.max(0, a - e.sta) > 1e-7);
  if (!els.length) return no('empty');

  /** The element that holds station s, taken from the side `dir` of a junction. */
  const elementAt = (s, dir) => els.find((e) => s + dir * 1e-7 >= e.sta && s + dir * 1e-7 <= e.sta + e.len) || (s < els[0].sta + 1e-6 ? els[0] : els[els.length - 1]);
  const own = (e, s) => {   // the point and direction of element e at station s
    const l = Math.max(0, Math.min(e.len, s - e.sta));
    if (e.type === 'line') return { x: e.p0.x + Math.cos(e.dir) * l, y: e.p0.y + Math.sin(e.dir) * l, dir: e.dir };
    if (e.type === 'arc') { const g = e.a0 + ((e.ccw ? 1 : -1) * l) / e.r; return { x: e.c.x + Math.cos(g) * e.r, y: e.c.y + Math.sin(g) * e.r, dir: g + (e.ccw ? Math.PI / 2 : -Math.PI / 2) }; }
    return al.pointAt(e.sta + Math.max(l, 1e-9));
  };
  const off = (q, d) => ({ x: q.x - d * Math.sin(q.dir), y: q.y + d * Math.cos(q.dir) });

  let count = 0;
  /** One line beside the alignment, from a to b: sign 1 = left, -1 = right, 0 = the alignment itself. */
  const chain = (side, sign, name) => {
    const list = side.list || [];
    const dv = (s, dir) => sign * offsetAt(side, s, dir);
    let marks = [a, b, ...els.map((e) => e.sta), ...(sign ? list.map((r) => r.sta) : [])].filter((s) => s >= a - 1e-7 && s <= b + 1e-7).sort((x, y) => x - y);
    marks = marks.filter((s, i) => !i || s - marks[i - 1] > 1e-6);
    const straight = [];
    if (sign) for (let i = 1; i < list.length; i++) if (list[i].straight && list[i].sta - list[i - 1].sta > 1e-6) straight.push([Math.max(a, list[i - 1].sta), Math.min(b, list[i].sta)]);
    marks = marks.filter((s) => !straight.some(([p, q]) => s > p + 1e-6 && s < q - 1e-6));
    const runs = [];   // { pts: [{x,y,b?}], line: is it straight, p, q }
    for (let i = 1; i < marks.length; i++) {
      const p = marks[i - 1], q = marks[i], d0 = dv(p, 1), d1 = dv(q, -1);
      const e0 = elementAt(p, 1), e1 = elementAt(q, -1);
      const chord = straight.some(([u, v]) => p >= u - 1e-6 && q <= v + 1e-6);
      const e = elementAt((p + q) / 2, 1);
      if (!chord && sign) {   // curves tighter than the offset on their inside
        const worst = e.type === 'arc' ? Math.max(e.ccw ? d0 : -d0, e.ccw ? d1 : -d1) : -1;
        if (e.type === 'arc' && worst >= e.r - 1e-6) return { error: no('radius', { side: name, width: worst, radius: e.r, sta: p }) };
      }
      const pts = [];
      let isLine = chord || e.type === 'line';
      if (isLine) pts.push(off(own(e0, p), d0), off(own(e1, q), d1));
      else if (e.type === 'arc' && Math.abs(d0 - d1) < 1e-9) {
        const sweep = (q - p) / e.r, n = Math.max(1, Math.ceil(sweep / Math.PI - 1e-9)), bulge = (e.ccw ? 1 : -1) * Math.tan(sweep / n / 4);
        for (let k = 0; k <= n; k++) { const pt = off(own(e, p + ((q - p) * k) / n), d0); if (k < n) pt.b = bulge; pts.push(pt); }
      } else {
        const at = (s) => off(own(e, s), d0 + ((d1 - d0) * (s - p)) / (q - p));
        const cut = (s, t2, u, v, depth) => {
          if (pts.length > MAX_CORNERS) return;
          const dx = v.x - u.x, dy = v.y - u.y, len = Math.hypot(dx, dy) || 1e-12;
          const far = [0.25, 0.5, 0.75].some((f) => { const m = at(s + (t2 - s) * f); return Math.abs((m.x - u.x) * dy - (m.y - u.y) * dx) / len > tol; });
          if (far && depth < 24) { const m = (s + t2) / 2, pm = at(m); cut(s, m, u, pm, depth + 1); cut(m, t2, pm, v, depth + 1); } else pts.push(v);
        };
        const sweep = e.type === 'arc' ? (q - p) / e.r : 0.2 * Math.max(2, Math.ceil((e.delta || 0.4) / 0.2));
        const n = Math.max(2, Math.ceil(sweep / 0.2));
        pts.push(at(p));
        for (let k = 0; k < n; k++) { const s = p + ((q - p) * k) / n, t2 = p + ((q - p) * (k + 1)) / n; cut(s, t2, at(s), at(t2), 0); }
      }
      count += pts.length - 1;
      if (count > MAX_CORNERS * 4) return { error: no('corners', { n: count, max: MAX_CORNERS }) };
      runs.push({ pts, line: isLine, p, q });
    }
    // at an angle point of the alignment the two straight runs meet where their lines cross
    for (let i = 1; i < runs.length; i++) {
      const u = runs[i - 1], v = runs[i], s = v.p;
      const bend = Math.atan2(Math.sin(own(elementAt(s, 1), s).dir - own(elementAt(s, -1), s).dir), Math.cos(own(elementAt(s, 1), s).dir - own(elementAt(s, -1), s).dir));
      if (Math.abs(bend) < 1e-6 || (!dv(s, -1) && !dv(s, 1))) continue;
      if (!u.line || !v.line || Math.abs(bend) > (170 * Math.PI) / 180) return { error: no('kink', { sta: s }) };
      const p0 = u.pts[0], p1 = u.pts[u.pts.length - 1], q0 = v.pts[0], q1 = v.pts[v.pts.length - 1];
      const rx = p1.x - p0.x, ry = p1.y - p0.y, sx = q1.x - q0.x, sy = q1.y - q0.y, den = rx * sy - ry * sx;
      if (Math.abs(den) < 1e-12) continue;
      const tu = ((q0.x - p0.x) * sy - (q0.y - p0.y) * sx) / den, tv = ((q0.x - p0.x) * ry - (q0.y - p0.y) * rx) / den;
      if (!(tu > 1e-9) || !(tv < 1 - 1e-9)) return { error: no('tight', { side: name, sta: s }) };
      const m = { x: p0.x + rx * tu, y: p0.y + ry * tu };
      u.pts[u.pts.length - 1] = m; v.pts[0] = { ...m };
    }
    const out = [];
    for (const r of runs) {
      const last = out[out.length - 1];
      if (last && Math.hypot(last.x - r.pts[0].x, last.y - r.pts[0].y) < 1e-6) out.pop();
      out.push(...r.pts);
    }
    return { pts: out };
  };

  const R = chain(right, -1, 'right');
  if (R.error) return R.error;
  const L = chain(left, 1, 'left');
  if (L.error) return L.error;
  const C = chain({ width: 0 }, 0, 'center');
  if (C.error) return C.error;
  const back = (v) => v.map((_, i) => { const k = v.length - 1 - i; return { x: v[k].x, y: v[k].y, ...(k && v[k - 1].b ? { b: -v[k - 1].b } : {}) }; });
  /** `first` run forward, then `second` run back to the start; hide = which of the two long sides is not drawn. */
  const ring = (first, second, hide = '') => {
    const f = first.map((q) => ({ ...q })), s = back(second);
    if (hide === 'first') for (let i = 0; i < f.length - 1; i++) f[i].h = 1;
    if (hide === 'second') for (let i = 0; i < s.length - 1; i++) s[i].h = 1;
    if (open) { f[f.length - 1].h = 1; s[s.length - 1].h = 1; }   // the two lines across the ends
    let pts = [...f, ...s];
    pts = pts.filter((q, i) => { const n = pts[(i + 1) % pts.length]; return q.b || Math.hypot(q.x - n.x, q.y - n.y) > 1e-7; });   // (a side with no width there)
    return pts;
  };
  const checked = (side, pts) => {
    if (pts.length > MAX_CORNERS) return no('corners', { n: pts.length, max: MAX_CORNERS });
    const area = signedParcelArea(pts);
    if (!(area > 1e-6) || crosses(flattenOutline(pts, Math.max(Math.sqrt(Math.abs(area)) / 500, 1e-3)))) return no('cross');
    return { side, pts, area };
  };
  const hasSide = (pts) => Math.abs(signedParcelArea(pts)) > 1e-6;
  const rp = ring(R.pts, C.pts, 'second'), lp = ring(C.pts, L.pts, 'first');
  const rightArea = hasSide(rp) ? signedParcelArea(rp) : 0, leftArea = hasSide(lp) ? signedParcelArea(lp) : 0;
  const parts = [];
  if (split) {
    for (const [side, pts] of [['left', lp], ['right', rp]]) if (hasSide(pts)) { const c = checked(side, pts); if (c.ok === false) return c; parts.push(c); }
  } else {
    const c = checked('both', ring(R.pts, L.pts));
    if (c.ok === false) return c;
    parts.push(c);
  }
  if (!parts.length) return no('width');
  return { ok: true, parts, leftArea, rightArea, area: parts.reduce((m, p) => m + p.area, 0), sta0: a, sta1: b };
}
