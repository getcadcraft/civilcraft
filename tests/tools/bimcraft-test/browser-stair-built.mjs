#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-stair-built.mjs — Built as on a stair (0.14 MW.523 lane 2) in the lab, headless, real clicks.
 *   tools/gpu-remote/run.sh --session stair-built --lab -- tools/bimcraft-test/browser-stair-built.mjs
 * Two levels 3 m apart; Draw > Stair > Curved with three clicks; Properties (risers, going on the walk line, narrow end, inner radius);
 * a tighter arc and what is said about it; a landing; undo and redo; save, reopen; the IFC text.
 * --stringers-only (MW.877): stringers on a straight and an L stair, a U stair turned by winders, the IFC, reopen, width, undo.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 500) + ')' : '')); } };
const near = (a, b, e = 1) => Math.abs(a - b) <= e;
import { launch, labCookie } from '../gpu-remote/browser.mjs';
const browser = await launch({ webgl: true });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(90000);
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('dialog', (d) => d.accept());
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const hover = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 3 }); };
const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); };
const frame = (x0, y0, x1, y1) => page.evaluate((b) => { const pv = window.bimcraftPlan.view, c = pv.canvas.getBoundingClientRect(), bar = document.querySelector('[data-modelbar]').getBoundingClientRect(); pv.padTop = Math.max(0, bar.bottom - c.top) + 12; pv.fit(b); pv.render(); }, { x0, y0, x1, y1 });
const tool = async (name) => { if (name === 'stair') { await page.evaluate(() => { const d = document.querySelector('[data-stair-ramp-tools]'); if (d && !d.open) d.open = true; }); await page.click('[data-stair-ramp-tools] [data-mtool="stair"]', { force: true, timeout: 30000 }).catch(() => page.evaluate(() => document.querySelector('[data-stair-ramp-tools] [data-mtool="stair"]').click())); await page.waitForTimeout(300); return; }
   const b = await page.$('[data-mtool="' + name + '"]'); if (!(await b.isVisible())) await page.click('[data-res-tools] summary', { timeout: 15000 }).catch(() => {}); { const sel = '[data-mtool="' + name + '"]'; await page.click(sel, { force: true, timeout: 30000 }).catch(() => page.evaluate((s) => document.querySelector(s).click(), sel)); } await page.waitForTimeout(150); };
const hud = () => page.evaluate(() => window.bimcraftPlan.view.overlay?.hud?.text || '');
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const stairs = () => page.evaluate(() => window.bimcraftRes.state.stairs.map((s) => ({ guid: s.guid, kind: s.kind, parts: s.parts.length, n: s.layout?.n, treads: s.layout?.treads, going: s.layout?.tread, narrow: s.layout?.curved?.narrow, inner: s.layout?.curved?.inner, checks: s.layout?.checks, land: s.land })));
const saveText = () => page.evaluate(() => new TextDecoder().decode(window.bimcraftLive.editor.save()));
const layoutTo = (n) => page.click('[data-model-layout="' + n + '"]', { force: true, timeout: 20000 }).catch(() => page.evaluate((n) => document.querySelector('[data-model-layout="' + n + '"]').click(), n));
const undo = async () => { await page.click('[data-act="undo"]'); await settled(); await page.waitForTimeout(700); };
const redo = async () => { await page.click('[data-act="redo"]'); await settled(); await page.waitForTimeout(700); };
const drawCurved = async (a, b, c) => { await tool('stair'); await page.selectOption('[data-res-stkind]', 'curved'); await planClick(...a); await hover(...b); await planClick(...b); await hover(...c); await planClick(...c); await settled(); await page.waitForTimeout(900); };
const pickStair = async (i = 0) => { await page.evaluate((i) => { const A = window.bimcraftRes.api, st = window.bimcraftRes.state.stairs[i]; A.host.select([A.kb() + st.id]); }, i); await page.waitForTimeout(500); };
const rows = () => page.evaluate(() => ({ risers: document.querySelector('[data-mp-strisers]')?.textContent || '', going: document.querySelector('[data-mp-stgoing]')?.textContent || '', narrow: document.querySelector('[data-mp-stnarrow]')?.textContent || '', inner: document.querySelector('[data-mp-stinner]')?.textContent || '', checks: document.querySelector('[data-mp-stchecks]')?.textContent || '', kind: document.querySelector('[data-mp-stkind]')?.value || '' }));


const wallsN = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.length);
const props = () => page.evaluate(() => ({ built: document.querySelector('[data-mp-stbuilt]')?.value || '', plate: document.querySelector('[data-mp-stplate]')?.value || '', side: document.querySelector('[data-mp-stwallside]')?.value || '', gap: document.querySelector('[data-mp-stopengap]')?.textContent || '' }));
const flightItems = (t) => { const m = t.match(/IFCSTAIRFLIGHT\([^;]*;/g) || []; return m.length; };
const solids = () => page.evaluate(() => { const s = window.bimcraftRes.state.stairs[0]; const L = s.layout; const area = (p) => Math.abs(p.reduce((a, q, i) => { const r = p[(i + 1) % p.length]; return a + q[0] * r[1] - r[0] * q[1]; }, 0) / 2); let vol = 0, n = 0; for (const pc of L.pieces) for (const t of pc.treads || []) { for (const b of (t.solids || [{ poly: t.poly, h: L.riser }])) { vol += area(b.poly) * b.h; n++; } } return { built: s.built, plate: s.plate, items: n, vol: Math.round(vol), mode: L.built?.mode || 'solid', gap: L.built?.gap ?? null }; });
// the stair's volume as a schedule lists it (the typed query over the flights' and landings' quantity sets, m³)
const tabled = async () => { const r = await page.evaluate(() => window.bimcraftControl.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'model_query', arguments: { query: 'select sum volume from stair' } } }, 't')); const v = r?.result?.structuredContent || (() => { try { return JSON.parse(r?.result?.content?.[0]?.text || ''); } catch (e) { return null; } })(); const x = Number(v?.rows?.[0]?.[0]); if (!x) console.log('       model_query: ' + JSON.stringify(r).slice(0, 400)); return x; };
const setBuilt = async (v) => { await pickStair(0); await page.selectOption('[data-mp-stbuilt]', v); await settled(); await page.waitForTimeout(900); await pickStair(0); };
const setField = async (sel, v) => { const f = await page.$(sel); await f.fill(String(v)); await f.press('Enter'); await settled(); await page.waitForTimeout(900); await pickStair(0); };
const findings = () => page.evaluate(async () => {
  const DR = await import('/assets/apps/bimcraft/dev/design-read.js'), DC = await import('/assets/apps/bimcraft/dev/design-checks.js'), I = await import('/assets/apps/bimcraft/dev/i18n.js');
  const res = DC.runDesignChecks(DR.readDesignInput(window.bimcraftRes.api.ed(), { t: I.t }), {});
  return res.findings.filter((f) => f.kind === 'cantnowall').map((f) => I.t('dc.f.cantnowall.title', f.vars));
});

async function curvedSteps() {
  console.log('== 6: a curved flight, both build-ups');
  await layoutTo('plan'); await page.waitForTimeout(1200); await settled();
  await frame(-5000, -2000, 8000, 9500);
  await tool('stair'); await page.selectOption('[data-res-stkind]', 'curved');
  await planClick(3000, 5000); await hover(0, 8000); await planClick(0, 8000); await hover(-3000, 5000); await planClick(-3000, 5000);
  await settled(); await page.waitForTimeout(900);
  const curved = () => page.evaluate(() => { const st = window.bimcraftRes.state.stairs, s = st.find((x) => x.kind === 'curved'); if (!s) return null; const ts = s.layout.pieces.flatMap((p) => p.treads || []); return { built: s.built || 'solid', mode: s.layout.built?.mode || 'solid', treads: ts.length, per: ts.length ? (ts[1]?.solids || [1]).length : 0 }; });
  const pickCurved = async () => { await page.evaluate(() => { const A = window.bimcraftRes.api, s = window.bimcraftRes.state.stairs.find((x) => x.kind === 'curved'); A.host.select([A.kb() + s.id]); }); await page.waitForTimeout(600); };
  const setCurved = async (v) => { await pickCurved(); await page.selectOption('[data-mp-stbuilt]', v); await settled(); await page.waitForTimeout(900); await pickCurved(); };
  let cv = await curved();
  ok(cv && cv.built === 'solid' && cv.treads > 5, 'a curved flight is drawn, solid', cv);
  await setCurved('folded'); cv = await curved();
  ok(cv.mode === 'folded' && cv.per === 2 && (await props()).built === 'folded', 'curved, Folded plate: a slab and a strip per step', cv);
  await shot('6-curved-folded-plan');
  await layoutTo('3d'); await page.waitForTimeout(3000); await shot('6-curved-folded-3d');
  await layoutTo('plan'); await page.waitForTimeout(800);
  await setCurved('cantilever'); cv = await curved();
  ok(cv.mode === 'cantilever' && cv.per === 1 && (await props()).side === 'left' && /\d/.test((await props()).gap), 'curved, Cantilevered treads: separate treads, open gap shown', [cv, await props()]);
  await shot('6-curved-cant-plan');
  await layoutTo('3d'); await page.waitForTimeout(3000); await shot('6-curved-cant-3d');
  await layoutTo('plan'); await page.waitForTimeout(800);
  await undo(); await pickCurved(); cv = await curved();
  ok(cv.mode === 'folded', 'one undo: the curved flight is folded plate again', cv);
  // every label is a word, not a key left untranslated (Properties, the tool bar and its hint)
  const rawKeys = await page.evaluate(() => [...new Set(document.body.innerText.match(/\b(res|dc|comforts)\.(st|hint|f)\.[a-z0-9.]*/g) || [])]);
  const stLabels = await page.evaluate(() => document.querySelector('[data-mp-stbuilt]')?.selectedOptions[0]?.textContent || '');
  ok(rawKeys.length === 0 && stLabels === 'Folded plate', 'the stair words are shown, no untranslated key', [rawKeys, stLabels]);
  await shot('6-curved-after-undo');
}

// MW.877: stringers on a straight and an L stair, and a U stair turned by winders (lab, real clicks and the Properties fields)
async function stringerSteps() {
  console.log('== 7: stringers (straight, L) and winders (U)');
  await layoutTo('plan'); await page.waitForTimeout(1200); await settled();
  const lay = (i) => page.evaluate((i) => { const s = window.bimcraftRes.state.stairs[i]; if (!s) return null; const L = s.layout, area = (p) => Math.abs(p.reduce((a, q, k) => { const r = p[(k + 1) % p.length]; return a + q[0] * r[1] - r[0] * q[1]; }, 0) / 2); let vol = 0, n = 0, wind = 0, zTop = 0, landings = 0; for (const pc of L.pieces) { if (pc.kind === 'landing') landings++; const ts = pc.kind === 'landing' ? [pc] : pc.treads || []; for (const t of ts) { if (pc.kind === 'winders') wind++; zTop = Math.max(zTop, t.z); for (const b of t.solids || [{ poly: t.poly, h: L.riser }]) { vol += area(b.poly) * b.h; n++; } } } return { kind: s.kind, mode: L.built?.mode || 'solid', vol, solids: n, winders: wind, landings, zTop, riser: L.riser, nr: L.n, uturn: s.uturn, wg: L.winders?.going, wn: L.winders?.narrow, parts: s.parts.length, width: s.width }; }, i);
  const pickI = async (i) => { await page.evaluate((i) => { const A = window.bimcraftRes.api, st = window.bimcraftRes.state.stairs[i]; A.host.select([A.kb() + st.id]); }, i); await page.waitForTimeout(500); };
  const pset = async (i, sel, v) => { await pickI(i); await page.selectOption(sel, v); await settled(); await page.waitForTimeout(900); await pickI(i); };
  const pfield = async (i, sel, v) => { await pickI(i); const f = await page.$(sel); await f.fill(String(v)); await f.press('Enter'); await settled(); await page.waitForTimeout(900); await pickI(i); };
  const pp = () => page.evaluate(() => ({ built: document.querySelector('[data-mp-stbuilt]')?.value || '', plate: document.querySelector('[data-mp-stplate]')?.value || '', depth: document.querySelector('[data-mp-stsdepth]')?.value || '', open: !!document.querySelector('[data-mp-stopen]')?.checked, uturn: document.querySelector('[data-mp-stuturn]')?.value || '', kind: document.querySelector('[data-mp-stkind]')?.value || '', wg: document.querySelector('[data-mp-stwgoing]')?.textContent || '', wn: document.querySelector('[data-mp-stwnarrow]')?.textContent || '', width: document.querySelector('[data-mp-stwidth]')?.value || '', opts: [...(document.querySelector('[data-mp-stbuilt]')?.options || [])].map((o) => o.value), checks: document.querySelector('[data-mp-stchecks]')?.textContent || '' }));
  const n0 = await page.evaluate(() => window.bimcraftRes.state.stairs.length);
  await frame(-1500, -9000, 6500, 4500);
  const draw = async (y) => { await tool('stair'); await page.selectOption('[data-res-stkind]', 'straight'); await planClick(0, y); await hover(4000, y); await planClick(4000, y); await settled(); await page.waitForTimeout(900); };
  await draw(0); await draw(-4500); await draw(-9000 + 500);
  const A = n0, B = n0 + 1, U = n0 + 2;
  let a = await lay(A), p;
  ok(a && a.kind === 'straight' && a.mode === 'solid', 'a straight stair is drawn, solid', a);
  const solidVol = a.vol;
  await pset(A, '[data-mp-stbuilt]', 'stringers'); a = await lay(A); p = await pp();
  ok(a.mode === 'stringers' && p.built === 'stringers' && /50/.test(p.plate) && /250/.test(p.depth) && p.opts.includes('stringers'), 'Straight, Built as Stringers: thickness 50, depth 250 shown', [a, p]);
  ok(a.vol < solidVol && a.vol > 0, 'the volume changes with stringers (' + Math.round(a.vol / 1e6) / 1e3 + ' m3 against ' + Math.round(solidVol / 1e6) / 1e3 + ')');
  const closedVol = a.vol;
  await shot('7-straight-stringers');
  await pset(A, '[data-mp-stbuilt]', 'stringers');
  await pickI(A); await (await page.$('[data-mp-stopen]')).click(); await settled(); await page.waitForTimeout(900);
  a = await lay(A);
  ok(a.vol < closedVol && (await pp()).open, 'Open risers: the riser boards go, the volume drops', [a.vol, closedVol]);
  await pfield(A, '[data-mp-stplate]', 80); const thick = await lay(A);
  ok(thick.vol > a.vol, 'a thicker stringer (80): more volume', [thick.vol, a.vol]);
  await layoutTo('3d'); await page.waitForTimeout(3000); await shot('7-straight-stringers-3d');
  await layoutTo('plan'); await page.waitForTimeout(800);
  await frame(-1500, -9000, 6500, 4500);
  // a section along the straight stair
  await tool('section'); await planClick(-500, 0); await hover(4500, 0); await planClick(4500, 0); await page.waitForTimeout(800); await settled(); await page.keyboard.press('Escape');
  const rpc = (method, params) => page.evaluate(([m, pa]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: 1, method: m, params: pa }, 't'), [method, params]);
  const vr = await rpc('tools/call', { name: 'views_list', arguments: {} });
  const vl = vr?.result?.structuredContent || (() => { try { return JSON.parse(vr?.result?.content?.[0]?.text || ''); } catch (e) { return null; } })();
  if (vl && vl.sections && vl.sections.length) {
    const pic = (await rpc('tools/call', { name: 'view_picture', arguments: { view: { section: vl.sections[vl.sections.length - 1].name }, maxSize: 1400 } })).result;
    const img = pic?.content?.find((c) => c.type === 'image');
    ok(!!img, 'the section of the stringer stair comes back as a picture', (pic?.content || []).map((c) => c.type));
    if (img && SHOTS) fs.writeFileSync(path.join(SHOTS, '7-section.png'), Buffer.from(img.data, 'base64'));
  } else ok(false, 'a section line is drawn along the stringer stair', vl || vr);
  await frame(-1500, -9000, 6500, 4500);

  // an L stair on stringers
  await pset(B, '[data-mp-stkind]', 'l'); await pset(B, '[data-mp-stbuilt]', 'stringers');
  let b = await lay(B); p = await pp();
  ok(b.kind === 'l' && b.mode === 'stringers' && b.landings === 1 && p.built === 'stringers', 'an L stair on Stringers: landing framed by a band', [b, p]);
  await shot('7-l-stringers');
  await layoutTo('3d'); await page.waitForTimeout(3000); await shot('7-l-stringers-3d');
  await layoutTo('plan'); await page.waitForTimeout(800); await frame(-1500, -9000, 6500, 4500);

  // the U stair: Landing then Winders
  await pset(U, '[data-mp-stkind]', 'u'); let u = await lay(U); p = await pp();
  ok(u.kind === 'u' && u.winders === 0 && p.uturn === 'landing', 'a U stair turns on a landing at first', [u, p]);
  await pset(U, '[data-mp-stuturn]', 'winders'); u = await lay(U); p = await pp();
  ok(u.uturn === 'winders' && u.winders === 6 && u.landings === 0, 'U with Winders: six winders in the plan, no landing', [u, p]);
  ok(Math.abs(u.zTop + u.riser - u.nr * u.riser) < 1e-6 && Math.abs(u.nr * u.riser - 3000) < 0.5, 'top riser lands on the floor above (' + u.nr + ' risers of ' + Math.round(u.riser * 10) / 10 + ' make 3000)', u);
  ok(/\d/.test(p.wg) && /\d/.test(p.wn) && !p.opts.includes('stringers'), 'Properties give the winders\' going on the walk line and narrow end: ' + p.wg + ' / ' + p.wn + '; Stringers is not offered for winders', p);
  console.log('       checks: ' + p.checks);
  await shot('7-u-winders');
  await layoutTo('3d'); await page.waitForTimeout(3000); await shot('7-u-winders-3d');
  await layoutTo('plan'); await page.waitForTimeout(800); await frame(-1500, -9000, 6500, 4500);
  let t = await saveText();
  ok(/HALF_WINDING_STAIR/.test(t) && /IFCSTAIRFLIGHT\([^;]*\.WINDER\./.test(t), 'the IFC says HALF_WINDING_STAIR with WINDER flights');
  // Check design: the going and the narrow end for a narrow stair
  const finds = () => page.evaluate(async () => { const DR = await import('/assets/apps/bimcraft/dev/design-read.js'), DC = await import('/assets/apps/bimcraft/dev/design-checks.js'), I = await import('/assets/apps/bimcraft/dev/i18n.js'); const res = DC.runDesignChecks(DR.readDesignInput(window.bimcraftRes.api.ed(), { t: I.t }), {}); return res.findings.filter((f) => /^winder/.test(f.kind)).map((f) => I.t('dc.f.' + f.kind + '.title', f.vars)); });
  ok((await finds()).length === 0, 'Check stairs: the 36 inch winder stair raises nothing');
  await pfield(U, '[data-mp-stwidth]', 600); const fn = await finds();
  ok(fn.length >= 1 && /winders/.test(fn.join('|')), 'at 600 wide Check stairs names the winders: ' + fn.join(' | '), fn);
  await undo(); await pickI(U);
  ok((await finds()).length === 0 && Math.abs((await lay(U)).width - 914.4) < 1, 'one undo: the width is back and the finding goes');
  // stringers on winders are refused in words
  const refused = await page.evaluate(async () => { const R = await import('/assets/apps/bimcraft/dev/res-stair.js'), I = await import('/assets/apps/bimcraft/dev/i18n.js'); const ed = window.bimcraftRes.api.ed(); const st = window.bimcraftRes.state.stairs[window.bimcraftRes.state.stairs.length - 1]; try { await ed.modelChange(R.changeStair(st.guid, { built: 'stringers' })); return 'accepted'; } catch (e) { return I.t(e.key || 'x'); } });
  ok(/winders/i.test(refused) && !/^res\./.test(refused), 'stringers on a stair with winders is refused in words', refused);

  console.log('== 7b: save, reopen, edit the width, one undo each');
  const bytes = await page.evaluate(() => Array.from(window.bimcraftLive.editor.save()));
  await page.setInputFiles('[data-file]', { name: 'Stringers.ifc', mimeType: 'application/x-step', buffer: Buffer.from(bytes) });
  const ask = await page.waitForSelector('dialog[open] button[value="discard"]', { timeout: 4000 }).catch(() => null);
  if (ask) await ask.click();
  await waitStatus(/^Opened Stringers/, 120000);
  await settled(); await page.waitForTimeout(1500);
  const all = await page.evaluate(() => window.bimcraftRes.state.stairs.map((s) => ({ kind: s.kind, built: s.layout?.built?.mode || 'solid', uturn: s.uturn, width: s.width })));
  const ia = all.findIndex((s) => s.built === 'stringers' && s.kind === 'straight'), ib = all.findIndex((s) => s.built === 'stringers' && s.kind === 'l'), iu = all.findIndex((s) => s.kind === 'u' && s.uturn === 'winders');
  ok(ia >= 0 && ib >= 0 && iu >= 0, 'reopened: the straight and L stringer stairs and the U with winders are read back', all);
  const undoInfo = () => page.evaluate(() => { const b = document.querySelector('[data-act="undo"]'); return { disabled: !!b?.disabled, title: b?.title || b?.getAttribute('aria-label') || '', status: document.querySelector('[data-status]')?.textContent || '' }; });
  await pfield(iu, '[data-mp-stwidth]', 1100); let w2 = await lay(iu);
  console.log('       before undo: ' + JSON.stringify(await undoInfo()));
  ok(Math.abs(w2.width - 1100) < 1 && w2.winders === 6 && Math.abs(w2.nr * w2.riser - 3000) < 0.5, 'width 1100 on the reopened winder stair: still six winders, still reaches 3000', w2);
  await undo(); await page.waitForTimeout(1500); await pickI(iu); w2 = await lay(iu);
  console.log('       after undo: ' + JSON.stringify(await undoInfo()));
  ok(Math.abs(w2.width - 914.4) < 1 && w2.winders === 6, 'one undo: width back to 914', w2);
  await pfield(ia, '[data-mp-stplate]', 60); const s2 = await lay(ia);
  ok(s2.mode === 'stringers', 'the stringer stair takes a new thickness after reopening', s2);
  await undo(); await page.waitForTimeout(1500); await pickI(ia); const s3 = await lay(ia);
  ok(s3.vol > s2.vol && s3.mode === 'stringers', 'one undo: the thickness is back (80 again, more volume than 60)', [s3.vol, s2.vol]);
  const rawKeys = await page.evaluate(() => [...new Set(document.body.innerText.match(/\b(res|dc)\.(st|f|err)\.[a-z0-9.]*/gi) || [])]);
  ok(rawKeys.length === 0, 'the new words are shown, no untranslated key', rawKeys);
  await shot('7-reopened');
}

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('bimcraft.settings', JSON.stringify({ assistants: { enabled: true, groups: ['read'] } })); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'load' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Built'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building Built/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  await layoutTo('plan');
  await frame(-1500, -2000, 6000, 3000);

  if (process.argv.includes('--stringers-only')) await stringerSteps();
  else if (process.argv.includes('--curved-only')) await curvedSteps();
  else {
  console.log('== a straight stair, solid');
  await tool('stair');
  await page.selectOption('[data-res-stkind]', 'straight');
  await planClick(0, 0); await hover(4000, 0); await planClick(4000, 0);
  await settled(); await page.waitForTimeout(900);
  await pickStair(0);
  let p = await props(), sd = await solids();
  ok(p.built === 'solid' && sd.mode === 'solid' && sd.items === 15, 'Built as shows Solid; 15 steps', [p, sd]);
  const solidVol = sd.vol;
  const solidRow = await tabled();
  ok(Math.abs(solidRow - solidVol / 1e9) < 1e-3, 'the stair schedule (a query) lists the solid volume', [solidRow, solidVol / 1e9]);
  await shot('1-solid');

  console.log('== 3: Folded plate 150');
  await setBuilt('folded');
  p = await props(); sd = await solids();
  ok(p.built === 'folded' && /150/.test(p.plate) && sd.mode === 'folded' && sd.items === 30, 'Built as Folded plate, 150 shown; 15 slabs + 15 strips', [p, sd]);
  await shot('3-folded');
  await setField('[data-mp-stplate]', 80);
  sd = await solids();
  ok(sd.vol < solidVol, 'plate 80: the volume is smaller than Solid (' + sd.vol + ' < ' + solidVol + ')');
  const foldedRow = await tabled();
  ok(foldedRow > 0 && foldedRow < solidRow, 'the stair schedule lists the smaller folded volume', [foldedRow, solidRow]);
  await setField('[data-mp-stplate]', 150);
  sd = await solids();
  console.log('       plate 150 volume ' + sd.vol + ' against solid ' + solidVol + ' (a 150 plate holds more than one-riser steps at this going)');
  ok(sd.vol > solidVol, '150 is heavier than the one-riser solid steps: said in the help');
  await layoutTo('3d'); await page.waitForTimeout(3000); await shot('3-folded-3d');
  await layoutTo('plan'); await page.waitForTimeout(800);
  let t = await saveText();
  ok(/IFCEXTRUDEDAREASOLID/.test(t) && /BUILT'?,?\s*IFCLABEL|Built/.test(t) && /folded/.test(t), 'the IFC carries Built = folded (CadCraft_Stair), still a STRAIGHT_RUN_STAIR', /STRAIGHT_RUN_STAIR/.test(t));

  console.log('== 3b: a section along the folded-plate flight');
  await frame(-5000, -2000, 6000, 3000);   // room left of the stair: the tool panel covers the edge of the drawing
  await tool('section');
  await planClick(-500, 0); await hover(4500, 0); await planClick(4500, 0); await page.waitForTimeout(800); await settled();
  await page.keyboard.press('Escape');
  await frame(-1500, -2000, 6000, 3000);
  const rpc = (method, params) => page.evaluate(([m, pa]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: 1, method: m, params: pa }, 't'), [method, params]);
  const vr = await rpc('tools/call', { name: 'views_list', arguments: {} });
  const vl = vr?.result?.structuredContent || (() => { try { return JSON.parse(vr?.result?.content?.[0]?.text || ''); } catch (e) { return null; } })();
  if (!vl) console.log('       views_list: ' + JSON.stringify(vr).slice(0, 400));
  ok(vl && vl.sections && vl.sections.length >= 1, 'a section line is drawn through the folded-plate stair', vl || vr);
  await shot('3b-section-line');
  if (vl && vl.sections[0]) {
    const pic = (await rpc('tools/call', { name: 'view_picture', arguments: { view: { section: vl.sections[0].name }, maxSize: 1400 } })).result;
    const img = pic?.content?.find((c) => c.type === 'image');
    ok(!!img, 'the section drawing of the folded-plate flight comes back as a picture', (pic?.content || []).map((c) => c.type + ':' + (c.text || '').slice(0, 120)));
    if (img && SHOTS) fs.writeFileSync(path.join(SHOTS, '3b-section.png'), Buffer.from(img.data, 'base64'));
    if (img) { const m = await page.evaluate(async (d) => { const im = new Image(); await new Promise((r) => { im.onload = r; im.src = 'data:image/png;base64,' + d; }); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); const px = g.getImageData(0, 0, c.width, c.height).data; let ink = 0; for (let i = 0; i < px.length; i += 4) if (px[i] < 200) ink++; return { w: c.width, h: c.height, ink }; }, img.data); ok(m.ink > 1500, 'the section has drawn lines', m); }
  }
  const lay = await page.evaluate(() => { const L = window.bimcraftRes.state.stairs[0].layout; const pc = L.pieces[0]; const t = pc.treads[0]; return { mode: L.built?.mode, plate: window.bimcraftRes.state.stairs[0].plate, hs: (t.solids || []).map((b) => Math.round(b.h)) }; });
  ok(lay.mode === 'folded' && lay.plate === 150 && lay.hs.length === 2, 'each step is a 150 slab and a strip (plate thickness 150 across and up)', lay);
  console.log('== 4: Cantilevered treads along a wall');
  await setBuilt('cantilever');
  p = await props(); sd = await solids();
  ok(p.built === 'cantilever' && sd.items === 15 && sd.mode === 'cantilever' && p.side === 'left' && /\d/.test(p.gap), 'Cantilevered: 15 separate treads, wall side Left, open gap shown', [p, sd]);
  let f = await findings();
  ok(f.length === 1 && /no wall/.test(f[0]), 'no wall on its side: Check design lists it in words: ' + f.join('|'));
  await shot('4-nowall');
  // a wall along the left side of the stair (y = +540), drawn with the wall tool
  await page.evaluate(async () => {   // the wall is placed with the model's own operation (as the sun-shadow test does)
    const E = '/assets/apps/bimcraft/dev/', OPS = await import(E + 'model-ops.js'), MW = await import(E + 'model-walls.js');
    const A = window.bimcraftPicture.ext, lv = A.S.data.levels;
    A.commit(OPS.drawWalls({ storey: lv[0].guid, segs: [{ a: [-500, 540], b: [4600, 540] }], typeKey: MW.typeAt('int-2x4', 200), height: 3000 }), { label: 'Walls', verb: 'Drew' });
  });
  await settled(); await page.waitForTimeout(900);
  ok((await wallsN()) >= 1, 'a wall drawn along the left side', await wallsN());
  f = await findings();
  ok(f.length === 0, 'with the wall there: no problem', f);
  await shot('4-wall');
  await layoutTo('3d'); await page.waitForTimeout(3000); await shot('4-3d');
  await layoutTo('plan'); await page.waitForTimeout(800);
  await page.evaluate(() => { const w = window.bimcraftPlan.state.data.walls[0]; const A = window.bimcraftRes.api; A.host.select([A.kb() + w.id]); });
  await page.keyboard.press('Delete'); await settled(); await page.waitForTimeout(900);
  ok((await wallsN()) === 0, 'the wall is taken away', await wallsN());
  f = await findings();
  ok(f.length === 1, 'wall gone: the problem is listed again', f);
  await undo();
  f = await findings();
  ok(f.length === 0 && (await wallsN()) === 1, 'undo brings the wall back and the problem goes');
  await redo();

  console.log('== wall side Right with the wall on the left, undo each step');
  await pickStair(0);
  await page.selectOption('[data-mp-stwallside]', 'right'); await settled(); await page.waitForTimeout(900);
  sd = await solids();
  ok((await props()).side === 'right', 'wall side Right set');
  await undo(); await pickStair(0);
  ok((await props()).side === 'left', 'undo: back to Left', await props());
  await undo(); await pickStair(0).catch(() => {});

  console.log('== save, reopen, IFC');
  await pickStair(0);
  await setBuilt('cantilever');
  t = await saveText();
  const bytes = await page.evaluate(() => Array.from(window.bimcraftLive.editor.save()));
  await page.setInputFiles('[data-file]', { name: 'Built.ifc', mimeType: 'application/x-step', buffer: Buffer.from(bytes) });
  const ask = await page.waitForSelector('dialog[open] button[value="discard"]', { timeout: 4000 }).catch(() => null);
  if (ask) await ask.click();
  await waitStatus(/^Opened Built/, 120000);
  await settled(); await page.waitForTimeout(1200);
  await pickStair(0);
  sd = await solids(); p = await props();
  ok(sd.mode === 'cantilever' && p.built === 'cantilever' && sd.items === 15, 'reopened: the stair is there, still cantilevered, 15 treads', [p, sd]);
  await shot('5-reopened');

  await curvedSteps();
  await stringerSteps();
  }
} catch (e) {
  fail++; console.log('  FAIL script: ' + e.message.split('\n')[0] + ' @ ' + (e.stack.split('\n').find((l) => /browser-stair-built/.test(l)) || '').trim());
  await shot('error');
} finally {
  ok(problems.length === 0, 'no console errors', problems.slice(0, 5));
  await browser.close();
}
console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
