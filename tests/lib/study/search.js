/* SPDX-License-Identifier: Apache-2.0 */
/**
 * search.js — a search for a better variant (0.14 MW.403; DOM-free, canonical copy: lib/study/, synced to every app that carries study/).
 *
 * A study whose source is { kind: 'parameters', mode: 'search', params: [{ name, from, to, steps?, whole? }], goal: { metric, sense },
 * maxBuilds, minGain, start? } (readStudy in study.js cleans it). The method is a plain pattern search (compass search): from the
 * current point every parameter is tried one step up and one step down (the step is a share of the parameter's range, first 1/8); the
 * best try that is better and breaks no limit becomes the current point; when no try is better the step is halved. It stops at
 * `maxBuilds`, when every step is under 1/512 of its range (a whole-number parameter: under one), or when a round that moved gained
 * less than `minGain` (a share of the goal). It finds a NEARBY better variant, not the best of all: say so wherever it is shown.
 *
 * A variant that breaks a limit, or that fails to build, is never moved to. If the start itself breaks a limit the search first moves
 * toward the least broken limit (the sum of the shares by which the limits are broken) until every limit holds (notes: 'start-breaks',
 * then 'restored' or 'not-restored'). No random numbers: the same study and the same evaluate give the same rows.
 *
 *   searchStudy(study, evaluate, { onRow, onProgress, cancelled }) → Promise<{ rows, failed, cancelled, stop, notes }>
 *       evaluate(variant { id, label, set }, { cancelled }) → Promise<{ [metricKey]: number } | { error }>, one build at a time;
 *       row = runStudy's row ({ id, label, set, values | error | missing }) plus step (its number, from 1) and why:
 *         'start', 'try', 'move' (the try that was moved to), 'shrink' (the first try after the step was halved)
 *       stop = 'maxBuilds' | 'steps' | 'gain' | 'start-failed' | 'no-feasible' | 'cancelled'
 *   searchReport(rows, study) → { best (a row | null), trail: [{ step, id, goal, ok, best }], mattered: [{ name, perUnit, share, whole }], held: [metric keys] }
 *       perUnit = the change of the goal per unit of the parameter, a finite difference over the nearest tries around the best (3
 *       significant digits); share = its part of the total change over the parameters' ranges; held = limits within 2 % of their bound.
 */
import { feasible, niceTicks } from './study.js';

const bad = (m) => { throw new Error(m); };
const clean = (x) => +x.toPrecision(12);
const EPS = 1e-12;
export const SEARCH = { firstShare: 1 / 8, lastShare: 1 / 512, held: 0.02 };

const goalOf = (study) => { const s = study.source; return s && s.mode === 'search' && s.goal ? s.goal : bad('This is not a search study.'); };   // i18n-ignore: a script's mistake
const usable = (row, key) => !!row && row.error === undefined && !row.missing && !!row.values && Number.isFinite(row.values[key]);

/** The share by which the limits are broken, summed; Infinity for a row with no numbers (a failed build breaks every limit). */
export function violation(study, row) {
  if (!row || row.error !== undefined || row.missing || !row.values) return Infinity;
  let sum = 0;
  for (const m of study.metrics) {
    if (m.limit === undefined) continue;
    const v = row.values[m.key], scale = Math.abs(m.limit) || 1, d = m.goal === 'min' ? v - m.limit : m.limit - v;
    if (d > 0) sum += d / scale;
  }
  return sum;
}

export async function searchStudy(study, evaluate, { onRow = null, onProgress = null, cancelled = () => false } = {}) {
  const goal = goalOf(study), src = study.source, key = goal.metric, sign = goal.sense === 'max' ? -1 : 1;
  const P = src.params.map((p) => {
    const lo = p.whole ? Math.ceil(p.from) : p.from, hi = p.whole ? Math.floor(p.to) : p.to;
    return { name: p.name, whole: !!p.whole, lo, hi, range: p.to - p.from };
  });
  for (const p of P) if (!(p.hi >= p.lo)) bad('No whole number lies inside the range of ' + p.name + '.');   // i18n-ignore
  const snap = (p, x) => { const c = Math.min(p.hi, Math.max(p.lo, x)); return p.whole ? Math.round(c) : clean(c); };
  const keyOf = (set) => P.map((p) => set[p.name]).join('|');
  const rows = [], seen = new Map(), notes = [];
  let stop = null, wasCancelled = false, pendingShrink = false;

  const point = async (set, why) => {   // → the row (kept or just built), or null when no build is left or the person stopped
    const k = keyOf(set);
    if (seen.has(k)) return { row: seen.get(k), fresh: false };
    if (rows.length >= src.maxBuilds) { stop = stop || 'maxBuilds'; return null; }
    if (cancelled()) { wasCancelled = true; return null; }
    const v = { id: 'v' + (rows.length + 1), label: P.map((p) => p.name + '=' + set[p.name]).join(', '), set: { ...set } };
    let res;
    try { res = await evaluate(v, { cancelled }); } catch (e) { res = { error: String((e && e.message) || e) }; }
    const row = { id: v.id, label: v.label, set: v.set };
    if (!res || res.error !== undefined) row.error = res && res.error !== undefined ? String(res.error) : 'No result.';   // i18n-ignore: the build's own words are passed through
    else for (const m of study.metrics) { const x = res[m.key]; if (Number.isFinite(x)) (row.values ||= {})[m.key] = x; else (row.missing ||= []).push(m.key); }
    row.step = rows.length + 1;
    row.why = why === 'try' && pendingShrink ? 'shrink' : why;
    if (why === 'try') pendingShrink = false;
    rows.push(row); seen.set(k, row);
    if (onRow) onRow(row);
    if (onProgress) onProgress({ done: rows.length, total: src.maxBuilds, id: row.id });
    return { row, fresh: true };
  };

  const start = Object.fromEntries(P.map((p) => [p.name, snap(p, src.start && Number.isFinite(src.start[p.name]) ? src.start[p.name] : (p.lo + p.hi) / 2)]));
  const first = await point(start, 'start');
  const finish = () => ({ rows, failed: rows.filter((r) => r.error !== undefined || r.missing).length, cancelled: wasCancelled, stop: wasCancelled ? 'cancelled' : stop || 'steps', notes });
  if (!first) return finish();
  let cur = first.row;
  if (!usable(cur, key)) { stop = 'start-failed'; return finish(); }

  // restoring = looking for a variant that holds every limit; then the real search starts from there
  let restoring = violation(study, cur) > 0;
  if (restoring) notes.push('start-breaks');
  let share = SEARCH.firstShare;
  const stepOf = (p) => (p.whole ? Math.round(share * p.range) : share * p.range);
  const alive = (p) => (p.whole ? stepOf(p) >= 1 && p.hi > p.lo : share >= SEARCH.lastShare && p.hi > p.lo);
  const cost = (row) => (restoring ? violation(study, row) : usable(row, key) && feasible(study, row) ? sign * row.values[key] : Infinity);

  while (!stop && !wasCancelled) {
    const live = P.filter(alive);
    if (!live.length) { if (restoring) { notes.push('not-restored'); stop = 'no-feasible'; } break; }
    const base = cost(cur);
    const tries = [];
    for (const p of live) {
      for (const dir of [1, -1]) {
        const x = snap(p, cur.set[p.name] + dir * stepOf(p));
        if (x === cur.set[p.name]) continue;
        const got = await point({ ...cur.set, [p.name]: x }, 'try');
        if (!got) break;
        tries.push(got);
      }
      if (stop || wasCancelled) break;
    }
    let best = null;
    for (const t of tries) { const c = cost(t.row); if (Number.isFinite(c) && c < base - EPS * Math.max(1, Math.abs(base)) && (!best || c < best.c)) best = { t, c }; }
    if (best) {
      if (best.t.fresh) best.t.row.why = 'move';
      const prev = cur;
      cur = best.t.row;
      if (restoring) { if (best.c === 0) { restoring = false; share = SEARCH.firstShare; notes.push('restored'); } }
      else {
        const was = Math.abs(sign * prev.values[key]), gain = (sign * prev.values[key] - sign * cur.values[key]) / Math.max(was, Math.abs(cur.values[key]), 1e-300);
        if (gain < src.minGain) stop = stop || 'gain';
      }
    } else if (!stop && !wasCancelled) { share /= 2; pendingShrink = true; }
  }
  if (restoring && !notes.includes('not-restored')) { notes.push('not-restored'); stop = stop === 'maxBuilds' || stop === 'gain' ? stop : 'no-feasible'; }
  return finish();
}

const sig3 = (x) => (Number.isFinite(x) ? +x.toPrecision(3) : null);

/** The best row, the goal by build, which parameters mattered, which limits hold the result back. */
export function searchReport(rows, study) {
  const goal = goalOf(study), key = goal.metric, sign = goal.sense === 'max' ? -1 : 1, src = study.source;
  let best = null;
  for (const r of rows) if (usable(r, key) && feasible(study, r) && (!best || sign * r.values[key] < sign * best.values[key])) best = r;
  const trail = [];
  let run = null;
  for (const r of [...rows].sort((a, b) => (a.step || 0) - (b.step || 0))) {
    if (!usable(r, key)) continue;
    const ok = feasible(study, r);
    if (ok && (run === null || sign * r.values[key] < sign * run)) run = r.values[key];
    trail.push({ step: r.step, id: r.id, goal: r.values[key], ok, best: run });
  }
  const mattered = [];
  if (best) {
    const same = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
    for (const p of src.params) {
      const bx = best.set[p.name];
      const around = rows.filter((r) => usable(r, key) && r !== best && src.params.every((q) => (q.name === p.name ? !same(r.set[q.name], bx) : same(r.set[q.name], best.set[q.name]))));
      const nearest = (list) => list.reduce((a, r) => (!a || Math.abs(r.set[p.name] - bx) < Math.abs(a.set[p.name] - bx) || (Math.abs(r.set[p.name] - bx) === Math.abs(a.set[p.name] - bx) && r.step > a.step) ? r : a), null);
      const up = nearest(around.filter((r) => r.set[p.name] > bx)), down = nearest(around.filter((r) => r.set[p.name] < bx));
      let rate = null;
      if (up && down) rate = (up.values[key] - down.values[key]) / (up.set[p.name] - down.set[p.name]);
      else if (up || down) { const o = up || down; rate = (o.values[key] - best.values[key]) / (o.set[p.name] - bx); }
      mattered.push({ name: p.name, rate, effect: rate === null ? 0 : Math.abs(rate) * (p.to - p.from), whole: !!p.whole });
    }
    const total = mattered.reduce((a, m) => a + m.effect, 0);
    for (const m of mattered) { m.perUnit = m.rate === null ? null : sig3(m.rate); m.share = total > 0 ? sig3(m.effect / total) : 0; delete m.rate; delete m.effect; }
  }
  const held = [];
  if (best) for (const m of study.metrics) if (m.limit !== undefined && Number.isFinite(best.values[m.key]) && Math.abs(best.values[m.key] - m.limit) <= SEARCH.held * (Math.abs(m.limit) || 1)) held.push(m.key);
  return { best, trail, mattered, held };
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/**
 * The goal by build as an SVG string (a line for the best that holds the limits, a dot per build; a build over a limit is an open
 * dot). Colours are CSS variables with fallbacks. The caller puts a text table of the same numbers beside it for screen readers.
 */
export function trailSvg(trail, { width = 480, height = 260, label = '', unit = '', labels = { x: 'Build', best: 'Best so far', over: 'Over a limit' } } = {}) {
  const m = { l: 56, r: 14, t: 14, b: 44 }, W = width - m.l - m.r, H = height - m.t - m.b;
  const ys = trail.map((p) => p.goal), lo = ys.length ? Math.min(...ys) : 0, hi = ys.length ? Math.max(...ys) : 1;
  const pad = hi > lo ? (hi - lo) * 0.06 : 1, ya = lo - pad, yb = hi + pad, last = Math.max(2, ...trail.map((p) => p.step));
  const X = (v) => +(m.l + (v - 1) / (last - 1) * W).toFixed(1), Y = (v) => +(m.t + H - (v - ya) / (yb - ya) * H).toFixed(1);
  const col = { ok: 'var(--chart-ok,#5b6b7b)', best: 'var(--chart-front,#0b7a5a)', over: 'var(--chart-over,#c0392b)' };
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="${esc(label + (unit ? ' (' + unit + ')' : '') + ' / ' + labels.x)}" font-family="inherit" font-size="11">`;
  for (const v of niceTicks(lo, hi)) s += `<line y1="${Y(v)}" y2="${Y(v)}" x1="${m.l}" x2="${m.l + W}" stroke="var(--chart-grid,#8883)"/><text x="${m.l - 6}" y="${+Y(v) + 4}" text-anchor="end" fill="currentColor">${esc(+v.toPrecision(4))}</text>`;
  for (const v of niceTicks(1, last, 6).filter((x) => Number.isInteger(x) && x >= 1)) s += `<line x1="${X(v)}" x2="${X(v)}" y1="${m.t}" y2="${m.t + H}" stroke="var(--chart-grid,#8883)"/><text x="${X(v)}" y="${m.t + H + 14}" text-anchor="middle" fill="currentColor">${esc(v)}</text>`;
  const line = trail.filter((p) => p.best !== null);
  if (line.length > 1) s += `<polyline fill="none" stroke="${col.best}" stroke-width="1.5" points="${line.map((p) => X(p.step) + ',' + Y(p.best)).join(' ')}"/>`;
  for (const p of trail) s += `<circle cx="${X(p.step)}" cy="${Y(p.goal)}" r="3.5" fill="${p.ok ? col.ok : 'none'}" stroke="${p.ok ? col.ok : col.over}" stroke-width="1.5" data-step="${esc(p.step)}"><title>${esc(labels.x + ' ' + p.step + ': ' + +p.goal.toPrecision(5) + (unit ? ' ' + unit : '') + (p.ok ? '' : ' (' + labels.over + ')'))}</title></circle>`;
  s += `<text x="${m.l + W / 2}" y="${height - 6}" text-anchor="middle" fill="currentColor">${esc(labels.x)}</text>`;
  s += `<text transform="translate(12 ${m.t + H / 2}) rotate(-90)" text-anchor="middle" fill="currentColor">${esc(label + (unit ? ' (' + unit + ')' : ''))}</text></svg>`;
  return s;
}
