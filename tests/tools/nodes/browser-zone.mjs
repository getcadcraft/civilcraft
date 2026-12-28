/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-zone.mjs — the Repeat zone (MW.128) in a host's real Nodes window, used by tools/{modelcraft,partcraft}-test/browser-nodes.mjs.
 * Everything a person does is done with the mouse and keyboard (palette, dragged wires, typed numbers, Undo); node places are set by code so
 * the drags are predictable.
 *   await zoneSteps({ page, ok, win, shot, reopen })   win = a JS expression for the nodes window object; reopen() = save, reload the page,
 *     open the saved file and show the Nodes window again
 */
export async function zoneSteps({ page, ok, win, shot, reopen }) {
  const W = '[data-nodes-window]';
  const json = () => page.evaluate(`${win}.panel.graph.toJSON()`);
  const settle = () => page.waitForTimeout(150);
  const set = async (j) => { await page.evaluate(`${win}.panel.set(${JSON.stringify(j)})`); await page.evaluate(`${win}.panel.fit()`); await settle(); };
  const place = async (at) => { const j = await json(); for (const n of j.nodes) if (at[n.id]) n.pos = at[n.id]; await set(j); };
  const center = async (sel) => { const b = await page.locator(`${W} ${sel}`).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const drag = async (from, fp, to, tp) => {
    const [x0, y0] = await center(`[data-nd-out="${from}|${fp}"]`), [x1, y1] = await center(`[data-nd-in="${to}|${tp}"]`);
    await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 }); await page.mouse.move(x1, y1, { steps: 4 }); await page.mouse.up(); await settle();
  };
  const type = async (id, label, v) => { const f = page.locator(`${W} [data-nd-node="${id}"] input[aria-label="${label}"]`); await f.fill(v); await f.press('Tab'); await settle(); };
  const foot = async (id) => (await page.textContent(`${W} [data-nd-node="${id}"] .nd-foot`)).trim();
  const zs = (id) => page.evaluate(`${win}.panel.result.values['${id}'].all1.map((p) => p[2]).join()`);
  const status = async () => (await page.textContent(`${W} .nd-status`)).trim();
  const pick = async (sel) => { await page.click(`${W} ${sel}`); await settle(); };
  const newest = async (type_) => (await json()).nodes.filter((n) => n.type === type_).pop().id;

  console.log('== Repeat zone (MW.128): a point moved 200 mm each pass');
  await set({ format: 'cadcraft-nodes', version: 1, nodes: [], wires: [] });
  await page.fill(`${W} .nd-search`, 'repeat');
  const names = await page.$$eval(`${W} .nd-add`, (b) => b.map((x) => x.textContent));
  ok(names.includes('Repeat') && names.includes('Repeat zone') && !names.some((n) => /start|end/i.test(n)), 'the list has "Repeat" and one "Repeat zone" entry: ' + names.join(' | '));
  await page.fill(`${W} .nd-search`, '');
  await pick('[data-nd-zone]');
  const s = await newest('repeat_start'), e = await newest('repeat_end');
  ok((await json()).nodes.length === 2 && (await json()).nodes[1].params.start === s, 'one click adds the start and the end, paired');
  ok(await page.isVisible(`${W} [data-nd-frame="${s}"]`), 'a tinted frame is drawn round the pair');
  await pick('[data-nd-add="point"]'); await pick('[data-nd-add="move"]');
  const p = await newest('point'), mv = await newest('move');
  await place({ [p]: [0, 0], [s]: [240, 0], [mv]: [480, 0], [e]: [720, 0] });
  await drag(p, 'out', s, 'value1'); await drag(s, 'value1', mv, 'geometry'); await drag(mv, 'out', e, 'value1');
  ok((await json()).wires.length === 3, 'point → start → move → end, wired with the mouse');
  await type(mv, 'By x', '0'); await type(mv, 'By z', '200');
  ok(await zs(e) === '200,400,600,800,1000', 'count 5: All 1 holds five points 200 mm apart, the last at 1000 mm: ' + await zs(e));
  ok(/^5 passes · .*All 1: list of 5/.test(await foot(e)), 'the end says so: ' + await foot(e));
  const tip = await page.getAttribute(`${W} [data-nd-node="${e}"] .nd-foot`, 'title');
  ok(tip.includes('(0, 0, 200)') && tip.includes('(0, 0, 1000)'), 'pointing at it lists the passes');
  const frame = await page.locator(`${W} [data-nd-frame="${s}"]`).boundingBox(), inner = await page.locator(`${W} [data-nd-node="${mv}"]`).boundingBox(), outer = await page.locator(`${W} [data-nd-node="${p}"]`).boundingBox();
  ok(frame.x <= inner.x && frame.x + frame.width >= inner.x + inner.width && outer.x < frame.x, 'the frame holds the Move node and not the Point that feeds the zone');
  await page.click(`${W} [data-nd-eye="${e}"]`);
  await page.waitForFunction(`(() => { const b = ${win}.display.bounds(); return !!b && Math.abs(b.max[2] - 1000) < 1e-6; })()`);
  ok(true, 'the end\'s eye draws the points up to 1000 mm in the view');
  await shot('zone-1-points');
  await type(s, 'Count', '8');
  ok((await zs(e)).split(',').length === 8 && /^8 passes/.test(await foot(e)), 'count 8: eight points: ' + await zs(e));
  await pick('[data-nd-act="undo"]');
  ok((await zs(e)).split(',').length === 5, 'Undo: five again');

  console.log('== Refusals');
  await pick('[data-nd-add="xyz"]'); await pick('[data-nd-zone]');
  const x = await newest('xyz'), s2 = await newest('repeat_start'), e2 = await newest('repeat_end');
  await place({ [x]: [480, 380], [s2]: [720, 380], [e2]: [960, 380] });
  const before = (await json()).wires.length;
  await drag(mv, 'out', x, 'point');
  const out = await status();
  ok((await json()).wires.length === before && out.includes('inside a repeat zone'), 'a wire from the zone straight out is refused: ' + out);
  await page.waitForTimeout(4300);
  await drag(mv, 'out', s2, 'value1');
  const nest = await status();
  ok((await json()).wires.length === before && nest.includes('cannot sit inside another repeat zone'), 'a second start inside the zone is refused: ' + nest);
  await shot('zone-2-refused');
  for (const id of [x, s2, e2]) await pick(`[data-nd-del="${id}"]`);

  console.log('== Save, reload');
  await reopen();
  ok((await json()).nodes.length === 4 && (await json()).wires.length === 3 && await zs(e) === '200,400,600,800,1000' && /^5 passes/.test(await foot(e)), 'the zone and its result are back: ' + await zs(e));
  ok(await page.isVisible(`${W} [data-nd-frame="${s}"]`), 'and its frame');

  console.log('== A number halved until it settles; the script form');
  await set({ format: 'cadcraft-nodes', version: 1, nodes: [], wires: [] });
  await pick('[data-nd-add="number"]'); await pick('[data-nd-zone]'); await pick('[data-nd-add="multiply"]');
  const n = await newest('number'), s3 = await newest('repeat_start'), e3 = await newest('repeat_end'), mu = await newest('multiply');
  await place({ [n]: [0, 0], [s3]: [240, 0], [mu]: [480, 0], [e3]: [720, 0] });
  await type(n, 'Value', '1');
  await drag(n, 'out', s3, 'value1'); await drag(s3, 'value1', mu, 'a'); await drag(mu, 'out', e3, 'value1');
  await type(mu, 'B', '0.5'); await type(s3, 'Count', '50'); await type(e3, 'Tolerance', '0.01');
  ok((await foot(e3)).startsWith('stopped at pass 7: change below 0.01'), 'tolerance 0.01 stops early and says where: ' + await foot(e3));
  await shot('zone-3-tolerance');
  await pick('[data-nd-act="script"]');
  const text = await page.inputValue(`${W} textarea`);
  ok(/^for \w+_pass = 1:min\(50, 20000\) % loop$/m.test(text), 'the script view writes the zone as a for loop');
  await pick('[data-nd-act="apply"]');
  ok((await foot(e3)).startsWith('stopped at pass 7') && (await json()).wires.length === 3, 'and reads it back to the same zone');
}
