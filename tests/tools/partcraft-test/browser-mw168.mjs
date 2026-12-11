#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw168.mjs — 0.14 MW.168 on /lab/partcraft: a taper on the default kernel and Thin wall on Extrude and Revolve, set from
 * the feature panel; save and open again; then the same parts with the Exact Solids add-on on, and with the OpenCascade override.
 *   PC_EXACT=0 node tools/partcraft-test/browser-mw168.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs, exactInit } from './browser-harness.mjs';

const args = cliArgs();
const h = await startHarness({ ...args, exact: false });
const { page, ctx, ok, pc, built, shot } = h;
const nearRel = (a, b, r = 1e-6) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
const PI = Math.PI;
const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
const front = { kind: 'base', name: 'front' };
const make = (draw, type = 'extrude', props = { depth: 20 }) => {
  const part = P.newPart('MW168'), sk = S.newSketch();
  draw(sk);
  const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk });
  const f = P.addFeature(part, type, { sketch: s.id, ...props });
  return { part, s, f };
};
const rect = (sk) => S.addRect(sk, [0, 0], [40, 30]);
const circle = (sk) => S.addCircle(sk, [0, 0], 10);
const L = (sk) => { S.addLine(sk, [0, 0], [30, 0]); S.addLine(sk, [30, 0], [30, 20]); };
const bowl = (sk) => { S.addLine(sk, [0, -25], [0, 10], { construction: true }); S.addArc(sk, [0, 0], [0, -20], [20, 0]); };
const load = async (part) => { await pc((t) => window.partcraft.openText(t, 'MW168.partcraft.json'), P.toJSON(part)); await built(); };
const read = () => pc(() => {
  const r = window.partcraft.regen, m = r.mesh;
  let top = null;
  if (m && r.stats) {
    const p = m.positions, z = r.stats.bbox.max[2], x = [], y = [];
    for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i + 2] - z) < 1e-3) { x.push(p[i]); y.push(p[i + 1]); }
    top = [Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y)];
  }
  return { vol: r.stats?.volume ?? null, top, bad: [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => k + ': ' + x.message), exact: window.partcraft.exact.state, krn: r.krn ? { engine: r.krn.engine, fallback: r.krn.fallback ? true : false } : null };
});
const select = async (id) => { await page.click(`.pc-tree [data-id="${id}"]`); };
const type = async (label, value) => { const i = page.getByLabel(label, { exact: true }).first(); await i.fill(String(value)); await i.press('Enter'); await built(); };
const frustum = (deg) => { const d = 20 * Math.tan(deg * PI / 180); return 20 / 6 * (1200 + 4 * (40 - d) * (30 - d) + (40 - 2 * d) * (30 - 2 * d)); };

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  const limited = [];
  page.on('response', (res) => { if (res.status() === 429) limited.push(res.url().replace(h.BASE, '').split('?')[0]); });
  await h.open();
  console.log('\n== default kernel');
  // 1 — a rectangle, Extrude 20, then Taper 5 typed in the panel
  let m = make(rect);
  await load(m.part); await select(m.f.id);
  await type('Taper (°)', 5);
  let r = await read();
  ok(r.exact === 'off', `Exact Solids off (${r.exact})`);
  ok(!r.bad.length && nearRel(r.vol, frustum(5)) && Math.abs(r.top[0] - 36.5005) < 1e-3 && Math.abs(r.top[1] - 26.5005) < 1e-3, `taper 5: top ${r.top.map((v) => v.toFixed(4)).join(' × ')}, volume ${r.vol.toFixed(2)} (${frustum(5).toFixed(2)}) ${r.bad}`);
  await shot('mw168-1-taper');
  // 2 — a negative taper, and a tapered pocket
  await type('Taper (°)', -5);
  r = await read();
  ok(!r.bad.length && r.top[0] > 43 && nearRel(r.vol, frustum(-5)), `taper −5: the top is larger (${r.top[0].toFixed(3)}), volume ${r.vol.toFixed(2)}`);
  // 3 — too large
  await type('Taper (°)', 60);
  r = await read();
  const note = await page.textContent('[data-props]');
  ok(r.bad.length === 1 && /taper is too large/.test(r.bad[0]) && /taper is too large/.test(note), `taper 60 refused in the panel: ${r.bad[0]}`);
  await shot('mw168-3-too-large');
  {
    const pk = make((sk) => S.addRect(sk, [-10, -10], [50, 40]));
    const sk = S.newSketch(); rect(sk);
    const s2 = P.addFeature(pk.part, 'sketch', { plane: { kind: 'face', feature: pk.f.id, face: 'end' }, sketch: sk });
    P.addFeature(pk.part, 'extrude', { sketch: s2.id, op: 'cut', depth: 10, taper: 5 });
    await load(pk.part);
    r = await read();
    const d = 10 * Math.tan(5 * PI / 180), pocket = 10 / 6 * (1200 + 4 * (40 - d) * (30 - d) + (40 - 2 * d) * (30 - 2 * d));
    ok(!r.bad.length && nearRel(r.vol, 60000 - pocket), `a pocket with leaning walls: ${r.vol.toFixed(2)} (${(60000 - pocket).toFixed(2)})`);
    await shot('mw168-2-pocket');
  }
  // 4 — a circle Ø20, 30 deep, Thin wall ticked in the panel
  m = make(circle, 'extrude', { depth: 30 });
  await load(m.part); await select(m.f.id);
  await page.getByLabel('Thin wall', { exact: true }).check(); await built();
  r = await read();
  const tube = 32 * Math.sin(2 * PI / 64) * 36 * 30;
  ok(!r.bad.length && nearRel(r.vol, tube) && Math.abs(r.vol - 3392.9) < 7, `tube, wall 2 inside: volume ${r.vol.toFixed(2)} (3392.9 true circle)`);
  await shot('mw168-4-tube');
  // 5 — an open L: first the open message, then Thin wall 3, Both sides
  m = make(L, 'extrude', { depth: 10 });
  await load(m.part); await select(m.f.id);
  r = await read();
  ok(r.bad.length === 1 && /open/i.test(r.bad[0]), `open L with Thin wall off: ${r.bad[0]}`);
  await page.getByLabel('Thin wall', { exact: true }).check(); await built();
  await type('Thickness (mm)', 3);
  await page.getByLabel('Side', { exact: true }).selectOption('mid'); await built();
  r = await read();
  ok(!r.bad.length && nearRel(r.vol, 1500), `open L, wall 3 both sides: volume ${r.vol.toFixed(3)} (1500) ${r.bad}`);
  await shot('mw168-5-wall');
  // 8 — save, open again
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.ST ? window.partcraft.ST.part : window.partcraft.part));
  const back = JSON.parse(saved);
  ok(back.version === 19 && JSON.stringify(back.features[1].thin) === '{"t":3,"side":"mid"}', `saved: version ${back.version}, thin ${JSON.stringify(back.features[1].thin)}`);
  await pc((t) => window.partcraft.openText(t, 'again.partcraft.json'), saved); await built();
  r = await read();
  ok(!r.bad.length && nearRel(r.vol, 1500), `opened again: ${r.vol.toFixed(3)}`);
  // the text a part without either saves: opened from itself, saved, byte for byte
  await pc((t) => window.partcraft.openText(t, 'plain.partcraft.json'), P.toJSON(make(rect).part)); await built();
  const plain = await pc(() => window.partcraft.P.toJSON(window.partcraft.ST ? window.partcraft.ST.part : window.partcraft.part));
  await pc((t) => window.partcraft.openText(t, 'plain.partcraft.json'), plain); await built();
  const plain2 = await pc(() => window.partcraft.P.toJSON(window.partcraft.ST ? window.partcraft.ST.part : window.partcraft.part));
  ok(!/"thin"|"taper"/.test(plain2) && JSON.parse(plain2).version === 2 && plain2 === plain, `a part without taper or thin wall saves no new key, version ${JSON.parse(plain2).version}, the same text when saved again`);
  // 6 — revolve an open arc
  m = make(bowl, 'revolve', {});
  await load(m.part); await select(m.f.id);
  await page.getByLabel('Thin wall', { exact: true }).check(); await built();
  r = await read();
  const shell = 2 / 3 * PI * (8000 - 18 ** 3);
  ok(!r.bad.length && nearRel(r.vol, shell, 5e-3), `revolve an open arc, wall 2: ${r.vol.toFixed(2)} (${shell.toFixed(2)} true curves)`);
  await shot('mw168-6-bowl');

  // 7 — Exact Solids on (the add-on, as a person's choice is kept)
  console.log('\n== Exact Solids add-on on');
  const cases = [['taper 5', make(rect, 'extrude', { depth: 20, taper: 5 }), frustum(5)], ['tube', make(circle, 'extrude', { depth: 30, thin: { t: 2, side: 'in' } }), PI * 36 * 30], ['open L', make(L, 'extrude', { depth: 10, thin: { t: 3, side: 'mid' } }), 1500], ['bowl', make(bowl, 'revolve', { thin: { t: 2, side: 'in' } }), shell]];
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  for (const [name, c, vol] of cases) {
    await load(c.part);
    r = await read();
    ok(!r.bad.length && r.krn && !r.krn.fallback && nearRel(r.vol, vol, 1e-6), `${name}: ${r.vol?.toFixed(4)} (${vol.toFixed(4)}), engine ${r.krn?.engine ?? 'none'}${r.krn?.fallback ? ' fell back' : ''} ${r.bad}`);
  }
  await shot('mw168-7-exact');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); if (p.on) delete p.on['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); });
  console.log('\n== OpenCascade override (test-only)');
  await exactInit(ctx);
  await h.open();
  await pc(() => window.partcraft.exactReady());
  for (const [name, c, vol] of cases) {
    await load(c.part);
    r = await read();
    ok(!r.bad.length && nearRel(r.vol, vol, 1e-6), `${name}: ${r.vol?.toFixed(4)} (${vol.toFixed(4)}) ${r.bad}`);
  }
  const other = h.problems.filter((x) => !/status of 429/.test(x));
  if (limited.length) console.log(`  note ${limited.length} requests answered 429 (rate limit): ${[...new Set(limited)].slice(0, 5).join(', ')}`);
  ok(!other.length, 'no page errors ' + other.slice(0, 4).join(' | '));
} catch (e) { await h.failed(e); }
await h.finish();
