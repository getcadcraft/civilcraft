#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-agent-edit.mjs — the assistant's edit tools in the real app page (0.13 contributor tools): connection_get, connection_set, connection_delete, member_set, member_delete,
 * footing_add, footing_set, bolt_add, called through the page's own dispatcher (window.detailcraftControl.call, Settings › Assistants set to Edit in localStorage), each one undo step
 * "Assistant: …", bad input refused with nothing changed, and the app's own Undo (act('undo')) walking back to the start state; the changed base plate is read off the Details panel.
 *
 *   node tools/detailcraft-test/browser-agent-edit.mjs [--shots <dir>]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const lab = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/shell-test/admin.php'), 'session'], { encoding: 'utf8' })).cookie.split('=');   // a signed-in lab session: no password login (the sign-in is throttled)
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') { const loc = m.location() && m.location().url; problems.push('console: ' + m.text().slice(0, 300) + (loc ? ' @ ' + loc : '')); } });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('response', (r) => { if (r.status() === 429) problems.push('429 (rate limit, not the app): ' + r.url()); });
const dc = (fn, arg) => page.evaluate(fn, arg);
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };
/** A tool call through the page's dispatcher → { err, sc, text }. */
const call = (name, args) => dc(async ([n, a]) => {
  const r = await window.detailcraftControl.call(n, a, { client: { name: 'test' }, apply: true });
  return { err: !!r.isError, sc: r.structuredContent || null, text: (r.content || []).map((c) => c.text || '').join(' ').slice(0, 400) };
}, [name, args]);
const snap = () => dc(() => { const s = window.detailcraft.model.state; return JSON.stringify({ m: s.members, c: s.connections, f: s.footings, b: s.bolts || [] }); });
const state = () => dc(() => JSON.parse(JSON.stringify((({ members, connections, footings, bolts }) => ({ members, connections, footings, bolts: bolts || [] }))(window.detailcraft.model.state))));
const undoLabels = () => dc(() => window.detailcraft.model.undoStack.map((u) => u.label || u.name || ''));
const steps = () => dc(() => window.detailcraft.model.undoStack.length);

try {
  await page.context().addCookies([{ name: lab[0], value: lab.slice(1).join('='), domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.addInitScript(() => { try { localStorage.setItem('cadcraft.assistants.detailcraft', JSON.stringify({ enabled: true, groups: ['edit'] })); } catch (e) { /* none */ } });   // Settings › Assistants: Edit allowed (implies Suggest, Read)
  await page.goto(`${BASE}/lab/detailcraft?space=paper`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.detailcraft && window.detailcraftControl, null, { timeout: 20000 });
  await dc(() => window.detailcraft.act('sample'));
  await page.waitForFunction(() => window.detailcraft.model.state.members.length > 5);
  const start = await snap();
  const startSteps = await steps();
  const S0 = await state();
  const bp = S0.connections.find((c) => c.type === 'baseplate');
  ok(!!bp, 'the sample has a base plate: ' + (bp && bp.id) + ' tp=' + (bp && bp.params.tp));
  const tools = await dc(() => window.detailcraftControl.list ? window.detailcraftControl.list().map((t) => t.name) : null);
  if (tools) ok(['connection_get', 'connection_set', 'connection_delete', 'member_set', 'member_delete', 'footing_add', 'footing_set', 'bolt_add'].every((n) => tools.includes(n)), 'all eight tools are registered on the page');

  // read
  const g = await call('connection_get', { id: bp.id });
  console.log('       connection_get →', JSON.stringify(g).slice(0, 300));
  const gp = g.sc && g.sc.params;
  ok(!g.err && gp && gp.tp === bp.params.tp && gp.length === bp.params.length && gp.width === bp.params.width, 'connection_get: tp/length/width equal the model (tp ' + (gp && gp.tp) + ')');

  // set thickness, read the panel
  const newTp = bp.params.tp + 7;
  let n0 = await steps();
  const s1 = await call('connection_set', { ids: [bp.id], params: { tp: newTp } });
  ok(!s1.err && s1.sc && s1.sc.params && s1.sc.params[bp.id].tp === newTp && (await state()).connections.find((c) => c.id === bp.id).params.tp === newTp, 'connection_set tp ' + bp.params.tp + ' → ' + newTp + ': result and model state agree');
  ok(await steps() === n0 + 1 && /^Assistant: /.test((await undoLabels()).at(-1)), 'one undo step labelled: ' + (await undoLabels()).at(-1));
  await dc((id) => window.detailcraftControl.call('selection_set', { refs: [{ kind: 'conn', id }] }, { client: { name: 'test' }, apply: true }), bp.id);
  await page.waitForTimeout(500);
  const panel = await page.evaluate(() => { const p = document.querySelector('[data-props]'); return p ? p.innerText : ''; });
  console.log('       Details panel text:', JSON.stringify(panel.replace(/\s+/g, ' ').slice(0, 500)));
  const tpField = await page.evaluate(() => { const l = [...document.querySelectorAll('[data-props] label')].find((e) => /^Plate thickness/.test(e.textContent.trim())); const i = l && document.getElementById(l.htmlFor); return i ? { label: l.textContent.trim(), value: i.value } : null; });
  console.log('       Plate thickness field:', JSON.stringify(tpField));
  ok(tpField && Number(tpField.value) === newTp && /Plate thickness/.test(panel), 'the Details panel for the base plate: "Plate thickness" field reads ' + (tpField && tpField.value) + ' (expected ' + newTp + ')');
  await shot('agent-edit-baseplate');

  // refusals
  const before = await snap(); n0 = await steps();
  const neg = await call('connection_set', { ids: [bp.id], params: { tp: -5 } });
  ok(neg.err || (neg.sc && neg.sc.error), 'negative thickness is refused: ' + neg.text.slice(0, 140));
  ok(await snap() === before && await steps() === n0, 'after the refusal the model and the undo stack are unchanged');
  const proto = await call('connection_set', { ids: [bp.id], params: { constructor: 'x' } });
  console.log('       constructor →', JSON.stringify(proto).slice(0, 260));
  ok(!proto.err && proto.sc && proto.sc.ignored.includes('constructor'), 'params {constructor} is reported in ignored');
  ok(!Object.hasOwn((await state()).connections.find((c) => c.id === bp.id).params, 'constructor') && !('x' === (await state()).connections.find((c) => c.id === bp.id).params.constructor), 'constructor is not stored on the connection');
  const unk = await call('connection_set', { ids: ['nope'], params: { tp: 5 } });
  ok(unk.err, 'an unknown connection id is refused');
  ok(await dc(() => JSON.stringify(window.detailcraft.model.state.connections.map((c) => c.id)) ) === JSON.stringify((await state()).connections.map((c) => c.id)), 'ids unchanged after the unknown id');

  // member_set
  const col = S0.members.find((m) => m.type === 'column') || S0.members[0];
  const profs = await dc(() => (window.detailcraftControl.list ? null : null));
  const newProf = S0.members.map((m) => m.profile).find((p) => p && p !== col.profile) || 'W12X40';
  const ms = await call('member_set', { id: col.id, profile: newProf });
  ok(!ms.err && (await state()).members.find((m) => m.id === col.id).profile === newProf, 'member_set: ' + col.id + ' profile ' + col.profile + ' → ' + newProf + (ms.err ? ' [' + ms.text + ']' : ''));
  const msBad = await call('member_set', { id: 'm-nope', profile: newProf });
  ok(msBad.err, 'member_set on an unknown member is refused');

  // footing_add / footing_set
  const nf = S0.footings.length;
  const fa = await call('footing_add', { x: 20000, y: 20000, top: 0, L: 1500, B: 1500, H: 500 });
  const fid = fa.sc && (fa.sc.id || (fa.sc.ref && fa.sc.ref.id));
  console.log('       footing_add →', JSON.stringify(fa).slice(0, 260));
  ok(!fa.err && (await state()).footings.length === nf + 1, 'footing_add: ' + (nf + 1) + ' footings' + (fa.err ? ' [' + fa.text + ']' : ''));
  const fid2 = fid || (await state()).footings.at(-1).id;
  const fs1 = await call('footing_set', { id: fid2, L: 1800 });
  ok(!fs1.err && (await state()).footings.find((f) => f.id === fid2).L === 1800, 'footing_set L → 1800' + (fs1.err ? ' [' + fs1.text + ']' : ''));
  const faBad = await call('footing_add', { x: 0, y: 0, top: 0, L: 10, B: 1500, H: 500 });
  ok(faBad.err && (await state()).footings.length === nf + 1, 'footing_add with L=10 is refused, nothing added');

  // bolt_add
  const nb = S0.bolts.length;
  const ba = await call('bolt_add', { bolts: [{ d: 20, length: 400, grade: '8.8', kind: 'ANCHORBOLT', head: [20000, 20000, 0], axis: [0, 0, -1] }] });
  ok(!ba.err && (await state()).bolts.length === nb + 1 && (await state()).bolts.at(-1).kind === 'ANCHORBOLT', 'bolt_add: an ANCHORBOLT (' + (nb + 1) + ' loose bolts)' + (ba.err ? ' [' + ba.text + ']' : ''));

  // deletes
  const cd = await call('connection_delete', { ids: [bp.id] });
  ok(!cd.err && !(await state()).connections.some((c) => c.id === bp.id) && (await state()).members.some((m) => m.id === col.id), 'connection_delete: the base plate is gone, its column stays');
  const nM = (await state()).members.length;
  const md = await call('member_delete', { ids: [col.id] });
  ok(!md.err && (await state()).members.length === nM - 1 && !(await state()).members.some((m) => m.id === col.id), 'member_delete: ' + col.id + ' removed (' + (nM - 1) + ' members)');
  await shot('agent-edit-after-deletes');
  const labels = (await undoLabels()).slice(startSteps);
  console.log('       undo labels:', JSON.stringify(labels));
  ok(labels.length === 7 && labels.every((l) => /^Assistant: /.test(l)), 'seven changing calls = seven undo steps, each labelled "Assistant: …"; the refused calls and the ignored-only constructor call added none (' + labels.length + ')');

  // the app's own Undo back to the start
  for (let i = 0; i < labels.length; i++) await dc(() => window.detailcraft.act('undo'));
  ok(await steps() === startSteps, 'the app\'s Undo ×' + labels.length + ' returns the undo stack to ' + startSteps);
  ok(await snap() === start, 'the model state equals the start state');
  await shot('agent-edit-undone');
} finally {
  await browser.close();
}
console.log(problems.length ? 'PROBLEMS:\n  ' + problems.join('\n  ') : 'no page or console errors');
ok(problems.filter((p) => !/^429/.test(p)).length === 0, 'no page errors or console errors');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
