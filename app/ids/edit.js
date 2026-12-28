/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-ids is a standalone library; it holds data, no words for people. */
/**
 * edit.js — what an editor needs beside the reader and the writer. The editor's truth is the data (the shape readIds returns);
 * after a change it does readIds(writeIds(data)) for the faults and the check, so there is one reading path. DOM-free.
 *
 *   newIds() · newSpec() · newFacet(kind)      empty data
 *   cleanIds(untrusted) → ids                  a safe, plain copy (a draft from storage, the reader's result without its RegExps)
 *   editFaults(ids) → [{ code, spec }]         what the schema requires and the reader does not audit ('spec.name')
 *   valueKind(param) → 'any' | 'exact' | 'list' | 'pattern' | 'between' | 'other'
 *   baseFor(dataType, versions) → 'string' | 'double' | 'integer' | 'boolean'     the xs: base of a new restriction
 */
import { IFC_VERSIONS, RELATIONS } from './ids.js';
import { schemaFor } from '../ifc/schema.js';

export const FACET_KINDS = ['entity', 'attribute', 'property', 'classification', 'material', 'partOf'];
const INFO = ['title', 'copyright', 'version', 'description', 'author', 'date', 'purpose', 'milestone'];
const BOUNDS = ['minInclusive', 'maxInclusive', 'minExclusive', 'maxExclusive'];
const LENGTHS = ['length', 'minLength', 'maxLength'];
const BASES = ['string', 'boolean', 'double', 'integer', 'date', 'dateTime', 'time', 'duration'];
const CARD = ['required', 'optional', 'prohibited'];
const MAX_TEXT = 20000, MAX_LIST = 2000, MAX_SPECS = 2000, MAX_FACETS = 500;

const str = (v) => (typeof v === 'string' ? v.slice(0, MAX_TEXT) : typeof v === 'number' ? String(v) : '');
const list = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);

export const newIds = () => ({ info: { title: '', copyright: '', version: '', description: '', author: '', date: '', purpose: '', milestone: '' }, specs: [] });
export const newSpec = () => ({ name: '', identifier: '', description: '', instructions: '', ifcVersion: ['IFC4'], cardinality: 'required', applicability: [], requirements: [], requirementsDescription: '' });

export function newFacet(kind) {
  const base = { kind, cardinality: 'required', instructions: '' };
  switch (kind) {
    case 'entity': return { ...base, name: null, predefinedType: null };
    case 'attribute': return { ...base, name: null, value: null };
    case 'property': return { ...base, propertySet: null, baseName: null, value: null, dataType: 'IFCLABEL', uri: '' };
    case 'classification': return { ...base, system: null, value: null, uri: '' };
    case 'material': return { ...base, value: null, uri: '' };
    case 'partOf': return { ...base, relation: '', entity: { name: null, predefinedType: null } };
    default: return null;
  }
}

function cleanParam(p) {
  if (!p || typeof p !== 'object') return null;
  if (p.simple !== undefined) return { simple: str(p.simple) };
  if (p.error === 'empty') return { error: 'empty' };
  const out = { base: BASES.includes(p.base) ? p.base : 'string', enumeration: list(p.enumeration, MAX_LIST).map(str), patterns: list(p.patterns, MAX_LIST).map((x) => ({ source: str(x?.source) })) };
  for (const k of BOUNDS) if (p[k] !== undefined) out[k] = str(p[k]);
  for (const k of LENGTHS) if (Number.isInteger(p[k]) && p[k] >= 0) out[k] = p[k];
  const bad = list(p.bad, 8).filter((b) => Array.isArray(b) && LENGTHS.includes(b[0])).map((b) => [b[0], str(b[1])]);
  if (bad.length) out.bad = bad;
  return out;
}

function cleanFacet(f) {
  const out = f && typeof f === 'object' && FACET_KINDS.includes(f.kind) ? newFacet(f.kind) : null;
  if (!out) return null;
  out.cardinality = CARD.includes(f.cardinality) ? f.cardinality : 'required';
  out.instructions = str(f.instructions);
  for (const k of ['name', 'predefinedType', 'value', 'propertySet', 'baseName', 'system']) if (k in out) out[k] = cleanParam(f[k]);
  if ('uri' in out) out.uri = str(f.uri);
  if ('dataType' in out) out.dataType = str(f.dataType);
  if (f.kind === 'partOf') {
    out.relation = str(f.relation);
    out.entity = f.entity ? { name: cleanParam(f.entity.name), predefinedType: cleanParam(f.entity.predefinedType) } : null;
  }
  return out;
}

/** Anything → the IDS data shape, plain (JSON safe) and bounded. */
export function cleanIds(untrusted) {
  const out = newIds();
  for (const k of INFO) out.info[k] = str(untrusted?.info?.[k]);
  out.specs = list(untrusted?.specs, MAX_SPECS).map((s) => ({
    name: str(s?.name), identifier: str(s?.identifier), description: str(s?.description), instructions: str(s?.instructions),
    ifcVersion: list(s?.ifcVersion, 8).map(str).filter(Boolean), cardinality: CARD.includes(s?.cardinality) ? s.cardinality : 'required',
    applicability: list(s?.applicability, MAX_FACETS).map(cleanFacet).filter(Boolean),
    requirements: list(s?.requirements, MAX_FACETS).map(cleanFacet).filter(Boolean),
    requirementsDescription: str(s?.requirementsDescription),
  }));
  return out;
}

export function editFaults(ids) {
  const out = [];
  (ids?.specs || []).forEach((s, i) => { if (!String(s.name || '').trim()) out.push({ code: 'spec.name', spec: i }); });
  return out;
}

export function valueKind(p) {
  if (!p) return 'any';
  if (p.simple !== undefined) return 'exact';
  if (p.error === 'empty' || p.bad || LENGTHS.some((k) => p[k] !== undefined)) return 'other';
  const e = (p.enumeration || []).length > 0, x = (p.patterns || []).length > 0, b = BOUNDS.some((k) => p[k] !== undefined);
  if ((e ? 1 : 0) + (x ? 1 : 0) + (b ? 1 : 0) > 1) return 'other';
  return x ? 'pattern' : b ? 'between' : 'list';
}

export function baseFor(dataType, versions) {
  const up = String(dataType || '').toUpperCase();
  for (const v of (versions?.length ? versions : ['IFC4'])) {
    const code = String(schemaFor(v).typeCode(up) || '').replace(/^\[+/, '');
    if (code === 'r' || code === 'n') return 'double';
    if (code === 'i') return 'integer';
    if (code === 'b' || code === 'l') return 'boolean';
    if (code) return 'string';
  }
  return 'string';
}

export { IFC_VERSIONS, RELATIONS };
