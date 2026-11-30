/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dxf-structure.mjs — a structural validator for the ASCII DXF R2000 (AC1015) files CadCraft (dxf2000.js) and BimCraft (plan-dxf.js)
 * write (sg-2166: AutoCAD 2024 said "Invalid or incomplete DXF input"). The ODA File Converter and ezdxf open files AutoCAD refuses, so this
 * checks, from the text alone, what AutoCAD's own R2000 DXF files always have and what ezdxf (MIT) writes for AutoCAD:
 *
 *   sections   HEADER (with $ACADVER AC1015 and $HANDSEED), CLASSES, TABLES, BLOCKS, ENTITIES, OBJECTS, then EOF; group codes are numbers
 *   handles    every object has one (5, DIMSTYLE 105), none twice, none 0, $HANDSEED above all; every owner (330) and every pointer
 *              (340 / 350 / 360 / 390 / 331) names an object of the file (0 only where AutoCAD writes it: a table's and the root dictionary's owner)
 *   tables     the nine tables, each TABLE with 100 AcDbSymbolTable and DIMSTYLE also with 100 AcDbDimStyleTable; records owned by their table;
 *              the entries AutoCAD needs (VPORT *Active, LTYPE ByBlock / ByLayer / Continuous, LAYER 0, STYLE Standard, APPID ACAD,
 *              DIMSTYLE Standard, BLOCK_RECORD *Model_Space / *Paper_Space); a DIMSTYLE record carries only R2000 groups, each once;
 *              every LAYER's 390 names an ACDBPLACEHOLDER
 *   blocks     each BLOCK_RECORD has its BLOCK … ENDBLK, both owned by it; each DIMENSION's block (2) and style (3) exist
 *   xdata      every 1001 application is in the APPID table
 *   objects    the root dictionary holds ACAD_GROUP, ACAD_LAYOUT, ACAD_MLINESTYLE and ACAD_PLOTSTYLENAME; each layout's 330 is a
 *              BLOCK_RECORD whose 340 names it back; objects of a class type (ACDBDICTIONARYWDFLT, ACDBPLACEHOLDER, LAYOUT, SCALE …) are
 *              listed in CLASSES
 *
 *   validateDxf(text) → { problems: string[], info: { version, handles, entities } }
 *   node tools/dwg-test/dxf-structure.mjs file.dxf…      prints the problems of each file
 *
 * It proves a file is well-formed by these rules; it does not prove AutoCAD opens it.
 */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Group codes that hold a handle pointing at another object (not the object's own). */
const POINTERS = new Set([330, 331, 340, 350, 360, 390]);
/** The groups an R2000 (AC1015) DIMSTYLE record may carry after 2 / 70 (DXF reference, AutoCAD 2000; 69 / 70 / 341–344 names, 289 …). */
const DIMSTYLE_R2000 = new Set([3, 4, 40, 41, 42, 43, 44, 45, 46, 47, 48, 140, 141, 142, 143, 144, 145, 146, 147, 148, 71, 72, 73, 74, 75, 76, 77, 78, 79,
  170, 171, 172, 173, 174, 175, 176, 177, 178, 179, 270, 271, 272, 273, 274, 275, 276, 277, 278, 279, 280, 281, 282, 283, 284, 285, 286, 287, 288, 289,
  340, 341, 342, 343, 344, 371, 372]);
/** Object types (OBJECTS section) that AutoCAD keeps through a class: they must be listed in CLASSES. */
const CLASS_TYPES = new Set(['ACDBDICTIONARYWDFLT', 'ACDBPLACEHOLDER', 'LAYOUT', 'SCALE', 'DICTIONARYVAR', 'PDFDEFINITION', 'GEODATA', 'MATERIAL',
  'VISUALSTYLE', 'TABLESTYLE', 'MLEADERSTYLE', 'SPATIAL_FILTER', 'IMAGEDEF', 'IMAGEDEF_REACTOR', 'RASTERVARIABLES', 'WIPEOUTVARIABLES']);
const TABLES = ['VPORT', 'LTYPE', 'LAYER', 'STYLE', 'VIEW', 'UCS', 'APPID', 'DIMSTYLE', 'BLOCK_RECORD'];
const REQUIRED = { VPORT: ['*ACTIVE'], LTYPE: ['BYBLOCK', 'BYLAYER', 'CONTINUOUS'], LAYER: ['0'], STYLE: ['STANDARD'], APPID: ['ACAD'],
  BLOCK_RECORD: ['*MODEL_SPACE', '*PAPER_SPACE'] };

/** Text → [{ code, value }] (the value with its line end removed, untrimmed for strings, trimmed for the code). */
function tags(text) {
  const lines = String(text).split(/\r?\n/);
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  const out = [];
  for (let i = 0; i + 1 < lines.length; i += 2) out.push({ code: Number(lines[i].trim()), raw: lines[i], value: lines[i + 1], line: i + 1 });
  return { out, odd: lines.length % 2 === 1 };
}

/** Group the tags into records: each starts at a group 0. */
function records(list) {
  const recs = [];
  let cur = null;
  for (const t of list) {
    if (t.code === 0) { cur = { type: t.value.trim(), tags: [], line: t.line }; recs.push(cur); } else if (cur) cur.tags.push(t);
  }
  return recs;
}
const first = (r, code) => { const t = r.tags.find((x) => x.code === code); return t ? t.value.trim() : undefined; };
/** The owner: the first 330 outside a 102 {…} group (reactors and extension dictionaries come before it). */
const ownerOf = (r) => { let inGroup = false; for (const t of r.tags) { if (t.code === 102) { inGroup = t.value.trim().startsWith('{'); continue; } if (!inGroup && t.code === 330) return t.value.trim(); } return undefined; };
const all = (r, code) => r.tags.filter((x) => x.code === code).map((x) => x.value.trim());

export function validateDxf(text) {
  const P = [];
  const bad = (m) => { if (P.length < 200) P.push(m); };
  const { out: list, odd } = tags(text);
  if (odd) bad('odd number of lines: a group code without its value');
  for (const t of list) if (!/^\s*-?\d+\s*$/.test(t.raw)) { bad(`line ${t.line}: group code "${t.raw}" is not a number`); break; }
  const recs = records(list);
  const info = { version: '', handles: 0, entities: 0 };

  // ---------------------------------------------------------------- sections
  const sections = [];
  let sec = null;
  for (const r of recs) {
    if (r.type === 'SECTION') { sec = { name: first(r, 2), recs: [] }; sections.push(sec); continue; }
    if (r.type === 'ENDSEC') { sec = null; continue; }
    if (r.type === 'EOF') { sec = 'eof'; continue; }
    if (sec && sec !== 'eof') sec.recs.push(r);
    else if (sec !== 'eof') bad(`${r.type} outside any section (line ${r.line})`);
  }
  if (recs.length && recs[recs.length - 1].type !== 'EOF') bad('the file does not end with EOF');
  const names = sections.map((s) => s.name);
  const want = ['HEADER', 'CLASSES', 'TABLES', 'BLOCKS', 'ENTITIES', 'OBJECTS'];
  if (names.filter((n) => n !== 'THUMBNAILIMAGE').join() !== want.join()) bad('sections ' + names.join(', ') + ' — AutoCAD writes ' + want.join(', '));
  const S = Object.fromEntries(sections.map((s) => [s.name, s]));

  // ---------------------------------------------------------------- header
  const hv = new Map();
  if (S.HEADER) {
    // the HEADER is one record (its first SECTION … ENDSEC): variables are 9 groups followed by their values
    const htags = list.slice(list.findIndex((t) => t.code === 2 && t.value.trim() === 'HEADER') + 1);
    let name = null;
    for (const t of htags) { if (t.code === 0) break; if (t.code === 9) { name = t.value.trim(); hv.set(name, []); } else if (name) hv.get(name).push(t); }
  }
  info.version = hv.get('$ACADVER')?.[0]?.value.trim() || '';
  if (info.version !== 'AC1015') bad('$ACADVER is ' + (info.version || 'missing') + ', not AC1015');
  const seedTag = hv.get('$HANDSEED')?.[0];
  const seed = seedTag && seedTag.code === 5 ? parseInt(seedTag.value.trim(), 16) : NaN;
  if (!Number.isFinite(seed)) bad('$HANDSEED missing or not a group 5 handle');

  // ---------------------------------------------------------------- handles
  const byH = new Map();   // handle (upper hex) → record
  for (const s of sections) {
    if (s.name === 'HEADER') continue;
    for (const r of s.recs) {
      if (s.name === 'CLASSES' || /^END(TAB|BLK|SEC)$/.test(r.type) && s.name !== 'BLOCKS') continue;
      if (r.type === 'ENDTAB') continue;
      const hs = r.type === 'DIMSTYLE' && s.name === 'TABLES' ? all(r, 105) : all(r, 5);
      const own = r.type === 'DIMSTYLE' ? r.tags.find((x) => x.code === 105) : r.tags.find((x) => x.code === 5);
      if (!own) { bad(`${r.type} (line ${r.line}) has no handle`); continue; }
      if (r.type === 'DIMSTYLE' && s.name === 'TABLES' && first(r, 5) !== undefined) bad(`DIMSTYLE ${first(r, 2)}: handle in group 5, AutoCAD writes 105`);
      if (hs.length > 1) bad(`${r.type} (line ${r.line}) has two handles`);
      const h = own.value.trim().toUpperCase();
      if (!/^[0-9A-F]+$/.test(h) || /^0+$/.test(h)) { bad(`${r.type} (line ${r.line}): bad handle "${own.value}"`); continue; }
      if (byH.has(h)) bad(`handle ${h} twice (${byH.get(h).type} and ${r.type})`);
      byH.set(h, r); r.h = h; r.section = s.name;
      if (parseInt(h, 16) >= seed) bad(`handle ${h} (${r.type}) is not below $HANDSEED ${seedTag?.value.trim()}`);
    }
  }
  info.handles = byH.size;
  const nullOwnerOk = (r) => r.type === 'TABLE' || r.type === 'ACAD_PROXY_OBJECT' || (r.type === 'DICTIONARY' && r.section === 'OBJECTS' && r === rootDict);
  let rootDict = S.OBJECTS?.recs.find((r) => r.type === 'DICTIONARY') || null;
  for (const r of byH.values()) {
    let inReactors = false, inXdata = false;
    for (const t of r.tags) {
      if (t.code >= 1000) { inXdata = true; }
      if (inXdata) continue;
      if (t.code === 102) { inReactors = t.value.trim().startsWith('{'); continue; }
      if (!POINTERS.has(t.code)) continue;
      const v = t.value.trim().toUpperCase();
      if (v === '0' || v === '') {
        // AutoCAD's own files leave many soft pointers null; an owner, a dictionary entry and a layer's plot style never are
        const mustBeSet = (t.code === 330 && !inReactors && !nullOwnerOk(r)) || (t.code === 390 && r.type === 'LAYER') || (t.code === 350 && /^(DICTIONARY|ACDBDICTIONARYWDFLT)$/.test(r.type));
        if (mustBeSet) bad(`${r.type} ${r.h}: group ${t.code} is a null handle`);
        continue;
      }
      if (!byH.has(v)) bad(`${r.type} ${r.h}: group ${t.code} names ${v}, which is not in the file`);
    }
    if (!r.tags.some((t) => t.code === 330)) bad(`${r.type} ${r.h} has no owner (330)`);
  }

  // ---------------------------------------------------------------- tables
  const recordsOf = new Map();   // table name → [records]
  if (S.TABLES) {
    let tab = null;
    for (const r of S.TABLES.recs) {
      if (r.type === 'TABLE') {
        tab = { name: first(r, 2), head: r, recs: [] };
        if (recordsOf.has(tab.name)) bad('table ' + tab.name + ' twice');
        recordsOf.set(tab.name, tab.recs);
        const subs = all(r, 100);
        if (subs[0] !== 'AcDbSymbolTable') bad(`TABLE ${tab.name}: no 100 AcDbSymbolTable`);
        if (tab.name === 'DIMSTYLE' && subs[1] !== 'AcDbDimStyleTable') bad('TABLE DIMSTYLE: no 100 AcDbDimStyleTable after AcDbSymbolTable (AutoCAD needs it)');
        if (tab.name !== 'DIMSTYLE' && subs.length > 1) bad(`TABLE ${tab.name}: extra subclass ${subs.slice(1).join(', ')}`);
        if (ownerOf(r) !== '0') bad(`TABLE ${tab.name}: owner is not 0`);
        continue;
      }
      if (r.type === 'ENDTAB') { tab = null; continue; }
      if (!tab) { bad(`${r.type} outside a TABLE`); continue; }
      if (r.type !== tab.name) bad(`${r.type} inside TABLE ${tab.name}`);
      tab.recs.push(r);
      if (ownerOf(r)?.toUpperCase() !== tab.head.h) bad(`${r.type} ${first(r, 2)}: owner ${ownerOf(r)} is not its table ${tab.head.h}`);
      const subs = all(r, 100);
      if (subs[0] !== 'AcDbSymbolTableRecord' || subs.length !== 2) bad(`${r.type} ${first(r, 2)}: subclasses ${subs.join(', ')}`);
    }
    for (const t of TABLES) if (!recordsOf.has(t)) bad('table ' + t + ' missing');
    for (const [t, need] of Object.entries(REQUIRED)) {
      const have = new Set((recordsOf.get(t) || []).map((r) => String(first(r, 2) || '').toUpperCase()));
      for (const n of need) if (!have.has(n)) bad(`table ${t} has no ${n}`);
    }
    for (const [t, rs] of recordsOf) {
      const seen = new Set();
      for (const r of rs) {
        const n = String(first(r, 2) || '').toUpperCase();
        if (t !== 'VPORT' && seen.has(n)) bad(`table ${t}: ${n} twice`);
        seen.add(n);
      }
    }
    for (const r of recordsOf.get('DIMSTYLE') || []) {
      const after = r.tags.slice(r.tags.findIndex((x) => x.code === 2) + 1);
      const flagsAt = after.findIndex((x) => x.code === 70);
      const rest = after.filter((x, i) => i !== flagsAt && x.code !== 100 && x.code !== 105 && x.code !== 330 && x.code !== 102);
      const seen = new Set();
      for (const x of rest) {
        if (x.code >= 1000) break;
        if (!DIMSTYLE_R2000.has(x.code)) bad(`DIMSTYLE ${first(r, 2)}: group ${x.code} is not an R2000 DIMSTYLE group`);
        if (seen.has(x.code)) bad(`DIMSTYLE ${first(r, 2)}: group ${x.code} twice`);
        seen.add(x.code);
      }
      if (r.tags.some((x) => x.code === 1001)) bad(`DIMSTYLE ${first(r, 2)} carries xdata`);
    }
    for (const r of recordsOf.get('LAYER') || []) {
      const ps = first(r, 390);
      if (!ps) bad(`LAYER ${first(r, 2)}: no plot style (390)`);
      else if (byH.get(ps.toUpperCase())?.type !== 'ACDBPLACEHOLDER') bad(`LAYER ${first(r, 2)}: 390 ${ps} is not an ACDBPLACEHOLDER`);
    }
  }

  // ---------------------------------------------------------------- blocks
  const brByName = new Map((recordsOf.get('BLOCK_RECORD') || []).map((r) => [String(first(r, 2)).toUpperCase(), r]));
  if (S.BLOCKS) {
    const seen = new Set();
    let open = null;
    for (const r of S.BLOCKS.recs) {
      if (r.type === 'BLOCK') {
        if (open) bad(`BLOCK ${first(open, 2)} has no ENDBLK`);
        open = r;
        const n = String(first(r, 2)).toUpperCase(), br = brByName.get(n);
        if (!br) bad(`BLOCK ${n}: no BLOCK_RECORD of that name`);
        else if (ownerOf(r)?.toUpperCase() !== br.h) bad(`BLOCK ${n}: owner is not its BLOCK_RECORD`);
        if (seen.has(n)) bad(`BLOCK ${n} twice`); seen.add(n);
        if (all(r, 100).join() !== 'AcDbEntity,AcDbBlockBegin') bad(`BLOCK ${n}: subclasses ${all(r, 100).join(', ')}`);
        continue;
      }
      if (r.type === 'ENDBLK') {
        if (!open) { bad('ENDBLK without BLOCK'); continue; }
        if (ownerOf(r) !== ownerOf(open)) bad(`ENDBLK of ${first(open, 2)}: owner is not its BLOCK_RECORD`);
        open = null; continue;
      }
      if (!open) bad(`${r.type} in BLOCKS outside a block`);
    }
    if (open) bad(`BLOCK ${first(open, 2)} has no ENDBLK`);
    for (const n of brByName.keys()) if (!seen.has(n)) bad(`BLOCK_RECORD ${n} has no BLOCK in BLOCKS`);
  }

  // ---------------------------------------------------------------- entities (in ENTITIES and in blocks)
  const apps = new Set((recordsOf.get('APPID') || []).map((r) => String(first(r, 2)).toUpperCase()));
  const dimstyles = new Set((recordsOf.get('DIMSTYLE') || []).map((r) => String(first(r, 2)).toUpperCase()));
  const layers = new Set((recordsOf.get('LAYER') || []).map((r) => String(first(r, 2)).toUpperCase()));
  for (const s of [S.ENTITIES, S.BLOCKS].filter(Boolean)) {
    for (const r of s.recs) {
      if (r.type === 'BLOCK' || r.type === 'ENDBLK') continue;
      if (s === S.ENTITIES) info.entities++;
      if (all(r, 100)[0] !== 'AcDbEntity') bad(`${r.type} ${r.h}: first subclass is not AcDbEntity`);
      const lay = first(r, 8);
      if (lay !== undefined && !layers.has(lay.toUpperCase())) bad(`${r.type} ${r.h}: layer ${lay} is not in the LAYER table`);
      if (r.type === 'DIMENSION') {
        const b = String(first(r, 2) || '').toUpperCase();
        if (!brByName.has(b)) bad(`DIMENSION ${r.h}: block ${b} does not exist`);
        const st = String(first(r, 3) || 'STANDARD').toUpperCase();
        if (!dimstyles.has(st)) bad(`DIMENSION ${r.h}: style ${st} is not in the DIMSTYLE table`);
      }
    }
  }
  for (const r of byH.values()) for (const a of all(r, 1001)) if (!apps.has(a.toUpperCase())) bad(`${r.type} ${r.h}: xdata application ${a} is not in the APPID table`);

  // ---------------------------------------------------------------- objects and classes
  const classes = new Set((S.CLASSES?.recs || []).filter((r) => r.type === 'CLASS').map((r) => String(first(r, 1)).toUpperCase()));
  if (!rootDict) bad('OBJECTS: no root dictionary');
  else {
    if (ownerOf(rootDict) !== '0') bad('root dictionary: owner is not 0');
    const keys = new Set(all(rootDict, 3).map((k) => k.toUpperCase()));
    for (const k of ['ACAD_GROUP', 'ACAD_LAYOUT', 'ACAD_MLINESTYLE', 'ACAD_PLOTSTYLENAME']) if (!keys.has(k)) bad('root dictionary has no ' + k);
  }
  for (const r of S.OBJECTS?.recs || []) {
    if (CLASS_TYPES.has(r.type) && !classes.has(r.type)) bad(`${r.type} ${r.h}: its class is not listed in CLASSES`);
    if (r.type === 'LAYOUT') {
      const owner = all(r, 330).pop()?.toUpperCase();
      const br = byH.get(owner);
      if (!br || br.type !== 'BLOCK_RECORD') bad(`LAYOUT ${first(r, 1)}: its block record (last 330) is not a BLOCK_RECORD`);
      else if (first(br, 340)?.toUpperCase() !== r.h) bad(`LAYOUT ${first(r, 1)}: BLOCK_RECORD ${first(br, 2)} does not name it back (340)`);
    }
  }
  return { problems: P, info };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  let n = 0;
  for (const f of process.argv.slice(2)) {
    const { problems, info } = validateDxf(fs.readFileSync(f, 'latin1'));
    console.log(`${f.split('/').pop()} ${info.version} ${problems.length ? problems.length + ' problem(s)' : 'ok'}`);
    for (const p of problems) console.log('   - ' + p);
    n += problems.length ? 1 : 0;
  }
  process.exit(n ? 1 : 0);
}
