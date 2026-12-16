/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-qrcode.mjs — 0.15 MW.648: the QR code feature (qrcode.js, qrcode-mesh.js) on the mesh kernel, in Node with manifold-3d.
 * Defaults, the square size, refusals in words, volumes raised and cut against dark squares × square² × depth, closed solid, the underside,
 * file round trip and version.
 *   node tools/partcraft-test/test-qrcode.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), Q = await import(DEV + 'qrcode.js'), E = await import(DEV + 'qr-encode.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const volume = (mesh) => { const I = mesh.indices, p = mesh.positions; let v = 0; for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3; v += (p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])) / 6; } return v; };
const openEdges = (mesh) => { const m = new Map(), I = mesh.indices; for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const a = I[i + k], b = I[i + (k + 1) % 3], key = a < b ? a + ',' + b : b + ',' + a; m.set(key, (m.get(key) || 0) + 1); } return [...m.values()].filter((c) => c !== 2).length; };
const ys = (mesh) => { let lo = 1e9, hi = -1e9; for (let i = 1; i < mesh.positions.length; i += 3) { lo = Math.min(lo, mesh.positions[i]); hi = Math.max(hi, mesh.positions[i]); } return [lo, hi]; };
const plate = () => { const part = P.newPart('Q'); P.addFeature(part, 'shape', { kind: 'box', length: 40, width: 40, height: 3 }); return part; };
const base = volume(K.regenerate(plate(), M).mesh), [y0, y1] = ys(K.regenerate(plate(), M).mesh);
const TOP = { kind: 'fixed', n: [0, 1, 0], o: [0, y1, 0] };
const code = (props) => { const part = plate(); const f = P.addFeature(part, 'qrcode', { plane: TOP, text: 'https://getcadcraft.com', ...props }); const r = K.regenerate(part, M); return { part, f, r, x: r.results.get(f.id) }; };
const stable = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));
const dark = (text, ecc = 'M') => { const q = E.encodeQr(text, { ecc }); return q.modules.reduce((a, b) => a + b, 0); };

ok(Math.abs(base - 4800) < 1e-3, 'plate 40 x 40 x 3: ' + base);
{
  const part = P.newPart('D'); const f = P.addFeature(part, 'qrcode', {});
  ok(f.name === 'QRCode1' && f.size === 25 && f.depth === 0.6 && f.op === 'add' && f.ecc === 'M' && f.quiet === false && f.nozzle === 0.4 && f.lines === 2, 'defaults');
}
{
  const F = Q.qrcodeFacts({ text: 'https://getcadcraft.com', ecc: 'M', size: 25, quiet: false, nozzle: 0.4, lines: 2 });
  ok(F.version === 2 && F.modules === 25 && Math.abs(F.square - 1) < 1e-12 && F.least === 0.8 && Math.abs(F.minSize - 20) < 1e-12, 'version 2, 25 squares of 1 mm at 25 mm: ' + JSON.stringify(F));
}
for (const [props, sign, why] of [[{}, 1, 'raised'], [{ op: 'cut' }, -1, 'cut']]) {
  const { r, x } = code(props);
  ok(x.status === 'ok', why + ' builds: ' + (x.message || 'ok'));
  const hand = dark('https://getcadcraft.com') * 1 * 0.6, got = sign * (volume(r.mesh) - base);
  ok(got >= hand - 1e-4 && got < hand * 1.03, `${why}: volume change ${got.toFixed(3)} against dark squares × 1 mm² × 0.6 = ${hand.toFixed(3)}`);
  ok(Math.abs(got - x.info.qr.volume) < 2e-2, `${why}: the reported volume ${x.info.qr.volume.toFixed(3)} is the built one`);
  ok(openEdges(r.mesh) === 0, why + ': closed solid, no edge shared by more than two faces');
  ok(Math.abs(ys(r.mesh)[1] - (sign > 0 ? y1 + 0.6 : y1)) < 1e-5, why + ': top height ' + ys(r.mesh)[1]);
  ok(Math.abs(ys(r.mesh)[0] - y0) < 1e-6, why + ': the underside is untouched');
  ok(x.info.qr.margin === true, why + ': 4 blank squares of plate round it');
}
{
  const a = code({}), b = code({ text: 'SN-000123' });
  ok(b.x.status === 'ok' && Math.abs(volume(b.r.mesh) - volume(a.r.mesh)) > 1, 'another text makes another code');
  const t = code({ angle: 37, at: [2, -1] });
  ok(t.x.status === 'ok' && Math.abs(volume(t.r.mesh) - volume(a.r.mesh)) < 1e-2 && openEdges(t.r.mesh) === 0, 'turned and moved: same volume, closed: ' + (t.x.message || ''));
  const under = code({ plane: { kind: 'fixed', n: [0, 1, 0], o: [0, y0, 0] } });
  ok(under.x.status === 'ok' && under.x.info.qr.dir === -1 && Math.abs(ys(under.r.mesh)[0] - (y0 - 0.6)) < 1e-5 && Math.abs(ys(under.r.mesh)[1] - y1) < 1e-6, 'on the underside the squares stand out downward: ' + (under.x.message || ''));
  ok(code({ quiet: true, size: 30 }).x.status === 'ok', 'quiet border inside 30 mm builds (33 squares of 0.91 mm)');
}
const bad = (props, re, why) => { const { x } = code(props); ok(x.status === 'error' && re.test(x.message), `${why}: ${x.message || x.status}`); };
bad({ size: 8 }, /squares would be 0\.32 mm.*least is 0\.8 mm \(2 lines of 0\.4 mm\).*at least 20 mm/, 'size 8');
bad({ quiet: true }, /squares would be 0\.758 mm/, 'blank border inside 25 mm');
bad({ text: '' }, /Type the text or link/, 'no text');
bad({ text: 'x'.repeat(300) }, /too long.*300 bytes.*at most 213/, 'too long for version 10');
bad({ size: 41 }, /does not fit on one flat face/, 'larger than the plate');
bad({ at: [15, 0] }, /does not fit on one flat face/, 'over an edge');
bad({ plane: { kind: 'fixed', n: [0, 1, 0], o: [0, y1 + 5, 0] } }, /does not fit on one flat face/, 'a plane with no face');
bad({ op: 'cut', depth: 3 }, /as deep as the wall.*3 mm/, 'cut through');
bad({ op: 'cut', depth: 5 }, /as deep as the wall.*3 mm/, 'cut deeper than the plate');
ok(code({ op: 'cut', depth: 2.9 }).x.status === 'ok', 'a cut 2.9 deep in a 3 mm plate builds');
{
  const part = P.newPart('E'); const f = P.addFeature(part, 'qrcode', {}); const x = K.regenerate(part, M).results.get(f.id);
  ok(x.status === 'error' && /Make a solid first/.test(x.message), 'no solid: ' + x.message);
}
{
  const { part } = code({ text: 'https://example.com/manual', ecc: 'Q', op: 'cut', angle: 90, quiet: true, size: 37 });
  const j = JSON.parse(P.toJSON(part));
  ok(j.version === P.VERSION || j.version >= 58, 'file version ' + j.version);
  const back = P.readPart(j), g = back.features.find((f) => f.type === 'qrcode'), o = part.features.find((f) => f.type === 'qrcode');
  const diff = ['text', 'ecc', 'op', 'angle', 'quiet', 'size', 'depth', 'nozzle', 'lines', 'at', 'plane'].filter((k) => stable(g[k]) !== stable(o[k]));
  ok(!diff.length, 'round trip keeps every setting: ' + diff.map((k) => k + ' ' + JSON.stringify(o[k]) + ' -> ' + JSON.stringify(g[k])).join('; '));
  ok(P.fileVersion(plate()) < 58, 'a part with no code keeps its lower version');
  for (const k of [{ op: 'new' }, { size: -1 }, { lines: 0 }, { text: 7 }]) {
    const c = JSON.parse(JSON.stringify(j)); Object.assign(c.features.find((f) => f.type === 'qrcode'), k);
    let msg = ''; try { P.readPart(c); } catch (e) { msg = e.message; }
    ok(/QR code settings/.test(msg), 'bad file refused: ' + JSON.stringify(k) + ' ' + msg);
  }
}
{
  const PP = await import(DEV + 'part-props.js');
  const part = plate();
  PP.addField(part, { name: 'Serial' });
  PP.setValue(part, part.props.fields[0].id, '000123');
  part.params = { vars: [{ name: 'batch', expr: '3+4' }], links: [] };
  const f = P.addFeature(part, 'qrcode', { plane: TOP, text: 'SN-{serial}/{batch}' });
  const r = K.regenerate(part, M), x = r.results.get(f.id);
  ok(x.status === 'ok' && x.info.qr.text === 'SN-000123/7', 'names filled from a property and a parameter: ' + (x.message || x.info?.qr?.text));
  const plain = code({ text: 'SN-000123/7' });
  ok(Math.abs(volume(r.mesh) - volume(plain.r.mesh)) < 1e-2, 'the same code as the typed text');
  ok(Q.codeNamesUsed(part) && !Q.codeNamesUsed(plain.part), 'a property change knows to rebuild');
  ok(P.readPart(JSON.parse(P.toJSON(part))).features.find((g) => g.type === 'qrcode').text === 'SN-{serial}/{batch}', 'the file keeps the names, not the values');
  const PV = await import(DEV + 'pattern-values.js');
  const list = [{ type: 'qrcode', text: 'B{batch}-{batch}' }];
  PV.renameInValues(list, 'batch', 'lot');
  ok(list[0].text === 'B{lot}-{lot}', 'a renamed parameter is renamed in the text');
  PV.renameInValues(list, 'lot', '(7)');
  ok(list[0].text === 'B7-7', 'a removed parameter is written out as its value');
  bad({ text: 'SN-{nothing}' }, /called nothing/, 'a name with no value');
  ok(code({ text: '{"sn":1}' }).x.status === 'ok', 'braces that are not a name stay as written');
}
console.log(`partcraft qrcode: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
