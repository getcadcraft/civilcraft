/* SPDX-License-Identifier: Apache-2.0 */
/**
 * invpanel.js — the "Inventory over a map" fold of the Fiber networks panel (0.12 EC.3.2). With panel.js and ui.js the only files of lib/fiber that touch a page.
 *
 * inventoryUi(host, t, say) → { fold(open) → <details>, state(), set(inv), traced() }
 * host = { storage: { get, set }, download(name, text, type), drawMap?: (ents, name) → text }   t(key, vars) already has the add-on's prefix.
 * No base map is fetched: nodes and cables are drawn in a local projection; the person's own GeoJSON (cables, nodes) can be read and written.
 */
import * as Inv from './inventory.js';
import { vincenty } from './geo.js';
import { CLASSES } from './data.js';
import { el, fold, field, grid, rowsTable, table, note, button, openFile, icon, sv } from './ui.js';

const f1 = (v) => (Number.isFinite(v) ? String(Math.round(v * 10) / 10) : '–');
const INK = { backbone: '#1f6fd0', feeder: '#2e9a48', distribution: '#c2410c', drop: '#7d4bc2' };
const KIND_R = { co: 7, hub: 6, cabinet: 5, splitter: 5, closure: 4, handhole: 3, pole: 3, home: 2.5 };

/** A small town: an office, a hub, two splitter cabinets, closures and eight homes, on the meridian-and-parallel grid around (47.000 N, 8.000 E). */
/** `tr(key, English, fills)` words the example's names (the page passes t); the default keeps the English, so Node reads it unchanged. */
export function exampleInventory(tr = (key, d, fills) => (fills ? d.replace('{n}', fills.n) : d)) {
  // i18n-ignore-start: the English argument of tr() is the fallback of the key before it
  const nodes = [{ id: 'CO', name: tr('inv.example.co', 'Central office'), kind: 'co', lat: 47.0, lon: 8.0 }, { id: 'HUB', name: tr('inv.example.hub', 'North hub'), kind: 'hub', lat: 47.02, lon: 8.005 },
    { id: 'CAB1', name: tr('inv.example.cabinet', 'Cabinet {n}', { n: 1 }), kind: 'splitter', lat: 47.03, lon: 8.0, ways: 32 }, { id: 'CAB2', name: tr('inv.example.cabinet', 'Cabinet {n}', { n: 2 }), kind: 'splitter', lat: 47.03, lon: 8.02, ways: 32 },
    { id: 'CL1', name: tr('inv.example.closure', 'Closure {n}', { n: 1 }), kind: 'closure', lat: 47.033, lon: 7.998 }, { id: 'CL2', name: tr('inv.example.closure', 'Closure {n}', { n: 2 }), kind: 'closure', lat: 47.033, lon: 8.022 }];
  const cables = [{ id: 'B1', name: tr('inv.example.backbone', 'Backbone'), from: 'CO', to: 'HUB', layer: 'backbone', fibers: 144, path: [[47.01, 8.002]] }, { id: 'F1', name: tr('inv.example.feeder', 'Feeder {n}', { n: 1 }), from: 'HUB', to: 'CAB1', layer: 'feeder', fibers: 48, path: [[47.025, 8.003]] },
    { id: 'F2', name: tr('inv.example.feeder', 'Feeder {n}', { n: 2 }), from: 'HUB', to: 'CAB2', layer: 'feeder', fibers: 48 }, { id: 'D1', name: tr('inv.example.distribution', 'Distribution {n}', { n: 1 }), from: 'CAB1', to: 'CL1', layer: 'distribution', fibers: 24 }, { id: 'D2', name: tr('inv.example.distribution', 'Distribution {n}', { n: 2 }), from: 'CAB2', to: 'CL2', layer: 'distribution', fibers: 24 }];
  const homes = [['H1', 'CL1', 47.0335, 7.996], ['H2', 'CL1', 47.034, 7.999], ['H3', 'CL1', 47.0325, 7.9975], ['H4', 'CL1', 47.0345, 7.9965], ['H5', 'CL2', 47.0335, 8.024], ['H6', 'CL2', 47.034, 8.021], ['H7', 'CL2', 47.0325, 8.0225], ['H8', 'CL2', 47.0345, 8.0235]];
  homes.forEach(([id, cl, lat, lon], i) => { nodes.push({ id, name: tr('inv.example.house', 'House {n}', { n: i + 1 }), kind: 'home', lat, lon }); cables.push({ id: 'T' + (i + 1), from: cl, to: id, layer: 'drop', fibers: 2 }); });
  return Inv.clean({ name: tr('inv.example.name', 'Example town'), nodes, cables, use: [{ cable: 'B1', fiber: 1, circuit: 'PON 1' }, { cable: 'B1', fiber: 2, circuit: 'PON 2' }, { cable: 'F1', fiber: 1, circuit: 'PON 1' }, { cable: 'F2', fiber: 1, circuit: 'PON 2' }] });
  // i18n-ignore-end
}

export function inventoryUi(host, t, say) {
  let inv; try { inv = Inv.clean(host.storage.get('inventory') || {}); } catch { inv = Inv.clean({}); }
  let opts = { cls: 'gpon-b+', margin: 1, connectorsPerEnd: 1 }, tr = null, bgText = null;
  const out = { sum: el('div', { 'data-ecp-out': 'inv-summary' }), map: el('div', { 'data-ecp-out': 'inv-map' }), homes: el('div', { 'data-ecp-out': 'inv-homes' }), problems: el('div', { 'data-ecp-out': 'inv-problems' }) };
  const save = () => { try { host.storage.set('inventory', inv); } catch { /* storage is a convenience */ } };

  function picture() {
    const W = 600, H = 400, s = Inv.scene(inv, { width: W, height: H, pad: 24 });
    if (!s.nodes.length) return note(t('inv.map.empty'));
    const g = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ecp-pic', role: 'img', 'aria-label': t('inv.map.label'), 'data-ecp-nodes': String(s.nodes.length), 'data-ecp-cables': String(s.lines.length) });
    g.append(sv('rect', { x: 0, y: 0, width: W, height: H, fill: '#f6f8fa' }));
    if (bgText) for (const poly of bgPolys(s)) g.append(sv('polyline', { points: poly.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '), fill: 'none', stroke: '#b9c2cc', 'stroke-width': 0.8, 'stroke-dasharray': '3 2' }));
    for (const l of s.lines) g.append(sv('polyline', { points: l.pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '), fill: 'none', stroke: INK[l.layer] || '#555', 'stroke-width': l.layer === 'backbone' ? 2.6 : l.layer === 'feeder' ? 2 : l.layer === 'distribution' ? 1.4 : 0.9, 'data-ecp-cable': l.id }));
    for (const n of s.nodes) {
      g.append(sv('circle', { cx: n.x, cy: n.y, r: KIND_R[n.kind] || 3, fill: n.kind === 'home' ? '#fff' : '#222', stroke: '#222', 'stroke-width': 1, 'data-ecp-node': n.id }));
      if (n.kind !== 'home' && n.kind !== 'handhole') g.append(sv('text', { x: n.x + 8, y: n.y - 6, 'font-size': 9, fill: '#222' }, n.name || n.id));
    }
    // scale bar: the longest of 100 m, 250 m, 500 m, 1 km … that fits in a third of the picture
    const steps = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000], third = (W / 3) * s.scale, m = [...steps].reverse().find((x) => x <= third) || steps[0], px = m / s.scale;
    g.append(sv('line', { x1: 24, y1: H - 10, x2: 24 + px, y2: H - 10, stroke: '#222', 'stroke-width': 2 }), sv('text', { x: 24, y: H - 14, 'font-size': 9, fill: '#222' }, m >= 1000 ? m / 1000 + ' km' : m + ' m'), sv('text', { x: W - 12, y: 14, 'font-size': 10, 'text-anchor': 'end', fill: '#222' }, t('inv.map.north')));
    return g;
  }
  /** The person's own GeoJSON as a background: lines and polygon rings, in the same projection as the scene. */
  function bgPolys(s) {
    let o; try { o = JSON.parse(bgText); } catch { return []; }
    const fs = o && o.type === 'FeatureCollection' ? o.features : o ? [o] : [];
    const rings = (g) => (g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : []);
    return fs.flatMap((f) => (f && f.geometry ? rings(f.geometry) : [])).map((r) => r.filter((c) => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1])).map((c) => s.project(c[1], c[0]))).filter((r) => r.length > 1);
  }

  function refresh() {
    const sm = Inv.summary(inv), pr = Inv.problems(inv);
    tr = Inv.trace(inv, opts);
    out.map.replaceChildren(picture());
    out.sum.replaceChildren(
      el('p', { className: 'ecp-big', 'data-ecp-val': 'inv-homes' }, t('inv.out.homes', { n: sm.homes, nodes: inv.nodes.length, cables: inv.cables.length })),
      table(Object.entries(sm.layers).map(([l, x]) => [t('inv.layer.' + l), String(x.cables), f1(x.km), String(x.fibers), String(x.used), f1(x.fiberKm)]), [t('inv.col.layer'), t('inv.col.cables'), 'km', t('inv.col.fibers'), t('inv.col.used'), t('inv.col.fiberkm')]));
    out.problems.replaceChildren(...pr.map((p) => note(t('inv.prob.' + p.code, p), 'err')));
    out.problems.setAttribute('data-ecp-problems', String(pr.length));
    const okN = tr.homes.filter((h) => h.pass === true).length;
    out.homes.replaceChildren(
      tr.homes.length ? el('p', { className: 'ecp-note ' + (okN === tr.homes.length ? 'ecp-ok' : 'ecp-err'), 'data-ecp-verdict': okN === tr.homes.length ? 'pass' : 'fail' }, icon(okN === tr.homes.length ? 'check-circle' : 'x-circle'), ' ', t('inv.out.class', { ok: okN, n: tr.homes.length, cls: t('inv.cls.' + opts.cls), lo: CLASSES[opts.cls][0], hi: CLASSES[opts.cls][1] })) : note(t('inv.out.nohomes')),
      tr.unreached.length ? note(t('inv.out.unreached', { list: tr.unreached.join(', ') }), 'err') : null,
      table(tr.homes.map((h) => [h.name || h.id, h.source, f1(h.meters), String(h.closures), String(h.splitters), f1(h.loss), h.margin === null ? '–' : f1(h.margin), h.pass === null ? '–' : t(h.pass ? 'inv.yes' : 'inv.no')]), [t('inv.col.home'), t('inv.col.source'), t('inv.col.m'), t('inv.col.closures'), t('inv.col.splitters'), t('inv.col.loss'), t('inv.col.margin'), t('inv.col.pass')]),
      note(t('inv.out.assume', { att: tr.assumptions.att, splice: tr.assumptions.splice, conn: tr.assumptions.connector })));
    save();
  }

  function build(open) {
    const nodeRows = inv.nodes, cableRows = inv.cables;
    const nid = (list, p) => { let n = list.length + 1; while (list.some((x) => x.id === p + n)) n++; return p + n; };
    return fold('inv', t('inv.sec'), open, note(t('inv.intro')),
      grid(field({ label: t('inv.f.name'), type: 'text', value: inv.name, data: 'inv.name', wide: true, onchange: (v) => { inv.name = v; save(); } })),
      el('h4', {}, t('inv.sec.nodes')),
      rowsTable({ data: 'invnodes', rows: nodeRows, onchange: refresh, add: t('inv.act.addnode'), removeLabel: t('act.remove'), max: 20000, blank: () => ({ id: nid(nodeRows, 'N'), name: '', kind: 'handhole', lat: '', lon: '', ways: '', loss: '', homes: 1 }),
        cols: [{ key: 'id', label: t('inv.col.id'), type: 'text', width: '3.2rem' }, { key: 'name', label: t('col.name'), type: 'text' }, { key: 'kind', label: t('inv.col.kind'), type: 'select', options: Inv.KINDS.map((k) => [k, t('inv.kind.' + k)]) }, { key: 'lat', label: t('inv.col.lat'), width: '4.6rem' }, { key: 'lon', label: t('inv.col.lon'), width: '4.6rem' }, { key: 'ways', label: t('col.ways'), width: '2.6rem' }] }),
      el('h4', {}, t('inv.sec.cables')),
      rowsTable({ data: 'invcables', rows: cableRows, onchange: refresh, add: t('inv.act.addcable'), removeLabel: t('act.remove'), max: 40000, blank: () => ({ id: nid(cableRows, 'K'), name: '', from: '', to: '', layer: 'distribution', fibers: 12, path: [], slack: 5, lengthM: '', install: '' }),
        cols: [{ key: 'id', label: t('inv.col.id'), type: 'text', width: '3.2rem' }, { key: 'from', label: t('inv.col.from'), type: 'text', width: '3.4rem' }, { key: 'to', label: t('inv.col.to'), type: 'text', width: '3.4rem' }, { key: 'layer', label: t('inv.col.layer'), type: 'select', options: Inv.LAYERS.map((k) => [k, t('inv.layer.' + k)]) }, { key: 'fibers', label: t('inv.col.fibers'), width: '3rem' }, { key: 'slack', label: t('inv.col.slack'), tip: t('inv.tip.slack'), width: '2.6rem' }, { key: 'lengthM', label: t('inv.col.recorded'), tip: t('inv.tip.recorded'), width: '3.6rem' }] }),
      grid(field({ label: t('inv.f.class'), type: 'select', value: opts.cls, data: 'inv.cls', wide: true, options: Object.keys(CLASSES).map((k) => [k, t('inv.cls.' + k) + ' (' + CLASSES[k][0] + ' – ' + CLASSES[k][1] + ' dB)']), onchange: (v) => { opts.cls = v; refresh(); } }),
        field({ label: t('inv.f.margin'), unit: 'dB', value: opts.margin, data: 'inv.margin', min: 0, onchange: (v) => { opts.margin = v === '' ? 0 : v; refresh(); } }), field({ label: t('inv.f.conn'), value: opts.connectorsPerEnd, data: 'inv.conn', tip: t('inv.tip.conn'), min: 0, onchange: (v) => { opts.connectorsPerEnd = v === '' ? 0 : v; refresh(); } })),
      out.problems, out.sum, out.map, out.homes,
      el('div', { className: 'ecp-row' },
        button(t('inv.act.example'), () => { inv = exampleInventory((key, d, fills) => t(key, fills)); build.redraw(); say(t('inv.done.example')); }, { icon: 'lightbulb', data: 'inv:example' }),
        button(t('inv.act.geojson.save'), () => { host.download(base() + '.geojson', Inv.toGeoJson(inv), 'application/geo+json'); say(t('inv.done.geojson.save')); }, { icon: 'download', data: 'inv:geojson-save' }),
        button(t('inv.act.geojson.open'), () => openFile('.geojson,.json,application/geo+json,application/json', (text) => { const r = Inv.fromGeoJson(text); if (!r.ok) { say(t('inv.err.' + r.error), true); return; } inv = r.inventory; build.redraw(); say(t('inv.done.geojson.open', { nodes: inv.nodes.length, cables: inv.cables.length })); }), { icon: 'geo-alt', data: 'inv:geojson-open' }),
        button(t('inv.act.background'), () => openFile('.geojson,.json,application/geo+json,application/json', (text) => { try { JSON.parse(text); } catch { say(t('inv.err.json'), true); return; } bgText = text; refresh(); say(t('inv.done.background')); }), { icon: 'layers', data: 'inv:background' }),
        button(t('inv.act.save'), () => { host.download(base() + '.fiber-inventory.json', Inv.toText(inv), 'application/json'); say(t('inv.done.save')); }, { icon: 'file-earmark-code', data: 'inv:save' }),
        button(t('inv.act.open'), () => openFile('.json,application/json', (text) => { const r = Inv.read(text); if (!r.ok) { say(t('inv.err.' + r.error), true); return; } inv = r.inventory; build.redraw(); say(t('inv.done.open')); }), { icon: 'folder2-open', data: 'inv:open' }),
        button(t('inv.act.csv'), () => { const c = Inv.csv(inv, tr), cell = (v) => { let s = v === null || v === undefined ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }; const one = (x) => [x.columns, ...x.rows].map((r) => r.map(cell).join(',')).join('\r\n'); host.download(base() + ' inventory.csv', '﻿' + [t('inv.csv.nodes'), one(c.nodes), '', t('inv.csv.cables'), one(c.cables), '', t('inv.csv.homes'), c.homes ? one(c.homes) : ''].join('\r\n') + '\r\n', 'text/csv'); say(t('inv.done.csv')); }, { icon: 'table', data: 'inv:csv' }),
        host.drawMap ? button(t('inv.act.draw'), async () => { try { say(await host.drawMap(Inv.mapEnts(inv), inv.name || t('inv.f.name'))); } catch (err) { say(String((err && err.message) || err), true); } }, { icon: 'pencil', data: 'inv:draw' }) : null));
  }
  const base = () => String(inv.name || 'fiber-network').replace(/[^\w.-]+/g, '-').slice(0, 60) || 'fiber-network';
  build.redraw = () => {};
  return {
    fold(open) { const n = build(open); refresh(); return n; },
    setRedraw(fn) { build.redraw = fn; },
    state: () => Inv.clean(inv), set(next) { inv = Inv.clean(next); refresh(); }, traced: () => tr,
  };
}
