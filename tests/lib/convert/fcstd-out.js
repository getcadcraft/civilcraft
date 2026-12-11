/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: FreeCAD document content. */
/**
 * fcstd-out.js — a FreeCAD document (.FCStd) around B-rep text: a ZIP (members stored, not compressed) of Document.xml, GuiDocument.xml
 * (so the shapes show when it opens) and one .brp per shape, each a Part::Feature. Written from the file FreeCAD itself saves; checked by
 * opening the result in FreeCAD (docs/0.14-sessions/cvt-writers.md). DOM-free.
 *
 *   fcstdArchive([{ name, brep }], { label }) → Uint8Array
 */
const enc = new TextEncoder();
const xml = (s) => String(s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, ' ').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

export function zipStored(members) {
  const parts = [], central = [];
  let at = 0;
  const rec = (sig, size, fill) => { const b = new Uint8Array(size), v = new DataView(b.buffer); v.setUint32(0, sig, true); fill(v); return b; };
  for (const [name, data] of members) {
    const n = enc.encode(name), crc = crc32(data);
    const common = (v, o) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 4, 0, true); v.setUint32(o + 6, 0x00210000, true); v.setUint32(o + 10, crc, true); v.setUint32(o + 14, data.length, true); v.setUint32(o + 18, data.length, true); v.setUint16(o + 22, n.length, true); };
    const local = rec(0x04034b50, 30, (v) => common(v, 4));
    const dir = rec(0x02014b50, 46, (v) => { v.setUint16(4, 20, true); common(v, 6); v.setUint32(42, at, true); });
    parts.push(local, n, data);
    central.push(dir, n);
    at += 30 + n.length + data.length;
  }
  const size = central.reduce((s, b) => s + b.length, 0);
  const end = rec(0x06054b50, 22, (v) => { v.setUint16(8, members.length, true); v.setUint16(10, members.length, true); v.setUint32(12, size, true); v.setUint32(16, at, true); });
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((s, b) => s + b.length, 0));
  let o = 0;
  for (const b of all) { out.set(b, o); o += b.length; }
  return out;
}

export function fcstdArchive(shapes, { label = 'model' } = {}) {
  const used = new Set();
  const items = shapes.map((s, i) => {
    let id = String(s.name || '').replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48) || 'Shape';
    if (/^\d/.test(id)) id = 'S_' + id;
    let name = id, n = 1;
    while (used.has(name.toLowerCase())) name = id + String(++n).padStart(3, '0');
    used.add(name.toLowerCase());
    return { name, label: s.name || name, brep: typeof s.brep === 'string' ? enc.encode(s.brep) : s.brep, id: i + 1 };
  });
  const head = '<?xml version=\'1.0\' encoding=\'utf-8\'?>\n';
  const doc = head + '<Document SchemaVersion="4" ProgramVersion="0.21R0 (CadCraft export)" FileVersion="1">\n'
    + `<Properties Count="1" TransientCount="0"><Property name="Label" type="App::PropertyString"><String value="${xml(label)}"/></Property></Properties>\n`
    + `<Objects Count="${items.length}">\n${items.map((x) => `<Object type="Part::Feature" name="${x.name}" id="${x.id}"/>`).join('\n')}\n</Objects>\n`
    + `<ObjectData Count="${items.length}">\n${items.map((x) => `<Object name="${x.name}"><Properties Count="3" TransientCount="0">`
      + `<Property name="Label" type="App::PropertyString"><String value="${xml(x.label)}"/></Property>`
      + `<Property name="Shape" type="Part::PropertyPartShape"><Part file="${x.name}.brp"/></Property>`
      + '<Property name="Visibility" type="App::PropertyBool"><Bool value="true"/></Property></Properties></Object>').join('\n')}\n</ObjectData>\n</Document>\n`;
  const gui = head + `<Document SchemaVersion="1">\n<ViewProviderData Count="${items.length}">\n`
    + items.map((x) => `<ViewProvider name="${x.name}" expanded="0"><Properties Count="1" TransientCount="0"><Property name="Visibility" type="App::PropertyBool"><Bool value="true"/></Property></Properties></ViewProvider>`).join('\n')
    + '\n</ViewProviderData>\n<Camera settings=""/>\n</Document>\n';
  // the order matters: FreeCAD reads the members as it meets them, the shapes before GuiDocument.xml
  return zipStored([['Document.xml', enc.encode(doc)], ...items.map((x) => [x.name + '.brp', x.brep]), ['GuiDocument.xml', enc.encode(gui)]]);
}
