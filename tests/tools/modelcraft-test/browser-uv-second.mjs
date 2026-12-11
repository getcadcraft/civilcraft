#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-uv-second.mjs — the second UV set for baked light (MW.141) in a real page, headless Chromium at /lab/modelcraft:
 * a box-projected cube, a mesh with no UVs, margins, an island moved over another, Remove and undo, glTF and FBX out and
 * back in, save and open again.
 *   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-uv-second.mjs [--out <dir>] [--keep-admin]
 * Run as root: ModelCraft's test admin (`sudo -u www-data php tools/modelcraft-test/admin.php up|down`). Fails on any console error.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/uv-second')));
const STATE = path.join(REPO, 'tmp/uv-second-browser-state.json');
const KEEP_ADMIN = process.argv.includes('--keep-admin');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const problems = [];
try {
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: 'en-US', acceptDownloads: true });
  const lp = await ctx.newPage();
  await lp.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await lp.fill('input[name="email"]', admin.email);
  await lp.fill('input[name="password"]', admin.password);
  await Promise.all([lp.waitForNavigation(), lp.click('form button[type="submit"]')]);
  await lp.close();

  const open = async () => {
    const page = await ctx.newPage();
    // the library's own sign-in is rate-limited when a test opens many pages: not this feature's
    page.on('console', (m) => { if (m.type() === 'error' && !m.location().url.endsWith('/api/library/connect-auto')) problems.push('console: ' + m.text()); });
    page.on('response', (r) => { if (r.status() >= 400) console.log('  http ' + r.status() + ' ' + r.url().slice(0, 120)); });
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => !!window.modelcraft);
    await page.evaluate(() => { const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; });
    // the first-visit cards would cover the view in the screenshots
    await page.waitForTimeout(600);
    await page.addStyleTag({ content: '[class*="guide"]:not(body):not(html), [class*="tour"]:not(body):not(html) { display: none !important; }' });
    return page;
  };
  let page = await open();

  const wait = (ms = 350) => page.waitForTimeout(ms);
  const addCube = async () => {
    await page.evaluate(() => { const mc = window.modelcraft; if (mc.workspace !== 'model') mc.host.setWorkspace('model'); mc.model.change('clear', (m) => { m.root.insts.clear(); m.root.edges.clear(); m.root.faces.clear(); m.purge(); }); mc.host.setSel([]); mc.host.changed(); });
    await page.selectOption('[data-workspace]', 'mesh'); await wait();
    await page.click('[data-mesh-add="cube"]'); await wait();
    await page.selectOption('[data-workspace]', 'uv'); await wait(600);
  };
  /** What the edited mesh holds. */
  const info = () => page.evaluate(() => {
    const m = window.modelcraft.tools.tool.mesh, txt = (n) => { const a = m.attrArray(n); return a ? Array.from(a.slice(0, m.nh * 2)).join(',') : null; };
    const gaps = () => {
      const a = m.attrArray('uv.1'); if (!a) return null;
      const boxes = [];
      for (let f = 0; f < m.nf; f++) { if (m.faceDead(f)) continue; const b = [9, 9, -9, -9]; for (const h of m.faceCorners(f, [])) { b[0] = Math.min(b[0], a[h * 2]); b[1] = Math.min(b[1], a[h * 2 + 1]); b[2] = Math.max(b[2], a[h * 2]); b[3] = Math.max(b[3], a[h * 2 + 1]); } boxes.push(b); }
      let between = 9, edge = 9;
      boxes.forEach((p, i) => { edge = Math.min(edge, p[0], p[1], 1 - p[2], 1 - p[3]); for (const q of boxes.slice(i + 1)) between = Math.min(between, Math.max(q[0] - p[2], p[0] - q[2], q[1] - p[3], p[1] - q[3])); });
      return { between, edge };
    };
    const one = document.querySelector('[data-uv-set="1"]'), two = document.querySelector('[data-uv-set="2"]');
    return { first: txt('uv'), second: txt('uv.1'), gaps: gaps(), status: document.querySelector('[data-uv2-status]')?.textContent,
      islands: document.querySelector('[data-uv-info="islands"]')?.textContent, set1: one?.getAttribute('aria-pressed'), set2: two?.getAttribute('aria-pressed'), set2off: two?.disabled };
  });
  const press = async (name) => { await page.click(`[data-uv2="${name}"]`); await wait(); };
  const margin = async (px) => { await page.fill('#mc-uv2-margin', String(px)); await page.press('#mc-uv2-margin', 'Enter'); await page.locator('#mc-uv2-margin').blur(); await wait(150); };

  // 1. a cube with all six faces on the same square
  await addCube();
  await page.click('[data-cmd="uv-project-box"]'); await wait();
  let s = await info();
  ok(s.set2off === true && s.set1 === 'true' && s.status === 'This mesh has no second set.', '1. before: set 2 is off, the panel says there is no second set');
  const first = s.first;
  await page.selectOption('#mc-uv2-size', '1024'); await margin(4);
  await press('make');
  s = await info();
  ok(s.set2 === 'true' && s.islands === '6' && /^Set 2: used \d+ %, no overlaps\.$/.test(s.status), `1. Make: set 2 shown, ${s.islands} islands, "${s.status}"`);
  ok(s.first === first, '1. set 1 is unchanged');
  ok(s.gaps.between >= 4 / 1024 && s.gaps.edge >= 4 / 1024 - 1e-6, `1. margin 4: ${(s.gaps.between * 1024).toFixed(2)} px between islands`);
  await press('check');
  const said = await page.evaluate(() => document.body.innerText.includes('Checked. Set 2: used'));
  ok(said, '1. Check says what it found');
  await page.screenshot({ path: path.join(OUT, '01-made.png') });
  await page.click('[data-cmd="uv-checker"]'); await wait(900);
  ok(await page.evaluate(() => window.modelcraft.view.uvPreview?.layer === 'uv.1'), '1. Checker shows the set being edited (set 2)');
  await page.screenshot({ path: path.join(OUT, '02-checker-set2.png') });
  await page.click('[data-cmd="uv-checker"]'); await wait();
  await page.click('[data-uv-set="1"]'); await wait();
  s = await info();
  ok(s.set1 === 'true' && s.islands !== null, '1. Set 1 shows the stacked layout again (' + s.islands + ' islands)');
  await page.screenshot({ path: path.join(OUT, '03-set1.png') });
  await page.click('[data-uv-set="2"]'); await wait();

  // 3. margin 16
  const g4 = (await info()).gaps;
  await margin(16); await press('make');
  s = await info();
  ok(s.gaps.between >= 16 / 1024 && s.gaps.between > g4.between, `3. margin 16: ${(s.gaps.between * 1024).toFixed(2)} px between islands (was ${(g4.between * 1024).toFixed(2)})`);
  await page.screenshot({ path: path.join(OUT, '04-margin16.png') });
  await margin(4); await press('make');

  // 4. drag one island over another in the editor, then Check
  const spot = (f) => page.evaluate((f) => {
    const mc = window.modelcraft, m = mc.tools.tool.mesh, a = m.attrArray('uv.1'), cv = document.querySelector('[data-uv-editor] canvas'), r = cv.getBoundingClientRect(), v = cv.uvView;
    let u = 0, w = 0; const cs = m.faceCorners(f, []); for (const h of cs) { u += a[h * 2] / cs.length; w += a[h * 2 + 1] / cs.length; }
    return [r.x + v.ox + u * v.z, r.y + v.oy - w * v.z];
  }, f);
  const a = await spot(0), b = await spot(1);
  await page.mouse.click(a[0], a[1]); await wait();
  await page.mouse.move(a[0], a[1]); await page.mouse.down(); await page.mouse.move(b[0] + 1, b[1] + 1, { steps: 6 }); await page.mouse.up(); await wait(600);
  await press('check');
  s = await info();
  ok(/overlaps: 1\./.test(s.status), `4. an island dragged over another: "${s.status}"`);
  ok(s.first === first, '4. the drag moved set 2 only');
  await page.screenshot({ path: path.join(OUT, '05-one-overlap.png') });
  await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await wait(500);
  s = await info();
  ok(/no overlaps/.test(s.status), '4. undo: no overlaps again');

  // 5. Remove, undo
  const made = s.second;
  await press('remove');
  s = await info();
  ok(s.second === null && s.first === first && s.set1 === 'true' && s.set2off === true, '5. Remove: set 2 gone, set 1 untouched, set 1 shown');
  await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await wait(500);
  s = await info();
  ok(s.second === made && s.set2off === false, '5. Undo brings set 2 back');

  // 6. out to .glb and .fbx, into an empty model
  const corners = () => page.evaluate(() => {
    const out = [];
    window.modelcraft.model.walkShown((d, w) => {
      const m = d.mesh; if (!m) return;
      const a = m.attrArray('uv'), b = m.attrArray('uv.1');
      for (const h of m.triangulate().tri) { const v = m.hV[h] * 3, p = [m.P[v], m.P[v + 1], m.P[v + 2]]; const q = [0, 1, 2].map((k) => w[k] * p[0] + w[4 + k] * p[1] + w[8 + k] * p[2] + w[12 + k]); out.push([...q, a ? a[h * 2] : -1, a ? a[h * 2 + 1] : -1, b ? b[h * 2] : -1, b ? b[h * 2 + 1] : -1].map((x) => (Math.round(x * 1e4) / 1e4 + 0).toFixed(4)).join(',')); }
    });
    return out.sort().join(';');
  });
  await page.selectOption('[data-workspace]', 'model'); await wait();
  const want = await corners();
  const saved = await page.evaluate(() => JSON.stringify(window.modelcraft.file()));
  const files = [];
  for (const kind of ['glb', 'fbx']) {
    await page.click('[data-export-menu] > summary');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click(`[data-export="${kind}"]`)]);
    const f = path.join(OUT, 'uv-second.' + kind);
    await dl.saveAs(f); files.push([kind, f]);
    await wait(600);
  }
  for (const [kind, f] of files) {
    await page.evaluate(() => { window.modelcraft.model.dirty = false; });
    await page.close(); page = await open();
    await page.evaluate(() => { const mc = window.modelcraft; mc.model.change('clear', (m) => { m.root.insts.clear(); m.root.edges.clear(); m.root.faces.clear(); m.purge(); }); mc.host.changed(); });
    await page.setInputFiles('[data-file-import]', f);
    await page.waitForFunction(() => [...window.modelcraft.model.defs.values()].some((d) => d.mesh), null, { timeout: 30000 });
    await wait(700);
    ok((await corners()) === want, `6. .${kind} imported into an empty model: two UV sets, equal to what was made`);
  }

  // 7. save, open again
  const file = path.join(OUT, 'uv-second.modelcraft');
  fs.writeFileSync(file, saved);
  await page.evaluate(() => { window.modelcraft.model.dirty = false; });
  await page.close(); page = await open();
  await page.setInputFiles('[data-file-open]', file);
  await page.waitForFunction(() => [...window.modelcraft.model.defs.values()].some((d) => d.mesh), null, { timeout: 30000 });
  await wait(700);
  ok((await corners()) === want, '7. saved and opened again: both sets kept');

  // 2. a mesh with no UVs
  await addCube();
  await page.evaluate(() => { window.modelcraft.tools.tool.edit('strip', (m) => m.removeAttr('uv')); });
  await page.selectOption('[data-workspace]', 'model'); await wait();
  await page.selectOption('[data-workspace]', 'uv'); await wait(600);
  s = await info();
  ok(s.first === null && s.second === null, '2. a cube with no UVs');
  await press('make');
  s = await info();
  ok(s.first === null && s.second !== null && s.islands === '6' && /no overlaps/.test(s.status), `2. Make unwraps into set 2 (${s.islands} islands); set 1 still does not exist`);
  await page.screenshot({ path: path.join(OUT, '06-no-uv-made.png') });
  await page.evaluate(() => { window.modelcraft.model.dirty = false; });
  for (const [, f] of files) fs.rmSync(f);
  fs.rmSync(file);

  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) {
  if (problems.length) console.log('  page problems: ' + problems.join(' | '));
  throw e;
} finally {
  await browser.close();
  if (!KEEP_ADMIN) { try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']); } catch {} }
  if (fs.existsSync(STATE)) fs.unlinkSync(STATE);
}
console.log(`\n${pass} passed, ${fail} failed — screenshots in ${OUT}`);
process.exit(fail ? 1 : 0);
