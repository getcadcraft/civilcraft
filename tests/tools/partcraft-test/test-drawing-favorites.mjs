#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-drawing-favorites.mjs — MW.330: drawing favorites (drawing-favorites.js): record, make, apply, storage, file, part file block. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.resolve(HERE, '../../public_html/assets/apps/partcraft/dev') + '/';

export async function runFavoritesTests({ ok, section }) {
  const F = await import(DEV + 'drawing-favorites.js');
  const G = await import(DEV + 'gdt.js');
  const P = await import(DEV + 'part.js');
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  section('Favorites: record and placing');
  const fin = { ...G.newAnnotation('finish', { id: 'g4', view: 'top', at: [3, 4], off: [5, 6], ra: 1.6, process: 'removal' }), ref: undefined, on: 'a2', t: 0.5, lay: 'parallel', allowance: 0.3 };
  const fav = F.fromItem(fin, 'Ra 1.6 machined', []);
  ok(fav.id === 'f1' && fav.name === 'Ra 1.6 machined' && fav.kind === 'finish', 'favorite has id, name, kind');
  ok(!['id', 'view', 'at', 'off', 'on', 't', 'ref', 'kind'].some((k) => k in fav.settings), 'position, links and kind are dropped');
  ok(fav.settings.ra === 1.6 && fav.settings.lay === 'parallel' && fav.settings.allowance === 0.3, 'settings kept');
  ok(F.suggestName(fin) === 'Ra 1.6 machined', 'name suggested from content: ' + F.suggestName(fin));
  const made = F.toItem(fav, { id: 'g9', view: 'front', at: [1, 2], off: [12, 10] });
  ok(G.validate(made) === null && made.ra === 1.6 && made.lay === 'parallel' && made.allowance === 0.3 && made.at[0] === 1 && made.id === 'g9', 'item made from a favorite equals the original settings');
  const fcf = G.newAnnotation('fcf', { char: 'flatness', dia: false, tol: 0.05 });
  const ff = F.fromItem(fcf, '', [fav]);
  ok(ff.id === 'f2' && ff.name.length > 0 && eq(F.toItem(ff, { id: 'g1' }).tol, 0.05), 'frame favorite, next id, default name');
  const weld = G.newAnnotation('weld', { arrow: { type: 'fillet', size: '5', length: '' }, around: true });
  const wf = F.fromItem(weld, 'Fillet 5', [fav, ff]);
  ok(G.validate(F.toItem(wf, { id: 'g2' })) === null && F.toItem(wf, { id: 'g2' }).around === true, 'weld round trip');
  const note = { id: 'a3', kind: 'note', sheet: 's1', at: [10, 10], s: 'DEBURR\\PALL EDGES', h: 4, bold: true, frame: true, on: 'a1', t: 0.2 };
  const nf = F.fromItem(note, 'Deburr', [fav, ff, wf]);
  ok(nf.text === 'DEBURR\\PALL EDGES' && !('s' in nf.settings) && !('at' in nf.settings) && nf.settings.h === 4, 'note favorite keeps text apart from settings');
  const nn = F.toItem(nf, { id: 'a8', kind: 'note', sheet: 's1', at: [1, 1] });
  ok(nn.s === note.s && nn.bold === true && nn.frame === true && nn.at[0] === 1, 'note made from favorite');
  let threw = false; try { F.fromItem({ kind: 'table' }, 'x', []); } catch { threw = true; }
  ok(threw, 'a table cannot be a favorite');

  section('Favorites: apply');
  const plain = G.newAnnotation('finish', { id: 'g7', view: 'right', at: [9, 9], off: [1, 2] });
  ok(F.applyTo(plain, fav) && plain.ra === 1.6 && plain.lay === 'parallel' && plain.view === 'right' && plain.at[0] === 9 && plain.off[1] === 2 && plain.id === 'g7', 'apply gives settings, keeps place');
  const other = G.newAnnotation('fcf', { id: 'g8' });
  ok(!F.applyTo(other, fav), 'apply to another kind does nothing');
  const n2 = { id: 'a5', kind: 'note', sheet: 's2', at: [5, 5], s: 'MY TEXT', h: 2.5, w: 40 };
  F.applyTo(n2, nf);
  ok(n2.s === 'MY TEXT' && n2.h === 4 && n2.bold === true && n2.w === 40 && n2.sheet === 's2', 'note apply keeps its text and width');
  F.applyTo(n2, nf, { withText: true });
  ok(n2.s === note.s, 'with text gives the text');
  const bare = G.newAnnotation('finish', { id: 'g7', ra: 3.2 }); bare.allowance = 1; F.applyTo(bare, { ...fav, settings: { ra: 0.8, process: 'removal', note: '' } });
  ok(bare.ra === 0.8 && !('allowance' in bare), 'settings absent in the favorite are cleared');

  section('Favorites: lists, storage, file');
  const mem = { d: {}, getItem(k) { return this.d[k] ?? null; }, setItem(k, v) { this.d[k] = v; } };
  F.saveUser([fav, ff, wf, nf], mem);
  const back = F.loadUser(mem);
  ok(back.length === 4 && eq(back[0], fav) && eq(back[3], nf), 'browser list round trip');
  mem.setItem(F.STORE_KEY, '{bad'); ok(F.loadUser(mem).length === 0, 'bad stored list is empty');
  ok(F.readList([{ id: 'x', name: 'a', kind: 'finish', settings: {} }, { ...fav, settings: { ra: -5, process: 'removal', note: '' } }, { ...fav, kind: 'table' }, fav, fav]).length === 1, 'bad ones dropped, duplicate id dropped');
  const text = F.toFileText([fav, nf]);
  const j = JSON.parse(text);
  ok(j.app === 'PartCraft' && j.version === 1 && j.kind === 'drawing-favorites' && j.favorites.length === 2, 'file has app and version');
  ok(F.readFileText(text).length === 2, 'file read back');
  for (const bad of ['nope', '{"app":"PartCraft"}', JSON.stringify({ ...j, version: 9 })]) { let e = false; try { F.readFileText(bad); } catch { e = true; } ok(e, 'bad file refused'); }
  const user = [fav, wf];
  const m1 = F.merge(user, [fav, ff, nf]);
  ok(m1.list.length === 4 && m1.added === 2 && m1.kept === 0, 'merge by id adds new, same ones untouched');
  const changed = { ...fav, settings: { ...fav.settings, ra: 3.2 } };
  const m2 = F.merge(user, [changed]);
  ok(m2.kept === 1 && m2.list[0].settings.ra === 1.6, 'clash keeps ours by default');
  const m3 = F.merge(user, [changed], () => true);
  ok(m3.replaced === 1 && m3.list[0].settings.ra === 3.2, 'clash replaced when asked');
  const m4 = F.merge(user, [{ ...changed, id: 'f77' }], () => false);
  ok(m4.list.length === 2 && m4.kept === 1, 'same name and kind with other settings is a clash');
  const removed = F.merge(user.filter((x) => x.id !== 'f1'), F.readFileText(F.toFileText(user)));
  ok(removed.list.some((x) => x.id === 'f1'), 'removed favorite comes back from the file');

  section('Favorites: the part file');
  const part = P.newPart ? P.newPart() : null;
  const withBlock = { ...(part ? JSON.parse(P.toJSON(part)) : { format: 'partcraft' }), drawing: { notes: [made], favorites: [fav] } };
  const dr = P.readDrawing({ notes: [made], favorites: [fav, { junk: 1 }] });
  ok(dr.favorites?.length === 1 && eq(dr.favorites[0], fav) && dr.notes.length === 1, 'drawing block read; a broken entry dropped');
  ok(P.readDrawing({ notes: [made] }).favorites === undefined, 'no block: opens unchanged');
  ok(P.readDrawing({ notes: [], favorites: 'x' }).favorites === undefined, 'a non-list block is ignored');
  const only = F.fromThisFile(dr.favorites, [fav]); ok(only.length === 0, 'in the user list: not under From this file');
  const only2 = F.fromThisFile(dr.favorites, []); ok(only2.length === 1, 'not in the list: under From this file');
  const kept = F.keep([], dr.favorites[0]); ok(kept.length === 1 && F.keep(kept, dr.favorites[0]).length === 1, 'Keep copies once');
  const clash = F.keep([{ ...changed, name: 'other' }], fav); ok(clash.length === 2 && clash[1].id !== 'f1', 'Keep gives a free id on an id clash');
  void withBlock;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
  await runFavoritesTests({ ok, section });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
