/* SPDX-License-Identifier: Apache-2.0 */
/**
 * record.js — the Building record (0.12.1 DOME.13, lane pitfalls; problems 6 and 7: "can it be inspected, repaired and adapted in thirty years?").
 * Host-free. A Markdown page for whoever works on the building later, made only from data the engine already has: the shell's geometry and thicknesses, every opening
 * (built, and kept for later) with its frame, every penetration and service zone with coordinates, the bar layout summary and where bars stop and trim bars lie, the ring
 * beam and dowels, the spec lines in force, the files that belong with it, and a plain page "before you cut or drill". Every string is a text key `dome.rec.*`.
 * Rows of the tables begin with a mark a person (or a test) can find: O1, O2 for openings, S1 for penetrations, Z1 for zones, and T for trim bars.
 *   buildingRecord(result, t, system, opt)  -> Markdown text      servicesCsv(result, t, system) -> CSV text
 */
import { lengthText } from './units.js';
import { cleanServiceInput } from './services.js';

const md = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const q = (s) => { const x = String(s ?? ''); return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };

/** → Markdown. opt = { date: 'YYYY-MM-DD', files: [names] }. */
export function buildingRecord(result, t, system = 'metric', opt = {}) {
  const d = result.design, M = result.built.metrics, L = (mm) => lengthText(mm, system), out = [];
  const ops = result.dome.openings || [], S = result.services, later = result.later;
  const row = (...c) => '| ' + c.map(md).join(' | ') + ' |';
  const head = (...c) => [row(...c), row(...c.map(() => '---'))];
  out.push('# ' + t('dome.rec.title', { name: d.name }), '', opt.date ? t('dome.rec.date', { date: opt.date }) : '', '', '> ' + t('dome.notice'), '');
  // 1. the shell
  out.push('## ' + t('dome.rec.shell'), '');
  out.push(...head(t('dome.rec.item'), t('dome.rec.value')));
  out.push(row(t('dome.f.shape'), t('dome.opt.shape.' + d.shape) + (d.plan && d.plan !== 'round' ? ', ' + t('dome.opt.plan.' + d.plan) : '')));
  out.push(row(t('dome.f.diameter'), L(d.diameter)), row(t('dome.f.height'), L(d.height)), row(t('dome.f.stem'), L(d.stem || 0)));
  out.push(row(t('dome.f.shell'), L(d.shell)), row(t('dome.f.thicken'), L(d.thicken)), row(t('dome.f.foam'), L(d.foam)), row(t('dome.f.membrane'), L(d.membrane)));
  out.push(row(t('dome.f.concreteMPa'), d.concreteMPa + ' MPa (' + t('dome.from.' + (result.basis.concreteMPa ? result.basis.concreteMPa.from : 'start')) + ')'), row(t('dome.f.cover'), L(d.cover)));
  out.push(row(t('dome.rec.inside'), L(2 * M.floorRadius) + ', ' + L(M.clearHeight)));
  if (d.frameWidth > 0 && d.frameExtra > 0) out.push(row(t('dome.rec.frames'), t('dome.rec.framesare', { width: L(d.frameWidth), extra: L(d.frameExtra) })));
  out.push('');
  // 2. openings
  out.push('## ' + t('dome.rec.openings'), '');
  if (!ops.length) out.push(t('dome.rec.noopenings'), '');
  else {
    out.push(...head(t('dome.rec.mark'), t('dome.o.kind'), t('dome.o.az'), t('dome.o.width'), t('dome.o.height'), t('dome.o.sill'), t('dome.o.head'), t('dome.rec.state')));
    ops.forEach((o, i) => out.push(row('O' + (i + 1), t('dome.opt.kind.' + o.kind), (Math.round(o.az * 10) / 10) + '°', L(o.width), L(o.height), L(o.sill), t('dome.opt.head.' + (o.head || 'flat')) + (o.entry > 0 ? ', ' + t('dome.rec.entry', { out: L(o.entry) }) : '') + (o.hood > 0 ? ', ' + t('dome.rec.hood', { out: L(o.hood) }) : ''), o.later ? t('dome.rec.later') : t('dome.rec.built'))));
    out.push('');
    if (later && later.items.length) out.push(t('dome.rec.laterhow', { n: later.items.length, frame: (later.frameVolume / 1e9).toFixed(2), trim: later.trim.length }), '');
  }
  // 3. penetrations and zones
  out.push('## ' + t('dome.rec.services'), '');
  if (!S || (!S.items.length && !S.zones.length)) out.push(t('dome.rec.noservices'), '');
  else {
    out.push(t('dome.rec.sleeves'), '');
    if (S.items.length) {
      out.push(...head(t('dome.rec.mark'), t('dome.svc.kind'), t('dome.svc.dia'), t('dome.svc.where'), t('dome.o.az'), t('dome.rec.height'), t('dome.rec.xyz')));
      for (const it of S.items) out.push(row('S' + it.n, t('dome.opt.svc.' + it.kind), L(it.dia), t('dome.opt.where.' + it.where), (Math.round(it.az * 10) / 10) + '°', it.where === 'floor' ? t('dome.rec.offset', { v: L(it.offset) }) : L(it.z), it.point ? '(' + [it.point.x, it.point.y, it.point.z].map((v) => L(v)).join(', ') + ')' : t('dome.rec.notplaced')));
      out.push('');
    }
    if (S.zones.length) {
      out.push(...head(t('dome.rec.mark'), t('dome.svc.kind'), t('dome.o.az'), t('dome.svc.zwidth'), t('dome.svc.zdepth'), t('dome.svc.zlength'), t('dome.rec.offsetcol')));
      for (const z of S.zones) out.push(row('Z' + z.n, t('dome.opt.zone.' + z.kind), (Math.round(z.az * 10) / 10) + '°', L(z.width), L(z.depth), L(z.length), z.kind === 'trench' ? L(z.offset) : '–'));
      out.push('');
    }
  }
  // 4. the bars
  out.push('## ' + t('dome.rec.bars'), '');
  const rb = result.rebar;
  if (rb && rb.applicable) {
    out.push(t('dome.rec.barsum', { dia: d.barDia, spacing: L(d.barSpacing), length: (rb.totals.length).toFixed(0), mass: (rb.totals.mass).toFixed(0), pieces: rb.totals.pieces }), '');
    const sets = {};
    for (const r of rb.rows) { const s = (sets[r.set] = sets[r.set] || { marks: 0, total: 0, mass: 0 }); s.marks++; s.total += r.total; s.mass += r.mass; }
    out.push(...head(t('dome.rec.set'), t('dome.rec.marks'), t('dome.rec.length'), t('dome.rec.mass')));
    for (const k of Object.keys(sets)) out.push(row(t('dome.bars.set.' + k), sets[k].marks, sets[k].total.toFixed(1) + ' m', sets[k].mass.toFixed(1) + ' kg'));
    out.push('');
    const trim = (rb.layout && rb.layout.trim) || [];
    if (trim.length) {
      out.push(t('dome.rec.trimwhere'), '', ...head(t('dome.rec.mark'), t('dome.rec.zone'), t('dome.rec.hoopscut'), t('dome.rec.meridcut')));
      trim.forEach((x, i) => out.push(row('T' + (i + 1), x.zone, x.hoopsCut, x.meridiansCut)));
      out.push('');
    }
    if (later && later.trim.length) out.push(t('dome.rec.latertrim', { n: later.trim.length, length: later.trimLength.toFixed(1), mass: later.trimMass.toFixed(1) }), '');
  } else out.push(t('dome.rec.nobars'), '');
  // 5. ring beam and dowels
  out.push('## ' + t('dome.rec.ring'), '');
  out.push(t('dome.rec.ringsum', { width: L(d.footingWidth), depth: L(d.footingDepth), slab: L(d.slab) }));
  if (rb && rb.applicable) { const dw = rb.rows.filter((r) => r.set === 'dowels'); out.push(dw.length ? t('dome.rec.dowels', { n: dw.reduce((s, r) => s + (r.number || 0), 0) }) : t('dome.rec.nodowels')); }
  out.push('');
  // 6. the spec
  out.push('## ' + t('dome.rec.spec'), '');
  out.push(result.spec ? t('dome.rec.specin', { name: result.spec.name || result.spec.id || '' }) : t('dome.rec.nospec'), '');
  out.push(...head(t('dome.rec.item'), t('dome.rec.value'), t('dome.rec.from')));
  for (const k of ['shell', 'cover', 'coverEarth', 'concreteMPa', 'rebarRatio']) { const b = result.basis[k]; if (b) out.push(row(t('dome.f.' + k), b.value, t('dome.from.' + b.from) + (b.limit !== null && b.limit !== undefined ? ' (' + t('dome.rec.limit', { v: b.limit }) + ')' : ''))); }
  out.push('');
  // 7. files
  out.push('## ' + t('dome.rec.files'), '', t('dome.rec.fileshelp'), '');
  for (const f of opt.files || []) out.push('- ' + f);
  out.push('');
  // 8. before you cut or drill
  out.push('## ' + t('dome.rec.before'), '');
  const lines = [t('dome.rec.b1', { shell: L(d.shell), thick: L(d.shell + d.thicken) })];
  if (rb && rb.applicable) lines.push(t('dome.rec.b2', { spacing: L(d.barSpacing), cover: L(d.cover) })); else lines.push(t('dome.rec.b2none'));
  if (d.frameWidth > 0 && d.frameExtra > 0) lines.push(t('dome.rec.b3', { width: L(d.frameWidth) }));
  if (later && later.items.length) lines.push(t('dome.rec.b4', { list: later.items.map((o) => 'O' + o.n).join(', ') }));
  if (S && S.items.length) lines.push(t('dome.rec.b5', { n: S.items.length }));
  lines.push(t('dome.rec.b6'), t('dome.rec.b7'));
  lines.forEach((x, i) => out.push((i + 1) + '. ' + x));
  out.push('');
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

/** The penetrations and zones as CSV (one line each): mark, kind, size, where, azimuth, height or offset, x, y, z, clear checks raised. */
export function servicesCsv(result, t, system = 'metric') {
  const S = result.services, L = (mm) => lengthText(mm, system), rows = [[t('dome.rec.mark'), t('dome.svc.kind'), t('dome.svc.dia'), t('dome.svc.where'), t('dome.o.az'), t('dome.rec.height'), 'x', 'y', 'z', t('dome.rec.checks')]];
  const inp = (S && S.input) || cleanServiceInput({});
  void inp;
  if (S) {
    for (const it of S.items) rows.push(['S' + it.n, t('dome.opt.svc.' + it.kind), L(it.dia), t('dome.opt.where.' + it.where), it.az, it.where === 'floor' ? L(it.offset) : L(it.z), ...(it.point ? [it.point.x, it.point.y, it.point.z].map((v) => Math.round(v)) : ['', '', '']), it.issues.map((x) => x.code).join(' ')]);
    for (const z of S.zones) rows.push(['Z' + z.n, t('dome.opt.zone.' + z.kind), L(z.width), L(z.depth), z.az, L(z.length), '', '', '', z.issues.map((x) => x.code).join(' ')]);
  }
  return rows.map((r) => r.map(q).join(',')).join('\n') + '\n';
}
