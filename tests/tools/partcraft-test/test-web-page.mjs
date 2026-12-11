#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-web-page.mjs — 0.14 MW.157 (Save as a web page; web-page.js): the grid's values and limits, a combination that cannot be
 * built kept as such, the same mesh stored once, the page's CSP and no request in what we put in it, the meshes read back from
 * the page equal to the built ones, the three writers giving the same bytes in the page's modules as in export.js, the choices
 * kept with the part, and the open part left alone. Mesh kernel; a few seconds.
 *   node tools/partcraft-test/test-web-page.mjs [--verbose]    (or runWebPageTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { boxWithHole } from './web-page-fixture.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const THREE_DIR = path.join(REPO, 'public_html/assets/vendor/three/current/');

export const nodeLoad = async (b) => {
  if (b.licence) return fs.readFileSync(THREE_DIR + 'LICENSE', 'utf8');
  if (b.own) return fs.readFileSync(DEV + b.own, 'utf8');
  if (b.file) return fs.readFileSync(THREE_DIR + b.file, 'utf8');
  return fs.readFileSync(THREE_DIR + (b.spec === 'three' ? 'three.module.js' : b.spec.replace('three/addons/', 'addons/')), 'utf8');
};

export async function runWebPageTests({ ok, section }) {
  const P = await import(DEV + 'part.js');
  const K = await import(DEV + 'kernel.js');
  const X = await import(DEV + 'export.js');
  const W = await import(DEV + 'web-page.js');
  const { cleanWebPage } = await import(DEV + 'web-page-keep.js');
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
  const M = await Module(); M.setup();
  const build = async (p) => K.regenerate(p, M);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const eq = (a, b) => a.length === b.length && Buffer.from(a).equals(Buffer.from(b));
  const { part } = await boxWithHole();
  const pick = (name, min, max, steps) => ({ name, min, max, steps });

  section('save as a web page: the grid (web-page.js)');
  const plan = W.planGrid(part, [pick('width', 20, 60, 5), pick('hole', 4, 10, 4)]);
  ok(!plan.errors.length && plan.combos.length === 20 && same(plan.axes[0].values, [20, 30, 40, 50, 60]) && same(plan.axes[1].values, [4, 6, 8, 10]) && plan.axes[0].unit === 'mm', 'width 20 to 60 in 5 and hole 4 to 10 in 4: 20 parts, in mm');
  ok(same(plan.combos[1].overrides, { width: 20, hole: 6 }) && same(plan.combos[4].index, [1, 0]), 'the first slider changes slowest');
  ok(same(W.planGrid(part, [pick('width', 20, 60, 2)]).axes[0].values, [20, 40, 60]), "the part's own value is added when it lies inside the range");
  ok(same(W.planGrid(part, [pick('width', 50, 60, 3)]).axes[0].values, [50, 55, 60]) && same(W.planGrid(part, [pick('hole', 1, 2, 4)]).axes[0].values, [1, 1.3333, 1.6667, 2]), 'and not when it lies outside; steps are rounded to 4 decimals');
  const big = W.planGrid(part, [pick('width', 20, 60, 12), pick('height', 5, 20, 12), pick('hole', 2, 12, 12)]);
  ok(big.combos.length === 0 && /150/.test(big.errors.join(' ')), `12 × 12 × 12 is refused in words: "${big.errors[0]}"`);
  ok(W.planGrid(part, [pick('width', 20, 60, 1)]).errors.length === 1 && W.planGrid(part, [pick('width', 20, 60, 13)]).errors.length === 1 && W.planGrid(part, [pick('width', 60, 20, 3)]).errors.length === 1, 'steps outside 2 to 12 and a range backwards are refused');
  ok(W.planGrid(part, [pick('nope', 1, 2, 2)]).errors.length === 1 && W.planGrid(part, [pick('width', 1, 2, 2), pick('width', 1, 2, 2)]).errors.length === 1 && W.planGrid(part, []).errors.length === 1, 'an unknown name, a name twice and nothing picked are refused');
  const bare = structuredClone(part); delete bare.params;
  ok(W.planGrid(bare, [pick('width', 20, 60, 3)]).errors.length === 1 && W.drivingParams(bare).length === 0, 'a part with no parameters is refused');
  ok(W.estimate(plan, K.regenerate(part, M).mesh) > W.estimate({ combos: [] }, null), 'the estimate grows with the parts');

  section('save as a web page: the file');
  const before = P.toJSON(part);
  const now = new Date('2026-12-07T10:00:00Z');
  const fail = W.planGrid(part, [pick('width', 20, 60, 3), pick('hole', 6, 30, 2)]);
  const res = await W.buildPage(part, fail, { build, load: nodeLoad, now, lang: 'en' });
  ok(P.toJSON(part) === before, 'the open part is not changed');
  const dataOf = (html) => JSON.parse(html.match(/<script type="application\/json" id="wp-data">([\s\S]*?)<\/script>/)[1]);
  const data = dataOf(res.html);
  ok(res.failed.length === 1 && /width 20, hole 30/.test(res.failed[0].label) && res.built === 5 && data.parts[1].m === -1 && data.parts[1].why, `width 20 with a 30 hole leaves nothing: kept as "cannot be built" (${res.failed[0]?.why}), the other 5 written`);
  const b64 = (s, T) => { const u = Buffer.from(s, 'base64'); return new T(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength)); };
  let allEqual = true;
  fail.combos.forEach((c, i) => {
    if (data.parts[i].m < 0) return;
    const mesh = K.regenerate(W.comboPart(part, c).part, M).mesh, m = data.meshes[data.parts[i].m];
    const Pp = b64(m.P, Float32Array), I = b64(m.I, m.w === 16 ? Uint16Array : Uint32Array);
    if (!(Pp.length === mesh.positions.length && Pp.every((x, k) => x === mesh.positions[k]) && I.length === mesh.indices.length && I.every((x, k) => x === mesh.indices[k]))) allEqual = false;
  });
  ok(allEqual, 'every mesh read back from the page equals the one built');
  ok(data.parts[0].size[0] === 20 && data.parts[4].size[0] === 60 && data.parts[0].size[2] === 10 && data.parts[0].volume < data.parts[4].volume, 'the size and volume of each are kept');
  ok(same(data.start, [1, 0]), "the sliders start at the part's own values");
  ok(res.html.includes(`<meta http-equiv="Content-Security-Policy" content="${W.PAGE_CSP}">`) && W.PAGE_CSP.startsWith("default-src 'none'") && !/https?:/.test(W.PAGE_CSP), 'the page forbids every request');
  const shell = res.html.replace(/<script[\s\S]*?<\/script>/g, '');
  ok(!/https?:\/\/|\ssrc=|@import|url\(/.test(shell) && !/href="(?!data:)/.test(shell), 'the markup and style name no address');
  const mods = JSON.parse(res.html.match(/id="wp-modules">([\s\S]*?)<\/script>/)[1]);
  const ours = mods.filter((m) => m.key.startsWith('@wp/') || m.key === '@il/app').map((m) => m.source).join('\n');
  ok(!/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|importScripts/.test(ours), 'our own scripts in the page ask for nothing');
  ok(res.html.includes('The MIT License') && /three\.js: MIT License/.test(res.html), "three.js's licence travels with it");

  const twin = structuredClone(part); twin.params.vars.push({ name: 'spare', expr: '1' });
  const t2 = await W.buildPage(twin, W.planGrid(twin, [pick('spare', 1, 3, 3)]), { build, load: nodeLoad, now });
  ok(t2.built === 3 && t2.meshes === 1 && dataOf(t2.html).meshes.length === 1, 'three positions with one and the same mesh store it once');

  const odd = structuredClone(part); odd.name = '</script><img src=x onerror=alert(1)>';
  const t3 = await W.buildPage(odd, W.planGrid(odd, [pick('hole', 4, 6, 2)]), { build, load: nodeLoad, now });
  ok(!t3.html.includes('<img src=x') && dataOf(t3.html).name === odd.name, 'a part name cannot close the script or become markup');
  let n = 0;
  const stop = await W.buildPage(part, plan, { build, load: nodeLoad, cancelled: () => ++n > 3 });
  ok(stop.cancelled === true && !stop.html, 'Cancel stops with nothing made');

  const cfg = structuredClone(part);
  cfg.configs = { rows: [{ name: 'Small', values: { width: 20, hole: 4 } }, { name: 'Wide', values: { width: 60, hole: 8 } }, { name: 'Gone', values: { width: 20, hole: 30 } }], active: 'Wide' };
  const cp = W.planConfigs(cfg, ['Small', 'Wide', 'Gone']);
  const t4 = await W.buildPage(cfg, cp, { build, load: nodeLoad, now });
  const d4 = dataOf(t4.html);
  ok(d4.mode === 'configs' && same(d4.axes[0].values, ['Small', 'Wide', 'Gone']) && same(d4.start, [1]) && t4.built === 2 && d4.parts[2].m === -1, 'configurations: a list of the three names, starting at the active one');
  ok(W.planConfigs(cfg, []).errors.length === 1 && W.planConfigs(part).errors.length === 1, 'no configuration picked, or none saved, is refused');

  section("save as a web page: the writers in the page are export.js's");
  const dir = path.join(REPO, 'tmp/partcraft-test/web-page-modules');
  fs.mkdirSync(dir, { recursive: true });
  const file = (key) => key.replace(/[@/]/g, '_') + '.mjs';
  const names = Object.fromEntries(mods.map((m) => [m.key, './' + file(m.key)]));
  const { rewriteImports } = await import(DEV + 'illustrate/viewer-data.js');
  for (const m of mods) fs.writeFileSync(path.join(dir, file(m.key)), rewriteImports(m.source, names));
  const page = await import(pathToFileURL(path.join(dir, file('@il/app'))).href);
  const mesh = K.regenerate(part, M).mesh;
  const own = data.meshes[data.parts[3].m];
  const read = page.meshOf(own);
  ok(read.positions.length > 0 && read.indices.length % 3 === 0, 'the page reads its own mesh');
  ok(eq(page.writeFile('stl', mesh, 'Box', now.toISOString()).data, X.stlBinary(mesh, 'Box')), 'STL: the same bytes');
  ok(eq(page.writeFile('3mf', mesh, 'Box', now.toISOString()).data, X.threeMf(mesh, 'Box')), '3MF: the same bytes');
  ok(page.writeFile('step', mesh, 'Box', now.toISOString()).data === X.stepFaceted(mesh, 'Box', { date: now }).text, 'STEP: the same text');

  section('save as a web page: the choices kept with the part');
  const kept = { mode: 'sliders', picks: [pick('width', 20, 60, 5)] };
  const saved = structuredClone(part); saved.webPage = kept;
  const back = P.readPart(P.toJSON(saved));
  ok(same(back.webPage, kept) && JSON.parse(P.toJSON(saved)).version === JSON.parse(before).version, 'saved and read back, and the file version is the same as without them');
  ok(P.readPart(before).webPage === undefined, 'a part without them opens as before');
  ok(cleanWebPage({ mode: 'x', picks: [pick('a', 1, 2, 99), { name: 5 }] }) === null && cleanWebPage('no') === null && cleanWebPage({ picks: [], configs: ['A', 3] }).configs.length === 1, 'bad entries in a file are left out');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let pass = 0, failed = 0;
  const verbose = process.argv.includes('--verbose');
  await runWebPageTests({ ok: (c, m) => { if (c) { pass++; if (verbose) console.log('  ok   ' + m); } else { failed++; console.log('  FAIL ' + m); } }, section: (s) => console.log('\n== ' + s) });
  console.log(`\n${pass} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
