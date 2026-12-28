/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-ids is a standalone library; it writes XML, no words for people. */
/**
 * write.js — writes IDS data (the shape readIds returns, ids.js) as an IDS 1.0 document. DOM-free, no imports; string building
 * with escaping. Elements are written in the order the IDS 1.0 schema asks: info (title, copyright, version, description,
 * author, date, purpose, milestone); in applicability and requirements entity, partOf, classification, attribute, property,
 * material. `cardinality`, `instructions` and `uri` are written on requirement facets only (the schema has none on applicability
 * facets). An IDS 0.9 file read by readIds is written as 1.0.
 *
 *   writeIds(ids) → text
 */

const NS = 'http://standards.buildingsmart.org/IDS';
const SCHEMA = 'http://standards.buildingsmart.org/IDS/1.0/ids.xsd';
const INFO = ['title', 'copyright', 'version', 'description', 'author', 'date', 'purpose', 'milestone'];
const ORDER = ['entity', 'partOf', 'classification', 'attribute', 'property', 'material'];
const BOUNDS = ['minInclusive', 'minExclusive', 'maxInclusive', 'maxExclusive', 'length', 'minLength', 'maxLength'];

// characters XML 1.0 cannot carry at all are left out; &, <, > and the whitespace a reader would fold are written as references
const clean = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');
const escText = (s) => clean(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#13;');
const escAttr = (s) => escText(s).replace(/"/g, '&quot;').replace(/\t/g, '&#9;').replace(/\n/g, '&#10;');
const attr = (name, v) => (v === undefined || v === null || v === '' ? '' : ' ' + name + '="' + escAttr(v) + '"');

/** An element with children (lines) at this indent; self-closing when empty. */
function node(pad, name, attrs, lines) {
  return lines.length ? [pad + '<' + name + attrs + '>', ...lines, pad + '</' + name + '>'] : [pad + '<' + name + attrs + '/>'];
}

/** One parameter (values.js shape) as <tag><simpleValue/></tag> or <tag><xs:restriction/></tag>; absent → nothing. */
function param(pad, tag, p) {
  if (!p) return [];
  if (p.simple !== undefined) return [pad + '<' + tag + '><simpleValue>' + escText(p.simple) + '</simpleValue></' + tag + '>'];
  if (p.error === 'empty') return [pad + '<' + tag + '/>'];
  const inner = [];
  const item = (name, v) => inner.push(pad + '    <xs:' + name + ' value="' + escAttr(v) + '"/>');
  for (const k of BOUNDS) if (p[k] !== undefined && p[k] !== '') item(k, p[k]);
  for (const [k, v] of p.bad || []) item(k, v);   // a length that was not a number stays as written, so the audit still says so
  for (const v of p.enumeration || []) item('enumeration', v);
  for (const x of p.patterns || []) item('pattern', x.source);
  return node(pad, tag, '', node(pad + '  ', 'xs:restriction', ' base="xs:' + escAttr(p.base || 'string') + '"', inner));
}

function facet(pad, f, req) {
  const inner = pad + '  ';
  const tail = req ? attr('instructions', f.instructions) : '';
  const card = req ? ' cardinality="' + escAttr(f.cardinality || 'required') + '"' : '';
  const uri = req ? attr('uri', f.uri) : '';
  switch (f.kind) {
    case 'entity':
      return node(pad, 'entity', tail, [...param(inner, 'name', f.name), ...param(inner, 'predefinedType', f.predefinedType)]);
    case 'partOf': {
      const e = f.entity ? node(inner, 'entity', '', [...param(inner + '  ', 'name', f.entity.name), ...param(inner + '  ', 'predefinedType', f.entity.predefinedType)]) : [];
      return node(pad, 'partOf', attr('relation', f.relation) + card + tail, e);
    }
    case 'classification':
      return node(pad, 'classification', uri + card + tail, [...param(inner, 'value', f.value), ...param(inner, 'system', f.system)]);
    case 'attribute':
      return node(pad, 'attribute', card + tail, [...param(inner, 'name', f.name), ...param(inner, 'value', f.value)]);
    case 'property':
      return node(pad, 'property', attr('dataType', f.dataType) + uri + card + tail, [...param(inner, 'propertySet', f.propertySet), ...param(inner, 'baseName', f.baseName), ...param(inner, 'value', f.value)]);
    case 'material':
      return node(pad, 'material', uri + card + tail, param(inner, 'value', f.value));
    default: return [];
  }
}

const facets = (pad, list, req) => ORDER.flatMap((k) => (list || []).filter((f) => f && f.kind === k).flatMap((f) => facet(pad, f, req)));

function specification(pad, s) {
  const min = s.cardinality === 'required' || !s.cardinality ? '1' : '0';
  const max = s.cardinality === 'prohibited' ? '0' : 'unbounded';
  const inner = pad + '  ';
  const req = facets(inner + '  ', s.requirements, true);
  const reqAttr = attr('description', s.requirementsDescription);
  return [
    pad + '<specification name="' + escAttr(s.name) + '" ifcVersion="' + escAttr((s.ifcVersion || []).join(' ')) + '"' + attr('identifier', s.identifier) + attr('description', s.description) + attr('instructions', s.instructions) + '>',
    ...node(inner, 'applicability', ' minOccurs="' + min + '" maxOccurs="' + max + '"', facets(inner + '  ', s.applicability, false)),
    ...(req.length || reqAttr ? node(inner, 'requirements', reqAttr, req) : []),
    pad + '</specification>',
  ];
}

/** IDS data → the text of an IDS 1.0 file. */
export function writeIds(ids) {
  const info = ids?.info || {};
  const lines = INFO.filter((k) => k === 'title' || info[k]).map((k) => '    <' + k + '>' + escText(info[k]) + '</' + k + '>');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<ids xmlns="' + NS + '" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="' + NS + ' ' + SCHEMA + '">',
    ...node('  ', 'info', '', lines),
    ...node('  ', 'specifications', '', (ids?.specs || []).flatMap((s) => specification('    ', s))),
    '</ids>',
    '',
  ].join('\n');
}
