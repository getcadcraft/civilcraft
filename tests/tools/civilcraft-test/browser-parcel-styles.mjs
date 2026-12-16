#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-parcel-styles.mjs: parcel styles (fill, hatch, line and label settings), against /lab/civilcraft (the dev build).
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw840 --lab --timeout 900 -- tools/civilcraft-test/browser-parcel-styles.mjs
 * Screenshots in $CC_SHOTS, else tmp/ beside the run.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { launch, labCookie, BASE, remote } from '../gpu-remote/browser.mjs';

const SHOTS = process.env.CC_SHOTS || path.resolve('tmp/shots/civilcraft-parcel-styles');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const T0 = Date.now();
const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  const E = (fn, arg) => page.evaluate(fn, arg);
  const wait = (ms = 350) => page.waitForTimeout(ms);
  const boot = async () => {
    await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
    await wait(800);
    while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await wait(150); }
    await page.waitForFunction(() => window.civilcraft?.project);
  };
  const loadText = async (text) => {
    await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'styles.civilcraft.json'); }, text);
    await wait(1000);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await wait(200); }
    await E(() => window.civilcraft.command('fit')); await wait(700);
  };
  const load = (o) => loadText(JSON.stringify(o));
  const at = (x, y) => E(([x, y]) => window.civilcraft.toScreen(x, y), [x, y]);
  const click = async (x, y, shift = false) => { const p = await at(x, y); await page.mouse.move(p.x, p.y); await wait(100); if (shift) await page.keyboard.down('Shift'); await page.mouse.click(p.x, p.y); if (shift) await page.keyboard.up('Shift'); await wait(); };
  const parcels = () => E(() => JSON.parse(JSON.stringify(window.civilcraft.project.state.parcels || [])));
  const styles = () => E(() => JSON.parse(JSON.stringify(window.civilcraft.project.state.parcelStyles || null)));
  const select = async (s) => { await E((s) => window.civilcraft.select(s), s); await wait(); };
  const undo = async () => { await E(() => window.civilcraft.command('undo')); await wait(500); };
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const items = (layer) => E((layer) => window.civilcraft.view.scene().items.filter((i) => i.layer === layer).map((i) => ({ kind: i.kind, segs: i.segs || null })), layer);
  const segsOf = async (layer) => (await items(layer)).filter((i) => i.kind === 'segs').flatMap((i) => i.segs);
  const angleOf = (s) => ((Math.round((Math.atan2(s[3] - s[1], s[2] - s[0]) * 180) / Math.PI) % 180) + 180) % 180;
  /** The distance between neighbouring hatch lines of pieces at `deg`. */
  const gap = (segs, deg) => { const t = (deg * Math.PI) / 180, v = [...new Set(segs.map((s) => Math.round((s[1] * Math.cos(t) - s[0] * Math.sin(t)) * 1e5) / 1e5))].sort((a, b) => a - b); return v.length > 2 ? v[2] - v[1] : NaN; };
  /** Pixels of the drawn plan near a color, in a box of project coordinates. */
  const inked = async (x0, y0, x1, y1, rgb) => {
    const a = await at(x0, y1), b = await at(x1, y0);
    return E(([a, b, rgb]) => {
      const cv = document.querySelector('[data-plan] canvas'), r = cv.getBoundingClientRect(), k = cv.width / r.width;
      const d = cv.getContext('2d').getImageData((a.x - r.left) * k, (a.y - r.top) * k, (b.x - a.x) * k, (b.y - a.y) * k).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - rgb[0]) < 45 && Math.abs(d[i + 1] - rgb[1]) < 45 && Math.abs(d[i + 2] - rgb[2]) < 45) n++;
      return n;
    }, [a, b, rgb]);
  };
  const ORANGE = [192, 80, 0];
  const download = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 40000 }), fn()]); return fs.readFileSync(await d.path()); };
  const pdfText = (pdf) => { let t = ''; for (let i = 0; (i = pdf.indexOf('stream\n', i)) >= 0; i += 7) { const e = pdf.indexOf('\nendstream', i); try { t += zlib.inflateSync(pdf.subarray(i + 7, e)).toString('latin1'); } catch { /* not packed */ } } return t; };

  await boot();
  await load({ format: 'civilcraft-project', version: 1, name: 'styles', units: 'ft', seq: 900, points: [['1', -20, -20, 10, 'GRD'], ['2', 420, 140, 11, 'GRD']] });

  console.log('\n1. three parcels drawn on the plan; the ready styles');
  for (const x0 of [0, 140, 280]) {
    await E(() => window.civilcraft.setTool('parcel')); await wait(150);
    for (const [x, y] of [[x0, 0], [x0 + 100, 0], [x0 + 100, 100], [x0, 100]]) await click(x, y);
    await page.keyboard.press('Enter'); await wait();
  }
  await E(() => window.civilcraft.setTool('select')); await wait(150);
  await select(null);
  let ps = await parcels();
  ok(ps.length === 3 && ps.every((p) => !p.style), 'three parcels on Standard', ps);
  await page.click('[data-pc-list] ~ div [data-pcs-open]'); await page.waitForSelector('[data-pcs-panel]'); await wait();
  const listed = await E(() => [...document.querySelectorAll('[data-pcs-item]')].map((b) => ({ name: b.querySelector('span').textContent, ink: (() => { const c = b.querySelector('canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++; return n; })(), url: b.querySelector('canvas').toDataURL() })));
  ok(listed.map((s) => s.name).join() === 'Standard,Lot,Right of way,Easement,Open space', 'the five ready styles', listed.map((s) => s.name));
  ok(listed.every((s) => s.ink > 20) && new Set(listed.map((s) => s.url)).size === 5, 'each has a preview, all different', listed.map((s) => s.ink));
  ok(await page.locator('[data-pcs-delete]').isDisabled(), 'Standard cannot be deleted');
  await shot('01-styles');
  await page.click('[data-pcs-close]'); await wait(150);

  console.log('\n2. the second parcel given Easement, with a curved side');
  const id2 = ps[1].id;
  await select({ kind: 'parcel', id: id2 });
  const radius = page.locator('[data-pc-courses] tbody tr').nth(1).locator('input');
  await radius.fill('60'); await radius.press('Enter'); await wait(500);
  await page.selectOption('[data-pc-turn="1"]', '1'); await wait(500);   // to the left of travel: the side bows out
  ps = await parcels();
  const curveOk = !!ps[1].pts[1].b;
  await select(null);
  await E(() => window.civilcraft.command('fit')); await wait(700);
  ok((await segsOf('V-PROP-ESMT-PATT')).length === 0 && (await inked(150, 10, 230, 90, ORANGE)) === 0, 'no hatch yet');
  await page.selectOption(`[data-pc-list] [data-pcs-of="${id2}"]`, 'ease'); await wait(600);
  ps = await parcels();
  ok(ps[1].style === 'ease' && !ps[0].style && !ps[2].style, 'only the second parcel has it', ps.map((p) => p.style));
  let segs = await segsOf('V-PROP-ESMT-PATT');
  ok(segs.length > 5 && segs.every((s) => angleOf(s) === 45), 'hatched at once with lines at 45°', [segs.length, segs[0]]);
  ok((await inked(150, 10, 230, 90, ORANGE)) > 100 && (await inked(10, 10, 90, 90, ORANGE)) === 0 && (await inked(290, 10, 370, 90, ORANGE)) === 0, 'drawn inside the second parcel only');
  // clipped: every piece's middle is inside the outline flattened finely, and the curved side is followed
  const clip = await E(async ([segs, pts]) => {
    const { flattenOutline } = await import('/assets/apps/civilcraft/dev/parcels.js');
    const r = flattenOutline(pts, 0.001);
    const inside = (x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i].y > y) !== (r[j].y > y) && x < ((r[j].x - r[i].x) * (y - r[i].y)) / (r[j].y - r[i].y) + r[i].x) c = !c; return c; };
    return { out: segs.filter((s) => !inside((s[0] + s[2]) / 2, (s[1] + s[3]) / 2)).length, xs: segs.flatMap((s) => [s[0], s[2]]), maxX: Math.max(...r.map((p) => p.x)), minX: Math.min(...r.map((p) => p.x)) };
  }, [segs, ps[1].pts]);
  const bulged = clip.maxX > 250;
  ok(curveOk && clip.out === 0 && bulged && Math.max(...clip.xs) <= clip.maxX + 0.02 && Math.min(...clip.xs) >= clip.minX - 0.02 && Math.max(...clip.xs) > 250, 'clipped to the outline, along the curved side too', { out: clip.out, maxX: clip.maxX, hi: Math.max(...clip.xs) });
  await shot('02-easement');

  console.log('\n3. the style edited: 45 to 135 and a wider spacing; Undo');
  const gap0 = gap(segs, 45);
  await select({ kind: 'parcel', id: id2 });
  await page.click('[data-pc-props] ~ div [data-pcs-open]'); await page.waitForSelector('[data-pcs-panel]'); await wait();
  ok((await page.getAttribute('[data-pcs-item="ease"]', 'aria-pressed')) === 'true', 'the panel opens on the parcel\'s style');
  const prev = () => E(() => document.querySelector('[data-pcs-preview] canvas').toDataURL());
  const p0 = await prev();
  await page.fill('[data-pcs-f-angle]', '135'); await page.press('[data-pcs-f-angle]', 'Enter'); await wait(500);
  await page.fill('[data-pcs-f-spacing]', '8'); await page.press('[data-pcs-f-spacing]', 'Enter'); await wait(600);
  segs = await segsOf('V-PROP-ESMT-PATT');
  const gap1 = gap(segs, 135);
  ok(segs.length && segs.every((s) => angleOf(s) === 135) && Math.abs(gap1 / gap0 - 8 / 3) < 0.01, 'the parcel follows: 135°, 8/3 as far apart', [gap0, gap1]);
  const p1 = await prev();
  ok(p0 !== p1, 'the preview follows');
  await shot('03-edited');
  await undo(); await undo();
  segs = await segsOf('V-PROP-ESMT-PATT');
  ok(segs.every((s) => angleOf(s) === 45) && Math.abs(gap(segs, 45) - gap0) < 1e-6 && (await prev()) === p0 && (await page.inputValue('[data-pcs-f-angle]')) === '45' && (await page.inputValue('[data-pcs-f-spacing]')) === '3', 'Undo takes the edit back, parcel, preview and boxes');
  ok((await parcels())[1].style === 'ease', 'the parcel still has the style');
  await page.fill('[data-pcs-f-spacing]', '0.01'); await page.press('[data-pcs-f-spacing]', 'Enter'); await wait();
  ok((await page.getAttribute('[data-pcs-f-spacing]', 'aria-invalid')) === 'true', 'a spacing out of range is refused');

  console.log('\n4. a new solid tint, given to two parcels at once, then deleted');
  await page.click('[data-pcs-new]'); await wait();
  await page.fill('[data-pcs-f-name]', 'Wetland'); await page.press('[data-pcs-f-name]', 'Enter'); await wait();
  await page.selectOption('[data-pcs-f-fill]', 'solid'); await wait();
  await page.locator('[data-pcs-f-fillColor]').evaluate((i) => { i.value = '#1e88c8'; i.dispatchEvent(new Event('change')); }); await wait();
  await page.fill('[data-pcs-f-strength]', '40'); await page.press('[data-pcs-f-strength]', 'Enter'); await wait();
  let st = await styles();
  const nid = st.find((s) => s.name === 'Wetland')?.id;
  ok(!!nid && st.find((s) => s.id === nid).fill === 'solid' && st.find((s) => s.id === nid).strength === 40, 'the new style', st.map((s) => s.name));
  await page.click('[data-pcs-close]'); await wait(150);
  await select(null);
  await click(50, 50);
  await click(330, 50, true);
  ok((await page.textContent('[data-pc-multi]')).includes('2'), 'two parcels selected with Shift+click', await E(() => window.civilcraft.sel));
  await page.selectOption('[data-pcs-many]', nid); await wait(600);
  ps = await parcels();
  ok(ps[0].style === nid && ps[2].style === nid && ps[1].style === 'ease', 'both given the style in one go', ps.map((p) => p.style));
  const fillAt = () => E(() => window.civilcraft.view.scene().items.filter((i) => i.kind === 'fill').length);
  ok((await fillAt()) === 2, 'both tinted on the plan');
  await shot('04-two-selected');
  await undo();
  ok((await parcels()).filter((p) => p.style === nid).length === 0, 'one Undo step for both');
  await E(() => window.civilcraft.command('redo')); await wait();
  await select(null);
  await page.locator(`[data-pcs-pick="${ps[0].id}"]`).click(); await wait();
  await click(330, 50, true);
  ok((await E(() => document.querySelector('[data-pc-multi]')?.textContent || '')).includes('2'), 'the list\'s box and Shift+click select together');
  await page.click('[data-pc-multi] ~ div [data-pcs-open]'); await page.waitForSelector('[data-pcs-panel]'); await wait();
  await page.click('[data-pcs-delete]'); await page.waitForSelector('[data-pcs-ask][open]');
  ok((await page.textContent('[data-pcs-ask]')).includes('Which style should they get?') && (await page.textContent('[data-pcs-ask]')).includes('2'), 'Delete asks which style the two parcels get');
  await shot('05-delete-asks');
  await page.selectOption('[data-pcs-give]', 'lot'); await page.click('[data-pcs-confirm]'); await wait(600);
  ps = await parcels(); st = await styles();
  ok(ps[0].style === 'lot' && ps[2].style === 'lot' && !st.some((s) => s.id === nid), 'deleted; the parcels got Lot', ps.map((p) => p.style));
  await undo();
  ok((await parcels())[0].style === nid && (await styles()).some((s) => s.id === nid), 'one Undo brings the style and its parcels back');
  await page.click('[data-pcs-item="std"]'); await page.click('[data-pcs-copy]'); await wait();
  ok((await styles()).some((s) => s.name === 'Standard copy'), 'Copy');
  await undo();
  await page.click('[data-pcs-close]'); await wait(150);

  console.log('\n5. save, reload; an older project');
  const before = { ps: await parcels(), st: await styles(), segs: (await segsOf('V-PROP-ESMT-PATT')).length };
  const saved = (await download(() => E(() => window.civilcraft.command('save')))).toString('utf8');
  await boot(); await loadText(saved);
  ok(JSON.stringify(await parcels()) === JSON.stringify(before.ps) && JSON.stringify(await styles()) === JSON.stringify(before.st), 'styles and their parcels as left', await styles());
  ok((await segsOf('V-PROP-ESMT-PATT')).length > 0 && (await fillAt()) === 2, 'hatch and tint drawn after reload');
  await E(() => document.querySelector('[data-pc-head]').scrollIntoView()); await wait();
  await shot('05b-list');
  const old = JSON.parse(saved);
  delete old.parcelStyles; old.parcels.forEach((p) => delete p.style);
  await load(old);
  const kinds = await E(() => window.civilcraft.view.scene().items.filter((i) => String(i.layer).startsWith('V-PROP')).map((i) => i.layer + ':' + i.kind + (i.color || i.width ? '!' : '')));
  ok((await styles()) === null && kinds.every((k) => /^V-PROP:(poly|arc)$|^V-PROP-TEXT:text$/.test(k)), 'a project without styles: every parcel on Standard, as before', [...new Set(kinds)]);
  await shot('06-old-project');

  console.log('\n6. PDF and DXF');
  await loadText(saved);
  await E(() => window.civilcraft.command('pdf')); await page.waitForSelector('[data-plot-go]');
  const pdf = await download(() => page.click('[data-plot-go]'));
  fs.writeFileSync(path.join(SHOTS, 'plot.pdf'), pdf);
  // hatch lines on the sheet (millimetres): the orange stroke's pieces
  const t = pdfText(pdf);
  const block = /0\.7529 0\.3137 0 RG 0\.13 w\n((?:[-\d.]+ [-\d.]+ m [-\d.]+ [-\d.]+ l\n)+)S/.exec(t);
  const mm = block ? block[1].trim().split('\n').map((l) => { const n = l.split(' ').map(Number); return [n[0], n[1], n[3], n[4]]; }) : [];
  ok(mm.length > 5 && Math.abs(gap(mm, 45) - 3) < 0.002, 'the PDF holds the hatch, 3 mm apart on paper', [mm.length, gap(mm, 45)]);
  await wait();
  await E(() => window.civilcraft.command('dwg')); await page.waitForSelector('[data-dwg][open]');
  await page.selectOption('[data-dwg-format]', 'DXF');
  const dxf = (await download(() => page.click('[data-dwg-go]'))).toString('utf8');
  const g = dxf.split(/\r?\n/);
  const lines = [], layers = new Set();
  for (let i = 0; i < g.length - 1; i += 2) {
    if (g[i].trim() !== '0') continue;
    const e = {};
    for (let j = i + 2; j < g.length - 1 && g[j].trim() !== '0'; j += 2) e[g[j].trim()] = g[j + 1];
    if (g[i + 1] === 'LAYER') layers.add(e['2']);
    if (g[i + 1] === 'LINE' && e['8'] === 'V-PROP-ESMT-PATT') lines.push([+e['10'], +e['20'], +e['11'], +e['21']]);
  }
  const perMm = gap(lines, 45) / 3;   // feet per mm on paper
  ok(layers.has('V-PROP-ESMT-PATT') && layers.has('V-PROP-ESMT') && lines.length > 5, 'the DXF has the hatch as lines on the hatch layer', [lines.length, [...layers].filter((l) => l.startsWith('V-PROP'))]);
  const said = await E(() => [...document.body.innerText.matchAll(/1" = (\d+)'/g)].map((m) => Number(m[1])));
  ok(said.some((n) => Math.abs(n / 25.4 - perMm) < 1e-4), 'at 3 mm on paper at the export scale', [perMm * 25.4, said]);
  await E(() => window.civilcraft.command('dwg')); await page.waitForSelector('[data-dwg][open]');
  await page.selectOption('[data-dwg-format]', 'AC1015');
  const dwg = await download(() => page.click('[data-dwg-go]'));
  ok(dwg.subarray(0, 6).toString() === 'AC1015' && dwg.length > 2000, 'the DWG is written', dwg.length);

  console.log('\n7. 2 km by 2 km at 1 mm');
  await load({ format: 'civilcraft-project', version: 1, name: 'big', units: 'm', seq: 900, points: [],
    parcels: [{ id: 'r1', name: 'Big', style: 'ps2', pts: [{ x: 0, y: 0 }, { x: 2000, y: 0 }, { x: 2000, y: 2000 }, { x: 0, y: 2000 }] }],
    parcelStyles: [{ id: 'ps2', name: 'Fine', fill: 'hatch', fillColor: '#c05000', pattern: 'lines', angle: 45, spacing: 1 }] });
  await select({ kind: 'parcel', id: 'r1' });
  const t0 = Date.now();
  await E(() => { const v = window.civilcraft.view; v.zoomAt(v.w / 2, v.h / 2, 400); });
  await wait(1200);
  const n = (await segsOf('V-PROP-PATT')).length;
  const note = await E(() => [...document.querySelectorAll('[data-pcs-note]')].map((e) => (e.hidden ? '' : e.textContent)).join(''));
  ok(n > 10000 && n <= 20000 && /Too many hatch lines: to stay within 20,000/.test(note) && Date.now() - t0 < 6000, 'capped at 20,000 and said in words, without stalling', [n, note, Date.now() - t0]);
  await shot('07-capped');
  await E(() => window.civilcraft.command('fit')); await wait(800);
  const fitted = await E(() => [...document.querySelectorAll('[data-pcs-note]')].every((e) => e.hidden));
  ok(fitted, 'zoomed back out: drawn at its own spacing, no note');
  await E(() => window.civilcraft.command('pdf')); await page.waitForSelector('[data-plot-go]');
  await page.selectOption('[data-plot-scale]', { label: '1:50' });
  const t2 = Date.now();
  const bigPdf = await download(() => page.click('[data-plot-go]'));
  await wait(500);
  ok(bigPdf.length > 1000 && Date.now() - t2 < 15000 && (await E(() => document.body.innerText.includes('Hatch lines were spaced wider than set on 1 parcel'))), 'a 1:50 plot is capped too, and says so', [bigPdf.length, Date.now() - t2]);
  await select(null);
  ok((await E(() => !!document.querySelector('[data-pc-list] [data-pcs-note="r1"]'))), 'the panel list has the parcel\'s note line');
  ok(!problems.filter((p) => !/429|favicon/.test(p)).length, 'no console or page errors', problems);
} catch (e) {
  fail++; console.log('  FAIL stopped: ' + e.message.slice(0, 600)); console.log(problems.slice(0, 10));
} finally {
  await browser.close();
}
console.log(`\nbrowser-parcel-styles: ${pass} passed, ${fail} failed (${((Date.now() - T0) / 1000).toFixed(0)} s, ${remote ? 'workstation' : 'here'})`);
process.exit(fail ? 1 : 0);
