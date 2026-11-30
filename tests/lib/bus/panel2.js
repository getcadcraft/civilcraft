/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel2.js — the tabs EC.20.2 adds to the Bus analysis panel: Ethernet captures (SOME/IP, DoIP, ISO 15118, EtherCAT, PROFINET), check suites on a
 * capture, and calibration with a description file (A2L). Same rules as panel.js: text is set as text, every word a `busanalysis.*` key, the
 * only page code in lib/bus is in the two panel files.
 *
 * extraTabs(ctx) → { tabs: [{ id, title, render(body) }], api: { loadCapture, runChecks, loadA2l, measure, calibrate, ... } }
 * ctx = { T, say, host, state, setFrames, show(tabId) }
 */
import { el, table, plot, field, select, button, fold, pickFile, fmt } from '../buslab/ui.js';
import { toHex, parseHex } from './bytes.js';
import * as pcap from './pcap.js';
import * as someip from './someip.js';
import * as doip from './doip.js';
import * as v2g from './v2g.js';
import { analyseCapture, demoCapture } from './capture.js';
import { demoV2gCapture } from './v2gdemo.js';
import * as conform from './conform.js';
import * as a2l from './a2l.js';
import * as xcp from './xcp.js';

const hex4 = (n) => '0x' + n.toString(16).toUpperCase().padStart(4, '0');
/** A decoded EXI message as a tree: element name, attributes, value; children nested. Text only (set as text, never as HTML). */
function exiTree(n, root = true) {
  const attrs = Object.entries(n.attrs || {}).map(([k, v]) => ' @' + k + '=' + v).join('');
  const li = el('li', {}, el('span', { className: 'bl-mono', style: 'font-weight:600', text: n.name }), attrs ? el('span', { className: 'bl-note', text: attrs }) : null, n.children && n.children.length ? null : el('span', { className: 'bl-mono', text: ' = ' + n.text }));
  if (n.children && n.children.length) li.append(el('ul', { style: 'list-style:none;padding-left:.8rem;margin:0;border-left:1px solid var(--bs-border-color, #ccc)' }, n.children.map((c) => exiTree(c, false))));
  return root ? el('ul', { style: 'list-style:none;padding-left:0;margin:0;font-size:.8rem', 'data-bus-exi-tree-root': '' }, li) : li;
}
const PROTOS = ['all', 'someip', 'doip', 'v2g', 'ethercat', 'profinet'];

export function extraTabs(ctx) {
  const { T, say, host, state } = ctx, redo = {}, fresh = (id) => { if (redo[id]) redo[id](); };
  state.eth = { name: '', analysis: null, bytes: null, suite: null, result: null, a2l: null, a2lName: '', slave: null, reads: [], series: null };

  // ------------------------------------------------------------------ captures
  const summarise = (e) => {
    if (e.proto === 'someip') { const m = e.msg; if (m.sd) return T('eth.sd', { entries: m.sd.entries.map((x) => (x.typeName || hex4(x.type)) + ' ' + hex4(x.service) + (x.stop ? ' ' + T('eth.stop') : '')).join('; ') || '–' }); return hex4(m.service) + '.' + hex4(m.method) + ', ' + (m.typeName || '?') + (m.returnCode ? ', ' + (m.returnName || m.returnCode) : '') + ', ' + T('eth.session', { n: m.session }); }
    if (e.proto === 'doip') return doip.describe(e.msg);
    if (e.proto === 'v2g') { const m = e.msg, d = m.exi && m.exi.decoded; if (d) return (d.message || '?') + (d.kind !== 'other' ? ' ' + T('eth.v2g.' + d.kind) : '') + ', ' + T('eth.exi.decoded', { set: d.setName, n: m.exi.size }); return (m.typeName || '?') + (m.discovery ? ': ' + Object.values(m.discovery).join(', ') : '') + (m.exi ? ', ' + T('eth.exi', { n: m.exi.size }) : ''); }
    if (e.proto === 'ethercat') return e.frame.datagrams.map((d) => (d.commandName || d.command) + ' ' + T('eth.wkc', { n: d.workingCounter })).join('; ') || e.frame.problems.join(', ');
    if (e.proto === 'profinet') { const f = e.frame; return f.kind === 'cyclic' ? hex4(f.frameId) + ', ' + T('eth.cycle', { n: f.cycleCounter }) + (f.status && !f.status.dataValid ? ', ' + T('eth.notvalid') : '') : f.name || hex4(f.frameId || 0); }
    return '';
  };
  function loadCapture(bytes, name = '') {
    try {
      const a = analyseCapture(bytes); state.eth.analysis = a; state.eth.name = name; state.eth.bytes = bytes; state.eth.suite = null; state.eth.result = null;
      if (a.can.length) ctx.setFrames(a.can, 'simulated');
      state.last.capture = { packets: a.counts.packets, someip: a.counts.someip, doip: a.counts.doip, v2g: a.counts.v2g, ethercat: a.counts.ethercat, profinet: a.counts.profinet };
      say(T('eth.loaded', { name: name || T('eth.pasted'), packets: a.counts.packets, someip: a.counts.someip, doip: a.counts.doip, rt: a.counts.ethercat + a.counts.profinet, v2g: a.counts.v2g }));
      fresh('eth'); fresh('checks');
      return a;
    } catch (e) { say(T('eth.bad'), true); return null; }
  }
  const demo = () => loadCapture(demoCapture({ seconds: 2 }), T('eth.demo.name'));
  const demoV2g = () => loadCapture(demoV2gCapture(), T('eth.demo.v2g.name'));

  const ethTab = { id: 'eth', title: T('tab.eth'), render(body) {
    const out = el('div'), filter = select(PROTOS.map((p) => [p, T('eth.proto.' + p)]), 'all', { 'data-bus': 'eth-filter' }), detail = el('pre', { className: 'bl-mono bl-note', 'data-bus-eth-detail': '', style: 'white-space:pre-wrap;max-height:10rem;overflow:auto' }), treeBox = el('div', { 'data-bus-exi-tree': '', style: 'max-height:16rem;overflow:auto' });
    const xml = el('textarea', { rows: 5, className: 'form-control form-control-sm', 'data-bus': 'v2g-xml', placeholder: '<V2G_Message>…</V2G_Message>' }), xmlOut = el('div', { 'data-bus-v2g': '' });
    const exiHex = el('textarea', { rows: 4, className: 'form-control form-control-sm bl-mono', 'data-bus': 'exi-hex', placeholder: '80 98 02 …' }), exiOut = el('div', { 'data-bus-exi': '' }), exiSet = select([['auto', T('eth.exi.auto')], ...Object.entries(v2g.EXI_SET_NAMES)], 'auto', { 'data-bus': 'exi-set' });
    body.append(el('p', { className: 'bl-note bl-warn', text: T('eth.unchecked') }), el('div', { className: 'bl-row' },
      button(T('eth.open'), 'folder2-open', async () => { const f = await pickFile('.pcap,.pcapng,.cap'); if (f) loadCapture(f.bytes, f.name); }, { 'data-bus-act': 'eth-open' }),
      button(T('eth.demo'), 'file-earmark-binary', demo, { 'data-bus-act': 'eth-demo' }),
      button(T('eth.demo.v2g'), 'ev-station', demoV2g, { 'data-bus-act': 'eth-demo-v2g' }),
      button(T('eth.save.demo'), 'download', () => { host.download('demo.pcap', demoCapture({ seconds: 2 }), 'application/octet-stream'); say(T('eth.saved')); }, { 'data-bus-act': 'eth-save-demo' })), field(T('eth.filter'), filter), out, detail, treeBox,
      fold(T('eth.exi.title'), false, el('p', { className: 'bl-note', text: T('eth.exi.note') }), field(T('eth.exi.set'), exiSet), field(T('eth.exi.label'), exiHex, null, true), el('div', { className: 'bl-row' },
        button(T('eth.exi.decode'), 'search', () => {
          let b; try { b = parseHex(exiHex.value); } catch { b = null; }
          if (!b || !b.length) { exiOut.replaceChildren(el('p', { className: 'bl-bad', text: T('eth.exi.badhex') })); return; }
          const r = v2g.decodeExi(b, { sets: exiSet.value === 'auto' ? null : [exiSet.value] });
          state.last.exi = { ok: r.ok, set: r.set, message: r.message || null, kind: r.kind || null, problems: r.problems, tried: r.tried.length };
          exiOut.replaceChildren(r.ok ? el('div', {}, el('p', { 'data-bus-exi-result': '', text: T('eth.exi.result', { message: r.message || r.tree.name, kind: r.kind === 'other' ? T('eth.v2g.other') : T('eth.v2g.' + r.kind), session: r.sessionId || '–', set: r.setName }) + (r.responseCode ? ' ' + T('eth.v2g.code', { code: r.responseCode }) : '') }), el('p', { className: 'bl-note', 'data-bus-exi-from': '', text: T('eth.exi.from', { set: r.setName }) }), exiTree(r.tree)) : el('p', { className: 'bl-bad', 'data-bus-exi-result': '', text: T('eth.exi.fail', { why: r.problems.slice(0, 3).join(' | ') }) }));
        }, { 'data-bus-act': 'exi-decode' }),
        button(T('eth.exi.encode'), 'arrow-left-right', () => {
          try { const b = v2g.encodeExi(xml.value, exiSet.value === 'auto' ? (/V2G_Message/.test(xml.value) ? 'iso2' : /supportedAppProtocol/.test(xml.value) ? 'app' : 'iso20_dc') : exiSet.value); exiHex.value = toHex(b); state.last.exiEncoded = b.length; exiOut.replaceChildren(el('p', { className: 'bl-note', 'data-bus-exi-result': '', text: T('eth.exi.encoded', { n: b.length }) })); }
          catch (e) { state.last.exiEncoded = 0; exiOut.replaceChildren(el('p', { className: 'bl-bad', 'data-bus-exi-result': '', text: T('eth.exi.encfail', { why: String(e.message) }) })); }
        }, { 'data-bus-act': 'exi-encode' })), exiOut),
      fold(T('eth.v2g.title'), false, el('p', { className: 'bl-note', text: T('eth.v2g.note') }), field(T('eth.v2g.label'), xml, null, true), el('div', { className: 'bl-row' }, button(T('decode'), 'search', () => {
        const r = v2g.decodeXmlMessage(xml.value); state.last.v2g = { message: r.message, kind: r.kind, problems: r.problems, sessionId: r.sessionId, responseCode: r.responseCode || null };
        xmlOut.replaceChildren(r.problems.length && !r.message ? el('p', { className: 'bl-bad', text: T('eth.v2g.bad') }) : el('div', {}, el('p', { 'data-bus-v2g-result': '', text: T('eth.v2g.result', { message: r.message, kind: T('eth.v2g.' + r.kind), session: r.sessionId || '–' }) + (r.responseCode ? ' ' + T('eth.v2g.code', { code: r.responseCode }) : '') }), el('div', { className: 'bl-scroll' }, table([T('eth.v2g.col.path'), T('eth.v2g.col.value')], r.fields.slice(0, 200).map((f) => [f.path, f.value]), { mono: [0], nowrap: true, attrs: { 'data-bus-table': 'v2g' } }))));
      }, { 'data-bus-act': 'v2g-decode' })), xmlOut));
    const rows = () => { const a = state.eth.analysis; return a ? a.events.filter((e) => filter.value === 'all' || e.proto === filter.value) : []; };
    const draw = () => {
      const a = state.eth.analysis;
      if (!a) { out.replaceChildren(el('p', { className: 'bl-note', text: T('eth.none') })); return; }
      const list = rows(), c = a.counts;
      out.replaceChildren(el('p', { className: 'bl-note', 'data-bus-eth-info': '', text: T('eth.info', { name: state.eth.name || '–', format: a.capture.format, packets: c.packets, ethernet: c.ethernet, ipv4: c.ipv4, udp: c.udp, tcp: c.tcp, someip: c.someip, doip: c.doip, ethercat: c.ethercat, profinet: c.profinet, v2g: c.v2g }) + (a.problems.length ? ' ' + T('eth.problems', { n: a.problems.length }) : '') }),
        el('div', { className: 'bl-scroll' }, table([T('log.col.time'), T('eth.col.proto'), T('eth.col.from'), T('eth.col.to'), T('eth.col.what')], list.slice(0, 300).map((e) => [e.t.toFixed(6), T('eth.proto.' + e.proto), e.src + (e.sport ? ':' + e.sport : ''), e.dst + (e.dport ? ':' + e.dport : ''), summarise(e)]), { mono: [0, 2, 3], nowrap: true, onPick: (i) => { const e = list[i]; const dd = e.proto === 'v2g' && e.msg.exi && e.msg.exi.decoded; treeBox.replaceChildren(...(dd ? [el('p', { className: 'bl-note', 'data-bus-exi-from': '', text: T('eth.exi.from', { set: dd.setName }) }), exiTree(dd.tree)] : [])); if (dd) state.last.exiPicked = { set: dd.set, message: dd.message, kind: dd.kind }; detail.textContent = T('eth.detail.head') + '\n' + JSON.stringify(e.msg || e.frame, (k, v) => (v instanceof Uint8Array ? toHex(v.subarray(0, 64)) + (v.length > 64 ? ' …' : '') : k === 'payload' || k === 'sd' && false ? v : v), 1).slice(0, 3000); }, attrs: { 'data-bus-table': 'eth' } })),
        list.length > 300 ? el('p', { className: 'bl-note', text: T('eth.more', { n: list.length - 300 }) }) : null);
    };
    filter.addEventListener('change', draw); redo.eth = draw; draw();
  } };

  // ------------------------------------------------------------------ check suites
  const checksTab = { id: 'checks', title: T('tab.checks'), render(body) {
    const out = el('div'), ta = el('textarea', { rows: 9, className: 'form-control form-control-sm bl-mono', spellcheck: 'false', 'data-bus': 'suite-json' });
    const need = () => { if (!state.eth.analysis) { say(T('checks.nocapture'), true); return false; } return true; };
    const parse = () => { try { const s = JSON.parse(ta.value); if (!s || !Array.isArray(s.rules)) throw new Error('rules'); state.eth.suite = s; return s; } catch { say(T('checks.badjson'), true); return null; } };
    const suggest = () => { if (!need()) return; state.eth.suite = conform.suggestSuite(state.eth.analysis); ta.value = JSON.stringify(state.eth.suite, null, 1); state.last.suggested = state.eth.suite.rules.length; say(T('checks.suggested', { n: state.eth.suite.rules.length })); };
    const run = () => {
      if (!need()) return null; const s = parse(); if (!s) return null;
      const r = conform.runSuite(s, state.eth.analysis); state.eth.result = r;
      state.last.checks = { passed: r.passed, failed: r.failed, rules: r.rules.map((x) => ({ id: x.id, pass: x.pass, findings: x.failureCount, first: x.failures[0] ? x.failures[0].why : null })) };
      draw(); say(T(r.failed ? 'checks.failed' : 'checks.passed', { passed: r.passed, failed: r.failed }), r.failed > 0); return r;
    };
    const why = (f) => T('checks.why.' + f.why) + (f.gapMs !== undefined ? ' ' + fmt(f.gapMs, 4) + ' ms' : '') + (f.got !== undefined ? ' ' + T('checks.got', { got: f.got, want: f.expected }) : '') + (f.afterMs !== undefined ? ' ' + fmt(f.afterMs, 4) + ' ms' : '');
    const draw = () => {
      const r = state.eth.result; if (!r) { out.replaceChildren(el('p', { className: 'bl-note', text: T('checks.none') })); return; }
      out.replaceChildren(el('p', { className: 'fw-bold ' + (r.failed ? 'bl-bad' : 'bl-ok'), 'data-bus-checks-verdict': r.failed ? 'fail' : 'pass', text: T(r.failed ? 'checks.failed' : 'checks.passed', { passed: r.passed, failed: r.failed }) }),
        el('div', { className: 'bl-scroll' }, table([T('checks.col.rule'), T('checks.col.kind'), T('checks.col.result'), T('checks.col.checked'), T('checks.col.findings'), T('checks.col.first')], r.rules.map((x) => ({ cells: [x.id, T('checks.kind.' + x.kind), T(x.pass ? 'ok' : 'checks.fail'), x.checked, x.failureCount, x.failures[0] ? 't=' + x.failures[0].t.toFixed(4) + ' ' + why(x.failures[0]) : ''], className: x.pass ? '' : 'bl-bad' })), { mono: [0], nowrap: true, attrs: { 'data-bus-table': 'checks' } })),
        el('div', { className: 'bl-row' }, button(T('checks.save.text'), 'download', () => host.download('checks.txt', conform.reportText(r), 'text/plain'), { 'data-bus-act': 'checks-text' }), button(T('checks.save.csv'), 'download', () => host.download('checks.csv', conform.reportCsv(r), 'text/csv'), { 'data-bus-act': 'checks-csv' }), button(T('checks.save.junit'), 'download', () => host.download('checks.xml', conform.reportJunit(r), 'application/xml'), { 'data-bus-act': 'checks-junit' })));
    };
    body.append(el('p', { className: 'bl-note', text: T('checks.intro') }), el('p', { className: 'bl-note bl-warn', text: T('checks.notconf') }), field(T('checks.suite'), ta, T('checks.suite.hint', { kinds: conform.KINDS.join(', ') }), true),
      el('div', { className: 'bl-row' }, button(T('checks.suggest'), 'magic', suggest, { 'data-bus-act': 'checks-suggest' }), button(T('checks.run'), 'play-fill', run, { primary: true, 'data-bus-act': 'checks-run' })), out);
    redo.checks = () => { if (!state.eth.analysis) draw(); else if (!state.eth.suite) { ta.value = ''; draw(); } };
    state.eth.run = run; state.eth.suggest = suggest; state.eth.setSuite = (s) => { ta.value = typeof s === 'string' ? s : JSON.stringify(s, null, 1); };
    draw();
  } };

  // ------------------------------------------------------------------ calibration with a description file
  const makeSlave = (values) => { const a = state.eth.a2l, slave = xcp.createSlave({ memory: a2l.memoryImage(a, values), maxCto: 8, msbFirst: a.byteOrder === 'MSB_FIRST' }); slave.answer(xcp.build('CONNECT')); return slave; };
  function loadA2l(text, name = '') {
    try {
      const a = a2l.parseA2l(text); if (!a.measurements.length && !a.characteristics.length) { say(T('calib.empty'), true); return null; }
      state.eth.a2l = a; state.eth.a2lName = name; state.eth.reads = []; state.eth.series = null;
      const init = {}; a.measurements.forEach((m, i) => { init[m.name] = m.lower !== null && m.upper !== null ? m.lower + (m.upper - m.lower) * (0.3 + 0.1 * i) : 0; });
      state.eth.values = init; state.eth.slave = makeSlave(init);
      state.last.a2l = { measurements: a.measurements.length, characteristics: a.characteristics.length, problems: a.problems.length, byteOrder: a.byteOrder };
      say(T('calib.loaded', { name: name || T('calib.pasted'), measurements: a.measurements.length, characteristics: a.characteristics.length, problems: a.problems.length })); fresh('calib'); return a;
    } catch (e) { say(T('calib.bad'), true); return null; }
  }
  const send = async (b) => state.eth.slave.answer(b);
  async function measure(names, { seconds = 0, rate = 10 } = {}) {
    const a = state.eth.a2l; if (!a) throw new Error('no_file');
    const n = seconds > 0 ? Math.max(1, Math.round(seconds * rate)) : 1, series = {}; state.eth.reads = [];
    for (let i = 0; i < n; i++) {
      const t = i / rate, values = { ...state.eth.values };
      if (n > 1) for (const m of a.measurements) { if (m.lower === null || m.upper === null || m.upper <= m.lower || /^(GearState)$/.test(m.name) || a.methods[m.conversion]?.type === 'TAB_VERB') continue; const mid = (m.lower + m.upper) / 2, amp = (m.upper - m.lower) * 0.3; values[m.name] = mid + amp * Math.sin(2 * Math.PI * t / (2 + (a.measurements.indexOf(m) % 3))); }
      const keep = state.eth.slave; state.eth.slave = makeSlave({ ...values, ...Object.fromEntries(a.characteristics.map((c) => [c.name, state.eth.cal?.[c.name]]).filter(([, v]) => v !== undefined)) });
      for (const nm of names) { const r = await a2l.readMeasurement(a, nm, send); (series[nm] ||= { t: [], v: [], unit: r.unit }).t.push(t); series[nm].v.push(r.value); if (i === n - 1) state.eth.reads.push(r); }
      void keep;
    }
    state.eth.series = n > 1 ? series : null;
    state.last.measure = state.eth.reads.map((r) => ({ name: r.name, raw: r.raw, value: r.value, text: r.text, unit: r.unit }));
    fresh('calib'); return state.eth.reads;
  }
  async function calibrate(name, value) {
    const a = state.eth.a2l; if (!a) throw new Error('no_file');
    try {
      const r = await a2l.writeCharacteristic(a, name, value, send); (state.eth.cal ||= {})[name] = r.written; state.last.calibrate = { name, raw: r.raw, written: r.written, readBack: r.readBack };
      say(T('calib.written', { name, value: fmt(r.written, 6), raw: r.raw })); fresh('calib'); return r;
    } catch (e) { state.last.calibrate = { name, error: e.message }; say(T('calib.err.' + (['outside_limits', 'outside_type', 'not_a_number', 'only_scalars', 'layout_unknown', 'not_in_file', 'conversion_not_supported', 'conversion_not_invertible', 'text_not_in_table'].includes(e.message) ? e.message : 'other'), { lower: e.lower, upper: e.upper, reason: e.reason || '' }), true); throw e; }
  }
  const calibTab = { id: 'calib', title: T('tab.calib'), render(body) {
    const out = el('div');
    body.append(el('p', { className: 'bl-note bl-warn', text: T('calib.unchecked') }), el('div', { className: 'bl-row' },
      button(T('calib.open'), 'folder2-open', async () => { const f = await pickFile('.a2l,text/plain'); if (f) loadA2l(f.text(), f.name); }, { 'data-bus-act': 'a2l-open' }),
      button(T('calib.sample'), 'file-earmark-text', () => loadA2l(a2l.sampleA2l(), 'demo.a2l'), { 'data-bus-act': 'a2l-sample' })), out, el('p', { className: 'bl-note', text: T('calib.real') }));
    redo.calib = () => {
      const a = state.eth.a2l; if (!a) { out.replaceChildren(el('p', { className: 'bl-note', text: T('calib.none') })); return; }
      const pick = el('select', { className: 'form-select form-select-sm', multiple: true, size: Math.min(6, Math.max(2, a.measurements.length)), 'data-bus': 'a2l-pick' }, a.measurements.map((m, i) => el('option', { value: m.name, text: m.name + (m.unit ? ' [' + m.unit + ']' : ''), selected: i < 2 }))), secs = el('input', { type: 'number', min: '0', max: '60', step: '0.5', value: '2', 'data-bus': 'a2l-seconds' });
      const names = () => [...pick.selectedOptions].map((o) => o.value);
      const go = async (poll) => { if (!names().length) { say(T('calib.pick'), true); return; } try { await measure(names(), { seconds: poll ? Math.max(0.5, Number(secs.value) || 2) : 0 }); say(T('calib.measured', { n: names().length })); } catch (e) { say(T('calib.err.read', { why: e.message, reason: e.reason || '' }), true); } };
      const cName = select(a.characteristics.filter((c) => c.type === 'VALUE').map((c) => [c.name, c.name + (c.lower !== null ? ' (' + fmt(c.lower, 5) + ' … ' + fmt(c.upper, 5) + ')' : '')]), (a.characteristics[0] || {}).name, { 'data-bus': 'a2l-char' }), cVal = el('input', { type: 'text', value: '', 'data-bus': 'a2l-value' });
      const series = state.eth.series, names2 = series ? Object.keys(series).slice(0, 6) : [];
      out.replaceChildren(
        el('p', { className: 'bl-note', 'data-bus-a2l-info': '', text: T('calib.info', { name: state.eth.a2lName || '–', project: a.project || '–', module: a.module || '–', order: T(a.byteOrder === 'MSB_FIRST' ? 'db.be' : 'db.le'), measurements: a.measurements.length, characteristics: a.characteristics.length }) + (a.problems.length ? ' ' + T('calib.problems', { n: a.problems.length }) : '') }),
        el('div', { className: 'bl-scroll' }, table([T('db.col.signal'), T('calib.col.type'), T('calib.col.address'), T('calib.col.conv'), T('db.col.unit')], a.measurements.map((m) => [m.name, m.datatype, m.address === null ? '' : '0x' + m.address.toString(16).toUpperCase(), (a.methods[m.conversion] || {}).type || m.conversion, m.unit || (a.methods[m.conversion] || {}).unit || '']), { mono: [2], nowrap: true, attrs: { 'data-bus-table': 'a2l' } })),
        field(T('calib.measure.pick'), pick, T('calib.measure.hint'), true), el('div', { className: 'bl-grid' }, field(T('calib.seconds'), secs)),
        el('div', { className: 'bl-row' }, button(T('calib.read'), 'eye', () => go(false), { primary: true, 'data-bus-act': 'a2l-read' }), button(T('calib.poll'), 'activity', () => go(true), { 'data-bus-act': 'a2l-poll' })),
        state.eth.reads.length ? el('div', { className: 'bl-scroll' }, table([T('db.col.signal'), T('calib.col.raw'), T('calib.col.value'), T('db.col.unit')], state.eth.reads.map((r) => [r.name, String(r.raw), r.text ? r.text + ' (' + fmt(r.value, 6) + ')' : r.unsupported ? T('calib.unsupported') : fmt(r.value, 8), r.unit]), { mono: [1], nowrap: true, attrs: { 'data-bus-table': 'a2lreads' } })) : null,
        names2.length ? plot(names2.map((n) => ({ name: n, x: series[n].t, y: series[n].v })), { xlabel: T('log.axis.time'), attrs: { 'data-bus-plot': 'a2l' } }) : null,
        a.characteristics.some((c) => c.type === 'VALUE') ? fold(T('calib.write.title'), true, el('p', { className: 'bl-note', text: T('calib.write.note') }), el('div', { className: 'bl-grid' }, field(T('calib.write.which'), cName), field(T('calib.write.value'), cVal)), el('div', { className: 'bl-row' }, button(T('calib.write'), 'pencil-square', () => { calibrate(cName.value, cVal.value).catch(() => {}); }, { 'data-bus-act': 'a2l-write' })), state.last.calibrate && state.last.calibrate.readBack !== undefined ? el('p', { className: 'bl-ok', 'data-bus-a2l-written': '', text: T('calib.readback', { name: state.last.calibrate.name, value: fmt(state.last.calibrate.readBack, 8) }) }) : null) : null);
    };
    redo.calib();
  } };

  return { tabs: [ethTab, checksTab, calibTab], api: { loadCapture, demoCapture: demo, demoV2g, runChecks: () => { ctx.show('checks'); return state.eth.run(); }, suggestChecks: () => { ctx.show('checks'); return state.eth.suggest(); }, loadA2l, measure, calibrate } };
}
