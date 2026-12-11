/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel-ext.js — the five sections the Firmware panel gained in 0.12 EC.17.2: Run-time error proof, C++ and Rust checks, Debugger,
 * Certification material, Embedded Linux. Called by panel.js with `X`, the helpers and state of the panel (so these sections look and behave
 * like the others). Text is set as text; every word is a `firmware.*` key.
 */
import { proveNoRuntimeErrors, parseRanges } from './absint.js';
import { checkCpp, checkRust, CPP_RULES, RUST_RULES, isCpp, isRust } from './langchecks.js';
import { Session, parseBacktrace, parseInfoRegisters, parseMemoryDump, toHex } from './gdbrsp.js';
import { assemble, SimTarget, makeLink } from './gdbsim.js';
import { buildCertPack, STANDARDS } from './certpack.js';
import { linuxProject, MACHINES, RELEASES } from './linuxbuild.js';
import { gdbSteps, gdbCommandAllowed, linuxBuildSteps } from './run.js';
import { zipStored } from '../chip/run/zip.js';
import { msg } from './messages.js';

export const DEMO_PROGRAM = `        movs r0, #0
        movs r1, #5
loop:   adds r0, #2
        str  r0, @0
        subs r1, #1
        cmp  r1, #0
        bne  loop
done:   bkpt
`;
const hex8 = (v) => '0x' + (Number(v) >>> 0).toString(16).toUpperCase().padStart(8, '0');

export function extSections(X) {
  const { el, t, fold, btn, field, text, select, table, say, draw, host, ext, icon } = X;
  const where = X.where;
  const sourceFiles = (re) => Object.fromEntries(Object.entries(X.files()).filter(([n]) => re.test(n)));
  const areaBox = (id, value, onchange, rows = 4, ph = '') => { const a = el('textarea', { class: 'field-cc',  rows, 'data-fw': id, spellcheck: 'false', placeholder: ph || null }); a.value = value; a.onchange = () => onchange(a.value); return a; };

  // ------------------------------------------------------------------------------------------------ run-time error proof
  function secProof() {
    const st = (ext.proof = ext.proof || { model: 'ilp32', charSigned: 'signed', ranges: '', result: null, rangeErrors: [] });
    const setv = (k) => (v) => { st[k] = v; X.put('proof', { model: st.model, charSigned: st.charSigned, ranges: st.ranges }); };
    const cFiles = () => sourceFiles(/\.(c|h|inc)$/i);
    const doRun = () => {
      const src = cFiles(); if (!Object.keys(src).some((n) => /\.c$/i.test(n))) { say(t('firmware.proof.nofiles'), 'fw-warn'); return; }
      const pr = parseRanges(st.ranges); st.rangeErrors = pr.errors;
      const t0 = Date.now();
      try { st.result = proveNoRuntimeErrors(src, { model: st.model, charSigned: st.charSigned === 'signed', ranges: pr.ranges }); st.ms = Date.now() - t0; } catch (e) { st.result = null; say(t('firmware.proof.failed') + ' ' + String((e && e.message) || e), 'fw-err'); draw(); return; }
      X.open.add('proof'); say(t('firmware.proof.done', { ms: st.ms })); draw();
    };
    const kids = [
      el('p', { className: 'fw-note' }, t('firmware.proof.help')),
      el('p', { className: 'fw-note fw-warn', 'data-fw-proof-notice': '' }, t('firmware.proof.notice')),
      el('div', { className: 'fw-grid' },
        field(t('firmware.proof.model'), select('proof-model', st.model, [['ilp32', t('firmware.proof.model.ilp32')], ['lp64', t('firmware.proof.model.lp64')]], setv('model'))),
        field(t('firmware.proof.char'), select('proof-char', st.charSigned, [['signed', t('firmware.proof.char.signed')], ['unsigned', t('firmware.proof.char.unsigned')]], setv('charSigned'))),
        field(t('firmware.proof.ranges'), areaBox('proof-ranges', st.ranges, setv('ranges'), 3, t('firmware.proof.ranges.ph')), 'fw-wide')),
      el('div', { className: 'fw-row' }, btn('proof-run', t('firmware.proof.run'), 'shield-check', doRun, { primary: true })),
    ];
    if (st.rangeErrors && st.rangeErrors.length) kids.push(el('p', { className: 'fw-note fw-err' }, t('firmware.proof.rangebad', { lines: st.rangeErrors.map((e) => e.line).join(', ') })));
    const r = st.result;
    if (!r) return fold('proof', '', ...kids);
    const c = r.counts;
    kids.push(el('p', { className: 'fw-note ' + (c.possible + c.definite ? 'fw-warn' : 'fw-ok'), 'data-fw-proof-summary': '' }, t('firmware.proof.summary', { checks: c.checks, safe: c.safe, possible: c.possible, definite: c.definite, entries: c.entries })));
    if (r.problems.length) kids.push(el('p', { className: 'fw-note fw-err' }, t('firmware.proof.unread', { n: r.problems.length })));
    kids.push(table([t('firmware.proof.col.kind'), { text: t('firmware.proof.col.checks'), num: true }, { text: t('firmware.proof.col.safe'), num: true }, { text: t('firmware.proof.col.possible'), num: true }, { text: t('firmware.proof.col.definite'), num: true }],
      Object.entries(c.byKind).map(([k, v]) => ({ cells: [t('firmware.proof.kind.' + k), { text: String(v.checks), num: true }, { text: String(v.safe), num: true }, { text: String(v.possible), num: true }, { text: String(v.definite), num: true }] }))));
    kids.push(el('h6', {}, t('firmware.proof.functions')), el('div', { className: 'fw-scroll', 'data-fw-proof-functions': '' }, table([t('firmware.col.function'), t('firmware.col.where'), t('firmware.proof.col.status'), { text: t('firmware.proof.col.checks'), num: true }, { text: t('firmware.proof.col.safe'), num: true }],
      r.functions.map((f) => ({ cells: [{ text: f.name, mono: true }, { text: where(f.file, f.line), mono: true }, { node: el('span', { className: 'fw-tag ' + (f.status === 'proved' ? 'fw-ok' : f.status === 'alarms' ? 'fw-err' : 'fw-warn'), 'data-fw-proof-status': f.name }, t('firmware.proof.status.' + f.status)) }, { text: String(f.checks), num: true }, { text: String(f.safe), num: true }] })))));
    if (r.alarms.length) kids.push(el('h6', {}, t('firmware.proof.alarms')), el('div', { className: 'fw-scroll', 'data-fw-proof-alarms': '' }, table([t('firmware.col.where'), t('firmware.proof.col.kind'), t('firmware.proof.col.status'), t('firmware.proof.col.fn')],
      r.alarms.map((a) => ({ cls: a.status === 'definite' ? 'fw-err' : 'fw-warn', cells: [{ text: where(a.file, a.line), mono: true }, t('firmware.proof.kind.' + a.kind), t('firmware.proof.alarm.' + a.status), { text: a.fn, mono: true }] })))), el('p', { className: 'fw-note' }, t('firmware.proof.alarms.note')));
    if (r.notes.length) kids.push(el('h6', {}, t('firmware.proof.notes')), el('div', { className: 'fw-scroll', 'data-fw-proof-notes': '' }, table(null, r.notes.map((n) => ({ cells: [{ text: where(n.file, n.line), mono: true }, t('firmware.proof.note.' + n.what, { arg: n.arg, fn: n.fn })] })))));
    kids.push(el('h6', {}, t('firmware.proof.assumptions')), el('ul', {}, r.assumptions.map((k) => el('li', {}, t(k)))));
    kids.push(btn('proof-csv', t('firmware.proof.csv'), 'download', () => {
      const rows = [[t('firmware.col.file'), t('firmware.col.line'), t('firmware.proof.col.kind'), t('firmware.proof.col.status'), t('firmware.proof.col.fn')], ...r.alarms.map((a) => [a.file, a.line, t('firmware.proof.kind.' + a.kind), t('firmware.proof.alarm.' + a.status), a.fn])];
      host.download('firmware-proof.csv', rows.map((x) => x.map(X.csvCell).join(',')).join('\n') + '\n' + X.csvCell(t('firmware.proof.notice')) + '\n', 'text/csv'); say(t('firmware.saved', { name: 'firmware-proof.csv' }));
    }));
    return fold('proof', c.possible + c.definite ? c.possible + c.definite : c.checks ? t('firmware.proof.count.clean') : '', ...kids);
  }

  // ------------------------------------------------------------------------------------------------ C++ and Rust
  function secLang() {
    const st = (ext.lang = ext.lang || { cpp: null, rust: null });
    const doRun = () => {
      const f = X.files(); const cpp = Object.fromEntries(Object.entries(f).filter(([n]) => isCpp(n))), rs = Object.fromEntries(Object.entries(f).filter(([n]) => isRust(n)));
      if (!Object.keys(cpp).length && !Object.keys(rs).length) { say(t('firmware.lang.nofiles'), 'fw-warn'); return; }
      st.cpp = Object.keys(cpp).length ? checkCpp(cpp) : null; st.rust = Object.keys(rs).length ? checkRust(rs) : null; st.files = Object.keys(cpp).length + Object.keys(rs).length;
      X.open.add('lang'); say(t('firmware.lang.done', { n: (st.cpp ? st.cpp.findings.length : 0) + (st.rust ? st.rust.findings.length : 0) })); draw();
    };
    const kids = [el('p', { className: 'fw-note' }, t('firmware.lang.help')), el('p', { className: 'fw-note fw-warn' }, t('firmware.lang.notice')),
      el('div', { className: 'fw-row' }, btn('lang-run', t('firmware.lang.run'), 'braces', doRun, { primary: true }), btn('lang-sample', t('firmware.lang.sample'), 'file-earmark-code', () => { X.addFiles({ 'sample.cpp': 'struct Base { virtual void run(); };\nint* make() { return new int(3); }\nint cast(double d) { return (int)d; }\n', 'sample.rs': 'pub fn first(v: &[u8]) -> u8 {\n    v.first().copied().unwrap()\n}\npub fn peek(p: *const u8) -> u8 {\n    unsafe { *p }\n}\n' }); X.open.add('lang'); draw(); say(t('firmware.lang.sampled')); }))];
    const all = [...(st.cpp ? st.cpp.findings : []), ...(st.rust ? st.rust.findings : [])];
    if (st.cpp || st.rust) {
      kids.push(el('p', { className: 'fw-note ' + (all.length ? 'fw-warn' : 'fw-ok'), 'data-fw-lang-summary': '' }, t('firmware.lang.summary', { n: all.length, files: st.files })));
      if (all.length) kids.push(el('div', { className: 'fw-scroll', 'data-fw-lang-findings': '' }, table([t('firmware.col.where'), t('firmware.col.rule'), t('firmware.col.what')], all.map((f) => ({ cells: [{ text: where(f.file, f.line), mono: true }, { node: el('span', { className: 'fw-tag', 'data-fw-lang-rule': f.rule }, f.rule) }, t('firmware.xfind.' + f.rule.replace(/\./g, '_'), f.vars)] })))));
      if (st.rust && st.rust.functions.length) kids.push(el('h6', {}, t('firmware.lang.rustfns')), el('div', { className: 'fw-scroll' }, table([t('firmware.col.function'), t('firmware.col.where'), { text: t('firmware.col.complexity'), num: true }], st.rust.functions.slice().sort((a, b) => b.complexity - a.complexity).map((f) => ({ cells: [{ text: (f.unsafe ? 'unsafe ' : '') + f.name, mono: true }, { text: where(f.file, f.line), mono: true }, { text: String(f.complexity), num: true }] })))));
    }
    kids.push(el('details', { 'data-fw-sec': 'langrules' }, el('summary', {}, el('span', {}, t('firmware.lang.rules', { n: CPP_RULES.length + RUST_RULES.length })), el('i', { className: 'bi bi-chevron-right fw-caret', 'aria-hidden': 'true' })),
      el('p', { className: 'fw-note' }, t('firmware.lang.ours')),
      table([t('firmware.col.rule'), t('firmware.col.category'), t('firmware.col.looks')], [...CPP_RULES, ...RUST_RULES].map((r) => ({ cells: [{ text: r.rule, mono: true }, t('firmware.cat.' + r.severity), t(r.key)] })))));
    return fold('lang', all.length || '', ...kids);
  }

  // ------------------------------------------------------------------------------------------------ debugger
  function secDebug() {
    const st = (ext.debug = ext.debug || { program: DEMO_PROGRAM, log: [], regs: null, memAddr: '0x20000000', memLen: '16', mem: '', bp: '', session: null, target: null, listing: null, stop: null, gdbImage: 'build/firmware.elf', gdbRemote: 'localhost:3333', gdbCommands: 'info registers\nbt', gdbOut: null });   // i18n-ignore: debugger commands / package names
    const log = (s) => { st.log.push(s); if (st.log.length > 60) st.log.shift(); };
    const guard = async (fn) => { try { await fn(); } catch (e) { log(t('firmware.debug.err', { what: String((e && e.message) || e) })); } draw(); };
    async function connect() {
      if (st.link) st.link.stop();
      const prog = assemble(st.program); st.listing = prog;
      st.target = new SimTarget({ program: prog }); st.link = makeLink(st.target); st.session = new Session(st.link, { timeoutMs: 3000 });
      const stop = await st.session.connect(); st.stop = stop; st.log = [];
      log(t('firmware.debug.connected', { pkt: st.session.supported.packetSize, regs: st.session.regList ? st.session.regList.length : 0 }));
      st.regs = await st.session.readRegisters();
    }
    const step = async () => { const s = await st.session.step(); st.regs = await st.session.readRegisters(); st.stop = s; log(t('firmware.debug.stopped', { sig: s.signal, pc: hex8(st.regs.pc) })); };
    const cont = async () => { const s = await st.session.cont({ timeoutMs: 5000 }); st.regs = await st.session.readRegisters(); st.stop = s; log(t('firmware.debug.stopped', { sig: s.signal, pc: hex8(st.regs.pc) }) + (s.reason ? ' (' + t('firmware.debug.reason.' + s.reason) + ')' : '')); };
    const addBp = async () => {
      const w = st.bp.trim(); const a = st.listing && w in st.listing.labels ? st.listing.labels[w] : /^(0x[0-9a-fA-F]+|\d+)$/.test(w) ? Number(w) : null;
      if (a === null) { log(t('firmware.debug.bp.bad')); return; }
      await st.session.setBreakpoint(a); log(t('firmware.debug.bp.set', { at: hex8(a) }));
    };
    const readMem = async () => {
      const a = Number(st.memAddr), n = Math.max(1, Math.min(256, Math.floor(Number(st.memLen) || 16)));
      const b = await st.session.readMemory(a, n); const lines = []; for (let i = 0; i < b.length; i += 16) lines.push(hex8(a + i) + ':  ' + toHex(b.slice(i, i + 16)).replace(/(..)/g, '$1 ').trim()); st.mem = lines.join('\n');
    };
    const on = X.studio();
    const kids = [
      el('p', { className: 'fw-note' }, t('firmware.debug.help')),
      el('p', { className: 'fw-note fw-warn', 'data-fw-debug-limit': '' }, t('firmware.debug.limit')),
      el('h6', {}, t('firmware.debug.sim')),
      field(t('firmware.debug.program'), areaBox('debug-program', st.program, (v) => { st.program = v; }, 6), 'fw-wide'),
      el('p', { className: 'fw-note' }, t('firmware.debug.program.help')),
      el('div', { className: 'fw-row' }, btn('debug-connect', t('firmware.debug.connect'), 'plug', () => guard(connect), { primary: true }),
        btn('debug-step', t('firmware.debug.step'), 'arrow-bar-right', () => guard(step), { disabled: !st.session }), btn('debug-cont', t('firmware.debug.cont'), 'play', () => guard(cont), { disabled: !st.session })),
      el('div', { className: 'fw-row' }, field(t('firmware.debug.bp'), text('debug-bp', st.bp, (v) => { st.bp = v; }, { placeholder: 'done' })), btn('debug-bp-set', t('firmware.debug.bp.add'), 'record-circle', () => guard(addBp), { disabled: !st.session })),
    ];
    if (st.regs) kids.push(el('div', { 'data-fw-debug-regs': '' }, table(null, Object.entries(st.regs).reduce((rows, [k, v], i) => { if (i % 4 === 0) rows.push({ cells: [] }); rows[rows.length - 1].cells.push({ text: k + ' ' + hex8(v), mono: true }); return rows; }, []))));
    kids.push(el('div', { className: 'fw-row' }, field(t('firmware.debug.mem.addr'), text('debug-mem-addr', st.memAddr, (v) => { st.memAddr = v; })), field(t('firmware.debug.mem.len'), text('debug-mem-len', st.memLen, (v) => { st.memLen = v; }, { number: true, min: 1 })), btn('debug-mem', t('firmware.debug.mem'), 'memory', () => guard(readMem), { disabled: !st.session })));
    if (st.mem) kids.push(el('pre', { className: 'fw-mono fw-scroll', 'data-fw-debug-mem': '' }, st.mem));
    if (st.log.length) kids.push(el('pre', { className: 'fw-mono fw-scroll', 'data-fw-debug-log': '' }, st.log.join('\n')));
    // GDB through Studio
    const cmdOk = () => st.gdbCommands.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    kids.push(el('h6', {}, t('firmware.debug.gdb')), on ? el('p', { className: 'fw-note fw-ok' }, t('firmware.studio.on')) : X.studioNote('firmware.debug.studio'),
      el('div', { className: 'fw-grid' }, field(t('firmware.flash.image'), text('gdb-image', st.gdbImage, (v) => { st.gdbImage = v; })), field(t('firmware.debug.remote'), text('gdb-remote', st.gdbRemote, (v) => { st.gdbRemote = v; }, { placeholder: 'localhost:3333' })),
        field(t('firmware.debug.commands'), areaBox('gdb-commands', st.gdbCommands, (v) => { st.gdbCommands = v; }, 4), 'fw-wide')),
      el('p', { className: 'fw-note' }, t('firmware.debug.commands.help')),
      el('div', { className: 'fw-row' }, btn('gdb-run', t('firmware.debug.gdb.run'), 'bug', async () => {
        const bad = cmdOk().find((c) => !gdbCommandAllowed(c)); if (bad) { say(t('firmware.debug.refused', { command: bad.slice(0, 40) }), 'fw-err'); return; }
        const steps = gdbSteps({ image: st.gdbImage, remote: st.gdbRemote.trim(), commands: cmdOk() });
        const r = await X.runSteps(steps, { collect: ['out/'], label: 'debugger' }); if (!r) return;
        st.gdbOut = new TextDecoder().decode(r.files['out/gdb.txt'] || new Uint8Array()); X.open.add('debug'); draw();
      }, { disabled: !on || X.busy() }), btn('gdb-package', t('firmware.build.package'), 'file-zip', async () => {
        const bad = cmdOk().find((c) => !gdbCommandAllowed(c)); if (bad) { say(t('firmware.debug.refused', { command: bad.slice(0, 40) }), 'fw-err'); return; }
        host.download('firmware-debug-run.zip', await X.packageSteps(gdbSteps({ image: st.gdbImage, remote: st.gdbRemote.trim(), commands: cmdOk() }), { collect: ['out/'] }), 'application/zip'); say(t('firmware.build.package.done'));
      })));
    if (st.gdbOut !== null) {
      const bt = parseBacktrace(st.gdbOut), regs = parseInfoRegisters(st.gdbOut), mem = parseMemoryDump(st.gdbOut, 1);
      kids.push(el('p', { className: 'fw-note', 'data-fw-gdb-summary': '' }, t('firmware.debug.gdb.summary', { frames: bt.length, regs: Object.keys(regs).length, mem: mem.length })));
      if (bt.length) kids.push(table([t('firmware.debug.frame'), t('firmware.col.function'), t('firmware.col.where')], bt.map((f) => ({ cells: [{ text: '#' + f.n, mono: true }, { text: f.fn, mono: true }, { text: where(f.file, f.line), mono: true }] }))));
      if (Object.keys(regs).length) kids.push(table(null, Object.entries(regs).map(([k, v]) => ({ cells: [{ text: k, mono: true }, { text: v.hex, mono: true }] }))));
      kids.push(el('pre', { className: 'fw-mono fw-scroll' }, st.gdbOut.slice(-6000)));
    }
    kids.push(el('p', { className: 'fw-note fw-warn' }, t('firmware.debug.probes')));
    return fold('debug', '', ...kids);
  }

  // ------------------------------------------------------------------------------------------------ certification material
  function secCert() {
    const st = (ext.cert = ext.cert || { name: 'firmware', version: '0.1.0', owner: '', integrity: '', standard: 'generic', reqs: '', pack: null });
    const set = (k) => (v) => { st[k] = v; X.put('cert', { name: st.name, version: st.version, owner: st.owner, integrity: st.integrity, standard: st.standard, reqs: st.reqs }); };
    const parseReqs = () => st.reqs.split(/\r?\n/).map((l) => /^\s*([A-Za-z][A-Za-z0-9._-]{0,30})\s*[:|]\s*(.+)$/.exec(l)).filter(Boolean).map((m) => ({ id: m[1], text: m[2].trim() }));
    const make = () => {
      const src = sourceFiles(/\.(c|h|inc|cpp|hpp|cc|hh|rs|ld|mk|cmake|txt|md)$/i) ; if (!Object.keys(src).length) { say(t('firmware.cert.nofiles'), 'fw-warn'); return; }
      const lang = (ext.lang && (ext.lang.cpp || ext.lang.rust)) ? { findings: [...(ext.lang.cpp ? ext.lang.cpp.findings : []), ...(ext.lang.rust ? ext.lang.rust.findings : [])] } : null;
      const g = X.git(); const gs = g && g.status && g.status.ok ? { branch: g.status.branch, commit: g.status.oid ? g.status.oid.slice(0, 8) : '', dirty: !g.status.clean } : null;
      st.pack = buildCertPack({ project: { name: st.name, version: st.version, owner: st.owner, integrity: st.integrity, standard: st.standard }, files: src, analysis: X.current(), proof: ext.proof ? ext.proof.result : null, lang, requirements: parseReqs(), tools: X.versions() || {}, git: gs, date: new Date().toISOString().slice(0, 10) });
      X.open.add('cert'); say(t('firmware.cert.done', { n: st.pack.index.length })); draw();
    };
    const kids = [el('p', { className: 'fw-note' }, t('firmware.cert.help')), el('p', { className: 'fw-note fw-warn', 'data-fw-cert-notice': '' }, t('firmware.cert.notice')),
      el('div', { className: 'fw-grid' }, field(t('firmware.cert.name'), text('cert-name', st.name, set('name'))), field(t('firmware.cert.version'), text('cert-version', st.version, set('version'))), field(t('firmware.cert.owner'), text('cert-owner', st.owner, set('owner'))),
        field(t('firmware.cert.integrity'), text('cert-integrity', st.integrity, set('integrity'), { placeholder: t('firmware.cert.integrity.ph') })),
        field(t('firmware.cert.standard'), select('cert-standard', st.standard, STANDARDS.map((s) => [s.id, s.label]), set('standard')), 'fw-wide'),
        field(t('firmware.cert.reqs'), areaBox('cert-reqs', st.reqs, set('reqs'), 4, msg('firmware.say.panel-ext.req_1_the_motor_stays_below')), 'fw-wide')),
      el('p', { className: 'fw-note' }, t('firmware.cert.reqs.help')), el('div', { className: 'fw-row' }, btn('cert-make', t('firmware.cert.make'), 'file-earmark-text', make, { primary: true }))];
    if (st.pack) {
      kids.push(table([t('firmware.cert.col.page'), t('firmware.cert.col.what'), t('firmware.cert.col.filled')], st.pack.index.map((i) => ({ cells: [{ node: el('button', { type: 'button', className: 'btn-link-cc', 'data-fw-cert-page': i.path, onclick: () => { host.download(i.path, st.pack.files[i.path], 'text/markdown'); say(t('firmware.saved', { name: i.path })); } }, icon('download'), ' ', i.path) }, i.title, i.generated ? t('firmware.cert.yes') : t('firmware.cert.no')] }))));
      if (st.pack.warnings.length) kids.push(el('p', { className: 'fw-note fw-warn' }, st.pack.warnings.map((w) => t('firmware.cert.warn.' + w)).join(' ')));
      const tr = st.pack.trace; if (tr.rows.length) kids.push(el('p', { className: 'fw-note ' + (tr.gaps.noCode.length ? 'fw-warn' : 'fw-ok'), 'data-fw-cert-trace': '' }, t('firmware.cert.trace', { total: tr.rows.length, gaps: tr.gaps.noCode.length })));
      kids.push(el('div', { className: 'fw-row' }, btn('cert-zip', t('firmware.cert.zip'), 'file-zip', () => { const name = (st.name || 'firmware') + '-records.zip'; host.download(name, zipStored(Object.fromEntries(Object.entries(st.pack.files).map(([k, v]) => [(st.name || 'firmware') + '-records/' + k, v]))), 'application/zip'); say(t('firmware.saved', { name })); })));
    }
    kids.push(el('p', { className: 'fw-note fw-warn' }, t('firmware.cert.blocked')));
    return fold('cert', st.pack ? st.pack.index.length : '', ...kids);
  }

  // ------------------------------------------------------------------------------------------------ embedded Linux
  function secLinux() {
    const st = (ext.linux = ext.linux || { system: 'yocto', name: 'motor', machine: 'qemuarm64', release: 'scarthgap', init: 'systemd', packages: '', ssh: 'yes', result: null, dir: '' });
    const set = (k) => (v) => { st[k] = v; X.put('linux', { system: st.system, name: st.name, machine: st.machine, release: st.release, init: st.init, packages: st.packages, ssh: st.ssh }); };
    const make = () => { st.result = linuxProject({ system: st.system, name: st.name, machine: st.machine, release: st.release, init: st.init, packages: st.packages.split(/[ ,]+/).filter(Boolean), sshServer: st.ssh === 'yes' }); X.open.add('linux'); say(t('firmware.linux.done', { n: Object.keys(st.result.files).length })); draw(); };
    const on = X.studio();
    const kids = [el('p', { className: 'fw-note' }, t('firmware.linux.help')), el('p', { className: 'fw-note fw-warn', 'data-fw-linux-notice': '' }, t('firmware.linux.untested')),
      el('div', { className: 'fw-grid' }, field(t('firmware.linux.system'), select('linux-system', st.system, [['yocto', t('firmware.linux.system.yocto')], ['buildroot', t('firmware.linux.system.buildroot')]], set('system'))), field(t('firmware.start.name'), text('linux-name', st.name, set('name'))),
        field(t('firmware.linux.machine'), select('linux-machine', st.machine, Object.entries(MACHINES).map(([k, v]) => [k, v.label]), set('machine')), 'fw-wide'),
        st.system === 'yocto' ? field(t('firmware.linux.release'), select('linux-release', st.release, RELEASES.map((r) => [r, r]), set('release'))) : null,
        field(t('firmware.linux.init'), select('linux-init', st.init, [['systemd', 'systemd'], ['sysvinit', t('firmware.linux.init.sysv')]], set('init'))),
        field(t('firmware.linux.ssh'), select('linux-ssh', st.ssh, [['yes', t('firmware.linux.yes')], ['no', t('firmware.linux.no')]], set('ssh'))),
        field(t('firmware.linux.packages'), text('linux-packages', st.packages, set('packages'), { placeholder: 'htop, nano' }), 'fw-wide')),   // i18n-ignore: debugger commands / package names
      el('div', { className: 'fw-row' }, btn('linux-make', t('firmware.linux.make'), 'diagram-3', make, { primary: true }))];
    if (st.result) {
      kids.push(el('p', { className: 'fw-note fw-mono', 'data-fw-linux-files': '' }, Object.keys(st.result.files).sort().join('  ')), el('p', { className: 'fw-note' }, t('firmware.linux.run', { cmd: st.result.steps })));
      kids.push(el('div', { className: 'fw-row' }, btn('linux-zip', t('firmware.linux.zip'), 'file-zip', () => { const nm = st.name + '-' + st.system + '.zip'; host.download(nm, zipStored(Object.fromEntries(Object.entries(st.result.files).map(([k, v]) => [st.name + '-' + st.system + '/' + k, v]))), 'application/zip'); say(t('firmware.saved', { name: nm })); }),
        btn('linux-check', t('firmware.linux.add'), 'plus-lg', () => { X.addFiles(Object.fromEntries(Object.entries(st.result.files).filter(([k]) => /\.c$/.test(k)).map(([k, v]) => [k.split('/').pop(), v]))); }),
        btn('linux-build', t('firmware.linux.build'), 'hammer', async () => {
          const steps = linuxBuildSteps({ system: st.system }); const r = await X.runSteps(steps, { collect: ['build/', 'buildroot/output/images/'], label: 'build', files: st.result.files }); if (r) say(r.record && r.record.ok ? t('firmware.run.ok') : t('firmware.run.failed'), r.record && r.record.ok ? 'fw-ok' : 'fw-err');
        }, { disabled: !on || X.busy() })));
      if (!on) kids.push(X.studioNote('firmware.linux.studio'));
    }
    return fold('linux', '', ...kids);
  }
  return { proof: secProof, lang: secLang, debug: secDebug, cert: secCert, linux: secLinux };
}
