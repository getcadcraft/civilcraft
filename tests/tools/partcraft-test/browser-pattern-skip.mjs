#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-pattern-skip.mjs — MW.5 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium): skip single
 * copies of a linear and a circular pattern. Typed list, the tick boxes, a click on a copy in the 3D view, undo, count shrinking and
 * growing back, spacing edits, save and open again; first on the mesh kernel, then with Exact Solids on (the same checks, volumes
 * against the same closed forms, the engine named from the page).
 *   PC_EXACT=0 node tools/partcraft-test/browser-pattern-skip.mjs [--state <file>] [--out <dir>]
 * (An init script sets localStorage cc-autofocus off, as the other area checks do.)
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, built, shot } = h;
const BLOCK = 10 * 5 * 4;   // x 0..10, y 0..5, depth 4
const numbers = {};
const near = (a, b, r = 1e-4) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));

const read = (id) => pc((id) => {
  const w = window.partcraft, r = w.regen, f = w.part.features.find((x) => x.id === id);
  return {
    vol: r.stats?.volume ?? null, max: r.stats?.bbox.max, min: r.stats?.bbox.min,
    bad: [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => k + ': ' + x.message),
    skip: f && f.skip ? [...f.skip] : null, count: f && f.count,
    krn: r.krn ? { engine: r.krn.engine, method: r.krn.method, fallback: r.krn.fallback || null } : null,
    faces: (r.faces || []).map((x) => x.name),
    text: document.querySelector('[data-skip-text]')?.value ?? null,
    note: document.querySelector('[data-skip-note]')?.textContent ?? null,
    ticks: [...document.querySelectorAll('[data-skip-copy]')].map((l) => [+l.dataset.skipCopy, l.querySelector('input').checked]),
    status: document.querySelector('[data-status]')?.textContent || '',
  };
}, id);
const proj = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
const copyNums = (r, id) => [...new Set(r.faces.map((n) => { const m = new RegExp('@' + id + '#(\\d+)').exec(n); return m ? +m[1] : 0; }).filter(Boolean))].sort((a, b) => a - b);

async function suite(label, P, S) {
  const front = { kind: 'base', name: 'front' };
  const load = async (part) => { await pc(([t]) => window.partcraft.openText(t, 'MW5.partcraft.json'), [P.toJSON(part)]); await built(); };
  const mk = (type, props, x0 = 0) => {
    const part = P.newPart('Skip');
    const sk = S.newSketch(); S.addRect(sk, [x0, 0], [x0 + 10, 5]);
    const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk });
    const e = P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 4 });
    const p = P.addFeature(part, type, { seeds: [e.id], ...props });
    return { part, p };
  };
  const select = async (id) => { await page.click(`.pc-tree [data-id="${id}"]`); await page.waitForTimeout(80); };
  const typed = async (txt) => { const b = page.locator('[data-skip-text]'); await b.fill(txt); await b.dispatchEvent('change'); await built(); };
  const countField = async (n) => { const c = page.getByLabel('Count', { exact: true }); await c.fill(String(n)); await c.dispatchEvent('change'); await built(); };

  console.log(`\n== ${label}: linear pattern, 5 blocks 20 mm apart`);
  const { part, p } = mk('lpattern', { count: 5, spacing: 20, dir: { kind: 'world', axis: 'x' } });
  await load(part);
  let r = await read(p.id);
  const engine = r.krn ? `${r.krn.engine}/${r.krn.method}` : 'mesh (no krn)';
  numbers[label] = { engine };
  ok(r.bad.length === 0 && near(r.vol, 5 * BLOCK), `[${label}] built by ${engine}: 5 blocks, volume ${r.vol} (want ${5 * BLOCK}); copies in the face names: ${copyNums(r, p.id)}`);
  await select(p.id);
  ok(await page.locator('[data-skip-text]').count() === 1 && await page.locator('[data-skip-copy]').count() === 4 && await page.locator(`[data-skip-pick="${p.id}"]`).count() === 1, 'the panel has the Skip copies box, 4 tick boxes (copies 1 to 4) and the "Click copies in the view" button');
  await shot(`skip-${label}-1-panel`);

  await typed('2, 4');
  r = await read(p.id);
  ok(r.bad.length === 0 && near(r.vol, 3 * BLOCK) && JSON.stringify(r.skip) === '[2,4]', `[${label}] typed "2, 4": volume ${r.vol} = 3 blocks (${3 * BLOCK}), file field skip ${JSON.stringify(r.skip)}`);
  ok(JSON.stringify(copyNums(r, p.id)) === '[1,3]', `[${label}] copies left in the model: ${copyNums(r, p.id)} (1 and 3)`);
  ok(JSON.stringify(r.ticks.filter(([, c]) => c).map(([n]) => n)) === '[2,4]' && /Copies built: 2; skipped: 2/.test(r.note || ''), `the tick boxes show copies ${r.ticks.filter(([, c]) => c).map(([n]) => n)} ticked; the note says "${r.note}"`);
  numbers[label].typed = r.vol;
  await shot(`skip-${label}-2-typed`);

  // tick box
  await page.locator('[data-skip-copy="1"] input').check(); await built();
  r = await read(p.id);
  ok(near(r.vol, 2 * BLOCK) && JSON.stringify(r.skip) === '[1,2,4]', `[${label}] tick Copy 1: volume ${r.vol} = 2 blocks, skip ${JSON.stringify(r.skip)}`);
  await page.locator('[data-skip-copy="1"] input').uncheck(); await built();
  r = await read(p.id);
  ok(near(r.vol, 3 * BLOCK) && JSON.stringify(r.skip) === '[2,4]', `[${label}] untick Copy 1: back to 3 blocks (${r.vol})`);

  // undo / redo
  await pc(() => window.partcraft.undoRedo(true)); await built();
  r = await read(p.id);
  ok(near(r.vol, 2 * BLOCK) && JSON.stringify(r.skip) === '[1,2,4]', `[${label}] undo of the untick: skip ${JSON.stringify(r.skip)}, volume ${r.vol}`);
  await pc(() => window.partcraft.undoRedo(false)); await built();
  r = await read(p.id);
  ok(near(r.vol, 3 * BLOCK), `[${label}] redo: 3 blocks again`);

  // count shrinks and grows back
  await select(p.id);
  await countField(3);
  r = await read(p.id);
  ok(near(r.vol, 2 * BLOCK) && JSON.stringify(r.skip) === '[2,4]', `[${label}] count 3: copy 2 stays skipped, 4 is beyond the count: volume ${r.vol} = 2 blocks; list kept ${JSON.stringify(r.skip)}`);
  await select(p.id);
  const beyond = await read(p.id);
  ok(/beyond the count: 4/.test(beyond.note || ''), `the note says what happened to 4: "${beyond.note}"`);
  await countField(5);
  r = await read(p.id);
  ok(near(r.vol, 3 * BLOCK), `[${label}] count 5 again: copies 2 and 4 skipped again, volume ${r.vol}`);
  // spacing edit
  await select(p.id);
  const sp = page.getByLabel('Spacing (mm)'); await sp.fill('30'); await sp.dispatchEvent('change'); await built();
  r = await read(p.id);
  ok(near(r.vol, 3 * BLOCK) && near(r.max[0], 100, 1e-3) && JSON.stringify(r.skip) === '[2,4]', `[${label}] spacing 30: still copies 1 and 3 only (x to ${r.max[0]}, copy 3 is at 90 to 100), volume ${r.vol}`);
  await sp.fill('20'); await sp.dispatchEvent('change'); await built();

  // click in the view
  await typed('');
  r = await read(p.id);
  ok(near(r.vol, 5 * BLOCK) && r.skip === null, `[${label}] emptied: all 5 blocks, no skip field in the part (${JSON.stringify(r.skip)})`);
  await select(p.id);
  await page.click(`[data-skip-pick="${p.id}"]`);
  const cands = await pc((id) => window.partcraft.regen.faces.filter((f) => new RegExp('@' + id + '#3\\b').test(f.name)).map((f) => ({ at: f.at, n: f.n })), p.id);
  let clicked = false;
  for (const c of cands) {
    const [x, y] = await proj(c.at);
    await page.mouse.click(x, y); await page.waitForTimeout(150); await built();
    r = await read(p.id);
    if (r.skip && r.skip.includes(3)) { clicked = true; break; }
  }
  ok(clicked && JSON.stringify(r.skip) === '[3]' && near(r.vol, 4 * BLOCK), `[${label}] clicking copy 3 in the view (${cands.length} faces tried): skip ${JSON.stringify(r.skip)}, volume ${r.vol} = 4 blocks; status "${r.status.slice(0, 80)}"`);
  numbers[label].clicked = r.vol;
  await shot(`skip-${label}-3-clicked`);
  // a click on the original is refused in words
  const orig = await pc((id) => window.partcraft.regen.faces.filter((f) => !/@/.test(f.name)).map((f) => f.at), p.id);
  let said = false;
  for (const a of orig) { const [x, y] = await proj(a); await page.mouse.click(x, y); await page.waitForTimeout(120); const s = (await read(p.id)).status; if (/not a copy made by/.test(s)) { said = true; break; } }
  ok(said, `[${label}] a click on the original block: the page says it is not a copy`);
  await page.click(`[data-skip-pick="${p.id}"]`);   // stop

  // save and open again
  const text = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const j = JSON.parse(text);
  ok(j.version === 8 && JSON.stringify(j.features.find((f) => f.type === 'lpattern').skip) === '[3]', `[${label}] saved file: version ${j.version}, skip ${JSON.stringify(j.features.find((f) => f.type === 'lpattern').skip)}`);
  await pc(() => window.partcraft.openText('{"format":"partcraft","version":2,"name":"x","units":"mm","resolution":64,"seq":1,"rollback":null,"features":[]}', 'empty.partcraft.json')); await built();
  await pc((t) => window.partcraft.openText(t, 'skip.partcraft.json'), text); await built();
  r = await read(p.id);
  ok(r.bad.length === 0 && near(r.vol, 4 * BLOCK) && JSON.stringify(r.skip) === '[3]', `[${label}] opened again: skip ${JSON.stringify(r.skip)}, volume ${r.vol}`);

  console.log(`\n== ${label}: circular pattern, 5 blocks round the Y axis`);
  const c = mk('cpattern', { count: 5, angle: 360, axis: { kind: 'world', axis: 'y' } }, 20);
  await load(c.part);
  r = await read(c.p.id);
  ok(r.bad.length === 0 && near(r.vol, 5 * BLOCK), `[${label}] 5 blocks round: volume ${r.vol}`);
  await select(c.p.id);
  await typed('3');
  r = await read(c.p.id);
  ok(near(r.vol, 4 * BLOCK) && JSON.stringify(r.skip) === '[3]' && JSON.stringify(copyNums(r, c.p.id)) === '[1,2,4]', `[${label}] skip copy 3: volume ${r.vol} = 4 blocks, copies in the model ${copyNums(r, c.p.id)}`);
  numbers[label].circular = r.vol;
  await typed('1-4');
  r = await read(c.p.id);
  ok(near(r.vol, BLOCK), `[${label}] "1-4": only the original is left (${r.vol})`);
  await typed('x');
  r = await read(c.p.id);
  ok(JSON.stringify(r.skip) === '[1,2,3,4]' && /not a copy number/.test(r.status), `[${label}] typing "x" changes nothing and says: "${r.status.slice(0, 90)}"`);
  await shot(`skip-${label}-4-circular`);
}

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
  const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  ok(await pc(() => !(window.ccExactSolids && window.ccExactSolids.on)), 'mesh kernel run: Exact Solids is off');
  await suite('mesh', P, S);
  ok(h.problems.length === 0, 'no console errors on the mesh kernel' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));

  console.log('\n== Exact Solids on');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  ok(await pc(() => !!(window.ccExactSolids && window.ccExactSolids.on)), 'the Exact Solids add-on is active');
  await pc(() => window.partcraft.exactReady && window.partcraft.exactReady());
  await suite('exact', P, S);
  ok(numbers.exact.engine !== 'mesh (no krn)' && /exact/.test(numbers.exact.engine), 'the exact run really was built by the exact engine: ' + numbers.exact.engine);
  console.log('NUMBERS ' + JSON.stringify(numbers));
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
