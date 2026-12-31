/* SPDX-License-Identifier: Apache-2.0 */
/**
 * jobxml-import.js — a JobXML survey file (.jxl, .xml) brought into the project's points through the Import points dialog.
 * collector.js reads the field book and reduces the shots; here are the dialog's words, the unit conversion and the one Undo step.
 *
 *   isJobXml(head) → the start of a file is a JobXML job (a LandXML file never is)
 *   putPoints(project, points, fileName) → the points in as one undo step
 *   importJobXml(ctx, text, name, { refused, fitAll })
 *
 * Lengths are taken as metres (what the format stores, whatever units the job shows; the person can choose another) and converted to the
 * project unit. An import replaces the survey points, as a point file does, and one Undo brings the earlier ones back.
 */
import { sniff, readCollector, jobPoints } from './collector.js';
import { t } from './i18n.js';
import { num, el } from './ui-util.js';
import { fixed, METRES_PER } from './units.js';
import { listFactor } from './terrain.js';

export const isJobXml = (head) => sniff(head) === 'jobxml' && !/<\s*LandXML/.test(head);

const FILE_METRES = { m: 1, usft: METRES_PER.USSurveyFoot, ft: METRES_PER.foot };

function reason(p) {
  const id = p.id || t('cv.jx.noname'), station = p.station || t('cv.jx.noname');
  switch (p.code) {
    case 'col.xml': return t('cv.jx.p.xml', { why: p.message });
    case 'col.damaged': return t('cv.jx.p.damaged', { id });
    case 'col.hi': return t('cv.jx.p.hi', { id });
    case 'col.shot': return t('cv.jx.p.shot', { id });
    case 'col.order': return t('cv.jx.p.order', { id });
    case 'col.nostation': return t('cv.jx.p.nostation', { station, count: num(p.n) });
    case 'col.nobacksight': return t('cv.jx.p.nobacksight', { station, count: num(p.n) });
    default: return t('cv.jx.p.nocoords', { id });
  }
}

/** The points into the project as ONE undo step, in place of the ones there (as a point file does). A surface TIN is not part of the history, so
 *  the step keeps the one it replaced and Undo brings it back. */
export function putPoints(p, pts, name) {
  const was = p.state.surface.tin, had = p.points.length;
  const done = p.editPoints(t('cv.jx.undo'), (_, s) => {
    s.surface.tin = null;
    if (!had && !s.alignments.length && s.name === t('project.untitled')) s.name = name.replace(/\.[^.]+$/, '').slice(0, 120);
    return pts.map((q) => ({ ...q }));
  });
  if (!done) return false;
  if (was) { const step = p.undoStack[p.undoStack.length - 1]; step.tin = was; step.tinSet = true; p.cache.clear(); }
  p.pointsFile = name;
  return true;
}

export function importJobXml(ctx, text, name, { refused, fitAll }) {
  const { ui, say, refresh, refocus } = ctx;
  const job = readCollector(text, { format: 'jobxml' }), got = jobPoints(job);
  const dlg = ui.imp, $d = (s) => dlg.querySelector(s);
  const own = [...dlg.querySelectorAll('[data-imp-unit],[data-imp-unit-label]')];
  const csv = [...dlg.querySelectorAll('[data-imp-format],label[for="cv-imp-format"]')];
  let pts = [];
  const projectUnit = () => (ctx.project.state.units === 'm' ? 'm' : 'ft');
  const show = () => {
    const from = $d('[data-imp-unit]').value, to = projectUnit(), { k, said } = listFactor(from, FILE_METRES[from], ctx.project);
    pts = got.points.map((p) => ({ ...p, x: p.x * k, y: p.y * k, z: p.z === null ? null : p.z * k }));
    const head = pts.length ? [t('cv.jx.read', { count: num(pts.length), stored: num(got.stored), reduced: num(got.reduced) })] : [t('cv.jx.none')];
    head.push(t(from === 'm' ? 'cv.jx.units.m' : 'cv.jx.units.other', { from: t('cv.jx.unit.' + from), to: t('units.' + to) }), said);
    if (job.shownUnits) head.push(t('cv.jx.units.shown', { shown: job.shownUnits }));
    if (got.checks) head.push(t('cv.jx.checks', { count: num(got.checks) }));
    if (got.repeats) head.push(t('cv.jx.repeats', { count: num(got.repeats) }));
    if (got.unnamed) head.push(t('cv.jx.unnamed', { count: num(got.unnamed) }));
    if (job.noTargetHeight) head.push(t('cv.jx.notarget', { count: num(job.noTargetHeight) }));
    head.push(t('cv.jx.tried'));
    $d('[data-imp-summary]').textContent = head.join(' ');
    $d('[data-imp-preview]').replaceChildren(pts.length ? el('table', { className: 'cv-table' },
      el('thead', {}, el('tr', {}, ...[t('sk.c.point'), t('pt.props.northing'), t('pt.props.easting'), t('pt.props.elev'), t('pt.props.desc')].map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', {}, ...pts.slice(0, 12).map((p) => el('tr', {}, el('td', {}, p.n), el('td', { className: 'num' }, fixed(p.y, 3)), el('td', { className: 'num' }, fixed(p.x, 3)), el('td', { className: 'num' }, p.z === null ? '—' : fixed(p.z, 3)), el('td', {}, p.d))))) : '');
    const n = got.problems.length;
    $d('[data-imp-bad]').replaceChildren(n ? el('div', { className: 'cv-report' }, el('p', {}, t('cv.jx.bad.head')), el('ul', {}, ...got.problems.slice(0, 25).map((p) => el('li', {}, reason(p)))), n > 25 ? el('p', {}, t('cv.imp.bad.more', { count: num(n - 25) })) : '') : '');
    $d('[data-imp-ok]').disabled = !pts.length;
  };

  $d('[data-imp-file]').textContent = name;
  for (const n of csv) n.hidden = true;
  for (const n of own) n.hidden = false;
  for (const n of dlg.querySelectorAll('[data-imp-second],[data-imp-second-label],[data-imp-second-note]')) n.hidden = true;
  $d('[data-imp-unit]').value = 'm';
  show();
  $d('[data-imp-unit]').onchange = show;
  $d('[data-imp-ok]').onclick = () => {
    dlg.close('ok');
    const p = ctx.project, replacing = p.points.length;
    if (!putPoints(p, pts, name)) return;
    ctx.lastReport = got.problems.length ? got.problems.map(reason) : null;
    ctx.sel = null; ctx.selPvi = -1; ctx.picked.clear();
    refresh(); fitAll();
    const sf = ctx.eg().surface;
    const counts = { n: pts.length, count: num(pts.length), file: name, tris: sf ? num(sf.nT) : '' };
    say(t(sf ? (replacing ? 'cv.imp.replaced.sf' : 'cv.imp.imported.sf') : (replacing ? 'cv.imp.replaced' : 'cv.imp.imported'), counts) + ' ' + t('cv.imp.mark') + ' ' + t('cv.jx.undo.note'));
  };
  for (const b of dlg.querySelectorAll('[data-close]')) b.onclick = () => dlg.close('cancel');
  dlg.onclose = () => {   // the dialog is shared with point files: put its own rows back
    for (const n of csv) n.hidden = false;
    for (const n of own) n.hidden = true;
    refocus();
  };
  dlg.showModal();
  if (pts.length) $d('[data-imp-ok]').focus(); else refused();
}
