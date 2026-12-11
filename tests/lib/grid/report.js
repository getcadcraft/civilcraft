/* SPDX-License-Identifier: Apache-2.0 */
/**
 * report.js — the Grid study results as a CSV file and as a Markdown calculation page (0.12 EC.11; DOM-free). The page is also offered to
 * SuperCad Studio's report binder (the same hook the Pool generator uses: globalThis.ccBinderPages + the 'cc-binder-pages' event).
 */
const fx = (v, d = 3) => (Number.isFinite(v) ? Number(v).toFixed(d) : '');
const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?([eE][+-]?\d+)?$/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const md = (v) => String(v ?? '').replace(/[|\\`*_<>[\]]/g, (c) => '\\' + c).replace(/\s+/g, ' ');

export function reportCsv(net, res, t) {
  const rows = [[t('gridstudy.report.title'), net.name], [t('gridstudy.notice')], []];
  if (res.lf && res.lf.ok) {
    rows.push([t('gridstudy.sec.lf')], [t('gridstudy.col.id'), t('gridstudy.col.Vpu'), t('gridstudy.col.kVres'), t('gridstudy.col.angle'), t('gridstudy.col.Pg'), t('gridstudy.col.Qg')]);
    for (const b of res.lf.buses) rows.push([b.id, fx(b.V, 5), b.kV === null ? '' : fx(b.kV, 4), fx(b.theta, 4), fx(b.Pg, 4), fx(b.Qg, 4)]);
    rows.push([], [t('gridstudy.col.id'), t('gridstudy.col.Pf'), t('gridstudy.col.Qf'), t('gridstudy.col.Pt'), t('gridstudy.col.Qt'), t('gridstudy.col.loss')]);
    for (const l of res.lf.branches) rows.push([l.id, fx(l.Pf, 4), fx(l.Qf, 4), fx(l.Pt, 4), fx(l.Qt, 4), fx(l.loss, 5)]);
  }
  if (res.faults && res.faults.rows.length) {
    rows.push([], [t('gridstudy.sec.sc')], [t('gridstudy.col.bus'), t('gridstudy.col.fault'), t('gridstudy.col.Ik'), t('gridstudy.col.ip'), t('gridstudy.col.Ith'), t('gridstudy.col.Sk'), 'kappa', 'c']);
    for (const x of res.faults.rows) rows.push(x.none ? [x.bus, t('gridstudy.fault.' + x.type), t('gridstudy.sc.noearth')] : [x.bus, t('gridstudy.fault.' + x.type), fx(x.Ik, 4), fx(x.ip, 4), fx(x.Ith, 4), fx(x.Sk, 2), fx(x.kappa, 4), fx(x.c, 2)]);
  }
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

export function reportMd(net, res, t) {
  const out = ['# ' + md(t('gridstudy.report.title')) + ': ' + md(net.name || ''), '', '> ' + md(t('gridstudy.notice')), '', md(t('gridstudy.report.net', { buses: net.buses.length, branches: net.branches.length, gens: net.gens.length, base: net.baseMVA, hz: net.hz })), ''];
  const table = (head, rows) => { out.push('| ' + head.map(md).join(' | ') + ' |', '|' + head.map(() => '---').join('|') + '|', ...rows.map((r) => '| ' + r.map(md).join(' | ') + ' |'), ''); };
  if (res.lf && res.lf.ok) {
    out.push('## ' + md(t('gridstudy.sec.lf')), '', md(t('gridstudy.lf.summary', { n: res.lf.iterations, slackP: fx(res.lf.slack.P, 2), slackQ: fx(res.lf.slack.Q, 2), lossP: fx(res.lf.loss.P, 3), load: fx(res.lf.load.P, 2) })), '');
    table([t('gridstudy.col.id'), t('gridstudy.col.Vpu'), t('gridstudy.col.angle'), t('gridstudy.col.Pg'), t('gridstudy.col.Qg')], res.lf.buses.map((b) => [b.id, fx(b.V, 4), fx(b.theta, 3), fx(b.Pg, 2), fx(b.Qg, 2)]));
    table([t('gridstudy.col.id'), t('gridstudy.col.Pf'), t('gridstudy.col.Qf'), t('gridstudy.col.loss')], res.lf.branches.map((l) => [l.id, fx(l.Pf, 2), fx(l.Qf, 2), fx(l.loss, 3)]));
  }
  if (res.faults && res.faults.rows.length) {
    out.push('## ' + md(t('gridstudy.sec.sc')), '', md(t('gridstudy.sc.far')), '', md(t('gridstudy.sc.unread')), '');
    table([t('gridstudy.col.bus'), t('gridstudy.col.fault'), t('gridstudy.col.Ik'), t('gridstudy.col.ip'), t('gridstudy.col.Ith'), 'κ', 'c'], res.faults.rows.map((x) => (x.none ? [x.bus, t('gridstudy.fault.' + x.type), t('gridstudy.sc.noearth'), '', '', '', ''] : [x.bus, t('gridstudy.fault.' + x.type), fx(x.Ik, 3), fx(x.ip, 3), fx(x.Ith, 3), fx(x.kappa, 3), fx(x.c, 2)])));
  }
  if (res.stab && res.stab.ok) out.push('## ' + md(t('gridstudy.sec.stab')), '', md(t(res.stab.stable ? 'gridstudy.stab.stable' : 'gridstudy.stab.lost.short', { spread: fx(res.stab.spread, 1) })) + (res.stab.cct != null ? ' ' + md(t('gridstudy.stab.cct.done', { cct: fx(res.stab.cct, 3) })) : ''), '');
  if (res.plant) out.push('## ' + md(t('gridstudy.sec.plant')), '', md(t('gridstudy.plant.done', { pv: fx(res.plant.pv, 0), ss: fx(res.plant.selfSufficiency * 100, 1) })), '');
  out.push(md(t('gridstudy.aid')), '');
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
