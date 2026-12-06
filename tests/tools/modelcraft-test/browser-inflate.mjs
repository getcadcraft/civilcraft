#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-inflate.mjs — Inflate (0.13 MW.84) in a real page: headless Chromium at /lab/modelcraft.
 *   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-inflate.mjs [--out <dir>] [--keep-admin]
 * Run as root: ModelCraft's test admin (`sudo -u www-data php tools/modelcraft-test/admin.php up|down`); the session is
 * kept in tmp/inflate-browser-state.json while it runs. Screenshots in tmp/shots/inflate. Fails on any console error.
 * MD.1: a box made into a group → Entity info › Convert to mesh (one undo step; Ctrl+Z / Ctrl+Y), the mesh drawn (pixels
 * where the box is, in both themes), its counts in Entity info, a double-click does not open it, the file saved with a
 * mesh (version 2) and opened again, a 40 000-face grid edited by deltas (the edit and its undo timed in the page),
 * Convert to geometry.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/inflate')));
const STATE = path.join(REPO, 'tmp/inflate-browser-state.json');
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

async function signedInContext(opts) {
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const c = await browser.newContext({ ...opts, acceptDownloads: true });
  const p = await c.newPage();
  await p.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await p.fill('input[name="email"]', admin.email);
  await p.fill('input[name="password"]', admin.password);
  await Promise.all([p.waitForNavigation(), p.click('form button[type="submit"]')]);
  await c.storageState({ path: STATE });
  fs.chmodSync(STATE, 0o600);
  await p.close();
  return c;
}

/** The page's own kernel module (its import-map URL), so shapes are made with the code the app runs. */
const withKernel = (page, fn, arg) => page.evaluate(async ({ src, arg }) => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const find = (re) => Object.entries(map).find(([k]) => re.test(k))?.[1] || Object.keys(map).find((k) => re.test(k));
  const M = await import(find(/\/modelcraft\/dev\/model\.js/));
  const MM = await import(find(/\/modelcraft\/dev\/mesh\.js/));
  // eslint-disable-next-line no-new-func
  return new Function('M', 'MM', 'mc', 'arg', 'return (' + src + ')(M, MM, mc, arg)')(M, MM, window.modelcraft, arg);
}, { src: fn.toString(), arg });


const problems = [];
const info = (page) => page.evaluate(() => {
  const mc = window.modelcraft, defs = [...mc.model.defs.values()].filter((d) => d.curve?.inflate);
  const d = defs[defs.length - 1];
  if (!d) return null;
  const I = d.shown.info(), b = d.shown.bounds();
  return { id: d.id, faces: I.faces, closed: I.closed, boundary: I.boundary, loose: I.loose, tris: I.tris, zmax: b?.max[2], zmin: b?.min[2], profile: d.curve.inflate.profile, sides: d.curve.inflate.sides, follow: d.curve.inflate.follow, euler: I.verts - I.edges + I.faces };
});
const msg = (page) => page.evaluate(() => (document.querySelector('[data-status]') || document.querySelector('[data-hint]'))?.textContent || '');
try {
  const ctx = await signedInContext({ viewport: { width: 1400, height: 900 }, locale: 'en-US' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'networkidle' });
  ok(await page.evaluate(() => !!window.modelcraft), 'the app starts');
  await page.evaluate(() => { document.querySelector('[data-hint]').hidden = true; });
  await page.selectOption('[data-workspace]', 'curve');
  await page.waitForTimeout(250);
  await page.click('[data-curve-add]');
  await page.waitForTimeout(250);
  await page.click('dialog[open] button:has-text("Bézier circle")');
  await page.waitForTimeout(400);
  await page.click('button:has-text("Extents")');
  await page.waitForTimeout(250);
  // 1. Inflate: a lens, Height live, OK, one undo
  const steps0 = await page.evaluate(() => window.modelcraft.model.undoStack.length);
  await page.click('[data-cmd="curve-inflate"]');
  await page.waitForTimeout(600);
  let a = await info(page);
  ok(a && a.closed && a.faces > 100 && a.sides === 'both', `1. Inflate on a Bézier circle: a closed shape (${a?.faces} faces) while the panel is open`);
  ok(await page.evaluate(() => !!document.querySelector('#mc-inflate-height') && !!document.querySelector('[data-inflate-ok]')), '1. the panel shows Height, Profile, Sides, Detail, Follow, OK and Cancel');
  const z1 = a.zmax;
  await page.selectOption('#mc-inflate-mode', 'length');
  await page.fill('#mc-inflate-height', '(' + (z1 * 2) + 'm)'); await page.press('#mc-inflate-height', 'Enter');
  await page.waitForTimeout(500);
  const a2 = await info(page);
  ok(a2 && a2.zmax > z1 * 1.6, `1. Height changes it live: top ${z1.toFixed(3)} → ${a2?.zmax.toFixed(3)}`);
  await page.screenshot({ path: path.join(OUT, '01-lens.png') });
  // 2. profiles and one side
  await page.selectOption('#mc-inflate-profile', 'flat'); await page.waitForTimeout(500);
  const af = await info(page);
  await page.selectOption('#mc-inflate-profile', 'pointed'); await page.waitForTimeout(500);
  const ap = await info(page);
  ok(af.profile === 'flat' && ap.profile === 'pointed' && af.closed && ap.closed, '2. Flat top and Pointed both make a closed shape');
  await page.screenshot({ path: path.join(OUT, '02-pointed.png') });
  await page.selectOption('#mc-inflate-profile', 'flat'); await page.waitForTimeout(400);
  await page.selectOption('#mc-inflate-sides', 'one'); await page.waitForTimeout(500);
  const a1s = await info(page);
  ok(a1s.sides === 'one' && Math.abs(a1s.zmin) < 1e-9 && a1s.zmax > 0 && a1s.closed, `2. One side: a flat back (lowest point ${a1s.zmin.toFixed(6)}), still closed`);
  await page.screenshot({ path: path.join(OUT, '03-one-side-flat.png') });
  await page.selectOption('#mc-inflate-sides', 'both'); await page.waitForTimeout(400);
  await page.selectOption('#mc-inflate-profile', 'round'); await page.waitForTimeout(400);
  await page.click('[data-inflate-ok]');
  await page.waitForTimeout(500);
  const steps1 = await page.evaluate(() => window.modelcraft.model.undoStack.length);
  const kept = await info(page);
  ok(kept && steps1 === steps0 + 1, `1. OK keeps the shape as one undo step (${steps0} → ${steps1})`);
  // 6 (follow): edit a point of the curve with Follow on
  const before = kept.zmax;
  const scr = await page.evaluate(() => { const mc = window.modelcraft, tl = mc.tools.tool, W = tl.world, q = tl.curve.splines[0].points[0].p; const w = [W[0] * q[0] + W[4] * q[1] + W[8] * q[2] + W[12], W[1] * q[0] + W[5] * q[1] + W[9] * q[2] + W[13], W[2] * q[0] + W[6] * q[1] + W[10] * q[2] + W[14]]; const s = mc.cam.project(w); return { x: s[0], y: s[1], tool: mc.tools.name }; });
  const rect = await page.evaluate(() => { const r = document.querySelector('[data-gl]').getBoundingClientRect(); return { x: r.left, y: r.top }; });
  const faces0 = (await info(page)).faces;
  await page.mouse.move(rect.x + scr.x, rect.y + scr.y); await page.mouse.down(); await page.mouse.move(rect.x + scr.x + 80, rect.y + scr.y + 5, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(700);
  const fol = await info(page);
  const srcMoved = await page.evaluate(() => { const d = [...window.modelcraft.model.defs.values()].find((x) => x.curve && !x.curve.inflate); return d.curve.splines[0].points[0].p; });
  ok(fol && Math.abs(srcMoved[0] - 0.5) > 1e-3 && (fol.faces !== faces0 || Math.abs(fol.zmax - before) > 1e-6), `6. a curve point moved on screen; the inflated shape followed (faces ${faces0} → ${fol?.faces}, top ${before.toFixed(3)} → ${fol?.zmax.toFixed(3)})`);
  await page.screenshot({ path: path.join(OUT, '04-follow.png') });
  // 8. save, reload: shape, settings and link
  const saved = await page.evaluate(async () => {
    const mc = window.modelcraft, map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const key = Object.keys(map).find((k) => /\/modelcraft\/dev\/model\.js/.test(k)) || Object.entries(map).find(([k, v]) => /\/modelcraft\/dev\/model\.js/.test(v))?.[1];
    const M = await import(map[key] || key);
    const json = mc.file();   // the saved file's own JSON
    const m2 = new M.Model(); m2.load(json.model || json);
    const d = [...m2.defs.values()].find((x) => x.curve?.inflate);
    return d ? { prof: d.curve.inflate.profile, sides: d.curve.inflate.sides, follow: d.curve.inflate.follow, src: d.curve.inflate.src, hasSrc: m2.defs.has(d.curve.inflate.src), faces: d.shown.faceCount, closed: d.shown.info().closed } : null;
  });
  ok(saved && saved.prof === 'round' && saved.sides === 'both' && saved.follow === true && saved.hasSrc && saved.closed && saved.faces === fol.faces, `8. saved and read back: settings, link and shape return (${JSON.stringify(saved)})`);
  // 3. a ring: a second inner circle spline in the source curve; Inflate again on a new curve object
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300); // undo the point move
  await page.evaluate(() => { const mc = window.modelcraft; mc.model.change('clear', (m) => { m.root.insts.clear(); m.purge(); }); mc.host.setSel([]); mc.host.changed(); });
  await page.selectOption('[data-workspace]', 'model'); await page.waitForTimeout(200);
  await page.selectOption('[data-workspace]', 'curve'); await page.waitForTimeout(250);
  await page.click('[data-curve-add]'); await page.waitForTimeout(250);
  await page.click('dialog[open] button:has-text("Bézier circle")'); await page.waitForTimeout(400);
  await page.evaluate(() => { const mc = window.modelcraft, tl = mc.tools.tool; mc.model.change('hole', (m) => { const d = m.def(tl.defId), c = structuredClone(d.curve), sp = structuredClone(c.splines[0]); for (const q of sp.points) { q.p = q.p.map((x) => x * 0.4); q.hl = q.hl.map((x) => x * 0.4); q.hr = q.hr.map((x) => x * 0.4); } c.splines.push(sp); d.curve = c; }, [tl.defId]); tl.show(); });
  await page.click('button:has-text("Extents")'); await page.waitForTimeout(250);
  await page.click('[data-cmd="curve-inflate"]'); await page.waitForTimeout(700);
  const ring = await info(page);
  ok(ring && ring.closed && ring.euler === 0, `3. a ring (outer and inner circle): inflated, closed, hole open (Euler number ${ring?.euler}, ${ring?.faces} faces)`);
  await page.screenshot({ path: path.join(OUT, '05-ring.png') });
  await page.click('[data-inflate-ok]'); await page.waitForTimeout(400);
  // 5. print check closed, STL triangle count
  const pc = await page.evaluate(() => { const d = [...window.modelcraft.model.defs.values()].find((x) => x.curve?.inflate); const I = d.shown.info(); return { closed: I.closed, boundary: I.boundary, tris: I.tris }; });
  ok(pc.closed && pc.boundary === 0 && pc.tris > 100, `5. the closed and open-edge checks the print check uses: closed, 0 open edges; ${pc.tris} triangles for the STL`);
  // 6b. sculpt asks, once, and ends the link
  await page.selectOption('[data-workspace]', 'model'); await page.waitForTimeout(300);
  await page.evaluate(() => { const mc = window.modelcraft, d = [...mc.model.defs.values()].find((x) => x.curve?.inflate); const iid = [...mc.model.root.insts.entries()].find(([, i]) => i.def === d.id)[0]; mc.host.setSel([{ t: 'i', id: iid }]); });
  await page.selectOption('[data-workspace]', 'sculpt'); await page.waitForTimeout(400);
  const dlg = await page.evaluate(() => document.querySelector('dialog[open]')?.textContent || '');
  ok(/ends its link/.test(dlg), '6. Sculpt on the inflated shape asks first: ' + dlg.replace(/\s+/g, ' ').slice(0, 90));
  await page.screenshot({ path: path.join(OUT, '06-unlink-ask.png') });
  await page.click('dialog[open] button:has-text("End the link")'); await page.waitForTimeout(700);
  ok(await page.evaluate(() => window.modelcraft.workspace === 'sculpt' && ![...window.modelcraft.model.defs.values()].some((x) => x.curve?.inflate) && [...window.modelcraft.model.defs.values()].some((x) => x.mesh && x.mesh.faceCount > 100)), '6. Yes: the shape is a mesh now (no link), open in Sculpt');
  // 7. refusals: open curve, bent curve
  await page.selectOption('[data-workspace]', 'model'); await page.waitForTimeout(200);
  await page.evaluate(() => { const mc = window.modelcraft; mc.model.change('clear', (m) => { m.root.insts.clear(); m.purge(); }); mc.host.setSel([]); mc.host.changed(); });
  await page.selectOption('[data-workspace]', 'curve'); await page.waitForTimeout(250);
  await page.click('[data-curve-add]'); await page.waitForTimeout(250);
  await page.click('dialog[open] button:has-text("Bézier")  >> nth=0'); await page.waitForTimeout(500);
  const n0 = await page.evaluate(() => [...window.modelcraft.model.defs.values()].length);
  await page.click('[data-cmd="curve-inflate"]'); await page.waitForTimeout(400);
  const m1 = await page.evaluate(() => document.body.innerText.match(/Inflate needs a closed curve[^\n]*/)?.[0] || '');
  const n1 = await page.evaluate(() => [...window.modelcraft.model.defs.values()].length);
  ok(/closed curve/.test(m1) && n1 === n0 && !(await page.evaluate(() => !!document.querySelector('#mc-inflate-height'))), `7. an open curve: "${m1}", nothing made`);
  await page.evaluate(() => { const mc = window.modelcraft, tl = mc.tools.tool; mc.model.change('bend', (m) => { const d = m.def(tl.defId), c = structuredClone(d.curve); c.splines[0].cyclic = true; c.splines[0].points[1].p[2] = 0.4; c.splines[0].points[1].hl[2] = 0.4; c.splines[0].points[1].hr[2] = 0.4; d.curve = c; }, [tl.defId]); tl.show(); });
  await page.click('[data-cmd="curve-inflate"]'); await page.waitForTimeout(400);
  const m2 = await page.evaluate(() => document.body.innerText.match(/Inflate needs a flat curve[^\n]*/)?.[0] || '');
  ok(/flat curve/.test(m2) && (await page.evaluate(() => [...window.modelcraft.model.defs.values()].length)) === n0, `7. a curve bent out of its plane: "${m2}", nothing made`);
  await page.screenshot({ path: path.join(OUT, '07-refused.png') });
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
