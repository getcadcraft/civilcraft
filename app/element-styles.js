/* SPDX-License-Identifier: Apache-2.0 */
/**
 * element-styles.js — element styles (s-3037): how each civil element looks in each view, as Design or as Existing. No DOM;
 * bin/test-civilcraft-element-styles.mjs runs it in Node.
 *
 * A record is { type, name, design: { plan, profile, section, view3d }, existing: { … } }. A view holds only what it sets:
 *   { layer, color '#rrggbb', linetype (LINETYPES), weight (mm on paper), pointSymbol (point-markers KINDS), pointScale,
 *     fill: true, fillColor, transparency (0–100), textFont, textHeight (mm on paper), more: { column: text } }
 * `more` carries the spreadsheet columns nothing draws yet, so a company's standard goes out as it came in.
 * A blank view means "as the element is drawn without a style", so a drawing that never uses styles looks as before.
 *
 * The ready standard is built here; a drawing keeps only what differs from it (state.elementStyles), and objects name a
 * style by its NAME, so a drawing follows whichever standard is loaded.
 */

export const VIEWS = ['plan', 'profile', 'section', 'view3d'];
/** The view's words in the standard's column headings. */
export const VIEW_HEAD = { plan: 'Plan', profile: 'Profile', section: 'Cross section', view3d: '3d' };
export const COLUMNS = ['layer', 'color', 'line type', 'line weight', 'point layer', 'point node symbol', 'point block symbol', 'point scale',
  'point rotation', 'point rotation relative to element', 'fill on', 'fill color', 'fill transparency', 'shape pattern', 'text layer', 'text font',
  'text font height', 'text font width', 'text line spacing', 'text justification', 'text style', 'leader layer', 'leader arrowhead height',
  'leader arrowhead width', 'leader arrowhead type (closed,open,hollow,dot,none)', 'leader arrowhead block symbol', 'leader arrowhead block scale',
  'leader arrowhead block rotation relative to leader', 'leader margin', 'leader tail length', 'leader under first line (on,off)'];
/** Dash patterns in mm on paper ([] = solid). '' = as the element is drawn without a style. */
export const LINETYPES = { continuous: [], dashed: [3, 1.5], hidden: [1.5, 0.8], center: [8, 1.5, 1.5, 1.5], phantom: [8, 1.5, 1.5, 1.5, 1.5, 1.5], dotted: [0.3, 1], dashdot: [4, 1, 0.3, 1] };
export const SYMBOLS = ['cross', 'x', 'circle', 'circle-cross', 'dot', 'square', 'triangle', 'diamond'];
export const MAX_RECORDS = 1500, MAX_WEIGHT = 2, MAX_TEXT = 20, MAX_NAME = 80;

const COLOR_NAMES = { red: '#ff0000', yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', blue: '#0000ff', magenta: '#ff00ff', black: '#000000', white: '#000000', gray: '#808080', grey: '#808080', orange: '#ff7f00' };
const ACI = { 1: '#ff0000', 2: '#ffff00', 3: '#00ff00', 4: '#00ffff', 5: '#0000ff', 6: '#ff00ff', 7: '#000000', 8: '#808080', 30: '#ff7f00' };
const LINE_WORDS = { continuous: 'continuous', solid: 'continuous', dashed: 'dashed', dash: 'dashed', hidden: 'hidden', center: 'center', centre: 'center', phantom: 'phantom', dotted: 'dotted', dot: 'dotted', dashdot: 'dashdot', 'dash-dot': 'dashdot' };

export const cleanName = (v) => String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
export const layerName = (v) => String(v ?? '').trim().toUpperCase().replace(/[^A-Z0-9$_-]+/g, '-').slice(0, 31);
export function colorOf(v) {
  const s = String(v ?? '').trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  return (Object.hasOwn(COLOR_NAMES, s) && COLOR_NAMES[s]) || (/^\d{1,3}$/.test(s) && ACI[Number(s)]) || '';
}
const numIn = (v, lo, hi) => {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = Number(String(v).trim().replace(',', '.'));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null;
};
const onOff = (v) => v === true || /^(on|yes|true|1)$/i.test(String(v ?? '').trim());

/** One view from untrusted input; only the keys that set something, always in the same order. */
export function cleanView(o) {
  const out = {};
  if (!o || typeof o !== 'object') return out;
  const layer = layerName(o.layer);
  if (layer) out.layer = layer;
  const color = colorOf(o.color);
  if (color) out.color = color;
  const lt = LINE_WORDS[String(o.linetype ?? '').trim().toLowerCase()];
  if (lt) out.linetype = lt;
  const weight = numIn(o.weight, 0, MAX_WEIGHT);
  if (weight) out.weight = weight;
  const sym = String(o.pointSymbol ?? '').trim().toLowerCase();
  if (SYMBOLS.includes(sym)) out.pointSymbol = sym;
  const scale = numIn(o.pointScale, 0, 20);
  if (scale) out.pointScale = Math.max(0.1, scale);
  if (onOff(o.fill)) out.fill = true;
  const fc = colorOf(o.fillColor);
  if (fc) out.fillColor = fc;
  const tr = numIn(o.transparency, 0, 100);
  if (tr !== null) out.transparency = tr;
  const font = cleanName(o.textFont).replace(/["'\\;<>{}]/g, '').slice(0, 40);
  if (font) out.textFont = font;
  const th = numIn(o.textHeight, 0, MAX_TEXT);
  if (th) out.textHeight = th;
  if (o.more && typeof o.more === 'object') {
    const more = {};
    for (const c of COLUMNS) if (Object.hasOwn(o.more, c)) { const v = cleanName(o.more[c]); if (v) more[c] = v; }
    if (Object.keys(more).length) out.more = more;
  }
  return out;
}
const cleanSide = (o) => Object.fromEntries(VIEWS.map((v) => [v, cleanView(o?.[v])]));

export function cleanRecord(o) {
  if (!o || typeof o !== 'object') return null;
  const type = cleanName(o.type), name = cleanName(o.name);
  if (!type || !name) return null;
  if (o.gone === true) return { type, name, gone: true };
  return { type, name, design: cleanSide(o.design), existing: cleanSide(o.existing) };
}
const keyOf = (r) => r.type.toLowerCase() + '\n' + r.name.toLowerCase();

/** A drawing's (or a stored standard's) changes, from untrusted input: one record per type and name. */
export function cleanElementStyles(list) {
  const seen = new Map();
  for (const o of Array.isArray(list) ? list : []) {
    const r = cleanRecord(o);
    if (r && (seen.has(keyOf(r)) || seen.size < MAX_RECORDS)) seen.set(keyOf(r), r);
  }
  return [...seen.values()];
}

/* ---------- the ready standard ---------- */

const D = 'Default';
const list = (s) => s.split(';');
const ABC = (w) => [D, ...'ABCDE'.split('').map((c) => w + ' ' + c)];
const only = (...types) => types.map((t) => [t, [D]]);
const SURF = [D, 'Surface A', 'Surface B', 'Surface C'];
const surfaceTypes = (p) => [[p + ' boundary'], [p + ' breaklines'], [p + ' contour depression'], [p + ' contour major'], [p + ' contour minor'], [p + ' contour supplementary'],
  [p + ' cross section display', SURF], [p + ' points'], [p + ' profile display', SURF], [p + ' slope arrows'], [p + ' triangles', SURF]].map(([t, n]) => [t, n || [D]]);

/** [category, [[type, names]]]: the categories and order of the requester's workbook. */
export const CATALOG = [
  ['alignment', [...only('Alignment curve data'), ['Alignment line', ABC('Alignment')], ...only('Alignment PC data', 'Alignment PC point', 'Alignment PI data', 'Alignment PI point',
    'Alignment PI tangent line', 'Alignment POB data', 'Alignment POB point', 'Alignment POE data', 'Alignment POE point', 'Alignment PT data', 'Alignment PT point',
    'Alignment station major tick', 'Alignment station minor tick', 'Alignment tangent data'), ['Offset alignment', ABC('Offset Alignment')]]],
  ['section', only('Cross section', 'Cross section grid elevation', 'Cross section grid extra data', 'Cross section grid major', 'Cross section grid minor',
    'Cross section grid offset', 'Cross section grid tick', 'Cross section grid title', 'Cross section label cross slope', 'Cross section label point')],
  ['erosion', [['Erosion Line', list('Silt fence;Fiber roll;Diversion berm;Limit of disturbance')],
    ['Erosion Point', list('Inlet protection;Stabilized entrance;Check dam;Sediment trap;Concrete washout')],
    ['Erosion Area', list('Erosion matting;Seeding;Mulch;Stockpile')]]],
  ['linear', [['Linear feature', list('Approach edge;Approach field;Approach rural;Approach urban;Barrier;Barrier bottom face;Barrier mid face;Barrier top face;Base top;Berm toe;Berm top;Binder top;'
    + 'Boundary exterior;Boundary interior;Breakline;Breakline hidden;Concrete crown;Concrete edge;Concrete top;Curb bottom back;Curb bottom face;Curb flowline;Curb lip of gutter;Curb top back;'
    + 'Curb top face;Default;Ditch bottom;Ditch top;DNC;Driveway edge;Gravel crown;Gravel edge;Gravel top;Guardrail;Guardrail post face;Guardrail rail face;Guardrail terminal face;'
    + 'Gutter flowline;Gutter lip;Null;Pad breakline;Pad daylight;Pad edge;Parcel line;Path edge;Pavement breakline;Pavement crown;Pavement edge;Pavement lane;Property line;Ramp edge;'
    + 'Right-of-way line;Right-of-way line type A;Right-of-way line type B;Right-of-way line type C;Road edge;Section line;Section quarter line;Section sixteenth line;Sidewalk back;'
    + 'Sidewalk face;Sidewalk ramp;Sidewalk stairs;Slope cut;Slope fill;Slope hinge;Slope toe;Slope top;Subbase top;Subgrade;Trail edge;Transverse line;Wall;Wall back bottom;'
    + 'Wall back top;Wall coping bottom;Wall coping top;Wall face bottom;Wall face grade line;Wall face top;Wall footing bottom;Wall footing top')]]],
  ['ownership', [['Ownership parcel', ['Parcel line']], ['Ownership property', ['Property line']],
    ['Ownership right-of-way', list('Right-of-way line;Right-of-way line type A;Right-of-way line type B;Right-of-way line type C')],
    ['Ownership sections', list('Section line;Section quarter line;Section sixteenth line')],
    ['Ownership easement', list('Easement permanent line;Easement temporary line;Easement construction line;Easement utility line')]]],
  ['component', [['Template Component', list('Barrier block;Barrier concrete;Barrier noisewall;Base;Base type A;Base type B;Base type C;Binder course;Cement stabilized soil;Concrete;Curb;Curb asphalt;'
    + 'Curb concrete;Cut;Default;DNC component;Embankment borrow;Embankment fill;Excavation;Fill;Gutter concrete;Null component;Pavement filling;Pavement milling;Piles sheet;Removal base;'
    + 'Removal pavement;Removal structure;Removal subbase;Removal topsoil;RipRap;Rock cut;Sidewalk concrete;Sidewalk hma;Slope armor;Slope paving;Structural backfill;Structural base;'
    + 'Structural concrete;Structural excavation;Structural steel;Subbase;Subbase type A;Subbase type B;Subbase type C;Surface course;Surface course concrete;Surface course hma;'
    + 'Unsuitable;Wall;Wall base;Wall block;Wall concrete;Wall coping;Wall footing')]]],
  ['pad', [['Pad top', list('Default;Pad;Pad top;Pad top gravel;Pad top pavement;Pad top concrete')], ['Pad daylight', list('Default;Pad;Pad daylight;Pad daylight dashed')]]],
  ['points', [...only('Point description', 'Point elevation', 'Point leader', 'Point name'),
    ['Point node', list('As-built point;Boundary point;Control point;Default;DNC point;Survey point')]]],
  ['profile', [...only('Profile curve data', 'Profile grid elevation', 'Profile grid extra data', 'Profile grid major', 'Profile grid minor', 'Profile grid station', 'Profile grid tick'),
    ['Profile line', [...ABC('Alignment'), ...list('Wall top;Wall bottom;Wall grade;Ditch right;Ditch left')]],
    ...only('Profile tangent data', 'Profile VPC data', 'Profile VPC point', 'Profile VPI data', 'Profile VPI point', 'Profile VPI tangent line', 'Profile VPOB data',
      'Profile VPOB point', 'Profile VPOE data', 'Profile VPOE point', 'Profile VPT data', 'Profile VPT point')]],
  ['surface', surfaceTypes('Surface')],
  ['terrain', surfaceTypes('Terrain')],
  ['labels', only('Label point', 'Label slope', 'Label station offset', 'Label element')],
];
export const CATEGORIES = CATALOG.map((c) => c[0]);
export const TYPES = CATALOG.flatMap((c) => c[1].map((t) => t[0]));
export const categoryOf = (type) => CATALOG.find((c) => c[1].some((t) => t[0] === type))?.[0] || 'other';
/** The workbook's misprints (and British spellings), so a file made from it still finds the ready styles. */
const ALIASES = { 'point elevaton': 'Point elevation', 'lable element': 'Label element', 'tranverse line': 'Transverse line', 'fibre roll': 'Fiber roll', 'stabilised entrance': 'Stabilized entrance' };
const fixName = (s) => (Object.hasOwn(ALIASES, s.toLowerCase()) ? ALIASES[s.toLowerCase()] : s);

/* Our own values. Every "Default" design side is blank (nothing changes until someone picks a look); named styles set a color,
 * a line type and a weight by what their name says; the existing side is gray, thinner, and dashed for lines. */
const RED = '#c0392b', ORANGE = '#d35400', GREEN = '#2e7d32', BLUE = '#1565c0', VIOLET = '#6a1b9a', TEAL = '#00838f', BROWN = '#8d6e63', SLATE = '#455a64', GRAY = '#808080';
/* [name pattern, color, weight mm, line type, layer] — the first that matches. */
const RULES = [
  [/hidden/, SLATE, 0.18, 'hidden', 'C-TOPO-BRKL'], [/^breakline$/, SLATE, 0.18, '', 'C-TOPO-BRKL'],
  [/curb|gutter/, ORANGE, 0.35, '', 'C-ROAD-CURB'], [/sidewalk|path|trail|ramp edge/, BROWN, 0.25, '', 'C-ROAD-SDWK'],
  [/pavement crown|concrete crown|gravel crown/, RED, 0.18, 'center', 'C-ROAD-CNTR'], [/pavement|road|approach|driveway/, SLATE, 0.35, '', 'C-ROAD-EDGE'],
  [/gravel/, BROWN, 0.25, 'dashed', 'C-ROAD-EDGE'], [/concrete/, TEAL, 0.25, '', 'C-ROAD-CONC'], [/base|binder|subgrade/, BROWN, 0.18, '', 'C-ROAD-SUBG'],
  [/guardrail|barrier/, VIOLET, 0.5, '', 'C-ROAD-BARR'], [/wall footing/, SLATE, 0.25, 'hidden', 'C-SITE-WALL'], [/wall/, SLATE, 0.5, '', 'C-SITE-WALL'],
  [/ditch|berm|diversion/, BLUE, 0.25, 'dashdot', 'C-TOPO-DTCH'], [/slope|daylight/, GREEN, 0.18, '', 'C-GRAD-SLOP'],
  [/right-of-way line type a/, VIOLET, 0.5, 'center', 'V-ROAD-RWAY'], [/right-of-way line type b/, VIOLET, 0.35, 'dashed', 'V-ROAD-RWAY'],
  [/right-of-way line type c/, VIOLET, 0.25, 'dotted', 'V-ROAD-RWAY'], [/right-of-way/, VIOLET, 0.5, 'phantom', 'V-ROAD-RWAY'],
  [/easement permanent/, TEAL, 0.25, 'dashed', 'V-PROP-ESMT'], [/easement temporary/, TEAL, 0.18, 'dotted', 'V-PROP-ESMT'],
  [/easement construction/, ORANGE, 0.18, 'hidden', 'V-PROP-ESMT'], [/easement utility/, BLUE, 0.25, 'dashdot', 'V-PROP-ESMT'],
  [/section line/, RED, 0.35, 'dashdot', 'V-PROP-SECT'], [/section quarter/, RED, 0.25, 'dashed', 'V-PROP-SECT'], [/section sixteenth/, RED, 0.18, 'dotted', 'V-PROP-SECT'],
  [/property/, BLUE, 0.5, 'phantom', 'V-PROP'], [/parcel/, BLUE, 0.35, '', 'V-PROP'], [/boundary exterior/, RED, 0.5, '', 'C-TOPO-BNDY'], [/boundary interior/, RED, 0.35, 'dashed', 'C-TOPO-BNDY'],
  [/pad top|^pad$|pad edge/, ORANGE, 0.35, '', 'C-GRAD-PADS'], [/pad breakline/, ORANGE, 0.18, '', 'C-GRAD-PADS'],
  [/silt fence/, ORANGE, 0.35, 'dashed', 'C-EROS'], [/fiber roll/, BROWN, 0.5, 'dashdot', 'C-EROS'], [/limit of disturbance/, RED, 0.5, 'phantom', 'C-EROS'],
  [/^(transverse line|dnc.*|null.*)$/, SLATE, 0.13, 'dotted', ''],
];
const COMPONENT_FILL = [[/pavement|surface course/, '#616161'], [/binder/, '#757575'], [/subbase/, '#bcaaa4'], [/base/, '#a1887f'], [/concrete|curb|gutter|sidewalk|coping|footing/, '#b0bec5'],
  [/steel|sheet|barrier/, '#7986cb'], [/removal|milling|excavation|cut|unsuitable/, '#ef9a9a'], [/fill|embankment|backfill/, '#a5d6a7'], [/rip|rock|armor|block/, '#90a4ae']];
const NAMED = { 'Surface A': BLUE, 'Surface B': GREEN, 'Surface C': VIOLET, 'Alignment A': RED, 'Alignment B': BLUE, 'Alignment C': GREEN, 'Alignment D': VIOLET, 'Alignment E': ORANGE,
  'Offset Alignment A': RED, 'Offset Alignment B': BLUE, 'Offset Alignment C': GREEN, 'Offset Alignment D': VIOLET, 'Offset Alignment E': ORANGE };
const NODE = { 'As-built point': ['square', GREEN], 'Boundary point': ['circle', BLUE], 'Control point': ['triangle', RED], 'DNC point': ['x', GRAY], 'Survey point': ['circle-cross', SLATE] };
const EROSION_POINT = { 'Inlet protection': 'square', 'Stabilized entrance': 'diamond', 'Check dam': 'x', 'Sediment trap': 'triangle', 'Concrete washout': 'circle' };
const AREA = { 'Erosion matting': BROWN, Seeding: GREEN, Mulch: ORANGE, Stockpile: SLATE };
const lineType = (type) => !/(data|point|points|node|title|label|description|elevation|name|extra|offset$|station$|triangles|Component|Area)/i.test(type) || /^(Alignment line|Offset alignment)$/.test(type);

function designLook(type, name) {
  if (name === D) return {};
  if (Object.hasOwn(NAMED, name)) return { color: NAMED[name], weight: 0.35 };
  if (type === 'Point node') { const [sym, color] = NODE[name] || ['cross', SLATE]; return { pointSymbol: sym, color, pointScale: 1 }; }
  if (type === 'Erosion Point') return { pointSymbol: EROSION_POINT[name] || 'circle', color: ORANGE, pointScale: 1.5, layer: 'C-EROS' };
  if (type === 'Erosion Area') return { color: AREA[name] || BROWN, fill: true, fillColor: AREA[name] || BROWN, transparency: 75, layer: 'C-EROS' };
  const n = name.toLowerCase();
  if (type === 'Template Component') {
    const fill = COMPONENT_FILL.find(([re]) => re.test(n));
    return fill ? { color: SLATE, weight: 0.18, fillColor: fill[1], transparency: 55 } : {};
  }
  if (type === 'Profile line') {
    if (n === 'wall grade') return { color: GREEN, weight: 0.35, linetype: 'dashed' };
    return { color: n.startsWith('wall') ? SLATE : BLUE, weight: 0.35 };
  }
  if (name === 'Pad daylight dashed') return { color: GREEN, weight: 0.18, linetype: 'dashed', layer: 'C-GRAD-DAYL' };
  if (type === 'Pad daylight') return { color: GREEN, weight: 0.25, layer: 'C-GRAD-DAYL' };
  if (n === 'pad top gravel') return { color: BROWN, weight: 0.35, layer: 'C-GRAD-PADS' };
  if (n === 'pad top pavement') return { color: SLATE, weight: 0.35, layer: 'C-GRAD-PADS' };
  if (n === 'pad top concrete') return { color: TEAL, weight: 0.35, layer: 'C-GRAD-PADS' };
  const r = RULES.find(([re]) => re.test(n));
  return r ? { color: r[1], weight: r[2], linetype: r[3], layer: r[4] } : {};
}
function existingLook(type, name, design) {
  if (type.startsWith('Surface ') && name === D) return {};   // drawings already show the existing ground this way: keep it
  const out = { color: GRAY, weight: 0.18 };
  if (design.layer) out.layer = design.layer + '-E';
  if (design.pointSymbol) { out.pointSymbol = design.pointSymbol; out.pointScale = design.pointScale; }
  if (design.fillColor) { out.fillColor = GRAY; out.transparency = 80; }
  if (design.fill) out.fill = true;
  if (lineType(type)) out.linetype = 'dashed';
  return out;
}
let ready = null;
function makeReady() {
  if (ready) return ready;
  ready = [];
  for (const [, types] of CATALOG) for (const [type, names] of types) for (const name of names) {
    const d = designLook(type, name), e = existingLook(type, name, d);
    const side = (v) => Object.fromEntries(VIEWS.map((k) => [k, v]));
    ready.push(cleanRecord({ type, name, design: side(d), existing: side(e) }));
  }
  return ready;
}
export const readyStyles = () => structuredClone(makeReady());

/* ---------- the standard in use: ready + the drawing's changes ---------- */

const merged = new WeakMap();
function merge(changes) {
  const map = new Map(makeReady().map((r) => [keyOf(r), r]));
  for (const r of changes) { if (r.gone) map.delete(keyOf(r)); else map.set(keyOf(r), r); }
  return [...map.values()];
}
/** The styles in use in a drawing. Never change what comes back: use setStyle and friends. */
export function stylesOf(state) {
  const changes = state?.elementStyles;
  if (!changes?.length) return makeReady();
  const c = merged.get(changes);
  if (c) return c;
  const out = merge(changes);
  merged.set(changes, out);
  return out;
}

const indexes = new WeakMap();
function indexOf(styles) {
  let m = indexes.get(styles);
  if (!m) indexes.set(styles, (m = new Map(styles.map((r) => [keyOf(r), r]))));
  return m;
}
/** The record of a type and name; a name the type does not have falls back to its Default; else null. */
export function findStyle(styles, type, name) {
  const m = indexOf(styles), t = String(type).toLowerCase();
  return m.get(t + '\n' + String(name || D).toLowerCase()) || m.get(t + '\n' + D.toLowerCase()) || null;
}
/** A view of a style, Design or Existing ({} = draw the element as without a style). */
export const viewOf = (styles, type, name, existing, view = 'plan') => findStyle(styles, type, name)?.[existing ? 'existing' : 'design'][view] || {};
/** The names a dropdown offers for one or more types (Default first when a type has one). */
export function namesOf(styles, ...types) {
  const out = [], seen = new Set();
  for (const t of types) for (const r of styles) if (r.type === t && !seen.has(r.name.toLowerCase())) { seen.add(r.name.toLowerCase()); out.push(r.name); }
  return out;
}
/** The ownership type that has a name (a parcel may take any ownership line). */
export function ownershipType(styles, name) {
  const m = indexOf(styles), n = String(name || '').toLowerCase();
  return CATALOG.find((c) => c[0] === 'ownership')[1].map((t) => t[0]).find((t) => m.has(t.toLowerCase() + '\n' + n)) || 'Ownership parcel';
}

/** What a drawing keeps for a whole list: the records that differ from the ready ones, and the ready ones taken out. */
export function diffStyles(styles) {
  const ready = new Map(makeReady().map((r) => [keyOf(r), r])), out = [];
  for (const o of styles) {
    const r = cleanRecord(o);
    if (!r || r.gone) continue;
    const was = ready.get(keyOf(r));
    ready.delete(keyOf(r));
    if (!was || JSON.stringify(was) !== JSON.stringify(r)) out.push(r);
  }
  for (const r of ready.values()) out.push({ type: r.type, name: r.name, gone: true });
  return out.slice(0, MAX_RECORDS);
}
function store(state, changes) {
  if (changes.length) state.elementStyles = changes; else delete state.elementStyles;
}
/** Add or replace one style. */
export function setStyle(state, rec) {
  const r = cleanRecord(rec);
  if (!r || r.gone) return false;
  const was = makeReady().find((x) => keyOf(x) === keyOf(r));
  const rest = (state.elementStyles || []).filter((x) => keyOf(x) !== keyOf(r));
  store(state, was && JSON.stringify(was) === JSON.stringify(r) ? rest : [...rest, r].slice(-MAX_RECORDS));
  return true;
}
/** Take a style out. A type's Default stays (it is what an unknown name falls back to). */
export function deleteStyle(state, type, name) {
  if (String(name).toLowerCase() === D.toLowerCase()) return false;
  const key = keyOf({ type: cleanName(type), name: cleanName(name) });
  const rest = (state.elementStyles || []).filter((x) => keyOf(x) !== key);
  const was = makeReady().find((x) => keyOf(x) === key);
  store(state, was ? [...rest, { type: was.type, name: was.name, gone: true }] : rest);
  return true;
}
export function resetStyle(state, type, name) {
  const key = keyOf({ type: cleanName(type), name: cleanName(name) });
  store(state, (state.elementStyles || []).filter((x) => keyOf(x) !== key));
}
export const resetAll = (state) => { delete state.elementStyles; };
export const isReadyStyle = (type, name) => makeReady().some((x) => keyOf(x) === keyOf({ type, name }));
export const isChanged = (state, type, name) => (state.elementStyles || []).some((x) => keyOf(x) === keyOf({ type, name }));

/* ---------- CSV (the workbook's column headings) ---------- */

const FIELD = { layer: 'layer', color: 'color', 'line type': 'linetype', 'line weight': 'weight', 'point node symbol': 'pointSymbol', 'point scale': 'pointScale',
  'fill on': 'fill', 'fill color': 'fillColor', 'fill transparency': 'transparency', 'text font': 'textFont', 'text font height': 'textHeight' };
const headOf = (side, view, col) => (side === 'existing' ? 'Existing ' : '') + VIEW_HEAD[view] + ' ' + col;
const COLS = ['design', 'existing'].flatMap((side) => VIEWS.flatMap((view) => COLUMNS.map((col) => ({ side, view, col, head: headOf(side, view, col) }))));
export const CSV_HEAD = ['Element type', 'Name', ...COLS.map((c) => c.head)];

const quote = (v) => {
  let s = String(v ?? '');
  if (/^[=+@\t]/.test(s)) s = "'" + s;   // a spreadsheet would run it
  return /[",\r\n;]/.test(s) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
function cell(view, col) {
  const k = FIELD[col];
  if (k && view[k] !== undefined) return k === 'fill' ? 'on' : String(view[k]);
  return view.more?.[col] ?? '';
}
export function toCsv(styles) {
  const rows = [CSV_HEAD.map(quote).join(',')];
  for (const r of styles) rows.push([quote(r.type), quote(r.name), ...COLS.map((c) => quote(cell(r[c.side][c.view], c.col)))].join(','));
  return rows.join('\r\n') + '\r\n';
}
/** CSV text → rows of cells. The separator is the first of , ; tab found in the heading line. */
export function parseCsv(text) {
  const s = String(text ?? '').replace(/^\uFEFF/, ''), head = s.slice(0, (s.search(/\r|\n/) + 1 || s.length + 1) - 1);
  const sep = [',', ';', '\t'].find((c) => head.includes(c)) || ',';
  const rows = [];
  let row = [], v = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { v += '"'; i++; } else q = false; } else v += c; continue; }
    if (c === '"' && v === '') q = true;
    else if (c === sep) { row.push(v); v = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(v); v = ''; rows.push(row); row = []; }
    else v += c;
  }
  if (v !== '' || row.length) { row.push(v); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
}
/**
 * A standard from a CSV. → { ok, why: 'head' | 'empty', rows: [{ record, valued }], notes: [{ row, column, value }] }
 * `valued` = the row fills at least one column; a row with only type and name (as the workbook is today) changes no style
 * that already exists. Cells that cannot be read as what their column takes are carried as text and listed in `notes`.
 */
export function fromCsv(text) {
  const all = parseCsv(text), notes = [];
  const head = (all[0] || []).map((h) => h.trim().toLowerCase().replace(/\s+/g, ' '));
  const iType = head.indexOf('element type'), iName = head.indexOf('name');
  if (iType < 0 || iName < 0) return { ok: false, why: 'head', rows: [], notes };
  const at = COLS.map((c) => head.indexOf(c.head.toLowerCase()));
  const rows = [];
  for (let n = 1; n < all.length && rows.length < MAX_RECORDS; n++) {
    const line = all[n], get = (i) => (i < 0 ? '' : String(line[i] ?? '').trim().replace(/^'(?=[=+@])/, ''));
    let type = fixName(cleanName(get(iType)));
    const name = fixName(cleanName(get(iName)));
    type = TYPES.find((x) => x.toLowerCase() === type.toLowerCase()) || type;
    if (!type || !name) continue;
    const raw = { type, name, design: {}, existing: {} };
    let valued = false;
    COLS.forEach((c, i) => {
      const v = get(at[i]);
      if (!v) return;
      valued = true;
      const view = (raw[c.side][c.view] ||= {}), k = FIELD[c.col];
      if (k && (cleanView({ [k]: v })[k] !== undefined || (k === 'fill' && /^(off|no|false|0)$/i.test(v)))) view[k] = v;
      else { (view.more ||= {})[c.col] = v; if (k) notes.push({ row: n + 1, column: c.head, value: v.slice(0, 60) }); }
    });
    const record = cleanRecord(raw);
    if (record) rows.push({ record, valued });
  }
  return rows.length ? { ok: true, rows, notes } : { ok: false, why: 'empty', rows, notes };
}
/** A CSV's rows into the standard in use: add and replace; nothing is taken out. → { added, changed, same } */
export function importRows(state, rows) {
  const count = { added: 0, changed: 0, same: 0 };
  const map = new Map(stylesOf(state).map((r) => [keyOf(r), r]));
  for (const { record, valued } of rows) {
    const k = keyOf(record), was = map.get(k);
    if (was && (!valued || JSON.stringify(was) === JSON.stringify({ ...record, type: was.type, name: was.name }))) { count.same++; continue; }
    count[was ? 'changed' : 'added']++;
    map.set(k, was ? { ...record, type: was.type, name: was.name } : record);
  }
  store(state, diffStyles([...map.values()]));
  return count;
}

/* ---------- what an element of the drawing keeps ---------- */

/** The keys an element stores: es = its style's name, existing = it takes the Existing side. Nothing when neither is set, so a
 *  drawing that never used styles saves as before (older builds ignore both keys). */
export function styleKeys(o) {
  const es = cleanName(o?.es);
  return { ...(es ? { es } : {}), ...(o?.existing === true ? { existing: true } : {}) };
}
/** The shown-surface panel's and a terrain's own dropdowns. */
export const SURFACE_PARTS = ['surface', 'contours', 'labels', 'triangles', 'points', 'pointLabels', 'breaklines', 'edge', 'slopes'];
export function cleanPartStyles(o) {
  const out = {};
  if (o && typeof o === 'object') for (const k of SURFACE_PARTS) { const v = cleanName(o[k]); if (v) out[k] = v; }
  return Object.keys(out).length ? out : null;
}
