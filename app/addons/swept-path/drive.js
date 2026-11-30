/* SPDX-License-Identifier: Apache-2.0 */
/**
 * drive.js — Drive with the cursor and the run on the plan (0.12 SW.4), through CivilCraft's plan mounts (window.civilcraft.mounts):
 *   drive: the first click on the plan puts the vehicle's front axle (rear axle when reversing) there; the pointer then steers it, the path it
 *          follows is the trail of the pointer (smoothed), the vehicle is drawn where the pointer is with the swath behind it; R turns forward to
 *          reversing and back, Backspace takes the last bit of the trail back, a second click or Enter ends the run, Escape drops it.
 *          The steering limit is the engine's: a trail that turns tighter than the vehicle can is flagged (Run table and Problems), never hidden.
 *   overlay: the last run (the swath, the body at the slider) stays drawn on the plan while "Show on the plan" is on.
 * Nothing is drawn into the project until Stamp is pressed (one undo step, as before).
 */
const MIN_FRAMES = 2;

export function mountDrive(ctx, { vehicle, units, mode, adopt, say }) {
  const { SP, t } = ctx;
  const M = () => window.civilcraft && window.civilcraft.mounts;
  let release = null, trail = [], rev = false, preview = null, stamp = 0, busyAt = 0;
  const st = { driving: false };

  const minStep = () => { const v = vehicle(); const cv = v && SP.coreVehicle ? SP.coreVehicle(v, units()) : null; return Math.max(units() === 'm' ? 0.25 : 0.8, (cv?.wheelbase || (units() === 'm' ? 4 : 13)) * 0.12); };
  const smooth = (P) => (P.length > 2 ? SP.chaikinPath(P, 2) : P);
  function compute(final) {
    const v = vehicle(); if (!v || trail.length < MIN_FRAMES) return null;
    const res = SP.run(v, smooth(trail), { units: units(), mode: rev ? 'reverse' : 'forward', envelope: !!final });
    return res.ok ? res : null;
  }
  function end(keep) {
    if (release) { release(); release = null; }
    st.driving = false;
    const res = keep ? compute(true) : null;
    if (res) adopt({ res, path: smooth(trail), mode: rev ? 'reverse' : 'forward' });
    else if (keep) say(t('sp.drive.short'));
    trail = []; preview = null; ctx.driveState = null; M()?.redraw();
    if (!keep) say(t('sp.drive.dropped'));
  }
  function start() {
    const m = M(); if (!m) return say(t('sp.drive.nomount'));
    if (!vehicle()) return say(t('sp.err.nopath'));
    rev = mode() === 'reverse'; trail = []; preview = null; st.driving = true;
    release = m.drive({
      label: t('sp.drive.label'),
      move(p) {
        if (!trail.length) return;
        const last = trail[trail.length - 1];
        if (Math.hypot(p.x - last.x, p.y - last.y) >= minStep()) trail.push({ x: p.x, y: p.y });
        const now = performance.now();
        if (now - busyAt > 60) { busyAt = now; preview = compute(false); ctx.driveState = { trail, preview, rev, cursor: p }; }
      },
      click(p) { if (!trail.length) { trail.push({ x: p.x, y: p.y }); ctx.driveState = { trail, preview: null, rev, cursor: p }; say(t('sp.drive.going')); } else { trail.push({ x: p.x, y: p.y }); end(true); } },
      key(e) {
        const k = e.key;
        if (k === 'r' || k === 'R') { rev = !rev; preview = compute(false); ctx.driveState = { trail, preview, rev, cursor: trail[trail.length - 1] }; say(t(rev ? 'sp.drive.rev' : 'sp.drive.fwd')); return true; }
        if (k === 'Enter') { end(true); return true; }
        if (k === 'Backspace') { trail.splice(Math.max(1, trail.length - 4)); preview = compute(false); ctx.driveState = { trail, preview, rev, cursor: trail[trail.length - 1] }; return true; }
        return false;
      },
      cancel() { release = null; st.driving = false; trail = []; preview = null; ctx.driveState = null; say(t('sp.drive.dropped')); },
    });
  }
  const finish = () => { if (st.driving) end(true); };
  const stop = () => { if (st.driving) end(false); };
  return { start, finish, stop, st, trail: () => trail };
}

/** The overlay: the live drive (trail, vehicle at the pointer, the bodies behind it) and the last run (swath, body at the slider). */
export function planOverlay(ctx) {
  return (c2d, view) => {
    const S = (p) => view.toScreen(p.x, p.y);
    const poly = (P, close) => { c2d.beginPath(); P.forEach((p, i) => { const q = S(p); i ? c2d.lineTo(q.x, q.y) : c2d.moveTo(q.x, q.y); }); if (close) c2d.closePath(); };
    const C = view.colors || {}, ink = C.action || '#2f6fda', warm = C.orange || '#d9822b';
    const d = ctx.driveState;
    if (d && d.trail.length) {
      c2d.setLineDash([6, 4]); c2d.strokeStyle = ink; c2d.lineWidth = 1.5; poly(d.trail, false); c2d.stroke(); c2d.setLineDash([]);
      const res = d.preview;
      if (res && res.frames.length) {
        const k = Math.max(1, Math.ceil(res.frames.length / 40)); c2d.strokeStyle = warm; c2d.lineWidth = 1; c2d.globalAlpha = 0.35;
        res.frames.forEach((f, i) => { if (i % k === 0) for (const B of f.bodies) { poly(B, true); c2d.stroke(); } });
        c2d.globalAlpha = 1; c2d.lineWidth = 2.2; c2d.fillStyle = 'rgba(217,130,43,.2)';
        for (const B of res.frames[res.frames.length - 1].bodies) { poly(B, true); c2d.fill(); c2d.stroke(); }
        if (res.problems?.length) { c2d.fillStyle = '#c0392b'; const q = S(d.trail[d.trail.length - 1]); c2d.beginPath(); c2d.arc(q.x, q.y, 5, 0, 7); c2d.fill(); }
      }
      return;
    }
    const L = ctx.last;
    if (!L || ctx.showOnPlan === false || !L.res?.frames?.length) return;
    if (L.res.envelope?.loops) { c2d.fillStyle = warm; c2d.globalAlpha = 0.16; c2d.beginPath(); for (const lp of L.res.envelope.loops) lp.forEach((p, i) => { const q = S(p); i ? c2d.lineTo(q.x, q.y) : c2d.moveTo(q.x, q.y); }); c2d.fill('evenodd'); c2d.globalAlpha = 1; }
    const f = L.res.frames[Math.min(ctx.planIndex ?? 0, L.res.frames.length - 1)];
    c2d.strokeStyle = ink; c2d.lineWidth = 2; c2d.fillStyle = 'rgba(217,130,43,.2)';
    for (const B of f.bodies) { poly(B, true); c2d.fill(); c2d.stroke(); }
  };
}
