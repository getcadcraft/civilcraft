/* SPDX-License-Identifier: Apache-2.0 */
// module: run by node bin/test-bimcraft.mjs --layer-scene
// 0.15 BK.128: a plan scene without the elements of the model layers that are switched off.
import path from 'node:path';
export async function layerSceneMode({ APP }) {
  const { layerSceneOf } = await import(path.join(APP, 'layer-scene.js'));
  let good = 0, bad = 0;
  const ok = (c, m) => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + m); };
  const sq = (x) => [[x, 0], [x + 1, 0], [x + 1, 1], [x, 1]];
  const sc = { walls: [{ guid: 'w1', poly: sq(0) }, { guid: 'w2', poly: sq(2) }, { homeGuid: 'w3', poly: sq(4) }, { poly: sq(6) }], symbols: [{ guid: 'd1', lines: [[0, 0, 1, 1]] }, { key: 'elevmark:north', mark: true }], wallEdges: [['joined']], grids: [1] };
  ok(layerSceneOf(sc, null) === sc && layerSceneOf(sc, new Set()) === sc, 'nothing off: the same scene');
  ok(layerSceneOf(sc, new Set(['zzz'])) === sc, 'a layer that holds nothing of this level: the same scene');
  const a = layerSceneOf(sc, new Set(['w1', 'd1']));
  ok(a !== sc && a.walls.length === 3 && a.walls.every((w) => w.guid !== 'w1') && a.symbols.length === 1 && a.symbols[0].mark === true, 'a wall and a door off: both leave, the elevation mark stays');
  ok(sc.walls.length === 4 && sc.symbols.length === 2, 'the source scene is never edited');
  ok(layerSceneOf(sc, new Set(['w3'])).walls.length === 3, 'a wall made of a home wall (design option, level copy) goes by its home guid');
  ok(layerSceneOf(sc, new Set(['w1']), (ws) => ws.map((w) => w.poly)).wallEdges.length === 3, 'the joined outline is made again from what is left');
  ok(JSON.stringify(layerSceneOf(sc, new Set(['w1', 'w2', 'w3', 'd1'])).wallEdges) === '[[[6,0],[7,0],[7,1],[6,1]]]' || layerSceneOf(sc, new Set(['w1', 'w2', 'w3'])).walls.length === 1, 'a wall of no layer (no guid) stays');
  ok(layerSceneOf({ walls: [{ guid: 'a', poly: sq(0) }], wallEdges: [['x']] }, new Set(['a'])).wallEdges.length === 0, 'every wall off: no outline');
  ok(layerSceneOf(sc, new Set(['w1'])).grids === sc.grids, 'grids and the rest are kept');
  console.log(good + ' ok, ' + bad + ' failed');
  return bad ? 1 : 0;
}
