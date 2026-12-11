#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** FX.841 (s-2499): BLOCKEDIT (BE) takes the selected block, a name (or its beginning), Pick, and Enter takes the default it shows;
 *  a double-click on a block gets there the same way.   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-cad-blockedit-1206.mjs */
import { start, ok, finish } from './msg1206-harness.mjs';
const H = await start('msg1206cada', 'cad-blockedit');
const t0 = Date.now();
try {
  const T = await H.open({});
  await T.cc(() => {
    const d = window.cadcraft.doc;
    d.change('t', () => {
      for (const n of ['Door', 'DoorLeaf', 'Window', 'Chair']) d.defineBlock({ name: n, base: { x: 0, y: 0 }, entities: [{ type: 'line', x1: 0, y1: 0, x2: 10, y2: 0 }, { type: 'line', x1: 0, y1: 0, x2: 0, y2: 6 }] });
      d.defineBlock({ name: 'Tagged', base: { x: 0, y: 0 }, entities: [{ type: 'line', x1: 0, y1: 0, x2: 10, y2: 0 }], attdefs: [{ tag: 'NUM', prompt: 'Number', def: '1', x: 0, y: 2, h: 2 }] });
      d.add({ type: 'insert', block: 'Door', x: 20, y: 20, sx: 1, sy: 1, rot: 0 });
      d.add({ type: 'insert', block: 'Window', x: 60, y: 20, sx: 1, sy: 1, rot: 0 });
      d.add({ type: 'insert', block: 'Chair', x: 100, y: 20, sx: 1, sy: 1, rot: 0 });
      d.add({ type: 'insert', block: 'Tagged', x: 140, y: 20, sx: 1, sy: 1, rot: 0, attrs: { NUM: '7' } });
      d.add({ type: 'line', x1: 0, y1: 60, x2: 30, y2: 60 });
    });
    window.cadcraft.host.zoomExtents?.();
  });
  await T.page.waitForTimeout(300);
  const be = () => T.cc(() => window.cadcraft.doc.blockEdit?.name ?? null);
  const idOf = (name) => T.cc((n) => window.cadcraft.doc.all().find((e) => e.type === 'insert' && e.block === n)?.id, name);
  const sel = (ids) => T.cc((ids) => window.cadcraft.host.setSelection(new Set(ids)), ids);
  const close = async () => { await T.typeCmd('BCLOSE'); await T.page.waitForTimeout(150); await T.cc(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); }); if (await be()) { await T.cc(() => { const b = [...document.querySelectorAll('.cc-bedit button')]; b.find((x) => /discard/i.test(x.textContent))?.click(); }); await T.page.waitForTimeout(200); } };
  const last = async (n = 260) => (await T.history()).slice(-n);

  console.log('\n== nothing selected: the prompt offers Name and Pick; Enter with no default ends it');
  await T.typeCmd('BE');
  const p0 = await T.prompt(); ok(/Name/.test(p0) && /Pick/.test(p0), 'prompt offers Name and Pick', p0);
  ok(!/</.test(p0), 'no default shown before any block was edited', p0);
  await T.typeCmd('');
  ok(await be() === null && !/<|Enter/.test((await T.prompt()).replace(/Command:?/, '').trim()), 'Enter with no default ends the command', await T.prompt());

  console.log('\n== one block reference selected: BE opens it at once');
  await sel([await idOf('Window')]); await T.typeCmd('BE');
  ok(await be() === 'Window', 'selected Window, BE: the Window block opens', String(await be()) + ' | ' + await last());
  await T.shot('selected'); await close();
  ok(await be() === null, 'closed again');

  console.log('\n== typed names: any case, a unique beginning');
  await T.typeCmd('BE'); await T.typeCmd('chair');
  ok(await be() === 'Chair', 'chair (lower case) opens Chair', String(await be()) + ' | ' + await last()); await close();
  await T.typeCmd('BE'); await T.typeCmd('win');
  ok(await be() === 'Window', 'win opens Window (the only one that starts that way)', String(await be()) + ' | ' + await last()); await close();
  await T.typeCmd('BE'); await T.typeCmd('door');
  ok(await be() === 'Door', 'door opens Door, though DoorLeaf starts with it (the exact name wins)', String(await be())); await close();

  console.log('\n== several matches: listed, asked again');
  await T.typeCmd('BE'); await T.typeCmd('do'); await T.typeCmd('Door');   // "do" = Door and DoorLeaf; Door exact next time round
  const h1 = await T.history();
  ok(/Door, DoorLeaf|DoorLeaf, Door/.test(h1) , 'do lists Door and DoorLeaf', h1.slice(-300));
  ok(await be() === 'Door', 'and asks again; Door then opens', String(await be())); await close();
  await T.typeCmd('BE'); await T.typeCmd('nosuch');
  ok(await be() === null && /Chair/.test(await last(500)), 'an unknown name says so and lists the blocks', await last());
  await T.key('Escape');

  console.log('\n== Enter takes the default it shows (the last block edited)');
  await T.typeCmd('BE'); const p1 = await T.prompt();
  ok(/<Door>/.test(p1), 'the prompt shows the last block edited', p1);
  await T.typeCmd('');
  ok(await be() === 'Door', 'Enter opens it', String(await be())); await close();

  console.log('\n== Pick: click a block in the drawing');
  await T.typeCmd('BE'); await T.typeCmd('P');
  const p2 = await T.prompt(); ok(/Select a block/i.test(p2), 'P asks for a block to click', p2);
  await T.clickAt(25, 25);   // on the Door's line? pick a non-block first
  await T.clickAt(5, 60);
  await T.page.waitForTimeout(200);
  ok(await be() === null && /not a block/i.test(await last(400)), 'clicking a plain line says it is not a block and asks again', await last(300));
  await T.clickAt(105, 20);   // the Chair
  ok(await be() === 'Chair', 'clicking the Chair opens Chair', String(await be()) + ' | ' + await last()); await close();

  console.log('\n== N: type the name');
  await T.typeCmd('BE'); await T.typeCmd('N'); await T.typeCmd('Window');
  ok(await be() === 'Window', 'N then a name', String(await be()) + ' | ' + await last()); await close();

  console.log('\n== double-click on a block');
  await T.cc(() => window.cadcraft.host.setSelection(new Set()));
  const sp = await T.screen(105, 20);
  await T.page.mouse.dblclick(sp.x, sp.y); await T.page.waitForTimeout(400);
  ok(await be() === 'Chair', 'double-click on the Chair opens the block editor on Chair', String(await be()) + ' | ' + await last());
  await T.shot('dblclick'); await close();
  const ap = await T.screen(145, 20);
  await T.page.mouse.dblclick(ap.x, ap.y); await T.page.waitForTimeout(500);
  ok(await be() === null, 'a block with attributes: double-click edits its attributes as before, not the block', String(await be()));
  await T.key('Escape'); await T.cc(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));

  console.log('\n== two different blocks selected: the prompt, not a guess');
  await sel([await idOf('Window'), await idOf('Chair')]); await T.typeCmd('BE');
  ok(await be() === null && /Pick/.test(await T.prompt()), 'two blocks selected: asks which', await T.prompt());
  await T.key('Escape');
  console.log('\n== one block, selected twice');
  await T.cc(() => { const d = window.cadcraft.doc; d.change('t', () => d.add({ type: 'insert', block: 'Window', x: 200, y: 20, sx: 1, sy: 1, rot: 0 })); });
  await sel(await T.cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'insert' && e.block === 'Window').map((e) => e.id)));
  await T.typeCmd('BE');
  ok(await be() === 'Window', 'two references to the same block: that block opens', String(await be())); await close();
  console.log('\n== a dynamic block: its reference is a copy; the definition opens');
  await T.cc(() => { const d = window.cadcraft.doc; d.change('t', () => {
    d.defineBlock({ name: 'DynDef', base: { x: 0, y: 0 }, entities: [{ type: 'line', x1: 0, y1: 0, x2: 10, y2: 0 }], dyn: { def: true, params: [], all: [], shown: [], h: [] } });
    d.defineBlock({ name: '*U9', base: { x: 0, y: 0 }, entities: [{ type: 'line', x1: 0, y1: 0, x2: 10, y2: 0 }], dyn: { of: 'DynDef', all: [], shown: [], h: [] } });
    d.add({ type: 'insert', block: '*U9', x: 300, y: 20, sx: 1, sy: 1, rot: 0 }); }); });
  await sel([await idOf('*U9')]); await T.typeCmd('BE');
  ok(await be() === 'DynDef', 'a reference to a dynamic copy: the definition opens', String(await be()) + ' | ' + await last(200)); await close();
  await T.ctx.close();
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); process.exitCode = 1; }
await H.done();
console.log('wall clock ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
finish();
