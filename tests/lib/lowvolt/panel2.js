/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel2.js — the EC.5.2 and EC.12.2 parts of the Low-voltage calculation panel (0.12): cable routes with tray and conduit fill, harmonics, national rule packs,
 * the person's protective-device curves, and the live link. The same in every host. Called from panel.js with the panel's own small builders (ctx), so the
 * two files look alike; this file touches a page only through ctx.el and its own listeners. Text is always set as text.
 *
 * ctx = { state ({}, kept by the panel), t, el, icon, fold, input, field, btn, xBtn, table, tip, unread, project() (live reference), commit(), draw(), say(text, cls), current() (calculate result),
 *         host, storage, download, offer(doc, only, from), applyLive(doc, from), exchange() }
 */
import { analyzeHarmonics, parseSpectrum, PRESETS } from './harmonics.js';
import { parseGroupTable, FILL_LIMITS, SEGMENT_KINDS } from './trayfill.js';
import { readPack, applyPack, packFromSettings, FORMAT as RULES_FORMAT } from './rules.js';
import { readLibrary, deviceFromCurve, toLibraryText, FORMAT as CURVES_FORMAT } from './curvelib.js';
import { open as openLive } from '../elecx/live.js';
import { newId } from '../elecx/exchange.js';

const fx = (v, dp = 1) => (v === null || v === undefined || !Number.isFinite(v) ? '' : String(Math.round(v * 10 ** dp) / 10 ** dp));
const seg0 = () => ({ id: newId('seg'), name: '', kind: 'tray', lengthM: 10, widthMm: 300, depthMm: 100, innerMm: null, fillPct: null });

/** The live link: one controller per panel, kept across redraws. */
export function createLiveLink(ctx) {
  const L = { on: false, mode: 'offer', peers: [], last: '', link: null, from: (ctx.host.id || 'app').replace(/[^a-z0-9-]/g, '') + '-' + Math.random().toString(36).slice(2, 6) };
  try { const s = ctx.storage.get('live'); if (s && typeof s === 'object') { L.mode = s.mode === 'apply' ? 'apply' : 'offer'; } } catch { /* no storage */ }
  const supported = typeof globalThis.BroadcastChannel === 'function';
  let timer = null;
  L.supported = supported;
  L.setOn = (on) => {
    if (on && !L.link && supported) {
      L.link = openLive((name) => new globalThis.BroadcastChannel(name), {
        from: L.from,
        onPeers: (p) => { L.peers = p; ctx.draw(); },
        onDoc: (doc, from) => {
          if (L.mode === 'apply') { const r = ctx.applyLive(doc, from); L.last = ctx.t('lowvolt.lv.took', { from, n: r.n, left: r.left }); } else { const d = ctx.offer(doc, null, from); L.last = ctx.t('lowvolt.lv.offered', { from, n: d.length }); }
          ctx.draw();
        },
      });
      L.link.hello();
    } else if (!on && L.link) { L.link.close(); L.link = null; L.peers = []; }
    L.on = !!(on && L.link);
    return L.on;
  };
  L.setMode = (m) => { L.mode = m === 'apply' ? 'apply' : 'offer'; try { ctx.storage.set('live', { mode: L.mode }); } catch { /* no storage */ } };
  /** Called after every edit made here: sends the model a moment later, once. */
  L.publish = () => {
    if (!L.link) return;
    clearTimeout(timer);
    timer = setTimeout(() => { try { if (L.link && L.link.publish(ctx.exchange())) L.last = ctx.t('lowvolt.lv.sent'); } catch { /* the model is not valid yet */ } }, 250);
  };
  L.now = () => { if (L.link) { try { L.link.publish(ctx.exchange()); L.last = ctx.t('lowvolt.lv.sent'); } catch { /* not valid */ } } };
  L.close = () => { clearTimeout(timer); L.setOn(false); };
  return L;
}

export function sections(ctx, live) {
  const { t, el, fold, input, field, btn, xBtn, table, tip, unread } = ctx;
  const st = ctx.state;   // what the person picked in the small selectors: kept by the panel across redraws
  const P = () => ctx.project();
  const cur = () => ctx.current();

  // ---------------------------------------------------------------------------------------------------- routes (EC.5.2)
  function secRoutes() {
    const R = P().routes, circuits = P().circuits, res = cur().routes;
    if (!circuits.some((c) => c.id === st.routePick)) st.routePick = circuits[0] ? circuits[0].id : '';
    const c = circuits.find((x) => x.id === st.routePick);
    const sel = el('select', { 'data-lv': 'routeCircuit', 'aria-label': t('lowvolt.rt.circuit') }, circuits.map((x) => el('option', { value: x.id }, (x.number ? x.number + ' ' : '') + (x.name || ''))));
    sel.value = st.routePick; sel.onchange = () => { st.routePick = sel.value; ctx.draw(); };
    const gt = parseGroupTable(R.groupText), segRow = new Map(res.segments.map((g) => [g.id, g]));
    const k = c ? c.cable : null;
    return fold('routes', false, t('lowvolt.sec.routes'),
      el('p', { className: 'lv-note' }, t('lowvolt.rt.help')),
      table([t('lowvolt.rt.name'), t('lowvolt.rt.kind'), t('lowvolt.rt.lengthM'), t('lowvolt.rt.widthMm'), t('lowvolt.rt.depthMm'), t('lowvolt.rt.innerMm'), t('lowvolt.rt.fillPct'), t('lowvolt.rt.fill'), ''], R.segments.map((s) => {
        const g = segRow.get(s.id);
        return el('tr', { 'data-lv-seg': s.id },
          el('td', {}, input(s, 'name', 'text', { size: 10, 'data-lv-seg-f': 'name' })),
          el('td', {}, input(s, 'kind', SEGMENT_KINDS.map((x) => [x, t('lowvolt.rt.kind.' + x)]), { 'data-lv-seg-f': 'kind' })),
          el('td', {}, input(s, 'lengthM', 'num', { min: 0, 'data-lv-seg-f': 'lengthM' })),
          el('td', {}, s.kind === 'tray' ? input(s, 'widthMm', 'num', { min: 0, 'data-lv-seg-f': 'widthMm' }, { nullable: true }) : ''),
          el('td', {}, s.kind === 'tray' ? input(s, 'depthMm', 'num', { min: 0, 'data-lv-seg-f': 'depthMm' }, { nullable: true }) : ''),
          el('td', {}, s.kind === 'conduit' ? input(s, 'innerMm', 'num', { min: 0, 'data-lv-seg-f': 'innerMm' }, { nullable: true }) : ''),
          el('td', {}, input(s, 'fillPct', 'num', { min: 0, max: 100, placeholder: g ? fx(g.limitPct, 0) : '' }, { nullable: true })),
          el('td', { 'data-lv-seg-fill': s.id }, g && g.fillPct !== null ? el('span', { className: 'lv-badge ' + (g.ok ? 'lv-ok' : 'lv-err') }, fx(g.fillPct, 1) + ' %') : (g && g.n ? t('lowvolt.rt.nosize') : '')),
          el('td', {}, xBtn(t('lowvolt.rt.removeSeg'), () => { P().routes.segments = P().routes.segments.filter((x) => x !== s); for (const q of P().circuits) q.cable.route = (q.cable.route || []).filter((id) => id !== s.id); ctx.commit(); })));
      })),
      el('div', { className: 'lv-row' }, btn(t('lowvolt.rt.addSeg'), 'plus-lg', () => { P().routes.segments.push(seg0()); ctx.commit(); }, { 'data-lv-act': 'addSeg' })),
      el('h4', {}, t('lowvolt.rt.limits')),
      el('div', { className: 'lv-grid' }, Object.entries(FILL_LIMITS).map(([key, q]) => field(t('lowvolt.rt.limit.' + key), input(R.limits, key, 'num', { min: 1, max: 100, 'data-lv-limit': key }), '%', true, el('small', {}, q.cite + ' ', unread())))),
      el('div', { className: 'lv-grid' },
        field(t('lowvolt.rt.groupText'), input(R, 'groupText', 'area', { placeholder: t('lowvolt.rt.groupPh'), 'data-lv-group': '' }), '', true, el('small', { className: gt.errors.length ? 'lv-warn' : '' }, gt.ok ? t('lowvolt.rt.groupRead', { n: gt.rows.length }) : gt.errors.length ? t('lowvolt.tbl.lines', { n: gt.errors.length, line: gt.errors[0].line }) : t('lowvolt.rt.groupNone'))),
        field(t('lowvolt.tbl.cite'), input(R, 'groupCite', 'text', { maxlength: 300, placeholder: t('lowvolt.ph.cite') }), '', true)),
      el('h4', {}, t('lowvolt.rt.cableTitle')),
      el('div', { className: 'lv-row' }, sel),
      c ? el('div', { 'data-lv-route-detail': c.id },
        el('div', { className: 'lv-row', 'data-lv-route-list': '' }, R.segments.length ? R.segments.map((s) => {
          const cb = el('input', { type: 'checkbox', className: 'form-check-input', 'data-lv-route-seg': s.id });
          cb.checked = (k.route || []).includes(s.id);
          cb.onchange = () => { const set = new Set(k.route || []); if (cb.checked) set.add(s.id); else set.delete(s.id); k.route = R.segments.map((x) => x.id).filter((id) => set.has(id)); ctx.commit(); };
          return el('label', { className: 'lv-check' }, cb, ' ' + (s.name || s.id));
        }) : el('span', { className: 'lv-note' }, t('lowvolt.rt.noSegs'))),
        el('div', { className: 'lv-grid lv-grid3' },
          field(t('lowvolt.rt.extraM'), input(k, 'extraM', 'num', { min: 0, 'data-lv-route-f': 'extraM' }), 'm'),
          field(t('lowvolt.rt.odMm'), input(k, 'odMm', 'num', { min: 0, placeholder: t('lowvolt.rt.odPh'), 'data-lv-route-f': 'odMm' }, { nullable: true }), 'mm'),
          field(t('lowvolt.rt.cores'), input(k, 'cores', 'num', { min: 1, step: 1, placeholder: c.poles === 3 ? '5' : '3' }, { nullable: true })),
          field(t('lowvolt.rt.kFromRoute'), input(k, 'kFromRoute', 'check', { 'data-lv-route-f': 'kFromRoute' })))) : null,
      el('p', { className: 'lv-note' }, t('lowvolt.rt.cableNote')),
      res.cables.length ? table([t('lowvolt.col.name'), t('lowvolt.rt.length'), t('lowvolt.rt.od'), t('lowvolt.rt.kgroup')], res.cables.map((x) => el('tr', { 'data-lv-route-row': x.circuit },
        el('td', {}, x.name), el('td', {}, fx(x.lengthM, 1) + ' m = ' + fx(x.routeM, 1) + ' + ' + fx(x.extraM, 1)), el('td', {}, x.odMm ? fx(x.odMm, 1) + ' mm' + (x.estimated ? ' (' + t('lowvolt.rt.estimated') + ')' : '') : ''), el('td', {}, x.kGroup === null ? '' : fx(x.kGroup, 2))))) : null);
  }

  // ---------------------------------------------------------------------------------------------------- harmonics (EC.12.2)
  function secHarmonics() {
    const p = P(), circuits = p.circuits, hm = analyzeHarmonics(cur());
    if (!circuits.some((c) => c.id === st.harmPick)) st.harmPick = circuits[0] ? circuits[0].id : '';
    const c = circuits.find((x) => x.id === st.harmPick);
    const sel = el('select', { 'data-lv': 'harmCircuit', 'aria-label': t('lowvolt.rt.circuit') }, circuits.map((x) => el('option', { value: x.id }, (x.number ? x.number + ' ' : '') + (x.name || ''))));
    sel.value = st.harmPick; sel.onchange = () => { st.harmPick = sel.value; ctx.draw(); };
    const loadEd = (l) => {
      const sp = parseSpectrum(l.harm), isPreset = !!PRESETS[String(l.harm || '').trim()];
      const ps = el('select', { 'data-lv-harm-preset': l.id, 'aria-label': t('lowvolt.hm.preset') }, [['', t('lowvolt.hm.none')], ...Object.keys(PRESETS).map((k) => [k, t('lowvolt.hm.preset.' + k)]), ['custom', t('lowvolt.hm.custom')]].map(([v, w]) => el('option', { value: v }, w)));
      ps.value = isPreset ? l.harm.trim() : (l.harm ? 'custom' : '');
      ps.onchange = () => { l.harm = ps.value === 'custom' ? (l.harm && !isPreset ? l.harm : '3, 30\n5, 20') : ps.value; ctx.commit(); };
      return el('div', { className: 'lv-grid', 'data-lv-harm-load': l.id },
        el('div', {}, el('strong', {}, l.name || t('lowvolt.new.load')), ' ', ps),
        isPreset ? el('small', { className: 'lv-note' }, PRESETS[l.harm.trim()].cite + ' ') : (l.harm ? field(t('lowvolt.hm.text'), input(l, 'harm', 'area', { rows: 4, placeholder: t('lowvolt.hm.ph'), 'data-lv-harm-text': l.id }), '', true, el('small', { className: sp.errors.length ? 'lv-warn' : '' }, sp.errors.length ? t('lowvolt.tbl.lines', { n: sp.errors.length, line: sp.errors[0].line }) : t('lowvolt.hm.read', { n: sp.lines.length }))) : null));
    };
    return fold('harmonics', false, t('lowvolt.sec.harmonics'),
      el('p', { className: 'lv-note' }, t('lowvolt.hm.help')),
      el('div', { className: 'lv-row' }, sel),
      c ? c.loads.map(loadEd) : null,
      el('h4', {}, t('lowvolt.hm.title')),
      hm.any ? el('div', { 'data-lv-harm-result': '' },
        table([t('lowvolt.col.name'), 'I1 (A)', 'THDi (%)', 'Irms (A)', t('lowvolt.hm.neutral'), 'K', t('lowvolt.col.iz')], hm.circuits.map((x) => el('tr', { 'data-lv-harm-row': x.id, className: x.rmsOver || x.neutralOver ? 'lv-err' : '' },
          el('td', {}, x.name), el('td', {}, fx(x.i1, 1)), el('td', { 'data-lv-harm-thd': '' }, fx(x.thd * 100, 1)), el('td', { 'data-lv-harm-rms': '' }, fx(x.rms, 1)), el('td', { 'data-lv-harm-n': '' }, x.neutral === null ? '' : fx(x.neutral, 1)), el('td', {}, fx(x.k, 2)), el('td', {}, x.iz === null || x.iz === undefined ? '' : fx(x.iz, 1))))),
        table([t('lowvolt.col.board'), 'THDi (%)', 'THDv (%)', t('lowvolt.hm.limit'), 'K'], hm.boards.map((b) => el('tr', { 'data-lv-harm-board': b.id, className: b.over ? 'lv-warn' : '' }, el('td', {}, b.name), el('td', {}, fx(b.thdI * 100, 1)), el('td', { 'data-lv-harm-thdv': '' }, fx(b.thdV * 100, 2)), el('td', {}, fx(P().settings.thdVLimitPct, 1)), el('td', {}, fx(b.k, 2))))),
        hm.problems.length ? el('ul', {}, hm.problems.map((q) => el('li', { className: q.severity === 'error' ? 'lv-err' : 'lv-warn' }, t('lowvolt.p.' + q.code, Object.fromEntries(Object.entries(q.vars).map(([a, b]) => [a, typeof b === 'number' ? fx(b, 1) : b])))))) : null) : el('p', { className: 'lv-note' }, t('lowvolt.hm.empty')),
      el('p', { className: 'lv-note lv-warn' }, t('lowvolt.hm.note') + ' ', unread()));
  }

  // ---------------------------------------------------------------------------------------------------- rule packs (EC.12.2)
  const packs = () => (Array.isArray(globalThis.ccLowvoltRules) ? globalThis.ccLowvoltRules : []).map((raw) => readPack(raw)).filter((r) => r.ok).map((r) => r.pack);
  function secRules() {
    const list = packs(), mine = (() => { try { return (ctx.storage.get('packs') || []).map((r) => readPack(r)).filter((r) => r.ok).map((r) => r.pack); } catch { return []; } })();
    const all = [...list, ...mine];
    if (!all.some((x) => x.id === st.packPick)) st.packPick = all[0] ? all[0].id : '';
    const pack = all.find((x) => x.id === st.packPick);
    const sel = el('select', { 'data-lv': 'packPick', 'aria-label': t('lowvolt.rl.pick') }, all.map((x) => el('option', { value: x.id }, x.name)));
    sel.value = st.packPick; sel.onchange = () => { st.packPick = sel.value; ctx.draw(); };
    const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, 'data-lv-packfile': '' });
    file.onchange = async () => {
      const f = file.files && file.files[0]; if (!f) return; const r = readPack(await f.text()); file.value = '';
      if (!r.ok) { ctx.say(t('lowvolt.rl.bad', { why: t('lowvolt.rl.err.' + r.errors[0].key) }), 'lv-err'); return; }
      try { const keep = (ctx.storage.get('packs') || []).filter((x) => x && x.id !== r.pack.id); ctx.storage.set('packs', [...keep, { format: RULES_FORMAT, version: 1, ...r.pack }]); } catch { /* storage is a convenience */ }
      st.packPick = r.pack.id; ctx.say(t('lowvolt.rl.loaded', { name: r.pack.name, n: r.pack.values.length })); ctx.draw();
    };
    const src = (k) => (pack.sources.find((s) => s.key === k) || {}).title || k;
    return fold('rules', false, t('lowvolt.sec.rules'),
      el('p', { className: 'lv-note' }, t('lowvolt.rl.help')),
      el('div', { className: 'lv-row' }, all.length ? sel : el('span', { className: 'lv-note', 'data-lv-nopack': '' }, t('lowvolt.rl.none')),
        pack ? btn(t('lowvolt.rl.apply'), 'check-lg', () => { const r = applyPack(P(), pack); try { ctx.storage.set('packname', pack.name); } catch { /* storage */ } ctx.set(r.project); ctx.say(t('lowvolt.rl.applied', { name: pack.name, n: r.changes.length, c: r.circuits })); }, { 'data-lv-act': 'applyPack' }) : null,
        btn(t('lowvolt.rl.open'), 'box-arrow-in-down', () => file.click(), { 'data-lv-act': 'packOpen' }), file,
        btn(t('lowvolt.rl.save'), 'box-arrow-up', () => { ctx.download('my-rules.lvrules.json', JSON.stringify(packFromSettings(P(), { id: 'my-rules', name: t('lowvolt.rl.mine') }), null, 1) + '\n', 'application/json'); ctx.say(t('lowvolt.rl.saved')); }, { 'data-lv-act': 'packSave' })),
      pack ? el('div', { 'data-lv-pack': pack.id },
        pack.notes.map((n) => el('p', { className: 'lv-note' }, n)),
        table([t('lowvolt.rep.setting'), t('lowvolt.rep.value'), t('lowvolt.rep.source'), t('lowvolt.rep.read')], pack.values.map((v) => el('tr', { 'data-lv-pack-row': v.key },
          el('td', {}, v.key === 'lightingMaxDropPct' ? t('lowvolt.rl.lightingDrop') : t('lowvolt.set.' + v.key)), el('td', {}, v.value + (v.unit ? ' ' + v.unit : '')),
          el('td', { className: 'lv-wrap' }, src(v.standard) + (v.clause ? ', ' + v.clause : '') + (v.where ? '. ' + v.where : '') + (v.note ? ' ' + v.note : '')),
          el('td', {}, el('span', { className: 'lv-tag ' + (v.read === 'none' ? 'lv-warn' : '') }, t('lowvolt.read.' + v.read))))))) : null,
      el('p', { className: 'lv-note lv-warn' }, t('lowvolt.rl.note')),
      ctx.own('cadcraft-lowvolt-rules', t('lowvolt.od.rules.help')));
  }

  // ---------------------------------------------------------------------------------------------------- the person's device curves (EC.12.2)
  const libs = () => { try { return (ctx.storage.get('curvelib') || []).map((r) => readLibrary(r)).filter((r) => r.ok).map((r) => r.library); } catch { return []; } };
  function secCurves() {
    const lib = libs(), curves = lib.flatMap((l) => l.curves.map((c) => ({ ...c, lib: l.name })));
    const circuits = P().circuits;
    if (!curves.some((c) => c.id === st.curvePick)) st.curvePick = curves[0] ? curves[0].id : '';
    if (!circuits.some((c) => c.id === st.curveCircuit)) st.curveCircuit = circuits[0] ? circuits[0].id : '';
    const cv = curves.find((c) => c.id === st.curvePick);
    const sel = el('select', { 'data-lv': 'curvePick', 'aria-label': t('lowvolt.cl.pick') }, curves.map((c) => el('option', { value: c.id }, c.name)));
    sel.value = st.curvePick; sel.onchange = () => { st.curvePick = sel.value; ctx.draw(); };
    const cs = el('select', { 'data-lv': 'curveCircuit', 'aria-label': t('lowvolt.rt.circuit') }, circuits.map((x) => el('option', { value: x.id }, (x.number ? x.number + ' ' : '') + (x.name || ''))));
    cs.value = st.curveCircuit; cs.onchange = () => { st.curveCircuit = cs.value; };
    const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, 'data-lv-curvefile': '' });
    file.onchange = async () => {
      const f = file.files && file.files[0]; if (!f) return; const r = readLibrary(await f.text()); file.value = '';
      if (!r.ok) { ctx.say(t('lowvolt.cl.bad', { why: t('lowvolt.cl.err.' + (r.errors[0] ? r.errors[0].key : 'points')) }), 'lv-err'); return; }
      try { const keep = (ctx.storage.get('curvelib') || []).filter((x) => x && x.name !== r.library.name); ctx.storage.set('curvelib', [...keep, JSON.parse(toLibraryText(r.library))]); } catch { /* storage is a convenience */ }
      ctx.say(t('lowvolt.cl.loaded', { name: r.library.name, n: r.library.curves.length })); ctx.draw();
    };
    return fold('curves', false, t('lowvolt.sec.curves'),
      el('p', { className: 'lv-note' }, t('lowvolt.cl.help')),
      el('div', { className: 'lv-row' }, btn(t('lowvolt.cl.open'), 'box-arrow-in-down', () => file.click(), { 'data-lv-act': 'curveOpen' }), file,
        lib.length ? btn(t('lowvolt.cl.save'), 'box-arrow-up', () => { ctx.download('curves.lvcurves.json', toLibraryText(lib[0]), 'application/json'); ctx.say(t('lowvolt.cl.saved')); }, { 'data-lv-act': 'curveSave' }) : null,
        btn(t('lowvolt.cl.fromCircuit'), 'plus-lg', () => {
          const c = P().circuits.find((x) => x.id === st.curveCircuit); if (!c || c.device.kind !== 'table') { ctx.say(t('lowvolt.cl.needTable'), 'lv-err'); return; }
          const name = c.device.curveName || c.name || c.number, entry = { id: newId('cv'), name, kind: 'fuse', ratingA: c.device.ratingA, icuKA: c.device.icuKA, i2t: c.device.i2t, points: c.device.points, pointsMin: c.device.pointsMin, source: t('lowvolt.cl.typed') };
          const r = readLibrary({ format: CURVES_FORMAT, version: 1, name: t('lowvolt.cl.mine'), curves: [...(lib.find((l) => l.name === t('lowvolt.cl.mine'))?.curves || []), entry] });
          if (!r.ok) { ctx.say(t('lowvolt.cl.bad', { why: t('lowvolt.cl.err.points') }), 'lv-err'); return; }
          try { const keep = (ctx.storage.get('curvelib') || []).filter((x) => x && x.name !== r.library.name); ctx.storage.set('curvelib', [...keep, JSON.parse(toLibraryText(r.library))]); } catch { /* storage */ }
          ctx.say(t('lowvolt.cl.added', { name })); ctx.draw();
        }, { 'data-lv-act': 'curveAdd' })),
      curves.length ? el('div', {},
        el('div', { className: 'lv-row' }, sel, cs, btn(t('lowvolt.cl.use'), 'check-lg', () => {
          const c = P().circuits.find((x) => x.id === st.curveCircuit); if (!c || !cv) return;
          c.device = { ...c.device, ...deviceFromCurve(cv) }; ctx.commit(); ctx.say(t('lowvolt.cl.used', { name: cv.name }));
        }, { 'data-lv-act': 'curveUse' })),
        cv ? el('p', { className: 'lv-note', 'data-lv-curve-info': '' }, t('lowvolt.cl.info', { n: cv.points.length, min: cv.pointsMin.length, src: cv.source || t('lowvolt.cl.nosrc') }) + (cv.warnings.length ? ' ' + cv.warnings.map((w) => t('lowvolt.cl.warn.' + w)).join(' ') : '')) : null) : el('p', { className: 'lv-note', 'data-lv-nocurve': '' }, t('lowvolt.cl.none')),
      el('p', { className: 'lv-note lv-warn' }, t('lowvolt.cl.note')));
  }

  // ---------------------------------------------------------------------------------------------------- live link (EC.5.2)
  function secLive() {
    const on = el('input', { type: 'checkbox', className: 'form-check-input', 'data-lv-live': 'on' });
    on.checked = live.on; on.disabled = !live.supported;
    on.onchange = () => { live.setOn(on.checked); if (live.on) live.now(); ctx.draw(); };
    const mode = el('select', { 'data-lv-live': 'mode', 'aria-label': t('lowvolt.lv.mode') }, [['offer', t('lowvolt.lv.mode.offer')], ['apply', t('lowvolt.lv.mode.apply')]].map(([v, w]) => el('option', { value: v }, w)));
    mode.value = live.mode; mode.onchange = () => { live.setMode(mode.value); ctx.draw(); };
    return fold('live', false, t('lowvolt.sec.live'),
      el('p', { className: 'lv-note' }, t('lowvolt.lv.help')),
      live.supported ? null : el('p', { className: 'lv-note lv-warn' }, t('lowvolt.lv.unsupported')),
      el('div', { className: 'lv-row' }, el('label', { className: 'lv-check' }, on, ' ' + t('lowvolt.lv.on')), mode, btn(t('lowvolt.lv.sendNow'), 'send', () => { live.now(); ctx.draw(); }, { 'data-lv-act': 'liveSend', disabled: !live.on })),
      el('p', { className: 'lv-note', 'data-lv-live-status': '' }, !live.on ? t('lowvolt.lv.off') : live.peers.length ? t('lowvolt.lv.peers', { n: live.peers.length, who: live.peers.map((x) => x.app).join(', ') }) : t('lowvolt.lv.alone')),
      live.last ? el('p', { className: 'lv-note', 'data-lv-live-last': '' }, live.last) : null,
      el('p', { className: 'lv-note' }, t('lowvolt.lv.limits')));
  }

  return [secRoutes(), secHarmonics(), secRules(), secCurves(), secLive()];
}
