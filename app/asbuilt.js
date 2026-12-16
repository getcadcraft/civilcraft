/* SPDX-License-Identifier: Apache-2.0 */
/**
 * asbuilt.js — as-built check: surveyed points against design, with the user's tolerances. No DOM; the Node test drives it
 * (bin/test-civilcraft-asbuilt.mjs). It lists differences against the tolerances typed; it certifies nothing.
 *
 * Signs, the same everywhere: level difference = surveyed − design (+ = the point is higher than design);
 * offset = right of the line is + (looking up station, or downstream along a pipe).
 *
 *   checkString(al, points, { level(sta) → z|null, tolH, tolV, reach }) → { rows, sum }   an alignment and its profile
 *   checkSurface(points, { elevation(x, y) → z|null, tolV }) → { rows, sum }              a design surface
 *   checkDrain(net, points, { reach, endReach, tolInv, tolH, tolFall }) → { rows, falls, sum }   the pipe network
 *
 * row = { n, x, y, z|null, design|null, dz|null, off|null, sta?, pipe?, pipeName?, at?, end?: 'up'|'dn'|null,
 *         status: 'pass'|'fail'|'none' (not checked), fails: ['level'|'line'], why: null|'beyond'|'far'|'noz'|'nodesign'|'offsurface' }
 * A point is never passed unless every difference that applies to it was worked out and is inside its tolerance.
 * A difference exactly on its tolerance passes.
 *
 * fall = { pipe, name, design|null, surveyed|null, diff|null, up: n|null, dn: n|null, len, reverse, status, why: null|'noup'|'nodn'|'noinv' }
 *   surveyed fall = level at the upper end shot − level at the lower end shot; design fall = design invert at the same two places
 *   along the pipe; diff = surveyed − design; reverse = the surveyed points run uphill along the flow (always fails).
 *
 *   asBuiltCsv(kind, result, { units, title, tol }) → CSV text
 *   asBuiltSheets(kind, result, { paper, units, title, name, tol }) → { sheets, perPage }   PDF table pages for plot.js toPdfPages
 */

import { t } from './i18n.js';
import { MARGIN, TITLE_H, orient, paperBy } from './plot.js';
import { formatStation } from './units.js';

const EPS = 1e-9;
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const over = (d, tol) => Math.abs(d) > tol + EPS;

/** Status of one row from the differences that apply to it: any failure fails; else anything not worked out = not checked. */
function judge(row, checks) {
  row.fails = checks.filter((c) => c.value !== null && over(c.value, c.tol)).map((c) => c.what);
  const missing = checks.find((c) => c.value === null);
  row.status = row.fails.length ? 'fail' : missing ? 'none' : 'pass';
  row.why = missing ? missing.why : null;
  return row;
}
const skipped = (p, why, extra = {}) => ({ n: p.n, x: p.x, y: p.y, z: fin(p.z) ? p.z : null, design: null, dz: null, off: null, ...extra, status: 'none', fails: [], why });
const summary = (rows) => {
  const s = { total: rows.length, pass: 0, fail: 0, none: 0 };
  for (const r of rows) s[r.status]++;
  return s;
};
const level = (p, design) => ({ z: fin(p.z) ? p.z : null, design: fin(design) ? design : null, dz: fin(p.z) && fin(design) ? p.z - design : null });
const whyLevel = (l, noDesign) => (l.z === null ? 'noz' : noDesign);

export function checkString(al, points, { level: at = () => null, tolH, tolV, reach = Infinity }) {
  const rows = [];
  for (const p of points) {
    const so = al.stationOffset(p.x, p.y);
    if (!so || so.outside) { rows.push(skipped(p, 'beyond', { sta: null })); continue; }
    if (Math.abs(so.off) > reach + EPS) { rows.push(skipped(p, 'far', { sta: so.sta, off: so.off })); continue; }
    const l = level(p, at(so.sta));
    rows.push(judge({ n: p.n, x: p.x, y: p.y, sta: so.sta, off: so.off, ...l }, [
      { what: 'line', value: so.off, tol: tolH },
      { what: 'level', value: l.dz, tol: tolV, why: whyLevel(l, 'nodesign') }]));
  }
  rows.sort((a, b) => (a.sta ?? Infinity) - (b.sta ?? Infinity) || (a.off ?? 0) - (b.off ?? 0));
  return { rows, sum: summary(rows) };
}

export function checkSurface(points, { elevation, tolV }) {
  const rows = [];
  for (const p of points) {
    const d = elevation(p.x, p.y);
    if (!fin(d)) { rows.push(skipped(p, 'offsurface')); continue; }
    const l = level(p, d);
    rows.push(judge({ n: p.n, x: p.x, y: p.y, off: null, ...l }, [{ what: 'level', value: l.dz, tol: tolV, why: 'noz' }]));
  }
  return { rows, sum: summary(rows) };
}

/** The pipes of a network with their two ends placed, those the survey can be measured against. */
function placedPipes(net) {
  const at = new Map((net?.structures || []).map((s) => [s.id, s]));
  const out = [];
  for (const p of net?.pipes || []) {
    const a = at.get(p.from), b = at.get(p.to);
    if (!a || !b) continue;
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    if (len > EPS) out.push({ p, a, b, dx, dy, len });
  }
  return out;
}
/** Where a point sits against a pipe: chainage from the upper end (held to the pipe), distance to the pipe line, side. */
function against(q, x, y) {
  const u = Math.max(0, Math.min(1, ((x - q.a.x) * q.dx + (y - q.a.y) * q.dy) / (q.len * q.len)));
  const dist = Math.hypot(x - (q.a.x + q.dx * u), y - (q.a.y + q.dy * u));
  const cross = (x - q.a.x) * q.dy - (y - q.a.y) * q.dx;   // + = right of the flow
  return { u, at: u * q.len, dist, off: cross < 0 ? -dist : dist };
}
const invertAt = (p, u) => (fin(p.invUp) && fin(p.invDn) ? p.invUp + (p.invDn - p.invUp) * u : null);

export function checkDrain(net, points, { reach, endReach, tolInv, tolH, tolFall }) {
  const pipes = placedPipes(net), rows = [];
  const ends = new Map(pipes.map((q) => [q.p.id, { up: [], dn: [] }]));
  for (const p of points) {
    let best = [];
    for (const q of pipes) {
      const g = against(q, p.x, p.y);
      if (!best.length || g.dist < best[0].g.dist - 1e-6) best = [{ q, g }];
      else if (g.dist <= best[0].g.dist + 1e-6) best.push({ q, g });
    }
    if (!best.length || best[0].g.dist > reach + EPS) { rows.push(skipped(p, 'far')); continue; }
    // two ends at the same distance (a point at a structure): the pipe leaving the structure is used (its upper end);
    // the others share the shot for the fall only when they have the same design invert there.
    const use = best.find((m) => m.g.u <= EPS) || best[0];
    const d = invertAt(use.q.p, use.g.u);
    const l = level(p, d);
    const endOf = (m) => {
      const fromUp = m.g.u * m.q.len, fromDn = (1 - m.g.u) * m.q.len;
      if (Math.min(fromUp, fromDn) > endReach + EPS) return null;
      return fromUp <= fromDn ? 'up' : 'dn';
    };
    const end = endOf(use);
    const row = judge({ n: p.n, x: p.x, y: p.y, off: use.g.off, pipe: use.q.p.id, pipeName: use.q.p.name, at: use.g.at, end, ...l }, [
      { what: 'line', value: use.g.off, tol: tolH },
      { what: 'level', value: l.dz, tol: tolInv, why: whyLevel(l, 'nodesign') }]);
    rows.push(row);
    if (l.z === null) continue;
    for (const m of best) {
      const e = endOf(m);
      if (!e) continue;
      if (m !== use && !(fin(d) && Math.abs(invertAt(m.q.p, m.g.u) - d) <= 0.0005)) continue;
      ends.get(m.q.p.id)[e].push({ n: p.n, z: l.z, u: m.g.u, dist: e === 'up' ? m.g.u * m.q.len : (1 - m.g.u) * m.q.len, off: m.g.dist });
    }
  }
  const nearest = (list) => list.slice().sort((a, b) => a.dist - b.dist || a.off - b.off)[0] || null;
  const falls = [];
  for (const q of pipes) {
    const e = ends.get(q.p.id), up = nearest(e.up), dn = nearest(e.dn);
    if (!up && !dn && !rows.some((r) => r.pipe === q.p.id)) continue;   // a pipe nobody surveyed says nothing
    const f = { pipe: q.p.id, name: q.p.name, len: q.len, up: up?.n ?? null, dn: dn?.n ?? null, design: null, surveyed: null, diff: null, reverse: false, status: 'none', why: null };
    if (!up) f.why = 'noup';
    else if (!dn) f.why = 'nodn';
    else {
      f.surveyed = up.z - dn.z;
      f.reverse = f.surveyed < -EPS;
      const du = invertAt(q.p, up.u), dd = invertAt(q.p, dn.u);
      if (du === null || dd === null) f.why = 'noinv';
      else { f.design = du - dd; f.diff = f.surveyed - f.design; }
      f.status = f.reverse || (f.diff !== null && over(f.diff, tolFall)) ? 'fail' : f.diff === null ? 'none' : 'pass';
    }
    falls.push(f);
  }
  rows.sort((a, b) => String(a.pipeName ?? '￿').localeCompare(String(b.pipeName ?? '￿'), undefined, { numeric: true }) || (a.at ?? 0) - (b.at ?? 0));
  return { rows, falls, sum: summary(rows) };
}

// ---- words, shared by the panel, the CSV and the PDF ----

/** A difference with its sign: "+0.12", "-0.05", "0.00". Three decimals in meters. */
export function signed(v, units) {
  if (!fin(v)) return '';
  const d = units === 'm' ? 3 : 2, s = Math.abs(v).toFixed(d);
  return Number(s) === 0 ? s : (v > 0 ? '+' : '-') + s;
}
export function offText(off, units) {
  if (!fin(off)) return '';
  const s = Math.abs(off).toFixed(units === 'm' ? 3 : 2);
  return Number(s) === 0 ? s : s + ' ' + (off < 0 ? t('ab.left') : t('ab.right'));
}
const elev = (v, units) => (fin(v) ? v.toFixed(units === 'm' ? 3 : 2) : '');
export function resultText(r) {
  if (r.status === 'fail') return t('ab.res.fail', { what: r.fails.map((f) => t('ab.fail.' + f)).join(', ') });
  if (r.status === 'none') return t('ab.res.none', { why: t('ab.why.' + r.why) });
  return t('ab.res.pass');
}
export function fallText(f) {
  if (f.reverse) return t('ab.fall.reverse');
  if (f.status === 'fail') return t('ab.res.fail', { what: t('ab.fail.fall') });
  if (f.status === 'none') return t('ab.res.none', { why: t('ab.why.' + f.why) });
  return t('ab.res.pass');
}
export const sumText = (sum) => t('ab.sum', { total: sum.total, pass: sum.pass, fail: sum.fail, none: sum.none });

/** The columns of the points table for a kind of check: [{ h, w (share of the width), a, get(r) }]. */
export function columns(kind, units) {
  const u = units === 'm' ? 'm' : 'ft';
  const point = { h: t('sk.c.point'), w: 0.08, a: 'left', get: (r) => String(r.n) };
  const z = { h: t('ab.c.surveyed'), w: 0.11, a: 'right', get: (r) => elev(r.z, units) };
  const design = { h: kind === 'drain' ? t('ab.c.invert') : t('sk.c.design'), w: 0.11, a: 'right', get: (r) => elev(r.design, units) };
  const dz = { h: t('ab.c.dz', { u }), w: 0.11, a: 'right', get: (r) => signed(r.dz, units) };
  const off = { h: t('sk.c.off', { u }), w: 0.11, a: 'right', get: (r) => offText(r.off, units) };
  const res = { h: t('ab.c.result'), w: 0.3, a: 'left', get: resultText };
  if (kind === 'string') return [point, { h: t('sk.c.sta'), w: 0.1, a: 'right', get: (r) => (fin(r.sta) ? formatStation(r.sta, units) : '') }, off, z, design, dz, res];
  if (kind === 'drain') return [point, { h: t('ab.c.pipe'), w: 0.09, a: 'left', get: (r) => r.pipeName ?? '' }, { h: t('ab.c.at', { u }), w: 0.09, a: 'right', get: (r) => elev(r.at, units) }, off, z, design, dz, res];
  return [point, { h: t('sk.c.n'), w: 0.14, a: 'right', get: (r) => r.y.toFixed(3) }, { h: t('sk.c.e'), w: 0.14, a: 'right', get: (r) => r.x.toFixed(3) }, z, design, dz, res];
}
export function fallColumns(units) {
  const u = units === 'm' ? 'm' : 'ft';
  return [
    { h: t('ab.c.pipe'), w: 0.12, a: 'left', get: (f) => f.name },
    { h: t('ab.c.upshot'), w: 0.1, a: 'right', get: (f) => (f.up === null ? '' : String(f.up)) },
    { h: t('ab.c.dnshot'), w: 0.1, a: 'right', get: (f) => (f.dn === null ? '' : String(f.dn)) },
    { h: t('ab.c.dfall', { u }), w: 0.14, a: 'right', get: (f) => elev(f.design, units) },
    { h: t('ab.c.sfall', { u }), w: 0.14, a: 'right', get: (f) => elev(f.surveyed, units) },
    { h: t('ab.c.diff', { u }), w: 0.12, a: 'right', get: (f) => signed(f.diff, units) },
    { h: t('ab.c.result'), w: 0.28, a: 'left', get: fallText }];
}
/** The tolerances as typed, one line. */
export function tolText(kind, tol, units) {
  const u = units === 'm' ? 'm' : 'ft';
  if (kind === 'string') return t('ab.tol.string', { h: tol.tolH, v: tol.tolV, r: tol.reach, u });
  if (kind === 'drain') return t('ab.tol.drain', { i: tol.tolInv, h: tol.tolH, f: tol.tolFall, r: tol.reach, e: tol.endReach, u });
  return t('ab.tol.surface', { v: tol.tolV, u });
}

export function asBuiltCsv(kind, result, { units = 'ft', title = '', tol }) {
  const q = (v) => { const s = String(v); return /^[=+\-@\t\r]/.test(s) && !/^[+-]?\d+(\.\d+)?$/.test(s) ? "'" + s : s; };
  const c = (v) => { const s = q(v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const table = (cols, list) => [cols.map((x) => x.h), ...list.map((r) => cols.map((x) => x.get(r)))];
  const out = [[title], [tolText(kind, tol, units)], [t('ab.signs')], [sumText(result.sum)], [t('ab.disclaimer')], [], ...table(columns(kind, units), result.rows)];
  if (kind === 'drain') out.push([], ...table(fallColumns(units), result.falls));
  return out.map((r) => r.map(c).join(',')).join('\r\n') + '\r\n';
}

const INK = '#000000', RULE = '#9a9a9a', BAD = '#b3261e', SOFT = '#555555';
/** Table pages: the tolerances and counts on top of each page, the points, then (drainage) the falls; failures in red. */
export function asBuiltSheets(kind, result, { paper = 'letter', units = 'ft', title = '', name = '', tol }) {
  const P = orient(paperBy(paper), true);
  const x0 = MARGIN + 4, x1 = P.w - MARGIN - 4, top = P.h - MARGIN - 6, bottom = MARGIN + TITLE_H + 4;
  const rowH = 5, lead = 3;   // lines above the table: tolerances, signs and counts
  const perPage = Math.max(1, Math.floor((top - bottom - lead * rowH - rowH * 1.6) / rowH));
  const cut = (s, mm, h) => { const max = Math.max(1, Math.floor(mm / (h * 0.55))); return s.length > max ? s.slice(0, max - 1) + '…' : s; };
  // the lines of every page: { head: cols } starts a table, { r, cols } is one row of it
  const blocks = [{ cols: columns(kind, units), list: result.rows }];
  if (kind === 'drain' && result.falls.length) blocks.push({ cols: fallColumns(units), list: result.falls });
  const pages = [[]];
  let room = perPage;
  const newPage = () => { pages.push([]); room = perPage; };
  blocks.forEach((b, k) => {
    if (k > 0) { if (room < 4) newPage(); else room -= 2; }
    let head = true;
    for (const r of b.list.length ? b.list : [null]) {
      if (room <= 0) { newPage(); head = true; }
      if (head) { pages[pages.length - 1].push({ head: true, cols: b.cols }); head = false; }
      if (r) { pages[pages.length - 1].push({ r, cols: b.cols }); room--; }
    }
  });
  const sheets = pages.map((lines, pg) => {
    const strokes = [], texts = [];
    let y = top, W = x1 - x0, n = 0;
    for (const s of [tolText(kind, tol, units), t('ab.signs'), sumText(result.sum) + '   ' + t('ab.disclaimer')]) {
      texts.push({ color: SOFT, x: x0 + 1, y: y - 3.4, h: 2.1, rot: 0, align: 'left', text: cut(s, W * 1.15, 2.1) });
      y -= rowH;
    }
    lines.forEach((line, i) => {
      let cx = x0;
      if (line.head) {
        if (i > 0) y -= rowH * 0.8;
        for (const col of line.cols) {
          const w = col.w * W;
          texts.push({ color: INK, x: col.a === 'left' ? cx + 1 : cx + w - 1, y: y - 3.4, h: 2.2, rot: 0, align: col.a, text: cut(col.h, w - 1, 2.2) });
          cx += w;
        }
        y -= rowH * 1.2; n = 0;
        strokes.push({ color: INK, width: 0.35, pts: [{ x: x0, y }, { x: x1, y }] });
        return;
      }
      const yb = y - rowH;
      for (const col of line.cols) {
        const w = col.w * W, s = col.get(line.r);
        if (s) texts.push({ color: line.r.status === 'fail' ? BAD : INK, x: col.a === 'left' ? cx + 1 : cx + w - 1, y: yb + 1.5, h: 2.1, rot: 0, align: col.a, text: cut(s, w - 1.5, 2.1) });
        cx += w;
      }
      if (++n % 5 === 0) strokes.push({ color: RULE, width: 0.1, pts: [{ x: x0, y: yb }, { x: x1, y: yb }] });
      y = yb;
    });
    const chrome = [], tt = [];
    chrome.push({ color: INK, width: 0.5, pts: [{ x: MARGIN, y: MARGIN }, { x: P.w - MARGIN, y: MARGIN }, { x: P.w - MARGIN, y: P.h - MARGIN }, { x: MARGIN, y: P.h - MARGIN }], closed: true });
    chrome.push({ color: INK, width: 0.35, pts: [{ x: MARGIN, y: MARGIN + TITLE_H }, { x: P.w - MARGIN, y: MARGIN + TITLE_H }] });
    tt.push({ color: INK, x: MARGIN + 4, y: MARGIN + TITLE_H - 6, h: 4, rot: 0, align: 'left', text: title || name });
    tt.push({ color: INK, x: MARGIN + 4, y: MARGIN + 3.5, h: 2.2, rot: 0, align: 'left', text: name });
    tt.push({ color: INK, x: P.w - MARGIN - 4, y: MARGIN + TITLE_H - 6, h: 4, rot: 0, align: 'right', text: t('pp.sheet', { n: pg + 1, N: pages.length }) });
    tt.push({ color: INK, x: P.w - MARGIN - 4, y: MARGIN + 3.5, h: 2.2, rot: 0, align: 'right', text: t('pp.made', { date: new Date().toISOString().slice(0, 10) }) });
    return { w: P.w, h: P.h, name: (title || name) + ' ' + (pg + 1), views: [{ clip: { x0: MARGIN, y0: MARGIN + TITLE_H, x1: P.w - MARGIN, y1: P.h - MARGIN }, strokes, texts, fills: [] }], chrome, chromeTexts: tt };
  });
  return { sheets, perPage };
}
