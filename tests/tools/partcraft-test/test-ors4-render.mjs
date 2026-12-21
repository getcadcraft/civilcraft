#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-ors4-render.mjs — 0.12 ORS4.21 (lane render): PartCraft renders a part or an assembly with the shared renderer.
 *   the three sync scripts' PartCraft copies are in step · one material table from part materials to render materials ·
 *   a part's finish saved in the part and assembly files · lighting sets · the scene adapter (normals, stage, camera,
 *   turntable) · the scene through the path tracer's own pack and its CPU reference tracer (24 × 16 pixels; mesh kernel
 *   shapes) · the pictures kept for Illustrate and where a manual puts them · the workspace and its commands.
 *   node tools/partcraft-test/test-ors4-render.mjs   (or runOrs4RenderTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

/** Just enough of three.js's BufferGeometry for the adapter and the pack. */
const THREE = {
  BufferAttribute: class { constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; this.count = array.length / itemSize; } getX(i) { return this.array[i * this.itemSize]; } getY(i) { return this.array[i * this.itemSize + 1]; } getZ(i) { return this.array[i * this.itemSize + 2]; } },
  BufferGeometry: class { constructor() { this.a = {}; this.index = null; this.drawRange = { start: 0, count: Infinity }; } setAttribute(n, v) { this.a[n] = v; return this; } getAttribute(n) { return this.a[n]; } dispose() {} },
};

/** A box w × h × d (mm) standing at the origin: 8 shared corners, 12 triangles wound outward. */
function box(w, h, d, at = [0, 0, 0]) {
  const P = [];
  for (const z of [0, d]) for (const y of [0, h]) for (const x of [0, w]) P.push(x + at[0], y + at[1], z + at[2]);
  const I = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5];
  return { positions: Float64Array.from(P), indices: Uint32Array.from(I) };
}
/** An open cylinder of n flat sides (radius r, height h, axis Y). */
function tube(r, h, n) {
  const P = [], I = [];
  for (let i = 0; i < n; i++) { const a = (2 * Math.PI * i) / n; P.push(r * Math.cos(a), 0, r * Math.sin(a), r * Math.cos(a), h, r * Math.sin(a)); }
  for (let i = 0; i < n; i++) { const a = i * 2, b = ((i + 1) % n) * 2; I.push(a, a + 1, b, b, a + 1, b + 1); }
  return { positions: Float64Array.from(P), indices: Uint32Array.from(I) };
}

export async function runOrs4RenderTests({ ok, section }) {
  const I18N = await import(DEV + 'i18n.js');
  const EN = JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8'));
  try { I18N.init({ strings: EN }); } catch { /* already set */ }
  const RF = await import(DEV + 'render-finishes.js'), SC = await import(DEV + 'render-pc-scene.js'), SH = await import(DEV + 'render-shelf.js');
  const MAT = await import(DEV + 'render/materials.js'), LK = await import(DEV + 'render/looks.js'), PK = await import(DEV + 'render/pt-pack.js');
  const BOM = await import(DEV + 'bom.js'), P = await import(DEV + 'part.js'), A = await import(DEV + 'assembly.js'), WSR = await import(DEV + 'ws-render.js'), WS = await import(DEV + 'workspaces.js');
  const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

  section('ORS4.21: the shared renderer mounted in PartCraft');
  {
    const R = await import(path.join(REPO, 'tools/render/sync.mjs')), C = await import(path.join(REPO, 'tools/compute/sync.mjs')), X = await import(path.join(REPO, 'tools/exr/sync.mjs'));
    const dr = R.drift().out.filter((d) => d.app === 'partcraft');
    ok(!dr.length, 'dev/render is byte for byte ModelCraft\'s renderer, with its render.* words (tools/render/sync.mjs)', dr.map((d) => d.file || d.kind).join(', '));
    const bad = [...C.compare(['partcraft']), ...X.compare(['partcraft'])].filter((r) => r.state !== 'ok');
    ok(!bad.length, 'dev/compute and dev/exr are in step with lib/ (tools/compute/sync.mjs, tools/exr/sync.mjs)', bad.map((r) => r.file).join(', '));
    const man = JSON.parse(fs.readFileSync(DEV + 'manifest.json', 'utf8'));
    ok(['three-gpu-pathtracer', 'three-mesh-bvh', 'three/examples/jsm/postprocessing/Pass.js', 'oidn-weights'].every((k) => man.imports[k]), 'the manifest names the path tracer\'s modules');
  }

  section('ORS4.21: one material table, from part materials to render materials');
  {
    ok(RF.PRESET_FINISH.length === BOM.MATERIALS.length, `a finish for every material preset (${BOM.MATERIALS.length})`);
    const got = BOM.MATERIALS.map((m) => RF.finishForMaterial({ name: m.name, density: m.density }));
    ok(got.every((g, i) => g.finish === RF.PRESET_FINISH[i] && g.from === 'material'), 'each preset part material gets its own finish', got.map((g) => g.finish).join(' '));
    const named = [['6061-T6 aluminium plate', 'aluminium'], ['316L', 'stainless'], ['Mild steel', 'steel'], ['Delrin', 'acetal'], ['Unobtainium', 'neutral']];
    ok(named.every(([n, f]) => RF.finishForMaterial({ name: n, density: 3.333 }).finish === f), 'a typed material name maps by common words; an unknown one stays plain gray');
    ok(RF.finishForMaterial(null).from === 'none', 'no material: plain gray');
    // MW.1127: the Glowing finish and its brightness
    {
      const gf = RF.finishById('glowing'), part = { studies: { render: { finish: 'glowing', color: '#ffd9a0', glow: 3000 } } };
      ok(gf && gf.glow && gf.colorable && RF.readAppearance({ finish: 'glowing', glow: 1e9 }).glow === 100000 && RF.readAppearance({ finish: 'glowing', glow: 'x' }).glow === undefined, 'MW.1127 Glowing finish: brightness kept and clamped, junk dropped');
      const ap = RF.resolveAppearance(part, null), en = RF.materialEntry(ap, 'Glowing');
      ok(ap.glow === 3000 && en.pbr.emission_luminance === 3000 && en.pbr.emission_color.every((x) => x >= 0) && RF.lookKey(ap) === 'mat:' + en.id && en.id.endsWith('-g3000'), 'MW.1127 the entry carries emission_luminance = the brightness; the key follows it', en.id);
      const plain = RF.resolveAppearance({ studies: { render: { finish: 'paint-gloss', color: '#112233', glow: 500 } } }, null);
      ok(plain.glow === undefined && RF.materialEntry(plain).pbr.emission_luminance === undefined, 'MW.1127 another finish ignores a stored brightness');
      ok(RF.resolveAppearance({ studies: { render: { finish: 'glowing' } } }, null).glow === 1500, 'MW.1127 no brightness chosen: 1,500');
    }
    ok(RF.FINISHES.some((f) => f.group === 'anodized' && f.colorable) && RF.FINISHES.filter((f) => f.group === 'painted').length >= 4, 'anodized (clear, black, any color) and painted finishes are there');
    ok(RF.FINISHES.every((f) => EN['pcrender.finish.' + f.id]) && RF.GROUPS.every((g) => EN['pcrender.group.' + g]) && RF.LIGHTING.every((l) => EN['pcrender.light.' + l.id]), 'every finish, group and lighting set has its words');
    ok(RF.readAppearance({ finish: 'nope', color: 'red' }) === null && RF.readAppearance('x') === null, 'a file\'s unknown finish and bad color are dropped');
    ok(JSON.stringify(RF.readAppearance({ finish: 'paint-gloss', color: '#00AA33', evil: 1 })) === '{"finish":"paint-gloss","color":"#00aa33"}', 'a finish and its color read back clean');
    const a = RF.resolveAppearance({ studies: { render: { finish: 'steel', color: '#ff0000' } } }, null);
    ok(a.color === RF.finishById('steel').color && a.from === 'chosen', 'a finish with its own color ignores a stray color');
    const entries = ['steel', 'anodized-color', 'paint-gloss', 'polycarbonate'].map((f) => RF.materialEntry(RF.resolveAppearance({ studies: { render: { finish: f } } }, null), f));
    MAT.setDocumentMaterials(entries);
    ok(entries.every((e) => MAT.material(e.id) === e), 'the entries are registered where every engine looks (render/materials.js)');
    ok(MAT.material('wood-oak') && RF.materialEntry({ finish: 'oak', color: '#000000' }) === null && RF.lookKey({ finish: 'oak', color: '#a97c4f' }) === 'mat:wood-oak', 'oak uses the library\'s own textured oak');
    const rec = entries.map((e) => PK.materialRecord('mat:' + e.id, LK.cleanSettings({}), { items: [] }));
    // § 6.4 words: [9] IOR, [10] metalness, [11] transmission; [27] coat weight; [28] coat roughness
    ok(rec[0][10] === 1 && rec[0][27] === 0, 'steel reaches the path tracer as a bare metal');
    ok(rec[1][10] === 1 && near(rec[1][27], 0.6) && rec[1][0] < rec[1][2], 'colored anodizing: tinted metal (blue over red) under a clear coat');
    ok(rec[2][10] === 0 && rec[2][27] === 1 && near(rec[2][28], 0.04), 'gloss paint: not a metal, a full smooth clear coat');
    ok(near(rec[3][11], 0.88) && rec[3][10] === 0, 'clear polycarbonate lets light through');
  }

  section('ORS4.21: the finish is saved in the part and assembly files');
  {
    const part = P.newPart('Bracket');
    part.material = { name: 'Aluminium', density: 2.7 };
    P.setStudy(part, 'render', { finish: 'anodized-color', color: '#aa2200' });
    const back = P.readPart(JSON.parse(P.toJSON(part)));
    ok(JSON.stringify(back.studies?.render) === JSON.stringify(part.studies.render) && back.material.density === 2.7, 'a part file keeps the finish and color');
    const asm = A.newAssembly('Pair');
    A.insertPart(asm, part);
    const pid = Object.keys(asm.parts)[0];
    const back2 = A.fromJSON ? A.fromJSON(A.toJSON(asm)) : A.readAssembly(JSON.parse(A.toJSON(asm)));
    ok(back2.parts[pid].part.studies?.render?.finish === 'anodized-color', 'an assembly file keeps each part\'s finish');
    P.setStudy(part, 'render', null);
    ok(!part.studies && !P.toJSON(part).includes('"studies"'), 'back to "from the material" leaves nothing in the file');
  }

  section('ORS4.21: lighting sets');
  {
    ok(RF.LIGHTING.length === 5, 'five lighting sets');
    for (const l of RF.LIGHTING) {
      const s = RF.lightingSettings(l.id, { quality: 'draft', mode: 'hq' }), rig = RF.lightingRig(l.id, Math.PI / 3, [0, 0.5, 0]);
      ok(s.sky === l.sky && s.quality === 'draft' && s.mode === 'hq' && (rig.sun ? near(Math.hypot(...rig.sun), 1) && rig.sun[1] > 0.02 : rig.lamps.length > 0) && rig.lamps.every((x) => near(Math.hypot(...x.dir), 1) && x.lumens > 0 && x.p[1] > 0.5),
        `${l.id}: its sky, a sun above the ground or lamps above the model aimed at it`);
    }
    const a = RF.direction(0, 0, 0), b = RF.direction(Math.PI / 2, 0, 0);
    ok(near(a[2], 1) && near(b[0], 1), 'the lights are set from the camera\'s own side');
    const c = WSR.cleanChoices({ lighting: 'nope', engine: 'x', quality: 'best', brightness: 99, seconds: 7, size: 'hd' });
    ok(c.lighting === 'softbox' && c.engine === 'fast' && c.quality === 'best' && c.brightness === 2 && c.seconds === 8 && c.size === 'hd', 'kept choices are cleaned');
    ok(WSR.renderSettingsFor(WSR.cleanChoices({ engine: 'hq', brightness: 1 })).exposure === 0.5 && WSR.renderSettingsFor(WSR.cleanChoices({ ground: false })).ground === false, 'brightness adds to the set\'s own; the ground can be left out');
    ok(WSR.pictureSize(WSR.cleanChoices({ size: 'small' }), { w: 900, h: 500 }).w === 480 && WSR.pictureSize(WSR.cleanChoices({ size: 'view' }), { w: 900, h: 500 }).h === 500, 'sizes');
    // MW.158: the looping GIF among the turntable's file kinds, its size and rate limits
    ok(WSR.TURN_FORMATS.join() === 'webm,mp4,png,gif' && WSR.cleanChoices({ format: 'gif' }).format === 'gif' && WSR.cleanChoices({ format: 'avi' }).format === 'webm' && WSR.cleanChoices({ gifWidth: 999 }).gifWidth === 480, 'GIF is a turntable file kind; 480 px at the start');
    const g = WSR.gifPlan(WSR.cleanChoices({ format: 'gif', fps: 24, seconds: 4 }), { w: 1200, h: 800 }), g2 = WSR.gifPlan(WSR.cleanChoices({ gifWidth: 640, fps: 12, seconds: 8 }), { w: 300, h: 600 });
    ok(g.w === 480 && g.h === 320 && g.fps === 15 && g.frames === 60 && g2.w === 300 && g2.h === 600 && g2.fps === 12 && g2.frames === 96, 'GIF longer side at most the chosen width, at most 15 frames a second, one turn as long as set');
  }

  section('MW.422: built-in sky pictures, lamps of your own and saved lighting sets');
  {
    const RL = await import(DEV + 'render-lighting.js'), SKY = await import(DEV + 'render/pt-sky.js');
    const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    ok(RL.SKY_PICTURES.join() === 'softboxes,clear,overcast,sunset', 'four built-in skies');
    for (const id of RL.SKY_PICTURES) {
      const img = RL.skyImage(id);
      let good = img.width === 512 && img.height === 256 && img.data.length === 512 * 256 * 4, up = 0, down = 0;
      for (let j = 0; j < 256; j++) for (let i = 0; i < 512; i++) {
        const o = (j * 512 + i) * 4, c = [img.data[o], img.data[o + 1], img.data[o + 2]];
        if (!c.every((v) => Number.isFinite(v) && v >= 0)) good = false;
        const e = (lum(c) * Math.sin((Math.PI * (j + 0.5)) / 256) * (Math.PI / 256) * ((2 * Math.PI) / 512)) * Math.abs(Math.cos((Math.PI * (j + 0.5)) / 256));
        if (j < 128) up += e; else down += e;
      }
      ok(good && up > 0.7 && up < 12 && down < up, `${id}: finite, not negative, light mostly from above (irradiance from above ${up.toFixed(2)}, below ${down.toFixed(2)})`);
    }
    ok(lum(RL.skyRadiance('clear', 38, 40)) > 500 && lum(RL.skyRadiance('clear', -90, 40)) < 2 && lum(RL.skyRadiance('sunset', 72, 7)) > 100 && lum(RL.skyRadiance('softboxes', -42, 42)) > 5 && lum(RL.skyRadiance('softboxes', 20, 20)) < 0.5, 'the sun and the soft boxes are where they are said to be');
    ok(Math.abs(RL.skyRadiance('overcast', 0, 90)[0] - 3 * RL.skyRadiance('overcast', 0, 0.001)[0]) < 0.01, 'overcast: three times as bright overhead as at the horizon');
    // the whole chain: a direction `a` from the camera, with the sky turned `turn`, shows what the sky has at a − turn
    let off = 0;
    for (const camDeg of [0, 45, -130, 170]) for (const turn of [0, 90, -60]) for (const [a, e] of [[-42, 42], [68, 18], [158, 34], [5, 10]]) {
      const img = RL.skyImage('softboxes'), world = ((camDeg + a) * Math.PI) / 180, el = (e * Math.PI) / 180;
      const dir = [Math.sin(world) * Math.cos(el), Math.sin(el), Math.cos(world) * Math.cos(el)];
      const [x, y] = SKY.envPixel(dir, 512, 256, [0, 1, 0], (RL.skyRotation((camDeg * Math.PI) / 180, turn) * Math.PI) / 180);
      const o = (Math.floor(y) * 512 + Math.floor(x)) * 4, want = RL.skyRadiance('softboxes', a - turn, e);
      off = Math.max(off, Math.abs(img.data[o] - want[0]) / Math.max(1, want[0]));
    }
    ok(off < 0.1, 'the sky keeps its place around the camera and turns by the typed angle', off.toFixed(3));
    ok(RL.skyRotation(Math.PI * 0.75, 90) === -135 && RL.skyRotation(0, -180) === -180, 'rotation is wrapped to -180 … 180');
    // the WebGL engine's copy: each of its pixels looks where three.js will look it up
    const src = RL.skyImage('softboxes'), three = SKY.equirectForThree(src, 512, 256, [0, 1, 0], 0.5);
    let worst = 0;
    for (const [i, j] of [[10, 200], [130, 170], [400, 140], [300, 60]]) {
      const elv = ((j + 0.5) / 256 - 0.5) * Math.PI, az = ((i + 0.5) / 512 - 0.5) * 2 * Math.PI;
      const [x, y] = SKY.envPixel([Math.cos(elv) * Math.cos(az), Math.sin(elv), Math.cos(elv) * Math.sin(az)], 512, 256, [0, 1, 0], 0.5);
      worst = Math.max(worst, Math.abs(three[(j * 512 + i) * 4] - src.data[(Math.floor(y) * 512 + Math.floor(x)) * 4]));
    }
    ok(worst < 1e-6, 'the WebGL engine\'s environment has the same directions as the WebGPU engine\'s');

    const lamp = RL.cleanLamp({ shape: 'x', w: -3, lumens: 1e9, color: 'red', dist: 'a', el: 200, az: -999, from: 'z' });
    ok(lamp.shape === 'rect' && lamp.w === 0.05 && lamp.lumens === 20000 && lamp.color === '#ffffff' && lamp.dist === 2.5 && lamp.el === 89 && lamp.az === -180 && lamp.from === 'part' && lamp.on, 'a lamp from a file is cleaned');
    ok(RL.cleanLamps(new Array(30).fill({})).length === RL.MAX_LAMPS && RL.cleanLamps('no').length === 0, 'at most eight lamps');
    const two = [{ shape: 'rect', w: 1, h: 2, lumens: 500, az: 90, el: 0, dist: 3, from: 'part' }, { shape: 'round', w: 0.5, lumens: 500, az: 0, el: 0, dist: 2, from: 'view' }, { on: false }];
    const fast = RL.lampRig(two, Math.PI / 2, [0, 1, 0]), hq = RL.lampRig(two, Math.PI / 2, [0, 1, 0], { hq: true });
    ok(fast.length === 2 && fast[0].kind === 'area' && near(fast[0].p[0], 3) && near(fast[0].p[1], 1) && near(fast[0].dir[0], -1) && fast[0].size.join() === '1,2' && fast[0].lumens === 500, 'a rectangle stays with the part, aimed at its middle; a switched-off lamp is left out');
    ok(fast[1].kind === 'point' && hq[1].kind === 'disc' && hq[1].lumens === 2000 && near(fast[1].p[0], 2) && near(fast[1].p[2], 0), 'a round lamp: a disc when path traced, a ball in the fast engine; its angle from the view follows the camera');

    const set = { name: ' Rim ', lighting: 'dark-studio', sky: 'own', skyFile: 'room.hdr', skyTurn: 400, brightness: 0.7, ground: false, lamps: two.slice(0, 1), data: new Array(9).fill(1) };
    const got = RL.readSets([set, { name: '' }, null, { name: 'Rim', sky: 'sunset', skyFile: 'x' }]);
    ok(got.length === 1 && got[0].sky === 'sunset' && got[0].skyFile === '', 'sets are read by name, the later one wins, nameless ones are dropped');
    const one = RL.cleanSet(set);
    ok(one.name === 'Rim' && one.skyTurn === 180 && one.brightness === 0.5 && one.ground === false && one.lamps.length === 1 && one.skyFile === 'room.hdr' && !('data' in one), 'a set keeps the lighting, sky name, turn, brightness, ground and lamps, never the picture');
    const back = RL.readSetsFile(RL.setsFile([one]));
    ok(JSON.stringify(back) === JSON.stringify([one]), 'a set saved to a file reads back the same');
    let code = '';
    try { RL.readSetsFile('{"kind":"other"}'); } catch (e) { code = e.code; }
    ok(code === 'lighting_file', 'a foreign file is refused');
    const c = WSR.cleanChoices({ engine: 'hq', sky: 'clear', skyTurn: 30, brightness: 1, lamps: [two[0]], set: 'Rim' });
    const s = WSR.renderSettingsFor(c, { envExposure: 3 }, { sky: true, az: 0 });
    ok(c.sky === 'clear' && c.lamps.length === 1 && c.set === 'Rim' && s.sky === 'hdri' && s.envRotation === 30 && s.envExposure === 0 && s.exposure === 1 && s.ground, 'High quality with a sky: the renderer gets the sky picture kind and the typed turn');
    ok(WSR.renderSettingsFor(WSR.cleanChoices({ sky: 'clear', engine: 'fast' })).sky === 'white', 'without a sky picture (Fast) the ready set lights the picture');
    ok(WSR.skyActive(c) && !WSR.skyActive(c, 'fast') && !WSR.skyActive(WSR.cleanChoices({ engine: 'hq', sky: 'own' })) && !WSR.skyActive(WSR.cleanChoices({ engine: 'hq' })), 'only High quality reads a sky; your own needs its picture loaded');
    ok(WSR.cleanChoices({}).sky === '' && WSR.cleanChoices({}).lamps.length === 0 && WSR.cleanChoices({ sky: 'moon', lamps: 7 }).sky === '', 'choices kept before open as before');
    // the path tracer's own pack reads the picture and the lamps
    const PK2 = await import(DEV + 'render/pt-pack.js');
    const parts = PK2.appLightParts({ up: [0, 1, 0], sun: null, lights: RL.lampRig(two, 0, [0, 1, 0], { hq: true }) }, s, 1, { hdri: RL.skyImage('clear') });
    ok(parts.env.map && !parts.sun && !parts.notes.length && parts.lamps.length === 2 && near(parts.env.rotation, Math.PI / 6), 'the scene handed to the path tracer holds the sky picture, its turn and both lamps');
  }

  section('ORS4.21: the scene (mesh kernel shapes)');
  {
    const cube = SC.smoothNormals(...(({ positions, indices }) => [positions, indices])(box(10, 10, 10)));
    let flat = true;
    for (let i = 0; i < cube.normals.length; i += 3) if (!near(Math.max(Math.abs(cube.normals[i]), Math.abs(cube.normals[i + 1]), Math.abs(cube.normals[i + 2])), 1, 1e-6)) flat = false;
    ok(flat, 'a box keeps sharp edges');
    const tb = tube(10, 20, 48), sm = SC.smoothNormals(tb.positions, tb.indices);
    let radial = 0;
    for (let i = 0; i < sm.normals.length; i += 3) { const x = sm.positions[i], z = sm.positions[i + 2], l = Math.hypot(x, z); radial = Math.max(radial, Math.abs(Math.abs(sm.normals[i] * x / l + sm.normals[i + 2] * z / l) - 1)); }
    ok(radial < 1e-5, 'a faceted round face shades smooth (corner normals along the radius)', String(radial));
    ok(SC.smoothNormals(tb.positions, tb.indices, { skip: (t) => t < 2 }).positions.length === sm.positions.length - 18, 'hidden faces are left out');
    const mesh = box(40, 20, 30), items = [
      { id: 'i1', key: 'a', mesh, matrix: null, look: 'mat:wood-oak' },
      { id: 'i2', key: 'a', mesh, matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 100, 0, 0, 1], look: 'mat:wood-oak' },
    ];
    const scene = SC.buildScene(THREE, { items, dir: [1, 0.8, 1], rigFor: (az, center) => RF.lightingRig('dark-studio', az, center) });
    ok(scene.items.length === 2 && scene.items[0].geometry === scene.items[1].geometry, 'two copies of a part share one shape');
    ok(near(scene.stage.radius, Math.hypot(140, 20, 30) / 2, 1e-6), 'the stage fits the whole assembly', String(scene.stage.radius));
    const corners = [];
    for (const it of scene.items) { const q = it.geometry.getAttribute('position'), m = it.matrix; for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i); corners.push([0, 1, 2].map((k) => m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k])); } }
    ok(near(Math.min(...corners.map((p) => p[1])), 0, 1e-6) && corners.every((p) => Math.hypot(p[0], p[1] - scene.stage.center[1], p[2]) <= 1 + 1e-6), 'it stands on the ground inside a radius of 1');
    const uv = scene.items[0].geometry.getAttribute('uv'), at = scene.items[0].geometry.getAttribute('position');
    let real = true;
    for (let t = 0; t < at.count; t += 3) for (const [a, b] of [[t, t + 1], [t + 1, t + 2], [t + 2, t]]) {
      const mm = Math.hypot(at.getX(a) - at.getX(b), at.getY(a) - at.getY(b), at.getZ(a) - at.getZ(b)) / scene.stage.scale;
      if (!near(Math.hypot(uv.getX(a) - uv.getX(b), uv.getY(a) - uv.getY(b)), mm / 1000, 1e-6)) real = false;
    }
    ok(real, 'texture coordinates stay in real metres (a 40 mm edge is 0.04 of them)');
    ok(scene.lights.length === 3 && scene.sun === null, 'the lighting set\'s lamps are in the scene');
    const inside = (cam, p) => { const W = cam.world, e = [W[12], W[13], W[14]], d = [0, 1, 2].map((k) => p[k] - e[k]); const v = [0, 1, 2].map((c) => W[c * 4] * d[0] + W[c * 4 + 1] * d[1] + W[c * 4 + 2] * d[2]); const P4 = cam.proj; const cl = [0, 1, 2, 3].map((r) => P4[r] * v[0] + P4[4 + r] * v[1] + P4[8 + r] * v[2] + P4[12 + r]); return Math.abs(cl[0] / cl[3]) <= 1 + 1e-9 && Math.abs(cl[1] / cl[3]) <= 1 + 1e-9 && cl[3] > 0; };
    let all = true;
    for (const lens of ['perspective', 'parallel']) for (const aspect of [0.5, 1, 1.6, 3]) for (const dir of [[1, 0.8, 1], [0, 1, 0], [0, 0, 1], [-1, 0.2, 0.1]]) {
      const cam = SC.frame({ center: scene.stage.center, dir, aspect, lens });
      for (let turn = 0; turn < 8; turn++) for (let i = 0; i < scene.items.length; i++) {
        const m = scene.frameMatrices((turn * Math.PI) / 4)[i], q = scene.items[i].geometry.getAttribute('position');
        for (let v = 0; v < q.count; v++) if (!inside(cam, [0, 1, 2].map((k) => m[k] * q.getX(v) + m[4 + k] * q.getY(v) + m[8 + k] * q.getZ(v) + m[12 + k]))) all = false;
      }
    }
    ok(all, 'the model stays in the picture: both cameras, four shapes, four directions, all round the turntable');
    const t0 = scene.frameMatrices(0), t1 = scene.frameMatrices(2 * Math.PI), q = scene.frameMatrices(Math.PI / 2);
    ok(t0.every((m, i) => m.every((v, k) => near(v, scene.items[i].matrix[k])) && t1[i].every((v, k) => near(v, m[k]))), 'one full turn ends where it started');
    ok(near(q[1][12], scene.items[1].matrix[14]) && near(q[1][14], -scene.items[1].matrix[12]) && near(q[1][13], scene.items[1].matrix[13]), 'a quarter turn is about the vertical through the middle');
    const cut = SC.buildScene(THREE, { items, clip: { n: [1, 0, 0], c: 70 } });
    ok(cut.clip.length === 1 && near(cut.clip[0].d, 0), 'the view\'s section cut is carried onto the stage');
    ok(SC.buildScene(THREE, { items: [] }) === null, 'nothing to draw: no scene');

    // the path tracer's own pack, traced on the processor (its reference tracer): the finish decides the colour that comes out
    const REF = await import(DEV + 'render/pt-ref.js'), SMP = await import(DEV + 'render/pt-sampler.js'), mask = SMP.blueNoise();
    const colourOf = (finish, color) => {
      const ap = RF.resolveAppearance({ studies: { render: { finish, color } } }, null);
      MAT.setDocumentMaterials([RF.materialEntry(ap)]);
      const sc = SC.buildScene(THREE, { items: [{ id: null, key: 'p', mesh: box(30, 30, 30), matrix: null, look: RF.lookKey(ap) }], dir: [0.5, 0.4, 1], rigFor: (az, c) => RF.lightingRig('softbox', az, c) });
      const pk = PK.packScene(sc, RF.lightingSettings('softbox'), { w: 24, h: 16 });
      const acc = REF.makeTracer(pk, { mask }).render({ spp: 8 });
      const i = (8 * 24 + 12) * 4, n = acc[i + 3] || 1;
      return [acc[i] / n, acc[i + 1] / n, acc[i + 2] / n];
    };
    const red = colourOf('paint-gloss', '#c01818'), green = colourOf('paint-gloss', '#18a030'), blue = colourOf('anodized-color', '#2050c0');
    ok(red[0] > 1.8 * red[1] && green[1] > 1.4 * green[0] && green[1] > 1.4 * green[2] && blue[2] > 1.8 * blue[0], 'path traced (reference tracer, 24 × 16, 8 samples): red paint red, green paint green, blue anodizing blue',
      [red, green, blue].map((c) => c.map((v) => v.toFixed(3)).join('/')).join('  '));
  }

  section('ORS4.21: pictures for Illustrate, and the workspace');
  {
    SH.clear();
    ok(SH.keep({ name: 'x', src: 'http://elsewhere/a.png', w: 1, h: 1 }) === null && SH.keep({ name: 'x', src: 'data:image/png;base64,' + 'A'.repeat(SH.MAX_URL), w: 1, h: 1 }) === null, 'only a PNG or JPEG data URL a manual accepts is kept');
    for (let i = 0; i < 11; i++) SH.keep({ name: 'p' + i, src: 'data:image/png;base64,AAAA', w: 4, h: 2 });
    ok(SH.list().length === SH.MAX_KEPT && SH.list()[0].name === 'p10' && SH.get(SH.list()[0].id).name === 'p10', 'the newest eight are kept, newest first');
    const asked = [];
    const fit = await SH.fitPicture(async (type, q, f) => { asked.push(type); return { src: 'x'.repeat(Math.round(2e6 * (type === 'image/png' ? 1 : q * f * f * 0.5))), w: 1, h: 1 }; });
    ok(fit && fit.src.length <= SH.MAX_URL && asked[0] === 'image/png' && asked.at(-1) === 'image/jpeg', 'a large picture is made smaller until a manual accepts it');
    const AN = await import(DEV + 'illustrate/annotate.js');
    ok(SH.MAX_URL <= AN.MAX_PICTURE * 1.4, 'the size limit is inside the manual\'s own');
    for (const [pic, view] of [[{ w: 480, h: 320 }, { w: 1000, h: 800 }], [{ w: 320, h: 480 }, { w: 1600, h: 600 }]]) {
      for (const mode of ['corner', 'fill']) {
        const [u0, v0, u1, v1] = SH.pictureBox(mode, pic, view);
        ok(u0 >= 0 && v0 >= 0 && u1 <= 1 && v1 <= 1 && near(((u1 - u0) * view.w) / ((v1 - v0) * view.h), pic.w / pic.h, 1e-9), `${mode}: inside the view, the picture's own shape (${pic.w} × ${pic.h} on ${view.w} × ${view.h})`);
      }
    }
    const ws = WS.getWorkspace('render');
    ok(ws && ws.assemblies === true && ws.groups[0].items.length === 4 && ws.label === EN['pcrender.ws.label'], 'the Render workspace is registered and opens on assemblies too');
    const IN = await import(DEV + 'input-partcraft.js');
    const have = new Set(IN.COMMANDS.map((c) => c.id));
    const want = ['ws.render', 'render.picture', 'render.turntable', 'render.settings', 'render.stop', 'illustrate.rendered'];
    ok(want.every((id) => have.has(id) && EN['input.cmd.' + id]), 'its commands are in the command list with their words', want.filter((id) => !have.has(id)).join(', '));
    const host = { mode: 'model', part: P.newPart('Cube'), regen: { mesh: box(10, 10, 10) } };
    const subs = WSR.subjects(host), si = WSR.sceneItems(subs);
    ok(subs.length === 1 && si.items.length === 1 && si.entries.length === 1 && si.items[0].look === 'mat:' + si.entries[0].id, 'the open part becomes one item wearing its material\'s finish');
    const asm = A.newAssembly('Two'); A.insertPart(asm, P.newPart('Pin')); const pid = Object.keys(asm.parts)[0]; A.insertPart(asm, null, { pid });
    asm.parts[pid].material = { name: 'Brass', density: 8.5 };
    const aHost = { mode: 'assembly', assembly: () => ({ asm, builds: new Map([[pid, { mesh: box(5, 5, 5) }]]), world: null }) };
    const as = WSR.sceneItems(WSR.subjects(aHost));
    ok(as.items.length === 2 && as.entries.length === 1 && as.entries[0].color === RF.finishById('brass').color, 'an assembly: every placed copy, the material set on the assembly\'s part');
    MAT.setDocumentMaterials([]);
  }

  section('FX.1091: exploded view as shown, Frame choice, Dark studio floor');
  {
    // the exploded placement: the Assembly view's own shown placements are drawn while the switch is on
    const asm2 = A.newAssembly('Exp'); A.insertPart(asm2, P.newPart('Pin')); const pid2 = Object.keys(asm2.parts)[0]; A.insertPart(asm2, null, { pid: pid2 });
    const ids = asm2.instances.map((i) => i.id), M = (x) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];
    const world = new Map(ids.map((id, k) => [id, M(k * 10)])), shown = new Map(ids.map((id, k) => [id, M(k * 10 + 55)]));
    const eHost = (on) => ({ mode: 'assembly', assembly: () => ({ asm: asm2, builds: new Map([[pid2, { mesh: box(5, 5, 5) }]]), world, shown: on ? shown : world, exploded: on }) });
    const xs = (h) => WSR.subjects(h)[0].copies.map((c) => c.matrix[12]);
    ok(WSR.explodedShown(eHost(true)) && !WSR.explodedShown(eHost(false)) && !WSR.explodedShown({ mode: 'model' }), 'the switch is offered only while an exploded view is shown');
    ok(xs(eHost(true)).join() === '55,65' && xs(eHost(false)).join() === '0,10', 'an exploded view that is shown is drawn as shown (same position along the explosion); not shown: assembled');
    ok(WSR.DEFAULTS.exploded === true && WSR.cleanChoices({}).exploded === true && WSR.cleanChoices({ exploded: false }).exploded === false, 'the switch is on at the start and kept when off');
    // frames
    ok(WSR.DEFAULTS.frame === 'fill' && WSR.cleanChoices({}).frame === 'fill' && WSR.cleanChoices({ lighting: 'daylight', size: 'hd' }).frame === 'fill' && WSR.cleanChoices({ frame: 'sphere' }).frame === 'sphere' && WSR.cleanChoices({ frame: 'zoom' }).frame === 'fill', 'Frame: Fill the picture at the start (also for settings saved before), Whole model kept, junk cleaned');
    const long = [{ id: 'a', key: 'a', mesh: box(400, 20, 20), matrix: null, look: 'default' }, { id: 'b', key: 'a', mesh: box(400, 20, 20), matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 60, 1], look: 'default' }];
    const fillS = SC.buildScene(THREE, { items: long, dir: [0.3, 0.4, 1], fit: 'fill' }), sphS = SC.buildScene(THREE, { items: long, dir: [0.3, 0.4, 1], fit: 'sphere' });
    const pts = [];
    for (const it of fillS.items) { const q = it.geometry.getAttribute('position'), m = it.matrix; for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i); pts.push([0, 1, 2].map((k) => m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k])); } }
    const ndc = (cam, p) => { const W = cam.world, d = [0, 1, 2].map((k) => p[k] - W[12 + k]); const v = [0, 1, 2].map((c) => W[c * 4] * d[0] + W[c * 4 + 1] * d[1] + W[c * 4 + 2] * d[2]); const P4 = cam.proj; const cl = [0, 1, 2, 3].map((r) => P4[r] * v[0] + P4[4 + r] * v[1] + P4[8 + r] * v[2] + P4[12 + r]); return [cl[0] / cl[3], cl[1] / cl[3], cl[3]]; };
    for (const lens of ['perspective', 'parallel']) for (const aspect of [1.78, 1, 0.6]) {
      const mk = (fit) => SC.buildScene(THREE, { items: long, dir: [0.3, 0.4, 1], fit, lens }).camera(aspect);
      const f = pts.map((p) => ndc(mk('fill'), p)), sp = pts.map((p) => ndc(mk('sphere'), p));
      const ext = (n) => Math.max(...n.map((v) => Math.max(Math.abs(v[0]), Math.abs(v[1]))));
      ok(f.every((v) => v[2] > 0 && Math.abs(v[0]) <= 1 + 1e-9 && Math.abs(v[1]) <= 1 + 1e-9) && ext(f) > 0.9 && ext(f) <= 1 / 1.05 + 0.03 && ext(sp) <= ext(f) + 1e-9 && (aspect < 1.5 || ext(sp) < ext(f) - 0.1),
        `${lens}, aspect ${aspect}: Fill the picture keeps every vertex inside, reaches about 95 % of the frame, and never fills less than the sphere fit (a lot more in a wide picture)`, `${ext(f).toFixed(3)} vs ${ext(sp).toFixed(3)}`);
    }
    // the sphere fit is today's camera, exactly
    const ref = SC.frame({ center: sphS.stage.center, dir: [0.3, 0.4, 1], aspect: 1.5, lens: 'perspective' }), got = sphS.camera(1.5);
    ok(ref.world.every((v, i) => near(v, got.world[i])) && ref.proj.every((v, i) => near(v, got.proj[i])), 'Whole model, room to turn: the old sphere camera, unchanged');
    // a part's reduced points keep its bounds
    const R = SC.reducePoints(Float64Array.from({ length: 30000 }, (_, i) => Math.sin(i * 0.37) * 50 + (i % 3 === 0 ? 100 : 0)), 800);
    ok(R.length / 3 <= 800 && R.length > 30, 'a big part is cut down to its extreme vertices for the fit');
    // the floor
    ok(RF.floorLook('dark-studio') && RF.floorLook('softbox') === null && RF.floorLook('daylight') === null && RF.floorLook('overcast') === null && RF.floorLook('evening') === null, 'only Dark studio has a floor of its own');
    const fl = RF.floorLook('dark-studio'), lum = (c) => { const n = parseInt(c.slice(1), 16); return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };
    ok(lum(fl.color) < 0.15 && lum(fl.color) > 0.03 && fl.metal > 0 && fl.rough < 0.6, 'the Dark studio floor is dark (not black) and slightly shiny');
    ok(SC.buildScene(THREE, { items: long, floor: fl }).groundLook === fl && SC.buildScene(THREE, { items: long }).groundLook === undefined, 'the scene carries the floor only when one is given');
    // both engines read that floor: the path tracer's pack and the fast engine's source
    const PKm = await import(DEV + 'render/pt-pack.js');
    const rec = (sc) => PKm.materialRecord('__ground', RF.lightingSettings('dark-studio'), sc, null);
    ok(rec({ groundLook: fl }).some((v, i) => v !== rec({})[i]) && /groundLook/.test(fs.readFileSync(DEV + 'render/render-core.js', 'utf8')) && /groundLook/.test(fs.readFileSync(DEV + 'render/render-pt.js', 'utf8')), 'the floor reaches the path tracer\'s ground material and the fast and WebGL engines\' ground');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, what, extra = '') => { if (c) { pass++; console.log('  ok   ' + what); } else { fail++; console.log('  FAIL ' + what + (extra ? '  [' + extra + ']' : '')); } };
  await runOrs4RenderTests({ ok, section: (n) => console.log('\n== ' + n) });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
