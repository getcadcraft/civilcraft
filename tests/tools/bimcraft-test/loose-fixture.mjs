#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * loose-fixture.mjs — MW.533: a small IFC4 (mm) made for the loose-fittings check. A new two-level building plus, on Level 1:
 *   three bends L-1…L-3 standing alone (two ports each, no connection, nothing near), at x = 0, 5000, 10000 mm;
 *   a bend J-1 joined by IfcRelConnectsPorts to a pipe segment (at x = 20000); a bend T-1 touching a pipe segment's end with no link (x = 30000);
 *   a valve V-1 and a manifold-named tee M-1 standing alone (never listed).
 *   node tools/bimcraft-test/loose-fixture.mjs out.ifc [--nolinks]   (--nolinks: no IfcRelConnectsPorts at all and no standing-alone bends)
 *   import { looseFixtureIfc } → the text
 */
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

export async function looseFixtureIfc({ nolinks = false } = {}) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const N = await import(pathToFileURL(path.join(here, '../../public_html/assets/apps/bimcraft/dev/new-model.js')).href);
  const base = N.newBuilding({ name: 'Loose fittings', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'loose.ifc', now: new Date('2026-12-09T12:00:00Z') });
  const top = Math.max(...[...base.matchAll(/^#(\d+)=/gm)].map((m) => +m[1]));
  const storeyLp = Number(/#(\d+)=IFCBUILDINGSTOREY\([^;]*,'Level 1',\$,\$,#(\d+),/.exec(base)[2]);
  const storey = Number(/#(\d+)=IFCBUILDINGSTOREY\([^;]*'Level 1'/.exec(base)[1]);
  let n = top;
  const out = [], G = (k) => ('0LooseFixture' + String(k).padStart(9, '0')).slice(0, 22);
  let gi = 0;
  const add = (s) => { const id = ++n; out.push('#' + id + '=' + s); return id; };
  const place = (rel, x, y, z) => { const p = add('IFCCARTESIANPOINT((' + x + '.,' + y + '.,' + z + '.));'); const a = add('IFCAXIS2PLACEMENT3D(#' + p + ',$,$);'); return add('IFCLOCALPLACEMENT(#' + rel + ',#' + a + ');'); };
  const owner = Number(/#(\d+)=IFCOWNERHISTORY/.exec(base)[1]);
  const ports = (el, elLp, list, kind) => {
    const ids = list.map(([nm, dx]) => add("IFCDISTRIBUTIONPORT('" + G(++gi) + "',#" + owner + ",'" + nm + "',$,$,#" + place(elLp, dx, 0, 0) + ',$,.SOURCEANDSINK.,.PIPE.,.NOTDEFINED.);'));
    add("IFCRELNESTS('" + G(++gi) + "',#" + owner + ",$,$,#" + el + ',(' + ids.map((i) => '#' + i).join(',') + '));');
    return ids;
  };
  const contained = [];
  const element = (cls, name, type, x, portsAt) => {
    const lp = place(storeyLp, x, 0, 0);
    const el = add(cls + "('" + G(++gi) + "',#" + owner + ",'" + name + "',$,$,#" + lp + ',$,$' + (type ? ',.' + type + '.' : '') + ');');
    contained.push(el);
    return { el, lp, ports: portsAt ? ports(el, lp, portsAt) : [] };
  };
  const lone = nolinks ? [] : [['L-1', 0], ['L-2', 5000], ['L-3', 10000]];
  for (const [nm, x] of lone) element('IFCPIPEFITTING', nm, 'BEND', x, [['a', 0], ['b', 100]]);
  const seg1 = element('IFCPIPESEGMENT', 'S-1', 'RIGIDSEGMENT', 19000, [['a', 0], ['b', 1000]]);
  const j1 = element('IFCPIPEFITTING', 'J-1', 'BEND', 20000, [['a', 0], ['b', 100]]);
  if (!nolinks) add("IFCRELCONNECTSPORTS('" + G(++gi) + "',#" + owner + ",$,$,#" + seg1.ports[1] + ',#' + j1.ports[0] + ',$);');
  const seg2 = element('IFCPIPESEGMENT', 'S-2', 'RIGIDSEGMENT', 29000, [['a', 0], ['b', 1000]]);
  element('IFCPIPEFITTING', 'T-1', 'BEND', 30020, [['a', 0], ['b', 100]]);
  if (!nolinks) {
    element('IFCVALVE', 'V-1', 'GATE', 40000, [['a', 0], ['b', 100]]);
    const m = element('IFCPIPEFITTING', 'M-1', 'JUNCTION', 50000, [['a', 0], ['b', 100]]);
    out[out.findIndex((l) => l.startsWith('#' + m.el + '='))] = out[out.findIndex((l) => l.startsWith('#' + m.el + '='))].replace(/,\$,\$,\.JUNCTION\./, ",$,'Manifold',.JUNCTION.").replace(/'M-1',\$,\$,/, "'M-1',$,'Manifold',").replace(",'Manifold',.JUNCTION.", ',$,.JUNCTION.');
  }
  add("IFCRELCONTAINEDINSPATIALSTRUCTURE('" + G(++gi) + "',#" + owner + ",$,$,(" + contained.map((i) => '#' + i).join(',') + '),#' + storey + ');');
  return base.replace(/ENDSEC;\s*END-ISO-10303-21;\s*$/, out.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;\n');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const o = process.argv[2];
  const t = await looseFixtureIfc({ nolinks: process.argv.includes('--nolinks') });
  if (o) fs.writeFileSync(o, t); else process.stdout.write(t);
}
