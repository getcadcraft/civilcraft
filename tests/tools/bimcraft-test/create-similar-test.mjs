/* SPDX-License-Identifier: Apache-2.0 */
/**
 * create-similar-test.mjs — MW.45: similarFor / similarForPicked (create-similar.js) over each covered kind and the refusals. DOM-free:
 *   node bin/test-bimcraft.mjs --createsimilar
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export async function createSimilarMode({ APP, quiet }) {
  const { similarFor, similarForPicked, COVERED } = await import(pathToFileURL(path.join(APP, 'create-similar.js')).href);
  let good = 0, bad = 0;
  const ok = (c, m, d) => { if (c) { good++; if (!quiet) console.log('  ok   ' + m); } else { bad++; console.log('  FAIL ' + m + (d !== undefined ? ' ' + JSON.stringify(d) : '')); } };
  const wall = { kind: 'wall', typeKey: 'blk-200', topLevel: '', fixedHeight: 2700, height: 2700, justification: 'interior', extSide: 'right', bulge: 0 };
  let r = similarFor(wall);
  ok(r.tool === 'wall' && r.settings.typeKey === 'blk-200' && r.settings.top === 'fixed' && r.settings.height === 2700 && r.settings.reference === 'inside' && r.settings.side === 'right' && r.settings.shape === 'straight', 'wall: type, fixed height 2700, inside face, side', r);
  ok(['type', 'height', 'location', 'side'].every((k) => r.taken.includes(k)) && !r.kept.length, 'wall: taken list', r);
  r = similarFor({ ...wall, topLevel: 'G1', justification: 'coreInterior', bulge: 0.2 });
  ok(r.settings.top === 'level:G1' && !('reference' in r.settings) && r.kept.includes('location') && r.settings.shape === 'arc', 'wall: top level, core face kept (not taken), arc', r);
  r = similarFor({ kind: 'door', typeKey: 'single', width: 900, height: 2100, hand: 'b', face: 'right', instance: {} });
  ok(r.tool === 'door' && r.settings.width === 900 && r.settings.height === 2100 && r.settings.typeKey === 'single' && r.settings.hand === 'b' && r.settings.face === 'right' && !('sill' in r.settings), 'door: type, 900 x 2100, hand', r);
  r = similarFor({ kind: 'window', typeKey: 'slider', width: 1200, height: 1100, sill: 900, hand: 'a' });
  ok(r.tool === 'window' && r.settings.sill === 900 && r.taken.includes('sill'), 'window: size and sill', r);
  ok(similarFor({ kind: 'door', library: { name: 'x' }, typeKey: 'k' }).refuse === 'similar.err.library', 'library door: refused in words');
  r = similarFor({ kind: 'floor', floorKind: 'concrete', thickness: 200, mode: 'room', frame: null, typeKey: '' });
  ok(r.tool === 'floor' && r.settings.kind === 'concrete' && r.settings.thickness === 200 && r.settings.cons === 'slab', 'floor: kind, thickness, construction', r);
  r = similarFor({ kind: 'floor', floorKind: 'wood', thickness: 300, mode: 'building', frame: { spacing: 400 }, typeKey: 'L1' });
  ok(r.settings.cons === 'framed' && r.kept.includes('layered'), 'floor: framed, layered type kept', r);
  r = similarFor({ kind: 'column', shape: 'round', width: 400, depth: 400, material: 'concrete', topLevel: '', height: 0, h: 3300, baseOffset: 0 });
  ok(r.tool === 'column' && r.settings.shape === 'round' && r.settings.width === 400 && !('depth' in r.settings) && r.settings.top === 'fixed' && r.settings.height === 3300, 'column: round, diameter, fixed height from its height', r);
  r = similarFor({ kind: 'column', shape: 'steel', section: 'W10X49', width: 1, depth: 1, topLevel: 'L2' });
  ok(r.settings.section === 'W10X49' && r.settings.material === 'steel' && r.settings.top === 'level' && !('width' in r.settings), 'column: steel section, to level above', r);
  r = similarFor({ kind: 'beam', shape: 'rect', material: 'timber', width: 200, depth: 450, topLevel: 'L2', topOffset: -100 });
  ok(r.tool === 'beam' && r.settings.kind === 'timber' && r.settings.width === 200 && r.settings.depth === 450 && r.settings.top === 'level' && r.settings.topOffset === -100, 'beam: timber, size, top offset', r);
  r = similarFor({ kind: 'beam', shape: 'steel', section: 'IPE300', material: 'steel', topLevel: '', height: 2800 });
  ok(r.settings.kind === 'steel' && r.settings.section === 'IPE300' && r.settings.top === 'fixed' && r.settings.height === 2800, 'beam: steel section, fixed height', r);
  ok(COVERED.join() === 'wall,door,window,floor,column,beam', 'covered kinds');
  for (const k of ['room', 'ceiling', 'roof', 'footing']) ok(similarFor({ kind: k }).refuse === 'similar.err.nokind', k + ': refused in words');
  ok(similarFor(null).refuse === 'similar.err.none', 'nothing: refused in words');
  ok(similarForPicked({ elements: [], picks: 0 }).refuse === 'similar.err.none', 'nothing picked: words');
  ok(similarForPicked({ elements: [wall, { kind: 'door', width: 900, height: 2100 }], picks: 2 }).refuse === 'similar.err.mixed', 'wall and door together: words');
  ok(similarForPicked({ elements: [], foreign: 1, picks: 1 }).refuse === 'similar.err.foreign', 'element of another program: words, nothing starts');
  ok(similarForPicked({ elements: [wall], foreign: 1, picks: 2 }).refuse === 'similar.err.foreign', 'own + foreign: words');
  ok(similarForPicked({ elements: [wall, { ...wall, typeKey: 'x' }], picks: 2 }).tool === 'wall', 'two walls: the first one is taken');
  console.log(`create-similar: ${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}
