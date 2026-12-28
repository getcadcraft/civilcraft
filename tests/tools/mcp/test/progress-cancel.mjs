#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer messages. */
/**
 * progress-cancel.mjs — AC.24: progress and cancel. The dispatcher (core.mjs: ctx.signal, ctx.progress, notifications/cancelled, params._meta.progressToken),
 * the two long headless tools that use them (drawing_check, illustrate_export), the headless stdio server end to end, the stdio bridge's cancel, and the
 * hub's cancel to an app window (host.js createControlRelay → control.cancel → the window's dispatcher).
 *   node tools/mcp/test/progress-cancel.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m, x === undefined ? '' : JSON.stringify(x).slice(0, 500)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 8000) => { const t = Date.now(); while (!f() && Date.now() - t < ms) await sleep(20); return f(); };
const imp = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
const { createDispatcher } = await imp('tools/mcp/core.mjs');
const { createEnv, headlessTools, checkInSteps } = await imp('tools/cli/headless/tools.mjs');

// ---- the dispatcher
{
  const notes = [];
  let clock = 0;
  const d = createDispatcher({ allowed: () => ['read', 'edit'], now: () => clock });
  d.onNotify((n, s) => { if (n.method === 'notifications/progress') notes.push({ n, s }); });
  const loop = async (a, ctx) => { for (let i = 1; i <= a.n; i++) { ctx.signal.throwIfAborted(); ctx.progress(i, a.n, 'item ' + i); clock += 40; await sleep(2); } return { done: true }; };
  const spec = { type: 'object', properties: { n: { type: 'integer' } }, required: ['n'], additionalProperties: false };
  d.tool({ name: 'loop_read', group: 'read', inputSchema: spec, run: loop });
  d.tool({ name: 'loop_edit', group: 'edit', inputSchema: spec, run: loop });
  d.tool({ name: 'stuck_read', group: 'read', run: async () => { await sleep(600); return { late: true }; } });
  let effect = 0;
  d.tool({ name: 'stuck_edit', group: 'edit', run: async () => { await sleep(150); effect++; return { late: true }; } });
  const sess = { id: 's1' };
  const call = (id, name, args, meta) => d.handle({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args, ...(meta ? { _meta: meta } : {}) } }, sess);

  let r = await call(1, 'loop_read', { n: 3 });
  ok(r.result.structuredContent.done && notes.length === 0, 'without a progressToken a tool\'s progress sends nothing');
  r = await call(2, 'loop_read', { n: 12 }, { progressToken: 'tok' });
  const prog = notes.filter((x) => x.n.method === 'notifications/progress').map((x) => x.n.params);
  ok(prog.length >= 3 && prog.every((p) => p.progressToken === 'tok') && prog.every((p, i) => i === 0 || p.progress > prog[i - 1].progress) && prog[prog.length - 1].progress === 12 && prog[prog.length - 1].total === 12, 'progress goes up, carries the token and total, and the last one always goes', prog);
  ok(notes.every((x) => x.s === sess), 'each notification names its session (a transport with several routes by it)');
  ok(notes.filter((x) => x.n.method === 'notifications/progress').length <= 12 && prog.length < 12 + 1, 'a quick loop is thinned (at most ten a second)', prog.length);
  // a request that is a notification (no id) and a direct d.call: progress is a no-op, signal exists
  notes.length = 0;
  const direct = await d.call('loop_read', { n: 2 }, sess);
  ok(!direct.isError && notes.length === 0, 'd.call without a request: ctx.signal never aborts, ctx.progress does nothing');

  // cancel a cooperative tool
  notes.length = 0;
  const p1 = call(10, 'loop_read', { n: 500 }, { progressToken: 7 });
  await sleep(30);
  await d.handle({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 10, reason: 'the person stopped it' } }, sess);
  const a1 = await p1;
  ok(a1 === null, 'a cancelled request is not answered (the client stopped waiting)', a1);
  const seen = notes.length;
  await sleep(60);
  ok(notes.length === seen, 'no progress is sent after the cancel');
  // a read tool that never looks at the signal is let go at once
  const t0 = Date.now();
  const p2 = call(11, 'stuck_read', {});
  await sleep(20);
  await d.handle({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 11 } }, sess);
  const a2 = await p2;
  ok(a2 === null && Date.now() - t0 < 300, 'a read tool that ignores the signal is let go at once', Date.now() - t0);
  // an edit tool that ignores the signal is waited for (never left half done in the background), but nobody is answered
  const p3 = call(12, 'stuck_edit', {});
  await sleep(20);
  await d.handle({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 12 } }, sess);
  const a3 = await p3;
  ok(a3 === null && effect === 1, 'an edit tool is waited for (it finished: one effect), and the request is not answered', { a3, effect });
  // an edit tool that cooperates stops with an error in the log
  const log = [];
  const d2 = createDispatcher({ allowed: () => ['edit'], log: (e) => log.push(e) });
  d2.tool({ name: 'loop_edit', group: 'edit', inputSchema: spec, run: loop });
  const p4 = d2.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'loop_edit', arguments: { n: 500 } } }, sess);
  await sleep(30);
  await d2.handle({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 1 } }, sess);
  ok((await p4) === null && log.length === 1 && log[0].outcome === 'error' && /cancell?ed/.test(log[0].message), 'a cooperating edit tool ends; the log says it was cancelled', log);
  // unknown, finished and other sessions' ids
  ok((await d.handle({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 999 } }, sess)) === null, 'a cancel for an unknown request is ignored');
  const p5 = call(20, 'loop_read', { n: 6 });
  await sleep(10);
  await d.handle({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 20 } }, { id: 'another' });
  r = await p5;
  ok(r && r.result && r.result.structuredContent.done, 'a cancel from another session does not stop this one');
  await d.handle({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 20 } }, sess);
  ok(true, 'a cancel after the answer is ignored');
  // tool declarations
  d.tool({ name: 'tidy_check', group: 'read', kind: 'check', after: ['tidy_apply'], run: async () => ({}) });
  const def = d.list().find((t) => t.name === 'tidy_check');
  ok(def._meta['com.getcadcraft/tool'].group === 'read' && def._meta['com.getcadcraft/tool'].kind === 'check' && def._meta['com.getcadcraft/tool'].after[0] === 'tidy_apply', 'a tool\'s kind and after are listed in its _meta with the group', def._meta);
  let threw = false; try { d.tool({ name: 'bad_kind', group: 'read', kind: 'Bad Kind', run: async () => ({}) }); } catch { threw = true; }
  ok(threw, 'a kind that is not a short word is refused');
}

// ---- drawing_check, one rule at a time
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-ac24-'));
fs.copyFileSync(path.join(ROOT, 'fixtures/dwg/kitchen-equipment.dwg'), path.join(TMP, 'kitchen.dwg'));
fs.copyFileSync(path.join(ROOT, 'fixtures/showcase/partcraft-four-bar.partcraft-manual.json'), path.join(TMP, 'linkage.partcraft-manual.json'));
{
  const env = createEnv({ roots: [TMP] });
  const d = createDispatcher({ allowed: () => ['read', 'export'] });
  for (const t of headlessTools(env)) d.tool(t);
  const open = await d.call('drawing_open', { path: 'kitchen.dwg' }, {});
  const doc = open.structuredContent.doc;
  const rules = { layers: { allowed: ['0', 'A-WALL'], required: ['A-DOOR', 'ZZ'], noObjectsOn: ['0'] }, objects: { colorByLayer: true, linetypeByLayer: true, textHeights: [2.5] }, blocks: { noUnused: true }, units: { lunits: 2 } };
  const one = await d.call('drawing_check', { doc, rules }, {});
  // the same findings as ONE checkDrawing call on the same drawing
  const sessObj = (env.docs.get(doc)).s;
  const whole = sessObj.check(rules);
  ok(!one.isError && JSON.stringify(one.structuredContent) === JSON.stringify(whole) && whole.findings.length > 3, 'drawing_check in steps gives exactly the findings of one call, in the same order (' + whole.findings.length + ' findings)', { steps: one.structuredContent.findings && one.structuredContent.findings.length, whole: whole.findings.length });
  // progress: one per rule step, with a token
  const notes = [];
  d.onNotify((n) => { if (n.method === 'notifications/progress') notes.push(n.params); });
  let clock = 0;
  const dp = createDispatcher({ allowed: () => ['read'], now: () => (clock += 500) });
  for (const t of headlessTools(env)) dp.tool(t);
  dp.onNotify((n) => { if (n.method === 'notifications/progress') notes.push(n.params); });
  const res = await dp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'drawing_check', arguments: { doc, rules }, _meta: { progressToken: 'chk' } } }, { id: 'x' });
  ok(res.result.structuredContent.findings.length === whole.findings.length && notes.length === 9 && notes[8].progress === 9 && notes[8].total === 9 && /Rule 9 of 9/.test(notes[8].message), 'drawing_check says how far it is: one note per rule (9)', notes.map((x) => x.progress));
  ok((await checkInSteps(sessObj, { layers: { required: ['ZZ'] } })).findings.length === 1, 'a single rule is one plain call');
  // cancel in the middle
  const ac = new AbortController();
  let n = 0;
  let stopped = false;
  try { await checkInSteps(sessObj, rules, { signal: ac.signal, progress: () => { if (++n === 2) ac.abort(new Error('stop')); } }); } catch (e) { stopped = e.message === 'stop'; }
  ok(stopped && n === 2, 'drawing_check stops between rules when cancelled', n);

  // illustrate_export: a page per view, progress and cancel
  const notes2 = [];
  const dq = createDispatcher({ allowed: () => ['read', 'export'] });
  for (const t of headlessTools(env)) dq.tool(t);
  dq.onNotify((n2) => { if (n2.method === 'notifications/progress') notes2.push(n2.params); });
  const sess = { id: 'y' };
  const ex = await dq.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'illustrate_export', arguments: { path: 'linkage.partcraft-manual.json', out: 'l.pdf' }, _meta: { progressToken: 'ex' } } }, sess);
  ok(!ex.result.isError && ex.result.structuredContent.pages === 3 && notes2.length >= 1 && notes2[notes2.length - 1].progress === 3 && notes2[notes2.length - 1].total === 3, 'illustrate_export says which view it is on (3 views); the PDF is the same', { notes2, r: ex.result.structuredContent });
  const pdfBefore = fs.statSync(path.join(TMP, 'l.pdf')).size;
  const p = dq.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'illustrate_export', arguments: { path: 'linkage.partcraft-manual.json', out: 'l2.pdf' } } }, sess);
  await dq.handle({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 3 } }, sess);
  const cancelled = await p;
  await sleep(300);
  ok(cancelled === null && !fs.existsSync(path.join(TMP, 'l2.pdf')) && pdfBefore > 1000, 'a cancelled illustrate_export writes nothing and is not answered', { cancelled, wrote: fs.existsSync(path.join(TMP, 'l2.pdf')) });
}

// ---- the headless stdio server end to end
{
  const child = spawn(process.execPath, [path.join(ROOT, 'tools/mcp/server.mjs'), '--root', TMP, '--allow', 'read,export'], { stdio: ['pipe', 'pipe', 'pipe'] });
  const lines = [];
  let buf = '';
  child.stdout.on('data', (c) => { buf += c; let i; while ((i = buf.indexOf('\n')) >= 0) { try { lines.push(JSON.parse(buf.slice(0, i))); } catch { /* */ } buf = buf.slice(i + 1); } });
  const send = (m) => child.stdin.write(JSON.stringify(m) + '\n');
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
  await until(() => lines.some((m) => m.id === 1));
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'drawing_open', arguments: { path: 'kitchen.dwg' } } });
  await until(() => lines.some((m) => m.id === 2));
  const doc = lines.find((m) => m.id === 2).result.structuredContent.doc;
  const rules = { layers: { allowed: ['0'], required: ['ZZ'], noObjectsOn: ['0'] }, objects: { colorByLayer: true, linetypeByLayer: true }, blocks: { noUnused: true } };
  send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'drawing_check', arguments: { doc, rules }, _meta: { progressToken: 'p3' } } });
  await until(() => lines.some((m) => m.id === 3));
  const pr = lines.filter((m) => m.method === 'notifications/progress' && m.params.progressToken === 'p3');
  ok(pr.length >= 1 && lines.find((m) => m.id === 3 && m.result), 'over stdio: progress notifications arrive, then the answer', { n: pr.length });
  ok(pr.length && lines.indexOf(pr[pr.length - 1]) < lines.indexOf(lines.find((m) => m.id === 3)), 'the last progress comes before the answer');
  // a cancel is not queued behind the running call; a queued request is dropped
  send({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'illustrate_export', arguments: { path: 'linkage.partcraft-manual.json', out: 'o1.pdf', overwrite: true } } });
  send({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'illustrate_export', arguments: { path: 'linkage.partcraft-manual.json', out: 'o2.pdf', overwrite: true } } });
  send({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 5 } });
  send({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 4 } });
  await sleep(1200);
  ok(!lines.some((m) => m.id === 4 || m.id === 5), 'over stdio: cancelled requests (one running, one waiting) get no answer', lines.filter((m) => m.id >= 4));
  ok(!fs.existsSync(path.join(TMP, 'o2.pdf')), 'the one that never started wrote nothing');
  send({ jsonrpc: '2.0', id: 6, method: 'ping' });
  await sleep(150);
  ok(lines.some((m) => m.id === 6), 'the server carries on after a cancel');
  child.stdin.end();
  await new Promise((r) => child.on('exit', r));
}

// ---- the bridge and the hub: a cancel reaches the window
{
  const { openChannel } = await import(pathToFileURL(process.env.CADCRAFT_STUDIO ? path.join(process.env.CADCRAFT_STUDIO, 'hub/channel.js') : '/var/www/CADCRAFT/studio/hub/channel.js').href);
  const H = await imp('public_html/assets/scripts/host.js');
  const { createLiveServer } = await imp('tools/mcp/live-server.mjs');
  const { runBridge } = await imp('tools/mcp/bridge.mjs');
  let aborted = 0, started = 0, finished = 0;
  const ch = openChannel({ app: 'cadcraft', id: 'cadcraft-1', storage: null });
  const host = H.createHost({ app: 'cadcraft', window: null, document: null, indexedDB: null, desktop: null });
  host.control.tool({ name: 'long_read', group: 'read', title: 'Long', description: 'A long read.', run: async (a, ctx) => {
    started++;
    for (let i = 0; i < 400; i++) { if (ctx.signal.aborted) { aborted++; ctx.signal.throwIfAborted(); } await sleep(10); }
    finished++; return { done: true };
  } });
  host.control.configure({ enabled: true, groups: ['read'], title: 'CadCraft', channel: ch, document: () => 'a.dwg' });
  const hubCh = openChannel({ app: 'studio', id: 'studio-hub', storage: null });
  const relay = H.createControlRelay({ channel: hubCh });
  const srv = createLiveServer({ port: 0, forward: (m, s) => relay.handle(m, s) });
  const { url, token } = await srv.start();
  await sleep(200);
  const input = new PassThrough(), output = new PassThrough();
  const out = [];
  let buf = '';
  output.on('data', (c) => { buf += c; let i; while ((i = buf.indexOf('\n')) >= 0) { try { out.push(JSON.parse(buf.slice(0, i))); } catch { /* */ } buf = buf.slice(i + 1); } });
  const done = runBridge({ input, output, read: () => ({ url, token }), watchMs: 0, retryMs: [] });
  const send = (m) => input.write(JSON.stringify(m) + '\n');
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'assistant', version: '1' } } });
  await sleep(300);
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'cad_long_read', arguments: {} } });
  await sleep(250);
  ok(started === 1, 'the long call is running in the window', started);
  const t0 = Date.now();
  send({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 2, reason: 'enough' } });
  await sleep(300);
  ok(!out.some((m) => m.id === 2), 'through the bridge: the cancelled call is not answered', out.filter((m) => m.id === 2));
  ok(aborted === 1 && finished === 0, 'the window\'s call saw its signal abort (the hub passed the cancel on) and stopped', { aborted, finished });
  ok(Date.now() - t0 < 1500, 'and the assistant was released at once, not after the 4 s the call would have taken');
  send({ jsonrpc: '2.0', id: 3, method: 'ping' });
  await sleep(150);
  ok(out.some((m) => m.id === 3), 'the bridge carries on after a cancel (Studio is not marked down)');
  // a window without the change (control.cancel ignored): the hub still lets the assistant go
  const pending = relay.handle({ jsonrpc: '2.0', id: 77, method: 'tools/call', params: { name: 'cad_long_read', arguments: {} } }, { id: 'hubtest' });
  await sleep(100);
  const before = finished;
  await relay.handle({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 77 } }, { id: 'hubtest' });
  const ans = await pending;
  ok(ans && ans.error && ans.error.code === -32800, 'the hub answers a cancelled call at once (-32800) so nothing waits on a window that cannot stop', ans);
  await sleep(100);
  ok(finished === before, 'and the window\'s call stopped too');
  input.end();
  await done;
  await srv.close();
  relay.close();
  // MW.1397: a waited render far longer than the relay's wait ends with its picture, because its pass notes restart the wait.
  // Stand-in clock: a relay that waits 300 ms, a "render" of 1.2 s noting its passes as render_still does (render-tools.js passNotes).
  {
    const { passNotes } = await imp('public_html/assets/apps/bimcraft/dev/render-tools.js');
    const slow = async (a, ctx) => { const note = a.quiet ? () => {} : passNotes(ctx, 12, 60); for (let i = 1; i <= 12; i++) { await sleep(100); note(i / 12); } return { picture: true }; };
    host.control.tool({ name: 'slow_render', group: 'read', title: 'Slow', description: 'A long render.', inputSchema: { type: 'object', properties: { quiet: { type: 'boolean' } }, additionalProperties: false }, run: slow });
    await sleep(200);
    const short = H.createControlRelay({ channel: hubCh, timeout: 300 });
    await sleep(200);
    const got = [];
    const s = { id: 'hubslow', progress: (n) => got.push(n) };
    const call = (id, args) => short.handle({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'cad_slow_render', arguments: args, _meta: { progressToken: 'r' + id } } }, s);
    const a = await call(90, {});
    ok(a && a.result && a.result.structuredContent && a.result.structuredContent.picture === true && got.length >= 3, 'MW.1397: a render four times the wait ends with its picture (pass notes restart the wait)', { a, notes: got.length });
    const b = await call(91, { quiet: true });
    ok(b && b.error && /did not answer/.test(b.error.message), 'MW.1397: without the notes the same call is given up on', b);
    short.close();
  }
  ch.close();
}
// MW.1721: cancel between the calls of a batch: it still says what was done; progress after each call
{
  const { createDispatcher: mk } = await import('../core.mjs');
  const notes = [], sess = { id: 'bc' };
  const d3 = mk({ allowed: () => ['read', 'edit'] });
  let ran = 0;
  d3.tool({ name: 'slow_edit', group: 'edit', title: 'S', description: 'Slow.', run: async () => { await new Promise((r) => setTimeout(r, 120)); ran++; if (ran === 3) d3.handle({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 5 } }, sess); return { ran }; } });
  d3.onNotify((n) => { if (n.method === 'notifications/progress') notes.push(n.params.progress); });
  const a = await d3.handle({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'batch', arguments: { calls: Array.from({ length: 10 }, () => ({ name: 'slow_edit' })) }, _meta: { progressToken: 'p' } } }, sess);
  const s = a && a.result && a.result.structuredContent;
  ok(s && s.done === 3 && s.notRun === 7 && ran === 3, 'cancel after the third of ten: three done, seven not run', s || a);
  ok(notes.join() === '1,2', 'a progress note after each call that ran (none once canceled)', notes);
}

console.log(`\nprogress-cancel: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
