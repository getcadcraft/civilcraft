/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel3.js — the Electrical settings (distribution systems, wire types, demand choices) and the Building demand report of the panel.
 * Called from panel.js with the panel's own small builders (ctx, as panel2.js); this file touches a page only through ctx.el.
 */
import { applyPack, readPack } from './rules.js';
import { systemName, supplyVolts, cleanSystem } from './systems.js';
import { buildingDemand } from './demand.js';
import { demandCsv } from './report.js';
import { newId } from '../elecx/exchange.js';

const fx = (v, dp = 1) => (v === null || v === undefined || !Number.isFinite(v) ? '–' : Number(v).toLocaleString('en-US', { maximumFractionDigits: dp }));

/** Every rule pack on the page (the rule add-ons) and the ones kept from files. */
export function rulePacks(storage) {
  const on = (Array.isArray(globalThis.ccLowvoltRules) ? globalThis.ccLowvoltRules : []).map(readPack);
  let kept = []; try { kept = (storage.get('packs') || []).map(readPack); } catch { kept = []; }
  const list = [...on, ...kept].filter((r) => r.ok).map((r) => r.pack);
  return list.filter((p, i) => list.findIndex((q) => q.id === p.id) === i);
}
/** The words of an occupancy: the catalog's when it has them, else the pack's. */
const occName = (t, o) => { const key = 'lowvolt.occ.' + o.id, s = t(key); return s && s !== key ? s : o.name || o.id; };

/** The supply takes this system; the boards that were on the supply's old one go with it. */
export function useSupplySystem(project, id) {
  const sys = project.systems.find((x) => x.id === id), src = project.source;
  if (!sys) return;
  for (const b of project.boards) if (b.system === src.system) b.system = sys.id;
  Object.assign(src, { system: sys.id, phases: sys.phases, volts: supplyVolts(sys), earthing: sys.earthing });
  if (sys.phases === 1) src.kind = 'grid';
}

export function settingsSections(ctx) {
  const { t, el, fold, input, field, btn, xBtn, table, unread } = ctx;
  const P = () => ctx.project();
  const readTag = (x) => (x.read === 'standard' ? el('span', { className: 'lv-tag' }, t('lowvolt.read.standard')) : x.read === 'none' ? unread() : null);
  const cite = (x) => el('td', { className: 'lv-wrap' }, x.from === 'supply' ? t('lowvolt.es.fromSupply') : !x.from ? t('lowvolt.es.own') : el('span', {}, x.clause, ' ', readTag(x)));

  function electrical() {
    const p = P(), st = ctx.state, packs = rulePacks(ctx.storage);
    if (!packs.some((x) => x.id === st.esPack)) st.esPack = (packs.find((x) => x.id === p.demand.from) || packs[0] || {}).id || '';
    const sel = el('select', { 'data-lv': 'esPack', 'aria-label': t('lowvolt.rl.pick') }, packs.map((x) => el('option', { value: x.id }, x.name)));
    sel.value = st.esPack; sel.onchange = () => { st.esPack = sel.value; };
    const fill = () => {
      const pack = packs.find((x) => x.id === st.esPack); if (!pack) return;
      const r = applyPack(P(), pack); try { ctx.storage.set('packname', pack.name); } catch { /* storage */ }
      ctx.set(r.project); ctx.say(t('lowvolt.es.filled', { name: pack.name, n: r.changes.length, s: r.project.systems.length, w: r.project.wireTypes.length }));
    };
    const used = new Set([p.source.system, ...p.boards.map((b) => b.system)]), wireUsed = new Set(p.circuits.map((c) => c.cable.wireType));
    // an edited system or wire type is the person's own from then on
    const mine = (x) => { x.from = ''; x.clause = ''; x.read = ''; };
    const sysRow = (s) => {
      const after = (key) => () => {
        mine(s);
        // a new line-to-line voltage of a three-phase system carries the line-to-neutral one with it
        if (s.phases === 3 && key === 'voltsLL') s.voltsLN = null;
        Object.assign(s, cleanSystem(s));
        if (P().source.system === s.id) Object.assign(P().source, { phases: s.phases, earthing: s.earthing, volts: supplyVolts(s) });
      };
      // shown to two places; the figure kept is not rounded
      const num = (key) => { const n = input(s, key, 'num', { 'data-lv-sys-f': key, min: 0 }, { after: after(key) }); if (Number.isFinite(s[key])) n.value = String(Math.round(s[key] * 100) / 100); return n; };
      return el('tr', { 'data-lv-sys': s.id },
        el('td', { className: 'lv-wrap', 'data-lv-sys-name': '' }, systemName(s, t)),
        el('td', {}, input(s, 'phases', [['1', t('lowvolt.opt.phases.1')], ['3', t('lowvolt.opt.phases.3')]], { 'data-lv-sys-f': 'phases' }, { num: true, after: after('phases') })),
        el('td', {}, num('voltsLN')), el('td', {}, num('voltsLL')), el('td', {}, num('wires')),
        el('td', {}, input(s, 'earthing', [['TN', t('lowvolt.opt.earthing.TN')], ['TT', t('lowvolt.opt.earthing.TT')]], {}, { after: after('earthing') })),
        cite(s),
        el('td', {}, used.has(s.id) ? el('span', { className: 'lv-tag' }, t('lowvolt.es.inUse')) : xBtn(t('lowvolt.es.removeSystem'), () => { p.systems = p.systems.filter((x) => x !== s); ctx.commit(); })));
    };
    const sizes = (w) => { const box = { text: w.sizes.join(', ') }; return input(box, 'text', 'text', { 'data-lv-wire-f': 'sizes', maxlength: 1200, size: 28 }, { after: () => { mine(w); w.sizes = box.text.split(/[,;]/); } }); };
    const d = p.demand, rule = (r) => (r.method === 'bands' ? r.bands.map((b) => (b[0] === null ? t('lowvolt.es.rest', { pct: b[1] }) : t('lowvolt.es.upto', { va: fx(b[0], 0), pct: b[1] }))).join(', ')
      : r.method === 'count' ? t('lowvolt.es.count', { list: r.counts.join(' / ') }) : r.method === 'threshold' ? t('lowvolt.es.threshold', { n: r.from, pct: r.pct }) : r.method === 'largest' ? t('lowvolt.es.largest', { pct: r.pct }) : r.method === 'join' ? t('lowvolt.es.join', { kind: t('lowvolt.dm.kind.' + r.into) }) : r.method === 'managed' ? t('lowvolt.es.managed') : '100 %');
    const rules = d.rules.filter((r) => !r.occupancies || r.occupancies.includes(d.occupancy));
    return fold('electrical', false, t('lowvolt.sec.electrical'),
      el('p', { className: 'lv-note' }, t('lowvolt.es.help')),
      el('div', { className: 'lv-row' }, packs.length ? sel : el('span', { className: 'lv-note' }, t('lowvolt.rl.none')), packs.length ? btn(t('lowvolt.es.fill'), 'download', fill, { 'data-lv-act': 'fillPack' }) : null),
      el('h4', {}, t('lowvolt.es.systems')),
      table([t('lowvolt.es.system'), t('lowvolt.f.phases'), t('lowvolt.es.voltsLN'), t('lowvolt.es.voltsLL'), t('lowvolt.es.wires'), t('lowvolt.f.earthing'), t('lowvolt.rep.source'), ''], p.systems.map(sysRow), { 'data-lv-table': 'systems' }),
      el('div', { className: 'lv-row' }, btn(t('lowvolt.es.addSystem'), 'plus-lg', () => { p.systems.push({ id: newId('lv'), phases: 3, voltsLL: 400, earthing: 'TN' }); ctx.commit(); }, { 'data-lv-act': 'addSystem' })),
      el('h4', {}, t('lowvolt.es.wireTypes')),
      p.wireTypes.length ? table([t('lowvolt.es.wireName'), t('lowvolt.f.material'), t('lowvolt.f.insulation'), t('lowvolt.es.sizes'), t('lowvolt.rep.source'), ''], p.wireTypes.map((w) => el('tr', { 'data-lv-wire': w.id },
        el('td', {}, input(w, 'name', 'text', { size: 20 }, { after: () => mine(w) })),
        el('td', {}, input(w, 'material', [['cu', t('lowvolt.opt.material.cu')], ['al', t('lowvolt.opt.material.al')]], {}, { after: () => mine(w) })),
        el('td', {}, input(w, 'insulation', [['pvc', t('lowvolt.opt.insulation.pvc')], ['xlpe', t('lowvolt.opt.insulation.xlpe')]], {}, { after: () => mine(w) })),
        el('td', {}, sizes(w)), cite(w),
        el('td', {}, wireUsed.has(w.id) ? el('span', { className: 'lv-tag' }, t('lowvolt.es.inUse')) : xBtn(t('lowvolt.es.removeWire'), () => { p.wireTypes = p.wireTypes.filter((x) => x !== w); ctx.commit(); })))), { 'data-lv-table': 'wires' }) : el('p', { className: 'lv-note' }, t('lowvolt.es.noWires')),
      el('div', { className: 'lv-row' }, btn(t('lowvolt.es.addWire'), 'plus-lg', () => { p.wireTypes.push({ id: newId('lv'), name: t('lowvolt.es.newWire'), sizes: ['1.5', '2.5', '4', '6', '10', '16'] }); ctx.commit(); }, { 'data-lv-act': 'addWire' })),
      el('h4', {}, t('lowvolt.es.demand')),
      rules.length ? table([t('lowvolt.dm.col.kind'), t('lowvolt.es.rule'), t('lowvolt.dm.col.clause')], rules.map((r) => el('tr', { 'data-lv-rule': r.kind }, el('td', {}, t('lowvolt.dm.kind.' + r.kind)), el('td', { className: 'lv-wrap' }, rule(r)), el('td', { className: 'lv-wrap' }, r.clause))), { 'data-lv-table': 'rules' })
        : el('p', { className: 'lv-note lv-warn' }, t('lowvolt.es.noRules')));
  }

  function demand() {
    const p = P(), d = p.demand, r = buildingDemand(p);
    const occ = d.occupancies.length > 1 ? field(t('lowvolt.dm.occupancy'), input(d, 'occupancy', d.occupancies.map((o) => [o.id, occName(t, o)]), { 'data-lv': 'occupancy' })) : null;
    const nc = d.noncoincidentRule ? el('label', { className: 'lv-row' }, input(d, 'noncoincident', 'check', { 'data-lv': 'noncoincident' }), el('span', {}, t('lowvolt.dm.noncoincident', { clause: d.noncoincidentRule.clause }))) : null;
    const name = (part) => (part.system ? systemName(part.system, t) : '');
    const block = (title, part, attrs, ownCol) => el('div', attrs,
      el('h4', {}, title + (part.system ? ' · ' + name(part) : '')),
      part.lines.length ? table([t('lowvolt.dm.col.kind'), t('lowvolt.dm.col.units'), t('lowvolt.dm.col.load'), t('lowvolt.dm.col.factor'), t('lowvolt.dm.col.clause'), t('lowvolt.dm.col.demand'), ...(ownCol ? [t('lowvolt.dm.col.own')] : [])], part.lines.map((l) => el('tr', { 'data-lv-line': l.kind },
        el('td', { className: 'lv-wrap' }, t('lowvolt.dm.kind.' + l.kind) + (l.joined.length ? ' (' + t('lowvolt.dm.with', { kinds: l.joined.map((k) => t('lowvolt.dm.kind.' + k)).join(', ') }) + ')' : ''), el('br'), el('small', {}, t(l.how.key, l.how.vars || {}))),
        el('td', {}, fx(l.units, 0)), el('td', { 'data-lv-load': '' }, fx(l.loadVA, 1)), el('td', { 'data-lv-factor': '' }, fx(l.factorPct, 2) + ' %'),
        el('td', { className: 'lv-wrap', 'data-lv-clause': '' }, l.own ? t('lowvolt.dm.own') : l.clause || t('lowvolt.dm.noclause')),
        el('td', { 'data-lv-demand': '' }, fx(l.demandVA, 1)),
        ...(ownCol ? [el('td', {}, l.extra ? '' : input(d.own, l.kind, 'num', { min: 0, max: 200, placeholder: '–', 'data-lv-own': l.kind }))] : []))), { 'data-lv-table': 'demand' }) : el('p', { className: 'lv-note' }, t('lowvolt.dm.noloads')),
      part.lines.length ? el('p', { className: 'lv-note', 'data-lv-dtotal': '' }, el('strong', {}, t('lowvolt.dm.totalLine', { load: fx(part.loadVA / 1000, 3), demand: fx(part.demandVA / 1000, 3) }) + (part.amps === null ? '' : ' ' + t('lowvolt.dm.amps', { a: fx(part.amps, 1) })))) : null);
    return fold('demand', false, t('lowvolt.sec.demand'),
      el('p', { className: 'lv-note lv-warn' }, t('lowvolt.dm.scope')),
      el('p', { className: 'lv-note', 'data-lv-dmpack': '' }, r.hasRules ? t('lowvolt.dm.from', { name: r.pack }) : r.pack ? t('lowvolt.dm.packNone', { name: r.pack }) : t('lowvolt.dm.nopack')),
      occ ? el('div', { className: 'lv-grid' }, occ) : null, nc,
      block(t('lowvolt.dm.building'), r.building, { 'data-lv-dblock': 'building' }, true),
      r.boards.map((b) => block((b.tag ? b.tag + ' ' : '') + b.name, b, { 'data-lv-dblock': b.id }, false)),
      r.noKind.length ? el('div', { 'data-lv-nokind': '' }, el('p', { className: 'lv-note' }, t('lowvolt.dm.nokind')), table(null, r.noKind.map((x) => el('tr', {}, el('td', {}, x.board), el('td', {}, x.circuit), el('td', {}, x.name), el('td', {}, fx(x.va, 1) + ' VA'))))) : null,
      el('div', { className: 'lv-row' }, btn(t('lowvolt.dm.csv'), 'filetype-csv', () => { ctx.download((String(P().name || 'building').replace(/[^\w.-]+/g, '-').slice(0, 60) || 'building') + '-demand.csv', demandCsv(buildingDemand(P()), t, (s) => systemName(s, t)), 'text/csv'); ctx.say(t('lowvolt.dm.csv.done')); }, { 'data-lv-act': 'demandCsv' })));
  }
  return { electrical, demand };
}
