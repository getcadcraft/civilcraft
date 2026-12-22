#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public_html');
const app = path.join(root, 'assets/apps/civilcraft/dev');
const { imports } = JSON.parse(fs.readFileSync(path.join(app, 'manifest.json'), 'utf8'));
registerHooks({
  resolve(specifier, context, next) {
    const mapped = imports[specifier];
    if (mapped) return { url: pathToFileURL(path.join(root, mapped)).href, shortCircuit: true };
    return next(specifier, context);
  },
});
const load = (file) => import(pathToFileURL(path.join(app, file)).href);
const i18n = await load('i18n.js');
const english = JSON.parse(fs.readFileSync(path.join(app, 'lang/en.json'), 'utf8'));
i18n.init({ strings: english });
const { Project } = await load('project.js');
const { mountFiles } = await load('files-ui.js');
const { createNative } = await load('ifc-native-ui.js');
const { kid, parseXml, textOf } = await load('xml.js');

function harness() {
  const noop = () => {};
  const status = [], downloads = new Map();
  const ctx = {
    project: new Project(), ui: {}, view: { invalidateScene: noop, fit: noop },
    gisLoad: async () => {}, gisReg: { extents: [], onProject: [], openers: [] }, refresh: noop, rebind: noop,
    say: (message) => status.push(message), busy: noop, confirmDiscard: async () => true,
    eg: () => ctx.project.eg(), graded: () => ctx.project.graded(),
    fileHost: { kind: 'browser', download: (blob, name) => downloads.set(name, new File([blob], name)) },
    nativeUi: async () => native,
  };
  const files = mountFiles(ctx);
  const native = createNative({
    host: ctx.fileHost, project: () => ctx.project, target: () => null,
    fileStem: files.fileStem, busy: noop, say: ctx.say,
    openProjectText: async (text, name) => {
      const was = ctx.project;
      await files.openProject(text, name);
      return ctx.project !== was;
    },
  });
  return {
    ctx, files, native, downloads, status,
    open: (xml) => files.openFile(new File([xml], 'synthetic.xml')),
    alignment() {
      const [a] = ctx.project.state.alignments;
      assert(a, 'the alignment opens through the file command');
      return ctx.project.alignment(a);
    },
  };
}

test('station equations warn once per affected alignment and leave geometry and start unchanged', async () => {
  const { readLandXml } = await load('landxml.js');
  const axis = (name, equations = '') => `<Alignment name="${name}" staStart="100" length="100">
    <CoordGeom><Line length="100"><Start>5700000 420000</Start><End>5700000 420100</End></Line></CoordGeom>
    ${equations}</Alignment>`;
  const file = (axes) => `<LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2">
    <Units><Metric linearUnit="meter"/></Units><Alignments name="Road">${axes}</Alignments></LandXML>`;
  // At internal station 160 the first equation would display 140. Moving staStart would also shift earlier labels.
  const back = '<StaEquation staInternal="150" staBack="150" staAhead="130" staIncrement="increasing"/>';
  const reverse = (before) => `<StaEquation staInternal="180" staBack="${before}" staAhead="170" staIncrement="decreasing"/>`;
  const xml = file(axis('AX', back + reverse(160)) + axis('Plain') + axis('BX', reverse(180)));
  for (const fast of [true, false]) {
    const control = readLandXml(file(axis('AX') + axis('Plain') + axis('BX')), { fast });
    assert.deepEqual(control.notes, []);
    const result = readLandXml(xml, { fast });
    assert.deepEqual(result.alignments, control.alignments);
    assert.equal(result.alignments[0].start, 100);
    assert.equal(result.notes.length, 2);
    assert.match(result.notes[0], /AX.*station equations/i);
    assert.match(result.notes[1], /BX.*station equations/i);
  }
  const h = harness();
  await h.open(file(axis('AX', back)));
  assert.match(h.ctx.lastReport.join(' '), /AX.*station equations/i);
});

const startStation = 1000;
const lengths = [100, 48, 72, 32, 120];
const curves = [[0, 0], [0, -1 / 120], [-1 / 120, -1 / 120], [-1 / 120, 0], [0, 0]];
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const xy = ({ x, y }) => ({ x, y });

// Independent Simpson integration of the exact heading integral of linear curvature.
function fixtureSegments() {
  let p = { x: 500321.25, y: 4876123.875, dir: 0.31 }, sta = startStation;
  return lengths.map((length, i) => {
    const [k0, k1] = curves[i], start = p, station = sta;
    const heading = (s) => start.dir + k0 * s + (k1 - k0) * s * s / (2 * length);
    const at = (s) => {
      const n = 256, ds = s / n;
      let x = 0, y = 0;
      for (let j = 0; j <= n; j++) {
        const weight = j === 0 || j === n ? 1 : j % 2 ? 4 : 2;
        x += weight * Math.cos(heading(j * ds));
        y += weight * Math.sin(heading(j * ds));
      }
      return { x: start.x + x * ds / 3, y: start.y + y * ds / 3, dir: heading(s) };
    };
    p = at(length);
    sta += length;
    return { station, length, at };
  });
}

const segments = fixtureSegments();
const roundPt = (p, digits) => ({ x: Number(p.x.toFixed(digits)), y: Number(p.y.toFixed(digits)) });

function readFixture(name) {
  return fs.readFileSync(new URL('../fixtures/formats/civilcraft/landxml/' + name + '.landxml', import.meta.url), 'utf8');
}

const exactSpiral = readFixture('spiral-arc-spiral-exact');
const roundedSpiral = readFixture('spiral-arc-spiral-rounded');
const corner = readFixture('right-angle-corner');
const alignmentBlock = (xml) => xml.match(/<Alignment\b[\s\S]*?<\/Alignment>/)[0];
const cornerAlignment = alignmentBlock(corner);

const withCorner = (xml) => xml.replace('</Alignments>', cornerAlignment + '\n</Alignments>');
const cornerWithLength = (length) => corner.replace('staStart="1010" length="10"', 'staStart="1010" length="' + length + '"');
const coherentCorner = (length) => cornerWithLength(length).replace('length="20"', 'length="' + (10 + Number(length)).toFixed(6) + '"');

function verifyShape(al, source, positionLimit, stationLimit, exported = false) {
  assert.deepEqual(al.elements.map((e) => e.type), ['line', 'spiral', 'arc', 'spiral', 'line']);
  const supplied = [...source.matchAll(/<(Start|End)>([^<]+)<\/\1>/g)].map(([, , text]) => sourcePoint(text));
  assert.equal(supplied.length, 2 * segments.length);
  const sourceStart = supplied[0], sourceEnd = supplied.at(-1);
  if (exported) {
    assert(distance(sourceStart, al.pointAt(al.start)) <= 0.000001);
    assert(distance(sourceEnd, al.pointAt(al.end)) <= 0.000001);
  } else {
    assert.deepEqual(xy(al.elements[0].p0), sourceStart);
    assert.deepEqual(xy(al.elements.at(-1).p1), sourceEnd);
    assert(distance(sourceStart, al.pointAt(al.start)) <= 1e-8);
    assert(distance(sourceEnd, al.pointAt(al.end)) <= 1e-8);
  }
  let worstPosition = 0, worstChainage = 0, worstJoin = 0;
  for (const [i, s] of segments.entries()) {
    const e = al.elements[i];
    worstChainage = Math.max(worstChainage, Math.abs(e.sta - s.station), Math.abs(e.sta + e.len - s.station - s.length));
    worstJoin = Math.max(worstJoin, distance(e.p0, supplied[2 * i]), distance(e.p1, supplied[2 * i + 1]));
    for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
      const d = s.length * fraction;
      worstPosition = Math.max(worstPosition, distance(al.pointAt(s.station + d), s.at(d)));
    }
  }
  console.log(JSON.stringify({ exported, worstPosition, worstChainage, worstJoin }));
  assert(worstChainage <= stationLimit, `maximum chainage residual ${worstChainage} m exceeds ${stationLimit} m`);
  assert(worstPosition <= positionLimit, `maximum fixed-station position residual ${worstPosition} m exceeds ${positionLimit} m`);
  assert(worstJoin <= positionLimit, `maximum element-end residual ${worstJoin} m exceeds ${positionLimit} m`);
  for (const s of segments) {
    const p = s.at(s.length / 2);
    for (const off of [-2, 2]) {
      const row = al.stationOffset(p.x + off * Math.sin(p.dir), p.y - off * Math.cos(p.dir));
      assert(Math.abs(row.off - off) <= positionLimit, `signed offset at ${s.station + s.length / 2}`);
      assert(Math.abs(row.sta - s.station - s.length / 2) <= positionLimit, 'measured station for offset point');
    }
  }
}

test('centimetre-rounded spiral joins fit within the bound, keeping endpoints through Save and LandXML export', async () => {
  const h = harness();
  await h.open(roundedSpiral);
  verifyShape(h.alignment(), roundedSpiral, 0.025, 0.025);
  assert.match(h.ctx.lastReport.join(' '), /adjusted.*supplied endpoints/i);

  const geometry = h.ctx.project.state.alignments[0];
  assert.equal(await h.files.saveProject(), true);
  const pair = [...h.downloads.values()];
  assert.deepEqual(pair.map((f) => path.extname(f.name)), ['.civilcraft', '.ifc']);
  const before = h.ctx.project;
  assert.equal(await h.native.openFiles(pair), true);
  assert.notEqual(h.ctx.project, before);
  assert.deepEqual(h.ctx.project.state.alignments[0].pis, geometry.pis);
  verifyShape(h.alignment(), roundedSpiral, 0.025, 0.025);

  h.files.exportLandXml();
  const output = [...h.downloads.values()].find((f) => f.name.endsWith('.xml'));
  assert(output, 'LandXML download');
  await h.files.openFile(output);
  verifyShape(h.alignment(), roundedSpiral, 0.025, 0.025, true);
});

test('exact curves and intentional whole-number line corners still open without a rounding notice', async () => {
  const h = harness();
  await h.open(withCorner(exactSpiral));
  verifyShape(h.alignment(), exactSpiral, 0.000005, 0.000005);
  assert(!h.ctx.lastReport?.some((s) => /adjusted|coordinate precision/i.test(s)));
  const a = h.ctx.project.alignment(h.ctx.project.state.alignments[1]);
  assert.equal(a.elements.length, 2);
  assert.deepEqual(xy(a.pointAt(1010)), { x: 500310, y: 4876100 });
  assert.deepEqual(xy(a.pointAt(1015)), { x: 500310, y: 4876105 });
  assert.equal(a.stationOffset(500312, 4876105).off, 2);
  h.files.exportLandXml();
  const output = [...h.downloads.values()].find((f) => f.name.endsWith('.xml'));
  await h.files.openFile(output);
  verifyShape(h.alignment(), exactSpiral, 0.000005, 0.000005, true);
  assert.equal(h.ctx.project.state.alignments.length, 2);
});

test('issue #10 identifies a disconnected line join and preserves the connected control', async () => {
  const h = harness();
  const disconnected = readFixture('issue-10-disconnected-join');
  const connected = disconnected.replace('<Start>0.20 100.00</Start>', '<Start>0.00 100.00</Start>');
  await h.files.openFile(new File([connected], 'join-test.landxml'));
  const al = h.alignment();
  assert.equal(al.length, 200);
  assert.deepEqual(al.elements.map((e) => [xy(e.p0), xy(e.p1)]), [
    [{ x: 0, y: 0 }, { x: 100, y: 0 }],
    [{ x: 100, y: 0 }, { x: 200, y: 0 }],
  ]);
  assert(!h.ctx.lastReport?.some((note) => /coordinate precision/i.test(note)));

  const before = h.ctx.project;
  await h.files.openFile(new File([disconnected], 'join-test.landxml'));
  assert.equal(h.ctx.project, before, 'the conflicting alignment leaves the current project open');
  assert.match(h.status.at(-1), /Join test.*was not imported: its element 2 starts 0\.200 m away.*east, north 100\.000, 0\.000/i);
});

const sharedJoinSource = readFixture('shared-join-length-conflict');
for (const [name, source] of [
  ['a line repair', sharedJoinSource],
  ['a line repair with the first length omitted', sharedJoinSource.replace(' length="20.0016"', '')],
  ['a coincident join with differently printed coordinates', sharedJoinSource.replace('0.004 100.000', '0.000 100.000')],
]) {
  test('shared join length constraints reject an impossible alignment after ' + name, async () => {
    const h = harness();
    await h.open(withCorner(source));
    assert.deepEqual(h.ctx.project.state.alignments.map((a) => a.name), ['Right-angle corner']);
    assert.match(h.ctx.lastReport.join(' '), /Shared join.*skipped.*coordinate precision/i);
  });
}

test('shared join length constraints keep a compatible measured alignment', async () => {
  const h = harness();
  await h.open(sharedJoinSource.replaceAll('20.0016', '20.0040').replace('50.0016003', '50.0040003'));
  const a = h.alignment();
  assert.deepEqual(a.pis.map(xy), [{ x: 100, y: -20 }, { x: 100, y: 0.004 }, { x: 130, y: 0 }]);
  assert(Math.abs(a.elements[0].len - 20.004) < 1e-9);
  assert(Math.abs(a.elements[1].sta - 20.004) < 1e-9);
  assert.match(h.ctx.lastReport.join(' '), /Shared join.*adjusted.*kept its supplied endpoints/i);
});

for (const [fixture, name, feasible] of [
  // The endpoint chord is at least 29.9990 m. The 29.9991 m control fits with both source ends shifted 0.45 mm.
  ['shared-join-total-conflict', 'Total below chord', (s) => s.replace('29.9988', '29.9991')],
  // The two lengths require northings above 0.00424 m and below 0.00376 m respectively.
  // The control fits at northings -20.0004, 0.0044 and 10.0004 m with one common easting.
  ['shared-join-pair-conflict', 'Incompatible line pair', (s) => s.replace('30.0016', '30.0008').replace('9.9968', '9.9960')],
]) {
  const source = readFixture(fixture);
  test('one shared position must fit all written values: ' + name, async () => {
    const h = harness();
    await h.open(withCorner(source));
    assert.deepEqual(h.ctx.project.state.alignments.map((a) => a.name), ['Right-angle corner']);
    const warning = h.ctx.lastReport.find((note) => note.includes(name));
    assert.match(warning, /skipped.*straight-line join could not be reconciled.*coordinate and measurement precision/i);
  });

  test('the nearby feasible control keeps its exact printed endpoints: ' + name, async () => {
    const h = harness(), xml = feasible(source);
    await h.open(xml);
    const al = verifySourceEndpoints(h, xml, ['line', 'line']);
    assert.deepEqual(xy(al.elements[0].p1), xy(al.elements[1].p0));
    assert(al.elements[0].p1.y >= 0.0035 && al.elements[0].p1.y <= 0.0045);
    assert.equal(al.start, 0);
    assert.equal(await h.files.saveProject(), true);
    assert.equal(await h.native.openFiles([...h.downloads.values()]), true);
    assert.deepEqual(h.alignment().pis.map(xy), al.pis.map(xy));
    h.files.exportLandXml();
    const exported = [...h.downloads.values()].find((f) => f.name.endsWith('.xml'));
    await verifyWriterReopen(h, exported, al, 10);
  });
}

test('a rounded total that permits the chord still cannot reconcile incompatible line lengths', async () => {
  const h = harness(), source = readFixture('shared-join-pair-conflict').replace('length="30.0016"', 'length="30.00"');
  await h.open(withCorner(source));
  assert.deepEqual(h.ctx.project.state.alignments.map((a) => a.name), ['Right-angle corner']);
  assert.match(h.ctx.lastReport.join(' '), /Incompatible line pair.*straight-line join could not be reconciled/i);
});

const exactJoinShortTotal = readFixture('exact-join-short-total');
test('exact joins cannot make an alignment shorter than the distance between its outer cells', async () => {
  const h = harness();
  // The written segment lengths sum to 19.860 m, but the outer easting cells are at least 19.900 m apart.
  await h.open(withCorner(exactJoinShortTotal));
  assert.deepEqual(h.ctx.project.state.alignments.map((a) => a.name), ['Right-angle corner']);
  assert.match(h.ctx.lastReport.join(' '), /Exact join total.*skipped.*coordinate precision/i);
});

for (const [total, leg, adjusted] of [
  ['19.900000', '9.9500', true],
  ['19.910000', '9.9550', true],
  ['20.000000', '10.0000', false],
]) {
  test('an exact join with feasible total ' + total + ' retains the printed endpoints', async () => {
    const h = harness();
    await h.open(exactJoinShortTotal.replace('19.860000', total).replaceAll('9.9300', leg));
    const geo = h.alignment();
    assert.deepEqual(geo.pis.map(xy), [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }]);
    assert.equal(geo.length, 20);
    assert.equal(h.ctx.lastReport.some((note) => note.includes('Exact join total')), adjusted);
  });
}

test('the outer chord check includes the rounding of the declared total', async () => {
  const h = harness();
  // A diagonal chord of about 19.923 m lies inside the 19.9 m length's rounding cell.
  const source = exactJoinShortTotal.replace('19.860000', '19.9').replaceAll(' length="9.9300"', '')
    .replaceAll('0 10.0', '0.5 10.0').replace('0 20.0', '1.0 20.0');
  await h.open(source);
  assert.equal(verifySourceEndpoints(h, source, ['line', 'line']).length, Math.hypot(20, 1));
});

test('a closed alignment can have a positive total with coincident outer cells', async () => {
  const h = harness();
  const { output, built } = exportAlignment(h, [
    { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 0, y: 0 },
  ]);
  await verifyWriterReopen(h, output, built, 10);
  assert.equal(h.alignment().length, 40);
});

const inBoundJoin = readFixture('in-bound-join-length-conflict');
for (const [gap, source, firstLength, secondLength] of [
  [10, inBoundJoin, '10.0100', '9.9900'],
  [20, inBoundJoin.replace('0.00 10.01', '0.00 10.02').replaceAll('10.0010', '10.0110').replace('9.9860', '9.9760'),
    '10.0200', '9.9800'],
]) {
  test('a ' + gap + ' mm snap inside the general fit bound still needs a feasible total', async () => {
    const h = harness();
    // Each length fits its own chord range. The 19.987 m total is shorter than the 19.990 m outer chord minimum.
    await h.open(withCorner(source));
    assert.deepEqual(h.ctx.project.state.alignments.map((a) => a.name), ['Right-angle corner']);
    assert.match(h.ctx.lastReport.join(' '), /In-bound join conflict.*straight-line join could not be reconciled/i);
  });

  test('the written cell centroid gives a feasible control for the ' + gap + ' mm snap', async () => {
    const h = harness();
    // The center of the shared cell gives both printed lengths with the exact printed outer endpoints.
    const clean = source.replace('19.987000', '20.000000')
      .replaceAll(gap === 10 ? '10.0010' : '10.0110', firstLength)
      .replace(gap === 10 ? '9.9860' : '9.9760', secondLength);
    await h.open(clean);
    const al = verifySourceEndpoints(h, clean, ['line', 'line']);
    assert.deepEqual(al.pis.map(xy), [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }]);
    assert.equal(al.length, 20);
    assert.equal(al.start, 0);
  });
}

test('a longer straight-line run accepts a direct witness for the repaired join', async () => {
  const h = harness();
  const source = readFixture('shared-join-total-conflict').replace('29.9988', '35.0000')
    .replace('</CoordGeom>', '<Line><Start>10.000 100.000</Start><End>15.000 100.000</End></Line></CoordGeom>');
  await h.open(source);
  const al = verifySourceEndpoints(h, source, ['line', 'line', 'line']);
  assert.deepEqual(xy(al.elements[0].p1), { x: 100, y: 0.004 });
  assert.equal(al.length, 35);
});

test('a longer in-bound repair can use the shared cell center as a direct witness', async () => {
  const h = harness();
  const source = inBoundJoin.replace('19.987000', '25.000000').replaceAll('10.0010', '10.0100').replace('9.9860', '9.9900')
    .replace('</CoordGeom>', '<Line staStart="20.0000" length="5.0000"><Start>0.00 20.00</Start><End>5.00 20.00</End></Line></CoordGeom>');
  await h.open(source);
  const al = verifySourceEndpoints(h, source, ['line', 'line', 'line']);
  assert.deepEqual(al.pis.map(xy), [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 5 }]);
  assert.equal(al.length, 25);
});

test('an in-bound line join can be proved after an arc without moving the saved join', async () => {
  const h = harness();
  const { output, built } = exportAlignment(h, [
    { x: 0, y: 0 }, { x: 100, y: 0, r: 10 }, { x: 100, y: 100 }, { x: 150.01, y: 100 }, { x: 180, y: 100 },
  ]);
  const rounded = roundAxes(await output.text(), 2, 2);
  const source = rounded.replace('<End>100.00 150.01</End>', '<End>100.00 150.0</End>');
  assert.notEqual(source, rounded);
  await h.open(source);
  const al = verifySourceEndpoints(h, source, ['line', 'arc', 'line', 'line', 'line']);
  assert.deepEqual(xy(al.pis.at(-2)), { x: 150, y: 100 });
  assert.equal(al.start, built.start);
  assert(Math.abs(al.length - built.length) < 1e-9);
});

test('a source-fit witness does not extend the output repair beyond the admitted 20 mm snap', async () => {
  const h = harness();
  const source = readFixture('shared-join-pair-conflict').replace('30.0016', '30.0008')
    .replaceAll('20.0048', '20.0208').replace('9.9968', '9.9800')
    .replace('0.00 100.000', '0.0 100.000').replace('0.004 100.000', '0.020 100.000');
  // A feasible witness has northings -20.0004, 0.0204 and 10.0004, with the same easting.
  await h.open(source);
  const al = verifySourceEndpoints(h, source, ['line', 'line']);
  assert.deepEqual(xy(al.elements[0].p1), { x: 100, y: 0.020 });
});

function capJoinSource(north, east, coarse, footUnit) {
  const x = Number(east), y = Number(north);
  const length = Math.hypot(x - 100, 20 + y) + Math.hypot(130 - x, y);
  const xml = sharedJoinSource.replace('50.0016003', length.toFixed(10))
    .replace(/<Line [^>]+>/g, '<Line>')
    .replace('<End>0.00 100.000</End>', '<End>' + coarse + '</End>')
    .replace('<Start>0.004 100.000</Start>', '<Start>' + north + ' ' + east + '</Start>');
  return footUnit ? xml.replace(/<Metric[^>]+\/>/, '<Imperial linearUnit="' + footUnit
    + '" areaUnit="squareFoot" volumeUnit="cubicFoot" temperatureUnit="fahrenheit" pressureUnit="inHG" diameterUnit="inch"/>') : xml;
}

for (const [label, north, east, coarse, footUnit, accepted] of [
  ['just below 20 mm', '0.019999', '100.000000', '0.0 100.0', '', true],
  ['exactly 20 mm',    '0.020000', '100.000000', '0.0 100.0', '', true],
  ['just above 20 mm', '0.020001', '100.000000', '0.0 100.0', '', false],
  ['40 mm',           '0.040000', '100.000000', '0.0 100.0', '', false],
  ['disjoint cells',   '0.006000', '100.000000', '0.00 100.0', '', false],
  ['0.04 ft',          '0.040000', '100.000000', '0.0 100.0', 'foot', true],
  ['0.04 US survey ft', '0.040000', '100.000000', '0.0 100.0', 'USSurveyFoot', true],
  // This diagonal is 19.999964 mm in international feet and 20.000004 mm in US survey feet.
  ['just below 20 mm in feet', '0.046398', '100.046398', '0.0 100.0', 'foot', true],
  ['just above 20 mm in survey feet', '0.046398', '100.046398', '0.0 100.0', 'USSurveyFoot', false],
  ['more than 20 mm in a foot file', '0.050000', '100.050000', '0.0 100.0', 'foot', false],
]) {
  test('a mixed-precision line repair checks the physical limit and interval overlap: ' + label, async () => {
    const h = harness(), before = h.ctx.project;
    await h.open(capJoinSource(north, east, coarse, footUnit));
    if (accepted) {
      assert.notEqual(h.ctx.project, before, h.status.at(-1));
      assert.deepEqual(h.alignment().pis.map(xy), [{ x: 100, y: -20 }, { x: Number(east), y: Number(north) }, { x: 130, y: 0 }]);
      assert.match(h.ctx.lastReport.join(' '), /Shared join.*adjusted.*kept its supplied endpoints/i);
    } else {
      assert.equal(h.ctx.project === before, true, 'the inconsistent alignment must leave the current project open');
      assert.match(h.status.at(-1), /Shared join.*was not imported: its element 2 starts/i);
    }
  });
}

test('a compatible mixed-precision line join persists through Open, Save and Export', async () => {
  const h = harness(), before = h.ctx.project;
  const xml = readFixture('issue-10-disconnected-join').replace('0.20 100.00', '0.004 100.00');
  await h.open(xml);
  assert.notEqual(h.ctx.project, before, h.status.at(-1));
  const points = [{ x: 0, y: 0 }, { x: 100, y: 0.004 }, { x: 200, y: 0 }];
  assert.deepEqual(h.alignment().pis.map(xy), points);
  assert.match(h.ctx.lastReport.join(' '), /was adjusted.*kept its supplied endpoints/i);
  assert.equal(await h.files.saveProject(), true);
  assert.equal(await h.native.openFiles([...h.downloads.values()]), true);
  assert.deepEqual(h.alignment().pis.map(xy), points);
  h.files.exportLandXml();
  const exported = [...h.downloads.values()].find(f => f.name.endsWith('.xml'));
  const prior = h.ctx.project;
  await h.files.openFile(exported);
  assert.notEqual(h.ctx.project, prior, h.status.at(-1));
  assert.deepEqual(h.alignment().pis.map(xy), points);
});

test('a rejected join reports physical distance even in kilometres or at submillimetre scale', async () => {
  const h = harness(), source = readFixture('issue-10-disconnected-join');
  for (const [xml, warning] of [
    [source.replace('linearUnit="meter"', 'linearUnit="kilometer"')
      .replace(/\blength="([^"]+)"/g, (_, n) => 'length="' + (Number(n) / 1000).toFixed(5) + '"')
      .replace(/(<(?:Start|End)>)([^<]*)/g, (_, tag, coords) => tag + coords.split(' ').map((n) => (Number(n) / 1000).toFixed(5)).join(' ')),
    /element 2 starts 0\.200 m away.*east, north 0\.100, 0\.000/i],
    [source.replace('<End>0.00 100.00</End>', '<End>0.00000 100.00000</End>')
      .replace('0.20 100.00', '0.00020 100.00000'), /element 2 starts 0\.0002 m away.*east, north 100\.000, 0\.000/i],
  ]) {
    const before = h.ctx.project;
    await h.open(xml);
    assert.equal(h.ctx.project, before);
    assert.match(h.status.at(-1), warning);
  }
});

test('a displacement present on both copies of a shared join refuses just that alignment', async () => {
  const h = harness();
  const join = '4876165.93 500462.99';
  assert.equal(roundedSpiral.split(join).length, 3, 'the fixture supplies the join twice');
  await h.open(withCorner(roundedSpiral.replaceAll(join, '4876165.93 500463.19')));
  assert.deepEqual(h.ctx.project.state.alignments.map((a) => a.name), ['Right-angle corner']);
  assert.match(h.ctx.lastReport.join(' '), /Synthetic S-A-S.*skipped.*coordinate precision/i);
});

for (const [conflict, original, replacement] of [
  ['length', 'staStart="1148" length="72"', 'staStart="1148" length="72.2"'],
  ['station', '<Curve staStart="1148"', '<Curve staStart="1148.2"'],
]) {
  test(`contradictory explicit element ${conflict} is refused even with unchanged coordinates`, async () => {
    const h = harness();
    const before = h.ctx.project;
    const source = roundedSpiral.replace(original, replacement);
    assert.notEqual(source, roundedSpiral);
    await h.open(source);
    assert(h.ctx.project === before, 'the refused file leaves the current project open');
    assert.match(h.status.at(-1), /no points, TIN surfaces or alignments.*Synthetic S-A-S.*skipped.*coordinate precision/i);
  });
}

for (const [conflict, original, replacement] of [
  ['total length', 'staStart="1000" length="372"', 'staStart="1000" length="372.2"'],
  ['center', '<Center>4876046.65 500476.16</Center>', '<Center>4876046.65 500476.36</Center>'],
  ['rotation', 'rot="cw" crvType="arc"', 'rot="ccw" crvType="arc"'],
]) {
  test(`contradictory alignment or curve ${conflict} is refused even with unchanged joins`, async () => {
    const h = harness();
    const before = h.ctx.project;
    const source = roundedSpiral.replace(original, replacement);
    assert.notEqual(source, roundedSpiral);
    await h.open(source);
    assert(h.ctx.project === before, 'the refused file leaves the current project open');
    assert.match(h.status.at(-1), /no points, TIN surfaces or alignments.*Synthetic S-A-S.*skipped.*coordinate precision/i);
  });
}

test('non-finite reconstructed station residuals refuse the alignment', async () => {
  const h = harness();
  const before = h.ctx.project;
  await h.open(readFixture('overflowing-alignment'));
  assert(h.ctx.project === before, 'the refused file leaves the current project open');
  assert.match(h.status.at(-1), /Overflow.*skipped.*coordinate precision/i);
});

test('integer coordinates at a large origin yield no broad tolerance', async () => {
  const h = harness();
  const before = h.ctx.project;
  await h.open(coherentCorner('10.25'));
  assert(h.ctx.project === before, 'the refused file leaves the current project open');
  assert.match(h.status.at(-1), /Right-angle corner.*skipped.*coordinate precision/i);
});

test('an isolated coarser coordinate does not overrule finer usable precision', async () => {
  const h = harness();
  const before = h.ctx.project;
  const source = corner.replace('<Start>4876100 500310</Start>', '<Start>4876100.015 500310</Start>')
    .replace('<End>4876110 500310</End>', '<End>4876110.001 500310</End>');
  await h.open(source);
  assert(h.ctx.project === before, 'the refused file leaves the current project open');
  assert.match(h.status.at(-1), /Right-angle corner.*element 2 starts 0\.015 m away.*east, north 500310\.000, 4876100\.000/i);
});

test('tenths explicitly supplied at distinct points allow a source-relative bound', async () => {
  const h = harness();
  const source = coherentCorner('10.07')
    .replaceAll('4876100 500300', '4876100.0 500300.0')
    .replaceAll('4876100 500310', '4876100.0 500310.0')
    .replaceAll('4876110 500310', '4876110.0 500310.0');
  await h.open(source);
  assert.equal(h.alignment().length, 20);
  assert.match(h.ctx.lastReport.join(' '), /adjusted.*supplied endpoints/i);
});

test('two copies of one coarsely written join do not widen the bound', async () => {
  const h = harness();
  const before = h.ctx.project;
  const source = coherentCorner('10.07').replaceAll('4876100 500310', '4876100.0 500310.0');
  await h.open(source);
  assert(h.ctx.project === before, 'the refused file leaves the current project open');
  assert.match(h.status.at(-1), /Right-angle corner.*skipped.*coordinate precision/i);
});

function exportSingleCurve(h, { r, tr, ls1 = 0, ls2 = 0, heading = 0.19, turn = 0.21, first = 900, last = 1000, origin = null, start = 1000 }) {
  const a = origin ?? { x: 500000.3345, y: 4876000.4321 };
  const b = { x: a.x + first * Math.cos(heading), y: a.y + first * Math.sin(heading), r, tr, ls1, ls2 };
  const c = { x: b.x + last * Math.cos(heading + turn), y: b.y + last * Math.sin(heading + turn) };
  return exportAlignment(h, [a, b, c], start);
}

function exportAlignment(h, pis, start = 1000) {
  h.ctx.project.change('Synthetic alignment', (s) => {
    s.units = 'm';
    s.alignments.push({ id: 'a1', name: 'Writer control', start, pis, pvis: [] });
  });
  const built = h.alignment();
  assert(built.ok);
  h.files.exportLandXml();
  const output = [...h.downloads.values()].find((f) => f.name.endsWith('.xml'));
  assert(output);
  return { output, built };
}

function serializedAlignment(xml) {
  return kid(kid(parseXml(xml), 'Alignments'), 'Alignment');
}

function checkWrittenMeasures({ attrs }, values) {
  for (const [name, value] of Object.entries(values)) {
    assert.equal(Number(attrs[name]), Number(value.toFixed(10)), name + ' uses the alignment coordinate precision');
  }
}

test('fresh LandXML preserves a fractional alignment start station', async () => {
  const h = harness();
  const r = 32.1234567, turn = 0.04, start = 1000.1234567;
  const run = r * (Math.tan(turn / 2) + turn * 0.45);
  const { output, built } = exportSingleCurve(h, {
    r, turn, start, heading: 0.18, first: run + 90, last: run + 125,
    ls1: r * turn * 0.36, origin: { x: 500000.33456789, y: 4876000.43212345 },
  });
  const alignment = serializedAlignment(await output.text());
  checkWrittenMeasures(alignment, { length: built.length, staStart: start });
  for (const [i, element] of kid(alignment, 'CoordGeom').children.entries()) {
    const e = built.elements[i];
    checkWrittenMeasures(element, { length: e.len, staStart: e.sta });
    if (e.type === 'arc') checkWrittenMeasures(element, { radius: e.r, chord: e.chord, tangent: e.T, external: e.E, midOrd: e.M });
    if (e.type === 'spiral') checkWrittenMeasures(element, {
      [e.io === 'in' ? 'radiusEnd' : 'radiusStart']: e.r,
      totalX: e.Xc, totalY: e.Yc, tanLong: e.tanLong, tanShort: e.tanShort, constant: Math.sqrt(e.r * e.Ls),
    });
  }
  await verifyWriterReopen(h, output, built, 10);
  assert.equal(h.alignment().start, start);
  assert.match(await output.text(), /<Alignment\b[^>]*staStart="1000\.1234567"/);
  assert(!h.ctx.lastReport?.some((note) => /adjusted/.test(note)));
});

const writerCases = [
  ['large radius arc', { r: 5000 }],
  ['one-sided entry spiral', { r: 500, ls1: 80 }],
  ['one-sided exit spiral', { r: 500, ls2: 80, heading: 0.43 }],
  ['shallow spiral pair', { r: 5000, ls1: 80, ls2: 80, heading: 0.43 }],
];
for (const [name, options] of writerCases) {
  test(`six-decimal export keeps an existing ${name} readable`, async () => {
    const h = harness(), { output, built } = exportSingleCurve(h, options);
    await verifyWriterReopen(h, await roundedWriterOutput(output), built, 6);
  });
}

for (const [unit, factor] of [['radians', Math.PI / 180], ['grads', 10 / 9], ['omitted', null]]) {
  test(`existing cubic writer output remains readable with ${unit} curve delta`, async () => {
    const h = harness(), { output } = exportSingleCurve(h, {
      r: 700, tr: 'cubic', ls1: 90, ls2: 90, heading: 0, turn: Math.atan2(250, 300),
      origin: { x: 0, y: 0 }, first: 400, last: Math.hypot(300, 250),
    });
    const before = h.ctx.project;
    const xml = (await (await roundedWriterOutput(output)).text())
      .replace('angularUnit="decimal degrees"', 'angularUnit="' + (factor === null ? 'decimal degrees' : unit) + '"')
      .replace(/ delta="([^"]+)"/, (_, degrees) => factor === null ? '' : ' delta="' + (Number(degrees) * factor) + '"')
      .replaceAll(/ theta="([^"]+)"/g, (attr, degrees) => factor === null ? attr : ' theta="' + (Number(degrees) * factor) + '"');
    await h.open(xml);
    assert(h.ctx.project !== before, 'the equivalent LandXML source opens as a new project');
    assert.equal(h.ctx.project.state.alignments[0].pis[1].tr, 'cubic');
  });
}

test('explicit spiral rotation must match its reconstructed turn', async () => {
  const h = harness(), before = h.ctx.project;
  const source = roundedSpiral.replace(/(<Spiral\b[^>]*\brot=")cw"/, '$1ccw"');
  assert.match(source, /<Spiral\b[^>]*\brot="ccw"/);
  await h.open(source);
  assert(h.ctx.project === before, 'a reversed spiral must not be drawn');
  assert.match(h.status.at(-1), /Synthetic S-A-S.*skipped.*coordinate precision/i);
});

for (const [attribute, value, place] of [
  ['length', 'INF', 'alignment'],
  ['length', '-1', 'alignment'],
  ['staStart', 'NaN', 'alignment'],
  ['length', 'INF', 'element'],
  ['length', '-1', 'element'],
  ['staStart', 'INF', 'element'],
]) {
  test(`explicit ${place} ${attribute}="${value}" is refused`, async () => {
    const h = harness(), before = h.ctx.project;
    const node = place === 'alignment' ? 'Alignment' : 'Line';
    const pattern = new RegExp(`(<${node} [^>]*\\b${attribute}=")[^"]+`);
    let source = corner.replace(pattern, '$1' + value);
    if (place === 'alignment' && attribute === 'staStart') {
      source = source.replace('staStart="1000"', 'staStart="0"').replace('staStart="1010"', 'staStart="10"');
    }
    assert(source.includes(`${attribute}="${value}"`));
    await h.open(source);
    assert(h.ctx.project === before, 'an explicit unusable constraint must not be treated as absent');
    assert.match(h.status.at(-1), /Right-angle corner.*skipped.*coordinate precision/i);
  });
}

for (const [length, accept] of [['10.010004', true], ['10.010006', false]]) {
  test(`centimetre coordinates ${accept ? 'accept' : 'refuse'} explicit length ${length} at the geometric chord boundary`, async () => {
    const h = harness(), before = h.ctx.project;
    const source = coherentCorner(length).replace(/(\d+) (\d+)/g, '$1.00 $2.00');
    await h.open(source);
    assert.equal(h.ctx.project !== before, accept);
    assert.match(accept ? h.ctx.lastReport.join(' ') : h.status.at(-1), /Right-angle corner.*coordinate precision/i);
  });
}

for (const [x, y] of [[1, 1], [10, 10], [100, 200]]) {
  test(`whole-coordinate diagonal to ${x}, ${y} survives the writer's independently rounded length`, async () => {
    const h = harness();
    const { output, built } = exportAlignment(h, [{ x: 0, y: 0 }, { x, y }]);
    const before = h.ctx.project;
    await h.files.openFile(output);
    assert(h.ctx.project !== before, 'the production file opens');
    const [line] = h.alignment().elements;
    assert.deepEqual(line.p0, { x: 0, y: 0 });
    assert.deepEqual(line.p1, { x, y });
    assert.equal(line.len, built.length);
    assert(!h.ctx.lastReport?.some((n) => /adjusted/.test(n)));
  });
}

test('scalar rounding cannot widen the XY guard', async () => {
  const h = harness(), before = h.ctx.project;
  const source = cornerWithLength('10.000000')
    .replace('<Start>4876100 500310</Start>', '<Start>4876100.000000200 500310.000000000</Start>');
  await h.open(source);
  assert(h.ctx.project === before, 'a 200 nm XY gap exceeds the 101 nm position limit');
  assert.match(h.status.at(-1), /Right-angle corner.*element 2 starts 0\.0000002[0-9]* m away.*east, north 500310\.000, 4876100\.000/i);
});

test('a short entry and two clothoids remain readable after the six-decimal writer', async () => {
  const h = harness();
  const { output, built } = exportSingleCurve(h, { r: 100, ls1: 10, ls2: 10, heading: 0.71, first: 30, last: 200 });
  await verifyWriterReopen(h, await roundedWriterOutput(output), built, 6);
});

test('two shallow R5000 arcs sharing a line remain readable after the six-decimal writer', async () => {
  const h = harness();
  const a = { x: 500000.3345, y: 4876000.4321 };
  const along = (p, len, h) => ({ x: p.x + len * Math.cos(h), y: p.y + len * Math.sin(h) });
  const b = { ...along(a, 900, 0.19), r: 5000 };
  const c = { ...along(b, 1200, 0.40), r: 5000 };
  const d = along(c, 1000, 0.61);
  const { output, built } = exportAlignment(h, [a, b, c, d]);
  await verifyWriterReopen(h, await roundedWriterOutput(output), built, 6);
});

async function roundedWriterOutput(file, digits = 6) {
  const source = await file.text();
  const round = (token) => Number.isFinite(Number(token)) ? Number(Number(token).toFixed(digits)) : token;
  const xml = source.replace(/(<(?:Start|End|PI|Center)>)([^<]+)/g, (_, tag, xy) =>
    tag + xy.split(' ').map(round).join(' '))
    .replace(/\b(length|radius|radiusStart|radiusEnd)="([^"]+)"/g, (_, key, value) => key + '="' + round(value) + '"');
  return new File([xml], file.name);
}

async function verifyWriterReopen(h, output, built, digits) {
  const before = h.ctx.project;
  await h.files.openFile(output);
  assert(h.ctx.project !== before, 'the production LandXML output opens as a new project');
  const back = h.alignment();
  assert.deepEqual(back.elements.map((e) => e.type), built.elements.map((e) => e.type));
  const rounded = (p) => ({ x: Number(p.x.toFixed(digits)), y: Number(p.y.toFixed(digits)) });
  assert.deepEqual(xy(back.pis[0]), rounded(built.pis[0]));
  assert.deepEqual(xy(back.pis.at(-1)), rounded(built.pis.at(-1)));
  for (const [i, e] of back.elements.entries()) {
    assert(distance(e.p0, built.elements[i].p0) <= 0.000004);
    assert(distance(e.p1, built.elements[i].p1) <= 0.000004);
    assert(Math.abs(e.sta - built.elements[i].sta) <= 0.000004);
  }
}

for (const [name, mutate] of [
  ['Curve PI shifted 20 m', (src) => src.replace(/(<Curve\b[^>]*>.*?<PI>[^ ]+ )([^<]+)/, (_, prefix, x) => prefix + (Number(x) + 20).toFixed(2))],
  ['entry Spiral radius incompatible with the arc', (src) => src.replace('radiusEnd="120"', 'radiusEnd="1200"')],
]) {
  test(`a supplied ${name} refuses only the affected alignment`, async () => {
    const h = harness(), changed = mutate(roundedSpiral);
    assert.notEqual(changed, roundedSpiral);
    await h.open(withCorner(changed));
    assert.deepEqual(h.ctx.project.state.alignments.map((a) => a.name), ['Right-angle corner']);
    assert.match(h.ctx.lastReport.join(' '), /Synthetic S-A-S.*skipped.*coordinate precision/i);
  });
}

test('a standalone writer arc allows only quantization-sized model end tangents', async () => {
  const h = harness(), length = 10 * Math.tan(0.65 / 2);
  const { output, built } = exportSingleCurve(h, { r: 10, turn: 0.65, first: length, last: length });
  assert.deepEqual(built.elements.map((e) => e.type), ['arc']);
  const legacy = await roundedWriterOutput(output);
  const eight = await roundedWriterOutput(output, 8);
  const samples = [[output, 10, 0.000000101], [eight, 8, 0.000000101], [legacy, 6, 0.000002501]];
  for (const [file, digits, tolerance] of samples) {
    const before = h.ctx.project;
    await h.files.openFile(file);
    assert(h.ctx.project !== before, `the ${digits}-place arc opens despite numerical end tangents`);
    const back = h.alignment();
    const significant = back.elements.filter((e) => e.type !== 'line' || e.len > tolerance);
    assert.deepEqual(significant.map((e) => e.type), ['arc']);
    assert(Math.abs(back.length - built.length) <= 0.000004);
    const start = roundPt(built.pis[0], digits), end = roundPt(built.pis.at(-1), digits);
    const { pis } = h.ctx.project.state.alignments[0];
    assert.deepEqual(xy(pis[0]), start);
    assert.deepEqual(xy(pis.at(-1)), end);
    assert(distance(back.elements[0].p0, start) <= 1e-9);
    assert(distance(back.elements.at(-1).p1, end) <= 1e-9);
  }

  const xml = await legacy.text();
  const changed = xml.replace(/(<Start>[^ ]+ )([^<]+)/, (_, prefix, x) => prefix + (Number(x) - 0.2).toFixed(6));
  assert.notEqual(changed, xml);
  const accepted = h.ctx.project;
  await h.open(changed);
  assert(h.ctx.project === accepted, 'an unmatched substantial tangent refuses the alignment');
});

test('a clockwise writer arc reopens with a zero-length numerical end line', async () => {
  const h = harness(), length = 100 * Math.tan(0.65 / 2);
  const { output, built } = exportSingleCurve(h, { r: 100, heading: 0.71, turn: -0.65, first: length, last: length });
  const xml = (await output.text()).replace(/(<Line staStart="1000" length=")[^"]+/, (_, prefix) => prefix + '0');
  assert.match(xml, /<Line staStart="1000" length="0">/);
  for (const [file, digits] of [[new File([xml], output.name), 10], [await roundedWriterOutput(output), 6]]) {
    const before = h.ctx.project;
    await h.files.openFile(file);
    assert(h.ctx.project !== before, 'the arc with a rounded-to-zero end line opens');
    const { pis } = h.ctx.project.state.alignments[0];
    assert.deepEqual(xy(pis[0]), roundPt(built.pis[0], digits));
    assert.deepEqual(xy(pis.at(-1)), roundPt(built.pis.at(-1), digits));
    const back = h.alignment();
    const significant = back.elements.filter((e) => e.type !== 'line' || e.len > 0.000002501);
    assert.deepEqual(significant.map((e) => e.type), ['arc']);
    assert(Math.abs(back.length - built.length) <= 0.000004);
  }

  const accepted = h.ctx.project;
  const endLine = '<Line staStart="1000" length="0">';
  const violations = [
    ['station', xml.replace(endLine, '<Line staStart="1000.2" length="0">')],
    ['length', xml.replace(endLine, '<Line staStart="1000" length="0.2">')],
    ['start', xml.replace(/(<Line[^>]*><Start>[^ ]+ )([^<]+)/, (_, prefix, x) => prefix + (Number(x) - 0.2).toFixed(6))],
  ];
  for (const [field, changed] of violations) {
    assert.notEqual(changed, xml);
    await h.open(changed);
    assert.equal(h.ctx.project, accepted, `a conflicting end-line ${field} refuses the alignment`);
  }
});

for (const [r, heading, turn, side] of [[100, 0.71, -0.65, 'start'], [12500, 0.19, -0.19, 'end'], [12500, 0.71, 0.19, 'end']]) {
  test('a ten-place standalone arc keeps its endpoints with a numerical ' + side + ' tangent, R' + r + ' turn ' + turn, async () => {
    const h = harness(), t = r * Math.tan(Math.abs(turn) / 2), start = 1000.1234567;
    const { output, built } = exportSingleCurve(h, { r, heading, turn, first: t, last: t, start });
    const xml = await output.text(), alignment = serializedAlignment(xml), geometry = kid(alignment, 'CoordGeom').children;
    const index = side === 'start' ? 0 : geometry.length - 1;
    assert.equal(geometry[index].name, 'Line');
    assert(built.elements[index].len > 0 && built.elements[index].len < 2e-9, 'fixture has a numerical rather than a design tangent');
    checkWrittenMeasures(geometry[index], { length: built.elements[index].len, staStart: built.elements[index].sta });
    assert(Number(geometry[index].attrs.length) > 0, 'the written tangent remains positive');

    const endpoints = [sourcePoint(textOf(kid(geometry[0], 'Start'))), sourcePoint(textOf(kid(geometry.at(-1), 'End')))];
    assert.deepEqual(endpoints, [roundPt(built.pis[0], 10), roundPt(built.pis.at(-1), 10)]);
    const source = h.ctx.project;
    await h.files.openFile(output);
    assert.notEqual(h.ctx.project, source, h.status.at(-1));
    const stored = h.ctx.project.state.alignments[0].pis;
    assert.deepEqual([xy(stored[0]), xy(stored.at(-1))], endpoints);
    const reopened = h.alignment(), [arc] = reopened.elements.filter((e) => e.type === 'arc');
    assert.equal(arc.ccw, turn > 0);
    assert.equal(reopened.start, start);
    assert(Math.abs(reopened.length - built.length) <= 4e-6);
    assert(distance(reopened.pointAt(reopened.start + reopened.length / 2), built.pointAt(start + built.length / 2)) <= 4e-6);

    const previous = h.ctx.project;
    const contradictory = xml.replace(/(<Line\b[^>]*?\blength=")[^"]+/, (_, prefix) => prefix + '0.2');
    assert.notEqual(contradictory, xml);
    await h.open(contradictory);
    assert.equal(h.ctx.project, previous);
    assert.match(h.status.at(-1), /skipped.*coordinate precision/i);

    assert.equal(await h.files.saveProject(), true);
    const pair = [...h.downloads.values()].filter((f) => /\.(civilcraft|ifc)$/.test(f.name));
    assert.equal(await h.native.openFiles(pair), true);
    assert.deepEqual(h.ctx.project.state.alignments[0].pis, stored);
    h.downloads.clear();
    h.files.exportLandXml();
    const exported = [...h.downloads.values()][0], beforeExportOpen = h.ctx.project;
    await h.files.openFile(exported);
    assert.notEqual(h.ctx.project, beforeExportOpen, h.status.at(-1));
    const saved = h.ctx.project.state.alignments[0].pis;
    assert.deepEqual([xy(saved[0]), xy(saved.at(-1))], endpoints);
  });
}

for (const [r, heading, turn] of [[10, 0.71, 0.19], [500, 1.21, 0.04], [500, 1.21, 0.19]]) {
  test('an arc with projected anchors fits its tangent intersection at R' + r + ' turn ' + turn, async () => {
    const h = harness(), t = r * Math.tan(turn / 2);
    const { output, built } = exportSingleCurve(h, { r, heading, turn, first: t, last: t });
    assert.deepEqual(built.elements.map((e) => e.type), ['arc']);
    const before = h.ctx.project;
    await h.files.openFile(output);
    assert.notEqual(h.ctx.project, before, h.status.at(-1));
    const back = h.alignment();
    assert.deepEqual(back.elements.filter((e) => e.len > 1e-7).map((e) => e.type), ['arc']);
    assert.deepEqual([xy(back.pis[0]), xy(back.pis.at(-1))], [roundPt(built.pis[0], 10), roundPt(built.pis.at(-1), 10)]);
    assert(Math.abs(back.length - built.length) <= 4e-6);
  });
}

test('a real short tangent stays a line beside a standalone-sized arc', async () => {
  const h = harness(), r = 100, turn = -0.65, t = r * Math.tan(Math.abs(turn) / 2);
  const { output, built } = exportSingleCurve(h, { r, heading: 0.71, turn, first: t + 0.0001, last: t + 0.0001 });
  assert.deepEqual(built.elements.map((e) => e.type), ['line', 'arc', 'line']);
  await verifyWriterReopen(h, output, built, 10);
});

for (const ls of [0, 10]) {
  test(`current writer preserves a shallow R500 alignment with ${ls} m spiral lengths`, async () => {
    const h = harness();
    const { output, built } = exportSingleCurve(h, { r: 500, ls1: ls, ls2: ls, heading: 0.71, turn: 0.05, first: 30, last: 30 });
    await verifyWriterReopen(h, output, built, 10);
    const older = await roundedWriterOutput(output);
    const before = h.ctx.project;
    await h.files.openFile(older);
    assert.notEqual(h.ctx.project, before);
    const rebuilt = verifySourceEndpoints(h, await older.text(), built.elements.map((e) => e.type));
    assert(Math.abs(rebuilt.length - built.length) < 0.00002);
  });
}

for (const [name, options] of [
  ['fractional arc radius', { r: 700.123456789 }],
  ['fractional cubic radius and physical lengths', { r: 700.123456789, tr: 'cubic', ls1: 90, ls2: 28.123456789, turn: 0.46 }],
]) {
  test(`current writer coordinates reopen with a ${name}`, async () => {
    const h = harness();
    const { output, built } = exportSingleCurve(h, options);
    await verifyWriterReopen(h, output, built, 10);
  });
}

test('current writer preserves the shallow R5000 spiral pair found in review', async () => {
  const h = harness();
  const { output, built } = exportAlignment(h, [
    { x: 500000.3345, y: 4876000.4321 },
    { x: 500136.859391624, y: 4876117.779157867, r: 5000, ls1: 25, ls2: 25 },
    { x: 500274.5971143227, y: 4876248.692177586 },
  ]);
  await verifyWriterReopen(h, output, built, 10);
});

test('a rounded independent length written without a decimal still reopens precise coordinates', async () => {
  const h = harness();
  const { output, built } = exportAlignment(h, [{ x: 0, y: 0 }, { x: 10.0000003, y: 0 }]);
  const mixed = (await output.text()).replaceAll(/length="10\.0000003"/g, 'length="10"');
  assert.match(mixed, /<Line [^>]*length="10"/);
  await verifyWriterReopen(h, new File([mixed], output.name), built, 10);
  const [line] = h.alignment().elements;
  assert.equal(line.len, 10.0000003);
  assert(!h.ctx.lastReport?.some((n) => /adjusted/.test(n)));
});

function sourcePoint(text) {
  const [y, x] = text.trim().split(/\s+/).map(Number);
  return { x, y };
}

const refinementReference = readFixture('spiral-refinement-reference');
const metresPerSurveyFoot = 1200 / 3937;

function roundedRefinementFile(unit, metresPerUnit, digits, reference = refinementReference) {
  const round = (value) => Number.isFinite(Number(value)) ? (Number(value) / metresPerUnit).toFixed(digits) : value;
  const xml = reference
    .replace(/(<(?:Start|End|PI|Center)>)([^<]+)/g, (_, tag, values) => tag + values.trim().split(/\s+/).map(round).join(' '))
    .replace(/\b(length|staStart|radius|radiusStart|radiusEnd|chord|tangent|external|midOrd|totalX|totalY|tanLong|tanShort|constant)="([^"]+)"/g,
      (_, key, value) => key + '="' + round(value) + '"');
  if (unit === 'meter' || unit === 'kilometer') return xml.replace('linearUnit="meter"', 'linearUnit="' + unit + '"');
  return xml.replace(/<Metric\b[^>]*\/>/, '<Imperial areaUnit="squareFoot" linearUnit="' + unit
    + '" volumeUnit="cubicYard" temperatureUnit="fahrenheit" pressureUnit="inHG" diameterUnit="inch" angularUnit="decimal degrees" directionUnit="decimal degrees"/>');
}

function connectedAlignment(metresPerUnit, digits, { lastDelta = 0, totalDelta = lastDelta } = {}) {
  const leg = (10 / metresPerUnit).toFixed(digits), zero = (0).toFixed(digits);
  const last = lastDelta ? (Number(leg) + lastDelta).toFixed(6) : leg;
  const total = (2 * Number(leg) + totalDelta).toFixed(totalDelta ? 6 : digits);
  return '<Alignment name="Connected control" staStart="0" length="' + total + '"><CoordGeom>'
    + '<Line staStart="0" length="' + leg + '"><Start>' + zero + ' ' + zero + '</Start><End>' + zero + ' ' + leg + '</End></Line>'
    + '<Line staStart="' + leg + '" length="' + last + '"><Start>' + zero + ' ' + leg + '</Start><End>' + leg + ' ' + leg + '</End></Line>'
    + '</CoordGeom></Alignment>';
}

function verifyRefinedSpiral(alignment, source, bound) {
  const points = [...source.matchAll(/<(Start|End)>([^<]+)<\/\1>/g)].map(([, , text]) => sourcePoint(text));
  const measures = [...source.matchAll(/<(?:Line|Spiral|Curve)\b[^>]*>/g)].map(([tag]) => ({
    station: Number(tag.match(/\bstaStart="([^"]+)"/)[1]),
    length: Number(tag.match(/\blength="([^"]+)"/)[1]),
  }));
  const center = sourcePoint(source.match(/<Center>([^<]+)<\/Center>/)[1]);
  assert.deepEqual(alignment.elements.map((element) => element.type), ['line', 'spiral', 'arc', 'spiral', 'line']);
  assert.deepEqual(xy(alignment.elements[0].p0), points[0]);
  assert.deepEqual(xy(alignment.elements.at(-1).p1), points.at(-1));
  let worstPosition = distance(center, alignment.elements[2].c), worstStation = 0, worstLength = 0;
  for (const [i, element] of alignment.elements.entries()) {
    worstPosition = Math.max(worstPosition, distance(element.p0, points[2 * i]), distance(element.p1, points[2 * i + 1]));
    worstStation = Math.max(worstStation, Math.abs(element.sta - measures[i].station));
    worstLength = Math.max(worstLength, Math.abs(element.len - measures[i].length));
  }
  assert(worstPosition <= bound + 1e-9, 'rebuilt points fit the written coordinates');
  assert(worstStation <= bound + 0.000000501, 'rebuilt stations fit the written stations');
  assert(worstLength <= bound + 0.000000501, 'rebuilt lengths fit the written lengths');
  return { worstPosition, worstStation, worstLength };
}

function refinementFaults(source, metresPerUnit, digits) {
  const defects = [];
  for (const mm of [200, 250]) {
    const change = (pattern) => source.replace(pattern, (_, prefix, value) =>
      prefix + (Number(value) + mm / (1000 * metresPerUnit)).toFixed(9));
    defects.push([mm + ' mm total length', change(/(<Alignment\b[^>]*\blength=")([^"]+)/)]);
    defects.push([mm + ' mm curve station', change(/(<Curve\b[^>]*\bstaStart=")([^"]+)/)]);
    if (digits === 1) continue;
    defects.push([mm + ' mm curve length', change(/(<Curve\b[^>]*\blength=")([^"]+)/)]);
    const [start, prefix, coords] = source.match(/(<Curve\b[^>]*>\s*<Start>)([^<]+)/);
    const [north, east] = coords.split(' ');
    const moved = north + ' ' + (Number(east) + mm / (1000 * metresPerUnit)).toFixed(digits);
    defects.push([mm + ' mm disconnected join', source.replace(start, prefix + moved)]);
    defects.push([mm + ' mm moved join', source.replaceAll('>' + coords + '<', '>' + moved + '<')]);
  }
  if (metresPerUnit === 1 && digits === 2) {
    for (const [i, value] of ['', '1,000', '100 m'].entries()) {
      const malformed = source.replace(/(<Curve\b[^>]*\blength=")[^"]+/, (_, prefix) => prefix + value);
      defects.push(['Malformed length ' + (i + 1), malformed]);
    }
  }
  return defects.map(([name, changed]) => {
    assert.notEqual(changed, source);
    return [name, changed.replace('name="Rounded spiral"', 'name="' + name + '"')];
  });
}

for (const [unit, metresPerUnit] of [['meter', 1], ['foot', 0.3048], ['USSurveyFoot', metresPerSurveyFoot]]) {
  for (const digits of [1, 2, 4]) {
    const bound = 2.5 * 10 ** -digits;
    const xml = roundedRefinementFile(unit, metresPerUnit, digits);
    const spiral = alignmentBlock(xml);
    const connected = connectedAlignment(metresPerUnit, digits);

    test(unit + ' at ' + digits + ' decimals keeps usable alignments and reports each rejected sibling', async () => {
      const h = harness();
      const faults = refinementFaults(spiral, metresPerUnit, digits);
      await h.open(xml.replace(spiral, spiral + faults.map(([, bad]) => bad).join('') + connected));
      const stored = h.ctx.project.state.alignments;
      const keepsSpiral = digits > 1 || unit === 'USSurveyFoot';
      assert.deepEqual(stored.map((a) => a.name), keepsSpiral ? ['Rounded spiral', 'Connected control'] : ['Connected control']);
      const report = h.ctx.lastReport;
      for (const [name] of faults) {
        const note = report.find((line) => line.includes('"' + name + '"'));
        if (name.endsWith('disconnected join')) assert.match(note, /was not imported: its element 3 starts \d+\.\d+ (?:m|ft) away.*east, north/i);
        else assert.match(note, /skipped.*coordinate precision/i);
      }
      assert(!report.some((note) => note.includes('"Connected control"')));
      const spiralNote = report.find((note) => note.includes('"Rounded spiral"'));
      if (keepsSpiral) {
        assert.match(spiralNote, /adjusted.*supplied endpoints/i);
        const result = verifyRefinedSpiral(h.ctx.project.alignment(stored[0]), spiral, bound);
        console.log(JSON.stringify({ unit, digits, ...result }));
      } else {
        assert.match(spiralNote, /skipped.*coordinate precision/i);
      }
    });

    test(unit + ' at ' + digits + ' decimals checks the length and chord limits in source units', async () => {
      const h = harness();
      const roundedLength = Number(connected.match(/\blength="([^"]+)"/)[1]);
      const quantum = 10 ** -digits, leg = roundedLength / 2;
      const chordBoundary = Math.hypot(leg + quantum, quantum) - leg;
      const fitBoundary = Math.min(bound, Math.hypot(0.1, 0.1) / metresPerUnit);
      const connectedFile = (options) => xml.replace(spiral, connectedAlignment(metresPerUnit, digits, options));
      const first = h.ctx.project;
      await h.open(connectedFile());
      const control = h.ctx.project;
      assert.notEqual(control, first);
      assert.equal(h.alignment().length, roundedLength);
      assert(!h.ctx.lastReport?.some((note) => /adjusted/.test(note)));
      await h.open(connectedFile({ totalDelta: fitBoundary }));
      assert.equal(h.ctx.project, control, 'the total conflicts with the individual lengths');
      await h.open(connectedFile({ lastDelta: Math.floor(chordBoundary * 1e6) / 1e6 }));
      const accepted = h.ctx.project;
      assert.notEqual(accepted, control);
      assert.equal(h.alignment().length, roundedLength);
      assert.match(h.ctx.lastReport.join(' '), /adjusted.*supplied endpoints/i);
      await h.open(connectedFile({ lastDelta: Math.ceil(chordBoundary * 1e6) / 1e6 + 0.000001 }));
      assert.equal(h.ctx.project, accepted);
      assert.match(h.status.at(-1), /skipped.*coordinate precision/i);
    });
  }
}

test('tenths coordinates still refuse a 250 mm line length contradiction', async () => {
  const h = harness(), before = h.ctx.project;
  const source = readFixture('tenths-line-length-conflict');
  const first = source.match(/<Line staStart="([^"]+)" length="([^"]+)"/);
  const second = source.match(/<Spiral\b[^>]*\bstaStart="([^"]+)"/);
  assert(Math.abs(Number(first[2]) - (Number(second[1]) - Number(first[1])) - 0.25) < 1e-10);
  await h.open(source);
  assert.equal(h.ctx.project, before);
  assert.match(h.status.at(-1), /skipped.*coordinate precision/i);
});

test('kilometre precision keeps the connected control and refuses a 250 mm curve length conflict', async () => {
  const h = harness();
  const source = readFixture('kilometre-curve-length-conflict');
  const curve = source.match(/<Curve\b[^>]*\blength="([^"]+)"[^>]*\bstaStart="([^"]+)"/);
  const next = source.match(/<\/Curve>\s*<Line staStart="([^"]+)"/);
  assert(Math.abs((Number(curve[1]) - (Number(next[1]) - Number(curve[2]))) * 1000 - 0.25) < 1e-10);
  await h.open(source.replace('</Alignments>', connectedAlignment(1000, 4) + '</Alignments>'));
  assert.deepEqual(h.ctx.project.state.alignments.map((a) => a.name), ['Connected control']);
  assert.match(h.ctx.lastReport.join(' '), /Kilometre contradiction.*skipped.*coordinate precision/i);
});

test('five-decimal kilometres qualify at the physical refinement ceiling', async () => {
  const h = harness();
  const xml = roundedRefinementFile('kilometer', 1000, 5);
  await h.open(xml);
  verifyRefinedSpiral(h.alignment(), alignmentBlock(xml), 0.000025);
  assert.match(h.ctx.lastReport.join(' '), /adjusted.*supplied endpoints/i);
});

function verifySourceEndpoints(h, xml, kinds) {
  const ends = [...alignmentBlock(xml).matchAll(/<(Start|End)>([^<]+)<\/\1>/g)].map(([, , text]) => sourcePoint(text));
  const geo = h.alignment();
  assert.deepEqual(geo.elements.map((element) => element.type), kinds);
  assert.deepEqual(xy(geo.elements[0].p0), ends[0]);
  assert.deepEqual(xy(geo.elements.at(-1).p1), ends.at(-1));
  assert.match(h.ctx.lastReport.join(' '), /adjusted.*supplied endpoints/i);
  return geo;
}

const shallowR = 11000.2345678, shallowTurn = -0.04;
const shallowTangent = shallowR * (Math.tan(-shallowTurn / 2) - shallowTurn * 0.45);
const shallowShapes = [
  ['arc', 0, 0, undefined, ['line', 'arc', 'line']],
  ['entry spiral', 0.36, 0, undefined, ['line', 'spiral', 'arc', 'line']],
  ['spiral pair', 0.25, 0.37, undefined, ['line', 'spiral', 'arc', 'spiral', 'line']],
  ['cubic pair', 0.17, 0.23, 'cubic', ['line', 'spiral', 'arc', 'spiral', 'line']],
];

for (const [unit, metresPerUnit, digits] of [
  ['foot', 0.3048, 2], ['USSurveyFoot', metresPerSurveyFoot, 2], ['USSurveyFoot', metresPerSurveyFoot, 4],
]) for (const [shape, entry, exit, tr, kinds] of shallowShapes) {
  test(`a ${digits}-place ${unit} file keeps the shallow ${shape} and a valid sibling`, async () => {
    const h = harness();
    const { output, built } = exportSingleCurve(h, {
      r: shallowR, turn: shallowTurn, heading: 0.18 + 5 / 17, first: shallowTangent + 90, last: shallowTangent + 400,
      ls1: -entry * shallowR * shallowTurn, ls2: -exit * shallowR * shallowTurn, tr, start: 1000.1234567,
      origin: { x: 501751.73956789, y: 4876000.43212345 },
    });
    const input = roundedRefinementFile(unit, metresPerUnit, digits, await output.text());
    const source = alignmentBlock(input);
    const conflicting = source.replace('name="Writer control"', 'name="Contradictory length"')
      .replace(/(<Curve\b[^>]*\blength=")([^"]+)/, (_, head, value) => head + (Number(value) + 0.25 / metresPerUnit).toFixed(9));
    await h.open(input.replace(source, source + conflicting + connectedAlignment(metresPerUnit, digits)));
    assert.deepEqual(h.ctx.project.state.alignments.map((item) => item.name), ['Writer control', 'Connected control']);
    const back = verifySourceEndpoints(h, source, kinds);
    const limit = 16 * 10 ** -digits * metresPerUnit;
    assert(Math.abs(back.length * metresPerUnit - built.length) <= limit);
    for (const [i, element] of back.elements.entries()) {
      const expected = built.elements[i];
      assert(Math.abs(element.sta * metresPerUnit - expected.sta) <= limit);
      assert(Math.hypot(element.p0.x * metresPerUnit - expected.p0.x, element.p0.y * metresPerUnit - expected.p0.y) <= limit);
    }
    assert.match(h.ctx.lastReport.join(' '), /Contradictory length.*skipped.*coordinate precision/i);
  });
}

const olderAlignment = readFixture('legacy-six-decimal-r7000');
for (const [unit, metresPerUnit] of [['meter', 1], ['foot', 0.3048], ['USSurveyFoot', metresPerSurveyFoot]]) {
  test(`earlier six-place ${unit} export opens without a writer-stamp exception`, async () => {
    const h = harness();
    // Round the feet controls directly in the source unit, avoiding a second rounding of already-quantized metres.
    let legacy = olderAlignment, expectedLength = 391.577348;
    if (unit !== 'meter') {
      const heading = Math.atan2(34.859644, 52.334850), turn = -1.17484263 * Math.PI / 180;
      const { output, built } = exportSingleCurve(h, {
        r: 7006.521512 / metresPerUnit, start: 3671.38 / metresPerUnit, heading, turn,
        first: 134.718315 / metresPerUnit, last: 256.864068 / metresPerUnit,
        origin: { x: 648173.955968 / metresPerUnit, y: 4950625.125784 / metresPerUnit },
      });
      expectedLength = built.length * metresPerUnit;
      legacy = roundedRefinementFile(unit, 1, 6, await output.text()).replace('name="Writer control"', 'name="Older six-decimal export"');
    }
    const input = legacy.replace(/<Application\b[^>]*\/>/, '');
    const kinds = ['line', 'arc', 'line'];
    const before = h.ctx.project;
    await h.open(input);
    assert.notEqual(h.ctx.project, before);
    const geo = verifySourceEndpoints(h, input, kinds);
    assert(Math.abs(geo.length * metresPerUnit - expectedLength) <= 0.00005);
    if (unit === 'meter') {
      const saved = h.ctx.project.state.alignments[0];
      assert.equal(await h.files.saveProject(), true);
      assert.equal(await h.native.openFiles([...h.downloads.values()]), true);
      assert.deepEqual(h.ctx.project.state.alignments[0].pis, saved.pis);
      h.files.exportLandXml();
      const output = [...h.downloads.values()].find((file) => file.name.endsWith('.xml'));
      assert(output);
      const prior = h.ctx.project;
      await h.files.openFile(output);
      assert.notEqual(h.ctx.project, prior);
      assert.deepEqual(h.alignment().elements.map((element) => element.type), kinds);
      assert.deepEqual(xy(h.alignment().elements[0].p0), xy(geo.elements[0].p0));
      assert.deepEqual(xy(h.alignment().elements.at(-1).p1), xy(geo.elements.at(-1).p1));
      assert.equal(h.alignment().start, geo.start);
    }
    const sibling = connectedAlignment(metresPerUnit, 6);
    for (const mm of [1, 3, 6]) {
      const contradict = (fragment) => fragment.replace(/(<Alignment\b[^>]*\blength=")([^"]+)/, (_, head, amount) =>
        head + (Number(amount) + mm / 1000 / metresPerUnit).toFixed(6));
      const a = alignmentBlock(legacy), bad = contradict(a) + contradict(sibling);
      const other = sibling.replace('Connected control', 'Unchanged sibling');
      await h.open(legacy.replace(a, bad + other));
      assert.deepEqual(h.ctx.project.state.alignments.map((item) => item.name), ['Unchanged sibling']);
      for (const name of ['Older six-decimal export', 'Connected control']) {
        assert.match(h.ctx.lastReport.find((line) => line.includes(name)), /skipped.*coordinate precision/i);
      }
    }
  });
}

for (const [name, fields] of [
  ['length', /\blength="([^"]+)"/g],
  ['station', /\bstaStart="([^"]+)"/g],
  ['radius', /\bradius(?:Start|End)?="([^"]+)"/g],
  ['length, station and radius', /\b(?:length|staStart|radius(?:Start|End)?)="([^"]+)"/g],
]) {
  test(`six-place coordinates open with independently rounded four-place ${name} fields`, async () => {
    const h = harness();
    const { output, built } = exportSingleCurve(h, {
      r: 500.9876543, ls1: 16.123483, ls2: 19.432317, start: 1000.1234567, heading: 0.43, turn: 0.19, tr: 'cubic',
    });
    const precise = roundedRefinementFile('meter', 1, 6, await output.text());
    const input = precise.replace(fields, (attribute, amount) =>
      Number.isFinite(Number(amount)) ? attribute.replace(amount, Number(amount).toFixed(4)) : attribute);
    await h.open(input);
    const geo = verifySourceEndpoints(h, input, built.elements.map((e) => e.type));
    assert.equal(geo.start, Number(input.match(/<Alignment\b[^>]*\bstaStart="([^"]+)"/)[1]));
    assert(Math.abs(geo.length - built.length) <= 0.00015);
    const actual = geo.elements.find((e) => e.type === 'arc');
    assert(Math.abs(actual.r - built.elements.find((e) => e.type === 'arc').r) <= 0.000051);
    const a = alignmentBlock(input);
    const contradiction = a.replace(/(<Curve\b[^>]*\bradius=")([^"]+)/, (_, head, amount) =>
      head + (Number(amount) + 0.0004).toFixed(4));
    await h.open(input.replace(a, contradiction + connectedAlignment(1, 6)));
    assert.deepEqual(h.ctx.project.state.alignments.map((item) => item.name), ['Connected control']);
    assert.match(h.ctx.lastReport.join(' '), /Writer control.*skipped.*coordinate precision/i);
  });
}

for (const [length, opens] of [[10.000049, true], [10.000055, false]]) {
  test(`a four-place line length checks the six-place endpoints at ${length} m`, async () => {
    const h = harness();
    const { output } = exportAlignment(h, [{ x: 0.123456, y: 0.654321 }, { x: 0.123456 + length, y: 0.654321 }]);
    const precise = roundedRefinementFile('meter', 1, 6, await output.text());
    const input = precise.replace(/\blength="[^"]+"/g, 'length="10.0000"');
    await h.open(input.replace('</Alignments>', connectedAlignment(1, 6) + '</Alignments>'));
    assert.deepEqual(h.ctx.project.state.alignments.map((item) => item.name),
      opens ? ['Writer control', 'Connected control'] : ['Connected control']);
    if (opens) {
      const geo = verifySourceEndpoints(h, input, ['line']);
      assert(Math.abs(geo.length - length) < 1e-12);
    } else {
      assert.match(h.ctx.lastReport.join(' '), /Writer control.*skipped.*coordinate precision/i);
    }
  });
}

test('different written precisions on adjoining curve fields must overlap', async () => {
  const h = harness();
  const { output, built } = exportSingleCurve(h, {
    r: 500.9876543, ls1: 16.123483, ls2: 19.432317, start: 1000.1234567, heading: 0.43, turn: 0.19,
  });
  const precise = roundedRefinementFile('meter', 1, 6, await output.text());
  const round = (tag, attr, digits) => (xml) => xml.replace(new RegExp(`(<${tag}\\b[^>]*\\b${attr}=")([^"]+)`),
    (_, head, n) => head + Number(n).toFixed(digits));
  const input = [
    round('Alignment', 'staStart', 2), round('Curve', 'radius', 2), round('Curve', 'length', 4), round('Spiral', 'length', 2),
    round('Spiral', 'staStart', 4), round('Line', 'length', 4),
  ].reduce((xml, change) => change(xml), precise);
  await h.open(input);
  const geo = verifySourceEndpoints(h, input, built.elements.map((e) => e.type));
  assert.equal(geo.start, 1000.12);
  assert(Math.abs(geo.elements.find((e) => e.type === 'arc').r - built.elements.find((e) => e.type === 'arc').r) <= 0.000001);
  assert(Math.abs(geo.length - built.length) <= 0.00002);

  const a = alignmentBlock(input);
  for (const [label, bad] of [
    ['nonoverlapping radius', a.replace('radius="500.99"', 'radius="501.00"')],
    ['hexadecimal radius', a.replace('radius="500.99"', 'radius="0x1f5"')],
    ['malformed tangent radius', a.replace('radiusStart="INF"', 'radiusStart="100 m"')],
    ['independently contradictory station', a.replace(/(<Curve\b[^>]*\bstaStart=")([^"]+)/, (_, head, n) => head + (Number(n) + 0.001).toFixed(6))],
  ]) {
    assert.notEqual(bad, a, label);
    await h.open(input.replace(a, bad + connectedAlignment(1, 6)));
    assert.deepEqual(h.ctx.project.state.alignments.map((item) => item.name), ['Connected control'], label);
    assert.match(h.ctx.lastReport.join(' '), /Writer control.*skipped.*coordinate precision/i);
  }
});

test('repeated import notices are deduplicated in their first occurrence order', async () => {
  const h = harness();
  const invalid = alignmentBlock(cornerWithLength('10.25'));
  const other = invalid.replace('Right-angle corner', 'Other conflict');
  await h.open(corner.replace(cornerAlignment, invalid + other + invalid + cornerAlignment));
  assert.deepEqual(h.ctx.project.state.alignments.map((item) => item.name), ['Right-angle corner']);
  const refused = h.ctx.lastReport.filter((note) => /skipped.*coordinate precision/i.test(note));
  assert.deepEqual(refused.map((note) => note.match(/"([^"]+)"/)[1]), ['Right-angle corner', 'Other conflict']);
});

function roundAxes(xml, northDigits, eastDigits) {
  return xml.replace(/(<(?:Start|End|PI|Center)>)([^<]+)/g, (_, tag, text) => {
    const { x, y } = sourcePoint(text);
    return tag + y.toFixed(northDigits) + ' ' + x.toFixed(eastDigits);
  });
}

for (const [northDigits, eastDigits] of [[6, 4], [4, 6]]) {
  test(`rounded curve retains six-place and four-place axes (N${northDigits}, E${eastDigits})`, async () => {
    const h = harness();
    const r = 2000.4567891, turn = -0.04, run = r * (Math.tan(-turn / 2) - turn * 0.45);
    const { output, built } = exportSingleCurve(h, {
      r, turn, first: run + 90, last: run + 290, heading: 0.18 + 3 / 17,
      ls1: r * 0.04 * 0.25, ls2: r * 0.04 * 0.37, start: 1000.1234567,
      origin: { x: 501051.17756789, y: 4876000.43212345 },
    });
    const input = roundAxes(await output.text(), northDigits, eastDigits);
    const source = alignmentBlock(input);
    const [, start] = source.match(/<Curve\b[^>]*>\s*<Start>([^<]+)<\/Start>/);
    const [north, east] = start.split(' ');
    const moved = northDigits === 6 ? (Number(north) + 0.001).toFixed(6) + ' ' + east
      : north + ' ' + (Number(east) + 0.001).toFixed(6);
    const other = source.replace('name="Writer control"', 'name="Moved on the fine axis"').replaceAll('>' + start + '<', '>' + moved + '<');
    await h.open(input.replace(source, source + other + connectedAlignment(1, 6)));
    assert.deepEqual(h.ctx.project.state.alignments.map((item) => item.name), ['Writer control', 'Connected control']);
    const geo = verifySourceEndpoints(h, source, built.elements.map((e) => e.type));
    assert(Math.abs(geo.length - built.length) <= 0.0002);
    assert.match(h.ctx.lastReport.join(' '), /Moved on the fine axis.*skipped.*coordinate precision/i);
  });
}

test('a line with differently rounded axes keeps its endpoints and derives its measured length', async () => {
  const h = harness();
  const { output } = exportAlignment(h, [{ x: 0.1234567, y: 0.654321 }, { x: 10.123491, y: 0.654321 }]);
  const input = roundAxes(await output.text(), 6, 4);
  const before = h.ctx.project;
  await h.open(input);
  assert.notEqual(h.ctx.project, before);
  assert.equal(verifySourceEndpoints(h, input, ['line']).length, 10);
});

test('an earlier shallow arc with short tangents remains readable at its printed outer anchors', async () => {
  const h = harness();
  const input = readFixture('legacy-shallow-short-tangents');
  const before = h.ctx.project;
  await h.open(input);
  assert.notEqual(h.ctx.project, before);
  const geo = verifySourceEndpoints(h, input, ['line', 'arc', 'line']);
  assert.equal(geo.start, 1000.123457);
  const center = sourcePoint(input.match(/<Center>([^<]+)<\/Center>/)[1]);
  assert(distance(geo.elements[1].c, center) < 0.00025);
  assert(Math.abs(geo.length - 24.999999) < 0.00025);

  const source = alignmentBlock(input);
  for (const mm of [1, 3, 6]) {
    const bad = source.replace(/(<Alignment\b[^>]*\blength=")([^"]+)/, (_, head, n) =>
      head + (Number(n) + mm / 1000).toFixed(6));
    await h.open(input.replace(source, bad + connectedAlignment(1, 6)));
    assert.deepEqual(h.ctx.project.state.alignments.map((a) => a.name), ['Connected control']);
    assert.match(h.ctx.lastReport.join(' '), /Legacy shallow short tangents.*skipped.*coordinate precision/i);
  }
});

for (const [unit, factor] of [['meter', 1], ['foot', 0.3048], ['USSurveyFoot', metresPerSurveyFoot]]) {
  for (const constraint of ['outer length', 'explicit stations']) {
    test(`independent ${unit} ${constraint} refuse fifty 6 mm segment errors`, async () => {
      const h = harness();
      const input = roundedRefinementFile(unit, factor, 2);
      const source = alignmentBlock(input);
      const total = constraint === 'outer length' ? ' length="50.000000"' : '';
      const lines = (drift) => Array.from({ length: 50 }, (_, i) => {
        const station = ` staStart="${i}.000000"`;
        return `<Line${station} length="${(1 + drift / factor).toFixed(6)}"><Start>100.00 ${i}.00</Start><End>100.00 ${i + 1}.00</End></Line>`;
      }).join('');
      const block = (name, drift) => `<Alignment name="${name}" staStart="0.000000"${total}><CoordGeom>${lines(drift)}</CoordGeom></Alignment>`;
      await h.open(input.replace(source, block('Consistent chain', 0) + block('Contradictory chain', 0.006)));
      assert.deepEqual(h.ctx.project.state.alignments.map((a) => a.name), ['Consistent chain']);
      assert.equal(h.alignment().length, 50);
      assert.match(h.ctx.lastReport.join(' '), /Contradictory chain.*skipped.*coordinate precision/i);
    });
  }
}

const decimetreCorner = corner.replace(/(\d+) (\d+)/g, '$1.0 $2.0');
for (const [shift, opens] of [['.1', true], ['.2', false]]) {
  test(`an axial ${shift} m join in decimetre coordinates checks the rounded positions`, async () => {
    const h = harness();
    const changed = decimetreCorner.replace('<Start>4876100.0 500310.0</Start>', `<Start>4876100${shift} 500310.0</Start>`);
    assert.notEqual(changed, decimetreCorner);
    await h.open(changed.replace('</Alignments>', connectedAlignment(1, 1) + '</Alignments>'));
    assert.deepEqual(h.ctx.project.state.alignments.map((a) => a.name),
      opens ? ['Right-angle corner', 'Connected control'] : ['Connected control']);
    if (opens) assert.match(h.ctx.lastReport.join(' '), /Right-angle corner.*adjusted.*supplied endpoints/i);
    else assert.match(h.ctx.lastReport.join(' '), /Right-angle corner.*was not imported: its element 2 starts 0\.200 m away.*east, north 500310\.000, 4876100\.000/i);
  });
}

for (const reportLengths of [true, false]) {
  test(`a 250 mm total-length error in decimetre coordinates is refused ${reportLengths ? 'with' : 'without'} segment lengths`, async () => {
    const h = harness();
    const source = alignmentBlock(decimetreCorner);
    const input = (reportLengths ? source : source.replace(/(<Line\b[^>]*?) length="[^"]+"/g, '$1'))
      .replace('length="20"', 'length="20.250000"');
    await h.open(decimetreCorner.replace(source, input + connectedAlignment(1, 1)));
    assert.deepEqual(h.ctx.project.state.alignments.map((a) => a.name), ['Connected control']);
    assert.match(h.ctx.lastReport.join(' '), /Right-angle corner.*skipped.*coordinate precision/i);
  });
}

for (const [total, opens] of [['20.000001', true], ['20.000002', false]]) {
  test(`a six-place declared total ${total} uses the scalar rounding intervals with centimetre coordinates`, async () => {
    const h = harness();
    const source = alignmentBlock(decimetreCorner).replace(/(<(?:Start|End)>)([^<]+)/g,
      (_, prefix, coords) => prefix + coords.split(' ').map((n) => Number(n).toFixed(2)).join(' '));
    const input = source.replaceAll('length="10"', 'length="10.000000"').replace('length="20"', `length="${total}"`);
    await h.open(decimetreCorner.replace(alignmentBlock(decimetreCorner), input + connectedAlignment(1, 2)));
    assert.deepEqual(h.ctx.project.state.alignments.map((a) => a.name),
      opens ? ['Right-angle corner', 'Connected control'] : ['Connected control']);
  });
}

for (const [r, turn, radiusIndex, angleIndex, cubic] of [
  [32.1234567, 0.04, 0, 0, false], [125.8765432, -0.61, 1, 2, true],
]) {
  test(`a decimetre curve checks independently declared geometry at radius ${r}`, async () => {
    const h = harness();
    const angle = Math.abs(turn), run = r * (Math.tan(angle / 2) + angle * 0.45);
    const { output } = exportSingleCurve(h, {
      r, turn, first: run + 90 + angleIndex * 45, last: run + 125 + radiusIndex * 55,
      heading: [0.18, -0.37, 0.71][angleIndex] + radiusIndex / 17, start: 1000.1234567,
      origin: { x: 500000.33456789 + radiusIndex * 350.281, y: 4876000.43212345 + angleIndex * 330.409 },
      ...(cubic ? { tr: 'cubic', ls1: r * angle * 0.17, ls2: r * angle * 0.23 } : {}),
    });
    const xml = roundedRefinementFile('meter', 1, 1, await output.text());
    const source = alignmentBlock(xml);
    let bad = source.replace('name="Writer control"', 'name="Decimetre conflict"');
    if (cubic) {
      const [, start] = source.match(/<Curve\b[^>]*>\s*<Start>([^<]+)<\/Start>/);
      const [north, east] = start.split(' ');
      const moved = north + ' ' + (Number(east) + 0.2).toFixed(1);
      bad = bad.replaceAll('>' + start + '<', '>' + moved + '<');
    } else {
      bad = bad.replace(/(<Alignment\b[^>]*\blength=")([^"]+)/, (_, head, n) => head + (Number(n) + 0.25).toFixed(9));
    }
    await h.open(xml.replace(source, source + bad + connectedAlignment(1, 1)));
    assert.deepEqual(h.ctx.project.state.alignments.map((a) => a.name), ['Writer control', 'Connected control']);
    const kinds = cubic ? ['line', 'spiral', 'arc', 'spiral', 'line'] : ['line', 'arc', 'line'];
    verifySourceEndpoints(h, source, kinds);
    assert.match(h.ctx.lastReport.join(' '), /Decimetre conflict.*skipped.*coordinate precision/i);
  });
}

test('a clean decimetre alignment can have more than four curves', async () => {
  const h = harness(), pis = [{ x: 500050.414, y: 4876100.332 }];
  for (let i = 0; i < 6; i++) {
    const from = pis.at(-1), angle = i % 2 ? 0.39 : 0.11;
    pis.push({ x: from.x + 81 * Math.cos(angle), y: from.y + 81 * Math.sin(angle), r: i < 5 ? 18.1 : 0 });
  }
  const { output, built } = exportAlignment(h, pis, 1000.1234567);
  const xml = roundedRefinementFile('meter', 1, 1, await output.text());
  const before = h.ctx.project;
  await h.open(xml);
  assert.notEqual(h.ctx.project, before);
  const geo = verifySourceEndpoints(h, xml, built.elements.map((el) => el.type));
  assert.equal(geo.curves.length, 5);
});

async function shortDecimetreCurve(h, entry = false) {
  const r = 32.1234567, turn = 0.04;
  const run = r * (Math.tan(turn / 2) + turn * 0.45);
  const { output } = exportSingleCurve(h, {
    r, turn, heading: 0.18, first: run + 90, last: run + 125, start: 1000.1234567,
    ls1: entry ? r * turn * 0.36 : 0, origin: { x: 500000.33456789, y: 4876000.43212345 },
  });
  const xml = roundedRefinementFile('meter', 1, 1, await output.text());
  assert.match(xml, /<Alignment\b[^>]*length="217\.4"/);
  return xml;
}

const changedTotal = (source) => source.replace('length="217.4"', 'length="217.600000000"');
function withSweep(xml, unit, value) {
  return xml.replace(' angularUnit="decimal degrees"', unit === undefined ? '' : ' angularUnit="' + unit + '"')
    .replace('directionUnit="decimal degrees"', 'directionUnit="grads"')
    .replace(/ delta="[^"]+"/, value === undefined ? '' : ' delta="' + value + '"');
}

for (const [unit, sweep, clockwise = false] of [
  ['decimal degrees', '2.29183118'],
  ['radians', '0.040000000000'],
  ['grads', (0.04 * 200 / Math.PI).toFixed(11)],
  ['decimal dd.mm.ss', '2.173059224988'],
  [undefined, '4.0000000000e-2'],
  ['decimal degrees', '-2.29183118', true],
]) {
  test(`the supplied ${clockwise ? 'clockwise signed ' : ''}${unit ?? 'default radian'} sweep caps the declared arc total`, async () => {
    const h = harness();
    let xml = await shortDecimetreCurve(h);
    if (clockwise) xml = xml.replace('rot="ccw"', 'rot="cw"').replace(/(<(?:Start|End|PI|Center)>)(\d)/g, '$1-$2');
    xml = withSweep(xml, unit, sweep);
    const control = alignmentBlock(xml);
    const bad = changedTotal(control).replace('Writer control', 'Impossible arc total');
    await h.open(xml.replace(control, control + bad + connectedAlignment(1, 1)));
    assert.deepEqual(h.ctx.project.state.alignments.map((a) => a.name), ['Writer control', 'Connected control']);
    const geo = verifySourceEndpoints(h, control, ['line', 'arc', 'line']);
    assert.equal(geo.elements[1].ccw, !clockwise);
    assert.match(h.ctx.lastReport.join(' '), /Impossible arc total.*skipped.*coordinate precision/i);
  });
}

test('the 217.6 m decimetre total remains readable with a separately rounded entry clothoid', async () => {
  const h = harness();
  const input = changedTotal(await shortDecimetreCurve(h, true));
  const prior = h.ctx.project;
  await h.open(input);
  assert.notEqual(h.ctx.project, prior);
  verifySourceEndpoints(h, input, ['line', 'spiral', 'arc', 'line']);
});

test('a loosely written delta can still overlap the rounded arc length range', async () => {
  const h = harness();
  const input = changedTotal(withSweep(await shortDecimetreCurve(h), 'decimal degrees', '2.3'));
  const prior = h.ctx.project;
  await h.open(input);
  assert.notEqual(h.ctx.project, prior);
  verifySourceEndpoints(h, input, ['line', 'arc', 'line']);
});

test('the arc guard uses the declared angular unit and rejects an unreadable sweep', async () => {
  const h = harness(), xml = await shortDecimetreCurve(h);
  for (const [label, unit, value] of [
    ['wrong declared unit', 'grads', '2.29183118'],
    ['unknown unit', 'mil', '2.29183118'],
    ['malformed angle', 'decimal degrees', '2.29183118 degrees'],
  ]) {
    const input = withSweep(xml, unit, value);
    const bad = alignmentBlock(input).replace('Writer control', 'Bad sweep');
    await h.open(input.replace(alignmentBlock(input), bad + connectedAlignment(1, 1)));
    assert.deepEqual(h.ctx.project.state.alignments.map((a) => a.name), ['Connected control'], label);
    assert.match(h.ctx.lastReport.join(' '), /Bad sweep.*skipped.*coordinate precision/i, label);
  }
});

test('an absent sweep or a chord-type Curve leaves the existing geometry check in use', async () => {
  const h = harness(), xml = await shortDecimetreCurve(h);
  for (const input of [withSweep(xml, 'mil', undefined), withSweep(xml, 'radians', '1').replace('crvType="arc"', 'crvType="chord"')]) {
    const before = h.ctx.project;
    await h.open(input);
    assert.notEqual(h.ctx.project, before);
    verifySourceEndpoints(h, input, ['line', 'arc', 'line']);
  }
});

function twoPlaceStraight(length, declaredSegment = true) {
  return `<Alignment name="Straight" length="${length}" staStart="0"><CoordGeom><Line staStart="0"${declaredSegment ? ' length="' + length + '"' : ''}><Start>0.00 0.00</Start><End>0.00 10.00</End></Line></CoordGeom></Alignment>`;
}

for (const [length, opens, declaredSegment = true] of [
  ['10.010004', true], ['10.010006', false], ['9.990001', true], ['9.989999', false],
  ['10.025000', false], ['10.025000', false, false],
]) {
  test(`the centimetre straight checks ${length} m against its endpoint cells ${declaredSegment ? 'with' : 'without'} a segment length`, async () => {
    const h = harness();
    await h.open(corner.replace(cornerAlignment, twoPlaceStraight(length, declaredSegment) + connectedAlignment(1, 2)));
    assert.deepEqual(h.ctx.project.state.alignments.map((a) => a.name), opens ? ['Straight', 'Connected control'] : ['Connected control']);
    if (opens) {
      assert.equal(h.alignment().length, 10);
      assert.deepEqual(xy(h.alignment().elements[0].p0), { x: 0, y: 0 });
      assert.deepEqual(xy(h.alignment().elements[0].p1), { x: 10, y: 0 });
      assert.match(h.ctx.lastReport.join(' '), /Straight.*adjusted.*supplied endpoints/i);
    } else assert.match(h.ctx.lastReport.join(' '), /Straight.*skipped.*coordinate precision/i);
  });
}

const radiusFromEndpoints = readFixture('rounded-arc-without-radius');

test('an omitted arc radius is constrained by both distances to the printed center', async () => {
  const h = harness(), control = alignmentBlock(radiusFromEndpoints);
  assert(!/<Curve\b[^>]*\bradius=/.test(control));
  const lengths = ['217.592000000', '217.600000000'];
  // The first total is above the end-to-center limit but below the start-to-center limit.
  const bad = (length) => control.replace('length="217.4"', `length="${length}"`)
    .replace('Radius from endpoints', `Conflicting total ${length}`);
  const zero = bad(lengths[1]).replace('crvType="arc"', 'crvType="arc" radius="0"')
    .replace('Conflicting total ' + lengths[1], 'Conflicting total with zero radius');
  await h.open(radiusFromEndpoints.replace(control, control + lengths.map(bad).join('') + zero + connectedAlignment(1, 1)));
  assert.deepEqual(h.ctx.project.state.alignments.map((a) => a.name), ['Radius from endpoints', 'Connected control']);
  verifySourceEndpoints(h, control, ['line', 'arc', 'line']);
  for (const label of [...lengths, 'with zero radius']) {
    const note = h.ctx.lastReport.find((m) => m.includes(`"Conflicting total ${label}"`));
    assert.match(note, /skipped.*coordinate precision.*curve radii.*sweep angles/i);
  }
});

const withoutCurveRadius = (xml) => xml.replace(/(<Curve\b[^>]*?) radius="[^"]+"/, '$1');
const withoutCenter = (xml) => xml.replace(/<Center>[^<]+<\/Center>/, '');
for (const [label, xml] of [
  ['no radius or sweep', radiusFromEndpoints.replace(/ delta="[^"]+"/, '')],
  ['a radius and sweep with no center', withoutCenter(radiusFromEndpoints.replace('crvType="arc"', 'crvType="arc" radius="32.1"'))],
  ['two transitions with no arc radius or center', withoutCenter(withoutCurveRadius(refinementReference))],
  ['mixed coordinate precision with no radius', withoutCurveRadius(olderAlignment)],
]) {
  test(`a supported source with ${label} keeps its endpoints`, async () => {
    const h = harness(), before = h.ctx.project;
    await h.open(xml);
    assert.notEqual(h.ctx.project, before);
    const [alignment] = h.ctx.project.state.alignments;
    const points = [...alignmentBlock(xml).matchAll(/<(Start|End)>([^<]+)<\/\1>/g)].map(([, , at]) => sourcePoint(at));
    assert.deepEqual(xy(alignment.pis[0]), points[0]);
    assert.deepEqual(xy(alignment.pis.at(-1)), points.at(-1));
    assert.equal(h.alignment().elements.filter((el) => el.type === 'arc').length, 1);
  });
}

for (const sweep of [' delta="1.57079633"', '']) {
  test(`disjoint inferred radii refuse a circle ${sweep ? 'with' : 'without'} a supplied sweep`, async () => {
    const h = harness();
    const block = '<Alignment name="Disjoint radii" staStart="0" length="1.57"><CoordGeom>'
      + `<Curve rot="ccw" crvType="arc" length="1.57"${sweep}><Start>0.00 1.00</Start><Center>0 0</Center>`
      + '<End>1.02 0.00</End><PI>1.02 1.00</PI></Curve></CoordGeom></Alignment>';
    await h.open(corner.replace(cornerAlignment, block + connectedAlignment(1, 2)));
    assert.deepEqual(h.ctx.project.state.alignments.map((a) => a.name), ['Connected control']);
    assert.match(h.ctx.lastReport.join(' '), /Disjoint radii.*skipped.*coordinate precision/i);
  });
}

test('the no-PHP dev shell shows current English LandXML notices', { skip: !process.env.CC_DEVSHELL }, async () => {
  const { start } = await import('../../devshell/serve.mjs');
  const server = await start({ port: 0, offline: true });
  const previousPath = process.env.PATH, previousCatalog = i18n.catalog();
  try {
    process.env.PATH = ''; // Exercise the route that uses the pre-rendered page.
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/');
    assert.equal(response.status, 200);
    const html = await response.text();
    const embedded = html.match(/<script type="application\/json" id="cc-lang">([\s\S]*?)<\/script>/);
    assert(embedded, 'the no-PHP response keeps the language boot tag');
    const catalog = JSON.parse(embedded[1]);
    assert.equal(catalog.locale, 'en');
    assert.equal(catalog.strings['shell.about.app'], 'Application');
    assert(!Object.hasOwn(catalog.strings, '@locale'), 'source metadata is outside the runtime strings');
    for (const key of ['lx.al.adjusted', 'lx.al.gap', 'lx.al.rounded', 'lx.al.precision', 'lx.al.joinFit', 'lx.al.equations']) {
      assert.equal(catalog.strings[key], english[key], key);
    }
    i18n.init(catalog);

    const h = harness();
    await h.open(roundedSpiral);
    assert.match(h.ctx.lastReport.join(' '), /adjusted.*kept its supplied endpoints/i);
    await h.open(withCorner(readFixture('issue-10-disconnected-join')));
    assert.match(h.ctx.lastReport.join(' '), /Join test.*element 2 starts 0\.200 m away.*east, north 100\.000, 0\.000/i);
    await h.open(coherentCorner('10.25'));
    assert.match(h.status.at(-1), /check the source coordinates, lengths, stations, curve radii, sweep angles and angular units/i);
    await h.open(readFixture('shared-join-pair-conflict'));
    assert.match(h.status.at(-1), /straight-line join could not be reconciled/i);
  } finally {
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
    i18n.init(previousCatalog);
    await new Promise((resolve) => server.close(resolve));
  }
});
