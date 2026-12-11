/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — format table; names are file-format names. */
/**
 * index.js — CVT.3 lane C: readers for 2D drawing, vector-art and electronics files that draw into an SVG (svg.js), which CadCraft's SVGIN
 * brings in as objects. One door:
 *   formatOf(name, head) → format id | null     by extension, then first bytes where the extension is shared
 *   convert2d(name, bytes) → Promise<{ format, svg, notes, stats } | null>
 * Readers load on first use (dynamic import), so a page that never opens one of these files fetches none of them.
 */
export const FORMATS = {
  cgm: { exts: ['cgm'], label: 'CGM (Computer Graphics Metafile)', mod: './cgm.js', fn: 'readCgm' },
  eps: { exts: ['eps', 'epsf', 'epsi', 'ps'], label: 'EPS / PostScript', mod: './eps.js', fn: 'readEps' },
  ai: { exts: ['ai'], label: 'Illustrator (PostScript)', mod: './eps.js', fn: 'readEps', sniff: (h) => h[0] === 0x25 && h[1] === 0x21 || h[0] === 0xc5 && h[1] === 0xd0 },
  vsdx: { exts: ['vsdx', 'vsdm', 'vssx', 'vstx'], label: 'Visio drawing', mod: './vsdx.js', fn: 'readVsdx' },
  dwf: { exts: ['dwf', 'dwfx'], label: 'DWF / DWFx sheet', mod: './dwf.js', fn: 'readDwf', sniff: (h, name) => /\.dwfx$/i.test(name) || (h[0] === 0x28 && h[1] === 0x44) || (h[0] === 0x50 && h[1] === 0x4b) },
  studio3: { exts: ['studio3', 'studio'], label: 'Silhouette Studio cut file', mod: './studio3.js', fn: 'readStudio3' },
  gerber: { exts: ['gbr', 'gtl', 'gbl', 'gto', 'gbo', 'gts', 'gbs', 'gtp', 'gbp', 'gko', 'gm1', 'gm2', 'gml', 'gpt', 'gpb', 'g1', 'g2', 'g3', 'g4', 'ger', 'art', 'pho', 'grb', 'drl', 'xln', 'ncd', 'exc', 'drd'], label: 'Gerber / Excellon', mod: './gerber.js', fn: 'readGerber' },
  eagle: { exts: ['brd', 'sch'], label: 'EAGLE board / schematic', mod: './eagle.js', fn: 'readEagle', sniff: (h) => /<\?xml|<eagle/.test(String.fromCharCode(...h.subarray(0, 256))) || /<eagle/.test(String.fromCharCode(...h)) },
  ipc2581: { exts: ['cvg', 'xml'], label: 'IPC-2581', mod: './ipc2581.js', fn: 'readIpc2581', sniff: (h) => /<IPC-2581|<\?xml/.test(String.fromCharCode(...h.subarray(0, 600))) && /IPC-2581/.test(String.fromCharCode(...h)) },
  odb: { exts: ['tgz', 'odb'], label: 'ODB++ archive', mod: './odb.js', fn: 'readOdb' },
  altium: { exts: ['pcbdoc', 'schdoc'], label: 'Altium / Protel', mod: './altium.js', fn: 'readAltium' },
  apt: { exts: ['apt', 'cls', 'cl', 'ncl'], label: 'APT / CL data', mod: './apt.js', fn: 'readApt', sniff: (h) => /\b(GOTO|FROM|PARTNO|GODLTA)\b/i.test(String.fromCharCode(...h)) },
  wmf: { exts: ['wmf'], label: 'Windows Metafile', mod: './wmf.js', fn: 'readWmf' },
  emf: { exts: ['emf'], label: 'Enhanced Metafile', mod: './emf.js', fn: 'readEmf' },
  gencad: { exts: ['cad'], label: 'GenCAD board', mod: './gencad.js', fn: 'readGencad', sniff: (h) => /\$HEADER[\s\S]{0,200}GENCAD/i.test(String.fromCharCode(...h.subarray(0, 400))) },
  cdr: { exts: ['cdr', 'cdt'], label: 'CorelDRAW 9 drawing', mod: './cdr.js', fn: 'readCdr', sniff: (h) => h[0] === 0x52 && h[1] === 0x49 && h[2] === 0x46 && h[3] === 0x46 && h[8] === 0x43 && h[9] === 0x44 && h[10] === 0x52 },
  cnckad: { exts: ['dft'], label: 'cncKad sheet-metal drawing', mod: './cnckad.js', fn: 'readCnckad', sniff: (h) => h[0] === 0xff && h[1] === 0xfe && h[2] === 0x67 && h[4] === 0x4b },
  hpgl: { exts: ['plt', 'hpgl', 'hpg', 'hgl', 'hp2'], label: 'HP-GL / HP-GL/2 plot', mod: './hpgl.js', fn: 'readHpgl' },
};
const BY_EXT = new Map();
for (const [id, f] of Object.entries(FORMATS)) for (const e of f.exts) (BY_EXT.get(e) || BY_EXT.set(e, []).get(e)).push(id);

const extOf = (name) => (String(name).match(/\.([A-Za-z0-9$]+)$/)?.[1] || '').toLowerCase();
export const known2dExt = (name) => BY_EXT.has(extOf(name));
export const ACCEPT = [...BY_EXT.keys()].map((e) => '.' + e);

export function formatOf(name, head) {
  const ids = BY_EXT.get(extOf(name));
  if (!ids) return null;
  if (ids.length === 1 && !FORMATS[ids[0]].sniff) return ids[0];
  for (const id of ids) { const s = FORMATS[id].sniff; if (!s || s(head || new Uint8Array(0), name)) return id; }
  return null;
}

export async function convert2d(name, bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const id = formatOf(name, u.subarray(0, 4096));
  if (!id) return null;
  const f = FORMATS[id], mod = await import(f.mod);
  const r = await mod[f.fn](u, name);
  return { format: id, label: f.label, ...r };
}
