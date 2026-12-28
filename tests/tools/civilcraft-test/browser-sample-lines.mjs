#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sample-lines.mjs — GH civilcraft#16: the grey sample lines on the plan, with and without a raster map under it, paper and
 * model themes, in /lab/civilcraft (and, for comparison, a released build). Reads pixels of the plan canvas on and beside sample lines.
 *   tools/gpu-remote/run.sh --session gh-c1 --lab --timeout 600 -- tools/civilcraft-test/browser-sample-lines.mjs [--builds 0.15.1,dev]
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/gh-civilcraft-16'); fs.mkdirSync(OUT, { recursive: true });
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

// an orthophoto-like picture: patches of fields, roofs and roads, mid and light greys included
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const h = Buffer.alloc(8); h.writeUInt32BE(data.length); h.write(type, 4); const t = Buffer.alloc(4); t.writeUInt32BE(crc(Buffer.concat([h.subarray(4), data]))); return Buffer.concat([h, data, t]); };
function png(w, h, px) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = px(x, y), o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2]; }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const X0 = 1650000, Y0 = 3190000;
const TONES = [[92, 104, 70], [140, 130, 112], [176, 170, 160], [196, 202, 208], [70, 74, 72], [150, 158, 120]];
const ortho = png(1150, 500, (x, y) => TONES[((x >> 6) * 7 + (y >> 6) * 3 + (((x * 13 + y * 7) % 11) === 0 ? 1 : 0)) % TONES.length]);
const pgw = [2, 0, 0, -2, X0 - 100 + 1, Y0 + 700 - 1].join('\n') + '\n';   // 2 m pixels, 2300 x 1000 m

const points = []; { let n = 1; for (let x = -60; x <= 2180; x += 8) for (let y = -80; y <= 620; y += 5) points.push([String(n++), X0 + x, Y0 + y, +(100 + 0.004 * x + 0.003 * y).toFixed(3), 'G']); }
const pis1 = Array.from({ length: 190 }, (_, i) => ({ x: X0 + i * 2108 / 189, y: Y0 + 100 + (i % 2) * 0.6, r: 0 }));
const pis2 = Array.from({ length: 19 }, (_, i) => ({ x: X0 + i * 2000 / 18, y: Y0 + 400 + (i % 2) * 60, r: i && i < 18 ? 60 : 0 }));
const al = (id, name, pis) => ({ id, name, start: 0, pis, pvis: [], sampling: { step: 10, left: 30, right: 30, extra: [] }, corridor: null });
const project = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'gh16', units: 'm', points, seq: points.length + 1, alignments: [al('a1', 'Axe 1', pis1), al('a2', 'Axe 2', pis2)], pads: [], features: [] });

const browser = await launch();
const problems = [];
try {
  for (const build of arg('--builds', '0.15.1,dev').split(',')) {
    const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
    await ctx.addCookies(labCookie());
    const page = await ctx.newPage();
    page.on('pageerror', (e) => problems.push(build + ' pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(build + ' console: ' + m.text()); });
    page.on('dialog', (d) => d.accept());
    await page.goto(BASE + '/lab/civilcraft' + (build === 'dev' ? '' : '/' + build), { waitUntil: 'networkidle' });
    while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
    await page.waitForFunction(() => window.civilcraft?.project);
    console.log('\nbuild ' + build);
    await page.evaluate(async (t) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(t, 'gh16.civilcraft.json'); }, project);
    await page.waitForFunction(() => window.civilcraft.project.points.length > 1000);
    await page.waitForTimeout(2500);
    if (await page.$('.nh-offer [data-k="no"]')) await page.click('.nh-offer [data-k="no"]').catch(() => {});

    const state = () => page.evaluate(() => {
      const c = window.civilcraft, v = c.view, sc = v.scene();
      return { items: sc.items.filter((i) => i.layer === 'C-ROAD-SCTN').length, inPath: !!v.paths?.byLayer.get('C-ROAD-SCTN'), origin: v.origin, zoom: v.zoom, sections: c.project.state.alignments.map((a) => c.project.sections(a)?.sections.length ?? null), al: c.project.state.alignments.map((a) => c.project.alignment(a).ok) };
    });
    // on a sample line (18 m from the axis of straight alignment 1, clear of everything) against the same spot half a step along
    const look = () => page.evaluate(([X0, Y0]) => {
      const c = window.civilcraft, v = c.view, g = v.base.getContext('2d');
      const set = c.project.sections(c.project.state.alignments[0]);
      const lum = (d) => 0.2126 * d[0] + 0.7152 * d[1] + 0.0722 * d[2];
      let seen = 0, total = 0, sum = 0;
      for (const s of set.sections) {
        const t = 0.8, x = s.c.x + (s.a.x - s.c.x) * t, y = s.c.y + (s.a.y - s.c.y) * t;
        const p = v.toScreen(x, y), q = v.toScreen(x + 5, y);
        if (p.x < 10 || p.x > v.w - 10 || p.y < 10 || p.y > v.h - 10 || total >= 60) continue;
        const read = (pt) => { const d = g.getImageData(Math.round(pt.x * v.dpr) - 2, Math.round(pt.y * v.dpr), 5, 1).data; return Array.from({ length: 5 }, (_, i) => lum(d.slice(i * 4, i * 4 + 3))); };
        const on = read(p), off = read(q), mean = off.reduce((a, b) => a + b, 0) / 5;
        const k = Math.max(...on.map((l) => Math.abs(l - mean)));
        total++; sum += k; if (k > 25) seen++;
      }
      return { seen, total, contrast: total ? Math.round(sum / total) : 0 };
    }, [X0, Y0]);
    const theme = async (space) => { await page.evaluate((s) => { document.documentElement.dataset.space = s; }, space); await page.waitForTimeout(700); };
    const near = async () => { await page.evaluate(([X0, Y0]) => window.civilcraft.view.fit({ minX: X0 + 600, maxX: X0 + 800, minY: Y0 + 40, maxY: Y0 + 160 }), [X0, Y0]); await page.waitForTimeout(700); };
    const far = async () => { await page.click('[data-cmd="fit"]').catch(() => page.keyboard.press('f')); await page.waitForTimeout(900); };

    const one = async (tag) => {
      for (const space of ['paper', 'model']) {
        await theme(space);
        for (const [z, go] of [['near', near], ['fit', far]]) {
          await go();
          const s = await state(), l = await look();
          await page.screenshot({ path: path.join(OUT, `${build}-${tag}-${space}-${z}.png`) });
          console.log(`    ${tag} ${space} ${z}: ` + JSON.stringify({ ...s, ...l }));
          if (z === 'near') ok(l.total > 5 && l.seen >= l.total * 0.9, `${build} ${tag} ${space}: ${l.seen}/${l.total} sample lines show (mean contrast ${l.contrast})`);
          else ok(s.items >= 400 && s.inPath && l.seen >= l.total * 0.8, `${build} ${tag} ${space} fit: ${s.items} lines in the scene, ${l.seen}/${l.total} show (mean contrast ${l.contrast})`);
        }
      }
    };
    await one('plain');
    await page.click('[data-cmd="basemap"]');
    await page.waitForSelector('[data-map-dialog]');
    await page.setInputFiles('[data-map-file]', [{ name: 'ortho.png', mimeType: 'image/png', buffer: ortho }, { name: 'ortho.pgw', mimeType: 'text/plain', buffer: Buffer.from(pgw) }]);
    await page.waitForSelector('.cv-ask');
    await page.click('.cv-ask button[data-key="same"]');
    await page.waitForFunction(() => window.civilcraft.project.state.gis.maps.some((m) => m.kind === 'image'));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(800);
    await one('raster');
    await ctx.close();
  }
} finally { await browser.close(); }
for (const p of problems) console.log('  note ' + p);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
