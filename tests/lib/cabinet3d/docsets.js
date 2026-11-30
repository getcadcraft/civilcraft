/* SPDX-License-Identifier: Apache-2.0 */
/**
 * docsets.js — document sets in several languages from one project (0.12 EC.2.2). DOM-free.
 *
 * ONE project holds the facts once (devices, wires, terminal strips) and a table of texts with one entry per language. A document set is the same
 * documents written in one language: column headings, document titles, device descriptions and marking labels, numbers with that language's decimal sign.
 *   project = { format 'cadcraft-docsets', version 1, name, number, revision, base ('en'), languages: ['en', 'de'],
 *               texts: { key: { en, de, … } }                   a description that starts with @ names a key here; any other text is used as it stands
 *               devices: [{ tag, device (catalogue id), desc, mfr, part }],  wires: [{ id, from, to, color, mm2, len (mm) }],  strips (a terminal-strips file's object) }
 * A text missing in a language falls back to the base language and is REPORTED (missing), never silently left as a key.
 * The headings (HEAD) are written by us for eight languages and have not been read by a native speaker: the panel and the listing say so.
 *
 *   LANGS · HEAD · cleanProject(obj) → project · readProject(text) · toText(project)
 *   word(lang, key) → heading · fmtNum(n, lang, dp) → '1,5' or '1.5'
 *   build(project, lang, { catalog }) → { lang, documents: [{ id, title, columns, rows }], missing: [{ key, lang }] }
 *   completeness(project) → [{ lang, have, total, pct }] · allSets(project, opts) → [build…] · toMarkdown(set, project)
 */
import { rows as stripRows, cleanStrips, TYPES, toCsv } from './terminals.js';
export { toCsv };

export const FORMAT = 'cadcraft-docsets';
export const VERSION = 1;
export const LANGS = { en: 'English', de: 'Deutsch', fr: 'Français', es: 'Español', it: 'Italiano', nl: 'Nederlands', pt: 'Português', sv: 'Svenska' };
const COMMA = new Set(['de', 'fr', 'es', 'it', 'nl', 'pt', 'sv']);

// order of languages: en de fr es it nl pt sv. Written for this add-on; not read by a native speaker.
const W = (s) => Object.fromEntries(Object.keys(LANGS).map((l, i) => [l, s.split('|')[i]]));
export const HEAD = {
  // i18n-ignore: the labels are written out in every language of the document set
  strip: W('Terminal strip|Klemmleiste|Bornier|Regleta de bornes|Morsettiera|Klemmenstrook|Régua de bornes|Plintrad'),
  terminal: W('Terminal|Klemme|Borne|Borne|Morsetto|Klem|Borne|Plint'),
  label: W('Label|Beschriftung|Repère|Etiqueta|Etichetta|Label|Etiqueta|Märkning'),
  potential: W('Potential|Potenzial|Potentiel|Potencial|Potenziale|Potentiaal|Potencial|Potential'),
  wire: W('Wire|Leiter|Fil|Conductor|Conduttore|Draad|Condutor|Ledare'),
  from: W('From|Von|De|Desde|Da|Van|De|Från'), to: W('To|Nach|Vers|Hasta|A|Naar|Para|Till'),
  // i18n-ignore: the labels are written out in every language of the document set
  color: W('Color|Farbe|Couleur|Color|Colore|Kleur|Cor|Färg'), section: W('Cross-section (mm²)|Querschnitt (mm²)|Section (mm²)|Sección (mm²)|Sezione (mm²)|Doorsnede (mm²)|Secção (mm²)|Area (mm²)'),
  // i18n-ignore: the labels are written out in every language of the document set
  length: W('Length (mm)|Länge (mm)|Longueur (mm)|Longitud (mm)|Lunghezza (mm)|Lengte (mm)|Comprimento (mm)|Längd (mm)'),
  device: W('Device|Gerät|Appareil|Aparato|Apparecchio|Apparaat|Aparelho|Apparat'), tag: W('Tag|Kennzeichen|Repère|Designación|Designazione|Aanduiding|Designação|Beteckning'),
  description: W('Description|Beschreibung|Désignation|Descripción|Descrizione|Omschrijving|Descrição|Beskrivning'), manufacturer: W('Manufacturer|Hersteller|Fabricant|Fabricante|Costruttore|Fabrikant|Fabricante|Tillverkare'),
  // i18n-ignore: the labels are written out in every language of the document set
  part: W('Part number|Artikelnummer|Référence|Referencia|Codice articolo|Artikelnummer|Referência|Artikelnummer'), qty: W('Qty|Menge|Qté|Cant.|Q.tà|Aantal|Qtd.|Antal'),
  item: W('Item|Pos.|Pos.|Pos.|Pos.|Pos.|Pos.|Pos.'), type: W('Type|Typ|Type|Tipo|Tipo|Type|Tipo|Typ'), jumper: W('Jumper|Brücke|Pont|Puente|Ponte|Brug|Ponte|Brygga'),
  // i18n-ignore: the labels are written out in every language of the document set
  sideA: W('Side A|Seite A|Côté A|Lado A|Lato A|Zijde A|Lado A|Sida A'), sideB: W('Side B|Seite B|Côté B|Lado B|Lato B|Zijde B|Lado B|Sida B'),
  yes: W('yes|ja|oui|sí|sì|ja|sim|ja'), no: W('no|nein|non|no|no|nee|não|nej'),
  // i18n-ignore: the labels are written out in every language of the document set
  doc_terminals: W('Terminal plan|Klemmenplan|Plan de bornes|Plano de bornes|Piano morsettiere|Klemmenplan|Plano de bornes|Plintplan'),
  // i18n-ignore: the labels are written out in every language of the document set
  doc_devices: W('Device list|Geräteliste|Liste des appareils|Lista de aparatos|Elenco apparecchi|Apparatenlijst|Lista de aparelhos|Apparatlista'),
  // i18n-ignore: the labels are written out in every language of the document set
  doc_wires: W('Wire list|Leiterliste|Liste des fils|Lista de conductores|Elenco conduttori|Draadlijst|Lista de condutores|Ledarlista'),
  // i18n-ignore: the labels are written out in every language of the document set
  doc_bom: W('Bill of materials|Stückliste|Nomenclature|Lista de materiales|Distinta materiali|Stuklijst|Lista de materiais|Materiallista'),
  // i18n-ignore: the labels are written out in every language of the document set
  doc_labels: W('Marking labels|Beschriftung|Étiquettes de repérage|Etiquetas de marcado|Etichette di marcatura|Markeringslabels|Etiquetas de marcação|Märkning'),
  project: W('Project|Projekt|Projet|Proyecto|Progetto|Project|Projeto|Projekt'), revision: W('Revision|Revision|Révision|Revisión|Revisione|Revisie|Revisão|Revision'),
};
export const word = (lang, key) => (HEAD[key] && (HEAD[key][lang] || HEAD[key].en)) || key;
export const fmtNum = (n, lang, dp = 0) => { if (n === '' || n === null || n === undefined || !Number.isFinite(Number(n))) return ''; const s = Number(n).toFixed(dp); return COMMA.has(lang) ? s.replace('.', ',') : s; };

const str = (v, n = 120) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n) : '');
const nb = (v) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? '' : Number(v));
export function cleanProject(o) {
  o = o && typeof o === 'object' ? o : {};
  const base = LANGS[o.base] ? o.base : 'en';
  const languages = [...new Set([base, ...(Array.isArray(o.languages) ? o.languages : []).filter((l) => LANGS[l])])];
  const texts = {};
  for (const [k, v] of Object.entries(o.texts && typeof o.texts === 'object' ? o.texts : {}).slice(0, 2000)) {
    if (!/^[A-Za-z0-9._-]{1,40}$/.test(k) || !v || typeof v !== 'object') continue;
    texts[k] = {}; for (const l of Object.keys(LANGS)) if (v[l] !== undefined && str(v[l], 200) !== '') texts[k][l] = str(v[l], 200);
  }
  const arr = (a, max) => (Array.isArray(a) ? a.slice(0, max).filter((x) => x && typeof x === 'object') : []);
  return { format: FORMAT, version: VERSION, name: str(o.name), number: str(o.number, 40), revision: str(o.revision, 20), base, languages, texts,
    devices: arr(o.devices, 5000).map((d) => ({ tag: str(d.tag, 40), device: str(d.device, 48), desc: str(d.desc, 200), mfr: str(d.mfr, 60), part: str(d.part, 60) })),
    wires: arr(o.wires, 20000).map((w) => ({ id: str(w.id, 30), from: str(w.from, 40), to: str(w.to, 40), color: str(w.color, 20), mm2: nb(w.mm2), len: nb(w.len) })),
    strips: cleanStrips(o.strips || {}) };
}
export function readProject(text) {
  let o; try { o = JSON.parse(String(text)); } catch { return { ok: false, error: 'json', project: null }; }
  if (!o || o.format !== FORMAT) return { ok: false, error: 'format', project: null };
  if (!(Number(o.version) >= 1) || Number(o.version) > VERSION) return { ok: false, error: 'version', project: null };
  return { ok: true, error: '', project: cleanProject(o) };
}
export const toText = (p) => JSON.stringify(p, null, 1);

/** The text of a key in a language: its own, else the base language's (reported), else the key itself (reported). */
function resolver(p, lang, missing) {
  const seen = new Set();
  return (text) => {
    if (typeof text !== 'string' || !text.startsWith('@')) return text || '';
    const key = text.slice(1), e = p.texts[key] || {};
    if (e[lang] !== undefined) return e[lang];
    const id = key + '/' + lang;
    if (!seen.has(id)) { seen.add(id); missing.push({ key, lang }); }
    return e[p.base] !== undefined ? e[p.base] : key;
  };
}

export function build(project, lang, { catalog = { devices: [] } } = {}) {
  const p = project, L = LANGS[lang] ? lang : p.base, missing = [], tr = resolver(p, L, missing), w = (k) => word(L, k);
  const cat = new Map((catalog.devices || []).map((d) => [d.id, d]));
  const docs = [];
  const head = (key) => ({ cols: null, title: w(key) });
  // terminal plan
  docs.push({ id: 'terminals', title: w('doc_terminals'), columns: [w('strip'), w('terminal'), w('label'), w('type'), w('potential'), w('sideA'), w('sideB'), w('jumper')],
    rows: stripRows(p.strips).map((r) => [r.strip, r.num, tr(r.label), r.type, tr(r.potential), r.a, r.b, r.jumper ? w('yes') : '']) });
  docs.push({ id: 'devices', title: w('doc_devices'), columns: [w('tag'), w('device'), w('description'), w('manufacturer'), w('part')],
    rows: [...p.devices].sort((a, b) => a.tag.localeCompare(b.tag, 'en', { numeric: true })).map((d) => [d.tag, (cat.get(d.device) || {}).name || d.device, tr(d.desc), d.mfr, d.part]) });
  docs.push({ id: 'wires', title: w('doc_wires'), columns: [w('wire'), w('from'), w('to'), w('color'), w('section'), w('length')],
    rows: [...p.wires].sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true })).map((x) => [x.id, x.from, x.to, tr(x.color), fmtNum(x.mm2, L, 1).replace(/,0$|\.0$/, ''), fmtNum(x.len, L, 0)]) });
  // bill of materials: devices grouped by (catalogue id, part) and terminals grouped by type
  const bom = new Map();
  for (const d of p.devices) { const key = d.device + '\u0000' + d.part, g = bom.get(key) || bom.set(key, { name: (cat.get(d.device) || {}).name || d.device, mfr: d.mfr, part: d.part, qty: 0 }).get(key); g.qty++; }
  const terms = new Map();
  for (const s of p.strips.strips) for (const t of s.terminals) terms.set(t.type, (terms.get(t.type) || 0) + 1);
  let n = 0;
  docs.push({ id: 'bom', title: w('doc_bom'), columns: [w('item'), w('description'), w('manufacturer'), w('part'), w('qty')],
    rows: [...[...bom.values()].sort((a, b) => a.name.localeCompare(b.name)).map((g) => [String(++n), g.name, g.mfr, g.part, String(g.qty)]), ...[...terms].sort().map(([type, q]) => [String(++n), w('terminal') + ' ' + type, '', '', String(q)])] });
  docs.push({ id: 'labels', title: w('doc_labels'), columns: [w('strip'), w('terminal'), w('label')],
    rows: [...p.devices.map((d) => [d.tag, '', tr(d.desc)]), ...stripRows(p.strips).map((r) => [r.strip, r.num, tr(r.label)])] });
  void head; void TYPES;
  return { lang: L, name: LANGS[L], title: [p.name, p.number].filter(Boolean).join(' · '), meta: [[w('project'), p.name], [w('revision'), p.revision]].filter((x) => x[1]), documents: docs, missing };
}

/** Per language: how many of the project's texts are written in it. */
export function completeness(p) {
  const keys = Object.keys(p.texts), total = keys.length;
  return p.languages.map((lang) => { const have = keys.filter((k) => p.texts[k][lang] !== undefined).length; return { lang, have, total, pct: total ? Math.round((have / total) * 100) : 100 }; });
}
export const allSets = (project, opts) => project.languages.map((l) => build(project, l, opts));

export function toMarkdown(set) {
  const cell = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const out = ['# ' + (set.title || '') + ' (' + set.name + ')', '', ...set.meta.map(([k, v]) => '- ' + k + ': ' + v), ''];
  for (const d of set.documents) out.push('## ' + d.title, '', '| ' + d.columns.map(cell).join(' | ') + ' |', '|' + d.columns.map(() => ' --- ').join('|') + '|', ...d.rows.map((r) => '| ' + r.map(cell).join(' | ') + ' |'), '');
  return out.join('\n');
}
