#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
/**
 * browser-motion-script.mjs — MW.67 on the lab page, with the Python add-on on: an assembly with one revolute joint.
 *   1. a script lists the joints with limits; 2. it runs a study and its rows are those of the Motion card (CSV) for the same settings;
 *   3. with a block in the path the summary names the first clash time; 4. it sets the joint, the view moves, one Undo takes the whole
 *   run back; past the limit and a missing joint are refused in words; 5. it shows the study: the card opens, plays, Save video works.
 *   6. (MW.861) an assembly with an exploded view: the script lists it, records it, plays it (the parts move apart; the keys are the
 *   button's); one Undo takes the run back; 7. the script saves the animation as WebM and as PNG frames in a ZIP, and a motion study
 *   as a video: the files' length and size are read back; an assistant without the export permission is refused.
 *   gpu-run: --with public_html/assets/apps/partcraft/dev
 *   node tools/partcraft-test/browser-motion-script.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const I18N = await import(pathToFileURL(DEV + 'i18n.js').href);
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await import(pathToFileURL(DEV + 'assembly.js').href);
const { crankAssembly } = await import('./fixtures-mw67.mjs');
const EXP = await import(pathToFileURL(DEV + 'explode.js').href);

const out = process.env.CC_OUT || path.join(REPO, 'tmp'); fs.mkdirSync(out, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-addons:partcraft', JSON.stringify({ on: { python: true } })); } catch { /* no storage */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(60000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/429|Too Many|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const shot = (n) => page.screenshot({ path: path.join(out, n + '.png') }).catch(() => {});

const openAsm = async (c) => {
  await pc((t) => window.partcraft.openText(t, 'Crank.partcraft-asm.json'), A.toJSON(c.asm));
  await page.waitForFunction((n) => window.partcraft.asm && window.partcraft.asmPlace && window.partcraft.asmPlace.world.size === n, c.asm.instances.length, { timeout: 60000 });
  await pc(() => window.partcraft.asmBuilt());
};
const runPy = async (lines) => {
  await pc((s) => { const ta = document.querySelector('.pyp-ta'); ta.value = s; ta.dispatchEvent(new Event('input')); document.querySelector('.pyp-con').textContent = ''; [...document.querySelectorAll('.pyp-bar .pyp-b')].find((b) => b.textContent.trim() === 'Run').click(); }, ['import cadcraft as cc', 'import json', ...lines, 'print("DONE")'].join('\n'));
  await page.waitForFunction(() => { const s = document.querySelector('.pyp-stop'), t = document.querySelector('.pyp-con').textContent; return s && s.disabled && /DONE|Error/.test(t); }, null, { timeout: 180000 });
  await page.waitForTimeout(300);
  return pc(() => document.querySelector('.pyp-con').textContent);
};
const pick = (text, tag) => text.split('\n').filter((l) => l.startsWith(tag + ' ')).map((l) => l.slice(tag.length + 1));
const study = (extra = '') => 'r = cc.assembly_motion_study(joint="Crank pivot", from_=0, to=90, duration=2, steps=45, follow={"part": "Crank<1>"}' + extra + ')';
const SHOW_ROWS = ['print("TEXT", json.dumps(r["summary"]["text"]))', 'print("SUM", json.dumps(r["summary"]))', 'for row in r["rows"]: print("ROW", json.dumps(row))'];

/** The Motion card run by hand with the same settings; returns { text, csv rows }. */
const byHand = async () => {
  await page.click('.pc-tools [data-cmd="asm-motion"]');
  await page.waitForSelector('[data-motion]');
  for (const [sel, v] of [['from', 0], ['to', 90], ['duration', 2], ['steps', 45]]) await page.$eval(`[data-motion] [data-mot-${sel}]`, (i, x) => { i.value = String(x); i.dispatchEvent(new Event('change')); }, v);
  while (await page.$('[data-motion] [data-mot-remove="0"]')) await page.click('[data-motion] [data-mot-remove="0"]');
  await page.selectOption('[data-motion] [data-mot-inst]', { label: 'Crank<1>' });
  await page.click('[data-motion] [data-mot-add-mid]');
  await page.click('[data-motion] [data-mot-run]');
  await page.waitForSelector('[data-motion] [data-mot-result]');
  const text = (await page.textContent('[data-motion] [data-mot-result]')).replace(/\s+/g, ' ');
  const dl = page.waitForEvent('download');
  await page.click('[data-motion] [data-mot-csv]');
  const file = path.join(out, 'card.csv'); await (await dl).saveAs(file);
  const csv = fs.readFileSync(file, 'utf8').split('\r\n').filter(Boolean).slice(1).map((l) => l.split(','));
  await page.click('[data-motion] [data-mot-close]');
  return { text, csv };
};
/** CSV columns: step, time, value, rate, x, y, z, speed, clashes, min gap (5 decimals). */
const sameAsCard = (rows, csv) => rows.length === csv.length && rows.every((r, i) => {
  const c = csv[i], n = (a, b) => Math.abs(a - Number(b)) <= 2e-5;
  return n(r.time, c[1]) && n(r.value, c[2]) && n(r.rate, c[3]) && n(r.point[0], c[4]) && n(r.point[1], c[5]) && n(r.point[2], c[6]) && n(r.speed, c[7]) && (r.clashes.length > 0) === (c[8] !== '' && c[8] !== '""') && (r.gap === null ? c[9] === '' : n(r.gap, c[9]));
});

/** A part that stopped: the first lines of why, the script console and a picture. */
const failed = async (err, name) => {
  fail++; console.log('  FAIL ' + String(err && err.stack ? err.stack : err).split('\n').filter((l) => !/waiting|retrying|not visible|attempting/.test(l)).join('\n').slice(0, 1500));
  if (problems.length) console.log('    ' + problems.join('\n    '));
  console.log('    console: ' + (await pc(() => document.querySelector('.pyp-con')?.textContent || '').catch(() => '')).slice(0, 600));
  await shot(name);
};

try {
  // the shared test sign-in may hold a layout another run chose (one that hides the toolbar): ?workspace=standard holds for this page
  await page.goto(BASE + '/lab/partcraft?workspace=standard', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 90000 });
  await page.waitForSelector('.pyp-ta', { state: 'attached' });
  await page.waitForTimeout(1500);
  const notNow = page.locator('dialog[open] button', { hasText: 'Not now' });   // the recover card another run left
  if (await notNow.count()) await notNow.first().click();
  const c = crankAssembly();
  await openAsm(c);

  console.log('\n== 1 · the joints');
  let text = await runPy(['for j in cc.assembly_joints()["joints"]:', '    for v in j["values"]: print("JOINT", j["name"], j["type"], v["key"], v["min"], v["max"])']);
  ok(pick(text, 'JOINT').join() === 'Crank pivot revolute angle -90 90', 'the script lists the joint with its limits: ' + (pick(text, 'JOINT').join() || text.slice(0, 600)));

  console.log('\n== 2 · a study');
  const before = await pc(() => window.partcraft.A.toJSON(window.partcraft.asm));
  const undo0 = await pc(() => window.partcraft.asmHist.undoStack.length);
  text = await runPy([study(), ...SHOW_ROWS]);
  const rows = pick(text, 'ROW').map((l) => JSON.parse(l));
  console.log('       ' + JSON.parse(pick(text, 'TEXT')[0] || '""').split('\n').join(' | '));
  ok(rows.length === 46, 'the script prints 46 rows (' + rows.length + ')');
  ok((await pc(() => window.partcraft.A.toJSON(window.partcraft.asm))) === before && (await pc(() => window.partcraft.asmHist.undoStack.length)) === undo0, 'the study run changes nothing in the assembly and makes no undo step');
  let card = await byHand();
  ok(sameAsCard(rows, card.csv), 'every row equals the Motion card\'s CSV for the same settings');
  const sum = JSON.parse(pick(text, 'SUM')[0]);
  ok(card.text.includes('Peak speed ' + String(+sum.peak.speed.toFixed(3)) + ' mm/s') && /Clashes ?none|Clashes[^.]*No/i.test(card.text) === !sum.firstClash, 'the summary agrees with the card: ' + card.text.slice(0, 220));

  console.log('\n== 3 · a part in the path');
  await openAsm(crankAssembly([-42, -42, 5]));
  text = await runPy([study(), ...SHOW_ROWS]);
  const hit = JSON.parse(pick(text, 'SUM')[0]), rows2 = pick(text, 'ROW').map((l) => JSON.parse(l));
  console.log('       ' + hit.text.split('\n').join(' | '));
  ok(hit.firstClash && hit.firstClash.time > 0 && hit.text.includes('First clash at ' + hit.firstClash.time + ' s') && hit.firstClash.parts.includes('Block<1>'), 'the summary names the first clash time and the parts');
  card = await byHand();
  ok(sameAsCard(rows2, card.csv) && card.text.includes(String(+hit.firstClash.value.toFixed(3))), 'the card gives the same rows and first clash: ' + card.text.slice(0, 220));

  console.log('\n== 4 · set a value, undo, refusals');
  await openAsm(crankAssembly());
  const pos = () => pc(() => { const m = window.partcraft.asmPlace.world.get(window.partcraft.asm.instances[1].id); return Array.from(m).map((v) => +v.toFixed(4)).join(); });
  const p0 = await pos(), h0 = await pc(() => window.partcraft.asmHist.undoStack.length);
  text = await runPy(['for v in (20, 45): print("SET", cc.assembly_joint_set(joint="Crank pivot", value=v)["value"])',
    'for a in (dict(joint="Crank pivot", value=120), dict(joint="Elbow", value=1)):', '    try: cc.assembly_joint_set(**a)', '    except cc.ToolError as e: print("REFUSED", e)']);
  await pc(() => window.partcraft.asmBuilt());
  const p1 = await pos(), angle = await pc(() => window.partcraft.asm.joints[0].angle), h1 = await pc(() => window.partcraft.asmHist.undoStack.length);
  ok(pick(text, 'SET').join() === '20,45' && angle === 45 && p1 !== p0, 'the script sets the value and the view moves (angle ' + angle + ')');
  const no = pick(text, 'REFUSED');
  ok(no.length === 2 && /past the limit of "Crank pivot": it moves from -90° to 90°/.test(no[0]) && /There is no joint "Elbow"/.test(no[1]), 'past the limit and a missing joint are refused in words: ' + no.join(' | '));
  ok(h1 === h0 + 1, 'the run is one undo step (' + h0 + ' → ' + h1 + ')');
  await shot('set');
  await page.click('.pc-tools [data-cmd="undo"]');
  await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(500);
  ok((await pc(() => window.partcraft.asm.joints[0].angle || 0)) === 0 && (await pos()) === p0, 'one Undo takes the whole run back');

  console.log('\n== 5 · show it');
  await openAsm(crankAssembly());
  const before5 = await pc(() => window.partcraft.A.toJSON(window.partcraft.asm));
  text = await runPy(['r = cc.assembly_motion_show(joint="Crank pivot", from_=-30, to=60, duration=3, steps=30, law="sine")', 'print("SHOWN", r["shown"])']);
  await page.waitForSelector('[data-motion] [data-mot-result]');
  const vals = await pc(() => ['from', 'to', 'duration', 'steps', 'law'].map((k) => document.querySelector(`[data-motion] [data-mot-${k}]`).value).join());
  ok(pick(text, 'SHOWN')[0] === 'True' && vals === '-30,60,3,30,sine', 'the Motion card opens with these settings (' + vals + ')');
  ok((await pc(() => window.partcraft.A.toJSON(window.partcraft.asm))) === before5, 'showing writes nothing to the file');
  const step = () => page.getAttribute('[data-motion] [data-mot-scrub-at]', 'data-mot-scrub-at').then(Number);
  await page.click('[data-motion] [data-mot-scrub-back]');
  await page.click('[data-motion] [data-mot-play]');
  await page.waitForTimeout(600); const s1 = await step(), q1 = await pos();
  await page.waitForTimeout(900); const s2 = await step(), q2 = await pos();
  ok(s2 > s1 && q1 !== q2, `it plays: step ${s1} → ${s2} and the part moves`);
  await shot('playing');
  await page.click('[data-motion] [data-mot-play]');
  const s3 = await step(); await page.waitForTimeout(500);
  ok((await step()) === s3, 'Pause holds it');
  await page.click('[data-motion] [data-mot-play]');
  await page.waitForFunction(() => document.querySelector('[data-motion] [data-mot-scrub-at]').dataset.motScrubAt === '30', null, { timeout: 15000 });
  ok(true, 'it plays to the last step');
  await page.click('[data-motion] [data-mot-video]');
  const dl = page.waitForEvent('download', { timeout: 120000 });
  await page.click('[data-motion] [data-mot-vgo]');
  const d = await dl; const vf = path.join(out, d.suggestedFilename()); await d.saveAs(vf);
  ok(fs.statSync(vf).size > 2000, 'Save video works: ' + d.suggestedFilename() + ', ' + fs.statSync(vf).size + ' bytes');
  await shot('card');

} catch (err) { await failed(err, 'zz-failure-motion'); }
// sections 6 and 7 stand on their own: a failure above does not hide them
try {
  console.log('\n== 6 · the exploded view into the animation');
  if (await page.$('[data-motion] [data-mot-close]')) await page.click('[data-motion] [data-mot-close]');
  const downloads = [];
  page.on('download', (d) => downloads.push(d));
  const c6 = crankAssembly(), ev = EXP.newView(c6.asm, 'Apart');
  EXP.addStep(c6.asm, ev, [c6.asm.instances[1].id], [0, 0, 1], 40);
  await openAsm(c6);
  const ill = () => pc(() => { const S = window.partcraft.WS.getWorkspace('illustrate')._state; const m = S.doc?.m; return { ws: window.partcraft.workspace, playing: S.playing, time: S.animTime, undo: S.doc?.undoStack.length ?? 0, anim: m?.anim ? JSON.stringify(m.anim) : null }; });
  /** Where the drawn parts are now: the move of every mesh of the manual's scene. */
  const drawn = () => pc(() => { const S = window.partcraft.WS.getWorkspace('illustrate')._state, out = []; S.scene3d.group.updateMatrixWorld(true); S.scene3d.group.traverse((o) => { if (o.isMesh) out.push([o.matrixWorld.elements[12], o.matrixWorld.elements[13], o.matrixWorld.elements[14]].map((v) => +v.toFixed(2)).join()); }); return out.join(' | '); });
  text = await runPy(['for v in cc.assembly_explodes()["views"]: print("VIEW", v["name"], len(v["steps"]), v["steps"][0]["distance"])',
    'r = cc.animation_record_explode(view="Apart", step=2)', 'print("REC", json.dumps(r["animation"]))',
    'print("PLAY", cc.animation_play(loop=True)["playing"])', 'print("GET", cc.animation_get()["animation"]["length"])']);
  ok(pick(text, 'VIEW')[0] === 'Apart 1 40', 'the script lists the exploded view: ' + (pick(text, 'VIEW')[0] || text.slice(0, 600)));
  const rec = JSON.parse(pick(text, 'REC')[0] || 'null');
  ok(rec && rec.length === 2 && rec.parts.some((p) => p.name === 'Crank<1>' && Math.abs(p.moves_mm - 40) < 1e-4) && pick(text, 'GET')[0] === '2', 'it records it: 2 s, the crank ends 40 mm away: ' + JSON.stringify(rec));
  const i1 = await ill(), d1 = await drawn();
  await page.waitForTimeout(700);
  const i2 = await ill(), d2 = await drawn();
  ok(i2.ws === 'illustrate' && i1.playing && i2.playing && i1.time !== i2.time && d1 !== d2, `it plays in Illustrate: time ${i1.time?.toFixed(2)} → ${i2.time?.toFixed(2)} and the drawn part moves (${d1} → ${d2})`);
  await shot('mw861-playing');
  ok(i2.undo === 1, 'the run is one undo step of the manual (' + i2.undo + ')');
  const scriptAnim = i2.anim;
  await page.click('.pc-tools [data-cmd="undo"]', { timeout: 5000 }).catch(async () => pc(() => document.querySelector('[data-cmd="undo"]').click()));
  await page.waitForTimeout(400);
  ok((await ill()).anim === null, 'one Undo takes the recorded animation back');
  await pc(() => { const d = document.querySelector('[data-il-anim]'); if (d) d.open = true; });
  await page.waitForTimeout(200);
  await page.click('[data-il-record]');
  await page.waitForTimeout(400);
  const byButton = JSON.parse((await ill()).anim);
  text = await runPy(['cc.animation_clear()', 'print("NONE", cc.animation_get()["animation"])', 'cc.animation_record_explode()', 'print("OK")']);
  const byScript = JSON.parse((await ill()).anim);
  ok(pick(text, 'NONE')[0] === 'None' && JSON.stringify(byButton) === JSON.stringify(byScript), 'cleared by the script; recorded again, the keys are exactly the Record button\'s');
  text = await runPy(['cc.animation_clear()', 'cc.animation_record_explode(view="Apart", step=2)', 'print("OK")']);
  ok((await ill()).anim === scriptAnim, 'and the 2 s recording again');

  console.log('\n== 7 · videos');
  const save = async (d) => { const f = path.join(out, d.suggestedFilename()); await d.saveAs(f); return f; };
  /** What the browser's own player says of a video file. */
  const probe = (file) => pc(async ({ b64, type }) => {
    const v = document.createElement('video'); v.muted = true;
    v.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))], { type }));
    await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error('cannot play')); });
    if (!Number.isFinite(v.duration)) { v.currentTime = 1e6; await new Promise((res) => { v.onseeked = res; }); }
    return { s: v.duration, w: v.videoWidth, h: v.videoHeight };
  }, { b64: fs.readFileSync(file).toString('base64'), type: 'video/webm' });
  const zipCount = (file) => { const b = fs.readFileSync(file); const at = b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])); return b.readUInt16LE(at + 10); };
  downloads.length = 0;
  text = await runPy(['for k in ("webm", "png"):', '    r = cc.animation_video(kind=k, width=640)', '    print("VID", json.dumps(r))']);
  await page.waitForTimeout(500);
  const vids = pick(text, 'VID').map((l) => JSON.parse(l));
  ok(vids.length === 2 && downloads.length === 2, 'the script saves the animation twice: ' + (JSON.stringify(vids) || text.slice(0, 800)));
  if (downloads.length === 2) {
    const webm = await save(downloads[0]), zip = await save(downloads[1]);
    const p = await probe(webm);
    ok(fs.statSync(webm).size === vids[0].bytes && vids[0].bytes > 2000 && Math.abs(p.s - 61 / 30) < 0.1 && p.w === vids[0].width && p.w === 640 && p.h === vids[0].height, `WebM: ${vids[0].bytes} bytes, ${p.s.toFixed(3)} s, ${p.w} × ${p.h}`);
    ok(zip.endsWith('.zip') && zipCount(zip) === 61 && vids[1].frames === 61 && fs.statSync(zip).size === vids[1].bytes, `frames as ZIP: ${zipCount(zip)} pictures, ${vids[1].bytes} bytes`);
  }
  downloads.length = 0;
  text = await runPy(['r = cc.assembly_motion_video(joint="Crank pivot", from_=0, to=90, duration=2, steps=24, fps=24, width=1280)', 'print("VID", json.dumps(r))',
    'try: cc.animation_video(width=640, path="/x/a.webm")', 'except cc.ToolError as e: print("REFUSED", e)']);
  await page.waitForTimeout(500);
  const mv = JSON.parse(pick(text, 'VID')[0] || 'null');
  ok(mv && downloads.length === 1 && (await ill()).ws === 'design', 'a motion study saves as a video from the Design view: ' + (JSON.stringify(mv) || text.slice(0, 800)));
  if (downloads.length === 1) {
    const f = await save(downloads[0]), p = await probe(f);
    ok(fs.statSync(f).size === mv.bytes && mv.frames === 49 && Math.abs(p.s - 49 / 24) < 0.1 && p.w === 1280 && p.h === mv.height, `motion WebM: ${mv.bytes} bytes, ${p.s.toFixed(3)} s, ${p.w} × ${p.h}, ${mv.frames} frames`);
  }
  ok(/only in CadCraft Studio/.test(pick(text, 'REFUSED')[0] || ''), 'a path in the browser is refused in words');
  // an assistant the person allowed to read and edit, not to export: saving is refused in words and nothing downloads
  downloads.length = 0;
  const refused = await pc(async () => {
    window.partcraft.control.configure({ enabled: true, groups: ['read', 'edit'] });
    const out = [];
    for (const [name, args] of [['animation_video', {}], ['assembly_motion_video', { joint: 'Crank pivot', from: 0, to: 90 }]]) {
      const r = await window.partcraft.control.handle({ jsonrpc: '2.0', id: out.length + 1, method: 'tools/call', params: { name, arguments: args } }, 'mw861', { name: 'Helper', version: '1' });
      out.push({ error: r.result?.isError === true, text: r.result?.content?.[0]?.text || r.error?.message || '' });
    }
    window.partcraft.control.configure({ enabled: false });
    return out;
  });
  await page.waitForTimeout(500);
  ok(refused.length === 2 && refused.every((r) => r.error && /needs the export permission, which is not allowed/.test(r.text)) && !downloads.length, 'without the export permission saving is refused in words: ' + refused.map((r) => r.text).join(' | '));
  await shot('mw861-motion');
  ok(!problems.length, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (err) { await failed(err, 'zz-failure'); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
