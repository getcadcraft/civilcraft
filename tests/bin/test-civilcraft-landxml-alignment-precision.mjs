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
(await load('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(app, 'lang/en.json'), 'utf8')) });
const { Project } = await load('project.js');
const { mountFiles } = await load('files-ui.js');
const { createNative } = await load('ifc-native-ui.js');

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

const startStation = 1000;
const kinds = ['Line', 'Spiral', 'Curve', 'Spiral', 'Line'];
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
    return { start, end: p, station, length, at };
  });
}

function intersect(a, b) {
  const u = { x: Math.cos(a.dir), y: Math.sin(a.dir) };
  const v = { x: Math.cos(b.dir), y: Math.sin(b.dir) };
  const cross = (p, q) => p.x * q.y - p.y * q.x;
  const s = cross({ x: b.x - a.x, y: b.y - a.y }, v) / cross(u, v);
  return { x: a.x + s * u.x, y: a.y + s * u.y };
}

const segments = fixtureSegments();
const fmtPt = (p, digits) => `${p.y.toFixed(digits)} ${p.x.toFixed(digits)}`;
const roundPt = (p, digits) => ({ x: Number(p.x.toFixed(digits)), y: Number(p.y.toFixed(digits)) });

function sCurve({ digits = 9, shiftJoin = false, conflict = '', name = 'Synthetic S-A-S' } = {}) {
  const rows = segments.map(({ start, end, station, length }, i) => {
    const kind = kinds[i];
    let extra = '';
    if (kind === 'Spiral') extra = ` rot="cw" spiType="clothoid" radiusStart="${i === 1 ? 'INF' : 120}" radiusEnd="${i === 1 ? 120 : 'INF'}"`;
    if (kind === 'Curve') extra = ' rot="' + (conflict === 'rotation' ? 'ccw' : 'cw') + '" crvType="arc" radius="120"';
    const displaced = (p, shift) => ({ x: p.x + (shiftJoin && shift ? 0.2 : 0), y: p.y });
    const pt = (tag, p) => `<${tag}>${fmtPt(p, digits)}</${tag}>`;
    const center = kind === 'Curve' ? pt('Center', { x: start.x + 120 * Math.sin(start.dir) + (conflict === 'center' ? 0.2 : 0), y: start.y - 120 * Math.cos(start.dir) }) : '';
    const pi = kind !== 'Line' ? pt('PI', intersect(start, end)) : '';
    return `<${kind} staStart="${station + (i === 2 && conflict === 'station' ? 0.2 : 0)}" length="${length + (i === 2 && conflict === 'length' ? 0.2 : 0)}"${extra}>`
      + pt('Start', displaced(start, i === 2)) + center + (kind === 'Spiral' ? pi : '')
      + pt('End', displaced(end, i === 1)) + (kind === 'Curve' ? pi : '') + `</${kind}>`;
  });
  return `<Alignment name="${name}" staStart="${startStation}" length="${conflict === 'total length' ? 372.2 : 372}"><CoordGeom>${rows.join('\n')}</CoordGeom>`
    + '</Alignment>';
}

function wrap(...alignments) {
  return [
    '<LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2" date="2026-12-01" time="00:00:00">',
    '<Units><Metric areaUnit="squareMeter" linearUnit="meter" volumeUnit="cubicMeter" temperatureUnit="celsius" pressureUnit="milliBars"/></Units>',
    '<CoordinateSystem name="NAD83 / UTM zone 15N" epsgCode="26915"/>',
    '<Project name="Synthetic alignment acceptance"/><Alignments name="Synthetic">',
    ...alignments, '</Alignments></LandXML>',
  ].join('\n');
}

function corner({ secondStart = '4876100 500310', length = '10', end = '4876110 500310' } = {}) {
  return '<Alignment name="Right-angle corner" staStart="1000" length="20"><CoordGeom>'
    + '<Line staStart="1000" length="10"><Start>4876100 500300</Start><End>4876100 500310</End></Line>'
    + `<Line staStart="1010" length="${length}"><Start>${secondStart}</Start><End>${end}</End></Line></CoordGeom></Alignment>`;
}

function verifyShape(al, digits, positionLimit, stationLimit, exported = false) {
  assert.deepEqual(al.elements.map((e) => e.type), ['line', 'spiral', 'arc', 'spiral', 'line']);
  const sourceStart = roundPt(segments[0].start, digits);
  const sourceEnd = roundPt(segments.at(-1).end, digits);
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
    worstJoin = Math.max(worstJoin, distance(e.p0, roundPt(s.start, digits)), distance(e.p1, roundPt(s.end, digits)));
    for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
      const d = s.length * fraction;
      worstPosition = Math.max(worstPosition, distance(al.pointAt(s.station + d), s.at(d)));
    }
  }
  console.log(JSON.stringify({ digits, exported, worstPosition, worstChainage, worstJoin }));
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
  await h.open(wrap(sCurve({ digits: 2 })));
  verifyShape(h.alignment(), 2, 0.025, 0.025);
  assert.match(h.ctx.lastReport.join(' '), /adjusted.*supplied endpoints/i);

  const geometry = h.ctx.project.state.alignments[0];
  assert.equal(await h.files.saveProject(), true);
  const pair = [...h.downloads.values()];
  assert.deepEqual(pair.map((f) => path.extname(f.name)), ['.civilcraft', '.ifc']);
  const before = h.ctx.project;
  assert.equal(await h.native.openFiles(pair), true);
  assert.notEqual(h.ctx.project, before);
  assert.deepEqual(h.ctx.project.state.alignments[0].pis, geometry.pis);
  verifyShape(h.alignment(), 2, 0.025, 0.025);

  h.files.exportLandXml();
  const output = [...h.downloads.values()].find((f) => f.name.endsWith('.xml'));
  assert(output, 'LandXML download');
  await h.files.openFile(output);
  verifyShape(h.alignment(), 2, 0.025, 0.025, true);
});

test('exact curves and intentional whole-number line corners still open without a rounding notice', async () => {
  const h = harness();
  await h.open(wrap(sCurve(), corner()));
  verifyShape(h.alignment(), 9, 0.000005, 0.000005);
  assert(!h.ctx.lastReport?.some((s) => /adjusted|coordinate precision/i.test(s)));
  const a = h.ctx.project.alignment(h.ctx.project.state.alignments[1]);
  assert.equal(a.elements.length, 2);
  assert.deepEqual(xy(a.pointAt(1010)), { x: 500310, y: 4876100 });
  assert.deepEqual(xy(a.pointAt(1015)), { x: 500310, y: 4876105 });
  assert.equal(a.stationOffset(500312, 4876105).off, 2);
  h.files.exportLandXml();
  const output = [...h.downloads.values()].find((f) => f.name.endsWith('.xml'));
  await h.files.openFile(output);
  verifyShape(h.alignment(), 6, 0.000005, 0.000005, true);
  assert.equal(h.ctx.project.state.alignments.length, 2);
});

test('issue #10 identifies a disconnected line join and preserves the connected control', async () => {
  const h = harness();
  const disconnected = `<LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2" date="2026-12-01" time="00:00:00">
  <Units><Metric linearUnit="meter" areaUnit="squareMeter" volumeUnit="cubicMeter" temperatureUnit="celsius" pressureUnit="milliBars"/></Units>
  <Alignments><Alignment name="Join test" length="200" staStart="0"><CoordGeom>
    <Line length="100"><Start>0.00 0.00</Start><End>0.00 100.00</End></Line>
    <Line length="100"><Start>0.20 100.00</Start><End>0.00 200.00</End></Line>
  </CoordGeom></Alignment></Alignments>
</LandXML>`;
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
  assert.match(h.status.at(-1), /Join test.*skipped.*elements 1 and 2.*coordinate precision/i);
});

test('a displacement present on both copies of a shared join refuses just that alignment', async () => {
  const h = harness();
  await h.open(wrap(sCurve({ digits: 2, shiftJoin: true }), corner()));
  assert.deepEqual(h.ctx.project.state.alignments.map((a) => a.name), ['Right-angle corner']);
  assert.match(h.ctx.lastReport.join(' '), /Synthetic S-A-S.*skipped.*coordinate precision/i);
});

for (const conflict of ['length', 'station']) {
  test(`contradictory explicit element ${conflict} is refused even with unchanged coordinates`, async () => {
    const h = harness();
    const before = h.ctx.project;
    await h.open(wrap(sCurve({ digits: 2, conflict })));
    assert(h.ctx.project === before, 'the refused file leaves the current project open');
    assert.match(h.status.at(-1), /no points, TIN surfaces or alignments.*Synthetic S-A-S.*skipped.*coordinate precision/i);
  });
}

for (const conflict of ['total length', 'center', 'rotation']) {
  test(`contradictory alignment or curve ${conflict} is refused even with unchanged joins`, async () => {
    const h = harness();
    const before = h.ctx.project;
    await h.open(wrap(sCurve({ digits: 2, conflict })));
    assert(h.ctx.project === before, 'the refused file leaves the current project open');
    assert.match(h.status.at(-1), /no points, TIN surfaces or alignments.*Synthetic S-A-S.*skipped.*coordinate precision/i);
  });
}

test('non-finite reconstructed station residuals refuse the alignment', async () => {
  const h = harness();
  const before = h.ctx.project;
  await h.open(wrap('<Alignment name="Overflow" staStart="1e308" length="1e308"><CoordGeom>'
    + '<Line staStart="1e308" length="1e308"><Start>10 0</Start><End>10 1e308</End></Line>'
    + '</CoordGeom></Alignment>'));
  assert(h.ctx.project === before, 'the refused file leaves the current project open');
  assert.match(h.status.at(-1), /Overflow.*skipped.*coordinate precision/i);
});

test('integer coordinates at a large origin yield no broad tolerance', async () => {
  const h = harness();
  const before = h.ctx.project;
  await h.open(wrap(corner({ length: '10.25' })));
  assert(h.ctx.project === before, 'the refused file leaves the current project open');
  assert.match(h.status.at(-1), /Right-angle corner.*skipped.*coordinate precision/i);
});

test('an isolated coarser coordinate does not overrule finer usable precision', async () => {
  const h = harness();
  const before = h.ctx.project;
  await h.open(wrap(corner({ secondStart: '4876100.015 500310', end: '4876110.001 500310' })));
  assert(h.ctx.project === before, 'the refused file leaves the current project open');
  assert.match(h.status.at(-1), /Right-angle corner.*skipped.*coordinate precision/i);
});

test('tenths explicitly supplied at distinct points allow a source-relative bound', async () => {
  const h = harness();
  const source = corner({ length: '10.07' })
    .replaceAll('4876100 500300', '4876100.0 500300.0')
    .replaceAll('4876100 500310', '4876100.0 500310.0')
    .replaceAll('4876110 500310', '4876110.0 500310.0');
  await h.open(wrap(source));
  assert.equal(h.alignment().length, 20);
  assert.match(h.ctx.lastReport.join(' '), /adjusted.*supplied endpoints/i);
});

test('two copies of one coarsely written join do not widen the bound', async () => {
  const h = harness();
  const before = h.ctx.project;
  const source = corner({ length: '10.07' }).replaceAll('4876100 500310', '4876100.0 500310.0');
  await h.open(wrap(source));
  assert(h.ctx.project === before, 'the refused file leaves the current project open');
  assert.match(h.status.at(-1), /Right-angle corner.*skipped.*coordinate precision/i);
});

function exportSingleCurve(h, { r, tr, ls1 = 0, ls2 = 0, heading = 0.19, turn = 0.21, first = 900, last = 1000, origin = null }) {
  const a = origin ?? { x: 500000.3345, y: 4876000.4321 };
  const b = { x: a.x + first * Math.cos(heading), y: a.y + first * Math.sin(heading), r, tr, ls1, ls2 };
  const c = { x: b.x + last * Math.cos(heading + turn), y: b.y + last * Math.sin(heading + turn) };
  return exportAlignment(h, [a, b, c]);
}

function exportAlignment(h, pis) {
  h.ctx.project.change('Synthetic alignment', (s) => {
    s.units = 'm';
    s.alignments.push({ id: 'a1', name: 'Writer control', start: 1000, pis, pvis: [] });
  });
  const built = h.alignment();
  assert(built.ok);
  h.files.exportLandXml();
  const output = [...h.downloads.values()].find((f) => f.name.endsWith('.xml'));
  assert(output);
  return { output, built };
}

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
  const source = sCurve({ digits: 2 }).replace(/(<Spiral\b[^>]*\brot=")cw"/, '$1ccw"');
  assert.match(source, /<Spiral\b[^>]*\brot="ccw"/);
  await h.open(wrap(source));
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
    let source = corner().replace(pattern, '$1' + value);
    if (place === 'alignment' && attribute === 'staStart') {
      source = source.replace('staStart="1000"', 'staStart="0"').replace('staStart="1010"', 'staStart="10"');
    }
    assert(source.includes(`${attribute}="${value}"`));
    await h.open(wrap(source));
    assert(h.ctx.project === before, 'an explicit unusable constraint must not be treated as absent');
    assert.match(h.status.at(-1), /Right-angle corner.*skipped.*coordinate precision/i);
  });
}

for (const [length, accept] of [['10.025', true], ['10.025001', false]]) {
  test(`centimetre coordinates ${accept ? 'accept' : 'refuse'} explicit length ${length} at the 25 mm boundary`, async () => {
    const h = harness(), before = h.ctx.project;
    const source = corner({ length }).replace(/(\d+) (\d+)/g, '$1.00 $2.00');
    await h.open(wrap(source));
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
  const source = corner({ secondStart: '4876100.000000200 500310.000000000', length: '10.000000' });
  await h.open(wrap(source));
  assert(h.ctx.project === before, 'a 200 nm XY gap exceeds the 101 nm position limit');
  assert.match(h.status.at(-1), /Right-angle corner.*skipped.*coordinate precision/i);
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
  assert.deepEqual(xy(back.elements[0].p0), rounded(built.elements[0].p0));
  assert.deepEqual(xy(back.elements.at(-1).p1), rounded(built.elements.at(-1).p1));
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
    const h = harness(), source = sCurve({ digits: 2 }), changed = mutate(source);
    assert.notEqual(changed, source);
    await h.open(wrap(changed, corner()));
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
    const start = roundPt(built.elements[0].p0, digits), end = roundPt(built.elements.at(-1).p1, digits);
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
  const xml = await output.text();
  assert.match(xml, /<Line staStart="1000" length="0">/);
  for (const [file, digits] of [[output, 10], [await roundedWriterOutput(output), 6]]) {
    const before = h.ctx.project;
    await h.files.openFile(file);
    assert(h.ctx.project !== before, 'the arc with a rounded-to-zero end line opens');
    const { pis } = h.ctx.project.state.alignments[0];
    assert.deepEqual(xy(pis[0]), roundPt(built.elements[0].p0, digits));
    assert.deepEqual(xy(pis.at(-1)), roundPt(built.elements.at(-1).p1, digits));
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

for (const ls of [0, 10]) {
  test(`current writer preserves a shallow R500 alignment with ${ls} m spiral lengths`, async () => {
    const h = harness();
    const { output, built } = exportSingleCurve(h, { r: 500, ls1: ls, ls2: ls, heading: 0.71, turn: 0.05, first: 30, last: 30 });
    await verifyWriterReopen(h, output, built, 10);
    const accepted = h.ctx.project;
    await h.files.openFile(await roundedWriterOutput(output));
    assert(h.ctx.project === accepted, 'the inconsistent old quantization remains outside the geometric guard');
    assert.match(h.status.at(-1), /Writer control.*skipped.*coordinate precision/i);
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
  assert.match(await output.text(), /<Line [^>]*length="10"/);
  await verifyWriterReopen(h, output, built, 10);
  const [line] = h.alignment().elements;
  assert.equal(line.len, 10.0000003);
  assert(!h.ctx.lastReport?.some((n) => /adjusted/.test(n)));
});
