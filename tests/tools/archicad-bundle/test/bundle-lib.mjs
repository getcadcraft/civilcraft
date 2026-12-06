// SPDX-License-Identifier: Apache-2.0
// Helpers for the bundle tests and the hand-built sample (no Archicad needed): a zip writer and the sample manifest.
import zlib from 'node:zlib';

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

/** A zip of [{name, data, deflate?}] (deflate by default). Raw names are written as given (tests pass bad ones on purpose). */
export function writeZip(entries) {
  const parts = [], central = [];
  let off = 0;
  for (const e of entries) {
    const data = typeof e.data === 'string' ? Buffer.from(e.data) : Buffer.from(e.data);
    const comp = e.deflate === false ? data : zlib.deflateRawSync(data);
    const method = e.deflate === false ? 0 : 8;
    const name = Buffer.from(e.name), crc = crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800 | (e.flags || 0), 6); lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26);
    parts.push(lh, name, comp);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800 | (e.flags || 0), 8); ch.writeUInt16LE(method, 10);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(off, 42);
    central.push(ch, name);
    off += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return new Uint8Array(Buffer.concat([...parts, cd, end]));
}

/** The FZK-Haus manifest, written by hand from what its IFC holds (an Archicad 20 export by KIT). */
export function fzkManifest({ ifc = 'model/AC20-FZK-Haus.ifc' } = {}) {
  const L = ['Grundstück & Umgebung', 'Treppen', 'Innenwände', 'Unterzuege', 'Räume', 'Außenwände', 'Decken', 'Dachkonstruktion', 'Gelaender', 'Dächer', 'ARCHICAD-Ebene'];
  const all = Object.fromEntries(L.map((n) => [n, { hidden: false }]));
  return {
    format: 'cadcraft-project-bundle', version: 1,
    generator: { name: 'make-sample.mjs (hand-built, not from Archicad)', version: '0.1.0', host: { program: 'Archicad', version: '20' } },
    project: { name: 'FZK-Haus', file: 'AC20-FZK-Haus.pln', kind: 'project', exported_at: '2026-10-16T00:00:00Z' },
    model: { file: ifc, schema: 'IFC4', translator: 'as exported by KIT (FZK-Haus sample)', guids: 'kept' },
    stories: [ { index: 0, name: 'Erdgeschoss', elevation: 0, ifc: '2eyxpyOx95m90jmsXLOuR0' }, { index: 1, name: 'Dachgeschoss', elevation: 2.7, ifc: '273g3wqLzDtfYIl7qqkgcO' } ],
    views: [
      { id: 'v-eg', name: '00 Erdgeschoss', path: ['Grundrisse'], kind: 'plan', story: 0, scale: 100, layer_combination: 'Entwurf ohne Umgebung', model_view_options: 'Entwurf', pen_set: 'Architektur' },
      { id: 'v-dg', name: '01 Dachgeschoss', path: ['Grundrisse'], kind: 'plan', story: 1, scale: 100, layer_combination: 'Entwurf ohne Umgebung', model_view_options: 'Entwurf' },
      { id: 'v-eg-rohbau', name: '00 Erdgeschoss Rohbau', path: ['Grundrisse', 'Tragwerk'], kind: 'plan', story: 0, scale: 50, layer_combination: 'Rohbau' },
      { id: 'v-3d', name: '3D Gesamt', path: ['3D'], kind: '3d', layer_combination: 'Alles' },
    ],
    layouts: [
      { id: 'l-101', name: 'Grundriss EG', number: 'A-101', path: ['Ausführung'], master: 'A3 quer', size: { w: 420, h: 297 }, pdf: 'layouts/A-101.pdf', dwg: 'layouts/A-101.dwg',
        drawings: [ { name: '00 Erdgeschoss', view: 'v-eg', scale: 100, x: 20, y: 20, w: 300, h: 220 } ] },
      { id: 'l-102', name: 'Grundriss DG', number: 'A-102', path: ['Ausführung'], master: 'A3 quer', size: { w: 420, h: 297 }, pdf: 'layouts/A-102.pdf',
        drawings: [ { name: '01 Dachgeschoss', view: 'v-dg', scale: 100, x: 20, y: 20, w: 300, h: 220 } ] },
    ],
    masters: [ { id: 'm-a3', name: 'A3 quer', size: { w: 420, h: 297 } } ],
    numbering: { layouts: 'by subset', prefix: 'A-' },
    properties: {
      groups: [ { id: 'g-common', name: 'Allgemein' }, { id: 'g-room', name: 'Raum' } ],
      definitions: [
        { id: 'p-lb', group: 'g-common', name: 'Tragende Funktion', type: 'boolean', ifc: { pset: 'Pset_WallCommon', name: 'LoadBearing' } },
        { id: 'p-ext', group: 'g-common', name: 'IsExternal', type: 'boolean', ifc: { pset: 'Pset_WallCommon', name: 'IsExternal' } },
        { id: 'p-u', group: 'g-common', name: 'ThermalTransmittance', type: 'number', unit: 'W/(m²·K)', ifc: { pset: 'Pset_WallCommon', name: 'ThermalTransmittance' } },
        { id: 'p-rnr', group: 'g-room', name: 'Raumnummer', type: 'string', ifc: { pset: 'AC_Pset_Allgemeiner_Raumstempel', name: 'Raumnummer' } },
        { id: 'p-rname', group: 'g-room', name: 'Raumname', type: 'string', ifc: { pset: 'AC_Pset_Allgemeiner_Raumstempel', name: 'Raumname' } },
      ],
    },
    classifications: [ { id: 'c-1', name: 'Hand-made sample system', version: '1', items: [ { id: 'c-000', code: '000', name: 'Allgemeines', children: [] } ] } ],
    standards: {
      layers: L.map((name, i) => ({ name, hidden: false, locked: false, wireframe: false, group: i + 1 })),
      layer_combinations: [
        { name: 'Alles', layers: all },
        { name: 'Entwurf ohne Umgebung', layers: { ...all, 'Grundstück & Umgebung': { hidden: true } } },
        { name: 'Rohbau', layers: { ...all, 'Grundstück & Umgebung': { hidden: true }, 'Räume': { hidden: true }, 'Gelaender': { hidden: true }, 'Treppen': { hidden: true } } },
      ],
      pen_sets: [ { name: 'Architektur', pens: [ { index: 1, color: '#000000', weight: 0.13 }, { index: 2, color: '#000000', weight: 0.25 }, { index: 3, color: '#ff0000', weight: 0.18 } ] } ],
      line_types: [ { name: 'Durchgehend', kind: 'solid' }, { name: 'Gestrichelt', kind: 'dashed', pattern: [3, 1.5] } ],
      fills: [ { name: 'Ziegel', kind: 'vector' }, { name: 'Vollfüllung', kind: 'solid' } ],
      surfaces: [ { name: 'Putz weiß', color: '#f4f4f2', transparency: 0 } ],
      composites: [ { name: 'Außenwand 300', skins: [ { material: 'Putz', thickness: 0.015 }, { material: 'Ziegel', thickness: 0.24, core: true }, { material: 'Dämmung', thickness: 0.045 } ] } ],
      materials: [ { name: 'Ziegel', fill: 'Ziegel', surface: 'Putz weiß' } ],
    },
    notes: [
      'Hand-built sample for tests: the model is KIT\'s FZK-Haus IFC (an Archicad 20 export); the views, layer combinations and property groups were written by hand from that IFC, not read from Archicad.',
      'Layouts are stand-ins: both PDFs are the same public kitchen sheet and the DWG is the public kitchen equipment drawing.',
    ],
  };
}
