/* SPDX-License-Identifier: Apache-2.0 */
/**
 * building-site-pick.js — graphical footprint input for ТЗ-004.02 (api.model.pickFootprint).
 *
 * Reuses CivilCraft's plan mounts (0.12 SW.4): mounts.drive takes plan clicks/keys and mounts.overlay
 * draws the in-progress shape. Returns project metres; Escape cancels with null. No text coordinate
 * entry is required. With { existing: true } it picks a contour already drawn in CivilCraft:
 * a closed feature line, parcel, pad, or a chain of connected feature lines; the click may land
 * inside the contour OR on its edge (Tab-highlighted element wins when present).
 */

import { toMeters, fromMeters, pointInPoly, polyArea } from './building-site.js';
import { flatten } from './featureline.js';

const toM = (p, units) => ({ x: toMeters(p.x, units), y: toMeters(p.y, units) });
const same = (a, b, tol = 0.01) => Math.hypot(a.x - b.x, a.y - b.y) <= tol;

function cleanRing(pts) {
  const out = [];
  for (const p of pts) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    if (!out.length || !same(out[out.length - 1], p, 1e-6)) out.push({ x: p.x, y: p.y });
  }
  if (out.length > 1 && same(out[0], out[out.length - 1], 1e-4)) out.pop();
  return out;
}

function distToEdges(pts, p) {
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
    best = Math.min(best, Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t));
  }
  return best;
}

/** Closed contours already drawn in CivilCraft (pads, parcels, closed feature lines and connected line chains), in metres. */
export function siteContours(project, units = 'm') {
  const s = (project && project.state) || {};
  const out = [];
  const add = (kind, id, name, rawPts, ids = []) => {
    const pts = cleanRing(rawPts);
    if (pts.length < 3 || !(Math.abs(polyArea(pts)) > 1e-6)) return;
    out.push({ kind, id, source: kind + ':' + id, name: String(name || id || kind), points: pts, ids: ids.length ? ids : [id] });
  };
  for (const p of s.pads || []) if (Array.isArray(p.pts)) add('pad', p.id, p.name || p.id, p.pts.map((q) => toM(q, units)));
  for (const r of s.parcels || []) if (Array.isArray(r.pts)) add('parcel', r.id, r.name || r.id, r.pts.map((q) => toM(q, units)));
  const segs = [];
  for (const f of s.features || []) {
    if (!Array.isArray(f.pts) || f.pts.length < 2) continue;
    const p = cleanRing(flatten(f).map((q) => toM(q, units)));
    if (p.length < 2) continue;
    if (f.closed === true || (p.length >= 3 && same(p[0], p[p.length - 1]))) {
      add('feature', f.id, f.name || f.id, p, [f.id]);
    } else {
      for (let i = 1; i < p.length; i++) segs.push({ id: f.id, name: f.name || f.id, a: p[i - 1], b: p[i] });
    }
  }
  // A rectangle drawn as four separate feature lines is one closed contour: trace connected chains.
  const used = new Set();
  for (let i = 0; i < segs.length; i++) {
    if (used.has(i)) continue;
    const chain = [segs[i].a, segs[i].b], ids = [segs[i].id];
    used.add(i);
    for (let guard = 0; guard <= segs.length; guard++) {
      const tail = chain[chain.length - 1];
      if (chain.length >= 4 && same(tail, chain[0])) break;
      let next = -1;
      for (let j = 0; j < segs.length; j++) {
        if (used.has(j)) continue;
        if (same(segs[j].a, tail)) { next = j; chain.push(segs[j].b); break; }
        if (same(segs[j].b, tail)) { next = j; chain.push(segs[j].a); break; }
      }
      if (next < 0) break;
      used.add(next); ids.push(segs[next].id);
    }
    if (chain.length >= 4 && same(chain[0], chain[chain.length - 1])) {
      const uniq = [...new Set(ids)];
      add('chain', uniq.join('+'), (segs[i].name || 'Drawn lines') + ' (' + uniq.length + ' lines)', chain.slice(0, -1), uniq);
    }
  }
  return out;
}

function highlightedShape(shapes, hit) {
  if (!hit) return null;
  const ids = Array.isArray(hit.ids) ? hit.ids
    : Array.isArray(hit.keys) ? hit.keys.map((k) => String(k).replace(/^[^:]+:/, '')) : null;
  if (ids && ids.length) {
    const want = new Set(ids.map(String));
    const exact = shapes.find((sh) => sh.ids.length === want.size && sh.ids.every((id) => want.has(String(id))));
    if (exact) return exact;
  }
  if (hit.kind && hit.id != null) {
    const key = hit.kind + ':' + hit.id, id = String(hit.id);
    return shapes.find((sh) => sh.source === key)
      || (hit.kind === 'feature' ? shapes.find((sh) => sh.kind === 'chain' && sh.ids.map(String).includes(id)) : null);
  }
  return null;
}

function chooseExisting(m, hit, tolM, shapes) {
  const fromHit = highlightedShape(shapes, hit);
  if (fromHit) return fromHit;
  let best = null;
  for (const sh of shapes) {
    const inside = pointInPoly(m.x, m.y, sh.points);
    const d = inside ? 0 : distToEdges(sh.points, m);
    if (d > tolM) continue;
    if (!best || (inside && !best.inside)
      || (inside === best.inside && (inside
        ? Math.abs(polyArea(sh.points)) < Math.abs(polyArea(best.pts))
        : d < best.d))) best = { ...sh, inside, d };
  }
  return best;
}

export function createFootprintPicker({ mounts, project, units = 'm', elements = null, tolerance = null, onStart = null, onEnd = null } = {}) {
  return function pickFootprint(opts = {}) {
    return new Promise((resolve) => {
      const currentProject = typeof project === 'function' ? project() : project;
      const unitsNow = typeof units === 'function' ? units() : units;
      if (!mounts || typeof mounts.drive !== 'function' || !currentProject) { resolve(null); return; }
      const mode = opts.mode === 'rect' ? 'rect' : 'polygon';
      const existing = opts.existing === true;
      let done = false, release = () => {}, removeOverlay = () => {};
      const finish = (result) => {
        if (done) return;
        done = true;
        try { release(); } catch { /* already released */ }
        try { removeOverlay(); } catch { /* gone */ }
        try { mounts.redraw && mounts.redraw(); } catch { /* repaint */ }
        if (typeof onEnd === 'function') { try { onEnd(); } catch { /* caller hook */ } }
        resolve(result);
      };
      if (typeof onStart === 'function') { try { onStart(); } catch { /* caller hook */ } }

      const draw = (pts, closed = false, cursor = null) => {
        if (typeof mounts.overlay !== 'function') return;
        removeOverlay = mounts.overlay((ctx, view) => {
          const screen = (p) => view.toScreen(fromMeters(p.x, unitsNow), fromMeters(p.y, unitsNow));
          const list = cursor ? [...pts, cursor] : pts;
          if (list.length >= 2) {
            ctx.save();
            ctx.beginPath();
            list.forEach((p, i) => { const s = screen(p); if (i) ctx.lineTo(s.x, s.y); else ctx.moveTo(s.x, s.y); });
            if (closed) ctx.closePath();
            ctx.strokeStyle = '#1E48C8';
            ctx.lineWidth = 2;
            ctx.setLineDash([6, 4]);
            ctx.stroke();
            if (closed) { ctx.fillStyle = 'rgba(30, 72, 200, 0.14)'; ctx.fill(); }
            ctx.restore();
          }
          for (const p of pts) {
            const s = screen(p);
            ctx.save();
            ctx.beginPath(); ctx.arc(s.x, s.y, 4, 0, Math.PI * 2);
            ctx.fillStyle = '#1E48C8'; ctx.fill();
            ctx.restore();
          }
        });
      };

      let points = [], lastClick = 0, lastPt = null;
      const rectPoints = (a, b) => [
        { x: a.x, y: a.y }, { x: b.x, y: a.y }, { x: b.x, y: b.y }, { x: a.x, y: b.y },
      ];
      const job = {
        label: existing ? 'Click a drawn line or inside a closed contour (Tab to highlight, Esc to cancel)'
          : mode === 'rect' ? 'Click two opposite corners (Esc to cancel)'
          : 'Click the footprint corners, Enter or double-click to finish, Backspace to undo, Esc to cancel',
        move(p) { if (!existing && points.length) draw(points, false, { x: toMeters(p.x, unitsNow), y: toMeters(p.y, unitsNow) }); },
        click(p, e) {
          if (existing) {
            const w = toM(p.raw || p, unitsNow);
            const tolM = typeof tolerance === 'function' ? Number(tolerance()) || 0.5 : (Number(tolerance) || 0.5);
            const hit = typeof elements === 'function' ? elements(e && e.s, p.raw || p) : null;
            const sh = chooseExisting(w, hit, tolM, siteContours(currentProject, unitsNow));
            finish(sh ? { points: sh.points, closed: true, source: sh.source, name: sh.name } : null);
            return;
          }
          const m = toM(p, unitsNow);
          const now = Date.now();
          const dbl = lastPt && now - lastClick < 350 && Math.hypot(m.x - lastPt.x, m.y - lastPt.y) < 1.0;
          lastClick = now; lastPt = m;
          if (mode === 'rect') {
            if (!points.length) { points = [m]; draw(points); }
            else { const pts = rectPoints(points[0], m); draw(pts, true); finish({ points: pts, closed: true }); }
            return;
          }
          // polygon: a double-click on the current last point finishes (and does not add a duplicate vertex)
          if (dbl && points.length >= 3) { draw(points, true); finish({ points, closed: true }); return; }
          points.push(m);
          draw(points);
        },
        key(e) {
          if (e.key === 'Enter' && mode === 'polygon' && points.length >= 3) {
            draw(points, true); finish({ points, closed: true }); return true;
          }
          if (e.key === 'Backspace' && mode === 'polygon' && points.length) {
            points.pop(); draw(points); return true;
          }
          return false;
        },
        cancel: () => finish(null),
      };
      release = mounts.drive(job);
      draw(points);
    });
  };
}
