/* SPDX-License-Identifier: Apache-2.0 */
/** MW.1063: the CityJSON fixture of the city-model class checks, built here (no file from outside): two buildings (one with a ground surface, one without),
 *  a road, a water body, a tree, a terrain, a bridge and an object of an extension type, each with two attributes, and two materials. Meters, no transform. */
export function cityClassesFixture() {
  const V = [];
  const vi = (p) => { const k = V.findIndex((v) => v[0] === p[0] && v[1] === p[1] && v[2] === p[2]); if (k >= 0) return k; V.push(p); return V.length - 1; };
  const quad = (a, b, c, d) => [[vi(a), vi(b), vi(c), vi(d)]];
  const box = (x, y, z, w, d, h) => {   // six faces: ground, 4 walls, roof
    const p = (i, j, k) => [x + i * w, y + j * d, z + k * h];
    return { ground: quad(p(0, 0, 0), p(0, 1, 0), p(1, 1, 0), p(1, 0, 0)), roof: quad(p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)),
      walls: [quad(p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1)), quad(p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1)), quad(p(1, 1, 0), p(0, 1, 0), p(0, 1, 1), p(1, 1, 1)), quad(p(0, 1, 0), p(0, 0, 0), p(0, 0, 1), p(0, 1, 1))] };
  };
  const A = box(0, 0, 0, 10, 8, 6);
  const solidA = { type: 'Solid', lod: '2', boundaries: [[A.ground, ...A.walls, A.roof]], semantics: { surfaces: [{ type: 'GroundSurface' }, { type: 'WallSurface' }, { type: 'RoofSurface' }], values: [[0, 1, 1, 1, 1, 2]] } };
  const Bx = box(20, 0, 0, 8, 8, 5);   // no ground surface: the walls and the roof only
  const solidB = { type: 'MultiSurface', lod: '2', boundaries: [...Bx.walls, Bx.roof], semantics: { surfaces: [{ type: 'WallSurface' }, { type: 'RoofSurface' }], values: [0, 0, 0, 0, 1] }, material: { visual: { values: [0, 0, 0, 0, 1] } } };
  const road = { type: 'MultiSurface', lod: '1', boundaries: [quad([0, 12, 0], [40, 12, 0], [40, 16, 0], [0, 16, 0])], material: { visual: { value: 0 } } };
  const pond = { type: 'MultiSurface', lod: '1', boundaries: [quad([2, 20, 0], [12, 20, 0], [12, 28, 0], [2, 28, 0])], material: { visual: { value: 1 } } };
  const T = box(16, 22, 0, 2, 2, 5);
  const tree = { type: 'Solid', lod: '1', boundaries: [[T.ground, ...T.walls, T.roof]] };
  const relief = { type: 'MultiSurface', lod: '1', boundaries: [[[vi([-5, -5, -1]), vi([45, -5, -1]), vi([45, 35, -1])]], [[vi([-5, -5, -1]), vi([45, 35, -1]), vi([-5, 35, -1])]]] };
  const Br = box(30, 12, -2, 12, 4, 2);
  const bridge = { type: 'Solid', lod: '2', boundaries: [[Br.ground, ...Br.walls, Br.roof]] };
  const ext = { type: 'MultiSurface', lod: '1', boundaries: [quad([30, 22, 0], [34, 22, 0], [34, 26, 0], [30, 26, 0])] };
  const O = (type, geometry, attributes) => ({ type, geometry: [geometry], attributes });
  return {
    type: 'CityJSON', version: '2.0', transform: { scale: [1, 1, 1], translate: [0, 0, 0] }, metadata: { referenceSystem: 'https://www.opengis.net/def/crs/EPSG/0/7415' },
    CityObjects: {
      withground: O('Building', solidA, { function: 'dwelling', yearOfConstruction: 1987 }),
      noground: O('Building', solidB, { function: 'shop', measuredHeight: 5 }),
      road1: O('Road', road, { name: 'Main Street', surface: 'asphalt' }),
      pond1: O('WaterBody', pond, { name: 'Mill pond', depth: '2 m' }),
      tree1: O('SolitaryVegetationObject', tree, { species: 'Quercus robur', height: 5 }),
      terrain1: O('TINRelief', relief, { source: 'survey', accuracy: '0.1 m' }),
      bridge1: O('Bridge', bridge, { name: 'Mill bridge', span: 12 }),
      ext1: O('+NoiseBarrier', ext, { dB: 40, owner: 'city' }),
    },
    appearance: { materials: [{ name: 'asphalt', diffuseColor: [0.25, 0.25, 0.28], transparency: 0 }, { name: 'water', diffuseColor: [0.1, 0.35, 0.85], transparency: 0.3 }] },
    vertices: V,
  };
}
