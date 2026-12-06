/* SPDX-License-Identifier: Apache-2.0 */
/**
 * alignment-pick.js — "run the command, then pick the alignment" (0.13 FX.803, suggestion #2466): the Corridors and Sample lines
 * commands share it. DOM-free apart from the prompt, which goes through the app's own pick job (`ctx.armPick`).
 *
 *   nearestAlignment(project, w, tol) → { id, name } | null    the alignment whose centreline is nearest the world point w, within tol
 *   runOnAlignment(ctx, { prompt, done, missKey, noneKey }) → true
 *     ctx = { project: () => Project, selection: () => sel | null, armPick(label, cb, extra), say, select?({kind,id}), tol: () => world tolerance }
 *     An alignment already selected is used at once (no second pick). With none selected the prompt asks for one on the plan: a miss asks
 *     again, Esc cancels. A project without alignments says so (`noneKey`) and calls done(null) so the panel can still open.
 */
import { t } from './i18n.js';

function segDist(pts, p) {
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
    const u = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
    d = Math.min(d, Math.hypot(p.x - a.x - dx * u, p.y - a.y - dy * u));
  }
  return d;
}

export function nearestAlignment(project, w, tol) {
  let best = null, bd = tol;
  for (const a of project.state.alignments || []) {
    const al = project.alignment(a);
    const line = al.ok ? al.polyline(Infinity, Math.PI / 90) : a.pis;
    const d = segDist(line, w);
    if (d < bd) { bd = d; best = { id: a.id, name: a.name }; }
  }
  return best;
}

export function runOnAlignment(ctx, { prompt, done, noneKey = null, missKey = 'ap.pick.miss' }) {
  const P = () => ctx.project();
  const A = P().state.alignments || [];
  if (!A.length) { if (noneKey) ctx.say(t(noneKey)); done(null); return true; }
  const s = ctx.selection?.();
  if (s?.kind === 'alignment' && A.some((a) => a.id === s.id)) { done(s.id); return true; }
  const arm = () => ctx.armPick(t(prompt), (pt) => {
    const hit = nearestAlignment(P(), pt.raw || pt, ctx.tol());
    if (!hit) { arm(); ctx.say(t(missKey)); return; }
    ctx.select?.({ kind: 'alignment', id: hit.id });
    done(hit.id);
  }, { cancel: () => {} });
  arm();
  return true;
}
