/* SPDX-License-Identifier: Apache-2.0 */
/**
 * rebarpanel.js — the result blocks of the bars and the spraying sequence (0.12 DOME.7, lane bars-spray). Host-free and DOM-free: the page's own element and
 * table helpers are handed in (panel.js is the only file of lib/dome that touches a page). Units go through units.js; every string is a text key
 * `dome.bars.*` / `dome.spray.*`. Hook attributes for the tests: data-dome-bars, data-dome-sched (one per mark, data-mark), data-dome-bars-total,
 * data-dome-ratios, data-dome-spray, data-dome-spray-step (data-step), data-dome-spray-total.
 *
 * barsBlocks({ r (a design() result), t, el, table, U, fx, shown, system }) → [nodes];  sprayBlocks(…) → [nodes].
 */
import { shapeDetail } from './rebar.js';

const SHOW_ROWS = 60;

export function barsBlocks({ r, t, el, table, U, fx, shown, system, lay = null }) {
  const rb = r.rebar;
  if (!rb) return [];
  const d = r.design, imp = system === 'imperial', out = [];
  const len = (mm) => U(mm / 1000, 'm', imp ? 2 : 3);
  const size = (mm) => fx(shown(mm, 'mm', system).value, imp ? 3 : 1) + ' ' + shown(1, 'mm', system).unit;
  // the same length in the other system too (the minimum spacing is shown in millimetres AND in inches)
  const other = system === 'imperial' ? 'metric' : 'imperial', sizeAlt = (mm) => fx(shown(mm, 'mm', other).value, other === 'imperial' ? 2 : 0) + ' ' + shown(1, 'mm', other).unit;
  if (!rb.applicable) {
    if (rb.why === 'shape') out.push(el('h4', {}, t('dome.bars.title')), el('p', { className: 'dome-note dome-warn', 'data-dome-bars-note': 'shape' }, t('dome.bars.counted')));
    else if (rb.why === 'many') out.push(el('h4', {}, t('dome.bars.title')), el('p', { className: 'dome-note dome-err', 'data-dome-bars-note': 'many' }, t('dome.bars.remark.many', remarkVars(rb.remarks[0].vars, size, sizeAlt))), el('p', { className: 'dome-note dome-warn' }, t('dome.bars.counted')));
    else if (rb.why === 'ask') {
      // above the soft cap: the estimate, the counted figures that still show, and the button that lays the bars out once
      const e = rb.estimate, ask = rb.remarks.find((x) => x.code === 'ask');
      out.push(el('h4', {}, t('dome.bars.title')));
      out.push(el('p', { className: 'dome-note dome-warn', 'data-dome-bars-ask': String(e.bars) }, t('dome.bars.ask', { bars: fx(ask.vars.bars, 0), pieces: fx(ask.vars.pieces, 0), secs: fx(ask.vars.secs, 0), soft: fx(ask.vars.soft, 0), softSecs: fx(ask.vars.softSecs, 0), measured: t(e.measured ? 'dome.bars.ask.measured' : 'dome.bars.ask.start') })));
      if (lay) {
        if (lay.busy) out.push(el('p', { className: 'dome-note', 'data-dome-bars-busy': lay.how }, el('i', { className: 'bi bi-hourglass-split' }), ' ' + t(lay.how === 'worker' ? 'dome.bars.lay.busy' : 'dome.bars.lay.busy.page', { secs: fx(ask.vars.secs, 0) })), lay.how === 'worker' ? el('button', { type: 'button', className: 'btn-line', 'data-dome-act': 'bars-cancel', onclick: () => lay.cancel() }, t('dome.bars.lay.cancel')) : null);
        else out.push(el('button', { type: 'button', className: 'btn-line', 'data-dome-act': 'bars-layout', onclick: () => lay.run() }, t('dome.bars.lay.anyway')));
      }
      out.push(el('p', { className: 'dome-note' }, t('dome.bars.counted')));
      for (const k of rb.remarks) if (k.code !== 'ask') out.push(el('p', { className: 'dome-note dome-warn', 'data-dome-bars-remark': k.code }, t('dome.bars.remark.' + k.code, remarkVars(k.vars, size, sizeAlt))));
    }
    return out;
  }
  out.push(el('h4', {}, t('dome.bars.title')));
  out.push(el('p', { className: 'dome-note dome-warn' }, t('dome.bars.notice')));
  out.push(el('p', { className: 'dome-note' }, t('dome.bars.rules')));
  // the layout in numbers
  const rows = [];
  for (const f of rb.layout.faces) {
    const face = rb.layout.mats === 2 ? ' ' + t('dome.bars.face.' + f.face) : '';
    rows.push([t('dome.bars.lay.hoops') + face, t('dome.bars.lay.hoops.v', { n: f.hoops, sp: len(f.hoopSpacing), l: len(f.hoopArc) })]);
    rows.push([t('dome.bars.lay.mer') + face, t('dome.bars.lay.mer.v', { n: f.meridians, stages: f.stages, r: len(f.ringRadius) })]);
    if (f.stem) rows.push([t('dome.bars.lay.stem') + face, t('dome.bars.lay.stem.v', { v: f.stem.verticals, h: f.stem.horizontals })]);
  }
  if (rb.layout.ring) rows.push([t('dome.bars.lay.ring'), t('dome.bars.lay.ring.v', { n: rb.layout.ring.count, dia: size(rb.layout.ring.dia) })]);
  if (rb.layout.ties) rows.push([t('dome.bars.lay.ties'), t('dome.bars.lay.ties.v', { n: rb.layout.ties.count, sp: size(rb.layout.ties.spacing) })]);
  if (rb.layout.dowels) rows.push([t('dome.bars.lay.dowels'), t('dome.bars.lay.dowels.v', { n: rb.layout.dowels.count, sp: size(rb.layout.dowels.spacing) })]);
  for (const x of rb.layout.trim) rows.push([(x.seam ? t('dome.bars.lay.seam', { n: x.unit + 1 }) : t('dome.bars.lay.trim', { n: x.zone })) + (rb.layout.mats === 2 ? ' ' + t('dome.bars.face.' + x.face) : ''), x.bands ? t('dome.bars.lay.trim.free', { h: x.hoopsCut, m: x.meridiansCut, bands: x.bands }) : t('dome.bars.lay.trim.v', { h: x.hoopsCut, m: x.meridiansCut, side: x.side, head: x.head })]);
  // 0.12 DOME.11: the general layout's own lines (which line the up bars follow and why, each dome of a joined plan, the bends and hooks)
  if (rb.layout.free && rb.layout.up && !rb.layout.torus) {
    const up = rb.layout.up;
    rows.push([t('dome.bars.lay.up'), up.integrated ? t('dome.bars.lay.up.steepest.int', { deg: fx(up.deviationDeg, 1), fills: up.fills }) : t('dome.bars.lay.up.' + up.rule, { deg: fx(up.deviationDeg, 0) })]);
    if (up.integrated && Number.isFinite(up.gapMin)) rows.push([t('dome.bars.lay.up.gaps.title'), t('dome.bars.lay.up.gaps', { max: size(up.gapMax), min: size(up.gapMin), sp: size(rb.spacing.typed) })]);
  }
  if (rb.layout.free && rb.layout.units && rb.layout.units.length > 1) for (const u of rb.layout.units.filter((x, i, a) => a.findIndex((y) => y.unit === x.unit) === i)) rows.push([t('dome.bars.lay.unit', { n: u.unit + 1 }), t('dome.bars.lay.unit.v', { hoops: u.hoops, bars: u.meridians })]);
  if (rb.bends && rb.bends.bend > 0) rows.push([t('dome.bars.lay.bend'), t('dome.bars.lay.bend.v', { mult: fx(rb.bends.bend, 1), hooks: rb.layout.bends ? rb.layout.bends.hooks : 0, bends: rb.layout.bends ? rb.layout.bends.bends : 0 })]);
  out.push(table(rows.map((cells) => ({ cells }))));
  // the ratios against the ratio asked, and the largest spacing against the pack's rule
  out.push(el('h5', {}, t('dome.bars.ratios')));
  out.push(el('div', { 'data-dome-ratios': '' }, table([{ head: true, cells: [t('dome.bars.col.station'), t('dome.bars.col.dir'), t('dome.bars.col.ratio'), t('dome.bars.col.asked')] },
    ...rb.ratios.map((x) => ({ cls: x.ok ? '' : 'dome-warn', cells: [t('dome.bars.station.' + x.station), t('dome.bars.dir.' + x.dir), fx(x.ratio, 5), fx(x.want, 5) + (x.ok ? '' : ' · ' + t('dome.bars.below'))] }))], 'dome-num')));
  const sp = rb.spacing;
  out.push(el('p', { className: 'dome-note' + (sp.ok === false ? ' dome-err' : ''), 'data-dome-spacing': sp.ok === null ? 'none' : sp.ok ? 'ok' : 'over' },
    t('dome.bars.spacing', { largest: size(sp.largest), typed: size(sp.typed) }) + ' ' + (sp.rule === null ? t('dome.bars.spacing.norule') : t(sp.ok ? 'dome.bars.spacing.ok' : 'dome.bars.spacing.over', { rule: size(sp.rule) }))));
  // the schedule
  out.push(el('h5', {}, t('dome.bars.sched.title')));
  out.push(el('p', { className: 'dome-note' }, t('dome.bars.sched.note')));
  const head = { head: true, cells: [t('dome.bars.col.mark'), t('dome.bars.col.size'), t('dome.bars.col.shape'), t('dome.bars.col.number'), t('dome.bars.col.length'), t('dome.bars.col.total'), t('dome.bars.col.weight')] };
  const body = rb.rows.slice(0, SHOW_ROWS).map((x) => ({ cells: [x.mark, size(x.size), t('dome.bars.shape.' + x.shape) + (x.radius ? ' ' + t('dome.bars.r', { r: len(x.radius) }) : ''), String(x.number), len(x.length), U(x.total, 'm', 1), U(x.mass, 'kg', 1)] }));
  const tbl = table([head, ...body], 'dome-num dome-wide');
  // i18n-ignore: selector
  tbl.querySelectorAll?.('tbody tr')?.forEach?.((tr, i) => { if (i > 0 && rb.rows[i - 1]) { tr.setAttribute('data-dome-sched', ''); tr.setAttribute('data-mark', rb.rows[i - 1].mark); } });
  out.push(el('div', { 'data-dome-bars': '', className: 'dome-scroll' }, tbl));
  if (rb.rows.length > SHOW_ROWS) out.push(el('p', { className: 'dome-note' }, t('dome.bars.more', { n: rb.rows.length - SHOW_ROWS })));
  out.push(table(rb.sets.map((s) => ({ cells: [t('dome.bars.set.' + s.set), t('dome.bars.setline', { marks: s.marks, pieces: s.pieces }), U(s.length, 'm', 1), U(s.mass, 'kg', 1)] })), 'dome-num'));
  out.push(el('p', { className: 'dome-note', 'data-dome-bars-total': rb.totals.mass.toFixed(3) }, el('strong', {}, t('dome.bars.total') + ': '), t('dome.bars.totalline', { pieces: rb.totals.pieces, length: U(rb.totals.length, 'm', 1), lap: U(rb.totals.lap, 'm', 1), mass: U(rb.totals.mass, 'kg', 1) })));
  if (rb.endBars) {   // 0.12 DOME.34 (ring2): the rounded ends' bars, counted in the schedule above
    const eb = rb.endBars, one = (face) => eb.counts.filter((c) => c.face === face);
    out.push(el('p', { className: 'dome-note', 'data-dome-bars-ends': String(eb.counted) }, el('strong', {}, t('dome.bars.ends') + ': '), t('dome.bars.ends.line', { bars: eb.counted, ends: new Set(eb.counts.map((c) => c.end)).size, hoops: eb.counts.reduce((x, c) => x + c.hoops, 0), mer: eb.counts.reduce((x, c) => x + c.meridians, 0), stem: eb.counts.reduce((x, c) => x + c.stemH + c.stemV, 0), length: U(eb.length / 1000, 'm', 1), drawn: rb.draw ? t('dome.bars.ends.drawn') : t('dome.bars.ends.notdrawn') })));
    void one;
  }
  if (rb.layout && rb.layout.torus && rb.layout.torus.wallBars) {   // 0.12 DOME.34 (ring2): the flat end walls' mats
    const wb = rb.layout.torus.wallBars;
    out.push(el('p', { className: 'dome-note', 'data-dome-bars-walls': String(wb.bars) }, el('strong', {}, t('dome.bars.walls') + ': '), t('dome.bars.walls.line', { bars: wb.bars, walls: wb.walls })));
  }
  if (rb.input.active === false) out.push(el('p', { className: 'dome-note' }, t('dome.bars.oldcount')));
  for (const k of rb.remarks) out.push(el('p', { className: 'dome-note dome-warn', 'data-dome-bars-remark': k.code }, t('dome.bars.remark.' + k.code, remarkVars(k.vars, size, sizeAlt))));
  out.push(el('p', { className: 'dome-note' }, rb.draw ? t('dome.bars.drawn', { n: rb.drawn, e: rb.elements.length, ms: fx(rb.ms, 0) }) : t('dome.bars.notdrawn', { ms: fx(rb.ms, 0) })));
  return out;
}
const remarkVars = (v, size, sizeAlt = null) => { const o = { ...v }; if (sizeAlt && typeof o.min === 'number') o.minAlt = sizeAlt(o.min); for (const k of ['lap', 'stock', 'need', 'have', 'foot', 'room', 'width', 'depth', 'typed', 'min']) if (typeof o[k] === 'number') o[k] = size(o[k]); return o; };

export function sprayBlocks({ r, t, el, table, U, fx, shown, system }) {
  const sp = r.spray;
  if (!sp) return [];
  const imp = system === 'imperial', out = [];
  out.push(el('h4', {}, t('dome.spray.title')));
  out.push(el('p', { className: 'dome-note' }, t('dome.spray.note')));
  const head = { head: true, cells: [t('dome.spray.col.step'), t('dome.spray.col.area'), t('dome.spray.col.thickness'), t('dome.spray.col.volume'), t('dome.spray.col.order'), t('dome.spray.col.weight'), t('dome.spray.col.running'), ...(sp.timed ? [t('dome.spray.col.hours')] : [])] };
  const body = sp.steps.map((s) => ({ cells: [t('dome.spray.step.' + s.kind) + (s.n ? ' ' + s.n : '') + (s.note ? ' · ' + t('dome.spray.note.' + s.note) : '') + (s.partial ? ' *' : ''), s.area ? U(s.area, 'm2', 1) : '', s.thickness ? fx(shown(s.thickness, 'mm', system).value, imp ? 2 : 0) + ' ' + shown(1, 'mm', system).unit : '',
    s.volume ? U(s.volume, 'm3', 2) : '', s.order ? U(s.order, 'm3', 2) : '', s.weight ? U(s.weight, 'kg', 0) : '', s.runWeight ? U(s.runWeight, 'kg', 0) : '', ...(sp.timed ? [s.hours === null ? '' : fx(s.hours + s.wait, 1) + ' h'] : [])] }));
  body.push({ cls: 'dome-total', cells: [t('dome.spray.total'), '', '', U(sp.totals.foam + sp.totals.concrete, 'm3', 2), U(sp.totals.orderFoam + sp.totals.order, 'm3', 2), U(sp.totals.weight, 'kg', 0), '', ...(sp.timed ? [fx(sp.totals.hours, 1) + ' h'] : [])] });
  const tbl = table([head, ...body], 'dome-num dome-wide');
  // i18n-ignore: selector
  tbl.querySelectorAll?.('tbody tr')?.forEach?.((tr, i) => { if (i > 0 && sp.steps[i - 1]) { tr.setAttribute('data-dome-spray-step', ''); tr.setAttribute('data-step', sp.steps[i - 1].id); } else if (i > sp.steps.length) tr.setAttribute('data-dome-spray-total', ''); });
  out.push(el('div', { 'data-dome-spray': '', className: 'dome-scroll' }, tbl));
  out.push(el('p', { className: 'dome-note' }, t('dome.spray.partial')));
  out.push(el('p', { className: 'dome-note', 'data-dome-spray-sums': [sp.totals.foam, sp.totals.concrete, sp.totals.order].map((x) => x.toFixed(6)).join(' ') }, t('dome.spray.sums', { foam: U(sp.totals.foam, 'm3', 3), concrete: U(sp.totals.concrete, 'm3', 3), order: U(sp.totals.order, 'm3', 3), waste: fx(sp.totals.wastePct, 1) })));
  for (const k of sp.remarks) out.push(el('p', { className: 'dome-note dome-warn' }, t('dome.spray.remark.' + k.code, k.vars)));
  return out;
}
export { shapeDetail };
