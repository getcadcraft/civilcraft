/* SPDX-License-Identifier: Apache-2.0 */
/**
 * report.js — the Lightning, earthing and busbars results as a Markdown calculation page, a CSV file and a JSON project file (0.12 EC.13; DOM-free).
 * The page is also offered to SuperCad Studio's report binder (globalThis.ccBinderPages + the 'cc-binder-pages' event, as the Pool generator and Grid study do).
 */
import { clean } from './model.js';
import { SOURCES, UNREAD } from './standards.js';

const fx = (v, d = 2) => (Number.isFinite(v) ? Number(v).toFixed(d) : '');
export const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?([eE][+-]?\d+)?$/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const md = (v) => String(v ?? '').replace(/[|\\`*_<>[\]]/g, (c) => '\\' + c).replace(/\s+/g, ' ');
export const FORMAT = 'cadcraft-substation';

/** The project file: the typed values only (results are recomputed on opening). */
export function exportState(state) { return JSON.stringify({ format: FORMAT, version: 1, state: clean(state) }, null, 1); }
export function importState(text) {
  let j; try { j = JSON.parse(text); } catch { return { ok: false, error: 'json' }; }
  if (!j || j.format !== FORMAT || !j.state || typeof j.state !== 'object') return { ok: false, error: 'format' };
  return { ok: true, state: clean(j.state) };
}

export function reportCsv(res, t) {
  const rows = [[t('substation.report.title')], [t('substation.aid')], []];
  const e = res.earthing;
  if (e && e.ok) {
    rows.push([t('substation.sec.earthing')], [t('substation.col.quantity'), t('substation.col.value'), t('substation.col.limit'), t('substation.col.verdict')],
      [t('substation.e.Rg'), fx(e.Rg, 4), '', ''], [t('substation.e.GPR'), fx(e.GPR, 1), fx(e.Etouch, 1), t(e.checks.gpr.pass ? 'substation.pass' : 'substation.fail')],
      [t('substation.e.Em'), fx(e.Em, 1), fx(e.Etouch, 1), t(e.checks.touch.pass ? 'substation.pass' : 'substation.fail')], [t('substation.e.Es'), fx(e.Es, 1), fx(e.Estep, 1), t(e.checks.step.pass ? 'substation.pass' : 'substation.fail')], []);
  }
  const g = res.rigid;
  if (g && g.ok) rows.push([t('substation.sec.busbar') + ' ' + t('substation.rigid')], [t('substation.b.Fm'), fx(g.Fm, 0)], [t('substation.b.sigmaTot'), fx(g.sigmaTot / 1e6, 2), fx(g.limitTot / 1e6, 2), t(g.passes ? 'substation.pass' : 'substation.fail')], [t('substation.b.Fd'), fx(g.Fd, 0)], []);
  const f = res.flexible;
  if (f && f.ok) rows.push([t('substation.sec.busbar') + ' ' + t('substation.flexible')], [t('substation.b.Ft'), fx(f.Ft, 0)], [t('substation.b.Ff'), f.Ff === null ? '' : fx(f.Ff, 0)], [t('substation.b.bh'), f.bh === null ? '' : fx(f.bh, 2)], []);
  const l = res.lightning;
  if (l && l.ok) rows.push([t('substation.sec.lightning')], [t('substation.l.class'), l.cls], [t('substation.l.r'), fx(l.radius, 0)], [t('substation.l.contacts'), l.nContacts], [t('substation.l.fraction'), fx(l.fraction * 100, 1)], []);
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

export function reportMd(res, t) {
  const out = ['# ' + md(t('substation.report.title')), '', '> ' + md(t('substation.aid')), ''];
  const table = (head, rows) => { out.push('| ' + head.map(md).join(' | ') + ' |', '|' + head.map(() => '---').join('|') + '|', ...rows.map((r) => '| ' + r.map(md).join(' | ') + ' |'), ''); };
  const l = res.lightning;
  if (l && l.ok) {
    out.push('## ' + md(t('substation.sec.lightning')), '', md(t(l.protectedSphere ? 'substation.l.safe' : 'substation.l.exposed', { n: l.regions.length, pct: fx(l.fraction * 100, 1), z: fx(l.zMaxExposed, 1), r: fx(l.radius, 0), cls: l.cls })), '', md(t('substation.l.accuracy', { h: fx(l.h, 2) })), '');
    if (l.regions.length) table([t('substation.col.x'), t('substation.col.y'), t('substation.col.z'), t('substation.col.points')], l.regions.slice(0, 30).map((g) => [fx(g.at[0], 1), fx(g.at[1], 1), fx(g.at[2], 1), g.n]));
  }
  const e = res.earthing;
  if (e && e.ok) {
    out.push('## ' + md(t('substation.sec.earthing')), '');
    table([t('substation.col.quantity'), t('substation.col.value'), t('substation.col.limit'), t('substation.col.verdict')], [
      [t('substation.e.Rg'), fx(e.Rg, 4) + ' ohm', '', ''], [t('substation.e.GPR'), fx(e.GPR, 1) + ' V', fx(e.Etouch, 1) + ' V', t(e.checks.gpr.pass ? 'substation.pass' : 'substation.fail')],
      [t('substation.e.Em'), fx(e.Em, 1) + ' V', fx(e.Etouch, 1) + ' V', t(e.checks.touch.pass ? 'substation.pass' : 'substation.fail')], [t('substation.e.Es'), fx(e.Es, 1) + ' V', fx(e.Estep, 1) + ' V', t(e.checks.step.pass ? 'substation.pass' : 'substation.fail')]]);
  }
  const g = res.rigid;
  // i18n-ignore: a unit symbol
  if (g && g.ok) { out.push('## ' + md(t('substation.sec.busbar') + ' ' + t('substation.rigid')), ''); table([t('substation.col.quantity'), t('substation.col.value')], [[t('substation.b.Fm'), fx(g.Fm, 0) + ' N'], [t('substation.b.sigmaTot'), fx(g.sigmaTot / 1e6, 2) + ' N/mm2 (limit ' + fx(g.limitTot / 1e6, 1) + ')'], [t('substation.b.Fd'), fx(g.Fd, 0) + ' N']]); }
  const f = res.flexible;
  if (f && f.ok) { out.push('## ' + md(t('substation.sec.busbar') + ' ' + t('substation.flexible')), ''); table([t('substation.col.quantity'), t('substation.col.value')], [[t('substation.b.Ft'), fx(f.Ft, 0) + ' N'], [t('substation.b.Ff'), f.Ff === null ? '' : fx(f.Ff, 0) + ' N'], [t('substation.b.bh'), f.bh === null ? '' : fx(f.bh, 2) + ' m']]); }
  out.push('## ' + md(t('substation.sec.sources')), '', md(t('substation.sources.lede')), '');
  for (const s of Object.values(SOURCES)) out.push('- ' + md(s.title));
  out.push('', md(t('substation.unread.lede')), '');
  for (const u of UNREAD) out.push('- ' + md(u.where + ': ' + u.what + ' ' + u.treatment));
  out.push('', md(t('substation.aid')), '');
  return out.join('\n');
}

export function offerBinderPage(page) {
  const g = globalThis, list = (g.ccBinderPages ||= []);
  const old = list.findIndex((p) => p && p.id === page.id);
  if (old >= 0) list.splice(old, 1);
  list.push(page);
  const say = () => { try { if (typeof g.dispatchEvent === 'function' && typeof g.Event === 'function') g.dispatchEvent(new g.Event('cc-binder-pages')); } catch { /* no page */ } };
  say();
  return () => { const i = list.indexOf(page); if (i >= 0) list.splice(i, 1); say(); };
}
