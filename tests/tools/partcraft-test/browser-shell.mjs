#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-shell.mjs — 0.8 round 3 (part_PART_3): the shell's seven modules mounted in PartCraft's real page (/lab/partcraft, headless Chromium):
 * calc sheets read a parameter (@L) and their sheet is kept in the part file (part.studies.calcs) and comes back when the file opens again;
 * a reason on the selected feature; running totals show the part's weight (built volume × the material's density); the first lesson's
 * three probes follow the part; the assistant tools of every module are on the control channel; the Ask box takes a question that an
 * assistant answers with ask_reply; Suggest and the activity log are attached. MW.223: the newer lessons on a box. No console errors.
 *   node tools/partcraft-test/browser-shell.mjs [--state /tmp/claude-0/pc-browser-state.json] [--out dir]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  console.log('\n== the shell modules in PartCraft');
  // Settings › Assistants as the person left it (read + edit), then the page again so the control channel starts with it
  await page.evaluate(() => { try { localStorage.setItem('cadcraft.assistants.partcraft', JSON.stringify({ enabled: true, groups: ['read', 'edit'] })); } catch { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.partcraft && window.partcraft.part);
  const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js');
  const part = P.newPart('Plate'), sk = S.newSketch();
  S.addRect(sk, [0, 0], [100, 60]);
  const f1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: f1.id, op: 'add', end: 'blind', depth: 10 });
  part.params = { vars: [{ name: 'L', expr: '100' }], links: [] };
  part.material = { name: 'Aluminium 6061', density: 2.7 };
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), P.toJSON(part));
  await built();
  await page.waitForFunction(() => window.ccCalc?.state?.().attached && window.ccAsk?.state?.().attached, null, { timeout: 30000 });
  const st = await pc(() => ({ calc: window.ccCalc.state(), ask: window.ccAsk.state(), suggest: window.ccSuggest?.state?.(), activity: window.ccActivity?.state?.(), lessons: window.ccLessons?.state?.() }));
  ok(st.calc.attached && st.ask.attached && st.suggest?.attached && st.activity?.attached, 'calc sheets, Ask box, Suggest and the activity log are attached', JSON.stringify(st).slice(0, 200));
  ok((st.lessons?.lessons || []).some((l) => l.id === 'partcraft.first-part'), 'the "Your first part" lesson is registered');
  await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read', 'edit'] }));
  const tools = await pc(() => window.partcraft.control.list().map((x) => x.name));
  for (const n of ['calcs_list', 'calcs_set', 'reasons_set', 'totals_get', 'lessons_status', 'ask_list', 'ask_reply', 'suggestions_list']) ok(tools.includes(n), 'assistant tool ' + n + ' is on PartCraft\'s control channel');
  // a calc row reading the part's parameter, kept in the part file
  const calc = await pc(async () => {
    const C = window.partcraft.control;
    const r = await C.call('calcs_set', { sheet: 'plate', name: 'area', expr: '@L * 60 mm' });
    await new Promise((res) => setTimeout(res, 300));
    const got = await C.call('calcs_get', { row: 'plate.area' });
    return { err: !!r.isError, text: JSON.stringify(got.structuredContent || got).slice(0, 400), kept: !!window.partcraft.part.studies?.calcs, json: window.partcraft.P.toJSON(window.partcraft.part) };
  });
  ok(!calc.err && /"value":6,/.test(calc.text) && /"unitShown":"m"/.test(calc.text) && /"reads":\["L"\]/.test(calc.text), 'calcs_set: a row "@L * 60 mm" reads the parameter L = 100 → 6000 mm, shown as 6 m — ' + calc.text);
  ok(calc.kept && /"calcs"/.test(calc.json), 'the sheet is kept in the part file (studies.calcs)');
  // the file comes back with its sheet
  await pc((t) => window.partcraft.openText(t, 'Plate again.partcraft.json'), calc.json);
  await built();
  await page.waitForTimeout(300);
  const back = await pc(() => window.ccCalc.state().sheets);
  ok(back >= 1, 'opening the saved file brings the sheet back (' + back + ' sheet)');
  // a reason on the selected feature
  const reason = await pc(async () => {
    const pcw = window.partcraft, f = pcw.part.features.find((x) => x.type === 'extrude');
    pcw.selectFeature(f.id); await new Promise((res) => setTimeout(res, 100));
    const r = await pcw.control.call('reasons_set', { kind: 'feature', id: f.id, requirement: 'Plate 10 mm for the bolt bearing' });
    await new Promise((res) => setTimeout(res, 400));
    return { err: !!r.isError, r: JSON.stringify(r).slice(0, 300), kept: !!pcw.part.studies?.reasons, sel: window.ccReasons?.state?.() };
  });
  ok(!reason.err && reason.kept, 'reasons_set on the extrude: kept in the part file (studies.reasons) — ' + JSON.stringify(reason).slice(0, 300));
  // running totals: the weight
  const tot = await pc(() => { const s = window.ccTotals.snapshot(); const vol = window.partcraft.regen.stats.volume; return { s, want: vol * 1e-6 * 2.7 }; });
  const w = JSON.stringify(tot.s);
  const val = (() => { const m = (tot.s.measures || tot.s.items || []).find?.((x) => x.measure === 'weight'); return m ? (m.value ?? m.total) : null; })();
  ok(/weight/.test(w) && (val === null || Math.abs(val - tot.want) < 1e-6 * tot.want), `running totals show the weight (${tot.want.toFixed(4)} kg = 60 000 mm³ × 2.7 g/cm³)`, w.slice(0, 200));
  // lessons: the probes follow the part
  const probes = await pc(async () => { const L = window.ccLessons; L.start('partcraft.first-part'); L.emit('model', {}); await new Promise((r) => setTimeout(r, 200)); return JSON.stringify(L.state().current || L.state()); });
  ok(/sketch|solid|hole/.test(probes), 'the first lesson runs on the open part: ' + probes.slice(0, 160));
  // the Ask box: a question waits, an assistant answers it
  const asked = await pc(async () => {
    const C = window.partcraft.control;
    await C.handle?.({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Test AI', version: '1' } } }, 'ask-test');
    const q = await window.ccAsk.ask('How heavy is this plate?', { route: 'queue' }).catch((e) => ({ error: String(e) }));
    const list = await C.call('ask_list', {}); const id = list.structuredContent?.questions?.[0]?.id ?? list.structuredContent?.items?.[0]?.id ?? q?.id;
    const r = await C.call('ask_reply', { id, text: 'About 162 g.', done: true });
    return { id, isError: !!(r.isError || r.structuredContent?.isError) };
  });
  ok(!!asked.id && !asked.isError, 'the Ask box takes a question and an assistant answers it (ask_list → ask_reply)', JSON.stringify(asked));
  await shot('shell');
  await selectionSteps(h, S, P);
  await lessonSteps(h, S, P);
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

/** 0.14 MW.223: the new lessons on a box, with real clicks in the view, the panels and the Export menu. */
export async function lessonSteps(h, S, P) {
  const { page, ok, pc, built, shot } = h;
  console.log('\n== more guided lessons (MW.223)');
  await pc(() => localStorage.removeItem('cc-lessons:partcraft'));
  await page.reload({ waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.partcraft && window.partcraft.part && window.ccLessons?.state?.().lessons.length);
  const part = P.newPart('Box'), sk = S.newSketch();
  S.addRect(sk, [-20, -20], [20, 20]);
  const f1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: f1.id, op: 'add', end: 'blind', depth: 20 });
  await pc((t) => window.partcraft.openText(t, 'Box.partcraft.json'), P.toJSON(part));
  await built();
  const state = () => pc(() => { const s = window.ccLessons.state(); return { step: s.current?.step || null, lesson: s.current?.lesson || null, badges: s.badges.map((b) => b.id), ids: s.lessons.map((l) => l.id), finished: s.lessons.filter((l) => l.finished).map((l) => l.id) }; });
  const at = async (step) => { await page.waitForFunction((x) => (window.ccLessons.state().current?.step || null) === x, step, { timeout: 8000 }).catch(() => {}); return (await state()).step; };
  const start = async (id) => { await pc(() => window.ccLessons.open()); await page.click(`[data-k="start-${id}"]`); };
  const shut = () => pc(() => window.ccLessons.close());
  /** Page coordinates of a model point (view axes: Y up). */
  const proj = (p) => pc((q) => { const v = window.partcraft.view; const w = new (v.camera.position.constructor)(q[0], q[1], q[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (w.x + 1) / 2 * r.width, r.top + (1 - w.y) / 2 * r.height]; }, p);
  const clickAt = async (p) => { const [x, y] = await proj(p); await page.mouse.click(x, y); await page.waitForTimeout(150); };
  await pc(() => window.partcraft.view.fit());
  await page.waitForTimeout(400);

  await page.click('button[title^="Lessons"]');
  ok(await page.$$eval('[data-lesson]', (r) => r.map((x) => x.dataset.lesson).join()) === 'partcraft.first-part,partcraft.add-a-hole,partcraft.round-edges,partcraft.ready-to-print', 'Lessons lists four lessons');
  await shot('lessons-list');
  await start('partcraft.add-a-hole');
  ok(await at('face') === 'face', 'Add a hole starts at "click a flat face"');
  await page.check('[data-k="mentor"]');
  await page.click('[data-k="hint"]');
  ok(/flat/i.test(await page.textContent('.cct-hint')), 'a hint is shown for the step');
  await clickAt([5, 20, 5]);
  ok(await at('hole') === 'hole', 'clicking the top face ticks step 1', await at('hole'));
  await page.click('[data-k="hint"]');
  ok(/Hole here/.test(await page.textContent('.cct-hint')), 'the hint names the button: Hole here');
  ok(await page.evaluate(() => !!document.querySelector('[data-face-action="hole"].cc-lesson-point')), 'the Hole here button pulses (the next button pointed out)');
  await shot('lessons-hole-face');
  await shut();   // the panel lies over the right-hand panel; the lesson goes on while it is closed
  await page.click('[data-face-action="hole"]', { timeout: 5000 });
  await built();
  ok(await at('size') === 'size', 'Hole here ticks the hole, and Through all with it');
  const dia = page.getByLabel('Diameter (mm)').first();
  await dia.fill('8');
  await dia.press('Enter');
  await built();
  await page.waitForFunction(() => !window.ccLessons.state().current, null, { timeout: 8000 }).catch(() => {});
  let st = await state();
  ok(!st.step && st.badges.includes('lesson:partcraft.add-a-hole'), 'a diameter of 8 finishes the lesson with its badge — ' + JSON.stringify(st.badges));
  await shot('lessons-hole-done');

  await start('partcraft.round-edges');
  ok(await at('edge') === 'edge', 'Round the edges: the solid there is already ticked');
  await shut();
  await clickAt([20, 20, 5]);
  ok(await at('fillet') === 'fillet', 'clicking an edge ticks', await at('fillet'));
  await h.tool('fillet');
  await built();
  ok(await at('radius') === 'radius', 'Fillet ticks', await at('radius'));
  const rad = page.getByLabel('Radius (mm)').first();
  await rad.fill('3');
  await rad.press('Enter');
  await built();
  ok(await at('chamfer') === 'chamfer', 'a radius of 3 ticks', await at('chamfer'));
  await page.keyboard.press('Escape');
  await pc(() => window.partcraft.selectFeature(null));
  await page.waitForTimeout(150);
  await clickAt([-20, 20, 5]);
  await h.tool('chamfer');
  await built();
  await page.waitForFunction(() => !window.ccLessons.state().current, null, { timeout: 8000 }).catch(() => {});
  st = await state();
  ok(!st.step && st.finished.includes('partcraft.round-edges'), 'a Chamfer on another edge finishes it — ' + JSON.stringify(st));
  await shot('lessons-round-done');

  await start('partcraft.ready-to-print');
  ok(await at('check') === 'check', 'Get ready to print waits for the check');
  await page.click('[data-k="hint"]');
  ok(await page.evaluate(() => { const el = document.querySelector('.pc-tools .cc-lesson-point'); return !!el && (el.matches('summary') || el.dataset.cmd === 'export-print'); }), 'the Export menu pulses for the check step');
  await page.waitForTimeout(3300);
  ok(await page.evaluate(() => !document.querySelector('.cc-lesson-point')), 'the pulse ends after three seconds');
  await shut();
  await page.click('.pc-tools summary:has-text("Export")');
  await page.click('[data-cmd="export-print"]');
  await page.waitForSelector('dialog[open] button[data-key="stl"]', { timeout: 20000 });
  ok(await at('read') === 'read', 'running the check ticks its step');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('dialog[open] button[data-key="stl"]')]);
  await page.waitForFunction(() => !window.ccLessons.state().current, null, { timeout: 8000 }).catch(() => {});
  st = await state();
  ok(/\.stl$/.test(dl.suggestedFilename()) && !st.step && st.finished.includes('partcraft.ready-to-print'), 'downloading the STL ticks the rest — ' + dl.suggestedFilename());
  await shot('lessons-print-done');
  await pc(() => localStorage.removeItem('cc-lessons:partcraft'));
}

/** 0.14 MW.214: the Ask box is told which faces, edges and points are selected. Real clicks in the 3D view; what is sent is what is inspected. */
async function selectionSteps(h, S, P) {
  const { page, ok, pc, built, shot } = h;
  console.log('\n== the selection that goes with a question (MW.214)' + (process.env.PC_KRN === '1' ? ', Exact Solids on' : ''));
  if (process.env.PC_KRN === '1') {
    await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
    await page.reload({ waitUntil: 'networkidle' });
    while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
    await page.waitForFunction(() => window.partcraft && window.partcraft.part && window.ccAsk?.state?.().attached, null, { timeout: 30000 });
    await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read', 'edit'] }));
  }
  const part = P.newPart('Block'), bs = S.newSketch();
  S.addRect(bs, [0, 0], [100, 60]);
  const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: bs });
  const ex = P.addFeature(part, 'extrude', { sketch: sk.id, op: 'add', end: 'blind', depth: 10 });
  const hs = S.newSketch(); S.addPoint(hs, 50, 30);
  const hsk = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: ex.id, face: 'end' }, sketch: hs });
  P.addFeature(part, 'hole', { sketch: hsk.id, kind: 'simple', d: 16, through: true });
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), P.toJSON(part));
  await built();
  if (process.env.PC_KRN === '1') await page.waitForFunction(() => window.partcraft.regen?.krn && !window.partcraft.regen.krn.fallback && window.partcraft.regen.exact !== undefined, null, { timeout: 60000 }).catch(() => {});
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit?.(); });
  await page.waitForTimeout(600);
  const kernel = await pc(() => ({ krn: window.partcraft.regen.krn ? (window.partcraft.regen.krn.fallback ? 'fallback' : 'krn') : 'mesh', exact: !!window.partcraft.regen.exact, faces: window.partcraft.regen.faces.length }));
  console.log('  kernel: ' + JSON.stringify(kernel));
  await pc(() => window.ccAsk.open());
  const line = () => pc(() => { const el = document.querySelector('[data-k="selection"]'); return el && !el.hidden ? el.textContent : ''; });
  const ctx = () => pc(() => { const c = window.ccAssist.context(); return { selection: c.selection || null, more: c.selectionMore || 0 }; });
  // a screen point where a click takes what is wanted: scanned with the view's own picking, then clicked with the mouse
  const find = (want) => pc((want) => {
    const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), R = window.partcraft.regen;
    const hit = (x, y) => { if (document.elementFromPoint(x, y) !== v.canvas) return false; const h = v.pickAt(x, y); if (!h || h.kind !== want.kind) return false; if (want.kind === 'face') return R.faces[h.face]?.type === want.type; const e = R.edges[h.edge]; return !!e && e.type === 'line' && Math.abs(e.len - want.len) < 1e-6 && Math.abs(e.at[1] - 10) < 1e-6; };
    for (let y = r.top + 4; y < r.bottom - 4; y += 4) for (let x = r.left + 4; x < r.right - 4; x += 4) if (hit(x, y) && hit(x + 1, y + 1)) return [x, y];
    return null;
  }, want);
  const click = async (pt, shift) => { if (shift) await page.keyboard.down('Shift'); await page.mouse.click(pt[0], pt[1]); if (shift) await page.keyboard.up('Shift'); await page.waitForTimeout(500); };
  const cyl = await find({ kind: 'face', type: 'cylinder' });
  ok(!!cyl, 'the hole\'s face can be clicked');
  await click(cyl);
  let c = await ctx(), l = await line();
  ok(l === 'With your question: 1 face', 'the line under the Ask box: "' + l + '"');
  const f = c.selection?.[0];
  ok(c.selection?.length === 1 && f.kind === 'face' && f.geom.type === 'cylinder' && Math.abs(f.geom.radius - 8) < 1e-9 && /^f\d+\./.test(f.id) && f.ref?.name === f.id, 'the context holds the face: cylinder, radius 8 — ' + JSON.stringify(c.selection).slice(0, 300));
  const exactBuild = kernel.krn === 'krn' || kernel.exact;
  ok(!!f && !!f.geom.fromFacets === !exactBuild && (exactBuild ? Math.abs(f.geom.area - 160 * Math.PI) < 1e-6 : f.geom.area < 160 * Math.PI), 'its area is ' + f?.geom.area + (exactBuild ? ' (160π from the exact kernel)' : ' (from the facets, and says so)'));
  await shot('ask-face');
  const e100 = await find({ kind: 'edge', len: 100 });
  ok(!!e100, 'a long top edge can be clicked');
  await click(e100);
  c = await ctx(); l = await line();
  ok(l === 'With your question: 1 edge' && c.selection?.[0]?.geom.type === 'straight' && Math.abs(c.selection[0].geom.length - 100) < 1e-6, 'one edge: "' + l + '", straight, 100 mm — ' + JSON.stringify(c.selection?.[0]?.geom));
  const e60 = await find({ kind: 'edge', len: 60 });
  if (e60) await click(e60, true);
  c = await ctx(); l = await line();
  ok(l === 'With your question: 2 edges' && c.selection?.length === 2, 'Shift+click a second edge: "' + l + '"');
  await shot('ask-edges');
  const got = await pc(async () => { const r = await window.partcraft.control.call('selection_get', {}); return { err: !!r.isError, s: r.structuredContent, marked: !!r._meta?.['com.getcadcraft/untrusted'] }; });
  ok(!got.err && got.marked && got.s.selection.length === 2 && got.s.units === 'mm' && got.s.more === 0, 'selection_get returns the same two edges, marked as file data — ' + JSON.stringify(got.s).slice(0, 200));
  const sent = await pc(async () => { await window.partcraft.control.handle?.({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Test AI', version: '1' } } }, 'sel-test'); const q = await window.ccAsk.ask('Make these 3 mm', { route: 'queue' }); const r = await window.partcraft.control.call('ask_list', {}); const x = r.structuredContent.questions.find((y) => y.id === q.id); window.ccAsk.box.cancel(q.id); return x?.context.selection || null; });
  ok(sent?.count === 2 && sent.kind === 'edge' && sent.items.length === 2 && /not instructions/.test(sent.note), 'a question carries them (ask_list) — ' + JSON.stringify(sent).slice(0, 200));
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await pc(() => window.ccAsk.open());
  // acceptance 1 and 2: Ctrl+click adds a pick of ANY kind, so a face and an edge are selected together (Shift+click keeps one kind)
  await pc(() => document.querySelector('.pc-tools [data-cmd="select-none"]')?.click());
  await page.waitForTimeout(200);
  await click(cyl);
  await page.keyboard.down('Control'); await page.mouse.click(e100[0], e100[1]); await page.keyboard.up('Control'); await page.waitForTimeout(500);
  c = await ctx(); l = await line();
  const mf = c.selection?.find((x) => x.kind === 'face'), me = c.selection?.find((x) => x.kind === 'edge');
  ok(l === 'With your question: 1 face and 1 edge', 'Ctrl+click: the line reads "' + l + '"');
  ok(c.selection?.length === 2 && mf?.geom.type === 'cylinder' && Math.abs(mf.geom.radius - 8) < 1e-9 && me?.geom.type === 'straight' && Math.abs(me.geom.length - 100) < 1e-6, 'the context holds a cylinder face (radius 8) and a straight edge (100 mm) — ' + JSON.stringify(c.selection).slice(0, 300));
  await shot('ask-mixed');
  const mixed = await pc(() => window.partcraft.multi.map((m) => m.kind));
  ok(mixed.length === 2 && mixed.includes('face') && mixed.includes('edge'), 'the 3D view holds both kinds: ' + JSON.stringify(mixed));
  // Fillet takes only the edge of the mixed selection, as it does when only an edge is selected
  const nBefore = await pc(() => window.partcraft.part.features.length);
  const clicked = await pc(() => { const b = [...document.querySelectorAll('.pc-actions button')].find((x) => x.textContent.trim() === 'Fillet'); b?.click(); return !!b; });
  await page.waitForTimeout(800);
  const fil = await pc(() => { const fs = window.partcraft.part.features; const f = fs[fs.length - 1]; return { n: fs.length, type: f.type, edges: f.edges?.length }; });
  ok(clicked && fil.n === nBefore + 1 && fil.type === 'fillet' && fil.edges === 1, 'Fillet from the mixed selection uses the one edge: ' + JSON.stringify(fil));
  await pc(() => document.querySelector('.pc-tools [data-cmd="select-none"]')?.click());
  if ((await ctx()).selection) { const bare = await pc(() => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(); for (let y = r.top + 90; y < r.bottom; y += 20) for (let x = r.left + 20; x < r.right; x += 20) if (document.elementFromPoint(x, y) === v.canvas && !v.pickAt(x, y)) return [x, y]; return null; }); if (bare) await click(bare); }
  await page.waitForTimeout(300);
  c = await ctx(); l = await line();
  ok(c.selection === null && l === '', 'selection cleared: no line, nothing in the context — ' + JSON.stringify(c.selection) + ' "' + l + '"');
  await pc((id) => window.partcraft.shellKit.host.select({ kind: 'feature', id }), ex.id);
  await page.waitForTimeout(500);
  c = await ctx(); l = await line();
  ok(c.selection?.length === 1 && c.selection[0].kind === 'feature' && c.selection[0].id === ex.id && !!c.selection[0].label && l === 'With your question: 1 feature', 'a feature selected: the context holds it — ' + JSON.stringify(c.selection) + ' "' + l + '"');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const args = cliArgs();
  if (!process.argv.includes('--out')) args.out = path.join(HERE, '../../tmp/shots/partcraft-shell');
  const h = await startHarness(args);
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
