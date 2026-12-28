/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: kind slugs and part names are data; the apps show their own translated names. */
/**
 * detail.js — detailed trees and shrubs for pictures: branches and real leaf and needle geometry, drawn by CadCraft from
 * numbers (our own seeded generator: no downloaded or traced models, no pictures). No DOM, no imports.
 * Canonical here (lib/entourage/); byte-identical copies in modelcraft/dev/ and civilcraft/dev/:
 *   node tools/entourage/sync.mjs [--check]
 *
 *   DETAIL_VERSION
 *   DETAIL_KINDS → [{slug, cat ('tree' | 'shrub'), form, size: [w, d, h] (mm)}]
 *   detailedPlant(slug, seed = 1) → {slug, parts: [{name, color '#rrggbb', alpha, positions (mm), indices}], size} | null
 *       The same slug and seed give the same plant. The parts' extent is exactly `size`, so a plant of spread s and height h
 *       is scaled by s / size[0], s / size[1], h / size[2]. Another seed is another plant of the same kind and size.
 *   lightPlant(slug) → {slug, name, cat, parts, plan, size} | null   the few-hundred-triangle stand-in a model keeps
 *       (the same shape as an entourage() item)
 *   plantSlugFor({type, form, foliage, h, s}) → slug | null          a species of the plant list (plants.js; h, s in m)
 *   detailSlugFor(entourageSlug) → slug | null                       the detailed plant that stands for an entourage item
 *
 * Conventions: millimeters, Z up, the origin in the middle of the trunk or the clump at the ground. Part names: 'bark',
 * 'leaves' (with 'leaves-light' and 'leaves-dark': shades of the same foliage), 'flowers'. Leaves and needles are small
 * closed shapes, so they show from every side without a two-sided material and nothing lies on top of anything.
 */

export const DETAIL_VERSION = 1;

const KINDS = [
  // slug, cat, form, [w, d, h], name
  ['tree-round', 'tree', 'rounded', [7000, 7000, 8000], 'Round broadleaf tree'],
  ['tree-ornamental', 'tree', 'rounded', [4000, 4000, 4500], 'Flowering ornamental tree'],
  ['tree-spreading', 'tree', 'spreading', [11000, 11000, 9000], 'Spreading shade tree'],
  ['tree-upright', 'tree', 'upright', [6000, 6000, 11000], 'Upright broadleaf tree'],
  ['tree-birch', 'tree', 'upright', [4500, 4500, 9000], 'Birch'],
  ['tree-spruce', 'tree', 'conifer', [4200, 4200, 9000], 'Spruce'],
  ['tree-pine', 'tree', 'conifer', [6000, 6000, 9000], 'Pine'],
  ['tree-columnar', 'tree', 'columnar', [1800, 1800, 8000], 'Columnar tree'],
  ['tree-palm', 'tree', 'palm', [5500, 5500, 8000], 'Palm'],
  ['tree-weeping', 'tree', 'weeping', [7000, 7000, 7000], 'Weeping willow'],
  ['tree-multistem', 'tree', 'multistem', [5000, 5000, 5500], 'Multistem tree'],
  ['shrub-mounded', 'shrub', 'mounded', [1600, 1600, 1100], 'Mounded shrub'],
  ['shrub-boxwood', 'shrub', 'rounded', [800, 800, 700], 'Clipped boxwood'],
  ['shrub-upright', 'shrub', 'upright', [1200, 1200, 2000], 'Upright shrub'],
  ['shrub-redleaf', 'shrub', 'multistem', [1500, 1500, 1800], 'Red-leaf shrub'],
  ['shrub-spreading', 'shrub', 'spreading', [2200, 2200, 1000], 'Spreading shrub'],
  ['shrub-hedge', 'shrub', 'hedge', [2000, 600, 1200], 'Clipped hedge'],
  ['shrub-hedge-conifer', 'shrub', 'hedge', [2000, 700, 1800], 'Conifer hedge'],
  ['shrub-hydrangea', 'shrub', 'flowering', [1400, 1400, 1200], 'Hydrangea'],
  ['shrub-azalea', 'shrub', 'flowering', [1100, 1100, 800], 'Azalea'],
  ['shrub-lavender', 'shrub', 'flowering', [800, 800, 650], 'Lavender'],
  ['shrub-juniper', 'shrub', 'conifer', [2000, 2000, 700], 'Spreading juniper'],
  ['shrub-conifer-cone', 'shrub', 'conifer', [900, 900, 1600], 'Cone conifer'],
  ['shrub-grass-fountain', 'shrub', 'grass', [1200, 1200, 1000], 'Fountain grass'],
  ['shrub-grass-upright', 'shrub', 'grass', [700, 700, 1600], 'Feather reed grass'],
  ['shrub-fern', 'shrub', 'fern', [1300, 1300, 800], 'Fern'],
  ['shrub-agave', 'shrub', 'succulent', [1100, 1100, 750], 'Agave'],
  ['tree-fan-palm', 'tree', 'palm', [3500, 3500, 8000], 'Fan palm'],
  ['tree-cedar', 'tree', 'conifer', [9000, 9000, 9000], 'Cedar'],
  ['tree-stone-pine', 'tree', 'conifer', [8500, 8500, 8000], 'Umbrella pine'],
  ['tree-olive', 'tree', 'multistem', [5500, 5500, 5000], 'Olive'],
  ['shrub-rose', 'shrub', 'flowering', [1500, 1500, 1500], 'Rose bush'],
  ['shrub-panicle', 'shrub', 'flowering', [2000, 2000, 2400], 'Panicled shrub'],
  ['shrub-camellia', 'shrub', 'flowering', [2000, 2000, 2200], 'Glossy flowering shrub'],
  ['shrub-berry', 'shrub', 'upright', [2000, 2000, 2200], 'Berrying shrub'],
  ['shrub-broom', 'shrub', 'upright', [1600, 1600, 1700], 'Broom'],
  ['shrub-aloe', 'shrub', 'succulent', [1700, 1700, 1700], 'Tree aloe'],
  ['shrub-fan-palm', 'shrub', 'palm', [2400, 2400, 2100], 'Dwarf fan palm'],
  ['shrub-bamboo', 'shrub', 'grass', [1500, 1500, 3200], 'Bamboo clump'],
  ['grass-blue', 'grass', 'grass', [400, 400, 350], 'Blue tuft grass'],
  ['grass-sedge', 'grass', 'grass', [700, 700, 450], 'Sedge'],
  ['grass-silver', 'grass', 'grass', [1400, 1400, 2000], 'Plume grass'],
  ['grass-airy', 'grass', 'grass', [900, 900, 1300], 'Airy seed grass'],
  ['grass-rush', 'grass', 'grass', [700, 700, 1000], 'Rush'],
  ['grass-cascade', 'grass', 'grass', [800, 800, 450], 'Cascading grass'],
  ['turf-lawn', 'grass', 'turf', [1000, 1000, 90], 'Lawn'],
  ['per-spike', 'perennial', 'upright', [600, 600, 1200], 'Flower spikes'],
  ['per-daisy', 'perennial', 'upright', [700, 700, 900], 'Daisy flowers'],
  ['per-umbel', 'perennial', 'upright', [700, 700, 750], 'Flat flower heads'],
  ['per-globe', 'perennial', 'clumping', [800, 800, 900], 'Globe flower heads'],
  ['per-mound', 'perennial', 'mounded', [700, 700, 450], 'Flowering mound'],
  ['per-hosta', 'perennial', 'mounded', [1000, 1000, 600], 'Broad-leaf clump'],
  ['per-peony', 'perennial', 'mounded', [900, 900, 800], 'Large blooms'],
  ['per-iris', 'perennial', 'clumping', [600, 600, 850], 'Iris'],
  ['per-lily', 'perennial', 'clumping', [900, 900, 850], 'Strap leaves and lilies'],
  ['per-flax', 'perennial', 'clumping', [1600, 1600, 1800], 'Sword-leaf fan'],
  ['per-airy', 'perennial', 'upright', [800, 800, 1200], 'Airy flowers'],
  ['per-poker', 'perennial', 'clumping', [700, 700, 1200], 'Torch flowers'],
  ['per-plume', 'perennial', 'clumping', [700, 700, 850], 'Feathery plumes'],
  ['per-paradise', 'perennial', 'clumping', [1100, 1100, 1500], 'Bird of paradise'],
  ['cover-mat', 'groundcover', 'mat', [600, 600, 120], 'Leaf carpet'],
  ['cover-mat-flower', 'groundcover', 'mat', [600, 600, 130], 'Flowering carpet'],
  ['cover-silver', 'groundcover', 'mat', [600, 600, 180], 'Silver carpet'],
  ['cover-sedum', 'groundcover', 'succulent', [500, 500, 110], 'Stonecrop carpet'],
  ['cover-tuft', 'groundcover', 'clumping', [400, 400, 250], 'Grassy tufts'],
  ['cover-rosette', 'groundcover', 'mounded', [500, 500, 250], 'Rounded-leaf clump'],
  ['cover-conifer', 'groundcover', 'conifer', [2000, 2000, 300], 'Creeping conifer'],
  ['climber-leaf', 'climber', 'vine', [2500, 600, 3000], 'Leafy climber'],
  ['climber-lobed', 'climber', 'vine', [2800, 700, 3000], 'Lobed-leaf climber'],
  ['climber-star', 'climber', 'vine', [2500, 700, 3000], 'Flowering climber'],
  ['climber-trumpet', 'climber', 'vine', [2500, 800, 3000], 'Trumpet climber'],
  ['climber-raceme', 'climber', 'vine', [3200, 900, 3000], 'Hanging-flower climber'],
  ['climber-bract', 'climber', 'vine', [2800, 1000, 3000], 'Bract climber'],
  ['cactus-column', 'shrub', 'succulent', [4000, 4000, 11000], 'Column cactus'],
  ['cactus-barrel', 'shrub', 'succulent', [900, 900, 950], 'Barrel cactus'],
  ['cactus-cluster', 'groundcover', 'succulent', [700, 700, 320], 'Cactus cluster'],
  ['cactus-paddle', 'shrub', 'succulent', [2000, 2000, 1600], 'Prickly pear'],
  ['cactus-cholla', 'shrub', 'succulent', [2000, 2000, 2100], 'Cholla cactus'],
  ['desert-ocotillo', 'shrub', 'upright', [3400, 3400, 4500], 'Ocotillo'],
  ['desert-yucca', 'shrub', 'succulent', [2000, 2000, 3200], 'Yucca'],
  ['tree-joshua', 'tree', 'succulent', [5500, 5500, 7500], 'Joshua tree'],
  ['succulent-rosette', 'groundcover', 'succulent', [450, 450, 250], 'Succulent rosettes'],
  ['tree-bottle', 'tree', 'broadleaf', [8500, 8500, 10000], 'Bottle-trunk tree'],
  ['tree-paloverde', 'tree', 'multistem', [7500, 7500, 6500], 'Palo verde'],
  ['tree-umbrella', 'tree', 'spreading', [12500, 12500, 7200], 'Umbrella-crown tree'],
  ['tree-krummholz', 'tree', 'conifer', [5000, 3500, 4000], 'Wind-shaped pine'],
  ['alpine-cushion', 'groundcover', 'mat', [400, 400, 100], 'Alpine cushion'],
  ['alpine-rosette', 'groundcover', 'succulent', [450, 450, 550], 'Alpine rosette'],
  ['tree-swamp-cypress', 'tree', 'conifer', [5000, 5000, 9000], 'Swamp cypress with knees'],
  ['tree-mangrove', 'tree', 'multistem', [7000, 7000, 6000], 'Mangrove'],
  ['water-lily', 'perennial', 'spreading', [1700, 1700, 220], 'Water lily'],
  ['water-reed', 'grass', 'upright', [1100, 1100, 2100], 'Cattail reed'],
  ['bog-pitcher', 'perennial', 'clumping', [650, 650, 700], 'Pitcher plant'],
  ['bog-moss', 'groundcover', 'mat', [520, 520, 120], 'Bog moss hummock'],
  ['water-horsetail', 'perennial', 'upright', [700, 700, 1100], 'Horsetail'],
  ['tree-buttress', 'tree', 'broadleaf', [21000, 21000, 31000], 'Buttressed rainforest tree'],
  ['tree-banyan', 'tree', 'spreading', [20000, 20000, 12000], 'Banyan fig'],
  ['tree-fern', 'tree', 'palm', [4800, 4800, 5200], 'Tree fern'],
  ['shrub-cycad', 'shrub', 'palm', [2600, 2600, 1500], 'Cycad'],
  ['trop-banana', 'perennial', 'clumping', [3200, 3200, 3800], 'Banana plant'],
  ['trop-heliconia', 'perennial', 'clumping', [2000, 2000, 2400], 'Heliconia'],
  ['trop-bigleaf', 'perennial', 'mounded', [1700, 1700, 1300], 'Giant-leaf plant'],
  ['epi-bromeliad', 'perennial', 'clumping', [900, 900, 560], 'Bromeliad'],
  ['epi-orchid', 'perennial', 'clumping', [800, 800, 500], 'Orchid'],
  ['epi-staghorn', 'perennial', 'fern', [1100, 900, 1100], 'Staghorn fern'],
  ['epi-hanging', 'groundcover', 'spreading', [900, 300, 1000], 'Hanging air plant'],
  ['succulent-pencil', 'shrub', 'succulent', [2500, 2500, 3200], 'Pencil-stem succulent'],
  ['succulent-candelabra', 'tree', 'succulent', [5200, 5200, 8500], 'Candelabra succulent'],
  ['cactus-organ', 'shrub', 'succulent', [2800, 2800, 4500], 'Clumping column cactus'],
  ['cactus-single', 'shrub', 'succulent', [700, 700, 4700], 'Single column cactus'],
  ['tree-boojum', 'tree', 'succulent', [1800, 1800, 9400], 'Boojum tree'],
  ['per-leafy', 'perennial', 'upright', [700, 700, 850], 'Leafy flowering stems'],
  ['climber-pitcher', 'climber', 'vine', [1500, 800, 2400], 'Climbing pitcher plant'],
  ['tree-papaya', 'tree', 'palm', [3600, 3600, 5000], 'Papaya'],
  ['water-papyrus', 'grass', 'upright', [2000, 2000, 2400], 'Papyrus clump'],
  ['tree-pandanus', 'tree', 'multistem', [5000, 5000, 5800], 'Screw pine'],
  ['bog-flytrap', 'perennial', 'clumping', [360, 360, 190], 'Flytrap'],
  ['bog-sundew', 'perennial', 'clumping', [160, 160, 100], 'Sundew'],
  ['trop-travellers', 'tree', 'palm', [7000, 5200, 8000], 'Traveller fan'],
  ['water-lotus', 'perennial', 'clumping', [1800, 1800, 1350], 'Lotus'],
  ['desert-welwitschia', 'shrub', 'succulent', [2000, 2000, 450], 'Welwitschia'],
];

/** The kinds offered as starter items in ModelCraft; the rest stand for species of the plant list. */
const STARTERS = KINDS.findIndex((k) => k[0] === 'tree-fan-palm');

export const DETAIL_KINDS = Object.freeze(KINDS.map(([slug, cat, form, size], i) => Object.freeze({ slug, cat, form, size: Object.freeze(size.slice()), starter: i < STARTERS })));

// ---- seeded randomness and small vector work ----
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const polar = (a, r, z) => [r * Math.cos(a), r * Math.sin(a), z];
const sideOf = (d) => { const s = cross(d, [0, 0, 1]); return len(s) < 1e-6 ? [1, 0, 0] : norm(s); };
const GOLD = Math.PI * (3 - Math.sqrt(5));

// ---- a plant being drawn: parts by name ----
class Plant {
  constructor(seed) { this.R = rng(seed); this.parts = new Map(); }
  rand(a, b) { return a + this.R() * (b - a); }
  part(name, color) {
    let p = this.parts.get(name);
    if (!p) this.parts.set(name, (p = { name, color, alpha: 1, positions: [], indices: [] }));
    return p;
  }
  v(p, q) { p.positions.push(q[0], q[1], q[2]); return p.positions.length / 3 - 1; }
  /** A limb along `pts` with a radius per point, `seg` sides, its tip closed. */
  tube(p, pts, radii, seg = 6) {
    const base = p.positions.length / 3;
    let u = null;
    for (let k = 0; k < pts.length; k++) {
      const d = norm(sub(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(k - 1, 0)]));
      u = u ? norm(sub(u, mul(d, u[0] * d[0] + u[1] * d[1] + u[2] * d[2]))) : sideOf(d);
      const w = cross(d, u);
      for (let i = 0; i < seg; i++) { const a = (2 * Math.PI * i) / seg; this.v(p, add(pts[k], add(mul(u, radii[k] * Math.cos(a)), mul(w, radii[k] * Math.sin(a))))); }
    }
    for (let k = 0; k + 1 < pts.length; k++) for (let i = 0; i < seg; i++) {
      const a = base + k * seg + i, b = base + k * seg + ((i + 1) % seg), c = a + seg, d = b + seg;
      p.indices.push(a, b, d, a, d, c);
    }
    const tip = this.v(p, pts[pts.length - 1]), t0 = base + (pts.length - 1) * seg;
    for (let i = 0; i < seg; i++) p.indices.push(tip, t0 + i, t0 + ((i + 1) % seg));
    const foot = this.v(p, pts[0]);
    for (let i = 0; i < seg; i++) p.indices.push(foot, base + ((i + 1) % seg), base + i);
  }
  /**
   * One leaf: a thin closed diamond of four triangles from `at` along `dir` (length l, width w), folded a little along its
   * middle; `up` is about where its face looks.
   */
  leaf(p, at, dir, up, l, w, fold = 0.16) {
    const d = norm(dir);
    let s = cross(d, up);
    s = len(s) < 1e-6 ? sideOf(d) : norm(s);
    const n = cross(s, d), mid = add(at, mul(d, l * 0.45));
    const a = this.v(p, at), b = this.v(p, add(add(mid, mul(s, w / 2)), mul(n, w * fold))), c = this.v(p, add(at, mul(d, l))), e = this.v(p, add(add(mid, mul(s, -w / 2)), mul(n, w * fold)));
    const under = this.v(p, add(mid, mul(n, -w * 0.04)));
    // two upper faces split along the middle, two under: a closed, very flat solid
    p.indices.push(a, b, c, a, c, e, a, under, b, b, under, c);
    p.indices.push(a, e, under, under, e, c);
  }
  /** A leaf without the fold's second underside (four triangles): for the thousands in a crown. */
  blade(p, at, dir, up, l, w, fold = 0.18) {
    const d = norm(dir);
    let s = cross(d, up);
    s = len(s) < 1e-6 ? sideOf(d) : norm(s);
    const n = cross(s, d), mid = add(at, mul(d, l * 0.45));
    const a = this.v(p, at), b = this.v(p, add(add(mid, mul(s, w / 2)), mul(n, w * fold))), c = this.v(p, add(at, mul(d, l))), e = this.v(p, add(add(mid, mul(s, -w / 2)), mul(n, w * fold)));
    p.indices.push(a, b, c, a, c, e, a, c, b, a, e, c);
  }
  /** A ribbon that tapers to a point along `pts` (a blade of grass): four triangles a step, a hair thick. */
  ribbon(p, pts, side, width) {
    const rows = [];
    for (let k = 0; k < pts.length; k++) {
      const t = k / (pts.length - 1), w = (width / 2) * (1 - t * t * 0.92);
      const d = norm(sub(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(k - 1, 0)])), n = norm(cross(side, d));
      rows.push([this.v(p, add(pts[k], mul(side, -w))), this.v(p, add(pts[k], mul(n, width * 0.14))), this.v(p, add(pts[k], mul(side, w)))]);
    }
    for (let k = 0; k + 1 < rows.length; k++) {
      const [a, b, c] = rows[k], [d, e, f] = rows[k + 1];
      p.indices.push(a, b, e, a, e, d, b, c, f, b, f, e);
    }
  }
  /** A broad oval leaf (hosta, wild ginger): a closed, shallow cup of sixteen triangles. */
  oval(p, at, dir, up, l, w) {
    const d = norm(dir);
    let s = cross(d, up);
    s = len(s) < 1e-6 ? sideOf(d) : norm(s);
    const n = cross(s, d), mid = add(at, mul(d, l * 0.5));
    const rim = [[0, 0], [0.16, 0.36], [0.44, 0.5], [0.76, 0.36], [1, 0], [0.76, -0.36], [0.44, -0.5], [0.16, -0.36]]
      .map(([u, v]) => this.v(p, add(add(add(at, mul(d, l * u)), mul(s, w * v)), mul(n, w * Math.abs(v) * 0.22))));
    const top = this.v(p, mid), under = this.v(p, add(mid, mul(n, -w * 0.04)));
    for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; p.indices.push(top, rim[j], rim[i], under, rim[i], rim[j]); }
  }
  /** A small eight-faced bud or floret. */
  nub(p, c, r, rz = r) {
    const i = [[r, 0, 0], [-r, 0, 0], [0, r, 0], [0, -r, 0], [0, 0, rz], [0, 0, -rz]].map((q) => this.v(p, add(c, q)));
    for (const [a, b, d] of [[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4], [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5]]) p.indices.push(i[a], i[b], i[d]);
  }
}

/** A bent path from a to b: `n` steps, pushed by `bow` (a vector) in the middle, with a little wander. */
function arc(P, a, b, n, bow = [0, 0, 0], wander = 0) {
  const pts = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n, h = 4 * t * (1 - t);
    const q = add(mix(a, b, t), mul(bow, h));
    pts.push(k && k < n && wander ? add(q, [P.rand(-wander, wander), P.rand(-wander, wander), P.rand(-wander, wander)]) : q);
  }
  return pts;
}
const taper = (r0, r1, n) => Array.from({ length: n + 1 }, (_, k) => r0 + (r1 - r0) * (k / n));

/** `n` points spread over the shell of an ellipsoid (center c, radii r), from z-fraction `low` up, pushed inwards at random. */
function shell(P, n, c, r, { low = -0.75, depth = 0.34, lump = 0.14 } = {}) {
  const out = [], phase = P.rand(0, 6.28);
  for (let i = 0; i < n; i++) {
    const z = 1 - ((i + 0.5) / n) * (1 - low), a = i * GOLD + phase, q = Math.sqrt(Math.max(0, 1 - z * z));
    const k = (1 - depth * P.R() ** 2) * (1 + lump * Math.sin(3 * a + phase) * Math.cos(4 * z + phase));
    out.push([c[0] + r[0] * q * Math.cos(a) * k, c[1] + r[1] * q * Math.sin(a) * k, c[2] + r[2] * z * k]);
  }
  return out;
}

/** Three shades of one foliage color, picked for a clump by how high and how far out it sits. */
function shades(P, colors) {
  const parts = [P.part('leaves', colors[0]), P.part('leaves-light', colors[1]), P.part('leaves-dark', colors[2])];
  return (lit) => { const q = lit + P.rand(-0.35, 0.35); return q > 0.68 ? parts[1] : q < 0.34 ? parts[2] : parts[0]; };
}

/** A clump of leaves round `at`, facing mostly outwards from `from` and upwards. */
function clump(P, part, at, from, { n, r, l, w, droop = 0.25 }) {
  const out = norm(sub(at, from));
  for (let i = 0; i < n; i++) {
    const z = P.rand(-1, 1), a = P.rand(0, 6.2832), q = Math.sqrt(1 - z * z), k = r * Math.cbrt(P.R());
    const o = [at[0] + k * q * Math.cos(a), at[1] + k * q * Math.sin(a), at[2] + k * z * 0.75];
    const dir = [out[0] * 0.5 + P.rand(-1, 1), out[1] * 0.5 + P.rand(-1, 1), out[2] * 0.3 + P.rand(-1, 0.6) - droop];
    const up = [out[0] * 0.6 + P.rand(-0.5, 0.5), out[1] * 0.6 + P.rand(-0.5, 0.5), 1];
    P.blade(part, o, dir, up, l * P.rand(0.75, 1.2), w * P.rand(0.8, 1.15));
  }
}

/** Where on the limbs (lists of points with radii) is nearest to q, not above it by much. */
function nearest(limbs, q) {
  let best = null, bd = Infinity;
  for (const L of limbs) for (let k = 1; k < L.pts.length; k++) {
    const p = L.pts[k], d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) + Math.max(0, p[2] - q[2]) * 0.8;
    if (d < bd) { bd = d; best = { at: p, r: L.radii[k] }; }
  }
  return best;
}

/** The crown of a broadleaf: clumps over an ellipsoid, each on a twig from the nearest limb. */
function crown(P, bark, limbs, o) {
  const { c, r, clumps, leaves, l, w, cr, colors, twig = 14, low, depth } = o;
  const pick = shades(P, colors);
  for (const q of shell(P, clumps, c, r, { low, depth })) {
    const near = nearest(limbs, q);
    if (near) {
      const pts = arc(P, near.at, q, 3, [0, 0, P.rand(20, 140)], 40);
      P.tube(bark, pts, taper(Math.min(near.r * 0.6, twig * 2), twig * 0.4, 3), 3);
    }
    const lit = 0.5 + (q[2] - c[2]) / (2 * r[2]);
    clump(P, pick(lit), q, c, { n: leaves, r: cr, l, w, droop: o.droop ?? 0.25 });
  }
}

/** A trunk and its main limbs toward points inside the crown; returns the limbs. */
function skeleton(P, bark, { base = [0, 0, 0], fork, top, tr, c, r, n = 7, reach = 0.66, lean = [0, 0, 0] }) {
  const limbs = [], trunkTop = add([base[0], base[1], fork], lean);
  const trunk = arc(P, base, trunkTop, 4, [P.rand(-1, 1) * tr * 0.6, P.rand(-1, 1) * tr * 0.6, 0], tr * 0.15);
  const radii = [tr * 1.45, tr * 1.05, tr * 0.95, tr * 0.85, tr * 0.78];
  P.tube(bark, trunk, radii, 10);
  const phase = P.rand(0, 6.28);
  const lead = arc(P, trunkTop, [c[0] + P.rand(-150, 150), c[1] + P.rand(-150, 150), top], 5, [P.rand(-200, 200), P.rand(-200, 200), 0], 60);
  const leadR = taper(tr * 0.75, tr * 0.12, 5);
  P.tube(bark, lead, leadR, 7);
  limbs.push({ pts: lead, radii: leadR });
  for (let i = 0; i < n; i++) {
    const a = phase + i * GOLD, t = i / Math.max(1, n - 1);
    const end = [c[0] + r[0] * reach * Math.cos(a) * (1 - t * 0.35), c[1] + r[1] * reach * Math.sin(a) * (1 - t * 0.35), c[2] + r[2] * (-0.35 + t * 0.85)];
    const from = i < n * 0.6 ? mix(trunk[3], trunkTop, P.R()) : lead[1 + Math.floor(P.R() * 2)];
    const pts = arc(P, from, end, 5, [0, 0, r[2] * P.rand(0.04, 0.2)], 70);
    const rs = taper(tr * P.rand(0.42, 0.58), tr * 0.09, 5);
    P.tube(bark, pts, rs, 6);
    limbs.push({ pts, radii: rs });
    // a fork off the middle of the limb
    const side = add(end, [r[0] * P.rand(-0.35, 0.35), r[1] * P.rand(-0.35, 0.35), r[2] * P.rand(0, 0.35)]);
    const fk = arc(P, pts[2], side, 3, [0, 0, r[2] * 0.08], 50), frs = taper(rs[2] * 0.7, tr * 0.06, 3);
    P.tube(bark, fk, frs, 4);
    limbs.push({ pts: fk, radii: frs });
  }
  return limbs;
}

/** A broadleaf tree from a few numbers (all lengths mm). */
function broadleaf(P, o) {
  const bark = P.part('bark', o.bark || '#6b5240');
  const limbs = skeleton(P, bark, { fork: o.fork, top: o.c[2] + o.r[2] * 0.55, tr: o.tr, c: o.c, r: o.r, n: o.limbs ?? 7 });
  crown(P, bark, limbs, o);
  return limbs;
}

/** A spray of needles: a short stem and flat blades along both sides of it (and a few on top). */
function spray(P, part, at, dir, l, w, n) {
  const d = norm(dir), s = sideOf(d), up = norm(cross(s, d));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.3) / n, side = i % 3 === 0 ? -1 : i % 3 === 1 ? 1 : 0;
    const o = add(at, mul(d, l * t));
    const e = add(add(mul(d, 0.75), mul(s, side * 0.85)), mul(up, side ? P.rand(-0.35, 0.15) : P.rand(0.2, 0.7)));
    P.blade(part, o, e, up, w * (1.15 - t * 0.5) * P.rand(0.8, 1.2), w * 0.32, 0.2);
  }
}

/** A conical conifer: a leader and tiers of drooping branches, each hung with sprays. */
function conical(P, { H, R, base, tiers, per, colors, trunk, spl, spw, needles, droop = 0.22, bark = '#5a3d2b' }) {
  const b = P.part('bark', bark), pick = shades(P, colors);
  P.tube(b, [[0, 0, 0], [0, 0, H * 0.3], [0, 0, H * 0.65], [0, 0, H * 0.97]], [trunk * 1.3, trunk * 0.85, trunk * 0.45, trunk * 0.07], 10);
  for (let k = 0; k < tiers; k++) {
    const t = k / tiers, z = base + (H * 0.95 - base) * t, reach = R * (1 - t * 0.93) * P.rand(0.9, 1.05);
    const nb = Math.max(4, Math.round(per * (1 - t * 0.5)));
    for (let i = 0; i < nb; i++) {
      const a = (2 * Math.PI * i) / nb + k * GOLD + P.rand(-0.2, 0.2), L = reach * P.rand(0.82, 1.08);
      const from = [0, 0, z + P.rand(-0.02, 0.02) * H], end = [L * Math.cos(a), L * Math.sin(a), from[2] - L * droop + P.rand(-60, 60)];
      const pts = arc(P, from, end, 4, [0, 0, -L * 0.09], 0);
      P.tube(b, pts, taper(Math.max(8, trunk * 0.28 * (1 - t)), 4, 4), 3);
      const part = pick(0.3 + t * 0.6), m = Math.max(2, Math.round(L / (spl * 0.45)));
      for (let j = 0; j < m; j++) {
        const u = 0.18 + (0.82 * (j + 0.5)) / m, q = mix(from, end, u);
        q[2] -= L * 0.09 * 4 * u * (1 - u);
        for (const sgn of [-1, 1]) {
          const da = a + sgn * P.rand(0.5, 1.15);
          spray(P, part, q, [Math.cos(da), Math.sin(da), P.rand(-0.35, 0.05)], spl * (1 - u * 0.35) * (1 - t * 0.4), spw, needles);
        }
      }
      spray(P, part, mix(from, end, 0.88), sub(end, from), spl * 0.8, spw, needles);
    }
  }
  const tip = pick(0.9);
  for (let i = 0; i < 14; i++) spray(P, tip, [0, 0, H * (0.84 + 0.011 * i)], [Math.cos(i * GOLD), Math.sin(i * GOLD), 0.55], spl * 0.6 * (1 - i / 18), spw, needles);
  spray(P, tip, [0, 0, H * 0.96], [0, 0, 1], H * 0.04, spw, needles);
}

/** Stems from the ground to points over a mound, leaves along them and at their ends. */
function stems(P, { n, c, r, leaves, l, w, cr, colors, stemR, clumps, low = -0.6, depth = 0.45, bark = '#5e4a38', along = true }) {
  const b = P.part('bark', bark), pick = shades(P, colors), limbs = [];
  for (let i = 0; i < n; i++) {
    const a = i * GOLD, d = Math.sqrt((i + 0.5) / n);
    const end = [c[0] + r[0] * 0.75 * d * Math.cos(a), c[1] + r[1] * 0.75 * d * Math.sin(a), c[2] + r[2] * (0.75 - d * d * 0.8)];
    const from = [P.rand(-0.14, 0.14) * r[0], P.rand(-0.14, 0.14) * r[1], 0];
    const pts = arc(P, from, end, 4, [(end[0] - from[0]) * -0.12, (end[1] - from[1]) * -0.12, r[2] * 0.14], stemR);
    const rs = taper(stemR, stemR * 0.25, 4);
    P.tube(b, pts, rs, 5);
    limbs.push({ pts, radii: rs });
    if (along) for (let k = 2; k < 5; k++) clump(P, pick(0.15 + 0.2 * (k - 2)), pts[k], c, { n: Math.round(leaves * 0.5), r: cr * 0.8, l, w });
  }
  const tips = shell(P, clumps, c, r, { low, depth, lump: 0.18 });
  for (const q of tips) {
    const near = nearest(limbs, q);
    if (near) P.tube(b, arc(P, near.at, q, 2, [0, 0, r[2] * 0.05], 0), taper(stemR * 0.35, stemR * 0.12, 2), 3);
    clump(P, pick(0.5 + (q[2] - c[2]) / (2 * r[2])), q, c, { n: leaves, r: cr, l, w, droop: 0.1 });
  }
  return { tips, pick };
}

/** A clipped box of foliage: leaves over its faces, a few deeper, over short stems. */
function hedgeBox(P, { L, W, H, colors, l, w, n, bark = '#5e4a38' }) {
  const b = P.part('bark', bark), pick = shades(P, colors);
  for (let x = -L / 2 + 150; x < L / 2; x += 250) for (const y of [-W * 0.18, W * 0.18]) {
    const pts = arc(P, [x + P.rand(-40, 40), y * 0.5, 0], [x + P.rand(-90, 90), y, H * 0.85], 4, [P.rand(-60, 60), P.rand(-50, 50), 0], 30);
    P.tube(b, pts, taper(16, 5, 4), 4);
  }
  const x = L / 2 - l * 0.4, y = W / 2 - l * 0.4, z = H - l * 0.4;
  const faces = [[L * H, () => [P.rand(-x, x), -y, P.rand(40, z)], [0, -1, 0]], [L * H, () => [P.rand(-x, x), y, P.rand(40, z)], [0, 1, 0]], [L * W, () => [P.rand(-x, x), P.rand(-y, y), z], [0, 0, 1]], [W * H, () => [-x, P.rand(-y, y), P.rand(40, z)], [-1, 0, 0]], [W * H, () => [x, P.rand(-y, y), P.rand(40, z)], [1, 0, 0]]];
  const total = faces.reduce((s, f) => s + f[0], 0);
  for (const [area, at, out] of faces) for (let i = Math.round((n * area) / total); i > 0; i--) {
    const deep = P.R() < 0.28 ? P.rand(0.1, 0.45) * W : P.rand(0, 40);
    const o = sub(at(), mul(out, deep)), part = pick(deep > 60 ? 0.1 : 0.35 + (o[2] / H) * 0.4);
    P.blade(part, o, [out[0] * 0.5 + P.rand(-1, 1), out[1] * 0.5 + P.rand(-1, 1), out[2] * 0.5 + P.rand(-0.6, 1)], add(out, [P.rand(-0.6, 0.6), P.rand(-0.6, 0.6), P.rand(-0.2, 0.9)]), l * P.rand(0.8, 1.2), w * P.rand(0.85, 1.15));
  }
}

/** Grass: blades from a clump, rising and bending over. */
function grass(P, { blades, H, spread, width, bend, colors, steps = 6 }) {
  const pick = shades(P, colors);
  for (let i = 0; i < blades; i++) {
    const a = P.rand(0, 6.2832), q = P.R(), lean = spread * (0.15 + 0.85 * q) * P.rand(0.75, 1.1), h = H * P.rand(0.65, 1) * (1 - q * 0.2);
    const foot = polar(P.rand(0, 6.28), P.rand(0, spread * 0.14), 0), pts = [];
    for (let k = 0; k <= steps; k++) {
      const t = k / steps, out = lean * t ** 1.5, z = h * (t * (1 + bend) - bend * t * t * 1.35);
      pts.push([foot[0] + out * Math.cos(a), foot[1] + out * Math.sin(a), Math.max(0, z)]);
    }
    P.ribbon(pick(P.R()), pts, [-Math.sin(a), Math.cos(a), 0], width * P.rand(0.7, 1.2));
  }
}

// ---- the plants ----
const MAKE = {
  'tree-round': (P) => broadleaf(P, { fork: 2100, tr: 170, c: [0, 0, 5200], r: [3400, 3400, 2750], clumps: 230, leaves: 36, l: 250, w: 140, cr: 430, colors: ['#557d35', '#749a43', '#3b5f2c'] }),
  'tree-ornamental': (P) => {
    broadleaf(P, { fork: 1100, tr: 90, c: [0, 0, 3000], r: [1950, 1950, 1450], clumps: 150, leaves: 30, l: 130, w: 80, cr: 260, colors: ['#62863c', '#86a44c', '#47672f'], limbs: 6, bark: '#62473a', twig: 9 });
    const f = P.part('flowers', '#f1d3da');
    for (const q of shell(P, 170, [0, 0, 3050], [2050, 2050, 1500], { low: -0.45, depth: 0.12 })) for (let i = 0; i < 7; i++) P.nub(f, add(q, [P.rand(-110, 110), P.rand(-110, 110), P.rand(-70, 90)]), P.rand(26, 42), 20);
  },
  'tree-spreading': (P) => broadleaf(P, { fork: 2200, tr: 300, c: [0, 0, 5800], r: [5400, 5400, 2900], clumps: 340, leaves: 33, l: 320, w: 185, cr: 580, colors: ['#4a702d', '#678d38', '#355526'], limbs: 10, low: -0.55, depth: 0.45, twig: 22 }),
  'tree-upright': (P) => broadleaf(P, { fork: 2600, tr: 190, c: [0, 0, 6700], r: [2900, 2900, 4200], clumps: 270, leaves: 34, l: 250, w: 150, cr: 440, colors: ['#4c7a33', '#6d993f', '#345a29'], limbs: 9, low: -0.85 }),
  'tree-birch': (P) => {
    const bark = P.part('bark', '#d8d3c6'), mark = P.part('bark-mark', '#3d3935');
    const trunk = arc(P, [0, 0, 0], [P.rand(-200, 200), P.rand(-200, 200), 8300], 8, [P.rand(-150, 150), P.rand(-150, 150), 0], 40), rs = taper(120, 15, 8);
    P.tube(bark, trunk, rs, 10);
    for (let i = 0; i < 60; i++) {
      const t = P.R() * 0.7, k = Math.floor(t * 8), at = mix(trunk[k], trunk[k + 1], t * 8 - k), r = rs[k] + (rs[k + 1] - rs[k]) * (t * 8 - k), a = P.rand(0, 6.28);
      P.blade(mark, add(at, polar(a, r * 1.0, 0)), [-Math.sin(a), Math.cos(a), P.rand(-0.1, 0.1)], [Math.cos(a), Math.sin(a), 0], P.rand(50, 130), P.rand(14, 34), 0.3);
    }
    const limbs = [{ pts: trunk.slice(3), radii: rs.slice(3) }];
    for (let i = 0; i < 16; i++) {
      const t = 3 + (i / 16) * 4.6, k = Math.floor(t), from = mix(trunk[k], trunk[k + 1], t - k), a = i * GOLD, L = 1800 * (1 - (i / 16) * 0.55);
      const pts = arc(P, from, add(from, polar(a, L, L * 0.45)), 4, [0, 0, L * 0.3], 50), r = taper(rs[k] * 0.45, 8, 4);
      P.tube(bark, pts, r, 5);
      limbs.push({ pts, radii: r });
    }
    crown(P, P.part('twigs', '#6e5a4a'), limbs, { c: [0, 0, 6100], r: [2150, 2150, 2900], clumps: 240, leaves: 30, l: 135, w: 92, cr: 320, colors: ['#7d9c3f', '#9bb653', '#607c33'], droop: 0.8, depth: 0.55, low: -0.85, twig: 7 });
  },
  'tree-spruce': (P) => conical(P, { H: 9000, R: 2100, base: 1000, tiers: 22, per: 8, colors: ['#2e5540', '#43704c', '#203e31'], trunk: 160, spl: 520, spw: 190, needles: 8 }),
  'tree-pine': (P) => {
    const b = P.part('bark', '#7a5540'), pick = shades(P, ['#43663a', '#5b8047', '#30502e']);
    const trunk = arc(P, [0, 0, 0], [P.rand(-300, 300), P.rand(-300, 300), 8400], 8, [P.rand(-250, 250), P.rand(-250, 250), 0], 80), rs = taper(230, 40, 8);
    P.tube(b, trunk, rs, 10);
    for (let i = 0; i < 24; i++) {
      const t = 3.2 + (i / 24) * 4.8, k = Math.floor(t), from = mix(trunk[k], trunk[Math.min(8, k + 1)], t - k), a = i * GOLD;
      const L = 2850 * (1 - (i / 24) * 0.68) * P.rand(0.8, 1.1), end = add(from, polar(a, L, L * P.rand(0.02, 0.26)));
      const pts = arc(P, from, end, 4, [0, 0, -L * 0.07], 90), r = taper(rs[k] * 0.45, 14, 4);
      P.tube(b, pts, r, 6);
      const tufts = Math.round(7 + L / 240);
      for (let j = 0; j < tufts; j++) {
        const u = P.rand(0.42, 1), q = add(mix(from, end, u), [P.rand(-420, 420), P.rand(-420, 420), P.rand(40, 330)]);
        P.tube(b, [mix(from, end, u), q], [12, 5], 3);
        const part = pick(0.3 + (q[2] - 4000) / 7000);
        for (let n = 0; n < 34; n++) {
          const z = P.rand(-0.35, 1), an = P.rand(0, 6.28), s = Math.sqrt(Math.max(0, 1 - z * z));
          P.blade(part, q, [s * Math.cos(an), s * Math.sin(an), z], [P.rand(-1, 1), P.rand(-1, 1), 1], P.rand(230, 360), 26, 0.3);
        }
      }
    }
    for (let n = 0; n < 120; n++) { const an = P.rand(0, 6.28), z = P.rand(0, 1); P.blade(pick(0.9), trunk[8], [Math.cos(an) * (1 - z), Math.sin(an) * (1 - z), z], [0, 0, 1], P.rand(230, 420), 30, 0.3); }
  },
  'tree-columnar': (P) => {
    const b = P.part('bark', '#5e4636'), H = 8000;
    const trunk = arc(P, [0, 0, 0], [0, 0, H * 0.93], 8, [0, 0, 0], 25), rs = taper(110, 14, 8);
    P.tube(b, trunk, rs, 10);
    const limbs = [{ pts: trunk.slice(1), radii: rs.slice(1) }];
    for (let i = 0; i < 26; i++) {
      const z = 700 + (i / 26) * 6200, a = i * GOLD, out = 640 * Math.sin(Math.PI * (0.12 + (0.8 * i) / 26));
      const pts = arc(P, [0, 0, z], polar(a, out, z + 1100), 4, polar(a, out * 0.2, -120), 25), r = taper(38, 6, 4);
      P.tube(b, pts, r, 4);
      limbs.push({ pts, radii: r });
    }
    crown(P, b, limbs, { c: [0, 0, 4400], r: [860, 860, 3600], clumps: 250, leaves: 34, l: 150, w: 100, cr: 250, colors: ['#3f6a33', '#598540', '#2c4c27'], droop: -0.5, low: -1, depth: 0.4, twig: 8 });
  },
  'tree-palm': (P) => {
    const b = P.part('bark', '#8d775a'), ring = P.part('bark-mark', '#6f5b43'), top = [420, 0, 6200];
    const trunk = arc(P, [0, 0, 0], top, 24, [-260, 90, 0], 0);
    const rs = trunk.map((_, k) => (210 - 60 * Math.min(1, k / 8)) * (k % 2 ? 1.09 : 0.94));
    P.tube(b, trunk, rs, 12);
    for (let k = 3; k < 24; k += 2) P.tube(ring, [add(trunk[k], [0, 0, -14]), add(trunk[k], [0, 0, 26])], [rs[k] * 1.04, rs[k] * 1.04], 12);
    P.tube(P.part('crownshaft', '#6b8a3c'), [top, add(top, [20, 0, 420]), add(top, [30, 0, 760])], [190, 150, 40], 12);
    const pick = shades(P, ['#4d7a30', '#6c9a3c', '#3a5f27']), dead = P.part('dead-fronds', '#9c8454'), rachis = P.part('stems', '#8a9a45');
    const head = add(top, [20, 0, 500]);
    for (let f = 0; f < 22; f++) {
      const old = f >= 19, a = f * GOLD, el = old ? -0.75 : 1.15 - (f / 19) * 1.35, L = P.rand(2500, 3000);
      const mid = add(head, polar(a, L * 0.55 * Math.cos(el), L * 0.55 * Math.sin(el) + (old ? -200 : 200)));
      const end = add(head, polar(a, L * (old ? 0.45 : 0.94), L * Math.sin(el) * 0.5 - (old ? 2000 : 700)));
      const at = (t) => add(add(mul(head, (1 - t) * (1 - t)), mul(mid, 2 * t * (1 - t) * 1.08)), add(mul(end, t * t), mul(add(head, mid), -t * (1 - t) * 0.08)));
      const spine = Array.from({ length: 9 }, (_, k) => at(k / 8));
      P.tube(old ? dead : rachis, spine, taper(34, 4, 8), 4);
      const part = old ? dead : pick(0.25 + 0.5 * Math.max(0, el));
      for (let i = 0; i < 70; i++) {
        const t = 0.1 + (0.88 * i) / 70, p = at(t), d = norm(sub(at(Math.min(1, t + 0.04)), p)), s = sideOf(d);
        for (const sgn of [-1, 1]) {
          const dir = add(add(mul(s, sgn), mul(d, 0.85)), [0, 0, P.rand(-0.65, -0.15)]);
          P.blade(part, p, dir, [0, 0, 1], (old ? 380 : 620) * Math.sin(Math.PI * (0.12 + t * 0.82)) * P.rand(0.85, 1.1), old ? 34 : 62, 0.35);
        }
      }
    }
    const nut = P.part('fruit', '#8f6a2c');
    for (let i = 0; i < 9; i++) P.nub(nut, add(top, polar(i * GOLD, 220, 330 + (i % 3) * 90)), 110, 130);
  },
  'tree-weeping': (P) => {
    const b = P.part('bark', '#665241'), pick = shades(P, ['#8aa648', '#a6bd5a', '#6f8b3a']), c = [0, 0, 4500];
    const limbs = skeleton(P, b, { fork: 1800, top: 6200, tr: 230, c, r: [2900, 2900, 2100], n: 11, reach: 0.82 });
    const twigs = P.part('twigs', '#7b7a3c');
    for (const q of shell(P, 285, [0, 0, 4700], [3100, 3100, 2100], { low: -0.25, depth: 0.5 })) {
      const near = nearest(limbs, q);
      if (near) P.tube(b, arc(P, near.at, q, 3, [0, 0, 280], 40), taper(Math.min(26, near.r * 0.6), 6, 3), 3);
      const drop = Math.min(q[2] - P.rand(350, 1800), P.rand(1400, 3400)), out = norm([q[0], q[1], 0]), pts = [q];
      for (let k = 1; k <= 6; k++) { const t = k / 6; pts.push([q[0] + out[0] * 260 * Math.sin(t * 1.6) + P.rand(-25, 25), q[1] + out[1] * 260 * Math.sin(t * 1.6) + P.rand(-25, 25), q[2] - drop * t * t * 0.55 - drop * t * 0.45]); }
      P.tube(twigs, pts, taper(6, 2, 6), 3);
      const part = pick((q[2] - 3500) / 3000);
      for (let i = 0; i < 23; i++) {
        const u = P.R() * 6, k = Math.min(5, Math.floor(u)), at = mix(pts[k], pts[k + 1], u - k), a = P.rand(0, 6.28);
        P.blade(part, at, [Math.cos(a) * 0.5, Math.sin(a) * 0.5, -1], [Math.cos(a), Math.sin(a), 0.3], P.rand(150, 240), 40);
      }
      clump(P, part, q, c, { n: 8, r: 260, l: 190, w: 52, droop: 1 });
    }
  },
  'tree-multistem': (P) => {
    const b = P.part('bark', '#8a7a68'), limbs = [], c = [0, 0, 3700];
    for (let i = 0; i < 5; i++) {
      const a = i * GOLD, from = polar(a, 160, 0), end = polar(a, i ? 1500 : 200, i ? P.rand(3600, 4500) : 4900);
      const pts = arc(P, from, end, 6, polar(a, -280, 200), 45), r = taper(85, 14, 6);
      P.tube(b, pts, r, 8);
      limbs.push({ pts, radii: r });
      for (let j = 0; j < 3; j++) {
        const s = pts[2 + j], e = add(s, polar(a + P.rand(-1.4, 1.4), P.rand(500, 1100), P.rand(300, 900)));
        const br = arc(P, s, e, 3, [0, 0, 120], 40), rr = taper(r[2 + j] * 0.7, 7, 3);
        P.tube(b, br, rr, 5);
        limbs.push({ pts: br, radii: rr });
      }
    }
    crown(P, b, limbs, { c, r: [2450, 2450, 1800], clumps: 220, leaves: 30, l: 150, w: 92, cr: 300, colors: ['#6a8c3d', '#8aa84c', '#4f6d31'], depth: 0.45, twig: 9 });
  },
  'shrub-mounded': (P) => stems(P, { n: 16, c: [0, 0, 500], r: [760, 760, 560], clumps: 130, leaves: 19, l: 112, w: 72, cr: 130, colors: ['#4f7837', '#6b9446', '#38592c'], stemR: 13 }),
  'shrub-boxwood': (P) => stems(P, { n: 12, c: [0, 0, 340], r: [380, 380, 340], clumps: 175, leaves: 13, l: 60, w: 42, cr: 60, colors: ['#3f6b30', '#5a8a3b', '#2c4d26'], stemR: 8, low: -0.9, depth: 0.14 }),
  'shrub-upright': (P) => stems(P, { n: 20, c: [0, 0, 1180], r: [590, 590, 820], clumps: 120, leaves: 18, l: 92, w: 52, cr: 140, colors: ['#54803a', '#739f49', '#3a5e2d'], stemR: 15, low: -0.9 }),
  'shrub-redleaf': (P) => stems(P, { n: 18, c: [0, 0, 1000], r: [740, 740, 780], clumps: 115, leaves: 19, l: 88, w: 58, cr: 150, colors: ['#7a2f35', '#a34a3f', '#54212c'], stemR: 15, low: -0.75, bark: '#4d3230' }),
  'shrub-spreading': (P) => {
    const b = P.part('bark', '#5e4a38'), pick = shades(P, ['#557f38', '#76a047', '#3d602c']);
    for (let i = 0; i < 30; i++) {
      const a = i * GOLD, out = P.rand(550, 1080), h = P.rand(230, 700) * (1 - out / 2600);
      const pts = arc(P, polar(a, 40, 0), polar(a, out, h), 7, [0, 0, P.rand(280, 620)], 25), r = taper(14, 3, 7);
      P.tube(b, pts, r, 4);
      for (let k = 2; k <= 7; k++) clump(P, pick(pts[k][2] / 900), pts[k], [0, 0, 100], { n: 17, r: 140, l: 72, w: 40, droop: 0.2 });
    }
  },
  'shrub-hedge': (P) => hedgeBox(P, { L: 2000, W: 600, H: 1200, colors: ['#44702f', '#5f8c3c', '#2f5126'], l: 112, w: 76, n: 3300 }),
  'shrub-hedge-conifer': (P) => {
    const b = P.part('bark', '#5a4030'), pick = shades(P, ['#3a6540', '#55824c', '#284a31']);
    for (let k = 0; k < 5; k++) {
      const x = -800 + k * 400;
      P.tube(b, [[x, 0, 0], [x, 0, 1700]], [35, 6], 6);
      for (let i = 0; i < 100; i++) {
        const t = (i + 0.5) / 100, z = 60 + t * 1600, a = i * GOLD, rr = (t > 0.85 ? 1 - (t - 0.85) * 3.5 : 1) * P.rand(0.55, 1);
        const at = [x + Math.cos(a) * 170 * rr, Math.sin(a) * 210 * rr, z];
        spray(P, pick(0.25 + t * 0.5 + (rr - 0.8)), at, [Math.cos(a) * 0.6, Math.sin(a) * 0.6, P.rand(0.4, 1.1)], 250, 170, 7);
      }
    }
  },
  'shrub-hydrangea': (P) => {
    const { tips } = stems(P, { n: 14, c: [0, 0, 560], r: [650, 650, 540], clumps: 70, leaves: 11, l: 130, w: 92, cr: 150, colors: ['#4d7a37', '#689745', '#365a2a'], stemR: 11, along: true });
    const f = P.part('flowers', '#e8ead9'), f2 = P.part('flowers-shade', '#cbd3ae');
    for (const q of shell(P, 34, [0, 0, 640], [660, 660, 560], { low: -0.15, depth: 0.08 })) {
      for (let i = 0; i < 30; i++) {
        const z = P.rand(-0.3, 1), a = P.rand(0, 6.28), s = Math.sqrt(1 - z * z), o = add(q, [s * Math.cos(a) * 112, s * Math.sin(a) * 112, z * 82]);
        const part = z < 0.15 ? f2 : f, d = norm([Math.sin(a), -Math.cos(a), P.rand(-0.4, 0.4)]);
        for (const e of [d, cross(d, norm(sub(o, q)))]) P.blade(part, add(o, mul(e, -22)), e, sub(o, q), 44, 30, 0.05);
      }
    }
    return tips;
  },
  'shrub-azalea': (P) => {
    stems(P, { n: 14, c: [0, 0, 370], r: [520, 520, 370], clumps: 120, leaves: 13, l: 52, w: 30, cr: 95, colors: ['#416b32', '#5b883f', '#2e4e27'], stemR: 9 });
    const f = P.part('flowers', '#d2547f'), f2 = P.part('flowers-shade', '#e88aa8');
    for (const q of shell(P, 190, [0, 0, 385], [545, 545, 400], { low: -0.35, depth: 0.1 })) {
      const out = norm(sub(q, [0, 0, 250])), u = sideOf(out), v = cross(out, u), part = P.R() < 0.65 ? f : f2;
      for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.2832; P.blade(part, q, add(add(mul(u, Math.cos(a)), mul(v, Math.sin(a))), mul(out, 0.45)), out, P.rand(30, 42), 24, 0.1); }
    }
  },
  'shrub-lavender': (P) => {
    const leaf = shades(P, ['#8a9c80', '#a3b296', '#6e8268']), stalk = P.part('stems', '#8d9b72'), f = P.part('flowers', '#7a5fae'), f2 = P.part('flowers-shade', '#9a83c6');
    for (let i = 0; i < 540; i++) {
      const a = P.rand(0, 6.28), d = Math.sqrt(P.R()), end = [Math.cos(a) * d * 300, Math.sin(a) * d * 300, P.rand(90, 320) * (1 - d * 0.45)];
      P.blade(leaf(end[2] / 320), [end[0] * 0.5, end[1] * 0.5, end[2] * 0.35], sub(end, [0, 0, -60]), [Math.cos(a), Math.sin(a), 0.5], P.rand(90, 150), 13, 0.3);
      P.blade(leaf(P.R()), mul(end, 0.8), [Math.cos(a) * d, Math.sin(a) * d, P.rand(0.3, 1.2)], [0, 0, 1], P.rand(70, 120), 12, 0.3);
    }
    for (let i = 0; i < 130; i++) {
      const a = i * GOLD, d = Math.sqrt((i + 0.5) / 130), end = [Math.cos(a) * d * 390, Math.sin(a) * d * 390, 630 - d * d * 250 + P.rand(-40, 30)];
      const pts = arc(P, [end[0] * 0.22, end[1] * 0.22, 80], end, 3, [end[0] * -0.08, end[1] * -0.08, 30], 6);
      P.tube(stalk, pts, taper(3, 2, 3), 3);
      const dir = norm(sub(end, pts[2]));
      for (let k = 0; k < 7; k++) P.nub(k % 3 === 2 ? f2 : f, add(end, mul(dir, -k * 13)), 8 + Math.min(k, 3) * 2, 9);
    }
  },
  'shrub-juniper': (P) => {
    const b = P.part('bark', '#5a4232'), pick = shades(P, ['#4c735a', '#6c9270', '#355545']);
    for (let i = 0; i < 26; i++) {
      const a = i * GOLD, out = P.rand(420, 930), h = P.rand(200, 620) * (1 - out / 2400);
      const pts = arc(P, polar(a, 30, 40), polar(a, out, h), 6, [0, 0, P.rand(90, 240)], 30);
      P.tube(b, pts, taper(18, 3, 6), 4);
      for (let k = 1; k <= 6; k++) {
        const part = pick(0.15 + k * 0.11);
        for (const sgn of [-1, 1]) spray(P, part, pts[k], [Math.cos(a + sgn), Math.sin(a + sgn), P.rand(0.05, 0.6)], P.rand(140, 260), 85, 7);
        spray(P, part, pts[k], [Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0.9], 150, 65, 7);
      }
    }
  },
  'shrub-conifer-cone': (P) => conical(P, { H: 1600, R: 450, base: 70, tiers: 12, per: 7, colors: ['#44714a', '#679355', '#315538'], trunk: 30, spl: 130, spw: 62, needles: 5, droop: -0.25 }),
  'shrub-grass-fountain': (P) => {
    grass(P, { blades: 440, H: 900, spread: 650, width: 15, bend: 0.55, colors: ['#8aa24c', '#aab95f', '#697f38'] });
    const plume = P.part('flowers', '#cbb489'), stalk = P.part('stems', '#b3a46c');
    for (let i = 0; i < 46; i++) {
      const a = i * GOLD, d = Math.sqrt((i + 0.5) / 46) * 430, end = [Math.cos(a) * d, Math.sin(a) * d, 1000 - (d * d) / 800];
      P.tube(stalk, arc(P, [0, 0, 0], end, 4, [end[0] * -0.2, end[1] * -0.2, 120], 8), taper(3.5, 1.5, 4), 3);
      for (let k = 0; k < 16; k++) P.blade(plume, add(end, [0, 0, -k * 8]), [P.rand(-1, 1), P.rand(-1, 1), P.rand(0.2, 1.4)], [Math.cos(a), Math.sin(a), 0], P.rand(30, 60), 9);
    }
  },
  'shrub-grass-upright': (P) => {
    grass(P, { blades: 320, H: 1050, spread: 340, width: 14, bend: 0.18, colors: ['#789446', '#96ac57', '#5b7334'] });
    const plume = P.part('flowers', '#c9a86a'), stalk = P.part('stems', '#b09a5e');
    for (let i = 0; i < 70; i++) {
      const a = i * GOLD, d = Math.sqrt((i + 0.5) / 70), end = [Math.cos(a) * d * 260, Math.sin(a) * d * 260, 1540 - d * 200 + P.rand(-80, 40)];
      const foot = [end[0] * 0.2, end[1] * 0.2, 0], dir = norm(sub(end, foot));
      P.tube(stalk, [foot, mix(foot, end, 0.5), end], [4, 3, 1.5], 3);
      for (let k = 0; k < 24; k++) P.blade(plume, add(end, mul(dir, -k * 13)), add(mul(dir, 1.2), [P.rand(-0.5, 0.5), P.rand(-0.5, 0.5), 0]), [Math.cos(a), Math.sin(a), 0], P.rand(35, 65), 9);
    }
  },
  'shrub-fern': (P) => {
    const pick = shades(P, ['#4f8a38', '#71a748', '#38662c']), rib = P.part('stems', '#5d6b2c');
    for (let f = 0; f < 34; f++) {
      const a = f * GOLD, young = f / 34, out = 650 * (1 - young * 0.6) * P.rand(0.85, 1.05), h = 420 + young * 420;
      const at = (t) => [Math.cos(a) * out * t, Math.sin(a) * out * t, Math.max(10, h * (2.1 * t - (1.55 - young * 0.7) * t * t))];
      P.tube(rib, Array.from({ length: 9 }, (_, k) => at(k / 8)), taper(7, 1.5, 8), 3);
      const part = pick(0.2 + young * 0.7);
      for (let i = 0; i < 24; i++) {
        const t = 0.12 + (0.86 * i) / 24, p = at(t), d = norm(sub(at(Math.min(1, t + 0.04)), p)), s = sideOf(d);
        for (const sgn of [-1, 1]) P.blade(part, p, add(add(mul(s, sgn), mul(d, 0.45)), [0, 0, P.rand(-0.2, 0.1)]), [0, 0, 1], 150 * Math.sin(Math.PI * (0.08 + t * 0.9)) * P.rand(0.85, 1.1), 32, 0.2);
      }
      P.blade(part, at(0.98), sub(at(1), at(0.95)), [0, 0, 1], 70, 24);
    }
  },
  'shrub-agave': (P) => {
    const pick = shades(P, ['#6f9484', '#8db09c', '#557769']), spine = P.part('spines', '#5a3b2a');
    for (let i = 0; i < 46; i++) {
      const t = i / 46, a = i * GOLD, el = 0.12 + t * 1.3, L = (640 - t * 180) * P.rand(0.9, 1.08), part = pick(0.2 + t * 0.7);
      const out = [Math.cos(a), Math.sin(a), 0], side = [-Math.sin(a), Math.cos(a), 0], rows = [];
      let p = polar(a, 30, 40 + t * 120);
      for (let k = 0; k <= 7; k++) {
        const u = k / 7, e = el + (u - 0.45) * 0.5, dir = add(mul(out, Math.cos(e)), [0, 0, Math.sin(e)]), n = norm(cross(dir, side));
        const w = 75 * Math.sin(Math.PI * (0.2 + 0.79 * u)) ** 0.8 + 1, th = 30 * (1 - u) + 2;
        // a thick, hollowed blade: edges raised, the middle below them on top, a keel underneath
        rows.push([p, add(p, mul(side, w)), add(p, mul(n, -th * 0.25)), add(p, mul(side, -w)), add(p, mul(n, th))].slice(1).map((q) => P.v(part, q)));
        if (k < 7) p = add(p, mul(dir, L / 7));
      }
      for (let k = 0; k < 7; k++) for (let j = 0; j < 4; j++) {
        const q = rows[k], r = rows[k + 1], m = (j + 1) % 4;
        part.indices.push(q[j], r[j], r[m], q[j], r[m], q[m]);
      }
      const e = el + 0.55 * 0.5;
      P.tube(spine, [p, add(p, add(mul(out, 45 * Math.cos(e)), [0, 0, 45 * Math.sin(e)]))], [5, 0.5], 4);
    }
  },
};

// ---- more shapes: flowers, herbaceous plants, carpets, climbers ----
/** A flat flower: `n` petals round a center, facing `up`. */
function bloom(P, part, c, up, r, n = 6, cup = 0.3) {
  const d = norm(up), u = sideOf(d), v = cross(d, u), turn = P.rand(0, 6.28);
  for (let i = 0; i < n; i++) { const a = turn + (i / n) * 6.2832; P.blade(part, c, add(add(mul(u, Math.cos(a)), mul(v, Math.sin(a))), mul(d, cup)), d, r, r * (5.2 / n), 0.12); }
}
/** Foliage in a low dome: leaves from the ground up, facing out and up. */
function dome(P, pick, { r, h, n, l, w, cup = 0.6 }) {
  for (let i = 0; i < n; i++) {
    const a = P.rand(0, 6.2832), q = Math.sqrt(P.R()), top = Math.sqrt(Math.max(0, 1 - q * q * 0.85));
    const z = P.rand(0.15, 1) * top * h, at = [Math.cos(a) * q * r, Math.sin(a) * q * r, z * 0.85];
    P.blade(pick(z / h), at, [Math.cos(a) * (0.3 + q) + P.rand(-0.6, 0.6), Math.sin(a) * (0.3 + q) + P.rand(-0.6, 0.6), P.rand(-0.1, cup)], [P.rand(-0.3, 0.3), P.rand(-0.3, 0.3), 1], l * P.rand(0.7, 1.2), w * P.rand(0.8, 1.15));
  }
}
/** A flower stalk from the clump to `end`, returns its direction at the top. */
function stalk(P, part, end, r = 4, spread = 0.25) {
  const pts = arc(P, [end[0] * spread, end[1] * spread, 0], end, 4, [end[0] * -0.1, end[1] * -0.1, end[2] * 0.06], 4);
  P.tube(part, pts, taper(r, r * 0.5, 4), 3);
  return norm(sub(end, pts[3]));
}
/** `n` flower heads spread over a clump: (i, end, top direction) is drawn by `head`. */
function heads(P, stems, n, { r, h, low = 0.65 }, head) {
  for (let i = 0; i < n; i++) {
    const a = i * GOLD, q = Math.sqrt((i + 0.5) / n), end = [Math.cos(a) * q * r, Math.sin(a) * q * r, h * P.rand(low, 1) * (1 - q * 0.18)];
    head(i, end, stalk(P, stems, end, Math.max(2.5, h * 0.005)));
  }
}
/** Long leaves fanning from the ground (iris, flax, lily). */
function swords(P, pick, { n, len: L, width, lean, bend, r }) {
  for (let i = 0; i < n; i++) {
    const a = i * GOLD, q = Math.sqrt((i + 0.5) / n), out = L * lean * q * P.rand(0.7, 1.2), h = L * P.rand(0.7, 1) * (1 - q * lean * 0.4);
    const foot = [Math.cos(a) * r * q, Math.sin(a) * r * q, 0], pts = [];
    for (let k = 0; k <= 6; k++) { const t = k / 6; pts.push([foot[0] + Math.cos(a) * out * t ** 1.6, foot[1] + Math.sin(a) * out * t ** 1.6, Math.max(0, h * (t * (1 + bend) - bend * t * t * 1.4))]); }
    P.ribbon(pick(P.R()), pts, [-Math.sin(a), Math.cos(a), 0], width * P.rand(0.75, 1.15));
  }
}
const greens = (base) => [base, tint(base, 1.22), tint(base, 0.74)];
function tint(hexColor, k) { return '#' + [1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(hexColor.slice(i, i + 2), 16) * k))).toString(16).padStart(2, '0')).join(''); }
const flowerPair = (P, c) => { const a = P.part('flowers', c), b = P.part('flowers-shade', tint(c, 1.18)); return () => (P.R() < 0.62 ? a : b); };
const colorsOf = (slug) => [].concat(LOOK[slug]);

/** A climber on a timber trellis (it cannot stand by itself). */
function climber(P, slug, { l, w, leaves, lobed = false, flower = null, count = 0 }) {
  const [leaf, fc] = colorsOf(slug), [W, D, H] = KINDS.find((k) => k[0] === slug)[3], pick = shades(P, greens(leaf));
  const wood = P.part('support', '#8a6a4a'), bark = P.part('bark', '#5e4a38');
  for (const x of [-W * 0.46, 0, W * 0.46]) P.tube(wood, [[x, D * 0.12, 0], [x, D * 0.12, H * 0.97]], [28, 28], 6);
  for (let k = 1; k <= 5; k++) P.tube(wood, [[-W * 0.48, D * 0.12, (H * k) / 5.3], [W * 0.48, D * 0.12, (H * k) / 5.3]], [16, 16], 4);
  const spine = [];
  for (let i = 0; i < 9; i++) {
    const x0 = (i / 8 - 0.5) * W * 0.3, x1 = (i / 8 - 0.5) * W * 0.92, pts = [];
    for (let k = 0; k <= 8; k++) { const t = k / 8; pts.push([x0 + (x1 - x0) * t + Math.sin(t * 9 + i) * 90, Math.cos(t * 11 + i) * D * 0.08, H * t * P.rand(0.93, 1)]); }
    P.tube(bark, pts, taper(18, 4, 8), 4);
    spine.push(pts);
  }
  const point = () => { const s = spine[Math.floor(P.R() * 9)], k = Math.floor(P.R() * 8), q = mix(s[k], s[k + 1], P.R()); return [q[0] + P.rand(-0.1, 0.1) * W, q[1] - P.rand(0, 0.45) * D, Math.max(30, q[2] + P.rand(-200, 200))]; };
  for (let i = 0; i < leaves; i++) {
    const q = point(), dir = [P.rand(-1, 1), P.rand(-0.5, 0.2), P.rand(-1, 0.6)], part = pick(q[2] / H);
    if (lobed) for (const t of [-0.75, 0, 0.75]) P.blade(part, q, [dir[0] + t * dir[2], dir[1], dir[2] - t * dir[0]], [0, -1, 0.3], l * (t ? 0.72 : 1), w * 0.55);
    else P.blade(part, q, dir, [0, -1, 0.5], l * P.rand(0.75, 1.2), w);
  }
  if (!flower) return;
  const f = flowerPair(P, fc);
  for (let i = 0; i < count; i++) {
    const q = add(point(), [0, -D * 0.12, 0]);
    if (flower === 'star') bloom(P, f(), q, [P.rand(-0.4, 0.4), -1, P.rand(0, 0.7)], P.rand(45, 70), 5, 0.15);
    else if (flower === 'bract') for (let j = 0; j < 3; j++) bloom(P, f(), add(q, [P.rand(-70, 70), P.rand(-40, 30), P.rand(-70, 70)]), [P.rand(-0.6, 0.6), -1, P.rand(-0.2, 0.9)], P.rand(45, 65), 3, 0.5);
    else if (flower === 'trumpet') { const d = norm([P.rand(-0.6, 0.6), -1, P.rand(-0.5, 0.5)]), part = f(), tip = add(q, mul(d, 90)); P.tube(part, [q, tip], [8, 22], 5); bloom(P, part, tip, d, 48, 5, 0.25); }
    else { const L = P.rand(250, 520), part = f(); P.tube(bark, [q, add(q, [0, 0, -L])], [3, 1], 3); for (let j = 0; j < 46; j++) { const t = j / 46, rr = 62 * (1 - t * 0.8); P.nub(j % 3 ? part : f(), add(q, [P.rand(-rr, rr), P.rand(-rr, rr), -L * t]), 20 * (1 - t * 0.45), 24); } }
  }
}
/** A carpet: small leaves in a very low dome, flowers on top where it flowers. */
function carpet(P, slug, { n, l, w, h, r = 300, flowers = 0, petals = 5, size = 22, h2 = 0 }) {
  const [leaf, fc] = colorsOf(slug), pick = shades(P, greens(leaf));
  dome(P, pick, { r, h, n, l, w, cup: 0.8 });
  if (!flowers) return;
  const f = flowerPair(P, fc);
  for (let i = 0; i < flowers; i++) { const a = P.rand(0, 6.28), q = Math.sqrt(P.R()) * r * 0.95; bloom(P, f(), [Math.cos(a) * q, Math.sin(a) * q, h * (1 - (q / r) ** 2 * 0.45) + P.rand(-8, 14) + h2], [P.rand(-0.3, 0.3), P.rand(-0.3, 0.3), 1], size * P.rand(0.8, 1.2), petals, 0.2); }
}

Object.assign(MAKE, {
  'tree-fan-palm': (P) => fanPalm(P, 'tree-fan-palm', { H: 7200, crown: 1500, fronds: 30, trunk: 160 }),
  'shrub-fan-palm': (P) => { for (const [x, y, H] of [[0, 0, 1100], [380, 120, 600], [-300, 260, 750], [-60, -360, 420]]) fanPalm(P, 'shrub-fan-palm', { H, crown: 720, fronds: 14, trunk: 90, at: [x, y] }); },
  'tree-cedar': (P) => {
    const b = P.part('bark', '#5f4a3c'), pick = shades(P, greens(colorsOf('tree-cedar')[0])), H = 9000;
    P.tube(b, [[0, 0, 0], [0, 0, H * 0.4], [0, 0, H * 0.96]], [260, 150, 20], 10);
    for (let k = 0; k < 11; k++) {
      const z = 1600 + k * 640, R = 4500 * (1 - k / 13) * P.rand(0.8, 1.05), nb = 6;
      for (let i = 0; i < nb; i++) {
        const a = (i / nb) * 6.2832 + k * GOLD, end = [Math.cos(a) * R, Math.sin(a) * R, z + P.rand(-150, 250)], from = [0, 0, z - 200];
        const pts = arc(P, from, end, 4, [0, 0, 220], 50);
        P.tube(b, pts, taper(70 * (1 - k / 14), 8, 4), 4);
        for (let j = 0; j < 16; j++) {
          const u = P.rand(0.3, 1), q = add(mix(from, end, u), [P.rand(-500, 500), P.rand(-500, 500), 220 * 4 * u * (1 - u) + P.rand(-40, 90)]);
          for (let m = 0; m < 3; m++) spray(P, pick(0.3 + k / 15), q, [Math.cos(a + m * 2.1), Math.sin(a + m * 2.1), P.rand(-0.1, 0.25)], P.rand(380, 560), 230, 6);
        }
      }
    }
  },
  'tree-stone-pine': (P) => {
    const b = P.part('bark', '#7a5440'), [leaf] = colorsOf('tree-stone-pine'), c = [0, 0, 6500], r = [4200, 4200, 1500];
    const limbs = skeleton(P, b, { fork: 4300, top: 7000, tr: 240, c, r, n: 9, reach: 0.8 }), pick = shades(P, greens(leaf));
    for (const q of shell(P, 330, c, r, { low: -0.15, depth: 0.4 })) {
      const near = nearest(limbs, q);
      if (near) P.tube(b, arc(P, near.at, q, 2, [0, 0, 80], 30), taper(28, 8, 2), 3);
      const part = pick((q[2] - 5500) / 2200);
      for (let n = 0; n < 34; n++) { const z = P.rand(-0.25, 1), a = P.rand(0, 6.28), s = Math.sqrt(1 - z * z); P.blade(part, q, [s * Math.cos(a), s * Math.sin(a), z], [P.rand(-1, 1), P.rand(-1, 1), 1], P.rand(260, 400), 34, 0.3); }
    }
  },
  'tree-olive': (P) => {
    const b = P.part('bark', '#8b8072'), limbs = [], c = [0, 0, 3300], r = [2700, 2700, 1700];
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1, pts = arc(P, polar(a, 130, 0), polar(a, 1100, 3400), 6, polar(a + 1.6, 420, 0), 130), rs = taper(230, 40, 6);
      P.tube(b, pts, rs, 9);
      limbs.push({ pts, radii: rs });
      for (let j = 2; j < 5; j++) { const br = arc(P, pts[j], add(pts[j], polar(a + P.rand(-2, 2), P.rand(800, 1500), P.rand(200, 900))), 3, [0, 0, 150], 80), rr = taper(rs[j] * 0.55, 12, 3); P.tube(b, br, rr, 5); limbs.push({ pts: br, radii: rr }); }
    }
    crown(P, b, limbs, { c, r, clumps: 260, leaves: 34, l: 150, w: 45, cr: 330, colors: greens(colorsOf('tree-olive')[0]), depth: 0.55, twig: 10, droop: 0.1 });
  },
  'shrub-rose': (P) => {
    const [leaf, fc] = colorsOf('shrub-rose');
    stems(P, { n: 16, c: [0, 0, 850], r: [680, 680, 600], clumps: 105, leaves: 14, l: 80, w: 52, cr: 130, colors: greens(leaf), stemR: 11 });
    const f = flowerPair(P, fc);
    for (const q of shell(P, 46, [0, 0, 870], [730, 730, 650], { low: -0.2, depth: 0.15 })) { const out = norm(sub(q, [0, 0, 500])), part = f(); bloom(P, part, q, out, 72, 7, 0.25); bloom(P, f(), add(q, mul(out, 14)), out, 46, 6, 0.8); bloom(P, part, add(q, mul(out, 24)), out, 26, 5, 1.6); }
  },
  'shrub-panicle': (P) => {
    const [leaf, fc] = colorsOf('shrub-panicle');
    stems(P, { n: 18, c: [0, 0, 1300], r: [920, 920, 900], clumps: 100, leaves: 15, l: 130, w: 68, cr: 200, colors: greens(leaf), stemR: 17, low: -0.8 });
    const f = flowerPair(P, fc);
    for (const q of shell(P, 55, [0, 0, 1450], [930, 930, 850], { low: -0.05, depth: 0.12 })) {
      const d = norm([q[0] * 0.5, q[1] * 0.5, 700]), u = sideOf(d), v = cross(d, u);
      for (let j = 0; j < 32; j++) { const t = j / 32, rr = 75 * (1 - t * 0.85), a = j * GOLD; bloom(P, f(), add(q, add(mul(d, t * 300), add(mul(u, Math.cos(a) * rr), mul(v, Math.sin(a) * rr)))), add(mul(u, Math.cos(a)), add(mul(v, Math.sin(a)), mul(d, 0.6))), 34, 4, 0.3); }
    }
  },
  'shrub-camellia': (P) => {
    const [leaf, fc] = colorsOf('shrub-camellia');
    stems(P, { n: 16, c: [0, 0, 1200], r: [880, 880, 950], clumps: 150, leaves: 15, l: 120, w: 76, cr: 175, colors: greens(leaf), stemR: 17, low: -0.85, depth: 0.25 });
    const f = flowerPair(P, fc);
    for (const q of shell(P, 60, [0, 0, 1220], [990, 990, 1030], { low: -0.4, depth: 0.06 })) { const out = norm(sub(q, [0, 0, 900])); bloom(P, f(), q, out, 90, 7, 0.3); bloom(P, f(), add(q, mul(out, 16)), out, 56, 5, 0.9); }
  },
  'shrub-berry': (P) => {
    const [leaf, fc] = colorsOf('shrub-berry');
    stems(P, { n: 20, c: [0, 0, 1200], r: [900, 900, 950], clumps: 150, leaves: 16, l: 75, w: 40, cr: 160, colors: greens(leaf), stemR: 16, low: -0.8 });
    const f = flowerPair(P, fc);
    for (const q of shell(P, 90, [0, 0, 1220], [940, 940, 980], { low: -0.4, depth: 0.12 })) for (let j = 0; j < 14; j++) P.nub(f(), add(q, [P.rand(-80, 80), P.rand(-80, 80), P.rand(-60, 60)]), 22);
  },
  'shrub-broom': (P) => {
    const [leaf, fc] = colorsOf('shrub-broom'), pick = shades(P, greens(leaf)), f = flowerPair(P, fc);
    for (let i = 0; i < 520; i++) {
      const a = i * GOLD, q = Math.sqrt((i + 0.5) / 520), end = [Math.cos(a) * q * 780, Math.sin(a) * q * 780, P.rand(1000, 1700) * (1 - q * 0.4)];
      const pts = arc(P, [end[0] * 0.12, end[1] * 0.12, 0], end, 3, [end[0] * -0.12, end[1] * -0.12, 80], 25);
      P.tube(pick(P.R()), pts, taper(8, 2, 3), 3);
      if (i % 2) for (let j = 0; j < 7; j++) P.nub(f(), add(mix(pts[2], pts[3], P.R()), [P.rand(-20, 20), P.rand(-20, 20), P.rand(-20, 20)]), 17);
    }
  },
  'shrub-aloe': (P) => {
    const [leaf, fc] = colorsOf('shrub-aloe'), pick = shades(P, greens(leaf)), b = P.part('bark', '#7a6a52'), stemPart = P.part('stems', '#8a7a3a'), f = flowerPair(P, fc);
    for (let i = 0; i < 9; i++) {
      const a = i * GOLD, q = i ? 0.3 + (i / 9) * 0.55 : 0, head = [Math.cos(a) * q * 750, Math.sin(a) * q * 750, 1150 - q * 650];
      P.tube(b, arc(P, [Math.cos(a) * 60, Math.sin(a) * 60, 0], head, 4, [0, 0, 120], 25), taper(70, 35, 4), 6);
      for (let j = 0; j < 22; j++) {
        const u = j / 22, t = j * GOLD, el = -0.1 + u * 1.45, L = 420 - u * 130, dir = [Math.cos(t) * Math.cos(el), Math.sin(t) * Math.cos(el), Math.sin(el)];
        const mid = add(head, mul(dir, L * 0.55)), tip = add(head, add(mul(dir, L), [0, 0, L * 0.18]));
        P.tube(pick(u), [head, mid, tip], [34, 24, 2], 5);
      }
      if (i % 2 === 0) { const top = add(head, [0, 0, 520]); P.tube(stemPart, [head, top], [9, 6], 4); for (let j = 0; j < 40; j++) { const t = j / 40, an = j * GOLD, rr = 46 * (1 - t * 0.8); P.tube(f(), [add(top, [Math.cos(an) * rr, Math.sin(an) * rr, t * 190 - 40]), add(top, [Math.cos(an) * rr * 1.6, Math.sin(an) * rr * 1.6, t * 190 - 100])], [9, 4], 3); } }
    }
  },
  'shrub-bamboo': (P) => {
    const [leaf] = colorsOf('shrub-bamboo'), pick = shades(P, greens(leaf)), cane = P.part('stems', '#9aa84a'), node = P.part('bark-mark', '#6f7a38');
    for (let i = 0; i < 34; i++) {
      const a = i * GOLD, q = Math.sqrt((i + 0.5) / 34), H = P.rand(2200, 3200), foot = [Math.cos(a) * q * 350, Math.sin(a) * q * 350, 0], top = [Math.cos(a) * q * 620, Math.sin(a) * q * 620, H];
      const pts = arc(P, foot, top, 8, [-Math.cos(a) * 60, -Math.sin(a) * 60, 0], 0);
      P.tube(cane, pts, taper(19, 5, 8), 6);
      for (let k = 1; k < 8; k++) P.tube(node, [add(pts[k], [0, 0, -8]), add(pts[k], [0, 0, 8])], [21 - k * 1.6, 21 - k * 1.6], 6);
      for (let k = 3; k <= 8; k++) for (let j = 0; j < 15; j++) { const an = P.rand(0, 6.28), o = add(pts[k], [Math.cos(an) * P.rand(20, 190), Math.sin(an) * P.rand(20, 190), P.rand(-200, 100)]); P.blade(pick(o[2] / H), o, [Math.cos(an), Math.sin(an), P.rand(-0.9, 0.3)], [0, 0, 1], P.rand(150, 240), 30); }
    }
  },
  'grass-blue': (P) => { const [leaf, fc] = colorsOf('grass-blue'); grass(P, { blades: 520, H: 270, spread: 200, width: 5, bend: 0.35, colors: greens(leaf) }); plumes(P, fc, { n: 26, r: 150, h: 340, seeds: 9, l: 22 }); },
  'grass-sedge': (P) => grass(P, { blades: 480, H: 620, spread: 360, width: 9, bend: 0.85, colors: greens(colorsOf('grass-sedge')[0]) }),
  'grass-silver': (P) => { const [leaf, fc] = colorsOf('grass-silver'); grass(P, { blades: 380, H: 1550, spread: 700, width: 18, bend: 0.45, colors: greens(leaf) }); plumes(P, fc, { n: 34, r: 420, h: 2000, seeds: 60, l: 130, fall: 0.6 }); },
  'grass-airy': (P) => { const [leaf, fc] = colorsOf('grass-airy'); grass(P, { blades: 340, H: 650, spread: 320, width: 9, bend: 0.4, colors: greens(leaf) }); plumes(P, fc, { n: 110, r: 450, h: 1300, seeds: 26, l: 24, loose: 90 }); },
  'grass-rush': (P) => { const [leaf, fc] = colorsOf('grass-rush'), pick = shades(P, greens(leaf)), seed = P.part('flowers', fc); for (let i = 0; i < 460; i++) { const a = i * GOLD, q = Math.sqrt((i + 0.5) / 460), end = [Math.cos(a) * q * 340, Math.sin(a) * q * 340, P.rand(600, 1000) * (1 - q * 0.3)]; P.tube(pick(P.R()), [[end[0] * 0.2, end[1] * 0.2, 0], end], [5, 1], 3); if (i % 6 === 0) for (let k = 0; k < 8; k++) P.nub(seed, add(mul(end, 0.8), [P.rand(-20, 20), P.rand(-20, 20), P.rand(-20, 20)]), 10); } },
  'grass-cascade': (P) => grass(P, { blades: 560, H: 620, spread: 420, width: 15, bend: 1, colors: greens(colorsOf('grass-cascade')[0]) }),
  'turf-lawn': (P) => {
    const pick = shades(P, greens(colorsOf('turf-lawn')[0])), ground = P.part('soil', '#4f6b2c');
    for (const [a, b, c] of [[[-500, -500], [500, -500], [500, 500]], [[-500, -500], [500, 500], [-500, 500]]]) { const i = [a, b, c].map((q) => P.v(ground, [q[0], q[1], 8])); ground.indices.push(...i); }
    for (let x = 0; x < 44; x++) for (let y = 0; y < 44; y++) { const at = [-500 + (x + P.R()) * 22.7, -500 + (y + P.R()) * 22.7, 0], a = P.rand(0, 6.28), h = P.rand(40, 90); P.blade(pick(P.R()), at, [Math.cos(a) * 0.4, Math.sin(a) * 0.4, 1], [Math.cos(a), Math.sin(a), 0], h, 9, 0.2); }
  },
  'per-spike': (P) => {
    const [leaf, fc] = colorsOf('per-spike'), pick = shades(P, greens(leaf)), f = flowerPair(P, fc), s = P.part('stems', '#6b8a3c');
    dome(P, pick, { r: 300, h: 420, n: 650, l: 130, w: 55 });
    heads(P, s, 34, { r: 270, h: 1200, low: 0.55 }, (i, end, d) => { for (let k = 0; k < 44; k++) { const t = k / 44, a = k * GOLD, rr = 34 * (1 - t * 0.75), o = add(end, add(mul(d, -330 * (1 - t)), [Math.cos(a) * rr, Math.sin(a) * rr, 0])); bloom(P, f(), o, [Math.cos(a), Math.sin(a), 0.1], 20 * (1 - t * 0.5), 4, 0.5); } });
  },
  'per-daisy': (P) => {
    const [leaf, fc] = colorsOf('per-daisy'), pick = shades(P, greens(leaf)), f = flowerPair(P, fc), s = P.part('stems', '#6b8a3c'), eye = P.part('centers', '#7a4a1e');
    dome(P, pick, { r: 340, h: 520, n: 900, l: 120, w: 40 });
    heads(P, s, 58, { r: 340, h: 880, low: 0.6 }, (i, end) => { const up = [end[0] / 900, end[1] / 900 - 0.25, 1]; bloom(P, f(), end, up, P.rand(40, 56), 13, 0.05); P.nub(eye, add(end, [0, 0, 6]), 17, 11); });
  },
  'per-umbel': (P) => {
    const [leaf, fc] = colorsOf('per-umbel'), pick = shades(P, greens(leaf)), f = flowerPair(P, fc), s = P.part('stems', '#7d9050');
    dome(P, pick, { r: 340, h: 340, n: 1300, l: 95, w: 16 });
    heads(P, s, 46, { r: 330, h: 740, low: 0.65 }, (i, end) => { for (let k = 0; k < 40; k++) { const a = k * GOLD, q = Math.sqrt(k / 40) * 62; P.nub(f(), add(end, [Math.cos(a) * q, Math.sin(a) * q, -q * q / 260]), 11, 7); } });
  },
  'per-globe': (P) => {
    const [leaf, fc] = colorsOf('per-globe'), pick = shades(P, greens(leaf)), f = flowerPair(P, fc), s = P.part('stems', '#5f7a38');
    swords(P, pick, { n: 90, len: 520, width: 30, lean: 0.75, bend: 0.5, r: 90 });
    heads(P, s, 17, { r: 320, h: 900, low: 0.7 }, (i, end) => { for (let k = 0; k < 90; k++) { const z = 1 - ((k + 0.5) / 90) * 1.7, a = k * GOLD, q = Math.sqrt(Math.max(0, 1 - z * z)), o = [Math.cos(a) * q, Math.sin(a) * q, z]; bloom(P, f(), add(end, mul(o, 72)), o, 19, 5, 0.6); } });
  },
  'per-mound': (P) => {
    const [leaf, fc] = colorsOf('per-mound'), pick = shades(P, greens(leaf)), f = flowerPair(P, fc);
    dome(P, pick, { r: 340, h: 330, n: 1500, l: 70, w: 52 });
    for (let i = 0; i < 260; i++) { const a = P.rand(0, 6.28), q = Math.sqrt(P.R()) * 340; bloom(P, f(), [Math.cos(a) * q, Math.sin(a) * q, 340 * (1 - (q / 390) ** 2) + P.rand(0, 90)], [Math.cos(a) * 0.3, Math.sin(a) * 0.3, 1], P.rand(16, 24), 5, 0.25); }
  },
  'per-hosta': (P) => {
    const [leaf, fc] = colorsOf('per-hosta'), pick = shades(P, greens(leaf)), f = flowerPair(P, fc), s = P.part('stems', '#7a9460');
    for (let i = 0; i < 130; i++) {
      const a = i * GOLD, q = Math.sqrt((i + 0.5) / 130), at = [Math.cos(a) * q * 270, Math.sin(a) * q * 270, 380 * (1 - q * 0.8) + 20];
      P.tube(s, [[at[0] * 0.3, at[1] * 0.3, 0], at], [6, 4], 3);
      P.oval(pick(at[2] / 400), at, [Math.cos(a), Math.sin(a), P.rand(-0.5, 0.25)], [0, 0, 1], P.rand(210, 290), P.rand(150, 210));
    }
    heads(P, s, 9, { r: 220, h: 640, low: 0.8 }, (i, end) => { for (let k = 0; k < 9; k++) bloom(P, f(), add(end, [P.rand(-20, 20), P.rand(-20, 20), -k * 22]), [P.rand(-1, 1), P.rand(-1, 1), -0.3], 26, 5, 0.9); });
  },
  'per-peony': (P) => {
    const [leaf, fc] = colorsOf('per-peony'), pick = shades(P, greens(leaf)), f = flowerPair(P, fc);
    dome(P, pick, { r: 420, h: 620, n: 1200, l: 120, w: 55 });
    for (const q of shell(P, 24, [0, 0, 420], [400, 400, 320], { low: 0, depth: 0.1 })) { const up = [q[0] / 500, q[1] / 500, 1]; bloom(P, f(), q, up, 95, 9, 0.3); bloom(P, f(), add(q, [0, 0, 16]), up, 70, 8, 0.8); bloom(P, f(), add(q, [0, 0, 30]), up, 40, 6, 1.7); }
  },
  'per-iris': (P) => {
    const [leaf, fc] = colorsOf('per-iris'), pick = shades(P, greens(leaf)), f = flowerPair(P, fc), s = P.part('stems', '#6b8a50');
    swords(P, pick, { n: 120, len: 620, width: 28, lean: 0.3, bend: 0.12, r: 200 });
    heads(P, s, 17, { r: 220, h: 830, low: 0.75 }, (i, end) => { const part = f(); for (let k = 0; k < 3; k++) { const a = k * 2.1 + i; P.leaf(part, end, [Math.cos(a), Math.sin(a), -0.55], [0, 0, 1], 85, 56); P.leaf(f(), end, [Math.cos(a + 1.05) * 0.4, Math.sin(a + 1.05) * 0.4, 1], [Math.cos(a), Math.sin(a), 0], 78, 46); } });
  },
  'per-lily': (P) => {
    const [leaf, fc] = colorsOf('per-lily'), pick = shades(P, greens(leaf)), f = flowerPair(P, fc), s = P.part('stems', '#6b8a3c');
    swords(P, pick, { n: 190, len: 700, width: 30, lean: 0.8, bend: 0.75, r: 140 });
    heads(P, s, 18, { r: 260, h: 830, low: 0.75 }, (i, end) => { for (let k = 0; k < 3; k++) { const a = k * 2.1 + i, o = add(end, [Math.cos(a) * 50, Math.sin(a) * 50, P.rand(-60, 20)]); bloom(P, f(), o, [Math.cos(a), Math.sin(a), 0.8], 66, 6, 0.7); } });
  },
  'per-flax': (P) => swords(P, shades(P, greens(colorsOf('per-flax')[0])), { n: 150, len: 1800, width: 90, lean: 0.55, bend: 0.3, r: 260 }),
  'per-airy': (P) => {
    const [leaf, fc] = colorsOf('per-airy'), pick = shades(P, greens(leaf)), f = flowerPair(P, fc), s = P.part('stems', '#6b7a44');
    dome(P, pick, { r: 260, h: 300, n: 500, l: 110, w: 26 });
    heads(P, s, 120, { r: 400, h: 1200, low: 0.55 }, (i, end) => { for (let k = 0; k < 7; k++) bloom(P, f(), add(end, [P.rand(-34, 34), P.rand(-34, 34), P.rand(-30, 14)]), [P.rand(-0.4, 0.4), P.rand(-0.4, 0.4), 1], 15, 4, 0.2); });
  },
  'per-poker': (P) => {
    const [leaf, fc] = colorsOf('per-poker'), pick = shades(P, greens(leaf)), f = flowerPair(P, fc), tipPart = P.part('flowers-tip', tint(fc, 1.3)), s = P.part('stems', '#7a9444');
    swords(P, pick, { n: 170, len: 720, width: 22, lean: 0.8, bend: 0.7, r: 130 });
    heads(P, s, 19, { r: 280, h: 1200, low: 0.7 }, (i, end) => { for (let k = 0; k < 80; k++) { const t = k / 80, a = k * GOLD, rr = 40 * (1 - t * 0.6), o = add(end, [Math.cos(a) * rr, Math.sin(a) * rr, -230 * (1 - t)]); P.tube(t > 0.68 ? tipPart : f(), [o, add(o, [Math.cos(a) * 18, Math.sin(a) * 18, -34 * (1 - t)])], [8, 4], 3); } });
  },
  'per-plume': (P) => {
    const [leaf, fc] = colorsOf('per-plume'), pick = shades(P, greens(leaf));
    dome(P, pick, { r: 330, h: 430, n: 850, l: 100, w: 44 });
    plumes(P, fc, { n: 38, r: 280, h: 850, seeds: 110, l: 17, loose: 55, width: 16 });
  },
  'per-paradise': (P) => {
    const [leaf, fc] = colorsOf('per-paradise'), pick = shades(P, greens(leaf)), f = flowerPair(P, fc), s = P.part('stems', '#6f8a58'), tongue = P.part('tongue', '#35479a'), beak = P.part('beak', '#6f7a4a');
    for (let i = 0; i < 55; i++) {
      const a = i * GOLD, q = Math.sqrt((i + 0.5) / 55), at = [Math.cos(a) * q * 330, Math.sin(a) * q * 330, P.rand(450, 1050) * (1 - q * 0.25)];
      P.tube(s, [[at[0] * 0.2, at[1] * 0.2, 0], at], [13, 6], 4);
      P.oval(pick(at[2] / 1100), at, [at[0] / 700 + P.rand(-0.2, 0.2), at[1] / 700 + P.rand(-0.2, 0.2), 1], [Math.cos(a), Math.sin(a), 0], P.rand(330, 460), P.rand(130, 180));
    }
    heads(P, s, 11, { r: 300, h: 1450, low: 0.75 }, (i, end) => { const a = i * 2.4, d = [Math.cos(a), Math.sin(a), 0]; P.leaf(beak, end, add(d, [0, 0, 0.1]), [0, 0, 1], 190, 34); for (let k = 0; k < 4; k++) P.leaf(f(), add(end, mul(d, 40 + k * 28)), [d[0] * (0.3 - k * 0.1), d[1] * (0.3 - k * 0.1), 1], d, 150, 34); P.leaf(tongue, add(end, mul(d, 70)), add(d, [0, 0, 0.8]), [0, 0, 1], 110, 22); });
  },
  'cover-mat': (P) => carpet(P, 'cover-mat', { n: 1900, l: 55, w: 34, h: 100 }),
  'cover-mat-flower': (P) => carpet(P, 'cover-mat-flower', { n: 1200, l: 40, w: 20, h: 90, flowers: 300, size: 22 }),
  'cover-silver': (P) => carpet(P, 'cover-silver', { n: 1300, l: 80, w: 34, h: 140 }),
  'cover-sedum': (P) => {
    const [leaf, fc] = colorsOf('cover-sedum'), pick = shades(P, greens(leaf)), f = flowerPair(P, fc);
    for (let i = 0; i < 260; i++) { const a = i * GOLD, q = Math.sqrt((i + 0.5) / 260) * 250, c = [Math.cos(a) * q, Math.sin(a) * q, P.rand(10, 60)], part = pick(P.R()); for (let k = 0; k < 6; k++) { const t = k * GOLD; P.leaf(part, c, [Math.cos(t), Math.sin(t), P.rand(0.2, 1)], [0, 0, 1], P.rand(22, 34), 14, 0.3); } }
    for (let i = 0; i < 160; i++) { const a = P.rand(0, 6.28), q = Math.sqrt(P.R()) * 230; bloom(P, f(), [Math.cos(a) * q, Math.sin(a) * q, P.rand(75, 110)], [0, 0, 1], 13, 5, 0.2); }
  },
  'cover-tuft': (P) => {
    const [leaf, fc] = colorsOf('cover-tuft'), pick = shades(P, greens(leaf)), f = flowerPair(P, fc), s = P.part('stems', '#5a6a40');
    swords(P, pick, { n: 340, len: 270, width: 7, lean: 0.75, bend: 0.8, r: 120 });
    heads(P, s, 24, { r: 120, h: 250, low: 0.7 }, (i, end) => { for (let k = 0; k < 9; k++) P.nub(f(), add(end, [P.rand(-7, 7), P.rand(-7, 7), -k * 7]), 7); });
  },
  'cover-rosette': (P) => {
    const [leaf] = colorsOf('cover-rosette'), pick = shades(P, greens(leaf)), s = P.part('stems', '#6b5a3c');
    for (let i = 0; i < 240; i++) { const a = i * GOLD, q = Math.sqrt((i + 0.5) / 240), at = [Math.cos(a) * q * 190, Math.sin(a) * q * 190, 190 * (1 - q * q * 0.8) * P.rand(0.6, 1)]; P.tube(s, [[at[0] * 0.4, at[1] * 0.4, 0], at], [2.5, 2], 3); P.oval(pick(at[2] / 200), at, [Math.cos(a), Math.sin(a), P.rand(-0.35, 0.2)], [0, 0, 1], P.rand(60, 90), P.rand(64, 90)); }
  },
  'cover-conifer': (P) => {
    const [leaf] = colorsOf('cover-conifer'), pick = shades(P, greens(leaf)), b = P.part('bark', '#5a4232');
    for (let i = 0; i < 30; i++) { const a = i * GOLD, out = P.rand(500, 980), pts = arc(P, [0, 0, 60], polar(a, out, P.rand(20, 80)), 7, [0, 0, P.rand(60, 190)], 40); P.tube(b, pts, taper(14, 3, 7), 4); for (let k = 1; k <= 7; k++) for (const sgn of [-1, 0, 1]) spray(P, pick(k / 8), pts[k], [Math.cos(a + sgn), Math.sin(a + sgn), P.rand(0, 0.5)], P.rand(170, 280), 120, 7); }
  },
  'climber-leaf': (P) => climber(P, 'climber-leaf', { l: 130, w: 100, leaves: 2600 }),
  'climber-lobed': (P) => climber(P, 'climber-lobed', { l: 190, w: 150, leaves: 750, lobed: true }),
  'climber-star': (P) => climber(P, 'climber-star', { l: 100, w: 56, leaves: 1900, flower: 'star', count: 240 }),
  'climber-trumpet': (P) => climber(P, 'climber-trumpet', { l: 120, w: 62, leaves: 1700, flower: 'trumpet', count: 110 }),
  'climber-raceme': (P) => climber(P, 'climber-raceme', { l: 130, w: 52, leaves: 1400, flower: 'raceme', count: 70 }),
  'climber-bract': (P) => climber(P, 'climber-bract', { l: 90, w: 60, leaves: 1100, flower: 'bract', count: 190 }),
});

/** Feathery heads on stalks: each a column of small blades (grasses, astilbe). */
function plumes(P, color, { n, r, h, seeds, l, fall = 0, loose = 0, width = 10 }) {
  const head = P.part('flowers', color), s = P.part('stems', tint(color, 0.8));
  for (let i = 0; i < n; i++) {
    const a = i * GOLD, q = Math.sqrt((i + 0.5) / n), end = [Math.cos(a) * q * r, Math.sin(a) * q * r, h * P.rand(0.82, 1) * (1 - q * 0.12)];
    const dir = stalk(P, s, end, Math.max(1.5, h * 0.0028));
    for (let k = 0; k < seeds; k++) {
      const t = k / seeds, at = add(end, mul(dir, -t * h * 0.16));
      const o = loose ? add(at, [P.rand(-loose, loose) * (0.3 + t), P.rand(-loose, loose) * (0.3 + t), P.rand(-loose, loose) * 0.6]) : at;
      P.blade(head, o, [P.rand(-0.7, 0.7) + Math.cos(a) * fall, P.rand(-0.7, 0.7) + Math.sin(a) * fall, P.rand(0.3, 1.3) - fall], [Math.cos(k), Math.sin(k), 0], l * P.rand(0.6, 1.2), width);
    }
  }
}
/** A fan palm: a fibrous trunk and fans of narrow segments on stalks. */
function fanPalm(P, slug, { H, crown, fronds, trunk, at = [0, 0] }) {
  const pick = shades(P, greens(colorsOf(slug)[0])), b = P.part('bark', '#7a6248'), s = P.part('stems', '#7d8a48'), base = [at[0], at[1], 0], top = [at[0], at[1], H];
  const pts = arc(P, base, top, 14, [0, 0, 0], 0);
  P.tube(b, pts, pts.map((_, k) => trunk * (k % 2 ? 1.14 : 0.92)), 10);
  for (let f = 0; f < fronds; f++) {
    const a = f * GOLD, el = 1.3 - (f / fronds) * 1.9, d = [Math.cos(a) * Math.cos(el), Math.sin(a) * Math.cos(el), Math.sin(el)], hub = add(top, mul(d, crown * 0.55));
    P.tube(s, [top, hub], [24, 14], 4);
    const u = sideOf(d), part = pick(0.3 + Math.max(0, el) * 0.5);
    for (let k = -15; k <= 15; k++) { const t = k * 0.14, dir = add(add(mul(d, Math.cos(t)), mul(u, Math.sin(t))), [0, 0, -0.3]); P.blade(part, hub, dir, [0, 0, 1], crown * 0.62 * P.rand(0.85, 1.08) * (1 - Math.abs(k) / 55), crown * 0.055, 0.35); }
  }
}

// ---- habitat shapes (LD.16): cacti and succulents, alpine, water and bog, rainforest and air plants ----
/** A ribbed stem (a cactus): a star-shaped tube with a domed tip, and spines along its ribs. */
function ribbed(P, part, pts, radii, ribs = 14, spines = null) {
  const base = part.positions.length / 3, seg = ribs * 2;
  let u = null;
  for (let k = 0; k < pts.length; k++) {
    const d = norm(sub(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(k - 1, 0)]));
    u = u ? norm(sub(u, mul(d, u[0] * d[0] + u[1] * d[1] + u[2] * d[2]))) : sideOf(d);
    const w = cross(d, u);
    for (let i = 0; i < seg; i++) {
      const a = (2 * Math.PI * i) / seg, r = radii[k] * (i % 2 ? 0.84 : 1.06), o = add(mul(u, Math.cos(a)), mul(w, Math.sin(a)));
      const q = add(pts[k], mul(o, r));
      P.v(part, q);
      if (spines && i % 2 === 0 && k) for (let j = 0; j < 2; j++) P.blade(spines, add(q, mul(d, -j * radii[k] * 0.45)), add(o, [P.rand(-0.5, 0.5), P.rand(-0.5, 0.5), P.rand(-0.4, 0.6)]), d, radii[k] * 0.42, radii[k] * 0.07);
    }
  }
  for (let k = 0; k + 1 < pts.length; k++) for (let i = 0; i < seg; i++) { const a = base + k * seg + i, b = base + k * seg + ((i + 1) % seg), c = a + seg, d = b + seg; part.indices.push(a, b, d, a, d, c); }
  const last = pts[pts.length - 1], tip = P.v(part, add(last, mul(norm(sub(last, pts[pts.length - 2])), radii[radii.length - 1] * 0.7))), foot = P.v(part, pts[0]), t0 = base + (pts.length - 1) * seg;
  for (let i = 0; i < seg; i++) part.indices.push(tip, t0 + i, t0 + ((i + 1) % seg), foot, base + ((i + 1) % seg), base + i);
}
/** A round or oval pad with thickness (a prickly pear joint, a lily pad). */
function pad(P, part, at, dir, side, l, w, t, seg = 12, notch = 0) {
  const d = norm(dir), s = norm(side), n = norm(cross(s, d)), mid = add(at, mul(d, l / 2));
  const rim = Array.from({ length: seg }, (_, i) => { const a = (i / seg) * 6.2832 - 3.1416, k = notch && i === 0 ? 0.08 : 1; return P.v(part, add(mid, add(mul(d, (Math.cos(a) * l * k) / 2), mul(s, (Math.sin(a) * w * k) / 2)))); });
  const over = P.v(part, add(mid, mul(n, t / 2))), under = P.v(part, add(mid, mul(n, -t / 2)));
  for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; part.indices.push(over, rim[i], rim[j], under, rim[j], rim[i]); }
}
const paint = (P, slug) => { const [leaf, flower] = colorsOf(slug); return { pick: shades(P, greens(leaf)), f: flower ? () => flowerPair(P, flower) : null, leaf, flower }; };
/** A ring of small flowers round the top of a stem. */
function crownFlowers(P, f, top, r, n, size) { for (let i = 0; i < n; i++) { const a = i * GOLD; bloom(P, f(), add(top, [Math.cos(a) * r, Math.sin(a) * r, P.rand(-0.15, 0.1) * r]), [Math.cos(a) * 0.7, Math.sin(a) * 0.7, 1], size, 7, 0.35); } }
/** Stiff sword leaves all round a head (yucca, joshua tree). */
function swordHead(P, pick, at, L, n, width) { for (let j = 0; j < n; j++) { const u = j / n, a = j * GOLD, el = -0.55 + u * 2; P.blade(pick(0.2 + u * 0.7), at, [Math.cos(a) * Math.cos(el), Math.sin(a) * Math.cos(el), Math.sin(el)], [0, 0, 1], L * P.rand(0.85, 1.1), width, 0.3); } }
/** A frond with leaflets both sides along an arching rib. */
function frond(P, part, rib, head, a, { out, rise, fall, pairs, leaflet, width, droop = 0.15 }) {
  const at = (t) => [head[0] + Math.cos(a) * out * t, head[1] + Math.sin(a) * out * t, head[2] + rise * 4 * t * (1 - t) - fall * t * t];
  P.tube(rib, Array.from({ length: 7 }, (_, k) => at(k / 6)), taper(Math.max(4, out * 0.012), 3, 6), 3);
  for (let i = 0; i < pairs; i++) {
    const t = 0.08 + (0.9 * i) / pairs, p = at(t), d = norm(sub(at(Math.min(1, t + 0.04)), p)), s = sideOf(d);
    for (const sgn of [-1, 1]) P.blade(part, p, add(add(mul(s, sgn), mul(d, 0.55)), [0, 0, P.rand(-droop * 2, 0)]), [0, 0, 1], leaflet * Math.sin(Math.PI * (0.12 + t * 0.82)) * P.rand(0.85, 1.1), width, 0.25);
  }
}
/** A broad leaf on a stalk. */
function stalkedLeaf(P, part, stemPart, foot, at, dir, l, w) { P.tube(stemPart, arc(P, foot, at, 3, [0, 0, len(sub(at, foot)) * 0.08], 0), taper(Math.max(5, l * 0.025), Math.max(3, l * 0.012), 3), 4); P.oval(part, at, dir, [0, 0, 1], l, w); }
/** A dead log lying on the ground, for the plants that live on trees. */
const log = (P, z, L, r) => P.tube(P.part('support', '#6a5240'), [[-L / 2, 0, z], [0, 40, z + r * 0.4], [L / 2, 0, z]], [r, r * 1.05, r * 0.85], 9);

Object.assign(MAKE, {
  'cactus-column': (P) => {
    const { pick, f } = paint(P, 'cactus-column'), body = pick(0.5), dark = pick(0.1), sp = P.part('spines', '#e6dcb8'), fl = f();
    const trunk = [[0, 0, 0], [0, 0, 1800], [0, 0, 4200], [0, 0, 7000], [0, 0, 9200]];
    ribbed(P, body, trunk, [330, 400, 400, 370, 280], 16, sp);
    crownFlowers(P, fl, [0, 0, 9450], 190, 9, 120);
    for (let i = 0; i < 4; i++) {
      const a = i * 2.3 + P.rand(0, 1), z = P.rand(2600, 5200), out = P.rand(850, 1250), top = z + P.rand(1700, 3600), at = (r, h) => [Math.cos(a) * r, Math.sin(a) * r, h];
      ribbed(P, i % 2 ? dark : body, [at(200, z), at(out * 0.8, z + 200), at(out, z + 700), at(out, (z + 700 + top) / 2), at(out, top)], [190, 230, 250, 250, 180], 12, sp);
      crownFlowers(P, fl, at(out, top + 160), 110, 5, 95);
    }
  },
  'cactus-barrel': (P) => {
    const { pick, f } = paint(P, 'cactus-barrel'), sp = P.part('spines', '#d9c06a');
    ribbed(P, pick(0.5), [[0, 0, 0], [0, 0, 120], [0, 0, 340], [0, 0, 560], [0, 0, 740], [0, 0, 840]], [210, 350, 420, 390, 270, 120], 20, sp);
    crownFlowers(P, f(), [0, 0, 900], 120, 11, 75);
  },
  'cactus-cluster': (P) => {
    const { pick, f } = paint(P, 'cactus-cluster'), sp = P.part('spines', '#efe8d0'), fl = f();
    for (let i = 0; i < 17; i++) {
      const a = i * GOLD, q = Math.sqrt(i / 17) * 250, h = 260 * (1 - q / 420) * P.rand(0.75, 1.15), r = P.rand(55, 80), c = [Math.cos(a) * q, Math.sin(a) * q, 0];
      ribbed(P, pick(P.R()), [c, add(c, [c[0] * 0.08, c[1] * 0.08, h * 0.45]), add(c, [c[0] * 0.18, c[1] * 0.18, h])], [r * 0.7, r, r * 0.72], 11, sp);
      if (i % 2 === 0) crownFlowers(P, fl, add(c, [c[0] * 0.18, c[1] * 0.18, h + r * 0.55]), r * 0.55, 6, r * 0.5);
    }
  },
  'cactus-paddle': (P) => {
    const { pick, f } = paint(P, 'cactus-paddle'), sp = P.part('spines', '#e8ddb0'), fl = f();
    const grow = (at, dir, size, depth) => {
      const side = norm(add(sideOf(dir), [P.rand(-0.7, 0.7), P.rand(-0.7, 0.7), 0])), l = size, w = size * 0.74, d = norm(dir), n = norm(cross(side, d));
      pad(P, pick(0.25 + depth * 0.2), at, d, side, l, w, size * 0.13, 14);
      for (let i = 0; i < 26; i++) { const u = P.rand(0.12, 0.9), v = P.rand(-0.38, 0.38), q = add(at, add(mul(d, l * u), mul(side, w * v))), s = i % 2 ? 1 : -1; P.blade(sp, add(q, mul(n, s * size * 0.06)), add(mul(n, s), [P.rand(-0.4, 0.4), P.rand(-0.4, 0.4), 0.4]), d, size * 0.09, 6); }
      const end = add(at, mul(d, l * 0.9));
      if (depth >= 2) { if (P.R() < 0.7) bloom(P, fl(), add(end, mul(d, l * 0.12)), d, size * 0.16, 8, 0.5); return; }
      for (let i = 0; i < 2 + (depth === 0 ? 1 : 0); i++) grow(add(at, add(mul(d, l * P.rand(0.7, 0.92)), mul(side, w * P.rand(-0.3, 0.3)))), add(d, [P.rand(-0.9, 0.9), P.rand(-0.9, 0.9), P.rand(0.1, 0.9)]), size * P.rand(0.72, 0.92), depth + 1);
    };
    for (let i = 0; i < 3; i++) grow([Math.cos(i * 2.1) * 180, Math.sin(i * 2.1) * 180, 0], [Math.cos(i * 2.1) * 0.5, Math.sin(i * 2.1) * 0.5, 1], 460, 0);
  },
  'cactus-cholla': (P) => {
    const { pick, f } = paint(P, 'cactus-cholla'), sp = P.part('spines', '#eee4b8'), fl = f(), b = P.part('bark', '#6f5a40');
    P.tube(b, [[0, 0, 0], [30, 10, 600], [0, 0, 1100]], [110, 90, 70], 8);
    const joint = (at, dir, L, depth) => {
      const end = add(at, mul(norm(dir), L));
      ribbed(P, pick(0.3 + depth * 0.25), [at, mix(at, end, 0.5), end], [24, 40, 28], 7, sp);
      for (let i = 0; i < 30; i++) { const q = mix(at, end, P.R()); P.blade(sp, q, [P.rand(-1, 1), P.rand(-1, 1), P.rand(-1, 1)], [0, 0, 1], P.rand(75, 125), 9); }
      if (depth >= 2) { if (P.R() < 0.4) bloom(P, fl(), end, dir, 55, 8, 0.5); return; }
      for (let i = 0; i < 3; i++) joint(end, [P.rand(-1, 1), P.rand(-1, 1), P.rand(-0.1, 1)], L * 0.82, depth + 1);
    };
    for (let i = 0; i < 6; i++) { const z = 450 + i * 130, a = i * GOLD; joint([0, 0, z], [Math.cos(a), Math.sin(a), 0.6], 400, 0); }
  },
  'desert-ocotillo': (P) => {
    const { pick, f } = paint(P, 'desert-ocotillo'), b = P.part('bark', '#7b6a54'), fl = f();
    for (let i = 0; i < 26; i++) {
      const a = i * GOLD, q = Math.sqrt((i + 0.5) / 26), end = [Math.cos(a) * q * 1700, Math.sin(a) * q * 1700, P.rand(3000, 4600) * (1 - q * 0.2)];
      const pts = arc(P, [Math.cos(a) * 90, Math.sin(a) * 90, 0], end, 8, [Math.cos(a) * -260, Math.sin(a) * -260, 0], 35);
      P.tube(b, pts, taper(34, 10, 8), 5);
      for (let k = 0; k < 150; k++) { const u = P.R() * 7.9, j = Math.floor(u), at = mix(pts[j], pts[j + 1], u - j), an = P.rand(0, 6.28); P.blade(pick(P.R()), at, [Math.cos(an), Math.sin(an), P.rand(-0.2, 0.9)], [0, 0, 1], P.rand(55, 95), 34); }
      for (let k = 0; k < 22; k++) P.blade(fl(), add(pts[8], [P.rand(-35, 35), P.rand(-35, 35), P.rand(-40, 200)]), [P.rand(-0.5, 0.5), P.rand(-0.5, 0.5), 1], [1, 0, 0], 95, 30);
    }
  },
  'desert-yucca': (P) => {
    const { pick, f } = paint(P, 'desert-yucca'), b = P.part('bark', '#8a7558'), fl = f(), s = P.part('stems', '#8a9a55');
    P.tube(b, [[0, 0, 0], [30, 0, 800], [0, 20, 1500]], [190, 150, 120], 10);
    for (let k = 0; k < 70; k++) { const a = k * GOLD, z = 350 + k * 15; P.blade(P.part('dead-fronds', '#a8916a'), [Math.cos(a) * 130, Math.sin(a) * 130, z], [Math.cos(a) * 0.4, Math.sin(a) * 0.4, -1], [Math.cos(a), Math.sin(a), 0], 420, 45); }
    swordHead(P, pick, [0, 0, 1600], 900, 330, 42);
    P.tube(s, [[0, 0, 1600], [40, 0, 2900]], [28, 14], 5);
    for (let j = 0; j < 150; j++) { const t = j / 150, a = j * GOLD, r = 210 * Math.sin(Math.PI * (0.15 + t * 0.8)); bloom(P, fl(), [40 + Math.cos(a) * r, Math.sin(a) * r, 2350 + t * 800], [Math.cos(a), Math.sin(a), 0.2], 62, 5, 0.9); }
  },
  'tree-joshua': (P) => {
    const { pick, f } = paint(P, 'tree-joshua'), b = P.part('bark', '#86705a'), shag = P.part('dead-fronds', '#9c8660'), fl = f();
    const limb = (at, dir, L, r, depth) => {
      const end = add(at, mul(norm(dir), L)), pts = arc(P, at, end, 4, [0, 0, L * 0.06], L * 0.03);
      P.tube(b, pts, taper(r, r * 0.8, 4), 8);
      if (depth) for (let k = 0; k < 90; k++) { const q = mix(pts[1], end, P.R()), a = P.rand(0, 6.28); P.blade(shag, add(q, [Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8, 0]), [Math.cos(a) * 0.6, Math.sin(a) * 0.6, -1], [Math.cos(a), Math.sin(a), 0], P.rand(220, 360), 45); }
      if (depth >= 3) { swordHead(P, pick, end, 520, 130, 34); if (P.R() < 0.3) for (let j = 0; j < 30; j++) bloom(P, fl(), add(end, [P.rand(-140, 140), P.rand(-140, 140), P.rand(250, 560)]), [0, 0, 1], 70, 5, 0.6); return; }
      for (let i = 0; i < 2; i++) { const a = P.rand(0, 6.28) + i * 3.14; limb(end, [Math.cos(a), Math.sin(a), P.rand(0.5, 1.3)], L * P.rand(0.62, 0.82), r * 0.72, depth + 1); }
    };
    limb([0, 0, 0], [0.05, 0, 1], 2600, 340, 0);
  },
  'succulent-rosette': (P) => {
    const { pick, f } = paint(P, 'succulent-rosette'), fl = f(), s = P.part('stems', '#8a7a4a');
    const rosette = (c, R) => { for (let k = 0; k < 40; k++) { const u = k / 40, a = k * GOLD, el = 0.12 + u * 1.3, L = R * (1 - u * 0.55), d = [Math.cos(a) * Math.cos(el), Math.sin(a) * Math.cos(el), Math.sin(el)], part = pick(0.25 + u * 0.6); P.leaf(part, add(c, [0, 0, u * R * 0.2]), d, [-Math.cos(a) * Math.sin(el), -Math.sin(a) * Math.sin(el), Math.cos(el)], L, L * 0.46, 0.3); } };
    for (let i = 0; i < 9; i++) { const a = i * GOLD, q = Math.sqrt(i / 9) * 150; rosette([Math.cos(a) * q, Math.sin(a) * q, 8], i ? P.rand(55, 90) : 140); }
    for (let i = 0; i < 3; i++) { const end = [P.rand(-120, 120), P.rand(-120, 120), P.rand(190, 260)]; P.tube(s, arc(P, [0, 0, 60], end, 3, [end[0] * 0.3, end[1] * 0.3, 20], 0), taper(7, 4, 3), 4); for (let k = 0; k < 9; k++) bloom(P, fl(), add(end, [P.rand(-22, 22), P.rand(-22, 22), P.rand(-14, 20)]), [P.rand(-0.5, 0.5), P.rand(-0.5, 0.5), 1], 16, 5, 0.7); }
  },
  'tree-bottle': (P) => {
    const { pick, f } = paint(P, 'tree-bottle'), b = P.part('bark', '#9a8572'), fl = f();
    P.tube(b, [[0, 0, 0], [0, 0, 1200], [0, 0, 3200], [0, 0, 5200], [0, 0, 6400]], [1500, 1700, 1450, 900, 650], 16);
    for (let i = 0; i < 9; i++) {
      const a = i * GOLD, end = [Math.cos(a) * P.rand(1800, 3400), Math.sin(a) * P.rand(1800, 3400), P.rand(7600, 9200)];
      const pts = arc(P, [0, 0, 6000], end, 4, [0, 0, 500], 150);
      P.tube(b, pts, taper(360, 60, 4), 7);
      for (let j = 0; j < 9; j++) { const q = add(end, [P.rand(-900, 900), P.rand(-900, 900), P.rand(-350, 600)]); P.tube(b, [mix(pts[3], end, 0.5), q], [50, 14], 3); clump(P, pick((q[2] - 7400) / 2000), q, [0, 0, 7000], { n: 24, r: 380, l: 260, w: 110 }); if (j % 4 === 0) bloom(P, fl(), add(q, [0, 0, 250]), [0, 0, 1], 160, 5, 0.3); }
    }
  },
  'tree-paloverde': (P) => {
    const { pick, f } = paint(P, 'tree-paloverde'), b = P.part('bark', '#8c9a58'), fl = f(), limbs = [], c = [0, 0, 4200], r = [3300, 3300, 1900];
    for (let i = 0; i < 5; i++) { const a = i * GOLD, pts = arc(P, polar(a, 130, 0), polar(a, 1800, P.rand(3400, 4600)), 6, polar(a, -300, 250), 120), rs = taper(140, 22, 6); P.tube(b, pts, rs, 8); limbs.push({ pts, radii: rs }); }
    for (const q of shell(P, 210, c, r, { low: -0.5, depth: 0.5 })) {
      const near = nearest(limbs, q);
      if (near) P.tube(b, arc(P, near.at, q, 3, [0, 0, 120], 90), taper(Math.min(34, near.r), 7, 3), 3);
      for (let k = 0; k < 4; k++) { const e = add(q, [P.rand(-380, 380), P.rand(-380, 380), P.rand(-200, 340)]); P.tube(b, [q, e], [7, 3], 3); for (let j = 0; j < 12; j++) P.blade(pick((q[2] - 3000) / 2600), mix(q, e, P.R()), [P.rand(-1, 1), P.rand(-1, 1), P.rand(-0.6, 0.8)], [0, 0, 1], P.rand(120, 190), 70); }
      if (P.R() < 0.55) for (let j = 0; j < 6; j++) bloom(P, fl(), add(q, [P.rand(-220, 220), P.rand(-220, 220), P.rand(0, 260)]), [0, 0, 1], 60, 5, 0.3);
    }
  },
  'tree-umbrella': (P) => {
    const { pick, f } = paint(P, 'tree-umbrella'), b = P.part('bark', '#6e5540'), fl = f(), limbs = [];
    P.tube(b, [[0, 0, 0], [60, 0, 1600], [0, 40, 2900]], [420, 300, 260], 12);
    for (let i = 0; i < 11; i++) { const a = i * GOLD, q = 0.35 + (i % 4) * 0.2, end = [Math.cos(a) * 5600 * q, Math.sin(a) * 5600 * q, 6400 + P.rand(-300, 400)]; const pts = arc(P, [0, 0, 2800], end, 5, [end[0] * -0.12, end[1] * -0.12, 1100], 130), rs = taper(190, 30, 5); P.tube(b, pts, rs, 7); limbs.push({ pts, radii: rs }); }
    for (let i = 0; i < 520; i++) {
      const a = i * GOLD, q = Math.sqrt((i + 0.5) / 520) * 6000, c = [Math.cos(a) * q, Math.sin(a) * q, 6750 - (q / 6000) ** 2 * 700 + P.rand(-260, 260)];
      if (i % 3 === 0) { const near = nearest(limbs, c); if (near) P.tube(b, [near.at, c], [30, 8], 3); }
      for (let j = 0; j < 18; j++) P.blade(pick(P.R()), add(c, [P.rand(-380, 380), P.rand(-380, 380), P.rand(-90, 90)]), [P.rand(-1, 1), P.rand(-1, 1), P.rand(-0.2, 0.3)], [0, 0, 1], P.rand(160, 260), 75);
      if (i % 9 === 0) bloom(P, fl(), add(c, [0, 0, 160]), [0, 0, 1], 110, 8, 0.1);
    }
  },
  'tree-krummholz': (P) => {
    const { pick } = paint(P, 'tree-krummholz'), b = P.part('bark', '#8b7c6c');
    const trunks = [[[0, 0, 0], [250, 0, 1100], [900, 60, 1900], [1900, 0, 2500]], [[-60, 80, 0], [-500, 150, 900], [-350, 60, 2100], [300, 0, 3400]], [[60, -90, 0], [500, -300, 600], [1300, -350, 1100], [2100, -250, 1400]]];
    for (const t of trunks) {
      P.tube(b, t, [260, 190, 110, 30], 8);
      for (let i = 0; i < 38; i++) {
        const u = P.rand(0.9, 3), k = Math.min(2, Math.floor(u)), from = mix(t[k], t[k + 1], u - k), end = add(from, [P.rand(200, 1100), P.rand(-600, 600), P.rand(-150, 300)]);
        P.tube(b, [from, end], [28, 6], 3);
        for (let j = 0; j < 3; j++) spray(P, pick(0.3 + j * 0.2), mix(from, end, 0.35 + j * 0.25), [1, P.rand(-0.8, 0.8), P.rand(-0.1, 0.4)], P.rand(300, 460), 160, 9);
      }
    }
    for (let i = 0; i < 6; i++) P.tube(P.part('deadwood', '#c4bcae'), [[0, 0, 1500], [P.rand(-900, 200), P.rand(-500, 500), P.rand(2500, 3900)]], [60, 4], 4);
  },
  'alpine-cushion': (P) => {
    const { pick, f } = paint(P, 'alpine-cushion'), fl = f();
    for (let i = 0; i < 1500; i++) { const a = i * GOLD, q = Math.sqrt((i + 0.5) / 1500), c = [Math.cos(a) * q * 150, Math.sin(a) * q * 150, 80 * Math.sqrt(Math.max(0.02, 1 - q * q * 0.95))], part = pick(c[2] / 80); for (let k = 0; k < 3; k++) { const t = k * 2.1 + i; P.blade(part, add(c, [0, 0, -10]), [Math.cos(t) * 0.7 + c[0] / 300, Math.sin(t) * 0.7 + c[1] / 300, 1], [Math.cos(t), Math.sin(t), 0], 15, 8); } }
    for (let i = 0; i < 90; i++) { const a = P.rand(0, 6.28), q = Math.sqrt(P.R()) * 0.93; bloom(P, fl(), [Math.cos(a) * q * 150, Math.sin(a) * q * 150, 80 * Math.sqrt(1 - q * q * 0.95) + 10], [Math.cos(a) * q, Math.sin(a) * q, 1], 11, 5, 0.25); }
  },
  'alpine-rosette': (P) => {
    const { pick, f } = paint(P, 'alpine-rosette'), fl = f(), s = P.part('stems', '#8a6a4a');
    for (let r = 0; r < 7; r++) { const a = r * GOLD, q = Math.sqrt(r / 7) * 130, c = [Math.cos(a) * q, Math.sin(a) * q, 12], R = r ? P.rand(45, 70) : 110; for (let k = 0; k < 34; k++) { const u = k / 34, t = k * GOLD, el = 0.1 + u * 1.1, L = R * (1 - u * 0.45); P.leaf(pick(0.3 + u * 0.5), add(c, [0, 0, u * 15]), [Math.cos(t) * Math.cos(el), Math.sin(t) * Math.cos(el), Math.sin(el)], [0, 0, 1], L, L * 0.3, 0.2); } }
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7, end = i ? [Math.cos(a) * 150, Math.sin(a) * 150, P.rand(260, 420)] : [40, 0, 520];
      const pts = arc(P, [Math.cos(a) * 20, Math.sin(a) * 20, 30], end, 4, [end[0] * -0.2, end[1] * -0.2, 40], 6);
      P.tube(s, pts, taper(6, 2.5, 4), 4);
      for (let k = 0; k < 120; k++) { const u = P.rand(1.3, 4), j = Math.min(3, Math.floor(u)), o = add(mix(pts[j], pts[j + 1], u - j), [P.rand(-55, 55), P.rand(-55, 55), P.rand(-10, 36)]); bloom(P, fl(), o, [P.rand(-0.6, 0.6), P.rand(-0.6, 0.6), 0.6], 17, 5, 0.4); }
    }
  },
  'tree-swamp-cypress': (P) => {
    const { pick } = paint(P, 'tree-swamp-cypress'), b = P.part('bark', '#7a5a46'), H = 9000;
    P.tube(b, [[0, 0, 0], [0, 0, 350], [0, 0, 1100], [0, 0, H * 0.55], [0, 0, H * 0.96]], [700, 430, 230, 130, 14], 14);
    for (let i = 0; i < 11; i++) { const a = i * GOLD + 0.3, q = P.rand(600, 750), e = polar(a, q + P.rand(150, 500), 0); P.tube(b, [polar(a, 250, 420), polar(a, q * 0.9, 80), e], [150, 80, 20], 6); }
    for (let i = 0; i < 15; i++) { const a = i * GOLD, q = P.rand(850, 2000), h = P.rand(250, 750) * (1 - q / 3400), c = polar(a, q, 0); P.tube(b, [c, add(c, [10, 0, h * 0.6]), add(c, [0, 5, h])], [120, 70, 34], 7); }
    for (let k = 0; k < 20; k++) {
      const z = 2200 + k * 330, R = 2500 * (1 - k / 22) * P.rand(0.75, 1.05), nb = 6;
      for (let i = 0; i < nb; i++) {
        const a = (i / nb) * 6.2832 + k * GOLD, from = [0, 0, z], end = [Math.cos(a) * R, Math.sin(a) * R, z + P.rand(-150, 260)];
        P.tube(b, arc(P, from, end, 3, [0, 0, 160], 30), taper(45 * (1 - k / 24), 6, 3), 3);
        for (let j = 0; j < 7; j++) { const q = mix(from, end, 0.25 + j * 0.11); for (const sgn of [-1, 1]) spray(P, pick(0.3 + k / 30), q, [Math.cos(a + sgn), Math.sin(a + sgn), P.rand(-0.3, 0.2)], P.rand(260, 420), 130, 7); }
      }
    }
  },
  'tree-mangrove': (P) => {
    const { pick, f } = paint(P, 'tree-mangrove'), b = P.part('bark', '#7d6250'), fl = f(), limbs = [];
    for (let i = 0; i < 22; i++) { const a = i * GOLD, out = P.rand(700, 2300), top = [0, 0, P.rand(700, 1900)], end = polar(a, out, 0), pts = arc(P, top, end, 6, polar(a, out * 0.14, 520), 30); P.tube(b, pts, taper(90, 38, 6), 6); }
    P.tube(b, [[0, 0, 900], [30, 0, 2000], [0, 0, 2800]], [240, 190, 150], 10);
    for (let i = 0; i < 6; i++) { const a = i * GOLD, pts = arc(P, [0, 0, 2400], polar(a, 1700, P.rand(3800, 5000)), 5, polar(a, -200, 300), 90), rs = taper(110, 18, 5); P.tube(b, pts, rs, 6); limbs.push({ pts, radii: rs }); }
    crown(P, b, limbs, { c: [0, 0, 4500], r: [3200, 3200, 1500], clumps: 250, leaves: 30, l: 200, w: 112, cr: 390, colors: greens(colorsOf('tree-mangrove')[0]), low: -0.55, depth: 0.45, twig: 11 });
    for (const q of shell(P, 40, [0, 0, 4550], [3200, 3200, 1500], { low: 0, depth: 0.1 })) bloom(P, fl(), q, [0, 0, 1], 80, 6, 0.3);
  },
  'water-lily': (P) => {
    const { pick, f } = paint(P, 'water-lily'), fl = f(), heart = P.part('centers', '#e0b020'), s = P.part('stems', '#5a6b36');
    for (let i = 0; i < 26; i++) { const a = i * GOLD, q = Math.sqrt((i + 0.5) / 26) * 640, c = [Math.cos(a) * q, Math.sin(a) * q, 12 + (i % 5) * 5], t = P.rand(0, 6.28), L = P.rand(230, 330), d = [Math.cos(t), Math.sin(t), 0]; pad(P, pick(P.R()), sub(c, mul(d, L / 2)), d, sideOf(d), L, L * 0.94, 7, 16, 1); }
    for (let i = 0; i < 4; i++) { const a = i * 1.9 + 0.5, q = i ? 380 : 80, top = [Math.cos(a) * q, Math.sin(a) * q, P.rand(110, 180)]; P.tube(s, [[top[0], top[1], 0], top], [8, 7], 4); for (let k = 0; k < 3; k++) bloom(P, fl(), add(top, [0, 0, k * 10]), [0, 0, 1], 105 - k * 27, 11 - k * 2, 0.25 + k * 0.6); P.nub(heart, add(top, [0, 0, 45]), 22, 16); }
  },
  'water-reed': (P) => {
    const { pick, f } = paint(P, 'water-reed'), s = P.part('stems', '#8a9448');
    grass(P, { blades: 170, H: 1900, spread: 480, width: 22, bend: 0.16, colors: greens(colorsOf('water-reed')[0]) });
    const head = P.part('flowers', colorsOf('water-reed')[1]);
    for (let i = 0; i < 24; i++) { const a = i * GOLD, q = Math.sqrt((i + 0.5) / 24) * 270, end = [Math.cos(a) * q, Math.sin(a) * q, P.rand(1550, 2050)], d = norm(end); P.tube(s, [[end[0] * 0.3, end[1] * 0.3, 0], end], [8, 5], 4); P.tube(head, [end, add(end, mul(d, 40)), add(end, mul(d, 250)), add(end, mul(d, 290))], [8, 26, 26, 6], 8); P.tube(s, [add(end, mul(d, 290)), add(end, mul(d, 420))], [4, 1], 3); }
  },
  'bog-pitcher': (P) => {
    const { pick, f } = paint(P, 'bog-pitcher'), lid = P.part('flowers', colorsOf('bog-pitcher')[1]), s = P.part('stems', '#7a7a40');
    for (let i = 0; i < 34; i++) {
      const a = i * GOLD, q = Math.sqrt((i + 0.5) / 34), h = P.rand(260, 640) * (1 - q * 0.45), c = [Math.cos(a) * q * 60, Math.sin(a) * q * 60, 0], top = [Math.cos(a) * q * 260, Math.sin(a) * q * 260, h], out = [Math.cos(a), Math.sin(a), 0];
      const pts = arc(P, c, top, 5, mul(out, h * 0.14), 0), part = pick(P.R());
      P.tube(part, pts, [8, 13, 18, 23, 28, 34], 8);
      P.oval(lid, add(top, mul(out, 26)), add(mul(out, -0.9), [0, 0, 0.75]), [0, 0, 1], 84, 70);
      for (let k = 0; k < 9; k++) { const an = (k / 9) * 6.2832; P.blade(lid, add(top, [Math.cos(an) * 30, Math.sin(an) * 30, -6]), [Math.cos(an) * 0.4, Math.sin(an) * 0.4, 1], [Math.cos(an), Math.sin(an), 0], 24, 22); }
    }
    for (let i = 0; i < 4; i++) { const end = [P.rand(-200, 200), P.rand(-200, 200), P.rand(520, 700)]; P.tube(s, [[end[0] * 0.2, end[1] * 0.2, 0], end], [7, 5], 4); bloom(P, lid, end, [end[0] / 900, end[1] / 900, -1], 58, 5, 0.5); }
  },
  'bog-moss': (P) => {
    const { pick } = paint(P, 'bog-moss');
    for (let i = 0; i < 1100; i++) {
      const a = i * GOLD, q = Math.sqrt((i + 0.5) / 1100) * 250, hum = 75 * Math.sqrt(Math.max(0.05, 1 - (q / 265) ** 2)) * (1 + 0.35 * Math.sin(q / 34 + a * 3)), c = [Math.cos(a) * q, Math.sin(a) * q, hum], part = pick(hum / 90);
      for (let k = 0; k < 7; k++) { const t = k * 0.9 + i; P.blade(part, c, [Math.cos(t), Math.sin(t), P.rand(0.1, 0.9)], [0, 0, 1], P.rand(14, 24), 8); }
      if (i % 4 === 0) P.tube(part, [[c[0], c[1], 0], c], [6, 7], 3);
    }
  },
  'water-horsetail': (P) => {
    const { pick } = paint(P, 'water-horsetail'), node = P.part('bark-mark', '#3a3a2c'), tip = P.part('tips', '#8a7440');
    for (let i = 0; i < 90; i++) {
      const a = i * GOLD, q = Math.sqrt((i + 0.5) / 90) * 280, H = P.rand(650, 1100), foot = [Math.cos(a) * q, Math.sin(a) * q, 0], top = add(foot, [Math.cos(a) * q * 0.25, Math.sin(a) * q * 0.25, H]), part = pick(P.R());
      P.tube(part, [foot, mix(foot, top, 0.5), top], [9, 8, 5], 5);
      for (let k = 1; k < 8; k++) { const c = mix(foot, top, k / 8); P.tube(node, [add(c, [0, 0, -5]), add(c, [0, 0, 5])], [10, 10], 5); }
      P.nub(tip, add(top, [0, 0, 16]), 10, 24);
    }
  },
  'tree-buttress': (P) => {
    const { pick, f } = paint(P, 'tree-buttress'), b = P.part('bark', '#8f7e6a'), fl = f(), limbs = [], H = 30000;
    P.tube(b, [[0, 0, 0], [0, 0, 3500], [120, 0, 12000], [0, 80, 20000], [0, 0, 24000]], [1050, 760, 600, 500, 420], 14);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 6.2832 + P.rand(-0.3, 0.3), L = P.rand(2300, 3600), H0 = P.rand(3500, 5500), t = polar(a + 1.571, 130, 0), pts = [polar(a, 600, 0), polar(a, L, 0), polar(a, 650, H0), polar(a, 150, 0)];
      const lo = pts.map((p) => P.v(b, sub(p, t))), hi = pts.map((p) => P.v(b, add(p, t)));
      for (const [x, y, z] of [[0, 1, 2], [0, 2, 3]]) b.indices.push(lo[x], lo[y], lo[z], hi[x], hi[z], hi[y]);
      for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; b.indices.push(lo[k], hi[j], lo[j], lo[k], hi[k], hi[j]); }
    }
    for (let i = 0; i < 10; i++) { const a = i * GOLD, end = polar(a, P.rand(4200, 8500), P.rand(25500, 28500)), pts = arc(P, [0, 0, P.rand(20500, 24500)], end, 5, [0, 0, 1800], 300), rs = taper(380, 70, 5); P.tube(b, pts, rs, 7); limbs.push({ pts, radii: rs }); }
    crown(P, b, limbs, { c: [0, 0, 27000], r: [9500, 9500, 3600], clumps: 330, leaves: 34, l: 640, w: 350, cr: 1150, colors: greens(colorsOf('tree-buttress')[0]), low: -0.55, depth: 0.45, twig: 55 });
    for (const q of shell(P, 45, [0, 0, 27200], [9500, 9500, 3600], { low: 0.1, depth: 0.1 })) for (let j = 0; j < 4; j++) bloom(P, fl(), add(q, [P.rand(-500, 500), P.rand(-500, 500), P.rand(0, 500)]), [0, 0, 1], 250, 5, 0.3);
  },
  'tree-banyan': (P) => {
    const { pick } = paint(P, 'tree-banyan'), b = P.part('bark', '#8d7c68'), limbs = [];
    for (let i = 0; i < 7; i++) { const a = i * GOLD; P.tube(b, [polar(a, i ? 700 : 0, 0), polar(a, i ? 400 : 0, 2500), polar(a + 0.3, 500, 5200)], [i ? 380 : 800, i ? 240 : 520, 220], 9); }
    for (let i = 0; i < 11; i++) {
      const a = i * GOLD, q = P.rand(3500, 8200), end = polar(a, q, P.rand(6500, 9200)), pts = arc(P, polar(a, 400, P.rand(3500, 5200)), end, 6, [0, 0, 1500], 220), rs = taper(400, 70, 6);
      P.tube(b, pts, rs, 8); limbs.push({ pts, radii: rs });
      for (let k = 0; k < 3; k++) { const q2 = mix(pts[2 + k], pts[3 + k], P.R()), foot = [q2[0] + P.rand(-250, 250), q2[1] + P.rand(-250, 250), P.R() < 0.55 ? 0 : P.rand(1500, 3500)]; P.tube(b, [q2, mix(q2, foot, 0.5), foot], [60, 45, foot[2] ? 8 : 90], 5); }
    }
    crown(P, b, limbs, { c: [0, 0, 8600], r: [9500, 9500, 3300], clumps: 360, leaves: 34, l: 560, w: 320, cr: 1000, colors: greens(colorsOf('tree-banyan')[0]), low: -0.45, depth: 0.45, twig: 45 });
  },
  'tree-fern': (P) => {
    const { pick } = paint(P, 'tree-fern'), b = P.part('bark', '#5a4232'), rib = P.part('stems', '#5d6b2c'), H = 4200;
    P.tube(b, [[0, 0, 0], [50, 0, 1500], [0, 30, 3000], [0, 0, H]], [220, 170, 150, 160], 12);
    for (let i = 0; i < 260; i++) { const a = i * GOLD, z = 100 + (i / 260) * (H - 200); P.blade(b, [Math.cos(a) * 160, Math.sin(a) * 160, z], [Math.cos(a) * 0.6, Math.sin(a) * 0.6, -0.8], [Math.cos(a), Math.sin(a), 0], 260, 70); }
    for (let f = 0; f < 18; f++) { const young = f > 14; frond(P, pick(young ? 0.9 : 0.2 + f / 24), rib, [0, 0, H], f * GOLD, { out: young ? 900 : P.rand(2100, 2600), rise: young ? 500 : 650, fall: young ? -500 : P.rand(500, 1200), pairs: 30, leaflet: 520, width: 92 }); }
  },
  'shrub-cycad': (P) => {
    const { pick } = paint(P, 'shrub-cycad'), b = P.part('bark', '#5f4c38'), rib = P.part('stems', '#6a7030');
    P.tube(b, [[0, 0, 0], [0, 0, 350], [0, 0, 600]], [230, 250, 150], 12);
    for (let i = 0; i < 90; i++) { const a = i * GOLD, z = 60 + i * 5.4; P.blade(b, [Math.cos(a) * 220, Math.sin(a) * 220, z], [Math.cos(a), Math.sin(a), 0.8], [0, 0, 1], 110, 80); }
    for (let f = 0; f < 26; f++) { const u = f / 26; frond(P, pick(0.2 + u * 0.7), rib, [0, 0, 590], f * GOLD, { out: 1300 * (1 - u * 0.65), rise: 300 + u * 500, fall: 350 - u * 900, pairs: 34, leaflet: 250, width: 30, droop: 0.05 }); }
    P.tube(P.part('fruit', '#b4803a'), [[0, 0, 580], [0, 0, 760], [0, 0, 980]], [90, 120, 20], 10);
  },
  'trop-banana': (P) => {
    const { pick, f } = paint(P, 'trop-banana'), s = P.part('stems', '#8a9a50'), fl = f();
    for (const [x, y, H] of [[0, 0, 2600], [420, 150, 1700], [-330, 330, 2050], [-180, -420, 1100]]) {
      P.tube(s, [[x, y, 0], [x * 1.05, y * 1.05, H]], [H * 0.05, H * 0.028], 9);
      for (let i = 0; i < 9; i++) {
        const a = i * GOLD + x, top = [x * 1.05, y * 1.05, H], at = add(top, [Math.cos(a) * 180, Math.sin(a) * 180, i * 55 - 80]), el = 0.1 + (i / 9) * 1.1, d = [Math.cos(a) * Math.cos(el), Math.sin(a) * Math.cos(el), Math.sin(el)];
        P.tube(s, [top, at], [26, 16], 4);
        P.oval(pick(0.2 + i / 12), at, d, [-Math.cos(a) * 0.3, -Math.sin(a) * 0.3, 1], H * P.rand(0.5, 0.68), H * 0.2);
      }
    }
    const hang = [520, 0, 2150];
    P.tube(s, arc(P, [0, 0, 2650], hang, 4, [200, 0, 260], 0), taper(34, 16, 4), 5);
    for (let k = 0; k < 14; k++) { const a = k * GOLD; bloom(P, fl(), add(hang, [Math.cos(a) * 70, Math.sin(a) * 70, -k * 30]), [Math.cos(a), Math.sin(a), -0.8], 110, 4, 0.9); }
  },
  'trop-heliconia': (P) => {
    const { pick, f } = paint(P, 'trop-heliconia'), s = P.part('stems', '#6f8a3a'), fl = f();
    for (let i = 0; i < 34; i++) { const a = i * GOLD, q = Math.sqrt((i + 0.5) / 34), at = [Math.cos(a) * q * 620, Math.sin(a) * q * 620, P.rand(850, 1900) * (1 - q * 0.25)]; stalkedLeaf(P, pick(at[2] / 1900), s, [at[0] * 0.25, at[1] * 0.25, 0], at, [at[0] / 900 + P.rand(-0.2, 0.2), at[1] / 900 + P.rand(-0.2, 0.2), 1], P.rand(520, 760), P.rand(170, 240)); }
    for (let i = 0; i < 9; i++) { const a = i * 2.4, top = [Math.cos(a) * 420, Math.sin(a) * 420, P.rand(1350, 2100)], d = [Math.cos(a), Math.sin(a), 0]; P.tube(s, [[top[0] * 0.2, top[1] * 0.2, 0], top], [13, 9], 4); for (let k = 0; k < 7; k++) { const part = fl(); P.leaf(part, add(top, [0, 0, -k * 68]), add(mul(d, k % 2 ? 1 : -1), [0, 0, 0.55]), [0, 0, 1], 190 - k * 14, 66, 0.4); } }
  },
  'trop-bigleaf': (P) => {
    const { pick, f } = paint(P, 'trop-bigleaf'), s = P.part('stems', '#6a8a40'), fl = f();
    for (let i = 0; i < 30; i++) { const a = i * GOLD, q = Math.sqrt((i + 0.5) / 30), at = [Math.cos(a) * q * 520, Math.sin(a) * q * 520, P.rand(500, 1150) * (1 - q * 0.45)]; stalkedLeaf(P, pick(at[2] / 1100), s, [at[0] * 0.15, at[1] * 0.15, 0], at, [Math.cos(a) * 1.0, Math.sin(a) * 1.0, P.rand(-0.35, 0.35)], P.rand(380, 540), P.rand(280, 400)); }
    for (let i = 0; i < 4; i++) { const a = i * 2.1, end = [Math.cos(a) * 220, Math.sin(a) * 220, P.rand(700, 1000)]; P.tube(s, [[end[0] * 0.3, end[1] * 0.3, 0], end], [11, 9], 4); P.oval(fl(), end, [Math.cos(a) * 0.4, Math.sin(a) * 0.4, 1], [Math.cos(a), Math.sin(a), 0], 190, 130); P.tube(P.part('centers', '#e8d070'), [end, add(end, [0, 0, 130])], [16, 10], 6); }
  },
  'epi-bromeliad': (P) => {
    const { pick, f } = paint(P, 'epi-bromeliad'), fl = f();
    log(P, 90, 900, 90);
    const c = [0, 0, 190];
    for (let i = 0; i < 46; i++) { const u = i / 46, a = i * GOLD, el = 0.25 + u * 1.15, L = 420 * (1 - u * 0.35), pts = []; for (let k = 0; k <= 5; k++) { const t = k / 5; pts.push([c[0] + Math.cos(a) * L * Math.cos(el) * t, c[1] + Math.sin(a) * L * Math.cos(el) * t, c[2] + L * (Math.sin(el) * t - 0.45 * (1 - u) * t * t)]); } P.ribbon(pick(0.2 + u * 0.6), pts, [-Math.sin(a), Math.cos(a), 0], 62); }
    for (let i = 0; i < 26; i++) { const a = i * GOLD, z = 260 + i * 9; P.leaf(fl(), [0, 0, z], [Math.cos(a) * 0.7, Math.sin(a) * 0.7, 0.75], [0, 0, 1], 150 - i * 3, 46, 0.3); }
  },
  'epi-orchid': (P) => {
    const { pick, f } = paint(P, 'epi-orchid'), fl = f(), s = P.part('stems', '#6a7a3a'), lip = P.part('centers', '#d9a520'), root = P.part('roots', '#b8b4a0');
    log(P, 80, 700, 75);
    for (let i = 0; i < 11; i++) { const a = i * GOLD; P.oval(pick(P.R()), [Math.cos(a) * 30, Math.sin(a) * 30, 165], [Math.cos(a), Math.sin(a), P.rand(0.1, 0.9)], [0, 0, 1], P.rand(160, 260), P.rand(70, 95)); }
    for (let i = 0; i < 8; i++) { const a = i * 0.8 - 2.6; P.tube(root, [[0, 0, 160], [a * 110, 85, 90], [a * 130, 100, P.rand(5, 45)]], [6, 5, 4], 4); }
    for (let j = 0; j < 3; j++) { const a = j * 2.2 + 0.4, end = [Math.cos(a) * 270, Math.sin(a) * 270, P.rand(280, 420)], pts = arc(P, [0, 0, 160], end, 6, [0, 0, 240], 0); P.tube(s, pts, taper(7, 3, 6), 4); for (let k = 2; k <= 6; k++) { const at = add(pts[k], [P.rand(-20, 20), P.rand(-20, 20), -12]); bloom(P, fl(), at, [Math.cos(a) * 0.6, Math.sin(a) * 0.6 - 0.6, 0.2], 58, 5, 0.1); P.nub(lip, add(at, [0, -10, -8]), 14, 12); } }
  },
  'epi-staghorn': (P) => {
    const { pick } = paint(P, 'epi-staghorn'), shield = P.part('shields', '#9a8a58'), wood = P.part('support', '#6a5240');
    P.tube(wood, [[0, 200, 0], [0, 190, 1100]], [110, 90], 9);
    for (let i = 0; i < 6; i++) P.oval(shield, [Math.sin(i * 2) * 90, 90, 520 + i * 40], [Math.sin(i * 1.7) * 0.6, 0, i % 2 ? 1 : -1], [0, -1, 0], 260, 230);
    const antler = (at, dir, L, w, depth, part) => { const d = norm(dir), end = add(at, mul(d, L)); P.blade(part, at, d, [0, -0.3, 1], L * 1.12, w, 0.15); if (depth >= 2) return; const s = sideOf(d); for (const sgn of [-1, 1]) antler(end, add(add(d, mul(s, sgn * 0.55)), [0, 0, -0.35]), L * 0.74, w * 0.72, depth + 1, part); };
    for (let i = 0; i < 17; i++) { const t = (i / 16 - 0.5) * 2.7; antler([Math.sin(t) * 90, 70, 620 + P.rand(-100, 140)], [Math.sin(t), -0.55 - 0.45 * Math.cos(t), P.rand(-0.2, 0.55)], P.rand(230, 330), 120, 0, pick(P.R())); }
  },
  'epi-hanging': (P) => {
    const { pick } = paint(P, 'epi-hanging'), wood = P.part('support', '#5e4a38');
    P.tube(wood, [[-420, 0, 960], [0, 30, 1000], [420, 0, 970]], [45, 55, 35], 8);
    for (const x of [-420, 420]) P.tube(wood, [[x, 0, 0], [x, 0, 970]], [35, 35], 7);
    for (let i = 0; i < 90; i++) {
      const pts = [[P.rand(-260, 260), P.rand(-60, 60), 970]], drop = P.rand(350, 920);
      for (let k = 1; k <= 7; k++) pts.push([pts[k - 1][0] + P.rand(-26, 26), pts[k - 1][1] + P.rand(-26, 26), 970 - (drop * k) / 7]);
      const part = pick(P.R());
      P.tube(part, pts, taper(4, 1.5, 7), 3);
      for (let k = 0; k < 16; k++) { const u = P.R() * 6.9, j = Math.floor(u); P.blade(part, mix(pts[j], pts[j + 1], u - j), [P.rand(-1, 1), P.rand(-1, 1), P.rand(-1, 0.4)], [0, 0, 1], P.rand(35, 70), 8); }
    }
  },
});

// ---- shapes for plants the first mapping drew wrongly ----
Object.assign(MAKE, {
  'succulent-pencil': (P) => {
    const { pick } = paint(P, 'succulent-pencil'), b = P.part('bark', '#8a8a5a');
    const twig = (at, dir, L, r, depth, part) => {
      const end = add(at, mul(norm(dir), L));
      P.tube(part, [at, mix(at, end, 0.55), end], [r, r * 0.92, r * 0.82], 5);
      if (depth >= 4) return;
      const n = depth < 2 ? 3 : 2 + (P.R() < 0.6 ? 1 : 0);
      for (let i = 0; i < n; i++) twig(P.R() < 0.6 ? end : mix(at, end, P.rand(0.45, 0.9)), add(norm(dir), [P.rand(-0.85, 0.85), P.rand(-0.85, 0.85), P.rand(-0.15, 0.75)]), L * P.rand(0.66, 0.86), r * 0.78, depth + 1, depth >= 1 ? pick(P.R()) : part);
    };
    for (let i = 0; i < 4; i++) { const a = i * GOLD, mid = polar(a, 160, 650); P.tube(b, [polar(a, 40, 0), mid], [80, 55], 7); twig(mid, [Math.cos(a) * 0.5, Math.sin(a) * 0.5, 1], 520, 40, 0, pick(0.2)); }
  },
  'succulent-candelabra': (P) => {
    const { pick, f } = paint(P, 'succulent-candelabra'), b = P.part('bark', '#77705c'), sp = P.part('spines', '#8a6a4a'), fl = f();
    P.tube(b, [[0, 0, 0], [0, 0, 1500], [0, 0, 3200]], [420, 330, 300], 12);
    for (let i = 0; i < 26; i++) {
      const a = i * GOLD, q = Math.sqrt((i + 0.5) / 26), from = [0, 0, 2700 + (1 - q) * 900], elbow = [Math.cos(a) * q * 2500, Math.sin(a) * q * 2500, from[2] + 900 + q * 300], top = [elbow[0] * 1.06, elbow[1] * 1.06, P.rand(6800, 8600) - q * 1100];
      ribbed(P, pick(0.2 + (1 - q) * 0.6), [from, mix(from, elbow, 0.6), elbow, mix(elbow, top, 0.5), top], [110, 150, 175, 185, 140], 4, sp);
      if (i % 2 === 0) crownFlowers(P, fl, add(top, [0, 0, 130]), 90, 5, 70);
    }
  },
  'cactus-organ': (P) => {
    const { pick, f } = paint(P, 'cactus-organ'), sp = P.part('spines', '#d8d2bc'), fl = f();
    for (let i = 0; i < 13; i++) {
      const a = i * GOLD, q = Math.sqrt((i + 0.5) / 13), h = P.rand(2600, 4600) * (1 - q * 0.35), foot = polar(a, q * 250, 0), bend = polar(a, q * 900, h * 0.28), top = polar(a, q * 1150, h);
      ribbed(P, pick(P.R()), [foot, bend, mix(bend, top, 0.5), top], [120, 160, 165, 135], 12, sp);
      if (i % 3 === 0) crownFlowers(P, fl, add(top, [0, 0, 120]), 80, 5, 80);
    }
  },
  'cactus-single': (P) => {
    const { pick, f } = paint(P, 'cactus-single'), sp = P.part('spines', '#ded6c0'), fl = f();
    ribbed(P, pick(0.55), [[0, 0, 0], [0, 0, 900], [20, 0, 2200], [30, 0, 3500], [30, 0, 4500]], [230, 300, 290, 270, 190], 18, sp);
    crownFlowers(P, fl, [30, 0, 4650], 140, 9, 95);
  },
  'tree-boojum': (P) => {
    const { pick, f } = paint(P, 'tree-boojum'), b = P.part('bark', '#c9bd96'), fl = f(), H = 9000;
    const trunk = arc(P, [0, 0, 0], [300, 0, H], 10, [-260, 0, 0], 40), rs = taper(330, 40, 10);
    P.tube(b, trunk, rs, 12);
    for (let i = 0; i < 420; i++) {
      const u = P.rand(0.3, 9.9), k = Math.floor(u), at = mix(trunk[k], trunk[k + 1], u - k), a = P.rand(0, 6.28), end = add(at, [Math.cos(a) * P.rand(260, 620), Math.sin(a) * P.rand(260, 620), P.rand(-120, 180)]);
      P.tube(b, [at, end], [14, 4], 3);
      for (let j = 0; j < 4; j++) P.blade(pick(P.R()), mix(at, end, P.rand(0.3, 1)), [P.rand(-1, 1), P.rand(-1, 1), P.rand(-0.5, 0.8)], [0, 0, 1], P.rand(70, 120), 45);
    }
    for (let j = 0; j < 90; j++) P.nub(fl(), add(trunk[10], [P.rand(-260, 260), P.rand(-260, 260), P.rand(-50, 420)]), 55);
  },
  'per-leafy': (P) => {
    const { pick, f } = paint(P, 'per-leafy'), fl = f(), s = P.part('stems', '#6b8a3c');
    for (let i = 0; i < 24; i++) {
      const a = i * GOLD, q = Math.sqrt((i + 0.5) / 24), end = [Math.cos(a) * q * 290, Math.sin(a) * q * 290, P.rand(560, 820) * (1 - q * 0.15)], pts = arc(P, [end[0] * 0.35, end[1] * 0.35, 0], end, 6, [0, 0, 20], 6);
      P.tube(s, pts, taper(7, 3, 6), 4);
      for (let k = 1; k <= 5; k++) for (let n = 0; n < 2; n++) { const t = k * 1.57 + n * 3.14 + i; P.blade(pick(k / 5), pts[k], [Math.cos(t), Math.sin(t), P.rand(0.1, 0.5)], [0, 0, 1], P.rand(90, 130) * (1 - k * 0.07), 38, 0.2); }
      for (let n = 0; n < 3; n++) { const at = add(pts[5 + (n ? 1 : 0)], [P.rand(-45, 45), P.rand(-45, 45), P.rand(-30, 20)]), d = [Math.cos(a + n * 2), Math.sin(a + n * 2), 0.3]; P.tube(s, [pts[5], at], [3, 2], 3); bloom(P, fl(), at, d, 30, 5, 0.5); }
    }
  },
  'climber-pitcher': (P) => {
    const { pick } = paint(P, 'climber-pitcher'), wood = P.part('support', '#8a6a4a'), s = P.part('stems', '#5e6a38'), cup = P.part('flowers', colorsOf('climber-pitcher')[1]), lip = P.part('centers', '#8a2a2a');
    for (const x of [-520, 520]) P.tube(wood, [[x, 120, 0], [x, 120, 2350]], [30, 30], 6);
    for (let k = 1; k <= 4; k++) P.tube(wood, [[-540, 120, k * 520], [540, 120, k * 520]], [18, 18], 4);
    for (let i = 0; i < 4; i++) {
      const x = -390 + i * 260, pts = arc(P, [x * 0.4, 60, 0], [x, 60, P.rand(1800, 2350)], 9, [P.rand(-120, 120), -40, 0], 45);
      P.tube(s, pts, taper(16, 6, 9), 5);
      for (let k = 1; k <= 9; k++) {
        const a = k * 2.4 + i, at = pts[k], d = [Math.cos(a), -Math.abs(Math.sin(a)) - 0.2, P.rand(-0.1, 0.45)], tip = add(at, mul(norm(d), 380));
        P.oval(pick(P.R()), at, d, [0, 0, 1], 390, 125);
        if (k % 2) continue;
        // the leaf's midrib runs on as a tendril, which drops and turns up into the pitcher
        const foot = add(tip, [d[0] * 80, d[1] * 80, -P.rand(230, 330)]), mouth = add(foot, [0, -20, 230]);
        P.tube(s, [tip, add(mix(tip, foot, 0.5), [0, 0, -60]), foot], [5, 5, 6], 4);
        P.tube(cup, [foot, add(foot, [0, -8, 45]), add(foot, [0, -14, 130]), mouth], [14, 52, 40, 50], 10);
        P.tube(lip, [mouth, add(mouth, [0, -2, 18])], [58, 54], 10);
        P.oval(cup, add(mouth, [0, 45, 25]), [0, -0.8, 0.45], [0, 0, 1], 105, 92);
      }
    }
  },
  'tree-papaya': (P) => {
    const { pick, f } = paint(P, 'tree-papaya'), b = P.part('bark', '#9a9678'), s = P.part('stems', '#9aa860'), fruit = P.part('fruit', '#d88a2a'), green = P.part('fruit-green', '#6f8f3c'), H = 4200;
    P.tube(b, [[0, 0, 0], [0, 0, 1400], [40, 0, 2900], [40, 0, H]], [190, 150, 120, 95], 12);
    for (let k = 0; k < 34; k++) P.nub(b, [Math.cos(k * GOLD) * 150, Math.sin(k * GOLD) * 150, 600 + k * 80], 30, 18);
    for (let i = 0; i < 20; i++) {
      const u = i / 20, a = i * GOLD, from = [40, 0, H - 750 + u * 750], hub = add(from, polar(a, 1350 - u * 450, -250 + u * 1100));
      P.tube(s, arc(P, from, hub, 4, [0, 0, 260], 0), taper(32, 14, 4), 5);
      const part = pick(0.2 + u * 0.7), d = [Math.cos(a), Math.sin(a), 0], side = [-Math.sin(a), Math.cos(a), 0];
      for (let l = -3; l <= 3; l++) {   // a hand of seven deep lobes, each with side points
        const t = l * 0.75, dir = add(add(mul(d, Math.cos(t)), mul(side, Math.sin(t))), [0, 0, -0.2]), L = 640 * (1 - Math.abs(l) * 0.1);
        P.blade(part, hub, dir, [0, 0, 1], L, L * 0.3, 0.14);
        const mid = add(hub, mul(norm(dir), L * 0.5));
        for (const sgn of [-1, 1]) P.blade(part, mid, add(norm(dir), mul(sideOf(norm(dir)), sgn * 0.9)), [0, 0, 1], L * 0.34, L * 0.13, 0.14);
      }
    }
    for (let i = 0; i < 16; i++) { const a = i * GOLD, z = H - 1300 + i * 40, c = [40 + Math.cos(a) * 200, Math.sin(a) * 200, z]; P.nub(i < 7 ? fruit : green, c, 105, 160); }
    const fl = f(); for (let i = 0; i < 12; i++) bloom(P, fl(), [40 + Math.cos(i * GOLD) * 150, Math.sin(i * GOLD) * 150, H - 420 + i * 18], [Math.cos(i * GOLD), Math.sin(i * GOLD), 0.3], 50, 5, 0.6);
  },
  'water-papyrus': (P) => {
    const { pick, f } = paint(P, 'water-papyrus'), fl = f();
    for (let i = 0; i < 34; i++) {
      const a = i * GOLD, q = Math.sqrt((i + 0.5) / 34), H = P.rand(1500, 2300), top = [Math.cos(a) * q * 700, Math.sin(a) * q * 700, H * (1 - q * 0.2)], part = pick(P.R());
      const pts = arc(P, [Math.cos(a) * q * 200, Math.sin(a) * q * 200, 0], top, 5, [0, 0, 60], 0);
      P.tube(part, pts, taper(22, 9, 5), 3);
      for (let k = 0; k < 46; k++) { const z = 1 - ((k + 0.5) / 46) * 1.45, t = k * GOLD, r = Math.sqrt(Math.max(0, 1 - z * z)); P.blade(part, top, [r * Math.cos(t), r * Math.sin(t), z], [0, 0, 1], P.rand(260, 370), 12, 0.3); if (k % 6 === 0) P.nub(fl(), add(top, mul([r * Math.cos(t), r * Math.sin(t), z], 340)), 13); }
    }
  },
  'tree-pandanus': (P) => {
    const { pick, f } = paint(P, 'tree-pandanus'), b = P.part('bark', '#9a8466'), fruit = P.part('fruit', '#d8802a'), fl = f();
    P.tube(b, [[0, 0, 900], [0, 0, 2000], [0, 0, 2900]], [200, 180, 150], 10);
    for (let i = 0; i < 12; i++) { const a = i * GOLD; P.tube(b, [[0, 0, P.rand(900, 1700)], polar(a, P.rand(700, 1100), 0)], [65, 55], 6); }
    for (let i = 0; i < 5; i++) {
      const a = i * GOLD, head = i ? polar(a, P.rand(1300, 1900), P.rand(3600, 4600)) : [0, 0, 5200];
      P.tube(b, arc(P, [0, 0, 2700], head, 4, [0, 0, 250], 40), taper(120, 80, 4), 7);
      for (let j = 0; j < 90; j++) { const u = j / 90, t = j * GOLD, el = -0.5 + u * 1.9, d = [Math.cos(t) * Math.cos(el), Math.sin(t) * Math.cos(el), Math.sin(el)], L = P.rand(900, 1350), mid = add(head, mul(d, L * 0.6)); P.ribbon(pick(0.2 + u * 0.7), [head, mid, add(head, add(mul(d, L), [0, 0, -L * 0.3 * (1 - u)]))], sideOf(d), 90); }
      if (i === 1 || i === 3) P.nub(fruit, add(head, [0, 0, -260]), 190, 230);
    }
    for (let j = 0; j < 20; j++) P.nub(fl(), [P.rand(-150, 150), P.rand(-150, 150), P.rand(5250, 5550)], 40);
  },
  'bog-flytrap': (P) => {
    const { pick, f } = paint(P, 'bog-flytrap'), trap = P.part('centers', '#a83a3a'), teeth = P.part('spines', '#b8c860'), s = P.part('stems', '#6a8a3a'), fl = f();
    for (let i = 0; i < 16; i++) {
      const a = i * GOLD, q = P.rand(75, 135), d = [Math.cos(a), Math.sin(a), 0], side = [-Math.sin(a), Math.cos(a), 0], hinge = [d[0] * q, d[1] * q, P.rand(18, 55)];
      P.leaf(pick(P.R()), [d[0] * 8, d[1] * 8, 6], sub(hinge, [d[0] * 8, d[1] * 8, 6]), [0, 0, 1], len(sub(hinge, [d[0] * 8, d[1] * 8, 6])), 30, 0.1);
      for (const half of [-1, 1]) {
        // two round lobes hinged along the leaf's line, open like a book, teeth round the edge
        const out = norm(add(mul(side, half * 0.62), [0, 0, 0.78])), at = add(hinge, mul(d, 2));
        pad(P, trap, at, d, out, 52, 40, 5, 12);
        for (let k = 0; k < 9; k++) { const t = (k / 8) * 3.14, e = add(at, add(mul(d, 26 - Math.cos(t) * 26), mul(out, Math.sin(t) * 20 + 4))); P.blade(teeth, e, add(out, mul(side, -half * 0.5)), d, 18, 3.5); }
      }
    }
    const top = [10, 0, 165]; P.tube(s, [[0, 0, 0], top], [4, 3], 4); for (let k = 0; k < 6; k++) bloom(P, fl(), add(top, [P.rand(-18, 18), P.rand(-18, 18), P.rand(-6, 14)]), [0, 0, 1], 11, 5, 0.3);
  },
  'bog-sundew': (P) => {
    const { pick, f } = paint(P, 'bog-sundew'), hair = P.part('spines', '#c0302a'), dew = P.part('dew', '#e8b0a0'), s = P.part('stems', '#8a5a40'), fl = f();
    for (let i = 0; i < 13; i++) {
      const a = i * GOLD, d = [Math.cos(a), Math.sin(a), 0], at = [d[0] * P.rand(32, 46), d[1] * P.rand(32, 46), P.rand(6, 24)];
      P.tube(s, [[0, 0, 4], at], [2.2, 1.6], 4);
      P.oval(pick(P.R()), at, d, [0, 0, 1], 24, 24);
      const c = add(at, mul(d, 12));
      for (let k = 0; k < 22; k++) { const t = (k / 22) * 6.28, o = add(c, [Math.cos(t) * 11, Math.sin(t) * 11, 1]), e = add(o, [Math.cos(t) * 7, Math.sin(t) * 7, 8]); P.blade(hair, o, sub(e, o), [0, 0, 1], 11, 1.6); P.nub(dew, e, 1.8); }
    }
    const top = [14, 0, 95]; P.tube(s, arc(P, [0, 0, 6], top, 3, [-10, 0, 0], 0), taper(1.6, 1, 3), 3); for (let k = 0; k < 5; k++) bloom(P, fl(), add(top, [k * 4, 0, -k * 4]), [0, 0, 1], 5, 5, 0.3);
  },
  'trop-travellers': (P) => {
    const { pick, f } = paint(P, 'trop-travellers'), b = P.part('bark', '#8a7a58'), s = P.part('stems', '#8a9a48'), fl = f(), H = 4200;
    P.tube(b, [[0, 0, 0], [0, 0, H * 0.55], [0, 0, H]], [260, 230, 210], 12);
    for (let i = 0; i < 25; i++) {   // one flat fan of long stalks, paddle leaves at their ends
      const t = (i / 24 - 0.5) * 2.75, from = [Math.sin(t) * 150, 0, H + Math.cos(t) * 100], at = [Math.sin(t) * 2500, (i % 2 ? 45 : -45), H - 300 + Math.cos(t) * 2500];
      P.tube(s, [from, at], [75, 34], 6);
      P.oval(pick(P.R()), at, [Math.sin(t), 0, Math.cos(t)], [0, 1, 0], P.rand(1500, 1900), P.rand(380, 500));
    }
    for (const side of [-1, 1]) {   // suckers: young fans across the main one
      const head = [0, side * 850, 1300];
      P.tube(b, [[0, side * 500, 0], head], [130, 100], 9);
      for (let i = 0; i < 9; i++) { const t = (i / 8 - 0.35) * 1.9 * side, at = [0, head[1] + Math.sin(t) * 1100, head[2] + Math.cos(t) * 1100]; P.tube(s, [head, at], [40, 22], 5); P.oval(pick(P.R()), at, [0, Math.sin(t), Math.cos(t)], [1, 0, 0], P.rand(800, 1000), P.rand(240, 320)); }
    }
    for (let i = 0; i < 4; i++) { const t = (i - 1.5) * 0.5, c = [Math.sin(t) * 700, -230, H + 550]; for (let k = 0; k < 4; k++) P.leaf(fl(), add(c, [0, 0, k * 110]), [Math.sin(t) + (k % 2 ? 0.6 : -0.6), -0.4, 0.5], [0, -1, 0], 340, 100, 0.4); }
  },
  'water-lotus': (P) => {
    const { pick, f } = paint(P, 'water-lotus'), fl = f(), s = P.part('stems', '#6f8a4a'), pod = P.part('centers', '#d8b838');
    for (let i = 0; i < 17; i++) {
      const a = i * GOLD, q = Math.sqrt((i + 0.5) / 17) * 640, c = [Math.cos(a) * q, Math.sin(a) * q, P.rand(220, 950)], L = P.rand(330, 470), tilt = [Math.cos(a), Math.sin(a), P.rand(-0.15, 0.2)];
      P.tube(s, [[c[0] * 0.7, c[1] * 0.7, 0], c], [11, 8], 5);
      pad(P, pick(P.R()), sub(c, mul(norm(tilt), L / 2)), tilt, sideOf(norm(tilt)), L, L * 0.95, 9, 18);
    }
    for (let i = 0; i < 6; i++) { const a = i * 2.3 + 0.4, q = 110 + i * 70, top = [Math.cos(a) * q, Math.sin(a) * q, P.rand(900, 1300)]; P.tube(s, [[top[0] * 0.6, top[1] * 0.6, 0], top], [9, 7], 5); for (let k = 0; k < 3; k++) bloom(P, fl(), add(top, [0, 0, k * 14]), [0, 0, 1], 150 - k * 34, 10 - k * 2, 0.5 + k * 0.7); P.tube(pod, [add(top, [0, 0, 20]), add(top, [0, 0, 75])], [18, 40], 8); }
  },
});

Object.assign(MAKE, {
  'desert-welwitschia': (P) => {
    const { pick } = paint(P, 'desert-welwitschia'), wood = P.part('bark', '#6e543c'), dry = P.part('dead-fronds', '#a5875a'), cone = P.part('fruit', '#a8503a');
    P.tube(wood, [[0, 0, 0], [0, 0, 40], [0, 0, 80], [0, 0, 100]], [190, 220, 180, 100], 14);
    for (const side of [-1, 1]) {   // two leaves only, one each way, each split into broad straps that curl on the ground
      for (let j = 0; j < 5; j++) {
        const off = (j - 2) * 85, a = (side > 0 ? 0 : Math.PI) + (j - 2) * 0.17 + P.rand(-0.08, 0.08), L = P.rand(800, 1150) * (1 - Math.abs(j - 2) * 0.09), curl = P.rand(0.5, 1.5) * (j % 2 ? 1 : -1), pts = [[side * 140, off, 100]];
        let x = side * 140, y = off;
        for (let k = 1; k <= 12; k++) {
          const t = k / 12, h = a + curl * t * t * 1.6;
          x += (Math.cos(h) * L) / 12; y += (Math.sin(h) * L) / 12;
          pts.push([x, y, Math.max(14, 100 * (1 - t * 2.4) + (j % 2 ? 80 : 40) * Math.sin(Math.PI * Math.min(1, t * 2.1)) + 45 * Math.abs(Math.sin(t * 9 + j)) * t)]);
        }
        const flat = [-Math.sin(a), Math.cos(a), 0];
        P.ribbon(pick(P.rand(0.1, 0.9)), pts.slice(0, 11), flat, P.rand(125, 165));
        P.ribbon(dry, pts.slice(9), flat, 60);   // the old ends are brown and frayed
      }
    }
    for (let i = 0; i < 14; i++) { const t = i * GOLD, q = P.rand(60, 180), c = [Math.cos(t) * q, Math.sin(t) * q, P.rand(i % 3 ? 170 : 300, i % 3 ? 260 : 420)]; P.tube(wood, [[c[0] * 0.6, c[1] * 0.6, 90], c], [8, 5], 4); P.nub(cone, add(c, [0, 0, 18]), 15, 26); }
  },
});

/** The stand-ins of the habitat shapes: a few hundred triangles that keep each one's silhouette. */
function habitatLight(P, slug, leaf, trunk, [w, d, h]) {
  const post = (part, x, y, z0, z1, r0, r1 = r0, seg = 8) => P.tube(part, [[x, y, z0], [x, y, z1]], [r0, r1], seg);
  const blades = (n, z, L, W, lo = 0.1, hi = 1.3) => { for (let k = 0; k < n; k++) { const a = k * GOLD, el = lo + (k / n) * (hi - lo); P.blade(leaf, [0, 0, z], [Math.cos(a) * Math.cos(el), Math.sin(a) * Math.cos(el), Math.sin(el)], [0, 0, 1], L, W, 0.25); } };
  const heads = (n, r, z, rz) => { for (let k = 0; k < n; k++) { const a = k * GOLD, q = Math.sqrt((k + 0.5) / n) * r; ball(P, leaf, [Math.cos(a) * q, Math.sin(a) * q, z], r * 0.55, r * 0.55, rz, 0.2); } };
  if (slug === 'desert-welwitschia') { post(trunk, 0, 0, 0, h * 0.5, w * 0.1); for (let k = 0; k < 8; k++) { const a = (k < 4 ? 0 : Math.PI) + ((k % 4) - 1.5) * 0.28; P.blade(leaf, [Math.cos(a) * w * 0.06, Math.sin(a) * d * 0.06, h * 0.45], [Math.cos(a) * w, Math.sin(a) * d, -h], [0, 0, 1], w * 0.46, w * 0.13, 0.1); } }
  else if (slug === 'succulent-pencil') { post(trunk, 0, 0, 0, h * 0.25, w * 0.05); for (let k = 0; k < 34; k++) { const a = k * GOLD, q = Math.sqrt((k + 0.5) / 34); P.tube(leaf, [[0, 0, h * 0.2], [Math.cos(a) * q * w * 0.47, Math.sin(a) * q * d * 0.47, h * (1 - q * 0.4)]], [w * 0.012, w * 0.008], 4); } }
  else if (slug === 'succulent-candelabra') { post(trunk, 0, 0, 0, h * 0.4, w * 0.07); for (let k = 0; k < 11; k++) { const a = k * GOLD, q = Math.sqrt((k + 0.5) / 11) * 0.43; P.tube(leaf, [[0, 0, h * 0.36], [Math.cos(a) * q * w, Math.sin(a) * q * d, h * 0.52], [Math.cos(a) * q * w, Math.sin(a) * q * d, h * (0.98 - q * 0.4)]], [w * 0.025, w * 0.03, w * 0.022], 6); } }
  else if (slug === 'cactus-organ') for (let k = 0; k < 8; k++) { const a = k * GOLD, q = Math.sqrt((k + 0.5) / 8) * 0.42; P.tube(leaf, [[0, 0, 0], [Math.cos(a) * q * w * 0.8, Math.sin(a) * q * d * 0.8, h * 0.3], [Math.cos(a) * q * w, Math.sin(a) * q * d, h * (1 - q * 0.6)]], [w * 0.03, w * 0.045, w * 0.035], 7); }
  else if (slug === 'cactus-single') post(leaf, 0, 0, 0, h, w * 0.5, w * 0.34, 14);
  else if (slug === 'tree-boojum') { post(trunk, 0, 0, 0, h, w * 0.14, w * 0.02); for (let k = 0; k < 40; k++) { const a = k * GOLD, z = h * (0.3 + (k / 40) * 0.65); P.blade(leaf, [0, 0, z], [Math.cos(a), Math.sin(a), 0.2], [0, 0, 1], w * 0.45, w * 0.09); } }
  else if (slug === 'climber-pitcher') { for (const x of [-0.4, 0.4]) post(trunk, x * w, d * 0.2, 0, h, w * 0.015); for (let k = 0; k < 16; k++) { const at = [((k % 4) - 1.5) * w * 0.22, 0, h * (0.2 + Math.floor(k / 4) * 0.2)]; P.oval(leaf, at, [k % 2 ? 1 : -1, -0.3, 0.3], [0, 0, 1], w * 0.3, w * 0.12); post(P.part('flowers', '#a84a34'), at[0] + (k % 2 ? 1 : -1) * w * 0.14, -d * 0.2, at[2] - h * 0.14, at[2] - h * 0.04, w * 0.02, w * 0.05); } }
  else if (slug === 'tree-papaya') { post(trunk, 0, 0, 0, h * 0.8, w * 0.04, w * 0.025); for (let k = 0; k < 12; k++) { const a = k * GOLD, at = [Math.cos(a) * w * 0.28, Math.sin(a) * d * 0.28, h * (0.72 + (k / 12) * 0.26)]; P.tube(leaf, [[0, 0, h * 0.75], at], [w * 0.008, w * 0.006], 4); P.oval(leaf, at, [Math.cos(a), Math.sin(a), 0], [0, 0, 1], w * 0.24, w * 0.24); } for (let k = 0; k < 5; k++) P.nub(P.part('fruit', '#d88a2a'), [Math.cos(k * 1.3) * w * 0.06, Math.sin(k * 1.3) * d * 0.06, h * 0.68], w * 0.04, w * 0.06); }
  else if (slug === 'water-papyrus') for (let k = 0; k < 12; k++) { const a = k * GOLD, q = Math.sqrt((k + 0.5) / 12) * 0.36, top = [Math.cos(a) * q * w, Math.sin(a) * q * d, h * (0.85 - q * 0.4)]; P.tube(leaf, [[0, 0, 0], top], [w * 0.012, w * 0.007], 4); for (let j = 0; j < 8; j++) P.blade(leaf, top, [Math.cos(j * 0.8), Math.sin(j * 0.8), 0.2 + (j % 3) * 0.3], [0, 0, 1], w * 0.16, w * 0.025); }
  else if (slug === 'tree-pandanus') { for (let k = 0; k < 6; k++) { const a = k * 1.05; P.tube(trunk, [[0, 0, h * 0.28], [Math.cos(a) * w * 0.18, Math.sin(a) * d * 0.18, 0]], [w * 0.02, w * 0.018], 5); } post(trunk, 0, 0, h * 0.2, h * 0.7, w * 0.035); for (const [x, z] of [[0, 0.82], [-0.25, 0.64], [0.26, 0.68]]) for (let j = 0; j < 14; j++) { const a = j * GOLD; P.blade(leaf, [x * w, 0, z * h], [Math.cos(a), Math.sin(a), (j % 4) * 0.35 - 0.3], [0, 0, 1], w * 0.24, w * 0.03); } }
  else if (slug === 'trop-travellers') { post(trunk, 0, 0, 0, h * 0.55, w * 0.04); for (let k = 0; k < 13; k++) { const t = (k / 12 - 0.5) * 2.6; P.oval(leaf, [Math.sin(t) * w * 0.2, 0, h * 0.55 + Math.cos(t) * h * 0.14], [Math.sin(t) * w, 0, Math.cos(t) * h], [0, 1, 0], h * 0.34, w * 0.1); } }
  else if (slug === 'water-lotus') for (let k = 0; k < 9; k++) { const a = k * GOLD, q = Math.sqrt((k + 0.5) / 9) * w * 0.36, c = [Math.cos(a) * q, Math.sin(a) * q, h * (0.3 + (k % 4) * 0.2)]; P.tube(leaf, [[c[0], c[1], 0], c], [w * 0.008, w * 0.006], 4); pad(P, leaf, [c[0] - w * 0.13, c[1], c[2]], [1, 0, 0], [0, 1, 0], w * 0.26, w * 0.25, h * 0.01, 10); }
  else if (slug === 'cactus-column') { post(leaf, 0, 0, 0, h, w * 0.11, w * 0.08); for (const s of [-1, 1]) { P.tube(leaf, [[0, 0, h * 0.35], [s * w * 0.36, 0, h * 0.42], [s * w * 0.36, 0, h * (0.62 + s * 0.1)]], [w * 0.06, w * 0.07, w * 0.05], 8); } }
  else if (slug === 'cactus-barrel') ball(P, leaf, [0, 0, h * 0.5], w * 0.5, d * 0.5, h * 0.5, 0.03);
  else if (slug === 'cactus-cluster' || slug === 'alpine-cushion' || slug === 'bog-moss') heads(7, w * 0.42, h * 0.4, h * 0.55);
  else if (slug === 'cactus-paddle') for (let k = 0; k < 7; k++) { const a = k * GOLD; pad(P, leaf, [Math.cos(a) * w * 0.2 * (k / 7), Math.sin(a) * d * 0.2 * (k / 7), (k % 3) * h * 0.25], [Math.cos(a) * 0.4, Math.sin(a) * 0.4, 1], [-Math.sin(a), Math.cos(a), 0], h * 0.45, w * 0.32, w * 0.05, 10); }
  else if (slug === 'cactus-cholla') { post(trunk, 0, 0, 0, h * 0.5, w * 0.05); heads(8, w * 0.4, h * 0.68, h * 0.2); }
  else if (slug === 'desert-ocotillo') for (let k = 0; k < 12; k++) { const a = k * GOLD; P.tube(leaf, [[0, 0, 0], [Math.cos(a) * w * 0.48, Math.sin(a) * d * 0.48, h * (0.75 + (k % 3) * 0.12)]], [w * 0.014, w * 0.006], 5); }
  else if (slug === 'desert-yucca') { post(trunk, 0, 0, 0, h * 0.5, w * 0.08); blades(40, h * 0.5, w * 0.5, w * 0.05, -0.4, 1.4); post(leaf, 0, 0, h * 0.5, h, w * 0.03, w * 0.08); }
  else if (slug === 'tree-joshua') { post(trunk, 0, 0, 0, h * 0.45, w * 0.06); for (let k = 0; k < 5; k++) { const a = k * GOLD, e = [Math.cos(a) * w * 0.34, Math.sin(a) * d * 0.34, h * (0.68 + (k % 3) * 0.1)]; P.tube(trunk, [[0, 0, h * 0.42], e], [w * 0.045, w * 0.035], 6); ball(P, leaf, e, w * 0.14, d * 0.14, h * 0.1, 0.3); } }
  else if (slug === 'succulent-rosette' || slug === 'alpine-rosette') blades(34, h * 0.05, w * 0.5, w * 0.17, 0.15, 1.3);
  else if (slug === 'tree-bottle') { post(trunk, 0, 0, 0, h * 0.62, w * 0.16, w * 0.07, 12); heads(6, w * 0.38, h * 0.82, h * 0.12); }
  else if (slug === 'tree-umbrella') { post(trunk, 0, 0, 0, h * 0.75, w * 0.04, w * 0.025); heads(9, w * 0.4, h * 0.86, h * 0.1); }
  else if (slug === 'tree-krummholz') { P.tube(trunk, [[0, 0, 0], [w * 0.1, 0, h * 0.55], [w * 0.4, 0, h * 0.7]], [w * 0.05, w * 0.03, w * 0.01], 8); for (let k = 0; k < 4; k++) ball(P, leaf, [w * (0.05 + k * 0.13), 0, h * (0.62 + (k % 2) * 0.2)], w * 0.2, d * 0.22, h * 0.16, 0.25); }
  else if (slug === 'water-lily') for (let k = 0; k < 9; k++) { const a = k * GOLD, q = Math.sqrt((k + 0.5) / 9) * w * 0.38; pad(P, leaf, [Math.cos(a) * q - w * 0.11, Math.sin(a) * q, h * 0.2], [1, 0, 0], [0, 1, 0], w * 0.22, d * 0.22, h * 0.05, 10, 1); }
  else if (slug === 'water-reed' || slug === 'water-horsetail' || slug === 'bog-pitcher') for (let k = 0; k < 34; k++) { const a = k * GOLD, q = Math.sqrt((k + 0.5) / 34); P.blade(leaf, [0, 0, 0], [Math.cos(a) * q * w * 0.45, Math.sin(a) * q * d * 0.45, h * (1 - q * 0.35)], [Math.cos(a), Math.sin(a), 0.3], h * (1 - q * 0.2), w * 0.06, 0.3); }
  else if (slug === 'tree-swamp-cypress') { post(trunk, 0, 0, 0, h * 0.3, w * 0.09, w * 0.03); for (let k = 0; k < 4; k++) post(leaf, 0, 0, h * (0.2 + k * 0.18), h * (0.45 + k * 0.18), w * 0.48 * (1 - k * 0.2), w * 0.03, 10); }
  else if (slug === 'tree-mangrove') { for (let k = 0; k < 7; k++) { const a = k * 0.9; P.tube(trunk, [[0, 0, h * 0.3], [Math.cos(a) * w * 0.25, Math.sin(a) * d * 0.25, 0]], [w * 0.022, w * 0.012], 5); } post(trunk, 0, 0, h * 0.2, h * 0.55, w * 0.04); heads(7, w * 0.38, h * 0.76, h * 0.2); }
  else if (slug === 'tree-buttress') { post(trunk, 0, 0, 0, h * 0.75, w * 0.045, w * 0.025); heads(8, w * 0.38, h * 0.87, h * 0.11); }
  else if (slug === 'tree-banyan') { for (let k = 0; k < 6; k++) post(trunk, Math.cos(k) * w * 0.2 * (k / 6), Math.sin(k) * d * 0.2 * (k / 6), 0, h * 0.55, w * 0.02); heads(10, w * 0.4, h * 0.72, h * 0.24); }
  else if (slug === 'tree-fern' || slug === 'shrub-cycad') { post(trunk, 0, 0, 0, h * 0.7, w * 0.035); for (let k = 0; k < 14; k++) { const a = k * GOLD; P.blade(leaf, [0, 0, h * 0.7], [Math.cos(a), Math.sin(a), (k % 4) * 0.18 - 0.1], [0, 0, 1], w * 0.52, w * 0.14, 0.2); } P.blade(leaf, [0, 0, h * 0.7], [0, 0, 1], [1, 0, 0], h * 0.3, w * 0.08); }
  else if (slug === 'epi-hanging') { post(trunk, 0, 0, h * 0.95, h, w * 0.05); for (let k = 0; k < 24; k++) { const x = (k / 23 - 0.5) * w * 0.8; P.blade(leaf, [x, 0, h], [x * 0.05, Math.sin(k) * w * 0.1, -h * (0.5 + (k % 5) * 0.1)], [0, 1, 0], h * (0.5 + (k % 5) * 0.1), w * 0.06); } }
  else if (slug === 'epi-bromeliad' || slug === 'epi-orchid' || slug === 'epi-staghorn') { P.tube(trunk, [[-w * 0.4, 0, h * 0.12], [w * 0.4, 0, h * 0.12]], [h * 0.12, h * 0.1], 8); blades(22, h * 0.25, w * 0.45, w * 0.1, 0.1, 1.2); }
  else { for (let k = 0; k < 16; k++) { const a = k * GOLD, q = Math.sqrt((k + 0.5) / 16), at = [Math.cos(a) * q * w * 0.34, Math.sin(a) * q * d * 0.34, h * (0.9 - q * 0.35)]; P.tube(leaf, [[0, 0, 0], at], [w * 0.012, w * 0.008], 4); P.oval(leaf, at, [Math.cos(a), Math.sin(a), 0.5], [0, 0, 1], w * 0.3, w * 0.18); } }
}

/** Scale about the origin so the extent is exactly `size`, the lowest point on the ground. */
function fit(parts, [w, d, h]) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) for (let i = 0; i < p.positions.length; i += 3) for (let a = 0; a < 3; a++) {
    const v = a === 2 ? Math.max(0, p.positions[i + a]) : p.positions[i + a];
    if (v < min[a]) min[a] = v;
    if (v > max[a]) max[a] = v;
  }
  const k = [w / (max[0] - min[0] || 1), d / (max[1] - min[1] || 1), h / (max[2] || 1)];
  for (const p of parts) for (let i = 0; i < p.positions.length; i += 3) for (let a = 0; a < 3; a++) {
    const v = a === 2 ? Math.max(0, p.positions[i + a]) : p.positions[i + a];
    p.positions[i + a] = Math.round(v * k[a] * 10) / 10;
  }
}

/**
 * `look` (from plantLook) wears a species' colors: `leaf` recolors the foliage, `flower` recolors the flowers or, on a shape
 * that has none, scatters them over the crown; flower '-' takes them off. Without a look the kind's own colors are drawn.
 */
export function detailedPlant(slug, seed = 1, look = null) {
  const kind = DETAIL_KINDS.find((x) => x.slug === slug);
  if (!kind) return null;
  const P = new Plant((hash(slug) ^ Math.imul((seed | 0) + 1, 0x9e3779b1)) >>> 0);
  MAKE[slug](P);
  if (look) wear(P, slug, kind, look);
  const parts = [...P.parts.values()].filter((p) => p.indices.length);
  fit(parts, kind.size);
  return { slug, parts, size: kind.size.slice() };
}

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** A shade keeps its step from the kind's main color when that color is changed. */
const reshade = (own, base, wanted) => { const a = rgb(own), b = rgb(base), w = rgb(wanted); return '#' + w.map((v, i) => Math.max(0, Math.min(255, Math.round((v * (a[i] + 8)) / (b[i] + 8)))).toString(16).padStart(2, '0')).join(''); };

function wear(P, slug, kind, look) {
  const [leaf, flower] = [].concat(LOOK[slug]);
  if (look.leaf) for (const p of P.parts.values()) if (/^leaves/.test(p.name)) p.color = reshade(p.color, leaf, look.leaf);
  if (look.flower === '-') { for (const n of [...P.parts.keys()]) if (/^flowers/.test(n)) P.parts.delete(n); return; }
  if (!look.flower) return;
  const own = [...P.parts.values()].filter((p) => /^flowers/.test(p.name));
  if (own.length) { const base = flower || own[0].color; for (const p of own) p.color = reshade(p.color, base, look.flower); return; }
  // flowers scattered over a shape that has none: at leaf stems in the upper, outer foliage
  const at = [];
  for (const p of P.parts.values()) if (/^leaves/.test(p.name)) for (let i = 0; i + 2 < p.indices.length; i += 60) { const j = p.indices[i] * 3; at.push([p.positions[j], p.positions[j + 1], p.positions[j + 2]]); }
  const [w, , h] = kind.size;
  at.sort((a, b) => (Math.hypot(b[0], b[1]) / w + b[2] / h) - (Math.hypot(a[0], a[1]) / w + a[2] / h));
  const f = flowerPair(P, look.flower), r = Math.max(12, Math.min(90, Math.max(w, h) * 0.011)), n = Math.min(520, at.length);
  for (let i = 0; i < n; i++) {
    const q = at[Math.floor(P.R() ** 1.6 * at.length)], out = norm([q[0], q[1], h * 0.25]);
    for (let k = 0; k < 3; k++) bloom(P, f(), add(q, [P.rand(-r, r) + out[0] * r, P.rand(-r, r) + out[1] * r, P.rand(-r, r)]), add(out, [P.rand(-0.5, 0.5), P.rand(-0.5, 0.5), P.rand(0, 0.8)]), r, 5, 0.2);
  }
}

// ---- the light stand-ins a model keeps ----
/** A lumpy ball (an icosphere split once: 80 triangles). */
function ball(P, part, c, rx, ry, rz, bump = 0.12) {
  const t = (1 + Math.sqrt(5)) / 2;
  const V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm);
  const mids = new Map(), mid = (a, b) => { const k = Math.min(a, b) + '|' + Math.max(a, b); if (!mids.has(k)) { V.push(norm(mix(V[a], V[b], 0.5))); mids.set(k, V.length - 1); } return mids.get(k); };
  const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]
    .flatMap(([a, b, d]) => { const ab = mid(a, b), bd = mid(b, d), da = mid(d, a); return [[a, ab, da], [b, bd, ab], [d, da, bd], [ab, bd, da]]; });
  const base = part.positions.length / 3;
  for (const q of V) { const k = 1 + P.rand(-bump, bump); P.v(part, [c[0] + q[0] * rx * k, c[1] + q[1] * ry * k, c[2] + q[2] * rz * k]); }
  for (const [a, b, d] of F) part.indices.push(base + a, base + b, base + d);
}

/** The foliage color and the flower color of each kind (the light stand-in wears them too). */
const LOOK = {
  'tree-round': '#557d35', 'tree-ornamental': ['#62863c', '#f1d3da'], 'tree-spreading': '#4a702d', 'tree-upright': '#4c7a33', 'tree-birch': '#7d9c3f', 'tree-spruce': '#2e5540', 'tree-pine': '#43663a',
  'tree-columnar': '#3f6a33', 'tree-palm': '#4d7a30', 'tree-weeping': '#8aa648', 'tree-multistem': '#6a8c3d', 'shrub-mounded': '#4f7837', 'shrub-boxwood': '#3f6b30', 'shrub-upright': '#54803a',
  'shrub-redleaf': '#7a2f35', 'shrub-spreading': '#557f38', 'shrub-hedge': '#44702f', 'shrub-hedge-conifer': '#3a6540', 'shrub-hydrangea': ['#4d7a37', '#e8ead9'], 'shrub-azalea': ['#416b32', '#d2547f'],
  'shrub-lavender': ['#8a9c80', '#7a5fae'], 'shrub-juniper': '#4c735a', 'shrub-conifer-cone': '#44714a', 'shrub-grass-fountain': ['#8aa24c', '#cbb489'], 'shrub-grass-upright': ['#789446', '#c9a86a'],
  'shrub-fern': '#4f8a38', 'shrub-agave': '#6f9484',
  'tree-fan-palm': '#587f3a',
  'tree-cedar': '#46685a',
  'tree-stone-pine': '#4c6e38',
  'tree-olive': '#8a9a76',
  'shrub-rose': ['#4a7536', '#d9647f'],
  'shrub-panicle': ['#557f3c', '#9a7cc4'],
  'shrub-camellia': ['#2f5a2e', '#d2546e'],
  'shrub-berry': ['#3f6a32', '#d8561f'],
  'shrub-broom': ['#6f8f45', '#e8c22e'],
  'shrub-aloe': ['#6f9470', '#d9532a'],
  'shrub-fan-palm': '#7a9472',
  'shrub-bamboo': '#6f9a38',
  'grass-blue': ['#7f9ea0', '#c9bb8a'],
  'grass-sedge': '#6f8a38',
  'grass-silver': ['#79934a', '#d8ccb4'],
  'grass-airy': ['#789048', '#b79a7a'],
  'grass-rush': ['#47703a', '#8a6a3a'],
  'grass-cascade': '#a3ae46',
  'turf-lawn': '#5f8f36',
  'per-spike': ['#557d36', '#8a62b8'],
  'per-daisy': ['#4f7a36', '#a9559a'],
  'per-umbel': ['#6b8248', '#e8c22e'],
  'per-globe': ['#3f6b34', '#6a78c4'],
  'per-mound': ['#6f9446', '#c4c650'],
  'per-hosta': ['#5f8a5a', '#c9bde0'],
  'per-peony': ['#3f6a34', '#e28aa6'],
  'per-iris': ['#5f8a5e', '#6a62b8'],
  'per-lily': ['#4f8036', '#e0782a'],
  'per-flax': '#6f7a48',
  'per-airy': ['#557038', '#9a68b0'],
  'per-poker': ['#5f8440', '#e8782a'],
  'per-plume': ['#4a7234', '#d9708f'],
  'per-paradise': ['#4c7a54', '#e8862a'],
  'cover-mat': '#4a7a32',
  'cover-mat-flower': ['#4f7a36', '#c96aa8'],
  'cover-silver': '#a8b4a4',
  'cover-sedum': ['#8aa050', '#e8d850'],
  'cover-tuft': ['#2f5a30', '#9a86c4'],
  'cover-rosette': '#3f6a34',
  'cover-conifer': '#5a7e72',
  'climber-leaf': '#2f5f2c',
  'climber-lobed': '#5a8a32',
  'climber-star': ['#3f6b32', '#f2f0e6'],
  'climber-trumpet': ['#47742f', '#e0642a'],
  'climber-raceme': ['#6a8f3c', '#9a82cc'],
  'climber-bract': ['#4a7030', '#c0308a'],
  'cactus-column': ['#5a7a4a', '#f2f0e6'],
  'cactus-barrel': ['#5c7c44', '#e8c22e'],
  'cactus-cluster': ['#567646', '#de5f8f'],
  'cactus-paddle': ['#638a58', '#e8c22e'],
  'cactus-cholla': ['#77905a', '#c86a9a'],
  'desert-ocotillo': ['#5f8040', '#d0402a'],
  'desert-yucca': ['#66804e', '#efe9cc'],
  'tree-joshua': ['#6c8048', '#e8dfb4'],
  'succulent-rosette': ['#7fa08a', '#de7f9f'],
  'tree-bottle': ['#5c8040', '#f2f0e6'],
  'tree-paloverde': ['#87a052', '#e8c22e'],
  'tree-umbrella': ['#67803e', '#e8dfb4'],
  'tree-krummholz': '#3f5e40',
  'alpine-cushion': ['#77994a', '#de7f9f'],
  'alpine-rosette': ['#7f9a86', '#f2f0e6'],
  'tree-swamp-cypress': '#6c8c3c',
  'tree-mangrove': ['#44702f', '#f2f0e6'],
  'water-lily': ['#3f7040', '#f2f0e6'],
  'water-reed': ['#6a8a3c', '#7a5030'],
  'bog-pitcher': ['#7a9a44', '#a83a34'],
  'bog-moss': '#8aa23c',
  'water-horsetail': '#4f7a3e',
  'tree-buttress': ['#3f6c30', '#e8dfb4'],
  'tree-banyan': '#315a2a',
  'tree-fern': '#4f8432',
  'shrub-cycad': '#355e2e',
  'trop-banana': ['#62963a', '#a8406a'],
  'trop-heliconia': ['#4c7e34', '#d03a28'],
  'trop-bigleaf': ['#3a6c32', '#e8dfb4'],
  'epi-bromeliad': ['#4c7c38', '#d03a3a'],
  'epi-orchid': ['#46703a', '#c89ad0'],
  'epi-staghorn': '#7a9a6a',
  'epi-hanging': '#9aab92',
  'succulent-pencil': '#8aa83c',
  'succulent-candelabra': ['#4a6a3a', '#d8c838'],
  'cactus-organ': ['#5c7c50', '#e8b0c0'],
  'cactus-single': ['#6a8660', '#de7f9f'],
  'tree-boojum': ['#74904a', '#e8dfb4'],
  'per-leafy': ['#4f7a34', '#6a68bc'],
  'climber-pitcher': ['#6f983a', '#b0523a'],
  'tree-papaya': ['#4f8a34', '#e8dfb4'],
  'water-papyrus': ['#6a9238', '#b8a060'],
  'tree-pandanus': ['#5f8038', '#e8dfb4'],
  'bog-flytrap': ['#7a9e3c', '#f2f0e6'],
  'bog-sundew': ['#8a9a3c', '#f2f0e6'],
  'trop-travellers': ['#4f8434', '#f2f0e6'],
  'water-lotus': ['#4f7f5a', '#de7f9f'],
  'desert-welwitschia': '#6f7f4a',
};

const HABITAT = new Set(['cactus-column', 'cactus-barrel', 'cactus-cluster', 'cactus-paddle', 'cactus-cholla', 'desert-ocotillo', 'desert-yucca', 'tree-joshua', 'succulent-rosette', 'tree-bottle', 'tree-paloverde', 'tree-umbrella', 'tree-krummholz', 'alpine-cushion', 'alpine-rosette', 'tree-swamp-cypress', 'tree-mangrove', 'water-lily', 'water-reed', 'bog-pitcher', 'bog-moss', 'water-horsetail', 'tree-buttress', 'tree-banyan', 'tree-fern', 'shrub-cycad', 'trop-banana', 'trop-heliconia', 'trop-bigleaf', 'epi-bromeliad', 'epi-orchid', 'epi-staghorn', 'epi-hanging', 'succulent-pencil', 'succulent-candelabra', 'cactus-organ', 'cactus-single', 'tree-boojum', 'per-leafy', 'climber-pitcher', 'tree-papaya', 'water-papyrus', 'tree-pandanus', 'bog-flytrap', 'bog-sundew', 'trop-travellers', 'water-lotus', 'desert-welwitschia']);

export function lightPlant(slug) {
  const i = KINDS.findIndex((x) => x[0] === slug);
  if (i < 0) return null;
  const [, cat, form, [w, d, h], name] = KINDS[i], P = new Plant(hash(slug));
  const [leaf, flower] = [].concat(LOOK[slug]);
  const trunk = cat === 'tree' ? P.part('trunk', slug === 'tree-birch' ? '#d8d3c6' : '#6b5240') : null, crownPart = P.part('leaves', leaf);
  const cone = (z0, z1, r, seg = 12) => { const pts = [[0, 0, z0], [0, 0, z1]]; P.tube(crownPart, pts, [r, r * 0.06], seg); };
  if (HABITAT.has(slug)) habitatLight(P, slug, crownPart, trunk || P.part('trunk', '#7a6248'), [w, d, h]);
  else if (slug === 'tree-palm') {
    P.tube(trunk, [[0, 0, 0], [0, 0, h * 0.4], [0, 0, h * 0.78]], [h * 0.028, h * 0.02, h * 0.018], 8);
    for (let k = 0; k < 9; k++) { const a = (k / 9) * 6.2832; P.blade(crownPart, [0, 0, h * 0.8], [Math.cos(a), Math.sin(a), 0.1], [0, 0, 1], w * 0.52, w * 0.16, 0.2); }
    P.blade(crownPart, [0, 0, h * 0.78], [0, 0, 1], [1, 0, 0], h * 0.22, w * 0.12);
  } else if (form === 'conifer' && cat === 'tree') {
    P.tube(trunk, [[0, 0, 0], [0, 0, h * 0.25]], [h * 0.028, h * 0.022], 8);
    for (let k = 0; k < 4; k++) cone(h * (0.14 + k * 0.18), h * (0.14 + k * 0.18) + h * 0.32, (w / 2) * (1 - k * 0.2));
  } else if (cat === 'climber') {
    P.tube(P.part('trunk', '#8a6a4a'), [[0, d * 0.3, 0], [0, d * 0.3, h]], [30, 30], 6);
    for (let k = 0; k < 12; k++) ball(P, crownPart, [((k % 3) - 1) * w * 0.3, 0, h * (0.14 + Math.floor(k / 3) * 0.24)], w * 0.2, d * 0.45, h * 0.14, 0.2);
  } else if (form === 'turf') {
    for (const [a, b, c] of [[[-1, -1], [1, -1], [1, 1]], [[-1, -1], [1, 1], [-1, 1]]]) crownPart.indices.push(...[a, b, c].map((q) => P.v(crownPart, [(q[0] * w) / 2, (q[1] * d) / 2, h])));
  } else if (cat === 'tree') {
    P.tube(trunk, [[0, 0, 0], [0, 0, h * 0.2], [0, 0, h * 0.45]], [w * 0.04, w * 0.028, w * 0.022], 8);
    const low = form === 'columnar' ? h * 0.08 : h * 0.3, cz = (h + low) / 2, rz = (h - low) / 2;
    ball(P, crownPart, [0, 0, cz], w * 0.42, d * 0.42, rz * 0.96);
    for (let k = 0; k < 4; k++) { const a = k * 1.5708 + 0.4; ball(P, crownPart, [Math.cos(a) * w * 0.27, Math.sin(a) * d * 0.27, cz + P.rand(-0.3, 0.25) * rz], w * 0.23, d * 0.23, rz * 0.45, 0.16); }
  } else if (slug === 'shrub-hedge' || slug === 'shrub-hedge-conifer') {
    for (let k = 0; k < 5; k++) ball(P, crownPart, [-w / 2 + (k + 0.5) * (w / 5), 0, h * 0.5], w * 0.125, d * 0.52, h * 0.52, 0.06);
  } else if (slug === 'shrub-conifer-cone') cone(0, h, w / 2);
  else if (form === 'grass') {
    for (let k = 0; k < 40; k++) { const a = k * GOLD, lean = 0.15 + (k / 40) * 0.75; P.blade(crownPart, [0, 0, 0], [Math.cos(a) * w * 0.5 * lean, Math.sin(a) * d * 0.5 * lean, h * (0.95 - lean * 0.35)], [Math.cos(a), Math.sin(a), 0.3], h * (0.95 - lean * 0.2), w * 0.05, 0.3); }
  } else if (form === 'mat' || slug === 'cover-sedum' || slug === 'cover-conifer') {
    for (let k = 0; k < 6; k++) ball(P, crownPart, [Math.cos(k * GOLD) * w * 0.28 * Math.sqrt(k / 5), Math.sin(k * GOLD) * d * 0.28 * Math.sqrt(k / 5), h * 0.3], w * 0.24, d * 0.24, h * 0.55, 0.15);
  } else if (form === 'fern' || form === 'succulent') {
    for (let k = 0; k < 18; k++) { const a = k * GOLD, el = 0.25 + (k / 18) * 1.1; P.blade(crownPart, [0, 0, h * 0.08], [Math.cos(a) * Math.cos(el), Math.sin(a) * Math.cos(el), Math.sin(el)], [0, 0, 1], w * 0.52 * (1 - k / 45), w * 0.13, 0.25); }
  } else {
    ball(P, crownPart, [0, 0, h * 0.45], w * 0.46, d * 0.46, h * 0.52);
    for (let k = 0; k < 3; k++) { const a = k * 2.1; ball(P, crownPart, [Math.cos(a) * w * 0.24, Math.sin(a) * d * 0.24, h * 0.36], w * 0.27, d * 0.27, h * 0.36, 0.15); }
  }
  if (flower) {
    const f = P.part('flowers', flower);
    for (let k = 0; k < 14; k++) { const z = 1 - (k / 14) * 0.9, a = k * GOLD, s = Math.sqrt(1 - z * z); P.nub(f, [Math.cos(a) * s * w * 0.45, Math.sin(a) * s * d * 0.45, h * (cat === 'tree' ? 0.68 + z * 0.3 : 0.5 + z * 0.47)], w * 0.055, w * 0.04); }
  }
  const parts = [...P.parts.values()].filter((p) => p.indices.length);
  fit(parts, [w, d, h]);
  const ring = [];
  for (let k = 0; k < 14; k++) { const a = (k / 14) * 6.2832, q = 0.9 + 0.1 * P.R(); ring.push([Math.round((w / 2) * q * Math.cos(a)), Math.round((d / 2) * q * Math.sin(a))]); }
  const plan = { layers: [{ name: 'PLANTING', color: 3 }], entities: [{ type: 'poly', layer: 'PLANTING', color: null, pts: ring, closed: true }] };
  return { slug, name, cat: 'site/landscape', description: `${name} about ${(h / 1000).toFixed(1)} m tall and ${(w / 1000).toFixed(1)} m across.`, parts, plan, size: [w, d, h] };
}

// ---- which plant stands for what: our own table of habit and color by genus and species (general horticultural knowledge) ----
/** Color words of the table. Leaves: mid, dark, light, yellow-green, blue, silver, red-purple, olive, golden. */
const LEAF_COLOR = { mid: '#4f7a34', dark: '#2f5a2c', light: '#72993f', lime: '#93a83a', blue: '#62887e', silver: '#97a890', red: '#7a2f35', olive: '#6f7f4a', gold: '#a8a63a' };
const FLOWER_COLOR = { white: '#f2f0e6', cream: '#e8dfb4', yellow: '#e8c22e', orange: '#e0782a', red: '#c2352f', pink: '#de7f9f', magenta: '#b83a80', purple: '#7d4fa8', violet: '#6a68bc', blue: '#4f78c4', lilac: '#a98fcb', green: '#b6c46a', brown: '#8a6a3a', straw: '#cbb489', gold: '#d9a83a' };

// "genus[ species]: kind, leaf, flower" — kind without the "tree-/shrub-/..." prefix spelled out; an empty kind follows the form; an empty flower = none shown.
const TABLE = `
acer:,mid,; acer rubrum:tree-upright,mid,; acer saccharum:tree-round,light,; acer palmatum:tree-multistem,red,; acer pseudoplatanus:tree-round,dark,; acer platanoides:tree-round,mid,
aesculus:tree-round,mid,white; aesculus carnea:tree-round,dark,pink
alnus:tree-upright,dark,
amelanchier:tree-multistem,light,white
arbutus:tree-ornamental,dark,white; arbutus andrachnoides:tree-multistem,dark,white
betula:tree-birch,light,; betula nigra:tree-multistem,light,
brachychiton:tree-round,light,cream
carpinus:tree-upright,mid,
castanea:tree-round,mid,cream
catalpa:tree-round,lime,white
cedrus:tree-cedar,blue,; cedrus deodara:tree-cedar,olive,; cedrus libani:tree-cedar,dark,
celtis:tree-round,mid,
ceratonia:tree-spreading,dark,
cercidiphyllum:tree-upright,light,
cercis:tree-multistem,light,magenta
citrus:tree-ornamental,dark,white
cornus florida:tree-ornamental,mid,white; cornus kousa:tree-multistem,mid,white; cornus mas:tree-multistem,mid,yellow
corylus colurna:tree-upright,mid,
crataegus:tree-ornamental,mid,white; crataegus laevigata:tree-ornamental,mid,pink
cryptomeria:tree-spruce,mid,
cupressus sempervirens:tree-columnar,dark,; cupressus arizonica:tree-spruce,blue,; cupressus macrocarpa:tree-cedar,mid,
davidia:tree-round,mid,white
eriobotrya:tree-ornamental,dark,cream
fagus:tree-round,mid,
ficus carica:tree-multistem,mid,
fraxinus:tree-round,light,; fraxinus ornus:tree-round,light,cream
ginkgo:tree-upright,lime,
gleditsia:tree-spreading,lime,
jacaranda:tree-spreading,light,violet
juglans:tree-spreading,mid,
koelreuteria:tree-round,light,yellow
lagerstroemia:tree-multistem,mid,pink
laurus:tree-upright,dark,
ligustrum lucidum:tree-round,dark,cream
liquidambar:tree-upright,mid,
liriodendron:tree-upright,light,
magnolia grandiflora:tree-upright,dark,white; magnolia soulangeana:tree-multistem,mid,pink
malus:tree-ornamental,mid,white; malus purpurea:tree-ornamental,red,magenta
melia:tree-round,light,lilac
metasequoia:tree-spruce,light,
morus:tree-round,mid,
nyssa:tree-upright,mid,
olea:tree-olive,silver,
ostrya:tree-round,mid,
parrotia:tree-multistem,mid,
paulownia:tree-spreading,light,lilac
phoenix:tree-palm,olive,; phoenix dactylifera:tree-palm,silver,
washingtonia:tree-fan-palm,mid,
trachycarpus:tree-fan-palm,dark,
pinus:tree-pine,mid,; pinus pinea:tree-stone-pine,mid,; pinus halepensis:tree-pine,light,; pinus sylvestris:tree-pine,blue,; pinus nigra:tree-pine,dark,; pinus strobus:tree-pine,blue,
picea:tree-spruce,dark,; picea pungens:tree-spruce,blue,
abies:tree-spruce,dark,
taxodium:tree-spruce,light,
sequoiadendron:tree-spruce,blue,
thuja plicata:tree-spruce,mid,
chamaecyparis:tree-spruce,blue,
juniperus virginiana:tree-spruce,olive,
ilex aquifolium:tree-upright,dark,
platanus:tree-spreading,light,
populus:tree-upright,light,; populus alba:tree-round,silver,; populus nigra:tree-spreading,mid,; populus nigra italica:tree-columnar,mid,
prunus avium:tree-round,mid,white; prunus cerasifera:tree-ornamental,red,pink; prunus dulcis:tree-ornamental,light,pink; prunus serrulata:tree-ornamental,mid,pink; prunus padus:tree-round,mid,white; prunus lusitanica:tree-round,dark,cream
pyrus:tree-upright,mid,white
quercus:tree-spreading,mid,; quercus ilex:tree-round,dark,; quercus suber:tree-spreading,olive,; quercus petraea:tree-round,mid,; quercus palustris:tree-upright,light,; quercus faginea:tree-round,olive,
robinia:tree-spreading,light,white
salix alba:tree-round,silver,; salix babylonica:tree-weeping,light,
styphnolobium:tree-round,mid,cream
schinus:tree-weeping,olive,
sorbus aucuparia:tree-upright,mid,white; sorbus aria:tree-round,silver,white; sorbus domestica:tree-round,mid,white
tilia:tree-round,mid,cream; tilia tomentosa:tree-round,silver,
tipuana:tree-spreading,light,yellow
ulmus:tree-round,mid,
zelkova:tree-spreading,mid,
pistacia chinensis:tree-round,mid,
albizia:tree-spreading,light,pink
gymnocladus:tree-spreading,mid,
cladrastis:tree-round,light,white
tamarix:tree-multistem,silver,pink
laburnum:tree-ornamental,mid,yellow
pinus mugo:shrub-mounded,dark,; quercus coccifera:shrub-mounded,dark,
abelia:shrub-mounded,mid,white
berberis:shrub-mounded,red,yellow
buddleja:shrub-panicle,olive,purple
callistemon:shrub-panicle,olive,red
callicarpa:shrub-berry,light,purple
camellia:shrub-camellia,dark,red; camellia sasanqua:shrub-camellia,dark,pink
ceanothus:shrub-panicle,dark,blue
choisya:shrub-camellia,light,white
cistus:shrub-azalea,olive,white; cistus albidus:shrub-azalea,silver,pink; cistus purpureus:shrub-azalea,olive,magenta
cornus alba:shrub-upright,mid,white; cornus sanguinea:shrub-upright,mid,white
corylus avellana:shrub-upright,light,
cotinus:shrub-redleaf,red,pink
cotoneaster franchetii:shrub-spreading,olive,; cotoneaster lacteus:shrub-hedge,dark,; cotoneaster dammeri:cover-mat,dark,; cotoneaster horizontalis:shrub-spreading,dark,
cytisus:shrub-broom,olive,yellow
spartium:shrub-broom,blue,yellow
daphne:shrub-azalea,dark,pink
erica arborea:shrub-upright,mid,white; erica carnea:cover-mat-flower,dark,magenta
escallonia:shrub-azalea,dark,red
euonymus japonicus:shrub-upright,dark,; euonymus alatus:shrub-mounded,light,; euonymus europaeus:shrub-berry,mid,magenta; euonymus fortunei:cover-mat,mid,
fatsia:shrub-camellia,dark,cream
forsythia:shrub-broom,light,yellow
hibiscus:shrub-camellia,mid,lilac
hydrangea macrophylla:shrub-hydrangea,mid,blue; hydrangea paniculata:shrub-panicle,mid,cream; hydrangea quercifolia:shrub-hydrangea,mid,white; hydrangea anomala:climber-star,mid,white
ilex crenata:shrub-boxwood,dark,
lavandula:shrub-lavender,silver,purple; lavandula stoechas:shrub-lavender,silver,violet
mahonia:shrub-berry,dark,yellow
myrtus:shrub-camellia,dark,white
nandina:shrub-berry,light,red
nerium:shrub-camellia,olive,pink
osmanthus:shrub-camellia,dark,white
philadelphus:shrub-rose,light,white
phillyrea:shrub-mounded,dark,
phlomis fruticosa:shrub-azalea,silver,yellow; phlomis russeliana:per-umbel,olive,yellow
pittosporum tobira:shrub-camellia,dark,cream; pittosporum tenuifolium:shrub-upright,light,
pyracantha:shrub-berry,dark,orange
rhamnus:shrub-mounded,dark,
rhododendron:shrub-camellia,dark,lilac
ribes:shrub-azalea,mid,pink
rosa rugosa:shrub-rose,mid,magenta; rosa canina:shrub-rose,mid,pink; rosa banksiae:climber-star,light,yellow
salvia rosmarinus:shrub-lavender,olive,blue
ruscus:shrub-berry,dark,red
salvia officinalis:per-mound,silver,violet; salvia greggii:shrub-azalea,mid,red; salvia microphylla:shrub-azalea,mid,red; salvia yangii:shrub-lavender,silver,violet; salvia nemorosa:per-spike,mid,purple; salvia leucantha:per-spike,olive,purple
santolina:shrub-lavender,silver,yellow
sambucus:shrub-panicle,mid,cream
skimmia:shrub-hydrangea,dark,red
spiraea japonica:shrub-azalea,light,pink; spiraea vanhouttei:shrub-azalea,mid,white
syringa:shrub-panicle,mid,lilac
teucrium fruticans:shrub-azalea,silver,blue; teucrium chamaedrys:cover-mat-flower,dark,magenta
viburnum tinus:shrub-camellia,dark,white; viburnum opulus:shrub-hydrangea,light,white; viburnum lantana:shrub-hydrangea,olive,cream; viburnum plicatum:shrub-hydrangea,mid,white; viburnum davidii:shrub-mounded,dark,white
weigela:shrub-rose,mid,pink
westringia:shrub-azalea,silver,white
polygala:shrub-azalea,light,magenta
coronilla:shrub-azalea,blue,yellow
grevillea:shrub-azalea,dark,red
atriplex:shrub-mounded,silver,
dodonaea:shrub-upright,lime,
leptospermum:shrub-rose,olive,pink
juniperus communis:shrub-conifer-cone,blue,; juniperus chinensis:shrub-juniper,mid,; juniperus horizontalis:cover-conifer,blue,
sarcococca:shrub-mounded,dark,white
pieris:shrub-panicle,dark,white
kalmia:shrub-camellia,dark,pink
aucuba:shrub-mounded,lime,
hamamelis:shrub-broom,mid,orange
chaenomeles:shrub-rose,mid,red
kerria:shrub-broom,light,yellow
deutzia:shrub-rose,mid,white
dasiphora:shrub-azalea,olive,yellow
caryopteris:shrub-lavender,silver,blue
helichrysum:shrub-lavender,silver,yellow
artemisia:shrub-mounded,silver,
bupleurum:shrub-azalea,blue,yellow
vitex:shrub-panicle,olive,violet
punica:shrub-rose,light,red
acca:shrub-camellia,olive,red
pistacia lentiscus:shrub-mounded,dark,; pistacia terebinthus:shrub-berry,mid,red
chamaerops:shrub-fan-palm,silver,
hebe:shrub-azalea,dark,violet
abutilon:shrub-rose,mid,orange
ceratostigma willmottianum:shrub-azalea,mid,blue; ceratostigma plumbaginoides:cover-mat-flower,mid,blue
thymus vulgaris:per-mound,olive,lilac; thymus serpyllum:cover-mat-flower,mid,magenta; thymus pseudolanuginosus:cover-silver,silver,
aloe:shrub-aloe,blue,orange
elaeagnus:shrub-hedge,silver,
ligustrum ovalifolium:shrub-hedge,mid,; ligustrum vulgare:shrub-hedge,dark,
lonicera nitida:shrub-hedge,dark,; lonicera periclymenum:climber-trumpet,mid,cream; lonicera japonica:climber-trumpet,mid,cream
photinia:shrub-hedge,red,
prunus laurocerasus:shrub-hedge,dark,
taxus:shrub-hedge-conifer,dark,
thuja occidentalis:shrub-hedge-conifer,mid,
cuprocyparis:shrub-hedge-conifer,olive,
buxus:shrub-hedge,mid,
griselinia:shrub-hedge,light,
campanula:cover-mat-flower,mid,violet
erigeron:cover-mat-flower,light,white
geranium macrorrhizum:per-mound,light,pink; geranium sanguineum:per-mound,dark,magenta
stachys:cover-silver,silver,
armeria:cover-tuft,dark,pink
euphorbia myrsinites:cover-sedum,blue,yellow; euphorbia characias:per-umbel,blue,green; euphorbia amygdaloides:per-umbel,dark,green
osteospermum:cover-mat-flower,mid,lilac
gazania:cover-mat-flower,olive,orange
ajuga:cover-mat-flower,red,blue
arctostaphylos:cover-mat,dark,
calluna:cover-mat-flower,olive,magenta
cerastium:cover-silver,silver,
convolvulus:cover-mat-flower,olive,violet
hypericum:cover-mat-flower,mid,yellow
lamium:cover-mat-flower,silver,magenta
liriope:cover-tuft,dark,purple
lysimachia:cover-mat,gold,
ophiopogon:cover-tuft,dark,
pachysandra:cover-rosette,mid,
phlox subulata:cover-mat-flower,mid,magenta; phlox paniculata:per-umbel,mid,pink
sagina:cover-mat,light,
vinca:cover-mat-flower,dark,violet
waldsteinia:cover-mat-flower,mid,yellow
dichondra:cover-mat,light,
frankenia:cover-mat-flower,olive,pink
delosperma:cover-mat-flower,light,magenta
fragaria:cover-mat-flower,mid,white
galium:cover-mat-flower,light,white
epimedium:cover-rosette,light,
asarum:cover-rosette,dark,
sedum:cover-sedum,olive,white
phedimus:cover-sedum,mid,pink
achillea tomentosa:cover-mat-flower,silver,yellow; achillea millefolium:per-umbel,olive,cream
dymondia:cover-silver,silver,
trifolium:cover-mat-flower,mid,white
calamagrostis:shrub-grass-upright,mid,straw
carex testacea:grass-sedge,gold,; carex morrowii:grass-sedge,dark,; carex pendula:grass-sedge,mid,
festuca glauca:grass-blue,blue,straw
helictotrichon:grass-blue,blue,straw
miscanthus:grass-silver,mid,straw
molinia:grass-airy,light,brown
nassella:grass-cascade,light,
panicum:grass-airy,blue,brown
cenchrus:shrub-grass-fountain,mid,straw
celtica:grass-silver,olive,yellow
sesleria:grass-blue,lime,straw
deschampsia:grass-airy,dark,straw
hakonechloa:grass-cascade,gold,
briza:grass-airy,light,green
lomandra:grass-sedge,olive,
schizachyrium:shrub-grass-upright,blue,brown
sporobolus:grass-airy,light,straw
bouteloua:grass-blue,olive,brown
chasmanthium:grass-airy,light,straw
ampelodesmos:grass-silver,olive,straw
luzula:grass-sedge,mid,
juncus:grass-rush,dark,brown
festuca arundinacea:turf-lawn,dark,; festuca rubra:turf-lawn,mid,
lolium:turf-lawn,mid,
poa:turf-lawn,dark,
cynodon:turf-lawn,olive,
zoysia:turf-lawn,light,
paspalum:turf-lawn,blue,
agapanthus:per-globe,dark,blue
alchemilla:per-mound,light,green
anemone:per-daisy,mid,pink
symphyotrichum:per-daisy,mid,violet
astilbe:per-plume,dark,pink
bergenia:cover-rosette,dark,magenta
brunnera:per-mound,silver,blue
centranthus:per-umbel,blue,red
coreopsis:per-daisy,light,yellow
digitalis:per-spike,mid,pink
echinacea:per-daisy,mid,magenta
echinops:per-globe,olive,blue
eryngium:per-globe,blue,violet
oenothera:per-airy,olive,white
helleborus:per-mound,dark,cream
hemerocallis:per-lily,light,orange
heuchera:per-airy,red,pink
hosta:per-hosta,blue,lilac
iris germanica:per-iris,blue,violet; iris sibirica:per-iris,mid,blue; iris pseudacorus:per-iris,mid,yellow
kniphofia:per-poker,mid,orange
leucanthemum:per-daisy,dark,white
liatris:per-spike,mid,purple
lupinus:per-spike,mid,violet
nepeta:per-spike,silver,violet
paeonia:per-peony,dark,pink
penstemon:per-spike,mid,white
rudbeckia:per-daisy,mid,yellow
hylotelephium:per-umbel,blue,pink
verbena:per-airy,mid,purple
veronica:per-spike,mid,blue
acanthus:per-spike,dark,lilac
aquilegia:per-airy,blue,violet
asclepias:per-umbel,mid,orange
baptisia:per-spike,blue,blue
canna:per-paradise,light,red
clivia:per-lily,dark,orange
dietes:per-iris,dark,white
gaillardia:per-daisy,olive,red
monarda:per-umbel,mid,red
origanum:per-mound,mid,pink
strelitzia:per-paradise,blue,orange
polystichum:shrub-fern,mid,
dryopteris:shrub-fern,dark,
athyrium:shrub-fern,light,
matteuccia:shrub-fern,light,
osmunda:shrub-fern,lime,
lythrum:per-spike,mid,magenta
filipendula:per-plume,mid,cream
caltha:per-mound,dark,yellow
phormium:per-flax,olive,
limonium:per-umbel,dark,violet
bougainvillea:climber-bract,mid,magenta
campsis:climber-trumpet,light,orange
clematis armandii:climber-star,dark,white; clematis montana:climber-star,mid,pink; clematis vitalba:climber-star,mid,cream
hedera:climber-leaf,dark,
jasminum officinale:climber-star,mid,white; jasminum polyanthum:climber-star,dark,pink
parthenocissus quinquefolia:climber-lobed,mid,; parthenocissus tricuspidata:climber-leaf,light,
passiflora:climber-star,dark,lilac
solanum:climber-star,mid,white
trachelospermum:climber-star,dark,white
vitis:climber-lobed,light,
wisteria:climber-raceme,light,lilac; wisteria floribunda:climber-raceme,light,violet
plumbago:climber-star,light,blue
podranea:climber-trumpet,mid,pink
pandorea:climber-trumpet,dark,white
akebia:climber-raceme,mid,purple
humulus:climber-lobed,lime,
ficus pumila:climber-leaf,mid,
mandevilla:climber-trumpet,dark,white
lathyrus:climber-star,blue,magenta
`;

// the habitat plants (desert, rainforest, mountain, swamp, xeriscape): one row per species
const HABITAT_TABLE = `
carnegiea gigantea:cactus-column,olive,white
pachycereus pringlei:cactus-column,olive,white
stenocereus thurberi:cactus-organ,olive,pink
stenocereus gummosus:cactus-organ,olive,white
pachycereus schottii:cactus-organ,olive,pink
cephalocereus senilis:cactus-single,silver,
cereus repandus:cactus-column,blue,white
cereus hildmannianus:cactus-column,blue,white
leucostele terscheckii:cactus-column,olive,white
myrtillocactus geometrizans:cactus-column,blue,cream
borzicactus strausii:cactus-organ,silver,red
oreocereus celsianus:cactus-organ,silver,pink
pilosocereus leucocephalus:cactus-column,blue,pink
cephalocereus polylophus:cactus-single,olive,red
espostoa lanata:cactus-column,silver,white
ferocactus wislizeni:cactus-barrel,olive,orange
ferocactus cylindraceus:cactus-barrel,olive,yellow
ferocactus emoryi:cactus-barrel,olive,red
ferocactus pilosus:cactus-barrel,olive,yellow
kroenleinia grusonii:cactus-barrel,gold,yellow
echinocactus platyacanthus:cactus-barrel,olive,yellow
echinocactus horizonthalonius:cactus-barrel,blue,pink
gymnocalycium saglionis:cactus-barrel,olive,pink
astrophytum myriostigma:cactus-barrel,silver,yellow
astrophytum ornatum:cactus-barrel,olive,yellow
melocactus azureus:cactus-barrel,blue,pink
parodia magnifica:cactus-cluster,blue,yellow
parodia leninghausii:cactus-cluster,gold,yellow
mammillaria compressa:cactus-cluster,olive,magenta
mammillaria geminispina:cactus-cluster,silver,pink
cochemiea grahamii:cactus-cluster,olive,pink
mammillaria elongata:cactus-cluster,gold,cream
mammillaria hahniana:cactus-cluster,silver,magenta
echinocereus triglochidiatus:cactus-cluster,olive,red
echinocereus engelmannii:cactus-cluster,olive,magenta
echinocereus coccineus:cactus-cluster,olive,red
echinocereus reichenbachii:cactus-cluster,silver,pink
pelecyphora vivipara:cactus-cluster,silver,magenta
rebutia minuscula:cactus-cluster,olive,red
chamaecereus silvestrii:cactus-cluster,olive,orange
opuntia ficus indica:cactus-paddle,olive,yellow
opuntia engelmannii:cactus-paddle,blue,yellow
opuntia macrocentra:cactus-paddle,red,yellow
opuntia basilaris:cactus-paddle,blue,magenta
opuntia microdasys:cactus-paddle,olive,yellow
opuntia humifusa:cactus-paddle,mid,yellow
opuntia phaeacantha:cactus-paddle,olive,yellow
consolea rubescens:cactus-paddle,olive,orange
cylindropuntia bigelovii:cactus-cholla,lime,green
cylindropuntia fulgida:cactus-cholla,olive,pink
cylindropuntia imbricata:cactus-cholla,olive,magenta
cylindropuntia acanthocarpa:cactus-cholla,olive,orange
cylindropuntia leptocaulis:cactus-cholla,olive,cream
cylindropuntia thurberi:cactus-cholla,red,orange
fouquieria splendens:desert-ocotillo,mid,red
fouquieria columnaris:tree-boojum,olive,cream
fouquieria diguetii:desert-ocotillo,mid,red
yucca brevifolia:tree-joshua,olive,cream
yucca elata:desert-yucca,olive,white
yucca rostrata:desert-yucca,blue,white
yucca faxoniana:desert-yucca,olive,cream
yucca schidigera:desert-yucca,lime,cream
yucca aloifolia:desert-yucca,mid,white
hesperoyucca whipplei:desert-yucca,blue,cream
nolina microcarpa:grass-cascade,olive,
nolina texana:grass-cascade,olive,
beaucarnea recurvata:desert-yucca,olive,cream
dasylirion wheeleri:desert-yucca,blue,cream
dasylirion leiophyllum:desert-yucca,lime,cream
agave americana:shrub-agave,blue,yellow
agave parryi:shrub-agave,blue,yellow
agave palmeri:shrub-agave,olive,cream
agave deserti:shrub-agave,silver,yellow
agave lechuguilla:shrub-agave,olive,yellow
agave utahensis:shrub-agave,silver,yellow
hechtia texensis:shrub-agave,red,white
aloe ferox:shrub-aloe,blue,orange
aloe marlothii:shrub-aloe,olive,orange
aloidendron dichotomum:tree-bottle,blue,yellow
aloidendron barberae:tree-bottle,olive,pink
pachypodium namaquanum:cactus-single,silver,red
euphorbia ingens:succulent-candelabra,dark,yellow
euphorbia virosa:succulent-candelabra,olive,yellow
euphorbia tirucalli:succulent-pencil,lime,
euphorbia antisyphilitica:grass-rush,silver,pink
welwitschia mirabilis:desert-welwitschia,olive,
adansonia digitata:tree-bottle,mid,white
adansonia grandidieri:tree-bottle,mid,white
parkinsonia florida:tree-paloverde,blue,yellow
parkinsonia microphylla:tree-paloverde,lime,yellow
parkinsonia aculeata:tree-paloverde,lime,yellow
olneya tesota:tree-paloverde,silver,lilac
prosopis velutina:tree-paloverde,olive,cream
prosopis glandulosa:tree-paloverde,lime,cream
prosopis pubescens:tree-paloverde,olive,yellow
chilopsis linearis:tree-multistem,light,pink
vachellia farnesiana:tree-paloverde,olive,yellow
vachellia tortilis:tree-umbrella,olive,cream
vachellia erioloba:tree-umbrella,silver,yellow
vachellia constricta:shrub-mounded,olive,yellow
senegalia greggii:shrub-mounded,olive,cream
acacia aneura:tree-paloverde,silver,yellow
balanites aegyptiaca:tree-spreading,olive,green
tamarix aphylla:tree-multistem,silver,pink
phoenix reclinata:tree-palm,mid,
brahea armata:tree-fan-palm,blue,cream
brahea edulis:tree-fan-palm,lime,cream
hyphaene thebaica:tree-fan-palm,olive,cream
larrea tridentata:shrub-upright,dark,yellow
simmondsia chinensis:shrub-mounded,silver,
encelia farinosa:shrub-mounded,silver,yellow
ambrosia dumosa:shrub-mounded,silver,
ambrosia deltoidea:shrub-mounded,olive,
justicia californica:shrub-spreading,silver,red
krameria bicolor:shrub-spreading,silver,purple
ephedra viridis:shrub-broom,olive,yellow
ephedra trifurca:shrub-broom,lime,yellow
psorothamnus spinosus:tree-paloverde,silver,violet
condea emoryi:shrub-panicle,silver,violet
lycium andersonii:shrub-mounded,olive,lilac
lycium fremontii:shrub-mounded,mid,purple
atriplex canescens:shrub-mounded,silver,
atriplex lentiformis:shrub-mounded,blue,
suaeda moquinii:shrub-mounded,olive,
allenrolfea occidentalis:succulent-pencil,olive,
haloxylon ammodendron:shrub-broom,olive,
calligonum comosum:shrub-broom,olive,white
calotropis procera:shrub-upright,silver,purple
capparis spinosa:shrub-spreading,olive,white
sphaeralcea ambigua:per-airy,silver,orange
baileya multiradiata:per-daisy,silver,yellow
penstemon parryi:per-spike,blue,pink
penstemon eatonii:per-spike,mid,red
oenothera hartwegii:per-mound,mid,yellow
melampodium leucanthum:per-mound,olive,white
eschscholzia californica:per-mound,blue,orange
oenothera deltoides:per-mound,silver,white
aristida purpurea:grass-airy,olive,purple
hilaria rigida:grass-blue,silver,straw
stipagrostis pennata:grass-airy,light,straw
ceiba pentandra:tree-buttress,mid,white
dipteryx oleifera:tree-buttress,mid,pink
swietenia macrophylla:tree-buttress,dark,cream
cedrela odorata:tree-buttress,mid,cream
bertholletia excelsa:tree-buttress,dark,cream
hura crepitans:tree-buttress,mid,red
terminalia oblonga:tree-buttress,mid,cream
koompassia excelsa:tree-buttress,light,white
shorea leprosula:tree-buttress,olive,cream
dryobalanops aromatica:tree-buttress,dark,white
agathis robusta:tree-spruce,dark,
araucaria cunninghamii:tree-cedar,dark,
entandrophragma cylindricum:tree-buttress,mid,cream
khaya senegalensis:tree-spreading,dark,white
milicia excelsa:tree-buttress,mid,
triplochiton scleroxylon:tree-buttress,mid,white
lophira alata:tree-upright,red,white
parkia speciosa:tree-umbrella,light,cream
schizolobium parahyba:tree-umbrella,light,yellow
delonix regia:tree-umbrella,light,red
samanea saman:tree-umbrella,mid,pink
jacaratia spinosa:tree-ornamental,light,
cecropia obtusifolia:tree-multistem,light,
ochroma pyramidale:tree-round,light,cream
cordia alliodora:tree-upright,mid,white
guarea guidonia:tree-round,dark,cream
brosimum alicastrum:tree-buttress,dark,
manilkara zapota:tree-round,dark,cream
pouteria sapota:tree-upright,mid,cream
chrysophyllum cainito:tree-round,dark,purple
theobroma cacao:tree-ornamental,mid,pink
coffea arabica:shrub-camellia,dark,white
artocarpus altilis:tree-round,dark,
durio zibethinus:tree-upright,olive,cream
nephelium lappaceum:tree-round,mid,
lansium domesticum:tree-upright,mid,cream
garcinia mangostana:tree-round,dark,
syzygium malaccense:tree-upright,dark,magenta
averrhoa carambola:tree-ornamental,light,pink
annona muricata:tree-ornamental,dark,cream
carica papaya:tree-papaya,light,cream
castilla elastica:tree-spreading,light,
hevea brasiliensis:tree-upright,mid,cream
ficus benghalensis:tree-banyan,dark,
spathodea campanulata:tree-round,dark,orange
brownea macrophylla:tree-ornamental,dark,red
amherstia nobilis:tree-ornamental,mid,red
saraca indica:tree-ornamental,dark,orange
cananga odorata:tree-weeping,mid,yellow
dillenia indica:tree-round,mid,white
barringtonia asiatica:tree-spreading,dark,pink
couroupita guianensis:tree-upright,mid,red
gustavia superba:tree-multistem,dark,pink
crescentia cujete:tree-ornamental,mid,cream
pandanus tectorius:tree-pandanus,olive,cream
sphaeropteris cooperi:tree-fern,light,
dicksonia antarctica:tree-fern,mid,
cyathea arborea:tree-fern,light,
cycas rumphii:shrub-cycad,dark,
zamia furfuracea:shrub-cycad,olive,
lepidozamia peroffskyana:shrub-cycad,dark,
wettinia augusta:tree-palm,dark,
socratea exorrhiza:tree-palm,mid,
iriartea deltoidea:tree-palm,mid,
euterpe oleracea:tree-palm,light,
attalea butyracea:tree-palm,mid,
bactris gasipaes:tree-palm,mid,
cyrtostachys renda:tree-palm,mid,
licuala grandis:shrub-fan-palm,mid,
archontophoenix alexandrae:tree-palm,mid,
ptychosperma elegans:tree-palm,mid,
calamus australis:climber-leaf,mid,
bambusa vulgaris:shrub-bamboo,lime,
dendrocalamus giganteus:shrub-bamboo,mid,
guadua angustifolia:shrub-bamboo,mid,
gigantochloa atroviolacea:shrub-bamboo,dark,
schizostachyum brachycladum:shrub-bamboo,light,
musa acuminata:trop-banana,light,red
ensete ventricosum:trop-banana,red,cream
ravenala madagascariensis:trop-travellers,mid,white
strelitzia nicolai:trop-banana,blue,white
phenakospermum guyannense:trop-travellers,mid,white
heliconia bihai:trop-heliconia,mid,red
alpinia purpurata:trop-heliconia,mid,red
etlingera elatior:trop-heliconia,dark,pink
hedychium coronarium:trop-heliconia,light,white
zingiber spectabile:trop-heliconia,mid,yellow
costus barbatus:trop-heliconia,dark,yellow
calathea lutea:trop-bigleaf,mid,yellow
goeppertia orbifolia:trop-bigleaf,silver,
maranta leuconeura:cover-rosette,dark,
monstera deliciosa:trop-bigleaf,dark,cream
philodendron bipinnatifidum:trop-bigleaf,dark,
alocasia macrorrhizos:trop-bigleaf,mid,cream
colocasia esculenta:trop-bigleaf,mid,
xanthosoma sagittifolium:trop-bigleaf,light,
caladium bicolor:trop-bigleaf,red,
anthurium andraeanum:trop-bigleaf,dark,red
spathiphyllum wallisii:per-lily,dark,white
dieffenbachia seguine:trop-bigleaf,light,
aglaonema commutatum:per-hosta,silver,
peperomia obtusifolia:cover-rosette,dark,
pilea cadierei:cover-rosette,silver,
selaginella uncinata:cover-mat,blue,
adiantum peruvianum:shrub-fern,light,
asplenium nidus:epi-bromeliad,light,
nephrolepis exaltata:shrub-fern,mid,
angiopteris evecta:shrub-fern,dark,
microsorum punctatum:epi-bromeliad,mid,
platycerium bifurcatum:epi-staghorn,silver,
guzmania lingulata:epi-bromeliad,mid,red
lutheria splendens:epi-bromeliad,dark,red
neoregelia carolinae:epi-bromeliad,mid,red
aechmea fasciata:epi-bromeliad,silver,pink
billbergia pyramidalis:epi-bromeliad,lime,red
tillandsia usneoides:epi-hanging,silver,
phalaenopsis amabilis:epi-orchid,dark,white
cattleya labiata:epi-orchid,mid,lilac
dendrobium speciosum:epi-orchid,dark,yellow
oncidium sphacelatum:epi-orchid,light,yellow
epidendrum ibaguense:epi-orchid,mid,orange
vanda coerulea:epi-orchid,mid,blue
vanilla planifolia:climber-leaf,light,cream
passiflora edulis:climber-star,mid,white
strongylodon macrobotrys:climber-raceme,mid,green
mucuna bennettii:climber-raceme,mid,red
allamanda cathartica:climber-trumpet,mid,yellow
thunbergia grandiflora:climber-trumpet,mid,violet
clerodendrum thomsoniae:climber-star,dark,white
combretum indicum:climber-star,mid,pink
stephanotis floribunda:climber-star,dark,white
hoya carnosa:climber-star,dark,pink
aristolochia gigantea:climber-lobed,mid,purple
ixora coccinea:shrub-camellia,dark,red
mussaenda erythrophylla:shrub-spreading,mid,red
acalypha hispida:shrub-panicle,light,red
codiaeum variegatum:shrub-upright,gold,
cordyline fruticosa:desert-yucca,red,cream
dracaena fragrans:desert-yucca,mid,cream
pachystachys lutea:per-spike,dark,yellow
pinus cembra:tree-spruce,dark,
pinus uncinata:tree-pine,dark,
pinus longaeva:tree-krummholz,olive,
pinus aristata:tree-krummholz,blue,
larix decidua:tree-spruce,light,
larix occidentalis:tree-spruce,light,
larix lyallii:tree-krummholz,light,
larix griffithii:tree-spruce,light,
picea engelmannii:tree-spruce,blue,
picea omorika:tree-spruce,dark,
picea orientalis:tree-spruce,dark,
picea smithiana:tree-spruce,mid,
abies lasiocarpa:tree-spruce,blue,
abies concolor:tree-spruce,silver,
abies magnifica:tree-spruce,blue,
abies procera:tree-spruce,blue,
tsuga mertensiana:tree-spruce,blue,
pseudotsuga menziesii:tree-spruce,mid,
juniperus scopulorum:tree-spruce,blue,
juniperus occidentalis:tree-krummholz,olive,
juniperus thurifera:tree-spruce,blue,
juniperus excelsa:tree-spruce,blue,
cedrus brevifolia:tree-cedar,olive,
xanthocyparis nootkatensis:tree-spruce,olive,
taxus brevifolia:tree-upright,dark,
microbiota decussata:cover-conifer,light,
betula pubescens:tree-birch,light,
betula nana:shrub-spreading,mid,
betula glandulosa:shrub-spreading,mid,
alnus alnobetula:shrub-mounded,mid,yellow
salix herbacea:cover-mat,light,
salix reticulata:cover-mat,dark,
salix retusa:cover-mat,mid,
chamaemespilus alpina:shrub-mounded,mid,pink
sorbus sitchensis:shrub-berry,mid,white
acer glabrum:tree-multistem,mid,
acer circinatum:tree-multistem,light,white
acer heldreichii:tree-round,mid,
populus tremuloides:tree-birch,light,
cercocarpus ledifolius:tree-olive,olive,
cercocarpus montanus:shrub-upright,olive,
rhododendron ferrugineum:shrub-azalea,dark,pink
rhododendron hirsutum:shrub-azalea,mid,pink
rhododendron arboreum:tree-ornamental,dark,red
kalmia procumbens:cover-mat-flower,dark,pink
phyllodoce caerulea:cover-mat-flower,dark,violet
cassiope tetragona:cover-mat-flower,dark,white
vaccinium myrtillus:shrub-boxwood,light,pink
vaccinium vitis idaea:cover-mat,dark,
vaccinium uliginosum:shrub-boxwood,blue,
empetrum nigrum:cover-mat,dark,
daphne cneorum:cover-mat-flower,dark,pink
daphne striata:cover-mat-flower,dark,pink
cotoneaster microphyllus:shrub-spreading,dark,white
ribes alpinum:shrub-mounded,light,yellow
lonicera alpigena:shrub-upright,mid,red
clematis alpina:climber-star,mid,violet
rosa pendulina:shrub-rose,mid,magenta
dryas octopetala:cover-mat-flower,dark,white
silene acaulis:alpine-cushion,light,pink
cherleria sedoides:alpine-cushion,lime,green
androsace alpina:alpine-cushion,olive,pink
androsace helvetica:alpine-cushion,silver,white
androsace sarmentosa:alpine-cushion,silver,pink
saxifraga oppositifolia:alpine-cushion,dark,purple
saxifraga paniculata:alpine-rosette,silver,cream
saxifraga cotyledon:alpine-rosette,blue,cream
sempervivum tectorum:succulent-rosette,olive,pink
sempervivum montanum:succulent-rosette,mid,purple
sempervivum arachnoideum:succulent-rosette,silver,pink
rhodiola rosea:cover-sedum,blue,yellow
gentiana acaulis:cover-mat-flower,dark,blue
gentiana verna:cover-mat-flower,mid,blue
gentiana lutea:per-spike,mid,yellow
primula auricula:cover-rosette,silver,yellow
primula farinosa:alpine-rosette,light,pink
primula denticulata:per-globe,light,lilac
soldanella alpina:per-mound,dark,violet
pulsatilla alpina:per-mound,mid,white
pulsatilla vulgaris:per-mound,silver,purple
anemonastrum narcissiflorum:per-airy,mid,white
trollius europaeus:per-airy,mid,yellow
aquilegia alpina:per-airy,blue,blue
aquilegia coerulea:per-airy,blue,violet
aconitum napellus:per-spike,dark,violet
delphinium elatum:per-spike,mid,blue
campanula alpestris:cover-mat-flower,mid,violet
campanula cochleariifolia:cover-mat-flower,light,lilac
phyteuma orbiculare:per-airy,mid,violet
leontopodium nivale:per-daisy,silver,white
aster alpinus:per-daisy,mid,violet
arnica montana:per-daisy,light,yellow
doronicum grandiflorum:per-daisy,mid,yellow
carlina acaulis:per-daisy,olive,straw
cirsium spinosissimum:per-globe,light,cream
linaria alpina:cover-mat-flower,blue,violet
erinus alpinus:cover-mat-flower,mid,magenta
globularia cordifolia:cover-mat-flower,dark,violet
aubrieta deltoidea:cover-mat-flower,olive,purple
arabis alpina:cover-mat-flower,olive,white
iberis sempervirens:cover-mat-flower,dark,white
lewisia cotyledon:alpine-rosette,mid,pink
penstemon davidsonii:cover-mat-flower,dark,violet
penstemon rupicola:cover-mat-flower,blue,pink
phlox diffusa:cover-mat-flower,olive,white
eriogonum umbellatum:per-umbel,olive,yellow
castilleja miniata:per-spike,mid,red
lupinus argenteus:per-spike,silver,violet
xerophyllum tenax:per-plume,olive,cream
veratrum album:per-plume,light,cream
lilium martagon:per-lily,mid,pink
lilium bulbiferum:per-lily,mid,orange
meconopsis baileyi:per-airy,light,blue
rheum nobile:per-poker,light,cream
bergenia ciliata:cover-rosette,mid,pink
asplenium septentrionale:cover-tuft,olive,
cryptogramma crispa:shrub-fern,light,
polystichum lonchitis:shrub-fern,dark,
festuca alpina:grass-blue,blue,straw
sesleria caerulea:grass-blue,blue,purple
carex curvula:grass-sedge,olive,
carex firma:cover-tuft,dark,brown
oreojuncus trifidus:grass-rush,olive,brown
avenella flexuosa:grass-airy,mid,purple
nardus stricta:grass-blue,olive,straw
chionochloa rubra:grass-cascade,gold,straw
stipa pennata:grass-airy,olive,straw
raoulia australis:alpine-cushion,silver,yellow
azorella trifurcata:alpine-cushion,lime,yellow
azorella compacta:alpine-cushion,lime,yellow
haastia pulvinaris:alpine-cushion,silver,cream
puya raimondii:desert-yucca,silver,cream
espeletia grandiflora:desert-yucca,silver,yellow
dendrosenecio keniodendron:tree-joshua,olive,yellow
lobelia deckenii:per-poker,silver,blue
argyroxiphium sandwicense:shrub-agave,silver,magenta
polylepis australis:tree-multistem,olive,
nothofagus antarctica:tree-multistem,mid,
nothofagus pumilio:tree-round,light,
eucalyptus pauciflora:tree-multistem,silver,cream
taxodium distichum var imbricarium:tree-swamp-cypress,light,
taxodium mucronatum:tree-swamp-cypress,olive,
glyptostrobus pensilis:tree-swamp-cypress,lime,
nyssa aquatica:tree-round,mid,
nyssa biflora:tree-upright,dark,
acer saccharinum:tree-spreading,silver,
fraxinus pennsylvanica:tree-round,mid,
fraxinus nigra:tree-upright,dark,
quercus bicolor:tree-spreading,dark,
quercus lyrata:tree-round,mid,
carya aquatica:tree-upright,mid,
liquidambar orientalis:tree-round,mid,
gleditsia aquatica:tree-spreading,lime,
planera aquatica:tree-multistem,mid,
magnolia virginiana:tree-multistem,mid,white
persea palustris:tree-upright,dark,
gordonia lasianthus:tree-upright,dark,white
annona glabra:tree-multistem,dark,cream
salix nigra:tree-multistem,light,
salix caroliniana:tree-multistem,mid,
alnus incana:tree-upright,olive,
alnus serrulata:shrub-mounded,mid,
rhizophora mangle:tree-mangrove,dark,cream
rhizophora mucronata:tree-mangrove,dark,cream
avicennia germinans:tree-mangrove,olive,white
avicennia marina:tree-mangrove,silver,yellow
laguncularia racemosa:tree-mangrove,light,white
bruguiera gymnorhiza:tree-mangrove,dark,red
sonneratia alba:tree-mangrove,light,white
conocarpus erectus:tree-multistem,olive,
melaleuca quinquenervia:tree-upright,olive,cream
metroxylon sagu:tree-palm,mid,cream
mauritia flexuosa:tree-fan-palm,mid,
nypa fruticans:shrub-cycad,mid,
sabal minor:shrub-fan-palm,blue,cream
sabal palmetto:tree-fan-palm,mid,cream
serenoa repens:shrub-fan-palm,silver,cream
acoelorraphe wrightii:tree-fan-palm,light,cream
roystonea regia:tree-palm,mid,
cephalanthus occidentalis:shrub-mounded,dark,white
clethra alnifolia:shrub-panicle,mid,white
itea virginica:shrub-spreading,mid,white
lindera benzoin:shrub-mounded,light,yellow
ilex verticillata:shrub-berry,mid,red
ilex glabra:shrub-boxwood,dark,
myrica gale:shrub-upright,olive,brown
morella cerifera:shrub-upright,olive,
aronia arbutifolia:shrub-berry,mid,red
aronia melanocarpa:shrub-berry,dark,white
vaccinium corymbosum:shrub-berry,mid,blue
vaccinium macrocarpon:cover-mat,dark,
andromeda polifolia:shrub-azalea,blue,pink
chamaedaphne calyculata:shrub-upright,olive,white
rhododendron groenlandicum:shrub-azalea,olive,white
rhododendron viscosum:shrub-azalea,mid,white
kalmia angustifolia:shrub-azalea,olive,pink
erica tetralix:cover-mat-flower,silver,pink
rosa palustris:shrub-rose,mid,pink
sambucus canadensis:shrub-panicle,mid,cream
viburnum nudum:shrub-hydrangea,dark,white
cornus sericea:shrub-upright,mid,white
hibiscus moscheutos:per-peony,mid,pink
hibiscus coccineus:per-peony,mid,red
kosteletzkya pentacarpos:per-peony,olive,pink
lobelia cardinalis:per-spike,dark,red
lobelia siphilitica:per-spike,mid,blue
eutrochium purpureum:per-umbel,mid,pink
vernonia noveboracensis:per-umbel,dark,purple
asclepias incarnata:per-umbel,mid,pink
chelone glabra:per-spike,dark,white
physostegia virginiana:per-spike,mid,pink
mimulus ringens:per-leafy,mid,violet
helenium autumnale:per-daisy,mid,yellow
boltonia asteroides:per-daisy,blue,white
rudbeckia laciniata:per-daisy,mid,yellow
ligularia dentata:per-hosta,dark,orange
ligularia przewalskii:per-spike,dark,yellow
persicaria amphibia:water-lily,mid,pink
bistorta officinalis:per-spike,mid,pink
sarracenia purpurea:bog-pitcher,red,red
sarracenia flava:bog-pitcher,lime,yellow
darlingtonia californica:bog-pitcher,light,red
dionaea muscipula:bog-flytrap,light,white
drosera rotundifolia:bog-sundew,red,white
nepenthes mirabilis:climber-pitcher,light,red
sphagnum palustre:bog-moss,lime,
sphagnum magellanicum:bog-moss,red,
polytrichum commune:bog-moss,dark,
equisetum hyemale:water-horsetail,mid,
osmundastrum cinnamomeum:shrub-fern,light,
onoclea sensibilis:shrub-fern,light,
thelypteris palustris:shrub-fern,light,
anchistea virginica:shrub-fern,mid,
acrostichum aureum:shrub-fern,dark,
typha latifolia:water-reed,mid,brown
phragmites australis:grass-silver,olive,purple
arundo donax:shrub-bamboo,blue,straw
cladium mariscus subsp jamaicense:grass-silver,olive,brown
zizania aquatica:grass-airy,light,straw
sporobolus alterniflorus:shrub-grass-upright,olive,straw
glyceria maxima:grass-airy,light,straw
cyperus papyrus:water-papyrus,light,straw
schoenoplectus lacustris:grass-rush,dark,brown
bolboschoenus maritimus:grass-rush,mid,brown
eleocharis palustris:grass-rush,mid,brown
juncus inflexus:grass-rush,blue,brown
carex elata:grass-cascade,gold,
dulichium arundinaceum:grass-sedge,light,
scirpus cyperinus:grass-airy,mid,brown
eriophorum angustifolium:grass-airy,olive,white
acorus calamus:per-iris,light,
iris versicolor:per-iris,mid,violet
pontederia cordata:per-hosta,dark,violet
sagittaria latifolia:trop-bigleaf,light,white
alisma plantago aquatica:per-airy,mid,white
butomus umbellatus:per-globe,mid,pink
thalia dealbata:trop-heliconia,silver,purple
orontium aquaticum:per-hosta,blue,yellow
lysichiton americanus:trop-bigleaf,light,yellow
symplocarpus foetidus:trop-bigleaf,mid,brown
peltandra virginica:trop-bigleaf,dark,green
zantedeschia aethiopica:trop-bigleaf,dark,white
calla palustris:cover-rosette,dark,white
menyanthes trifoliata:cover-rosette,mid,white
nymphaea odorata:water-lily,mid,white
nuphar lutea:water-lily,light,yellow
nelumbo nucifera:water-lotus,blue,pink
victoria amazonica:water-lily,mid,white
nymphoides peltata:water-lily,light,yellow
caltha leptosepala:per-mound,dark,white
primula japonica:alpine-rosette,light,magenta
astilboides tabularis:trop-bigleaf,light,cream
darmera peltata:trop-bigleaf,mid,pink
gunnera manicata:trop-bigleaf,mid,green
rodgersia aesculifolia:per-plume,dark,cream
rheum palmatum:per-plume,red,red
aruncus dioicus:per-plume,mid,cream
houttuynia cordata:cover-rosette,olive,white
lysimachia thyrsiflora:per-spike,light,yellow
saururus cernuus:per-poker,mid,white
quercus gambelii:tree-multistem,mid,
quercus turbinella:shrub-mounded,olive,
juniperus monosperma:tree-multistem,olive,
juniperus deppeana:tree-round,silver,
celtis reticulata:tree-round,olive,
dermatophyllum secundiflorum:shrub-panicle,dark,violet
forestiera pubescens var parvifolia:shrub-upright,light,yellow
fendlera rupicola:shrub-rose,olive,white
fendlerella utahensis:shrub-mounded,mid,white
fallugia paradoxa:shrub-rose,olive,white
purshia tridentata:shrub-upright,olive,yellow
purshia mexicana:shrub-upright,dark,cream
chamaebatiaria millefolium:shrub-panicle,olive,white
rhus aromatica:shrub-spreading,mid,yellow
rhus trilobata:shrub-mounded,mid,yellow
heteromeles arbutifolia:shrub-berry,dark,red
arctostaphylos manzanita:shrub-upright,silver,pink
arctostaphylos pungens:shrub-spreading,olive,pink
ceanothus cuneatus:shrub-mounded,dark,white
ceanothus griseus:shrub-spreading,dark,blue
fremontodendron californicum:shrub-panicle,olive,yellow
cercis occidentalis:tree-multistem,blue,magenta
carpenteria californica:shrub-camellia,dark,white
romneya coulteri:per-peony,silver,white
salvia apiana:shrub-lavender,silver,white
salvia clevelandii:shrub-lavender,olive,violet
agastache rupestris:per-spike,silver,orange
agastache cana:per-spike,olive,magenta
poliomintha incana:shrub-lavender,silver,lilac
pseudodictamnus mediterraneus:shrub-mounded,silver,pink
marrubium incanum:per-mound,silver,white
phlomis purpurea:shrub-azalea,olive,pink
phlomis italica:shrub-azalea,silver,pink
lavandula latifolia:shrub-lavender,silver,violet
lavandula multifida:shrub-lavender,olive,violet
thymus mastichina:shrub-boxwood,olive,white
thymbra capitata:shrub-azalea,silver,pink
satureja montana:shrub-boxwood,dark,white
teucrium polium:cover-silver,silver,cream
hyssopus officinalis:shrub-lavender,dark,blue
origanum dictamnus:cover-rosette,silver,pink
origanum laevigatum:per-airy,mid,purple
stachys coccinea:per-spike,mid,red
scutellaria suffrutescens:cover-mat-flower,mid,red
scutellaria resinosa:cover-mat-flower,silver,violet
santolina rosmarinifolia:shrub-lavender,lime,yellow
artemisia tridentata:shrub-mounded,silver,
artemisia filifolia:shrub-broom,silver,
ericameria nauseosa:shrub-lavender,silver,yellow
chrysothamnus viscidiflorus:shrub-lavender,lime,yellow
krascheninnikovia lanata:shrub-lavender,silver,white
dalea frutescens:shrub-azalea,dark,purple
amorpha canescens:shrub-lavender,silver,violet
leucophyllum frutescens:shrub-mounded,silver,magenta
calliandra eriophylla:shrub-spreading,olive,pink
senna wislizeni:shrub-broom,olive,yellow
erythrostemon gilliesii:shrub-panicle,light,yellow
tecoma stans:shrub-upright,light,yellow
anisacanthus quadrifidus:shrub-upright,mid,orange
aloysia gratissima:shrub-upright,olive,white
bouvardia ternifolia:shrub-azalea,mid,red
epilobium canum:per-mound,silver,red
gaillardia aristata:per-daisy,olive,orange
ratibida columnifera:per-daisy,olive,red
berlandiera lyrata:per-daisy,silver,yellow
tetraneuris acaulis:per-daisy,olive,yellow
zinnia grandiflora:cover-mat-flower,lime,yellow
thymophylla pentachaeta:cover-mat-flower,olive,yellow
liatris punctata:per-spike,olive,purple
monarda fistulosa:per-umbel,olive,lilac
verbena gooddingii:cover-mat-flower,olive,lilac
oenothera macrocarpa:per-mound,silver,yellow
callirhoe involucrata:cover-mat-flower,olive,magenta
sphaeralcea coccinea:per-mound,silver,orange
penstemon pinifolius:per-mound,dark,red
asclepias subverticillata:per-umbel,mid,white
verbascum olympicum:per-spike,silver,yellow
eryngium amethystinum:per-globe,silver,blue
echinops bannaticus:per-globe,olive,blue
asphodelus ramosus:per-lily,blue,white
eremurus robustus:per-poker,blue,pink
allium karataviense:per-globe,blue,lilac
iris unguicularis:per-iris,mid,violet
euphorbia rigida:per-umbel,blue,yellow
delosperma nubigenum:cover-mat-flower,lime,yellow
sedum acre:cover-sedum,lime,yellow
petrosedum sediforme:cover-sedum,blue,cream
echeveria elegans:succulent-rosette,silver,pink
graptopetalum paraguayense:succulent-rosette,silver,white
aeonium arboreum:shrub-aloe,mid,yellow
crassula ovata:shrub-mounded,mid,pink
cotyledon orbiculata:cover-rosette,silver,orange
carpobrotus edulis:cover-sedum,olive,yellow
lampranthus spectabilis:cover-mat-flower,blue,magenta
malephora crocea:cover-mat-flower,blue,orange
bulbine frutescens:per-poker,lime,yellow
hesperaloe parviflora:per-flax,olive,pink
kniphofia caulescens:per-poker,blue,orange
dierama pulcherrimum:per-airy,olive,pink
tulbaghia violacea:per-globe,silver,lilac
leucadendron salignum:shrub-upright,lime,yellow
grevillea juniperina:shrub-juniper,mid,red
westringia eremicola:shrub-upright,olive,lilac
eremophila maculata:shrub-mounded,olive,red
cistus monspeliensis:shrub-azalea,dark,white
halimium lasianthum:shrub-azalea,silver,yellow
helianthemum nummularium:cover-mat-flower,olive,yellow
convolvulus cneorum:shrub-azalea,silver,white
globularia alypum:shrub-boxwood,blue,blue
cneorum tricoccon:shrub-mounded,dark,yellow
medicago arborea:shrub-mounded,silver,yellow
anthyllis cytisoides:shrub-broom,silver,yellow
genista lydia:shrub-broom,blue,yellow
ulex europaeus:shrub-broom,dark,yellow
retama monosperma:shrub-broom,silver,white
ephedra distachya:shrub-juniper,olive,yellow
elaeagnus angustifolia:tree-olive,silver,yellow
shepherdia argentea:shrub-berry,silver,red
caragana arborescens:shrub-upright,light,yellow
prunus andersonii:shrub-mounded,olive,pink
amelanchier ramosissima:shrub-rose,mid,pink
holodiscus australis:shrub-panicle,mid,cream
philadelphus microphyllus:shrub-rose,light,white
ribes aureum:shrub-upright,light,yellow
alloberberis fremontii:shrub-berry,blue,yellow
schizachyrium sanguineum:shrub-grass-upright,olive,red
sorghastrum nutans:grass-silver,blue,gold
andropogon gerardi:shrub-grass-upright,blue,purple
sporobolus airoides:grass-airy,silver,straw
muhlenbergia capillaris:grass-airy,mid,pink
nassella trichotoma:grass-cascade,light,purple
eriocoma hymenoides:grass-airy,blue,straw
hesperostipa comata:grass-airy,olive,white
koeleria macrantha:grass-blue,blue,straw
festuca idahoensis:grass-blue,blue,straw
leymus arenarius:shrub-grass-upright,blue,straw
elymus magellanicus:grass-blue,blue,straw
bouteloua dactyloides:turf-lawn,olive,
eragrostis curvula:grass-cascade,olive,straw
melica ciliata:grass-airy,blue,white
`;

const SPECIES = new Map();
for (const e of (TABLE + HABITAT_TABLE).split(/[;\n]/)) {
  const m = /^\s*([a-z ]+):([a-z-]*),([a-z]*),([a-z]*)\s*$/.exec(e);
  if (m) SPECIES.set(m[1], { slug: m[2], leaf: LEAF_COLOR[m[3]] || '', flower: FLOWER_COLOR[m[4]] || '-' });
}
/** "Prunus × carnea 'Italica'" → ['prunus carnea italica', 'prunus carnea', 'prunus']. */
function names(botanical) {
  const w = String(botanical || '').toLowerCase().replace(/[×']/g, ' ').replace(/[^a-z]+/g, ' ').trim().split(' ').filter(Boolean);
  if (w[0] === 'x') w.shift();
  return [w.slice(0, 4), w.slice(0, 3), w.slice(0, 2), w.slice(0, 1)].map((x) => x.join(' ')).filter(Boolean);
}
/** The plant list's row for a species (by botanical name, then genus) → {slug, leaf, flower} | null. */
export function plantLook({ botanical } = {}) {
  for (const n of names(botanical)) { const hit = SPECIES.get(n); if (hit) return { ...hit }; }
  return null;
}

const FROM_ENTOURAGE = {
  'tree-deciduous-6m': 'tree-round', 'tree-deciduous-10m': 'tree-round', 'tree-ornamental-4m': 'tree-ornamental', 'tree-conifer-8m': 'tree-spruce', 'tree-columnar-7m': 'tree-columnar',
  'tree-birch-9m': 'tree-birch', 'tree-palm-8m': 'tree-palm', 'shrub-round-1200': 'shrub-mounded', 'shrub-small-600': 'shrub-boxwood', 'hedge-2000': 'shrub-hedge',
};
export function detailSlugFor(slug) { return FROM_ENTOURAGE[slug] || (DETAIL_KINDS.some((k) => k.slug === slug) ? slug : null); }

/**
 * A species of the plant list (plants.js: types, forms, foliage; h and s in meters) → a detailed kind. The botanical name,
 * when given, picks the species' own shape; without it the type and form decide. null only for an unknown type.
 */
export function plantSlugFor({ type, form, foliage, h = 0, s = 0, botanical = '' } = {}) {
  const own = botanical && plantLook({ botanical });
  if (own && own.slug) return own.slug;
  const evergreen = foliage === 'evergreen';
  if (type === 'climber' || form === 'vine') return 'climber-leaf';
  if (form === 'turf') return 'turf-lawn';
  if (type === 'tree') {
    if (form === 'palm') return 'tree-palm';
    if (form === 'conifer') return h > 0 && s / h > 0.55 ? 'tree-pine' : 'tree-spruce';
    if (form === 'columnar') return 'tree-columnar';
    if (form === 'weeping') return 'tree-weeping';
    if (form === 'multistem') return 'tree-multistem';
    if (form === 'spreading') return h > 0 && h <= 6 ? 'tree-multistem' : 'tree-spreading';
    if (h > 0 && h <= 6) return 'tree-ornamental';
    if (form === 'upright') return 'tree-upright';
    return h > 0 && s / h > 0.9 ? 'tree-spreading' : 'tree-round';
  }
  if (type === 'hedge') return form === 'conifer' ? 'shrub-hedge-conifer' : 'shrub-hedge';
  if (form === 'palm') return 'shrub-fan-palm';
  if (form === 'fern') return 'shrub-fern';
  if (type === 'groundcover') return form === 'succulent' ? 'cover-sedum' : form === 'clumping' ? 'cover-tuft' : form === 'spreading' ? 'shrub-spreading' : form === 'mounded' ? 'cover-rosette' : 'cover-mat';
  if (form === 'mat') return 'cover-mat';
  if (form === 'succulent') return type === 'shrub' ? 'shrub-aloe' : 'shrub-agave';
  if (type === 'grass') return form === 'upright' ? 'shrub-grass-upright' : 'shrub-grass-fountain';
  if (type === 'perennial') return form === 'upright' ? 'per-spike' : form === 'clumping' ? 'per-lily' : 'per-mound';
  if (form === 'clumping') return 'shrub-grass-fountain';
  if (form === 'conifer') return h > 0 && s > h ? 'shrub-juniper' : 'shrub-conifer-cone';
  if (form === 'spreading') return 'shrub-spreading';
  if (form === 'multistem' || form === 'upright') return 'shrub-upright';
  if (form === 'rounded') return evergreen ? (h > 1.5 ? 'shrub-mounded' : 'shrub-boxwood') : 'shrub-hydrangea';
  return type === 'shrub' ? 'shrub-mounded' : null;
}
