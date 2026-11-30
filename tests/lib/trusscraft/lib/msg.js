/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the English source table of this module's messages; the same keys are in the add-on's lang/en.json. */
/**
 * msg.js — the words the DOM-free truss modules hand to a person (problem texts). The English table is the source; the same keys are in
 * lang/en.json. msg() prefers the page's catalog (globalThis.ccI18n, set by i18n.js) and falls back to this table, so Node and the tests read English
 * with no init. A value that is an object is a plural, chosen by the fill n ("=0", "=1", then one, then other).
 */
export const MESSAGES = {
  'truss.mouth': {
    one: "Valley set: {n} main truss end at the wing's mouth. They need a girder truss or a bearing wall along the mouth: the girder's forces and a first beam size are listed with the set (its bearings and the walls or posts under them are NOT designed here).",
    other: "Valley set: {n} main trusses end at the wing's mouth. They need a girder truss or a bearing wall along the mouth: the girder's forces and a first beam size are listed with the set (its bearings and the walls or posts under them are NOT designed here).",
  },
  'truss.valleyload.main': 'Valley set: {n} valley trusses stand on the main roof (the wing ridge is {ridge} mm above the plate). Their end reactions load the main trusses\' top chords, and those main trusses are designed with them.',
  'truss.mouthgirder.note': {
    one: 'Mouth girder (a girder truss or a bearing wall along the wing\'s mouth), span {span} mm, carrying {n} main truss end: governing combination "{name}" gives M {M} kN·m, V {V} kN, bearing reactions {RA} kN and {RB} kN (D {dRA} / {dRB}, S {sRA} / {sRB} kN).',
    other: 'Mouth girder (a girder truss or a bearing wall along the wing\'s mouth), span {span} mm, carrying {n} main truss ends: governing combination "{name}" gives M {M} kN·m, V {V} kN, bearing reactions {RA} kN and {RB} kN (D {dRA} / {dRB}, S {sRA} / {sRB} kN).',
  },
  'truss.mouthsize.nofb': 'Mouth girder size: the species table has no Fb (bending) for this species, so the girder is not sized. Enter an Fb to get a first size (it needs a section modulus of {M} kN·m ÷ Fb).',
  'truss.mouthsize.toobig': 'Mouth girder size: even a {id} beam ({b} × {d} mm) is over (bending {pct} % of Fb{defl}). Use a girder truss, glulam or LVL, or a bearing wall: the truss designer sizes it.',
  'truss.mouthsize.toobig.defl': ', deflection {max} mm against {limit} mm',
  'truss.mouthsize.first': "Mouth girder first size, if it is a beam: {id} ({b} × {d} mm), bending {pct} % of Fb {Fb} MPa × CD{defl}{bearing}. Shear, lateral restraint, the plies' nailing and the posts or walls under it are not checked here: the truss designer's.",
  'truss.mouthsize.first.defl': ', dead + snow deflection {max} mm{limit}',
  'truss.mouthsize.first.limit': ' (limit {max} mm, span / {span})',
  'truss.mouthsize.first.nolimit': ' (no limit entered, none checked)',
  'truss.mouthsize.first.bearing': ', bearing at least {len} mm at each end for {R} kN (Fcp {Fcp} MPa)',
  'truss.valleyload.onmain': {
    one: 'Valley trusses on the main roof: {n} main truss take their end reactions as point loads on the top chord (largest on {id}: D {D} kN, S {S} kN about {x} mm from its start). Those trusses are designed with them, each at a panel point of its own.',
    other: 'Valley trusses on the main roof: {n} main trusses take their end reactions as point loads on the top chord (largest on {id}: D {D} kN, S {S} kN about {x} mm from its start). Those trusses are designed with them, each at a panel point of its own.',
  },
  'truss.valleyload.lost': 'Valley trusses on the main roof: on {ids} a valley end falls where the top chord has no joint (on the overhang or past the heel), so that load is NOT in the design: check those trusses for it.',
};

const FILL = /\{\{|\}\}|\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

export function msg(key, fills = {}) {
  const i18n = globalThis.ccI18n;
  if (i18n && typeof i18n.has === 'function' && i18n.has(key)) return i18n.t(key, fills);
  let s = MESSAGES[key];
  if (s === undefined) return key;
  if (typeof s === 'object') {
    const n = fills.n;
    s = s['=' + n] !== undefined ? s['=' + n] : s[new Intl.PluralRules('en').select(Number(n))] ?? s.other;
  }
  return s.replace(FILL, (m, k) => (m === '{{' ? '{' : m === '}}' ? '}' : fills[k] !== undefined && fills[k] !== null ? String(fills[k]) : m));
}
