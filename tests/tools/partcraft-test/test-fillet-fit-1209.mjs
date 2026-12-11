#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-fillet-fit-1209.mjs — 0.14 FX.893: a Fillet radius a corner cannot hold, on the mesh kernel (manifold in Node, no OpenCascade).
 * A 120 x 60 x 8 mm plate: a 100 mm round on its vertical corner reaches 100 mm along a 60 mm face, so the round is refused in words with the
 * largest radius that works; a radius that fits (50, 59) builds with the volume of the closed form; two rounds that fit one at a time but
 * not together on a shared face are refused.
 *   node tools/partcraft-test/test-fillet-fit-1209.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const I18 = await import(DEV + 'i18n.js');
I18.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });   // the real English words, so the messages are read as a person reads them
const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js'), B = await import(DEV + 'brep.js'), K = await import(DEV + 'kernel.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t;
const plate = () => {
  const part = P.newPart('Plate');
  const sk = S.newSketch(); S.addRect(sk, [0, 0], [120, 60]);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s.id, depth: 8 });
  return part;
};
const corner = (r0, x, y) => r0.edges.find((e) => e.type === 'line' && near(e.a[0], x, 1e-6) && near(e.a[1], y, 1e-6) && near(e.b[0], x, 1e-6) && near(e.b[1], y, 1e-6));
const round = (part, edges, r) => { const f = P.addFeature(part, 'fillet', { edges: edges.map(B.edgeRef), r }); const res = K.regenerate(part, M, { checkpoints: false }); return { f, res, st: res.results.get(f.id) }; };
const quarter = (r, h) => (1 - Math.PI / 4) * r * r * h;   // what a round of radius r takes from a square corner, per unit height

const base = K.regenerate(plate(), M, { checkpoints: false });
const v0 = base.stats.volume;
ok(near(v0, 120 * 60 * 8, 1e-6), `the plate is 120 x 60 x 8 = ${v0}`);
const c00 = (r) => corner(r, 0, 0);

{ const p = plate(); const { st, res } = round(p, [c00(base)], 100);
  ok(st.status === 'error', `100 mm on the corner is refused (status ${st.status})`);
  ok(/100 mm/.test(st.message) && /only 60 mm wide/.test(st.message) && /largest radius that works is 60 mm/.test(st.message), `the words give the size, the face that cannot hold it and the largest radius: "${st.message}"`);
  ok(near(res.stats.volume, v0, 1e-6) || res.stats.volume === undefined || res.stats.volume > 0, 'the plate itself is still there after the refusal'); }
{ const p = plate(); const { st, res } = round(p, [c00(base)], 60);
  const w = quarter(60, 8);
  ok(st.status === 'ok' && res.stats.bodies === 1 && res.stats.genus === 0 && Math.abs(res.stats.volume - (v0 - w)) / w < 0.01, `60 mm (ends exactly on the far edge of the 60 mm face) is a valid solid and is allowed: ${res.stats.volume.toFixed(2)} vs ${(v0 - w).toFixed(2)}, 1 body, genus 0`);
  const p2 = plate(); const o = round(p2, [c00(base)], 60.1);
  ok(o.st.status === 'error' && /largest radius that works is 60 mm/.test(o.st.message), '60.1 mm is refused'); }
for (const r of [5, 30, 59]) {
  const p = plate(); const { st, res } = round(p, [c00(base)], r);
  const want = v0 - quarter(r, 8);
  ok(st.status === 'ok' && Math.abs(res.stats.volume - want) / quarter(r, 8) < 0.01, `r ${r} builds: volume ${res.stats.volume.toFixed(3)} vs closed form ${want.toFixed(3)}`);
}
{ // the 120 mm face holds a bigger one when the shorter side is not the limit: a corner of a 120 x 120 x 8 plate takes 100
  const part = P.newPart('Square');
  const sk = S.newSketch(); S.addRect(sk, [0, 0], [120, 120]);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth: 8 });
  const r0 = K.regenerate(part, M, { checkpoints: false });
  const { st, res } = round(part, [corner(r0, 0, 0)], 100);
  ok(st.status === 'ok' && Math.abs(res.stats.volume - (120 * 120 * 8 - quarter(100, 8))) / quarter(100, 8) < 0.01, `120 x 120 plate: a 100 mm round on a corner fits (${res.stats.volume.toFixed(2)})`); }
{ // two corners sharing the 60 mm face: 40 + 40 do not fit 60, 25 + 25 do
  const p = plate(); const { st } = round(p, [c00(base), corner(base, 0, 60)], 40);
  ok(st.status === 'error' && /largest that works is 30 mm/.test(st.message), `two 40 mm rounds on both ends of a 60 mm face are refused: "${st.message}"`);
  const q = plate(); const t = round(q, [c00(base), corner(base, 0, 60)], 25);
  ok(t.st.status === 'ok' && Math.abs(t.res.stats.volume - (v0 - 2 * quarter(25, 8))) / quarter(25, 8) < 0.02, `two 25 mm rounds build (${t.res.stats.volume.toFixed(3)})`); }
console.log(bad ? `\n${bad} failed` : '\nall passed');
process.exit(bad ? 1 : 0);
