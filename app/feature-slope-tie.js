/* SPDX-License-Identifier: Apache-2.0 */
/**
 * feature-slope-tie.js — a slope to a surface that stays tied to its feature line (0.16). No DOM; the Node test drives it
 * (bin/test-civilcraft-sg1970.mjs). The tied result is an ordinary feature line with a `slopeFrom` record (featureline.js
 * cleanSlopeFrom). After a change of the project, every tied line whose source line, slope record or surface changed is worked
 * out again with slopeToSurface and its points replaced, inside the undo step of the edit that caused it.
 *
 *   computeTied(project, line) → { pts, closed, missed, problem }   problem: 'gone' (source deleted) | 'loop' (its surface
 *                                depends on the line itself) | 'range' | 'slope' | 'surface' | 'cross' | null
 *   createSlopeTie({ onResult }) → { watch(project), sync(project, kind, { only, force }) → result, problem(id) }
 *       result: { changed: [ids], restored: [ids changed by hand and put back], deep: bool }
 *
 * Nothing is stamped into the file: a session cache holds what each result was worked out from, so opening a file changes
 * nothing, and the stored points are compared with a fresh result before anything is written.
 */
import { slopeToSurface, slopePolygon, planLength } from './feature-grade.js';

export const MAX_DEPTH = 10;
const tied = (project) => (project.state.features || []).filter((f) => f.slopeFrom);

export function computeTied(project, line) {
  const s = line.slopeFrom, bad = (problem) => ({ pts: null, closed: false, missed: 0, problem });
  const src = (project.state.features || []).find((f) => f.id === s.source);
  if (!src) return bad('gone');
  // the ground is built from 'eg' lines, the proposed surface from 'eg' and 'design' lines: a result that feeds its own surface would follow itself
  if (src.id === line.id || line.use === 'eg' || (s.surface === 'fg' && line.use === 'design')) return bad('loop');
  const sf = s.surface === 'fg' ? project.graded().surface : project.eg().surface;
  const L = planLength(src);
  const r = slopeToSurface(src, sf, { side: s.side, from: s.from, to: s.to === 'end' ? L : s.to, slope0: s.slope0, slope1: s.slope1 });
  if (r.problem) return bad(r.problem);
  if (s.make !== 'area') return { pts: r.pts, closed: false, missed: r.missed, problem: null };
  const poly = slopePolygon(r);
  return poly ? { pts: poly, closed: true, missed: r.missed, problem: null } : bad('cross');
}

/** The same line, within what arithmetic on the same numbers can differ by. */
function samePts(f, pts, closed) {
  if (!!f.closed !== !!closed || f.pts.length !== pts.length) return false;
  const near = (a, b) => Math.abs(a - b) <= 1e-7 * Math.max(1, Math.abs(a) * 1e-3);
  return f.pts.every((p, i) => !p.b && !p.r && near(p.x, pts[i].x) && near(p.y, pts[i].y) && near(p.z, pts[i].z));
}

/** How many tied results stand between a line and an ordinary source (a ring counts as too deep). */
function depth(byId, f) {
  let n = 0;
  for (let at = f; at?.slopeFrom && n <= MAX_DEPTH; at = byId.get(at.slopeFrom.source)) n++;
  return n;
}

export function createSlopeTie({ onResult = null, current = null } = {}) {
  const cache = new Map();   // result id → { input, out }
  const problems = new Map();   // result id → code
  const surfaces = new WeakMap();
  let serial = 0, busy = false, bound = null, unbind = null;
  const surfaceId = (sf) => { if (!sf) return 0; let n = surfaces.get(sf); if (!n) surfaces.set(sf, (n = ++serial)); return n; };
  const outOf = (f) => JSON.stringify([f.closed, f.pts]);

  function sync(project, kind = 'change', { only = null, force = false } = {}) {
    const res = { changed: [], restored: [], deep: false };
    if (busy || !project?.state || !tied(project).length) return res;
    if (project._staleSurface) return res;   // a very large surface is being rebuilt off the page: its own event comes later
    const step = project.undoStack[project.undoStack.length - 1] || null;
    let again = true;
    for (let pass = 0; again && pass <= MAX_DEPTH; pass++) {
      again = false;
      const byId = new Map((project.state.features || []).map((f) => [f.id, f]));
      const list = tied(project).filter((f) => !only || f.id === only).map((f) => [depth(byId, f), f]).sort((a, b) => a[0] - b[0]);
      for (const [d, was] of list) {
        if (d > MAX_DEPTH) { res.deep = true; problems.set(was.id, 'deep'); continue; }
        const f = (project.state.features || []).find((x) => x.id === was.id), s = f.slopeFrom;
        const src = (project.state.features || []).find((x) => x.id === s.source);
        const sf = !src ? null : s.surface === 'fg' ? project.graded().surface : project.eg().surface;
        if (project._staleSurface) return res;
        const input = JSON.stringify([surfaceId(sf), src ? [src.closed, src.pts] : null, s, f.use]);
        const c = cache.get(f.id);
        if (!force && c && c.input === input && c.out === outOf(f)) continue;
        const r = computeTied(project, f);
        if (r.problem) { problems.set(f.id, r.problem); cache.set(f.id, { input, out: outOf(f) }); continue; }
        problems.delete(f.id);
        if (!samePts(f, r.pts, r.closed)) {
          if (!force && c && c.input === input && !res.changed.includes(f.id)) res.restored.push(f.id);   // nothing it follows changed: it was edited by hand
          const next = { ...f, pts: r.pts, closed: r.closed };
          const i = project.state.features.findIndex((x) => x.id === f.id);
          project.state.features[i] = next;
          if (!res.changed.includes(f.id)) res.changed.push(f.id);
          if (pass === MAX_DEPTH) res.deep = true;
          cache.set(f.id, { input, out: outOf(next) });
          again = true;
        } else cache.set(f.id, { input, out: outOf(f) });
      }
    }
    if (res.changed.length) {
      busy = true;
      try {
        if (step) project.joinStep(step);
        else project.h.reset(project.state);   // no step to join (the points were just replaced): this is the new baseline
        project.touch('links');
      } finally { busy = false; }
    }
    return res;
  }

  /** Bind to the project in use (New / Open replaces it) and follow every change but undo, redo and view switches. */
  function watch(project) {
    if (project === bound || !project?.on) return;
    unbind?.();
    bound = project; cache.clear(); problems.clear();
    unbind = project.on((kind) => {
      if (busy || kind === 'undo' || kind === 'redo' || kind === 'display' || kind === 'links' || (current && current() !== project)) return;
      const res = sync(project, kind);
      if (res.changed.length || res.deep) onResult?.(res);
    });
  }
  return { watch, sync, problem: (id) => problems.get(id) || null };
}
