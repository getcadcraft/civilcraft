#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-plant-steel.mjs (0.13 FX.745, lane plant-steel): Place > Plant steel in DetailCraft in headless Chromium at https://getcadcraft.com/lab/detailcraft. Run as root (like browser-stair-10.mjs:
 * `sudo -u www-data php tools/detailcraft-test/admin.php up|down`, the test admin is disabled again at the end), always as `flock /var/lock/cmp-browser.lock node ...`. Real clicks:
 *   Place > Plant steel > New pipe rack (4 bays, 2 tiers) > Place and connect it: the members are counted (44), tagged, connected by the autopilot (52 shear tabs, 10 base plates, 16 gussets),
 *   marked, one shop sheet per part mark, NC files exported; select a rack member > "Edit it" > bays 6 m to 5 m > Apply: same member ids, same connections, columns moved;
 *   hand-moving a generated member asks to detach it; a platform, a guard rail on it and a ladder on its edge: HR and LD marks, their shop and assembly sheets; undo takes a placing out in one step.
 * Fails on any console error or unexpected native dialog. Screenshots in tmp/shots/detail-plant.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('--out', path.join(REPO, 'tmp/shots/detail-plant'));
const ONLY = new Set((arg('--only', '') || '').split(',').filter(Boolean));
const run = (id) => !ONLY.size || ONLY.has(id);
fs.mkdirSync(OUT, { recursive: true });
const DL = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-plant-dl-'));

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/detailcraft-test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));

const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
// host.js opens files with the File System Access picker when there is one; headless runs drive the plain
// <input type=file> instead (Playwright's file chooser), as tools/partcraft-test/browser.mjs does
await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; });
// 0.7 WS.13: CC_WORKSPACE=docked|toolbox runs the suite with that workspace layout on (Settings › Global › Layout)
// (without it: classic, whatever a stored --state remembers)
await ctx.addInitScript((w) => { try { if (w) localStorage.setItem('cc-workspace', w); else localStorage.removeItem('cc-workspace'); } catch (e) { /* no storage: classic */ } }, process.env.CC_WORKSPACE || '');
// FX.314: the "I'm new here" offer (app-newhere.js) opens over a fresh profile and covers the Properties buttons; a person says No thanks once, the run does it up front
await ctx.addInitScript(() => { try { if (!localStorage.getItem('cc-newhere')) localStorage.setItem('cc-newhere', 'skipped'); } catch (e) { /* none */ } });
let page = await ctx.newPage();
// CC_WORKSPACE: after a load, wait until the layout is mounted (it starts once the app has drawn), as a person would see it
const wsSettled = (p) => { if (!process.env.CC_WORKSPACE) return; for (const m of ['goto', 'reload']) { const f = p[m].bind(p); p[m] = async (...a) => { const r = await f(...a); await p.waitForFunction(() => !document.querySelector('[data-detailcraft]') || document.querySelector('main')?.classList.contains('ws-on') || window.matchMedia('(max-width: 760px)').matches, null, { timeout: 30000 }).catch(() => {}); return r; }; }
  // the classic controls a layout hides (its view bar, its toolbar): the layout's own buttons click them (the registry), so do the same;
  // a control in a palette tab not shown (the left panel's own sections sit in the Model tab of the ribbon layout): that tab first
  const prep = async (sel) => {
    const h = typeof sel === 'string' ? await p.$(sel).catch(() => null) : null; if (!h) return false;
    return h.evaluate((e) => {
      const slot = e.closest('.ws-palette-scroll[hidden]');
      const name = slot && [...slot.attributes].map((a) => /^data-ws-(.+)-scroll$/.exec(a.name)?.[1]).find(Boolean);
      if (name) document.querySelector('[data-ws-lower="' + name + '"]')?.click();
      return !!e.closest('.ws-hide');
    }).catch(() => false);
  };
  const click = p.click.bind(p), choose = p.selectOption.bind(p), fill = p.fill.bind(p), check = p.check.bind(p);
  p.click = async (sel, o) => (await prep(sel) ? p.$eval(sel, (e) => e.click()) : click(sel, o));
  p.selectOption = async (sel, v, o) => (await prep(sel) ? p.$eval(sel, (e, x) => { e.value = x; e.dispatchEvent(new Event('change', { bubbles: true })); }, v) : choose(sel, v, o));
  p.fill = async (sel, v, o) => { await prep(sel); return fill(sel, v, o); };
  p.check = async (sel, o) => { await prep(sel); return check(sel, o); };
  // a hidden toolbar button focused and pressed with Enter (the classic keyboard path): the button is clicked, the Enter that follows dropped
  let clicked = false;
  const focus = p.focus.bind(p), press = p.keyboard.press.bind(p.keyboard);
  p.focus = async (sel, o) => { if (await prep(sel)) { clicked = true; return p.$eval(sel, (e) => e.click()); } return focus(sel, o); };
  p.keyboard.press = async (k, o) => { const skip = clicked && k === 'Enter'; clicked = false; return skip ? undefined : press(k, o); };
};
wsSettled(page);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
let wantDialog = null;   // a confirm the test expects: { accept }
page.on('dialog', (d) => { if (wantDialog) { wantDialog.msg = d.message(); wantDialog.hit = true; wantDialog.accept ? d.accept() : d.dismiss(); } else { problems.push('native dialog: ' + d.message()); d.dismiss(); } });

page.on('response', (r) => { if (r.status() === 429) console.log('  note 429 from ' + r.url().slice(0, 90)); });
const dc = (fn, a) => page.evaluate(fn, a);
const settle = () => page.waitForTimeout(150);
/** A toolbar action; one in a closed "More" menu opens it first, as a person would. */
async function act(a) {
  const b = page.locator('.dc-tools [data-act="' + a + '"]').first();
  // CC_WORKSPACE: a layout that hides the toolbar (the ribbon layout) runs the same command through the menu-style registry, the path
  // its ribbon takes (bin/test-app-workspaces.mjs checks the ribbon's buttons themselves)
  if (process.env.CC_WORKSPACE && !(await page.locator('.dc-tools').isVisible())) {
    await page.evaluate((x) => { const btn = document.querySelector('.dc-tools [data-act="' + x + '"]'); const c = window.ccInput.commands.find((k) => document.querySelector(k.sel) === btn); if (c) window.ccInput.run(c.id); else window.detailcraft.act(x); }, a);
    return;
  }
  if (!(await b.isVisible())) await page.locator('.dc-tools details:has([data-act="' + a + '"]) > summary').click();
  await b.click();
}
async function download(action) {
  const [d] = await Promise.all([page.waitForEvent('download'), action()]);
  const f = path.join(DL, d.suggestedFilename());
  await d.saveAs(f);
  return f;
}
async function canvasBox() { return page.locator('[data-canvas]').boundingBox(); }
/** Screen point (page px) of a model point. */
const frame = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));   // FX.314: the camera's matrices are refreshed by the frame; a point read before it is the old view (the page was a second behind on a loaded machine)
async function at(p) { await frame(); const s = await dc((pt) => window.detailcraft.nodeScreen(pt), p); const b = await canvasBox(); return { x: b.x + s.x, y: b.y + s.y }; }
async function clickModel(p) { const s = await at(p); await page.mouse.move(s.x, s.y); await settle(); await page.mouse.click(s.x, s.y); await settle(); }
/** A real drag from a to b (page px) in steps, with optional modifier held. */
async function drag(a, b, { shift = false, shot = null } = {}) {
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(a.x + (b.x - a.x) * i / 8, a.y + (b.y - a.y) * i / 8);
  await settle();
  if (shot) await page.screenshot({ path: path.join(OUT, shot) });
  await page.mouse.up();
  if (shift) await page.keyboard.up('Shift');
  await settle();
}
async function freshSample(view = '3d') {
  await page.evaluate(() => window.detailcraft?.model.markSaved()).catch(() => {});   // leaving with unsaved work asks (beforeunload)
  await page.goto(BASE + '/lab/detailcraft?space=paper', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.detailcraft && window.detailcraft.view, null, { timeout: 20000 });
  await dc(() => { localStorage.removeItem('detailcraft.clipboard'); localStorage.removeItem('detailcraft.settings'); });
  await act('sample');
  await page.waitForFunction(() => window.detailcraft.built.parts.length === 25);
  if (view !== '3d') await page.click('[data-view="' + view + '"]');
  await settle();
}
const sel = () => dc(() => window.detailcraft.selected.map((r) => r.kind + ':' + r.id));
const kinds = () => dc(() => { const d = window.detailcraft; const out = {}; for (const r of d.selected) { const k = r.kind === 'member' ? d.model.member(r.id).type : r.kind; out[k] = (out[k] || 0) + 1; } return out; });


const gen = () => dc(() => { const d = window.detailcraft, s = d.model.state; return { members: s.members.length, gen: s.members.filter((m) => m.gen).length, conns: s.connections.length, types: Object.fromEntries([...new Set(s.connections.map((c) => c.type))].map((t) => [t, s.connections.filter((c) => c.type === t).length])), plant: (s.plant || []).map((p) => p.id + ':' + p.kind), hard: d.built.problems.filter((q) => q.hard).map((q) => q.text), parts: d.built.parts.length, partMarks: d.marks.parts.length, asm: d.marks.assemblies.map((a) => a.mark) }; });
const fieldIn = (label) => page.locator('.dc-plant label:text-is("' + label + '") + input, .dc-plant label:text-is("' + label + '") + select').first();
async function setNum(label, v) { const i = fieldIn(label); await i.fill(String(v)); await i.press('Tab'); await settle(); }

try {
  await page.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', admin.email);
  await page.fill('input[name="password"]', admin.password);
  await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);
  await page.goto(BASE + '/lab/detailcraft?space=paper', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.detailcraft && window.detailcraft.view, null, { timeout: 30000 });
  await dc(() => { localStorage.removeItem('detailcraft.clipboard'); localStorage.removeItem('detailcraft.settings'); });
  ok(page.url().includes('/lab/detailcraft'), 'lab page opens for staff', page.url());
  ok((await gen()).members === 0, 'an empty model to start');

  // ---- the rack ----
  await act('plant');
  await page.waitForSelector('[data-plant][open]');
  ok(await page.locator('[data-plant-new]').count() === 4 && await page.locator('[data-plant-list]').count() === 1, 'Plant steel opens on its list with four New buttons');
  await page.locator('[data-plant-new="rack"]').click();
  await settle();
  ok(await page.locator('[data-plant-bays]').inputValue() === '6000 6000 6000 6000', 'a new rack: 4 bays of 6000');
  const outs = await page.locator('[data-plant-out]').allTextContents();
  const outText = await page.locator('.dc-plant-out').innerText();
  ok(/Members\s*44/.test(outText), 'the dialog counts 44 members: ' + outText.replace(/\s+/g, ' ').slice(0, 80));
  ok(await page.locator('.dc-plant-svg line').count() === 44, 'the preview draws 44 lines');
  ok(await page.locator('[data-plant-msgs] .is-ok').count() === 1, 'no problems for the default rack');
  await page.screenshot({ path: path.join(OUT, 'rack-dialog.png') });
  // pipe loads: 5 kN per metre on tier 1 become a case 'Piping' of udl loads on the five tier beams
  await page.locator('[data-plant-tier="0"] input').nth(1).fill('5');
  await page.locator('[data-plant-tier="0"] input').nth(1).press('Tab');
  await settle();
  await page.locator('[data-plant-connect]').click();
  await page.waitForSelector('[data-plant]', { state: 'detached' });
  await settle();
  let g = await gen();
  ok(g.members === 44 && g.gen === 44, 'Place and connect it: 44 members, all tagged as the rack\'s', JSON.stringify(g));
  ok(g.types.sheartab === 52 && g.types.baseplate === 10 && g.types.gusset === 16 && !g.types.splice, 'the autopilot made 52 shear tabs, 10 base plates and 16 gussets, no splices: ' + JSON.stringify(g.types));
  ok(g.plant.length === 1 && /^w\d+:rack$/.test(g.plant[0]), 'one plant record: ' + g.plant[0]);
  ok(g.hard.length === 0, 'no hard problems', JSON.stringify(g.hard.slice(0, 3)));
  const piping = await dc(() => { const a = window.detailcraft.model.state.analysis; const c = a && a.cases.find((x) => x.id === 'Piping'); return c ? { kind: c.kind, n: c.loads.length, w: [...new Set(c.loads.map((l) => l.w))].join(), dir: [...new Set(c.loads.map((l) => l.dir))].join(), inCombo: a.combos.every((cb) => cb.factors.some((f) => f.case === 'Piping')) } : null; });
  ok(piping && piping.kind === 'dead' && piping.n === 5 && piping.w === '-5' && piping.dir === 'Z' && piping.inCombo, 'tier 1 at 5 kN/m: case Piping (dead), 5 udl loads of -5 N/mm down, in the combination: ' + JSON.stringify(piping));
  const probs = await dc(() => (window.ccProblems ? window.ccProblems.store.list().map((p) => p.severity + ' ' + (p.text || p.code)) : []));
  console.log('  problems:', JSON.stringify(probs).slice(0, 400));
  ok(g.partMarks >= 8, 'marked: ' + g.partMarks + ' part marks, ' + g.asm.length + ' assembly marks');
  const rackId = g.plant[0].split(':')[0];
  const ids0 = await dc(() => Object.fromEntries(window.detailcraft.model.state.members.map((m) => [m.gen, m.id])));
  await page.click('[data-act="fit"]');
  await page.screenshot({ path: path.join(OUT, 'rack-placed.png') });

  // one shop sheet per part mark
  await act('shop');
  await page.waitForSelector('[data-shop][open]');
  await settle();
  const nSheets = await page.locator('[data-shop-sheet] option').count();
  const refused = await dc(() => window.detailcraft.marks.parts.filter((r) => { const p = window.detailcraft.built.byId.get(r.ids[0]); return !['I', 'C', 'L', 'RHS', 'CHS', 'PL'].includes(p.profile.kind); }).length);
  ok(nSheets + refused === g.partMarks, 'shop sheets: ' + nSheets + ' (+ ' + refused + ' not drawn) for ' + g.partMarks + ' part marks');
  const opts = await page.$$eval('[data-shop-sheet] option', (o) => o.map((x) => x.textContent));
  ok(opts.some((t) => /^c1 — HEA200/.test(t)) && opts.some((t) => /^b1 — /.test(t)), 'a sheet for the column mark c1 and the beam mark b1: ' + opts.slice(0, 4).join(' | '));
  await page.selectOption('[data-shop-sheet]', { index: 0 });
  await settle();
  const ink = await dc(() => { const c = document.querySelector('[data-shop-canvas]'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let k = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 100) k++; return k; });
  ok(ink > 1500, 'the first mark\'s shop sheet is drawn (' + ink + ' inked px)');
  await page.screenshot({ path: path.join(OUT, 'rack-shop-c1.png') });
  await page.keyboard.press('Escape'); await settle();

  // NC export of the rack parts
  const nc = await download(() => act('nc'));
  const listing = execFileSync('unzip', ['-l', nc], { encoding: 'utf8' });
  const ncFiles = (listing.match(/\.nc1/gi) || []).length;
  ok(ncFiles >= 8, 'NC export: ' + ncFiles + ' NC1 files in ' + path.basename(nc));

  // ---- edit the rack: 6 m -> 5 m keeps ids and connections ----
  await dc(() => { const d = window.detailcraft; const m = d.model.state.members.find((x) => /:C-3-A$/.test(x.gen)); d.setSelection([{ kind: 'member', id: m.id }]); });
  await settle();
  ok(await page.locator('[data-plant-part]').count() === 1 && /Part of pipe rack w\d+/.test(await page.locator('[data-plant-part]').innerText()), 'a rack member\'s Properties say it is part of the rack');
  await page.locator('[data-plant-edit-rack]').click();
  await page.waitForSelector('[data-plant][open] [data-plant-bays]');
  await page.locator('[data-plant-bays]').fill('5000 5000 5000 5000');
  await page.locator('[data-plant-bays]').press('Tab');
  await settle();
  await page.locator('[data-plant-apply]').click();
  await page.waitForSelector('[data-plant]', { state: 'detached' });
  await settle();
  const g2 = await gen();
  const ids1 = await dc(() => Object.fromEntries(window.detailcraft.model.state.members.map((m) => [m.gen, m.id])));
  const same = Object.keys(ids0).every((k) => ids1[k] === ids0[k]) && Object.keys(ids0).length === Object.keys(ids1).length;
  ok(g2.members === 44 && g2.conns === g.conns && same, 'bays 6 m to 5 m: 44 members with the same ids, ' + g2.conns + ' connections kept (was ' + g.conns + ')');
  const x3 = await dc(() => window.detailcraft.model.state.members.find((x) => /:C-3-A$/.test(x.gen)).start[0]);
  ok(Math.abs(x3 - 10000) < 1e-6, 'column 3 now stands at 10000 mm: ' + x3);
  ok((await gen()).hard.length === 0, 'no hard problems after the edit');
  ok(/Changed pipe rack/i.test(await page.textContent('[data-status]')), 'status line: ' + (await page.textContent('[data-status]')).slice(0, 60));

  // a hand edit of a generated member asks to detach it
  await dc(() => { const d = window.detailcraft; const m = d.model.state.members.find((x) => /:B-T1-2$/.test(x.gen)); d.setSelection([{ kind: 'member', id: m.id }]); });
  await settle();
  wantDialog = { accept: false };
  await page.locator('label:text-is("Profile") + select').selectOption('IPE330');
  await settle();
  ok(wantDialog.hit && /Detach this member from its rack/.test(wantDialog.msg), 'changing the section of a rack member asks "Detach this member from its rack?"');
  ok(await dc(() => window.detailcraft.model.state.members.filter((m) => m.gen).length) === 44, 'declined: still part of the rack');
  wantDialog = { accept: true };
  await page.locator('label:text-is("Profile") + select').selectOption('IPE330');
  await settle();
  wantDialog = null;
  const dm = await dc(() => { const s = window.detailcraft.model.state; return { gen: s.members.filter((m) => m.gen).length, det: s.plant[0].detached, ipe330: s.members.filter((m) => m.profile === 'IPE330').length }; });
  ok(dm.gen === 43 && dm.det && dm.det[0] === 'B-T1-2' && dm.ipe330 === 1, 'accepted: the beam is detached and changed: ' + JSON.stringify(dm));
  await dc(() => window.detailcraft.model.undo()); await settle();

  // undo takes the whole placing out in one step
  const before = await gen();
  await dc(() => { const d = window.detailcraft; d.model.undo(); d.model.undo(); });   // the edit, then place and connect (one step, with the autopilot)
  const afterUndo = await gen();
  ok(afterUndo.members === 0 && afterUndo.conns === 0 && afterUndo.plant.length === 0, 'two undos (the edit, the placing with its connections): nothing left');
  await dc(() => { const d = window.detailcraft; d.model.redo(); d.model.redo(); });
  const afterRedo = await gen();
  ok(afterRedo.members === before.members && afterRedo.conns === before.conns, 'redo brings it all back');

  // ---- platform, guard, ladder ----
  await act('plant');
  await page.waitForSelector('[data-plant][open]');
  await page.locator('[data-plant-new="platform"]').click();
  await settle();
  await setNum('Start y (mm)', 20000);
  ok(/Members\s*11/.test(await page.locator('.dc-plant-out').innerText()), 'a platform of 2 by 1 cells: 11 members');
  await page.locator('[data-plant-apply]').click();
  await page.waitForSelector('[data-plant]', { state: 'detached' });
  await settle();
  const pid = (await gen()).plant.find((p) => /platform/.test(p)).split(':')[0];
  await act('plant');
  await page.waitForSelector('[data-plant][open]');
  await page.locator('[data-plant-new="guard"]').click();
  await settle();
  ok(await fieldIn('On platform').inputValue() === pid, 'the guard offers the platform ' + pid);
  ok(/Parts \(rails, rungs, deck\)\s*28/.test(await page.locator('.dc-plant-out').innerText()), 'a guard round the whole platform: 28 parts');
  ok(await page.locator('[data-plant-rule]').count() === 1, 'the rule sources are listed');
  await page.locator('[data-plant-rule] > summary').click();
  ok(/1910\.29\(b\)\(1\)/.test(await page.locator('[data-plant-rule]').innerText()) && /read in the regulation/.test(await page.locator('[data-plant-rule]').innerText()), 'OSHA 1910.29(b)(1) is cited, read in the regulation');
  await fieldIn('Rule set').selectOption('iso-14122');
  await settle();
  ok(/not read: unverified/.test(await page.locator('[data-plant-rule]').innerText()), 'the ISO 14122 set shows as unverified');
  await fieldIn('Rule set').selectOption('us-osha-1910');
  await settle();
  await page.screenshot({ path: path.join(OUT, 'guard-dialog.png') });
  await page.locator('[data-plant-apply]').click();
  await page.waitForSelector('[data-plant]', { state: 'detached' });
  await settle();
  await act('plant');
  await page.waitForSelector('[data-plant][open]');
  await page.locator('[data-plant-new="ladder"]').click();
  await settle();
  ok(await fieldIn('On platform').inputValue() === pid, 'the ladder offers the platform ' + pid);
  await setNum('Bottom z (mm)', 0);
  ok(/Rungs\s*10 at 300\.6 mm/.test(await page.locator('.dc-plant-out').innerText()), 'ladder: 10 rungs at 300.6 mm for the 3006 mm from the floor to the deck');
  await page.locator('[data-plant-apply]').click();
  await page.waitForSelector('[data-plant]', { state: 'detached' });
  await settle();
  g = await gen();
  const hr = g.asm.filter((a) => /^HR\d+$/.test(a)), ld = g.asm.filter((a) => /^LD\d+$/.test(a));
  ok(hr.length >= 2 && ld.length === 1, 'assembly marks: ' + hr.join(',') + ' (guard runs) and ' + ld.join(','));
  ok(g.hard.length === 0, 'no hard problems with the platform, guard and ladder', JSON.stringify(g.hard.slice(0, 3)));
  await dc(() => { window.detailcraft.view.fit?.(); });
  await page.screenshot({ path: path.join(OUT, 'platform-guard-ladder.png') });
  // the ladder opened its gap in the guard: the south edge has two runs
  const rails = await dc(() => window.detailcraft.built.parts.filter((p) => /\.g1s\d+rail$/.test(p.id)).map((p) => p.id));
  ok(rails.length === 2, 'the ladder opened a gap in the guard (two runs on edge 1): ' + rails.join(','));

  // shop sheets for hr and ld marks, assembly sheets HR and LD in Drawings
  await act('shop');
  await page.waitForSelector('[data-shop][open]');
  const opts2 = await page.$$eval('[data-shop-sheet] option', (o) => o.map((x) => x.textContent));
  ok(opts2.some((t) => /^hr1 — /.test(t)) && opts2.some((t) => /^ld1 — /.test(t)), 'shop sheets for hr1 and ld1');
  await page.selectOption('[data-shop-sheet]', { label: opts2.find((t) => /^hr1 — /.test(t)) });
  await settle();
  await page.screenshot({ path: path.join(OUT, 'shop-hr1.png') });
  await page.keyboard.press('Escape'); await settle();
  await act('drawings');
  await page.waitForSelector('[data-dwg][open]');
  await settle();
  const dopts = await page.$$eval('[data-dwg-sheet] option', (o) => o.map((x) => x.textContent));
  ok(dopts.some((t) => /^A-HR\d/.test(t)) && dopts.some((t) => /^A-LD\d/.test(t)), 'Drawings lists an assembly sheet per HR and LD mark: ' + dopts.filter((t) => /HR|LD/.test(t)).slice(0, 4).join(' | '));
  await page.selectOption('[data-dwg-sheet]', { label: dopts.find((t) => /^A-HR1/.test(t)) });
  await settle();
  const ink2 = await dc(() => { const c = document.querySelector('[data-dwg-canvas]'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let k = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 100) k++; return k; });
  ok(ink2 > 1500, 'the HR1 assembly sheet is drawn (' + ink2 + ' inked px)');
  await page.screenshot({ path: path.join(OUT, 'assembly-hr1.png') });
  await page.keyboard.press('Escape'); await settle();

  // list: Edit and Delete
  await act('plant');
  await page.waitForSelector('[data-plant][open]');
  ok(await page.locator('[data-plant-row]').count() === 4, 'the list shows the four records');
  await page.locator('[data-plant-delete="' + pid + '"]').click();
  await settle();
  const gd = await gen();
  ok(!gd.plant.some((p) => p.startsWith(pid + ':')), 'Delete takes the platform and its members out');
  await page.keyboard.press('Escape'); await settle();
} catch (e) {
  fail++; console.log('  FAIL exception: ' + (e.stack || e));
  await page.screenshot({ path: path.join(OUT, 'failure.png') }).catch(() => {});
} finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down'], { encoding: 'utf8' }); } catch (e) { /* already down */ }
}
for (const p of problems) { fail++; console.log('  FAIL ' + p); }
console.log(`browser-plant-steel: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
