/* SPDX-License-Identifier: Apache-2.0 */
// VX.5g (final polish): the calls of API 1.8 VX.8 the add-on adopts, each with its fallback: api.drawing.data (this drawing's swatches and the active artboard live
// in the file, with a one-time move from the device), api.strokes.set (caps, joins, dashes on screen), `hex` of api.layers, api.text.measure (widths), and the SVG
// export that now matches the screen's round caps and joins.
import { ok, near, done } from './h.mjs';
import { makeApi, makeDoc, addonPath } from './stub.mjs';
import { textWidth, fontEm } from '../../../public_html/assets/apps/cadcraft/dev/geom.js';

const mod = (p) => import(addonPath('lib/' + p));
const DA = await mod('appearance/dash.js'), SA = await mod('appearance/strokeapi.js'), LC = await mod('layercolor.js'), M = await mod('type/metrics.js'), DD = await mod('drawingdata.js');
let seq = 0;
async function boot(feat = {}, { doc = makeDoc(), pre } = {}) {
  const api = makeApi({ doc, feat });
  const real = api.storage.get; api.storage.get = (k) => real(k) ?? null;   // the app answers null for a key never set
  pre?.(api);
  const main = await import(addonPath('main.js') + '?final' + (++seq));
  main.activate(api);
  return { api, ctx: api.ctx, doc: api.doc };
}
const rectOf = async (api, a, b) => { await api.commands.run('VSRECT'); api.drive('rect', [{ type: 'down', ...a }, { type: 'move', ...b }, { type: 'up', ...b }]); };
/** What saving and opening does to a drawing: the entities and the add-on data go through JSON; ids are given out again from `base`. */
const reopen = (doc, base = 1) => {
  const next = makeDoc(); const saved = JSON.parse(JSON.stringify({ meta: doc.meta, layers: [...doc.layers.values()], ents: [...doc.entities.values()] }));
  next.meta = saved.meta;
  for (const l of saved.layers) next.layers.set(l.name, l);
  for (let i = 1; i < base; i++) next.add({ type: 'point', x: 0, y: 0 });   // shifts every id
  next.entities.clear();
  let id = base;
  for (const e of saved.ents) { next.entities.set(id, { ...e, id }); id++; }
  return next;
};

// ============================================================ 1. api.drawing.data
{
  const { api, ctx, doc } = await boot({ drawingData: true });
  ok(DD.drawingStore(api).has() && !DD.drawingStore(makeApi()).has(), 'the store is there only where the app has api.drawing.data');
  ctx.style.fill = '#ab12cd'; ctx.focus = 'fill';
  ctx.addSwatch(false);
  ok(doc.meta.addonData?.swatches?.join() === '#ab12cd', 'this drawing\'s swatch is in the drawing\'s own data');
  ok(!api.storage.has('swatches.d.' + (doc.meta.name || 'Drawing1')), 'and not on the device');
  ctx.style.fill = '#112233'; ctx.addSwatch(true);
  ok(api.storage.get('swatches').includes('#112233') && !doc.meta.addonData.swatches.includes('#112233'), 'the "All drawings" swatches stay on the device');
  ok(ctx.swatchSets().drawing.join() === '#ab12cd', 'read back');
  const writes = api.dataWrites; ctx.swatchSets(); ctx.swatchSets();
  ok(api.dataWrites === writes, 'reading writes nothing');
  // save, reopen: the swatches are back in a fresh session on a fresh drawing object
  const again = await boot({ drawingData: true }, { doc: reopen(doc, 7) });
  ok(again.ctx.swatchSets().drawing.join() === '#ab12cd', 'reopened: this drawing\'s swatches are back');
  again.ctx.removeSwatch('#ab12cd', false);
  ok(again.ctx.swatchSets().drawing.length === 0 && again.doc.meta.addonData.swatches.length === 0, 'removing keeps the (empty) list in the file');
}
{
  // the one-time move from the old per-device list
  const { api, ctx, doc } = await boot({ drawingData: true }, { pre: (a) => a.storage.set('swatches.d.Drawing1', ['#010203', '#040506']) });
  ok(ctx.swatchSets().drawing.join() === '#010203,#040506', 'old per-device swatches of this drawing are found');
  ok(doc.meta.addonData.swatches.join() === '#010203,#040506' && !api.storage.has('swatches.d.Drawing1'), 'and moved into the file, once (the device copy is removed)');
  const w = api.dataWrites; ctx.swatchSets(); ok(api.dataWrites === w, 'no second move');
  const o = await boot({ drawingData: true }, { pre: (a) => a.storage.set('swatches.d.Drawing1', ['#aaaaaa']), doc: (() => { const d = makeDoc(); d.meta.addonData = { swatches: ['#bbbbbb'] }; return d; })() });
  ok(o.ctx.swatchSets().drawing.join() === '#bbbbbb' && o.api.storage.has('swatches.d.Drawing1'), 'a file that already has swatches wins; the device list is left alone');
}
{
  // without the call: as before
  const { api, ctx, doc } = await boot({});
  ctx.style.fill = '#ab12cd'; ctx.focus = 'fill'; ctx.addSwatch(false);
  ok(api.storage.get('swatches.d.Drawing1')?.join() === '#ab12cd' && !doc.meta.addonData && ctx.swatchSets().drawing.join() === '#ab12cd', 'without api.drawing.data this drawing\'s swatches stay per device');
}
{
  // the active artboard
  const { api, ctx, doc } = await boot({ drawingData: true });
  api.zoomTo = () => {}; api.rulers.setOrigin = () => {};
  const b1 = ctx.boards.create(doc, { name: 'Cover', box: { x0: 0, y0: 0, x1: 100, y1: 100 } });
  const b2 = ctx.boards.create(doc, { name: 'Back', box: { x0: 200, y0: 0, x1: 300, y1: 100 } });
  ok(doc.meta.addonData.activeBoard?.name === 'Back' && doc.meta.addonData.activeBoard.id === b2, 'the new board is the active one, and the file says so');
  ctx.boards.setActive(b1);
  ok(doc.meta.addonData.activeBoard.name === 'Cover', 'choosing a board is kept');
  ctx.boards.rename(doc, b1, 'Front');
  ok(doc.meta.addonData.activeBoard.name === 'Front', 'a rename of the active board is kept');
  const same = await boot({ drawingData: true }, { doc: reopen(doc, 1) });
  ok(same.ctx.boards.active(same.doc).name === 'Front', 'reopened with the same ids: the active board is back');
  const moved = await boot({ drawingData: true }, { doc: reopen(doc, 40) });
  ok(moved.ctx.boards.active(moved.doc).name === 'Front' && moved.ctx.boards.activeId() === moved.ctx.boards.list(moved.doc).find((b) => b.name === 'Front').id, 'reopened with other ids: found by its name');
  const w = moved.api.dataWrites || 0; moved.ctx.boards.active(moved.doc); ok((moved.api.dataWrites || 0) === w, 'looking up the active board writes nothing');
  moved.ctx.boards.remove(moved.doc, moved.ctx.boards.activeId());
  ok(moved.ctx.boards.active(moved.doc).name === 'Back' && moved.doc.meta.addonData.activeBoard.name === 'Back', 'removing the active board moves it on, in the file too');
  {   // the app opens a file INTO the same drawing object (a new meta): the active board follows the file, not the old session
    const { api: a2, ctx: c2, doc: d2 } = await boot({ drawingData: true });
    a2.zoomTo = () => {}; a2.rulers.setOrigin = () => {};
    c2.boards.create(d2, { name: 'One', box: { x0: 0, y0: 0, x1: 10, y1: 10 } }); c2.boards.create(d2, { name: 'Two', box: { x0: 20, y0: 0, x1: 30, y1: 10 } });
    ok(c2.boards.active(d2).name === 'Two', 'the session\'s active board is the last made');
    const file = reopen(doc, 1);   // a file whose active board is "Front"
    d2.meta = file.meta; d2.entities.clear(); for (const [k, e] of file.entities) d2.entities.set(k, e);
    ok(c2.boards.active(d2).name === 'Front', 'opening a file into the same drawing object takes the file\'s active board');
  }
  ctx.boards.setActive(b2);
  const none = await boot({}, { doc: reopen(doc, 1) });
  ok(none.ctx.boards.active(none.doc)?.name === 'Front', 'without the call the active board is the first, as before (the file\'s note is not read)');
}

// ============================================================ 2. api.strokes.set
{
  ok(SA.strokeSpec(null) === null && SA.strokeSpec({}) === null && SA.strokeSpec({ lt: 'DASHED' }) === null, 'a plain line sends nothing');
  const s = SA.strokeSpec({ cap: 'square', join: 'miter', dash: [6, 3] }, 1);
  ok(s.cap === 'square' && s.join === 'miter' && s.miterLimit === 4 && s.dash.join() === '6,3', 'cap, join, the SVG\'s miter limit of 4 and the dash');
  ok(SA.strokeSpec({ join: 'bevel' }).cap === 'round' && SA.strokeSpec({ cap: 'butt' }).join === 'round', 'a missing cap or join is round, as the PDF and the screen have it');
  ok(SA.strokeSpec({ dash: [6, 3] }, 0.001).dash.join() === '6000,3000' && SA.strokeSpec({ dash: [0, 3] }).dash.join() === '0,3', 'the dash is in drawing units; a dot stays a dot');
  ok(SA.strokeSpec({ dash: [3, 0] }).dash === undefined, 'a dash with no gap is no dash');
  const sv = (sx) => DA.svgStrokeAttrs(sx, 1, true);
  ok(sv(null) === ' stroke-linecap="round" stroke-linejoin="round"' && sv({ dash: [6, 3] }) === ' stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="6 3"', 'the SVG says round where the screen is round');
  ok(sv({ cap: 'butt', join: 'miter' }) === ' stroke-linecap="butt" stroke-linejoin="miter"', 'and what was chosen where it was');
  ok(DA.svgStrokeAttrs(null, 1) === '' && DA.svgStrokeAttrs({ dash: [0, 3] }, 1) === ' stroke-dasharray="0 3" stroke-linecap="round"', 'the old call without the flag is as it was');
}
{
  const { api, ctx, doc } = await boot({ strokes: true });
  await rectOf(api, { x: 0, y: 0 }, { x: 40, y: 20 });
  const o = ctx.allObjects(doc)[0];
  ok(api.strokes.calls.length === 0, 'a plain object asks for nothing');
  api.select(o.ids); ctx.setStroke({ dp: 'dashed', cap: 'square', join: 'bevel' });
  const last = api.strokes.calls.at(-1);
  ok(last && last.spec.cap === 'square' && last.spec.join === 'bevel' && last.spec.dash.join() === '1.5,0.75', 'cap, join and the exact dash of a preset on the width 0.25 floor', JSON.stringify(last));
  ok(last.ids.every((id) => doc.get(id).type === 'spline'), 'only the strokes, not the fill');
  const now = ctx.allObjects(doc)[0];
  ok(now.ids.filter((id) => doc.get(id).type === 'spline').every((id) => doc.get(id).__stroke?.cap === 'square') && now.sx.lt === 'DASHED', 'the object carries it, and keeps its linetype as the fallback');
  api.select(now.ids); ctx.setWidth(2);
  const w = ctx.allObjects(doc)[0];
  ok(api.strokes.calls.at(-1).spec.dash.join() === '12,6', 'the preset dash scales with the width (2 mm: 12 and 6)', JSON.stringify(api.strokes.calls.at(-1)));
  api.select(w.ids); ctx.setStroke({ dp: 'custom', dash: [5, 2], join: 'miter' });
  const c = api.strokes.calls.at(-1).spec;
  ok(c.dash.join() === '5,2' && c.miterLimit === 4 && c.join === 'miter', 'a custom dash is sent as typed, with the miter limit');
  api.select(ctx.allObjects(doc)[0].ids); ctx.setStroke({ dp: 'solid', cap: 'round', join: 'round' });
  const solid = ctx.allObjects(doc)[0];
  ok(solid.sx === null || (!solid.sx.dash && !solid.sx.cap), 'back to a plain line: the record is plain', JSON.stringify(solid.sx));
  ok(solid.ids.every((id) => !doc.get(id).__stroke), 'and the screen style is gone with the rewritten object');
}
{
  const { api, ctx, doc } = await boot({});
  await rectOf(api, { x: 0, y: 0 }, { x: 40, y: 20 });
  api.select(ctx.allObjects(doc)[0].ids);
  let threw = false; try { ctx.setStroke({ dp: 'dashed', cap: 'square' }); } catch { threw = true; }
  ok(!threw && !api.strokes && ctx.allObjects(doc)[0].sx.cap === 'square', 'without api.strokes the record and the linetype are all there is, as before');
}

// ============================================================ 3. api.layers hex
{
  ok(LC.layerHex(5, '#0000ff') === '#0000ff' && LC.layerHex(40, '#123456') === '#123456', 'the app\'s hex is used when it has one');
  ok(LC.layerHex(7, '#000000') === null, 'ink with the app\'s black is still none');
  ok(LC.layerHex(40) === LC.layerHex(40, undefined) && /^#[0-9a-f]{6}$/.test(LC.layerHex(40)), 'without hex the add-on\'s own table answers');
  ok(LC.layerHex('#AABBCC', 'bad') === '#aabbcc', 'a bad hex is ignored');
  ok(LC.handlePaint(40, '#ffffff', '#1c77c3', '#800000') === '#800000' && LC.handlePaint(2, '#ffffff', '#1c77c3', '#ffff00') === '#1c77c3', 'the handle color: the app\'s hex, with the contrast rule');
  const { api } = await boot({ hex: (c) => (c === 7 ? '#000000' : '#336699') });
  ok(api.layers.get('0').hex === '#000000', 'the stub gives hex like the app');
}

// ============================================================ 5. api.text.measure
{
  const app = (ch, font) => { const e = { h: 1, wf: 1, ...(font ? { font } : {}) }; return textWidth(ch, e); };   // what api.text.measure's advances are (the app's own textWidth)
  M.resetMeasure(true);
  const table = (ch) => M.advance(ch) / 1000 * M.emOf('');
  let worst = 0;
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,-!?@&%()') worst = Math.max(worst, Math.abs(table(ch) - app(ch, '')));
  ok(worst < 1e-12, 'on the built-in face the table and the app\'s measure agree to 1e-12 (the em ratio is the same)', String(worst));
  M.useAppMeasure(app);
  ok(near(M.lineWidth('Hamburgefons', 10, 1, ''), textWidth('Hamburgefons', { h: 10, wf: 1 }), 1e-12), 'a line is the app\'s width');
  ok(near(M.lineWidth('Hamburgefons', 10, 1, 'Times New Roman'), textWidth('Hamburgefons', { h: 10, wf: 1, font: 'Times New Roman' }), 1e-12), 'on another face the app\'s table and its per-face capital ratio');
  ok(!near(M.lineWidth('Hamburgefons', 10, 1, 'Times New Roman'), M.lineWidth('Hamburgefons', 10, 1, ''), 1e-3) && near(M.emOf('Times New Roman'), 1), 'faces differ; the add-on guesses no ratio');
  ok(near(M.lineWidth('abc', 10, 2, ''), 2 * M.lineWidth('abc', 10, 1, ''), 1e-12), 'the width factor still scales');
  M.useAppMeasure((ch) => { throw new Error('no'); });
  ok(near(M.lineWidth('abc', 10, 1, ''), (M.advance('a') + M.advance('b') + M.advance('c')) / 1000 * 10 * M.emOf(''), 1e-12), 'a measure that throws falls back to the table');
  M.useAppMeasure(null); M.resetMeasure(true);
  ok(near(M.lineWidth('Hamburgefons', 10, 1, ''), textWidth('Hamburgefons', { h: 10, wf: 1 }), 1e-9), 'back to the table: same width on the built-in face');
  // through the add-on: a text on a path takes the app's letter widths when the app has the call
  const calls = [];
  const { api } = await boot({ measure: (text, o) => { calls.push([text, o]); return { width: 0, advances: [0.5] }; } });
  ok(M.advance('x') === 500 && M.emOf('') === 1, 'activating the add-on with api.text.measure hands the widths to the app');
  api.deact?.();
  M.resetMeasure(true);
  ok(M.emOf('') > 1.3, 'switching it off gives them back');
  ok(fontEm(undefined) > 1, 'sanity: the app\'s em ratio');
}

// ============================================================ files and text
{
  const src = (p) => import('node:fs').then((f) => f.readFileSync(addonPath(p), 'utf8'));
  const main = await src('main.js');
  ok(/useAppMeasure\(typeof api\.text\?\.measure === 'function'/.test(main), 'main.js feature-detects api.text.measure');
  const model = await src('lib/model.js');
  ok(/applyStrokes\(api,/.test(model), 'objects are written through applyStrokes');
}
done();
