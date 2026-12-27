/* SPDX-License-Identifier: Apache-2.0 */
/**
 * building-site-pick.js — graphical footprint input for ТЗ-004.02 (api.model.pickFootprint).
 *
 * Reuses CivilCraft's plan mounts (0.12 SW.4): mounts.drive takes plan clicks/keys and mounts.overlay
 * draws the in-progress shape. Returns project metres; Escape cancels with null. No text coordinate
 * entry is required.
 */

import { toMeters, fromMeters, pointInPoly, polyArea } from './building-site.js';

const toM = (p, units) => ({ x: toMeters(p.x, units), y: toMeters(p.y, units) });

function existingShapes(project, units) {
  const s = (project && project.state) || {};
  const out = [];
  for (const p of s.pads || []) if (Array.isArray(p.pts) && p.pts.length >= 3) out.push({ kind: 'pad', id: p.id, name: p.name || p.id, pts: p.pts.map((q) => toM(q, units)) });
  for (const f of s.features || []) if (f.closed && Array.isArray(f.pts) && f.pts.length >= 3) out.push({ kind: 'feature', id: f.id, name: f.name || f.id, pts: f.pts.map((q) => toM(q, units)) });
  for (const r of s.parcels || []) if (Array.isArray(r.pts) && r.pts.length >= 3) out.push({ kind: 'parcel', id: r.id, name: r.name || r.id, pts: r.pts.map((q) => toM(q, units)) });
  return out;
}

export function createFootprintPicker({ mounts, project, units = 'm', onStart = null, onEnd = null } = {}) {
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
        label: existing ? 'Click an existing closed line (Esc to cancel)'
          : mode === 'rect' ? 'Click two opposite corners (Esc to cancel)'
          : 'Click the footprint corners, Enter or double-click to finish, Backspace to undo, Esc to cancel',
        move(p) { if (!existing && points.length) draw(points, false, { x: toMeters(p.x, unitsNow), y: toMeters(p.y, unitsNow) }); },
        click(p) {
          const m = toM(p, unitsNow);
          if (existing) {
            const shapes = existingShapes(currentProject, unitsNow);
            let best = null;
            for (const sh of shapes) {
              if (pointInPoly(m.x, m.y, sh.pts) && (!best || Math.abs(polyArea(sh.pts)) < Math.abs(polyArea(best.pts)))) best = sh;
            }
            finish(best ? { points: best.pts, closed: true, source: best.kind + ':' + best.id, name: best.name } : null);
            return;
          }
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
