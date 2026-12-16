#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-busy-pill-import.mjs — MW.867 with real add-on imports in /lab: Hide on the shell's busy card, the background pill, a second job,
 * Stop, the model turning (BimCraft), drawing on while a drawing is read (CadCraft), a STEP read hidden in PartCraft.
 *   node tools/shell-test/browser-busy-pill-import.mjs <big.rvt> <small.rvt> <part.stp> [shots-dir]        (APPS=bimcraft,cadcraft,partcraft)
 * Through tools/gpu-remote/run.sh --lab, give --with for addons/revit-reader, addons/steel-files and the three files.
 * The add-ons are installed from their own folders as unsigned packages (developer mode), as browser-revit-reader.mjs does.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const [BIG, SMALL, STEP, SHOTS] = process.argv.slice(2);
if (!STEP) { console.error('give a large .rvt, a second .rvt and a STEP file'); process.exit(2); }
const APPS = (process.env.APPS || 'bimcraft,cadcraft,partcraft').split(',');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const note = (m) => console.log('  ..   ' + m);

const walk = (d, pre = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name), pre + e.name + '/') : [pre + e.name]));
const pack = (id) => { const dir = path.join(REPO, 'addons', id); return { manifest: JSON.parse(fs.readFileSync(path.join(dir, 'addon.json'), 'utf8')), files: Object.fromEntries(walk(dir).map((p) => [p, fs.readFileSync(path.join(dir, p)).toString('base64')])) }; };

/** A STEP file with the data of one repeated n times (each copy its own entities), so the read takes long enough to hide. */
function biggerStep(src, n) {
  const text = fs.readFileSync(src, 'latin1');
  const a = text.indexOf('DATA;') + 5, b = text.lastIndexOf('ENDSEC;');
  const data = text.slice(a, b);
  const max = Math.max(...[...data.matchAll(/#(\d+)/g)].map((m) => +m[1]));
  let out = text.slice(0, a);
  for (let i = 0; i < n; i++) out += data.replace(/'(?:[^']|'')*'|#(\d+)/g, (m, id) => (id === undefined ? m : '#' + (+id + i * (max + 1))));
  return Buffer.from(out + text.slice(b), 'latin1');
}

const browser = await launch({ webgl: true });
async function open(app, addon) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-addons-dev', '1'); localStorage.setItem('cc-fit', 'never'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch { /* none */ } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
  // the lab page does not go network-idle under load: wait for the document, then for the app's own add-on loader
  const ready = async () => { await page.waitForFunction(() => !!window.ccAddons && !!document.getElementById('cc-addons-account'), null, { timeout: 90000 }); await page.waitForTimeout(2500); };
  await page.goto(`${BASE}/lab/${app}`, { waitUntil: 'load', timeout: 120000 });
  await ready();
  const p = pack(addon);
  const installed = await page.evaluate(async ([manifest, b64, app]) => {
    const files = {};
    for (const [n, v] of Object.entries(b64)) { const bin = atob(v); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); files[n] = /\.(js|json|md|txt)$/.test(n) || n === 'LICENSE' ? new TextDecoder().decode(u) : new Blob([u]); }
    const build = JSON.parse(document.getElementById('cc-addons-account').textContent).build;
    const mod = await import(new URL('addons.js', new URL(build, location.href)).href);
    const loader = new mod.AddonLoader({ app, apiVersion: '1.5', appName: app, packages: mod.packageStore(), fetchJson: async () => null });
    return loader.installPackage({ manifest, files, signature: null, source: 'test:busy-pill' });
  }, [p.manifest, p.files, app]);
  await page.reload({ waitUntil: 'load', timeout: 120000 });
  await ready();
  const active = await page.waitForFunction((id) => { try { return (window.ccAddons.list() || []).some((a) => a.id === id && a.state === 'active'); } catch { return false; } }, addon, { timeout: 70000 }).then(() => true, () => false);
  ok(installed && installed.ok && active, `${app}: ${addon} installed and active`);
  return { ctx, page, errors };
}

const pill = (page) => page.evaluate(() => { const b = document.querySelector('[data-shell-busy-pill]'); if (!b || b.hidden) return null; return { n: b.querySelector('[data-shell-busy-running]').textContent, title: b.querySelector('[data-shell-busy-newest]').textContent, amount: b.querySelector('[data-shell-busy-amount]').textContent }; });
const notes = (page) => page.evaluate(() => window.__zzNotes || []);
const watchNotes = (page) => page.evaluate(() => { window.__zzNotes = []; new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n.dataset?.shellBusyNote) window.__zzNotes.push(n.dataset.shellBusyNote + '|' + n.textContent); }).observe(document.body, { childList: true, subtree: true }); });
const gapStart = (page) => page.evaluate(() => { window.__zzGap = 0; let last = performance.now(); window.__zzTick = setInterval(() => { const n = performance.now(); window.__zzGap = Math.max(window.__zzGap, n - last); last = n; }, 100); });
const gapEnd = (page) => page.evaluate(() => { clearInterval(window.__zzTick); return Math.round(window.__zzGap); });
const hideBtn = '#shell-busy-stack [data-shell-busy-hide]:not([hidden])';
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }).catch(() => {}); };
const listRows = (page) => page.evaluate(() => [...document.querySelectorAll('[data-shell-busy-list]:not([hidden]) [data-shell-busy-row]')].map((r) => ({ title: r.querySelector('.shell-busy-title').textContent, stop: !r.querySelector('[data-shell-busy-stop]').hidden })));

async function bimcraft() {
  console.log('\nbimcraft');
  const { ctx, page, errors } = await open('bimcraft', 'revit-reader');
  await page.evaluate(() => document.querySelector('[data-new]')?.click());
  if (await page.waitForSelector('dialog.bc-new', { timeout: 5000 }).catch(() => null)) {
    await page.fill('[data-new-name]', 'Pill check'); await page.fill('[data-new-levels]', '2'); await page.click('[data-new-ok]');
    await page.waitForTimeout(3000);
  }
  await watchNotes(page);
  const discard = () => page.waitForSelector('dialog[open] button[value="discard"]', { timeout: 90000 }).then((b) => b.click()).catch(() => {});
  const t0 = Date.now();
  await page.setInputFiles('[data-file]', BIG);
  const hasHide = await page.waitForSelector(hideBtn, { timeout: 60000 }).then(() => true, () => false);
  ok(hasHide, 'the add-on import\'s card has Hide once it reads in its worker');
  await shot(page, 'bimcraft-card');
  await gapStart(page);
  await page.click(hideBtn);
  let p = await pill(page);
  ok(p && p.n === '1 running' && p.title.includes(path.basename(BIG)) && /\d/.test(p.amount), 'Hide: the pill shows 1 running, the file and the progress ' + JSON.stringify(p));
  // the model turns: drag on the 3D view and compare what it shows
  await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === '3D'); if (b) b.click(); });   // the plan view does not turn
  await page.waitForTimeout(1500);
  const canvas = await page.evaluate(() => { const c = [...document.querySelectorAll('canvas')].map((n) => ({ n, r: n.getBoundingClientRect() })).filter((x) => x.r.width > 200 && x.r.height > 200).sort((a, b) => b.r.width * b.r.height - a.r.width * a.r.height)[0]; return c ? { x: c.r.x, y: c.r.y, w: c.r.width, h: c.r.height, three: !!c.n.getContext('webgl2') } : null; });
  note('view canvas ' + JSON.stringify(canvas));
  const cx = canvas.x + canvas.w / 2, cy = canvas.y + canvas.h / 2;
  const clip = { x: cx - 200, y: cy - 150, width: 400, height: 300 };
  const before = await page.screenshot({ clip });
  await page.mouse.move(cx - 150, cy); await page.mouse.down(); await page.mouse.move(cx + 120, cy + 60, { steps: 12 }); await page.mouse.up();
  await page.waitForTimeout(500);
  const after = await page.screenshot({ clip });
  ok(!before.equals(after) && !!(await pill(page)), 'the model can be turned while the import runs (the view changed, the job still runs)');
  await shot(page, 'bimcraft-turned');
  // a second job
  await page.setInputFiles('[data-file]', SMALL);
  const second = await page.waitForSelector(hideBtn, { timeout: 60000 }).then(() => true, () => false);
  if (second) await page.click(hideBtn, { timeout: 8000 }).catch(async (e) => { note('Hide not clickable: ' + await page.evaluate(() => { const b = document.querySelector('#shell-busy-stack [data-shell-busy-hide]'); if (!b) return 'none'; const r = b.getBoundingClientRect(); const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return JSON.stringify({ r: [r.x, r.y, r.width, r.height], top: t && (t.id || t.className || t.tagName), vis: getComputedStyle(b).visibility, cards: document.querySelectorAll('#shell-busy-stack [data-shell-busy]').length }); })); await shot(page, 'bimcraft-nohide'); await page.click(hideBtn, { force: true }); });
  p = await pill(page);
  ok(second && p && p.n === '2 running' && p.title.includes(path.basename(SMALL)), 'a second import makes it 2 ' + JSON.stringify(p));
  await page.click('[data-shell-busy-pill]');
  let r = await listRows(page);
  ok(r.length === 2 && r.every((x) => x.stop), 'pressing the pill lists both with Stop ' + JSON.stringify(r));
  await shot(page, 'bimcraft-list');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  p = await pill(page);
  ok(p && p.n === '2 running', 'Esc closes the list and stops nothing');
  await page.click('[data-shell-busy-pill]');
  await page.locator('[data-shell-busy-row]').nth(1).locator('[data-shell-busy-stop]').click();
  await page.waitForTimeout(500);
  p = await pill(page);
  ok(p && p.n === '1 running' && (await notes(page)).some((n) => n.startsWith('stopped|')), 'Stop ends the second read; 1 still runs ' + JSON.stringify(await notes(page)));
  discard();
  const gone = await page.waitForFunction(() => document.querySelector('[data-shell-busy-pill]')?.hidden === true, null, { timeout: 300000 }).then(() => true, () => false);
  const worst = await gapEnd(page);
  ok(gone, 'when the last ends the pill goes (' + Math.round((Date.now() - t0) / 1000) + ' s)');
  ok((await notes(page)).some((n) => n.startsWith('done|')), 'a done note');
  const opened = await page.waitForFunction((n) => document.title.includes(n), path.basename(BIG), { timeout: 240000 }).then(() => true, () => false);
  ok(opened, 'the model then opens: ' + (await page.title()));
  note('longest page pause from Hide to the end of the read: ' + worst + ' ms');
  // a failed job still shows its message
  await page.waitForTimeout(3000);
  await page.setInputFiles('[data-file]', { name: 'broken.rvt', mimeType: 'application/octet-stream', buffer: Buffer.alloc(4096, 7) });
  const msg = await page.waitForFunction(() => { const s = document.querySelector('[data-status]')?.textContent || ''; return /Revit/i.test(s) && !/Reading/.test(s) ? s : null; }, null, { timeout: 60000 }).then((h) => h.jsonValue(), () => null);
  ok(!!msg && !(await pill(page)), 'a failed job still shows its message: ' + msg);
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await ctx.close();
}

async function cadcraft() {
  console.log('\ncadcraft');
  const { ctx, page, errors } = await open('cadcraft', 'revit-reader');
  await watchNotes(page);
  const typed = async (text) => { await page.fill('[data-cmd-input]', text); await page.press('[data-cmd-input]', 'Enter'); await page.waitForTimeout(250); };
  const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
  await typed('IMPORT');
  await (await chooser).setFiles(BIG);
  const hasHide = await page.waitForSelector(hideBtn, { timeout: 60000 }).then(() => true, () => false);
  ok(hasHide, 'IMPORT of a Revit file shows the card with Hide');
  await page.focus(hideBtn);
  await page.keyboard.press('Enter');
  let p = await pill(page);
  ok(p && p.n === '1 running' && p.title.includes(path.basename(BIG)) && await page.evaluate(() => document.activeElement?.hasAttribute('data-shell-busy-pill')), 'Hide by keyboard: the pill shows 1 running and takes the focus ' + JSON.stringify(p));
  await page.keyboard.press('Enter');
  ok((await listRows(page)).length === 1, 'Enter on the pill opens the list (the command line does not take the key)');
  await page.keyboard.press('Escape');
  await typed('CIRCLE'); await typed('0,0'); await typed('25');
  const drew = await page.evaluate(() => /CIRCLE/.test(document.body.textContent) && !!document.querySelector('[data-shell-busy-pill]:not([hidden])'));
  ok(drew, 'a CIRCLE is drawn while the file is still being read');
  await shot(page, 'cadcraft-pill');
  const done = await page.waitForFunction(() => document.querySelector('[data-shell-busy-pill]')?.hidden === true, null, { timeout: 300000 }).then(() => true, () => false);
  ok(done && (await notes(page)).some((n) => n.startsWith('done|')), 'the pill goes with a done note');
  const said = await page.waitForFunction(() => { const m = document.body.textContent.match(/Imported [\d,.]+ objects? from [^\n]{0,80}/); return m ? m[0] : null; }, null, { timeout: 60000 }).then((h) => h.jsonValue(), () => null);
  ok(!!said, 'the drawing gets the objects: ' + said);
  await shot(page, 'cadcraft-done');
  // Stop on a hidden read: nothing is added
  const again = page.waitForEvent('filechooser', { timeout: 30000 });
  await typed('IMPORT');
  await (await again).setFiles(BIG);
  await page.waitForSelector(hideBtn, { timeout: 60000 });
  await page.click(hideBtn);
  await page.click('[data-shell-busy-pill]');
  await page.click('[data-shell-busy-row] [data-shell-busy-stop]');
  await page.waitForTimeout(800);
  ok(!(await pill(page)) && (await notes(page)).some((n) => n.startsWith('stopped|')), 'Stop from the list ends the read and the pill goes');
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await ctx.close();
}

async function partcraft() {
  console.log('\npartcraft');
  const { ctx, page, errors } = await open('partcraft', 'steel-files');
  await watchNotes(page);
  const buffer = biggerStep(STEP, 4);
  note('STEP file of ' + (buffer.length / 1e6).toFixed(1) + ' MB');
  await page.setInputFiles('[data-file]', { name: 'many.stp', mimeType: 'model/step', buffer });
  const hasHide = await page.waitForSelector(hideBtn, { timeout: 60000 }).then(() => true, () => false);
  ok(hasHide, 'the STEP add-on read has Hide');
  if (hasHide) {
    await page.click(hideBtn);
    const p = await pill(page);
    ok(p && p.n === '1 running', 'Hide: the pill shows 1 running ' + JSON.stringify(p));
    ok(await page.evaluate(() => document.querySelector('[data-busy]').hidden), 'PartCraft\'s own "Reading…" cover goes too, so the view is free');
    await shot(page, 'partcraft-pill');
    const done = await page.waitForFunction(() => document.querySelector('[data-shell-busy-pill]')?.hidden === true, null, { timeout: 300000 }).then(() => true, () => false);
    ok(done && (await notes(page)).some((n) => n.startsWith('done|')), 'the pill goes with a done note');
    ok(await page.waitForSelector('[data-mesh-import]', { timeout: 120000 }).then(() => true, () => false), 'then the import box opens as before');
  }
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await ctx.close();
}

const RUN = { bimcraft, cadcraft, partcraft };
try {
  for (const app of APPS) {
    try { await RUN[app](); } catch (e) { fail++; console.log('  FAIL ' + app + ': ' + String(e.message || e).split('\n').slice(0, 4).join(' / ')); }
  }
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
