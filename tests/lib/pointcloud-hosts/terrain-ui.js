/* SPDX-License-Identifier: Apache-2.0 */
/**
 * terrain-ui.js — the "Make terrain" fold of the Point clouds add-on, BimCraft only (0.13 FX.719, SITE-SPEC 2.3 item 2). Canonical in lib/pointcloud-hosts/,
 * copied to bimcraft/dev/addons/pointcloud/terrain-ui.js by tools/pointcloud-adapters/sync.mjs (the way classify-ui.js is handled). It sits after Classify:
 *   class-2 points → the engine's groundSurface (lowest point per cell of the spacing field) → host.makeTerrain({ points, unit: 'm', detail, baseMode,
 *   thickness, source: 'pointcloud' }) = the page's Terrain tool (window.ccBimTerrain.fromPoints, lane A), which asks the unit / CRS / datum questions and
 *   "Replace the terrain?" itself. The report says how many ground points were kept of how many were seen, and how far the cloud's ground points lie
 *   from the made surface (RMS, in millimetres). Numbers from this data, not a certificate.
 */
import { el, field, numInput, select, progressRow } from './ui.js';
import { fmtN } from './ctx.js';

export const DETAILS = [20000, 50000, 100000, 200000];

export function mountTerrainFold(ctx, host) {
  const t = ctx.t;
  const spacing = numInput(1, { min: 0.1, step: 0.1, 'data-pcx-tr-spacing': '' });
  const detail = select(DETAILS.map((n) => [n, fmtN(n)]), 100000, { 'data-pcx-tr-detail': '' });
  const body = select([['below', t('pcx.tr.body.below')], ['thickness', t('pcx.tr.body.thick')]], 'below', { 'data-pcx-tr-body': '' });
  const thick = numInput(300, { min: 10, step: 10, 'data-pcx-tr-thick': '' });
  const thickField = field(t('pcx.tr.thick'), thick);
  const run = el('button', { type: 'button', className: 'btn-plot', disabled: true, 'data-pcx-tr-run': '' }, t('pcx.tr.run'));
  const report = el('div', { className: 'pc-note', 'data-pcx-tr-report': '', role: 'status' });
  let ctl = null;
  const prog = progressRow(t('pc.cancel'), () => ctl && ctl.abort());
  prog.row.setAttribute('data-pcx-tr-progress', '');
  const showThick = () => { thickField.hidden = body.value !== 'thickness'; };
  body.addEventListener('change', showThick); showThick();
  const sync = () => { run.disabled = !ctx.cloud || !!ctl; };
  ctx.on('cloud', () => { report.replaceChildren(); sync(); });

  run.addEventListener('click', async () => {
    ctl = new AbortController(); sync(); report.replaceChildren();
    try {
      const progress = (f) => prog.set(f * 0.7, Math.round(f * 100) + ' %');
      const g = await ctx.PC.groundSurface(ctx.cloud, { spacing: Math.max(0.1, Number(spacing.value) || 1), mode: 'lowest', classes: [2], signal: ctl.signal, progress });
      const S = g.surface, points = [];
      for (let i = 0; i < S.X.length; i++) points.push({ x: S.X[i] + S.ox, y: S.Y[i] + S.oy, z: S.Z[i] });
      const r = await ctx.PC.residuals(ctx.cloud, S, { cell: 1, tolerance: 0.15, signal: ctl.signal, progress: (f) => prog.set(0.7 + f * 0.3, Math.round(f * 100) + ' %') });
      prog.hide();
      const out = await host.makeTerrain({ points, unit: 'm', detail: Number(detail.value), baseMode: body.value, thickness: Number(thick.value), source: 'pointcloud' });
      if (out === null || out === false) { report.append(el('div', {}, t('pcx.tr.cancelled'))); }
      else report.append(el('div', { 'data-pcx-tr-done': points.length, 'data-pcx-tr-rms': Math.round(r.stats.rms * 1000) },
        t('pcx.tr.done', { kept: fmtN(g.report.kept), seen: fmtN(g.report.seen), rms: fmtN(Math.round(r.stats.rms * 1000)) })));
    } catch (e) {
      prog.hide();
      const k = e && typeof e.message === 'string' && /^res\.err\./.test(e.message) ? e.message : null;
      report.append(el('div', {}, ctx.isAbort(e) ? t('pc.stopped') : k ? t(k) : ctx.err(e)));
    }
    ctl = null; sync();
  });

  return el('details', { open: true, 'data-pc-sec': 'terrain' }, el('summary', {}, t('pcx.tr.sec')),
    el('p', { className: 'pc-note' }, t('pcx.tr.what')),
    field(t('pcx.tr.spacing'), spacing, t('pcx.tr.spacing.hint')),
    field(t('pcx.tr.detail'), detail, t('pcx.tr.detail.hint')),
    field(t('pcx.tr.body'), body), thickField,
    el('div', { className: 'pc-row' }, run), prog.row, report);
}
