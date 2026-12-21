/* SPDX-License-Identifier: Apache-2.0 */
/** MW.1127: a glowing color is written to the .glb with an emissive color and strength. Run: node tools/bimcraft-test/glb-glow-test.mjs (DOM-free). */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/bimcraft/dev');
const G = await import(path.join(APP, 'glb-bim.js'));
let good = 0, bad = 0;
const ok = (c, l, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + l + (!c && d ? ' (' + d + ')' : '')); };
const geo = (pos, idx) => ({ getAttribute: (n) => (n === 'position' ? { array: Float32Array.from(pos) } : n === 'normal' ? { array: Float32Array.from(pos.map((_, i) => (i % 3 === 2 ? 1 : 0))) } : undefined), index: { array: Uint32Array.from(idx) }, drawRange: { start: 0, count: Infinity } });
const quad = geo([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], [0, 1, 2, 0, 2, 3]);
const M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const scene = { items: [{ geometry: quad, matrix: M, look: '#e8a040', mi: 0 }, { geometry: quad, matrix: M, look: '#aeaaa3', mi: 0 }], looks: {}, defaultColor: '#e6e3dc' };
const out = await G.sceneGlb(scene, { settings: { looks: { '#e8a040': 'glow' }, glow: { '#e8a040': 3000 } } });
const j = G.readGlbJson(out.bytes);
const glow = j.materials.find((m) => m.emissiveFactor), plain = j.materials.find((m) => !m.emissiveFactor);
ok(!!glow && glow.emissiveFactor.length === 3 && glow.emissiveFactor[0] > glow.emissiveFactor[2], 'the glowing color has an emissive color (its own)', JSON.stringify(glow && glow.emissiveFactor));
ok(glow && glow.extensions.KHR_materials_emissive_strength.emissiveStrength === 30, 'emissive strength = 3000 cd/m² ÷ 100', JSON.stringify(glow && glow.extensions));
ok((j.extensionsUsed || []).includes('KHR_materials_emissive_strength'), 'the extension is listed in extensionsUsed');
ok(!!plain && !plain.extensions, 'another color has no emissive color and no extension');
const out2 = await G.sceneGlb(scene, { settings: { looks: { '#e8a040': 'glow' } } });
ok(G.readGlbJson(out2.bytes).materials.find((m) => m.emissiveFactor).extensions.KHR_materials_emissive_strength.emissiveStrength === 15, 'no brightness chosen: the default 1,500 → strength 15');
console.log(`\nglb-glow: ${good} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
