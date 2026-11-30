/* SPDX-License-Identifier: Apache-2.0 */
/**
 * forcespanel.js — the result tables of the forces lane (0.12 DOME.7): bending under wind, earthquake and uneven snow (harmonic.js), creep and cracked
 * stiffness (longterm.js). Host-free and DOM-free: it builds nothing itself, the page's own element and table helpers are handed in (panel.js is the
 * only file of lib/dome that touches a page). Units go through units.js; every string is a text key `dome.h.*` / `dome.lt.*`.
 *
 * forcesBlocks({ r (a design() result), t, el, table, U (v, unit, dp) → "12.3 kip", fx, shown, system, title (id, case) }) → [nodes].
 */

export function forcesBlocks({ r, t, el, table, U, fx, shown, system, title }) {
  const out = [], h = r.harmonic, lt = r.longterm || {}, imp = system === 'imperial';
  const unit = (u) => shown(1, u, system).unit;
  const where = (x) => t('dome.h.at', { z: U(x.z / 1000, 'm'), dir: t('dome.b.dir.' + x.dir), face: t('dome.b.face.' + x.face), side: t('dome.h.side.' + x.theta) });
  if (h) {
    out.push(el('h4', {}, t('dome.report.harmonic')));
    out.push(el('p', { className: 'dome-note dome-warn' }, t('dome.h.notice', { base: t('dome.opt.baseFix.' + h.base) })));
    if (h.base !== 'fixed') out.push(el('p', { className: 'dome-note' }, t('dome.h.baseheld')));
    out.push(el('p', { className: 'dome-note' }, t('dome.h.legend')));
    for (const [id, c] of Object.entries(h.cases)) {
      out.push(el('div', { 'data-dome-harm': id },
        title(id, c),
        id === 'snowUneven' ? el('p', { className: 'dome-note dome-warn' }, t('dome.h.snownote')) : null,
        table([{ head: true, cells: [t('dome.lat.z', { u: unit('m') }), t('dome.h.nalong', { u: unit('kN/m') }), t('dome.h.nround', { u: unit('kN/m') }), t('dome.h.nshear', { u: unit('kN/m') }), t('dome.b.malong', { u: unit('kN·m/m') }), t('dome.b.mround', { u: unit('kN·m/m') })] },
          ...c.stations.map((x) => ({ cells: [fx(shown(x.z / 1000, 'm', system).value) + (x.side ? ' ' + t('dome.torus.side.' + x.side) : ''), fx(shown(x.nAlong, 'kN/m', system).value, 3), fx(shown(x.nRound, 'kN/m', system).value, 3), fx(shown(x.nShear, 'kN/m', system).value, 3), fx(shown(x.mAlong, 'kN·m/m', system).value, 3), fx(shown(x.mRound, 'kN·m/m', system).value, 3)] }))], 'dome-num'),
        table([
          [t('dome.h.basem'), U(c.baseMoment, 'kN·m/m', 3)],
          [t('dome.h.maxm'), U(c.maxMoment.m, 'kN·m/m', 3) + ' · ' + t('dome.b.at', { z: U(c.maxMoment.z / 1000, 'm'), dir: t('dome.b.dir.' + c.maxMoment.dir), face: '' })],
          [t('dome.h.maxshear'), U(c.maxShear.n, 'kN/m', 3) + ' · ' + U(c.maxShear.z / 1000, 'm')],
          [t('dome.h.shear'), U(c.baseShear, 'kN', 1)],
          [t('dome.h.turn'), U(c.overturning, 'kN·m', 1)],
          [t('dome.h.vert'), '± ' + U(c.baseVertical, 'kN/m')],
          ...(c.inner ? [[t('dome.torus.inner.basem'), U(c.inner.baseMoment, 'kN·m/m', 3)], [t('dome.h.inner.shear'), U(c.inner.baseShear, 'kN', 1)], [t('dome.h.inner.vert'), '± ' + U(c.inner.baseVertical, 'kN/m')]] : []),
          [t('dome.h.sway'), U(Math.abs(c.sway), 'mm', 3)],
          [t('dome.h.maxt'), c.maxTension ? U(c.maxTension.stress, 'MPa', imp ? 0 : 3) + ' · ' + where(c.maxTension) : t('dome.b.notension')],
          [t('dome.h.maxc'), U(c.maxCompression.stress, 'MPa', imp ? 0 : 3) + ' · ' + where(c.maxCompression)],
        ].map((cells) => ({ cells })))));
      out.push(el('p', { className: 'dome-note' }, t('dome.h.checks', { shear: U(c.baseShear, 'kN', 1), turn: U(c.overturning, 'kN·m', 1) })));
    }
    if (h.torus) out.push(el('p', { className: 'dome-note dome-warn', 'data-dome-torus-lat': '' }, t('dome.h.torus')));
    if (!h.torus && r.built && r.built.layout && (r.built.layout.ring || []).length) out.push(el('p', { className: 'dome-note dome-warn' }, t('dome.h.floors')));
    out.push(el('p', { className: 'dome-note' }, t('dome.h.time', { n: h.pieces, ms: fx(h.ms, 0) })));
  }
  const cr = lt.creep, ck = lt.cracking;
  if (cr || ck) {
    out.push(el('h4', {}, t('dome.report.longterm')));
    out.push(el('p', { className: 'dome-note dome-warn' }, t('dome.lt.notice')));
  }
  if (cr && !cr.failed) {
    const rows = [['crownDrop', 'mm', 3], ['baseSpread', 'mm', 3], ['baseMoment', 'kN·m/m', 3], ['maxMoment', 'kN·m/m', 3], ['basePush', 'kN/m', 2], ['ringTension', 'kN', 1]];
    out.push(el('div', { 'data-dome-creep': '' },
      el('p', { className: 'dome-note' }, el('strong', {}, t('dome.lt.creep.title', { e: U(cr.E, 'MPa', 0), eeff: U(cr.Eeff, 'MPa', 0) }))),
      table([{ head: true, cells: [t('dome.lt.col.row'), t('dome.lt.col.short'), t('dome.lt.col.long'), t('dome.lt.col.ratio')] },
        ...rows.map(([k, u, dp]) => ({ cells: [t('dome.lt.row.' + k, { u: unit(u) }), fx(shown(cr.dead.short[k], u, system).value, dp), fx(shown(cr.dead.long[k], u, system).value, dp), cr.dead.ratio[k] === null ? '–' : fx(cr.dead.ratio[k], 3)] }))], 'dome-num'),
      el('p', { className: 'dome-note' }, t('dome.lt.creep.same', { factor: fx(1 + cr.creep, 2) }))));
  } else if (cr) out.push(el('p', { className: 'dome-note dome-err' }, t('dome.lt.failed')));
  if (ck) {
    const band = (b) => t('dome.lt.band', { from: U(b.from / 1000, 'm', 2), to: U(b.to / 1000, 'm', 2), dir: t('dome.lt.dir.' + b.dir) });
    out.push(el('div', { 'data-dome-cracking': '' },
      el('p', { className: 'dome-note' }, el('strong', {}, t('dome.lt.crack.title', { ft: U(ck.tensile, 'MPa', 2), es: U(ck.Es, 'MPa', 0) }))),
      el('p', { className: 'dome-note' }, ck.bars ? t('dome.lt.crack.bars', { dia: U(ck.bars.dia, 'mm', 1), spacing: U(ck.bars.spacing, 'mm', 0), area: U(ck.bars.area * 1000, 'mm2/m', imp ? 3 : 0) }) : t('dome.lt.crack.nobars')),
      el('p', { className: 'dome-note' }, t('dome.lt.crack.how')),
      // one small two-column table a case: the panel is a narrow side column
      ...Object.entries(ck.cases).map(([id, c]) => (c.failed ? el('p', { className: 'dome-note dome-err' }, t('dome.case.' + id) + ': ' + t('dome.lt.failed')) : el('div', { 'data-dome-crack': id },
        el('p', { className: 'dome-note' }, el('strong', {}, t('dome.case.' + id) + (c.longTerm ? ' (' + t('dome.lt.longterm') + ')' : ''))),
        table([
          [t('dome.lt.col.cracked'), c.count ? c.count + ' / ' + c.of + ' (' + fx(c.share * 100, 0) + ' %)' : t('dome.lt.none')],
          ...(c.bands.length ? [[t('dome.lt.col.where'), c.bands.slice(0, 4).map(band).join('; ') + (c.bands.length > 4 ? '; …' : '')]] : []),
          [t('dome.lt.col.drop', { u: unit('mm') }), fx(shown(c.before.crownDrop, 'mm', system).value, 3) + (c.noBars ? '' : ' / ' + fx(shown(c.after.crownDrop, 'mm', system).value, 3))],
          [t('dome.lt.col.moment', { u: unit('kN·m/m') }), fx(shown(c.before.baseMoment, 'kN·m/m', system).value, 3) + (c.noBars ? '' : ' / ' + fx(shown(c.after.baseMoment, 'kN·m/m', system).value, 3))],
          ...(c.noBars ? [] : [[t('dome.lt.col.settled'), c.settled ? t('dome.lt.settled.yes', { n: c.iterations }) : t('dome.lt.settled.no', { n: c.iterations, gap: fx((c.residual || 0) * 100, 0) + ' %' })]]),
        ].map((cells) => ({ cells })))))),
      el('p', { className: 'dome-note' }, t('dome.lt.time', { n: ck.pieces, ms: fx(ck.ms, 0) }))));
  }
  return out;
}
