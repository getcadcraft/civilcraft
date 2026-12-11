/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the loader's own words are developer errors, format names and report ids; what a person reads is worded by each app. */
/**
 * formats.js — which conversion module opens which file (CVT.1). One module per format (owner 2026-12-04).
 *
 * Copied by hand from the engine's own registry (cadcraft-convert crates/cvt-registry/src/descriptors.rs: input
 * and output extensions per format id) and crates/cvt-wasm/Cargo.toml (one feature = one module). When cvt-registry
 * JSON exists (plan step 7) this table is generated from it. `writes` = what the module can write without help;
 * every module can hand its neutral model to another module, which writes its own format.
 */
export const MODULES = {
  step: { label: 'STEP (AP203, AP214, AP242)', ext: ['stp', 'step', 'p21', 'stpz'], writes: ['step', 'ifc'], engine: 'ccstep' },
  iges: { label: 'IGES', ext: ['igs', 'iges'], writes: ['iges'] },
  fcstd: { label: 'FreeCAD', ext: ['fcstd'], writes: ['fcstd'] },
  rhino: { label: 'Rhino', ext: ['3dm'], writes: ['rhino'] },
  usd: { label: 'OpenUSD', ext: ['usd', 'usda', 'usdc', 'usdz'], writes: ['usd'] },
  f3d: { label: 'Fusion design', ext: ['f3d', 'f3z'], writes: ['f3d'] },
  sldprt: { label: 'SolidWorks part', ext: ['sldprt'], writes: ['sldprt'] },
  inventor: { label: 'Inventor', ext: ['ipt', 'iam'], writes: [] },
  catia: { label: 'CATIA V5 part', ext: ['catpart'], writes: [] },
  creo: { label: 'Creo part', ext: ['prt', 'asm'], writes: [] },
  nx: { label: 'NX part', ext: ['prt'], writes: [] },
  solidedge: { label: 'Solid Edge', ext: ['par', 'psm', 'asm'], writes: [] },
  ironcad: { label: 'IronCAD', ext: ['ics'], writes: [] },
  sat: { label: 'ACIS / ShapeManager', ext: ['sat', 'sab', 'smt', 'smb'], writes: [] },
  pvz: { label: 'Creo View', ext: ['pvz'], writes: [] },
  edrawings: { label: 'eDrawings', ext: ['eprt', 'easm'], writes: [], local: true },
  alibre: { label: 'Alibre part', ext: ['ad_prt'], writes: [] },
  onshape: { label: 'Onshape bundle', ext: ['onshape-bundle'], writes: [] },
  threedxml: { label: '3D XML', ext: ['3dxml'], writes: [], local: true },
  parasolid: { label: 'Parasolid transmit', ext: ['x_t', 'x_b', 'xmt_txt', 'xmt_bin'], writes: [] },
  core: { label: 'Neutral model (JSON)', ext: ['cadir'], writes: [] },
};

/** Lower-case extension of a file name ('' when none). */
export function extOf(name) {
  const base = String(name || '').split(/[\\/]/).pop();
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
}

const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const starts = (b, sig) => sig.every((v, i) => b[i] === v);
const startsText = (b, s) => { for (let i = 0; i < s.length; i++) if (b[i] !== s.charCodeAt(i)) return false; return true; };

/**
 * Every module the name's extension may mean, most likely first (".prt" is both Creo and NX, ".asm" both Creo and Solid Edge).
 * With the file's bytes, an ".asm" that starts like neither gives no module at all.
 */
export function modulesFor(name, bytes) {
  const e = extOf(name);
  if (!e) return [];
  const list = Object.keys(MODULES).filter((m) => MODULES[m].ext.includes(e));
  if (e === 'prt' && bytes && bytes.length > 8) {
    // NX parts are OLE compound files; Creo parts start with their text header
    if (starts(bytes, OLE)) return ['nx', 'creo'];
    if (startsText(bytes, '#UGC')) return ['creo', 'nx'];
  }
  if (e === 'asm' && bytes) {
    // a Creo assembly starts with Creo's text header, a Solid Edge assembly is an OLE compound file
    if (startsText(bytes, '#UGC')) return ['creo'];
    return bytes.length > 8 && starts(bytes, OLE) ? ['solidedge'] : [];
  }
  return list;
}

/** The module a file name names (first choice), or null. */
export function moduleFor(name, bytes) {
  return modulesFor(name, bytes)[0] || null;
}

/** The module the first bytes name when the name does not (STEP and IGES text, a zip FreeCAD document), or null. */
export function moduleForBytes(bytes) {
  if (!bytes || !bytes.length) return null;
  let i = 0;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) i = 3;
  while (i < bytes.length && i < 4096 && (bytes[i] === 0x20 || bytes[i] === 0x09 || bytes[i] === 0x0d || bytes[i] === 0x0a)) i++;
  const head = bytes.subarray(i, i + 16);
  if (startsText(head, 'ISO-10303-21')) return 'step';
  if (startsText(head, '#usda')) return 'usd';
  if (startsText(head, '{')) return 'core';
  // IGES: fixed 80-column records, 'S' in column 73 of the first line
  if (bytes.length >= 80 && bytes[72] === 0x53) return 'iges';
  if (startsText(bytes, '3D Geometry File Format')) return 'rhino';
  return null;
}
