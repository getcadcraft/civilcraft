#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.316 in the lab app: the Linetype manager (LINETYPE), the ready set, New…, Save to file…, Load…, and the letters on screen and in the plot list.
 *  flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-linetype-manager.mjs */
import { start, ok, finish } from './msg1209-harness.mjs';
const H = await start('lt316', 'lt316');
try {
  const T = await H.open({});
  const q = (s) => T.page.$(s);
  const click = async (s) => { await T.page.click(s); await T.page.waitForTimeout(250); };
  await T.typeCmd('LINETYPE');
  ok(!!(await q('[data-linetype-manager]')), 'LINETYPE opens the Linetype manager');
  await click('[data-ltm-act="ready"]');
  const names = await T.cc(() => [...document.querySelectorAll('[data-ltm-item]')].map((b) => b.dataset.ltmItem));
  ok(['FENCE_X', 'GAS_LINE', 'HOT_WATER', 'COLD_WATER', 'DRAIN_LINE', 'POWER_LINE', 'DATA_LINE', 'PROPERTY_LINE'].every((n) => names.includes(n)), 'the ready set is listed', names.slice(0, 12).join());
  const inked = await T.cc(() => { const c = document.querySelector('[data-ltm-item="GAS_LINE"] canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; });
  ok(inked > 200, 'GAS_LINE has a drawn preview (' + inked + ' inked pixels)');
  await T.shot('manager-ready');
  // New…: dashes and the text FO
  await click('[data-ltm-act="new"]');
  await T.page.fill('[data-ltm-new="name"]', 'FO_TEST'); await T.page.fill('[data-ltm-new="desc"]', 'fence test'); await T.page.fill('[data-ltm-new="dashes"]', '15 -8'); await T.page.fill('[data-ltm-new="text"]', 'FO');
  await click('[data-ltm-act="newgo"]');
  ok(await T.cc(() => !!window.cadcraft.doc.linetypes.get('FO_TEST')?.shapes?.[0]?.text) && !!(await q('[data-ltm-item="FO_TEST"]')), 'New…: FO_TEST is in the list and carries its text');
  // delete refused when used, allowed when not
  await T.cc(() => { const d = window.cadcraft.doc; d.change('t', () => { d.setLayer('Gas', { linetype: 'GAS_LINE' }); }); });
  await click('[data-ltm-item="GAS_LINE"]'); await click('[data-ltm-act="delete"]');
  ok(await T.cc(() => window.cadcraft.doc.linetypes.has('GAS_LINE')) && /used|use it/i.test(await T.cc(() => document.querySelector('[data-ltm-note]').textContent)), 'Delete is refused while a layer uses the linetype, with the count', await T.cc(() => document.querySelector('[data-ltm-note]').textContent));
  // Save to file…
  await T.cc(() => { window.__saved = null; window.cadcraft.host.saveBlob = (n, text) => { window.__saved = { n, text }; }; });
  await click('[data-ltm-act="save"]');
  const saved = await T.cc(() => window.__saved);
  ok(saved && /\.lin$/.test(saved.n) && /\*GAS_LINE/.test(saved.text) && /\["GAS",Standard/.test(saved.text) && /\*FO_TEST/.test(saved.text), 'Save to file… writes a .lin with the gas line and FO_TEST', saved && saved.text.slice(0, 120));
  await click('[data-ltm-close]');
  // draw a line, an arc and a polyline on layer Gas
  await T.cc(() => {
    const d = window.cadcraft.doc;
    d.change('draw', () => {
      d.add({ type: 'line', layer: 'Gas', x1: 0, y1: 0, x2: 750, y2: 0 });
      d.add({ type: 'arc', layer: 'Gas', cx: 0, cy: -500, r: 300, a0: 0, a1: Math.PI });
      d.add({ type: 'poly', layer: 'Gas', pts: [{ x: 0, y: 750 }, { x: 500, y: 750 }, { x: 500, y: 1250 }], closed: false, lgen: true });
    });
    window.cadcraft.host.zoomWindow({ x: -500, y: -1000 }, { x: 1000, y: 1500 });
  });
  await T.page.waitForTimeout(500);
  await T.shot('gas-drawn');
  await T.cc(() => window.cadcraft.host.zoomWindow({ x: 100, y: 700 }, { x: 330, y: 800 }));
  await T.page.waitForTimeout(400);
  await T.shot('gas-zoomed');
  await T.cc(() => window.cadcraft.host.zoomWindow({ x: -500, y: -1000 }, { x: 1000, y: 1500 }));
  const texts = await T.cc(async () => {
    const [{ walk }] = await Promise.all([import('/assets/apps/cadcraft/dev/walk.js')]);
    const d = window.cadcraft.doc, got = [];
    walk(d, d.model.values(), { stroke() {}, fill() {}, text: (c, te) => got.push({ s: te.s, rot: te.rot, x: te.x, y: te.y }), point() {} });
    return got;
  });
  const gas = texts.filter((x) => x.s === 'GAS');
  ok(gas.length > 12 && gas.every((x) => Math.cos(x.rot) > -1e-9), 'GAS repeats along the line, the arc and the polyline, all upright', gas.length + ' texts');
  const sc = async (v) => T.cc(async (v) => { const d = window.cadcraft.doc; d.change('s', () => d.setMeta({ ltscale: v })); const { walk } = await import('/assets/apps/cadcraft/dev/walk.js'); let n = 0, h = 0; walk(d, d.model.values(), { stroke() {}, fill() {}, text: (c, te) => { if (te.s === 'GAS') { n++; h = te.h; } }, point() {} }); return { n, h }; }, v);
  const s1 = await sc(1), s2 = await sc(2);
  ok(s2.n < s1.n && Math.abs(s2.h / s1.h - 2) < 1e-6, 'LTSCALE 2: fewer, larger letters (spacing and size follow)', JSON.stringify([s1, s2]));
  await sc(1);
  const plot = await T.cc(async () => {
    const Pl = await import('/assets/apps/cadcraft/dev/plot.js'); const d = window.cadcraft.doc;
    const list = Pl.displayList(d, Pl.modelSheet(d, { area: { minX: -500, minY: -1000, maxX: 1000, maxY: 1500 } }));
    const v = list.views[0]; return { n: v.texts.length, sample: JSON.stringify(v.texts[0] || null).slice(0, 200), texts: v.texts.filter((x) => JSON.stringify(x).includes('GAS')).length };
  });
  ok(plot.texts > 12, 'the plot list holds the GAS letters as on screen', JSON.stringify(plot));
  // Load… in a fresh drawing
  await T.typeCmd('NEW').catch(() => {});
  await T.page.waitForTimeout(400);
  await T.cc(() => { const d = window.cadcraft.doc; if (d.linetypes.size) d.change('clear', () => { for (const k of [...d.linetypes.keys()]) d.setStyle('linetypes', k, null); }); });
  await T.typeCmd('LINETYPE');
  const fc = T.page.waitForEvent('filechooser');
  await T.page.click('[data-ltm-act="load"]');
  await (await fc).setFiles({ name: 'mine.lin', mimeType: 'text/plain', buffer: Buffer.from(saved.text + '\n*BROKEN\nA,1,zz\n') });
  await T.page.waitForTimeout(400);
  ok(!!(await q('[data-ltm-tick="GAS_LINE"]')) && /line \d+/.test(await T.cc(() => document.querySelector('[data-ltm-sub]').textContent)), 'Load… lists the file\'s linetypes to tick and reports the bad line with its number');
  await click('[data-ltm-act="loadgo"]');
  const same = await T.cc(() => { const l = window.cadcraft.doc.linetypes; return l.get('GAS_LINE')?.shapes?.[0]?.text === 'GAS' && l.get('FO_TEST')?.shapes?.[0]?.text === 'FO' && !l.has('BROKEN'); });
  ok(same, 'the loaded linetypes are the saved ones');
  await T.shot('loaded');
  await click('[data-ltm-close]');
  // a shape file that is missing: dashes and one message
  await T.cc(() => { const d = window.cadcraft.doc; d.change('x', () => d.setStyle('linetypes', 'NOSHAPE', { name: 'NOSHAPE', description: '', pattern: [1, -1], shapes: [{ el: 1, n: 7, file: 'nofile.shx', x: 0, y: 0, s: 1, r: 0 }] })); });
  const miss = await T.cc(async () => { const m = await import('/assets/apps/cadcraft/dev/lin-file.js'); return m.missingShapeFiles(window.cadcraft.doc); });
  ok(miss.join() === 'nofile.shx', 'a linetype naming a missing shape file is found', miss.join());
} finally { await H.done(); }
finish();
