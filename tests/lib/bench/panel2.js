/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel2.js — the tabs EC.21.2 adds to the Test bench panel: instrument addresses, stations in parallel, large measurement sets, trained
 * inspection models, and code and text reading. Same rules as panel.js: text is set as text, every word a `testbench.*` key.
 *
 * extraTabs(ctx) → { tabs: [{ id, title, render(body) }], api: { resource, runStations, indexChannel, train, readCodes, … } }
 * ctx = { T, say, host, state, bench, setPicture(img, name), fresh(id), show(id) }
 */
import { el, table, plot, field, select, button, fold, pickFile, fmt } from '../buslab/ui.js';
import { createBench, simTransport } from './scpi.js';
import { runSequence, checkSequence } from './sequence.js';
import * as visa from './visa.js';
import * as st from './stations.js';
import * as sets from './sets.js';
import * as learn from './learn.js';
import * as codes from './codes.js';
import * as vi from './vision.js';

const num = (el_, d) => { const v = Number(el_.value); return Number.isFinite(v) ? v : d; };
const paint = (canvas, img) => { canvas.width = img.w; canvas.height = img.h; canvas.getContext('2d').putImageData(new ImageData(vi.toRgba(img), img.w, img.h), 0, 0); };

export function extraTabs(ctx) {
  const { T, say, host, state } = ctx, redo = {}, fresh = (id) => { if (redo[id]) redo[id](); };
  Object.assign(state, { res: { text: 'TCPIP0::sim-psu::INSTR' }, stationsRun: null, set: null, model: null, train: { X: [], y: [], pics: 0 }, codeResult: null });
  const whyOf = (e) => T('res.why.' + (['studio_only', 'bad_resource', 'no_bench', 'no_node', 'not_allowed', 'cancelled', 'no_pyvisa', 'visa_open_failed', 'visa_error', 'no_usbtmc', 'usbtmc_open_failed', 'not_found', 'bad_host', 'public_host', 'timeout', 'closed'].includes(String((e && (e.code || e.message)) || '')) ? String(e.code || e.message) : 'other'));

  // ------------------------------------------------------------------ addresses
  async function resource(text, command = '') {
    state.res.text = text;
    const p = visa.parseResource(text), rt = visa.route(p, { studio: !!host.runner, os: 'linux' });
    state.last.resource = { ok: p.ok, interface: p.interface, normalized: p.normalized, how: rt.how, why: p.why };
    let answer = null, bad = false;
    if (p.ok && command) {
      try { const tr = visa.transportFor(text, { bench: ctx.bench, runner: host.runner, script: host.runner ? () => host.script() : null, os: 'linux' }); const a = await tr.query(command); answer = a === null || a === undefined ? T('inst.noanswer') : a instanceof Uint8Array ? T('inst.block', { n: a.length }) : a; } catch (e) { answer = whyOf(e); bad = true; }
      state.last.resource.answer = answer; state.last.resource.answerBad = bad;
    }
    return { parsed: p, route: rt, answer, bad };
  }
  const resTab = { id: 'res', title: T('tab.res'), render(body) {
    const inp = el('input', { type: 'text', value: state.res.text, className: 'form-control form-control-sm bl-mono', 'data-bench': 'res-text', spellcheck: 'false' }), cmd = el('input', { type: 'text', value: '*IDN?', className: 'form-control form-control-sm bl-mono', 'data-bench': 'res-cmd' }), out = el('div', { 'data-bench-res': '' }), ex = el('div', { className: 'bl-row' });
    const FIELDS = ['interface', 'board', 'class', 'host', 'port', 'vendor', 'product', 'serial', 'primary', 'secondary', 'hislip', 'deviceName', 'chassis', 'slot', 'device', 'function', 'logicalAddress', 'interfaceNumber'];
    const show = async (send) => {
      const r = await resource(inp.value.trim(), send ? cmd.value : '');
      if (!r.parsed.ok) { out.replaceChildren(el('p', { className: 'bl-bad', 'data-bench-res-bad': '', text: T('res.bad', { why: T('res.parse.' + r.parsed.why) }) })); say(T('res.bad', { why: T('res.parse.' + r.parsed.why) }), true); return; }
      const rows = FIELDS.filter((f) => r.parsed[f] !== undefined).map((f) => [T('res.field.' + f), f === 'vendor' || f === 'product' ? '0x' + r.parsed[f].toString(16).toUpperCase().padStart(4, '0') : String(r.parsed[f])]);
      out.replaceChildren(el('p', { className: 'bl-note', 'data-bench-res-norm': '', text: T('res.norm', { text: r.parsed.normalized }) }), table([T('res.col.part'), T('res.col.value')], rows, { mono: [1], nowrap: true, attrs: { 'data-bench-table': 'res' } }),
        el('p', { 'data-bench-res-how': r.route.how, className: r.route.how === 'browser' ? 'bl-warn' : 'bl-ok', text: T('res.how.' + r.route.how) + (r.route.needs.length ? ' ' + T('res.needs', { list: r.route.needs.map((n) => T('res.need.' + n)).join(', ') }) : '') }),
        r.answer !== null ? el('p', { className: r.bad ? 'bl-bad' : 'bl-ok', 'data-bench-res-answer': '', text: r.answer }) : null);
      if (send) say(r.bad ? r.answer : T('inst.sent'), r.bad);
    };
    ['TCPIP0::sim-psu::INSTR', 'TCPIP0::sim-dmm::INSTR', 'TCPIP0::sim-scope::INSTR', 'GPIB0::22::INSTR', 'USB0::0x2A8D::0x0101::MY12345678::INSTR', 'TCPIP0::192.168.0.10::5025::SOCKET', 'ASRL/dev/ttyUSB0::INSTR', 'PXI0::CHASSIS1::SLOT4::INSTR'].forEach((x, i) => ex.append(button(x.replace(/::INSTR$/, ''), null, () => { inp.value = x; show(false); }, { 'data-bench-res-example': String(i) })));
    body.append(el('p', { className: 'bl-note', text: T('res.intro') }), el('p', { className: 'bl-note bl-warn', text: T('res.unchecked') }), field(T('res.label'), inp, T('res.hint'), true), field(T('inst.command'), cmd, null, true),
      el('div', { className: 'bl-row' }, button(T('res.check'), 'check2-circle', () => show(false), { 'data-bench-act': 'res-check' }), button(T('inst.send'), 'send', () => show(true), { primary: true, 'data-bench-act': 'res-send' })), out, fold(T('res.examples'), false, ex),
      fold(T('res.devices.title'), false, el('p', { className: 'bl-note', text: T('res.devices') })));
    show(false);
  } };

  // ------------------------------------------------------------------ stations
  async function runStations({ units = 12, stations = 4, shared = true, badEvery = 5 } = {}) {
    const problems = checkSequence(state.sequence, ['psu', 'dmm', 'scope']); if (problems.length) { state.last.problems = problems; ctx.fresh('seq'); throw new Error('sequence_problems'); }
    const list = Array.from({ length: units }, (_, i) => ({ serial: 'SN' + String(i + 1).padStart(4, '0'), loadOhms: badEvery > 0 && (i + 1) % badEvery === 0 ? 7 : 10 + (i % 3) * 0.05, noise: 0.002, seed: i + 1 }));
    const sharedBench = createBench({ loadOhms: 10 }), t0 = performance.now();
    const make = (u) => { const b = createBench({ loadOhms: u.loadOhms, noise: u.noise, seed: u.seed }); return { psu: simTransport(b.psu), dmm: simTransport(b.dmm), scope: shared ? simTransport(sharedBench.scope) : simTransport(b.scope), _b: b }; };
    const r = await st.runParallel({ sequence: state.sequence, units: list, stations, shared: shared ? ['scope'] : [], makeTransports: make, wait: async (ms) => { await new Promise((x) => setTimeout(x, Math.min(2, ms))); } });
    r.ms = performance.now() - t0; state.stationsRun = r;
    state.last.stations = { total: r.total, passed: r.passed, failed: r.failed, yield: r.yield, maxConcurrent: r.maxConcurrent, sharedWaits: r.sharedWaits, ms: r.ms };
    say(T('stations.done', { total: r.total, passed: r.passed, yield: fmt(r.yield * 100, 4), stations: r.stations.length })); fresh('stations'); return r;
  }
  const stationsTab = { id: 'stations', title: T('tab.stations'), render(body) {
    const nU = el('input', { type: 'number', min: '1', max: '500', value: '12', 'data-bench': 'st-units' }), nS = el('input', { type: 'number', min: '1', max: '16', value: '4', 'data-bench': 'st-stations' }), bad = el('input', { type: 'number', min: '0', max: '100', value: '5', 'data-bench': 'st-bad' }), sh = el('input', { type: 'checkbox', className: 'form-check-input', checked: true, 'data-bench': 'st-shared' }), out = el('div', { 'data-bench-stations': '' });
    const go = () => runStations({ units: Math.max(1, Math.min(500, Math.round(num(nU, 12)))), stations: Math.max(1, Math.min(16, Math.round(num(nS, 4)))), shared: sh.checked, badEvery: Math.round(num(bad, 5)) }).catch((e) => say(e.message === 'sequence_problems' ? T('stations.problems') : String(e.message), true));
    body.append(el('p', { className: 'bl-note', text: T('stations.intro') }), el('div', { className: 'bl-grid bl-grid3' }, field(T('stations.units'), nU), field(T('stations.count'), nS), field(T('stations.bad'), bad, T('stations.bad.hint'))),
      el('label', { className: 'form-check' }, sh, el('span', { className: 'form-check-label', text: T('stations.shared') })), el('div', { className: 'bl-row' }, button(T('stations.run'), 'play-fill', go, { primary: true, 'data-bench-act': 'st-run' })), out);
    redo.stations = () => {
      const r = state.stationsRun; if (!r) { out.replaceChildren(el('p', { className: 'bl-note', text: T('stations.none') })); return; }
      out.replaceChildren(el('p', { className: 'fw-bold ' + (r.failed ? 'bl-warn' : 'bl-ok'), 'data-bench-st-verdict': '', text: T('stations.verdict', { total: r.total, passed: r.passed, failed: r.failed, yield: fmt(r.yield * 100, 4) }) }),
        el('p', { className: 'bl-note', 'data-bench-st-info': '', text: T('stations.info', { concurrent: r.maxConcurrent, stations: r.stations.length, waits: r.sharedWaits.scope ?? 0, ms: Math.round(r.ms) }) }),
        el('div', { className: 'bl-scroll' }, table([T('stations.col.step'), T('stations.col.n'), T('stations.col.mean'), T('stations.col.std'), T('stations.col.cp'), T('stations.col.cpk'), T('stations.col.fails')], r.byStep.map((s) => [s.name, s.n, fmt(s.mean, 5), fmt(s.std, 3), s.cp === null ? '–' : fmt(s.cp, 3), s.cpk === null ? '–' : fmt(s.cpk, 3), s.fails]), { nowrap: true, attrs: { 'data-bench-table': 'stationstats' } })),
        fold(T('stations.units.title'), false, el('div', { className: 'bl-scroll' }, table([T('stations.col.serial'), T('stations.col.station'), T('seq.col.verdict')], r.units.map((u) => ({ cells: [u.serial, u.station + 1, u.result.pass ? T('pass') : T('fail')], className: u.result.pass ? '' : 'bl-bad' })), { mono: [0], nowrap: true, attrs: { 'data-bench-table': 'stationunits' } }))),
        el('div', { className: 'bl-row' }, button(T('stations.csv'), 'download', () => host.download('stations.csv', st.summaryCsv(r), 'text/csv'), { 'data-bench-act': 'st-csv' })));
    };
    redo.stations();
  } };

  // ------------------------------------------------------------------ large sets
  const synth = (n) => { const a = new Float64Array(n); let s = 1234567; for (let i = 0; i < n; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; a[i] = Math.sin(i * 0.0005) + 0.1 * (s / 4294967296 - 0.5); } for (const k of [0.31, 0.62, 0.87]) a[Math.floor(n * k)] = 4 + k; return a; };
  function indexChannel(samples, label = '', opts = {}) {
    const t0 = performance.now(), ix = sets.buildIndex(samples, opts), ms = performance.now() - t0;
    state.set = { samples, ix, label, buildMs: ms, bytes: sets.toBytes(ix).length }; state.last.set = { n: ix.n, levels: ix.levels.length, buildMs: ms, indexBytes: state.set.bytes };
    say(T('sets.built', { n: ix.n, ms: Math.round(ms), kb: Math.max(1, Math.round(state.set.bytes / 1024)) })); fresh('sets'); return state.set;
  }
  const setsTab = { id: 'sets', title: T('tab.sets'), render(body) {
    const src = el('select', { className: 'form-select form-select-sm', 'data-bench': 'set-source' }), n = el('input', { type: 'number', min: '1000', max: '30000000', step: '1000', value: '2000000', 'data-bench': 'set-n' }), out = el('div', { 'data-bench-sets': '' });
    const fillSrc = () => { src.replaceChildren(el('option', { value: '', text: T('sets.synthetic') }), ...Object.keys(state.channels).map((k) => el('option', { value: k, text: k }))); };
    fillSrc();
    body.append(el('p', { className: 'bl-note', text: T('sets.intro') }), el('div', { className: 'bl-grid' }, field(T('sets.source'), src, T('sets.source.hint')), field(T('sets.n'), n, T('sets.n.hint'))),
      el('div', { className: 'bl-row' }, button(T('sets.build'), 'database', () => { fillSrc(); const k = src.value; const s = k ? Float64Array.from(state.channels[k].data) : synth(Math.max(1000, Math.min(3e7, Math.round(num(n, 2e6))))); indexChannel(s, k || T('sets.synthetic')); }, { primary: true, 'data-bench-act': 'set-build' })), out);
    redo.sets = () => {
      fillSrc(); const S = state.set; if (!S) { out.replaceChildren(el('p', { className: 'bl-note', text: T('sets.none') })); return; }
      const i0 = el('input', { type: 'number', min: '0', value: '0', 'data-bench': 'set-i0' }), i1 = el('input', { type: 'number', min: '1', value: String(S.ix.n), 'data-bench': 'set-i1' }), thr = el('input', { type: 'number', step: 'any', value: '3', 'data-bench': 'set-thr' }), qout = el('div', { 'data-bench-set-query': '' }), eout = el('div', { 'data-bench-set-events': '' });
      const d = sets.decimate(S.ix, S.samples, 0, S.ix.n, 600);
      const ask = () => { const a = Math.max(0, Math.floor(num(i0, 0))), b = Math.min(S.ix.n, Math.floor(num(i1, S.ix.n))), t0 = performance.now(), r = sets.range(S.ix, S.samples, a, b), ms = performance.now() - t0; state.last.setQuery = { ...r, ms }; qout.replaceChildren(table([T('analysis.col.what'), T('seq.col.value')], [['n', r.count], ['min', fmt(r.min, 8)], ['max', fmt(r.max, 8)], ['mean', fmt(r.mean, 8)], ['rms', fmt(r.rms, 8)], ['std', fmt(r.std, 8)]], { nowrap: true, attrs: { 'data-bench-table': 'setrange' } }), el('p', { className: 'bl-note', text: T('sets.query.time', { ms: ms.toFixed(3), n: r.count }) })); };
      const find = () => { const ev = sets.events(S.ix, S.samples, num(thr, 3), { hysteresis: 0.1, max: 200 }); state.last.setEvents = ev.map((e) => ({ start: e.start, peak: e.peak })); eout.replaceChildren(el('p', { 'data-bench-set-evinfo': '', text: T('sets.events.count', { n: ev.length }) }), ev.length ? table([T('sets.col.start'), T('sets.col.end'), T('sets.col.peak')], ev.slice(0, 50).map((e) => [e.start, e.end, fmt(e.peak, 6)]), { mono: [0, 1], nowrap: true, attrs: { 'data-bench-table': 'setevents' } }) : null); };
      out.replaceChildren(el('p', { className: 'bl-note', 'data-bench-set-info': '', text: T('sets.info', { label: S.label, n: S.ix.n, levels: S.ix.levels.length, ms: Math.round(S.buildMs), kb: Math.max(1, Math.round(S.bytes / 1024)) }) }),
        plot([{ name: T('sets.max'), x: d.x, y: d.max }, { name: T('sets.min'), x: d.x, y: d.min }], { xlabel: T('sets.axis'), attrs: { 'data-bench-plot': 'set' } }),
        el('div', { className: 'bl-grid' }, field(T('sets.from'), i0), field(T('sets.to'), i1)), el('div', { className: 'bl-row' }, button(T('sets.ask'), 'calculator', ask, { 'data-bench-act': 'set-ask' })), qout,
        el('div', { className: 'bl-grid' }, field(T('sets.threshold'), thr)), el('div', { className: 'bl-row' }, button(T('sets.find'), 'search', find, { 'data-bench-act': 'set-find' }), button(T('sets.save'), 'download', () => host.download('index.ccix', sets.toBytes(S.ix), 'application/octet-stream'), { 'data-bench-act': 'set-save' })), eout);
      ask();
    };
    redo.sets();
  } };

  // ------------------------------------------------------------------ trained inspection models
  const KINDS = ['good', 'scratch', 'chip', 'dark'];
  function addMade(kinds = KINDS, perClass = 30, jitter = 1) { for (let k = 0; k < kinds.length; k++) for (let i = 0; i < perClass; i++) { state.train.X.push(learn.features(learn.partPicture(kinds[k], 100 * KINDS.indexOf(kinds[k]) + i + state.train.pics, { jitter }))); state.train.y.push(kinds[k]); } state.train.pics += perClass; fresh('learn'); }
  function train({ epochs = 150, hidden = 12, seed = 5 } = {}) {
    const T0 = state.train; if (new Set(T0.y).size < 2) throw new Error('needs_two');
    const sp = learn.split(T0.X, T0.y, { test: 0.25, seed: 3 }), t0 = performance.now();
    const m = learn.trainClassifier(sp.train.X, sp.train.y, { hidden, epochs, seed }), ev = sp.test.X.length ? learn.evaluate(m, sp.test.X, sp.test.y) : null;
    state.model = { m, ev, ms: performance.now() - t0, split: [sp.train.X.length, sp.test.X.length] };
    state.last.model = { accuracy: ev ? ev.accuracy : null, classes: m.classes, train: sp.train.X.length, test: sp.test.X.length, ms: state.model.ms, loss: m.history[m.history.length - 1].loss };
    say(T('learn.trained', { train: sp.train.X.length, test: sp.test.X.length, acc: ev ? fmt(ev.accuracy * 100, 4) : '–' })); fresh('learn'); return state.model;
  }
  function inspect() { const img = state.picture; if (!img || !state.model) return null; const r = learn.predict(state.model.m, learn.features(img)); state.last.inspect = { label: r.label, probs: r.probs }; return r; }
  const learnTab = { id: 'learn', title: T('tab.learn'), render(body) {
    const label = el('input', { type: 'text', value: 'good', 'data-bench': 'learn-label' }), out = el('div', { 'data-bench-learn': '' }), ep = el('input', { type: 'number', min: '10', max: '2000', value: '150', 'data-bench': 'learn-epochs' });
    body.append(el('p', { className: 'bl-note', text: T('learn.intro') }), el('p', { className: 'bl-note bl-warn', text: T('learn.limits') }),
      el('div', { className: 'bl-row' }, button(T('learn.made'), 'stars', () => { state.train = { X: [], y: [], pics: 0 }; state.model = null; addMade(); say(T('learn.made.done', { n: state.train.X.length })); }, { 'data-bench-act': 'learn-made' }), button(T('learn.clear'), 'eraser', () => { state.train = { X: [], y: [], pics: 0 }; state.model = null; fresh('learn'); }, { 'data-bench-act': 'learn-clear' })),
      el('div', { className: 'bl-grid' }, field(T('learn.label'), label, T('learn.label.hint')), field(T('learn.epochs'), ep)),
      el('div', { className: 'bl-row' }, button(T('learn.add'), 'plus-circle', () => { if (!state.picture) { say(T('vision.none'), true); return; } state.train.X.push(learn.features(state.picture)); state.train.y.push(label.value.trim() || 'x'); fresh('learn'); say(T('learn.added', { label: label.value.trim() || 'x', n: state.train.X.length })); }, { 'data-bench-act': 'learn-add' }),
        button(T('learn.train'), 'cpu', () => { try { train({ epochs: Math.max(10, Math.min(2000, Math.round(num(ep, 150)))) }); } catch { say(T('learn.needtwo'), true); } }, { primary: true, 'data-bench-act': 'learn-train' }), button(T('learn.inspect'), 'search', () => { const r = inspect(); if (!r) { say(T(state.model ? 'vision.none' : 'learn.notrained'), true); return; } say(T('learn.result', { label: r.label, p: fmt(r.probs[r.label] * 100, 4) })); fresh('learn'); }, { 'data-bench-act': 'learn-inspect' })), out);
    redo.learn = () => {
      const counts = {}; for (const l of state.train.y) counts[l] = (counts[l] || 0) + 1; const M = state.model;
      out.replaceChildren(el('p', { className: 'bl-note', 'data-bench-learn-counts': '', text: Object.keys(counts).length ? T('learn.counts', { list: Object.entries(counts).map(([k, v]) => k + ' ' + v).join(', ') }) : T('learn.empty') }),
        M ? el('div', {}, el('p', { 'data-bench-learn-acc': '', className: M.ev && M.ev.accuracy >= 0.9 ? 'bl-ok' : 'bl-warn', text: M.ev ? T('learn.accuracy', { acc: fmt(M.ev.accuracy * 100, 4), n: M.split[1] }) : T('learn.noheld') }),
          M.ev ? el('div', { className: 'bl-scroll' }, table([T('learn.col.truth'), ...M.ev.classes.map((c) => T('learn.col.pred', { c }))], M.ev.confusion.map((row, i) => [M.ev.classes[i], ...row]), { nowrap: true, attrs: { 'data-bench-table': 'confusion' } })) : null,
          plot([{ name: T('learn.loss'), x: M.m.history.map((h) => h.epoch), y: M.m.history.map((h) => h.loss) }], { xlabel: T('learn.axis'), attrs: { 'data-bench-plot': 'loss' } }),
          state.last.inspect ? el('p', { 'data-bench-learn-inspect': '', text: T('learn.result', { label: state.last.inspect.label, p: fmt(state.last.inspect.probs[state.last.inspect.label] * 100, 4) }) }) : null,
          el('div', { className: 'bl-row' }, button(T('learn.save'), 'download', () => host.download('inspection-model.json', learn.toJson(M.m), 'application/json'), { 'data-bench-act': 'learn-save' }))) : null);
    };
    redo.learn();
  } };

  // ------------------------------------------------------------------ codes and text
  function readCodes(img = state.picture, { alphabet = 'alnum' } = {}) {
    if (!img) return null;
    const r = { code128: codes.code128.read(img), ean13: codes.ean13.read(img), qr: codes.qr.read(img), text: codes.text.read(img, { alphabet }) };
    state.codeResult = r; state.last.codes = { code128: r.code128.ok ? r.code128.text : null, ean13: r.ean13.ok ? r.ean13.text : null, qr: r.qr.ok ? r.qr.text : null, text: r.text.ok ? r.text.text : null };
    fresh('codes'); return r;
  }
  function makeCode(kind, value) {
    let img;
    if (kind === 'code128') img = codes.code128.draw(codes.code128.encode(value), { moduleWidth: 2, height: 50 });
    else if (kind === 'ean13') img = codes.ean13.draw(codes.ean13.encode(value), { moduleWidth: 2, height: 50, quiet: 11 });
    else if (kind === 'qr') img = codes.qr.draw(codes.qr.encode(value, { ecc: 'M' }), { moduleWidth: 4 });
    else img = codes.text.draw(value, { scale: 3 });
    ctx.setPicture(img, T('codes.made.' + kind)); return img;
  }
  const codesTab = { id: 'codes', title: T('tab.codes'), render(body) {
    const kind = select(['code128', 'ean13', 'qr', 'text'].map((k) => [k, T('codes.kind.' + k)]), 'qr', { 'data-bench': 'code-kind' }), val = el('input', { type: 'text', value: 'CADCRAFT-2026', 'data-bench': 'code-value' }), alpha = select([['alnum', T('codes.alpha.alnum')], ['digits', T('codes.alpha.digits')], ['letters', T('codes.alpha.letters')]], 'alnum', { 'data-bench': 'code-alpha' }), canvas = el('canvas', { className: 'bl-canvas', width: 10, height: 10, 'data-bench-code-canvas': '' }), out = el('div', { 'data-bench-codes': '' });
    const draw = () => { if (state.picture) paint(canvas, state.picture); };
    body.append(el('p', { className: 'bl-note', text: T('codes.intro') }), el('p', { className: 'bl-note bl-warn', text: T('codes.limits') }), el('div', { className: 'bl-grid' }, field(T('codes.kind'), kind), field(T('codes.value'), val, T('codes.value.hint')), field(T('codes.alpha'), alpha)),
      el('div', { className: 'bl-row' }, button(T('codes.make'), 'qr-code', () => { try { makeCode(kind.value, val.value); draw(); say(T('codes.made', { kind: T('codes.kind.' + kind.value) })); } catch (e) { say(T('codes.err', { why: String(e.message) }), true); } }, { 'data-bench-act': 'code-make' }),
        button(T('vision.open'), 'folder2-open', async () => { const f = await pickFile('image/*'); if (!f) return; try { const bmp = await createImageBitmap(new Blob([f.bytes])), c = el('canvas', { width: bmp.width, height: bmp.height }), g = c.getContext('2d'); g.drawImage(bmp, 0, 0); ctx.setPicture(vi.fromRgba(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height), f.name); draw(); } catch { say(T('vision.bad'), true); } }, { 'data-bench-act': 'code-open' }),
        button(T('codes.read'), 'upc-scan', () => { if (!state.picture) { say(T('vision.none'), true); return; } draw(); readCodes(state.picture, { alphabet: alpha.value }); const r = state.last.codes; say(r.qr || r.ean13 || r.code128 || r.text ? T('codes.found') : T('codes.nothing'), !(r.qr || r.ean13 || r.code128 || r.text)); }, { primary: true, 'data-bench-act': 'code-read' })), el('div', {}, canvas), out);
    redo.codes = () => {
      draw(); const r = state.codeResult;
      if (!r) { out.replaceChildren(); return; }
      const row = (k, res, v) => [T('codes.kind.' + k), res.ok ? T('codes.ok') : T('codes.no'), res.ok ? v : '', res.ok ? (k === 'qr' ? T('codes.qr.detail', { version: res.version, ecc: res.ecc, fixed: res.corrected }) : k === 'text' ? T('codes.conf', { c: fmt(res.confidence * 100, 3) }) : res.reversed ? T('codes.reversed') : '') : ''];
      out.replaceChildren(table([T('codes.col.kind'), T('codes.col.result'), T('codes.col.text'), T('codes.col.note')], [row('code128', r.code128, r.code128.text), row('ean13', r.ean13, r.ean13.text), row('qr', r.qr, r.qr.text), row('text', r.text, r.text.lines && r.text.lines.join(' / '))], { mono: [2], nowrap: true, attrs: { 'data-bench-table': 'codes' } }));
    };
    redo.codes();
  } };

  return { tabs: [resTab, stationsTab, setsTab, learnTab, codesTab], api: { resource, runStations, indexChannel, addMadeParts: addMade, train, inspect, readCodes, makeCode } };
}
