/* SPDX-License-Identifier: Apache-2.0 */
/**
 * schema.js — the small JSON Schema subset the apps' tools use (PY.1). Same rules as `checkSchema` in the app host
 * (assets/js/host.js), kept here so lib/pyhost needs nothing from any app: type, enum, const, minimum, maximum, minLength,
 * maxLength, pattern, items, minItems, maxItems, properties, required, additionalProperties: false, anyOf / oneOf.
 * checkSchema(schema, value) → list of problems ([] = fine); it also fills in the defaults of object properties.
 */
import { say, orList } from './words.js';

const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
const fits = (t, v) => { const k = typeOf(v); return t === k || (t === 'number' && k === 'integer'); };

export function checkSchema(schema, value, where = 'arguments', out = []) {
  if (!schema || typeof schema !== 'object') return out;
  if (schema.anyOf || schema.oneOf) {
    const alts = schema.anyOf || schema.oneOf;
    if (!alts.some((s) => checkSchema(s, JSON.parse(JSON.stringify(value === undefined ? null : value)), where).length === 0)) out.push(say('pyhost.schema.shapes', { where }));
    return out;
  }
  if (schema.type) {
    const ts = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!ts.some((t) => fits(t, value))) { out.push(say('pyhost.schema.type', { where, types: orList(ts) })); return out; }
  }
  if (schema.const !== undefined && value !== schema.const) out.push(say('pyhost.schema.const', { where, value: JSON.stringify(schema.const) }));
  if (schema.enum && !schema.enum.includes(value)) out.push(say('pyhost.schema.enum', { where, values: schema.enum.map((x) => JSON.stringify(x)).join(', ') }));
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) out.push(say('pyhost.schema.min', { where, n: schema.minimum }));
    if (schema.maximum !== undefined && value > schema.maximum) out.push(say('pyhost.schema.max', { where, n: schema.maximum }));
  }
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) out.push(say('pyhost.schema.minlen', { where, n: schema.minLength }));
    if (schema.maxLength !== undefined && value.length > schema.maxLength) out.push(say('pyhost.schema.maxlen', { where, n: schema.maxLength }));
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value)) out.push(say('pyhost.schema.pattern', { where }));
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) out.push(say('pyhost.schema.minitems', { where, n: schema.minItems }));
    if (schema.maxItems !== undefined && value.length > schema.maxItems) out.push(say('pyhost.schema.maxitems', { where, n: schema.maxItems }));
    if (schema.items) value.forEach((x, i) => checkSchema(schema.items, x, where + '[' + i + ']', out));
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const props = schema.properties || {};
    for (const r of schema.required || []) if (value[r] === undefined) out.push(say('pyhost.schema.required', { path: where + '.' + r }));
    for (const [k, v] of Object.entries(value)) {
      if (props[k]) checkSchema(props[k], v, where + '.' + k, out);
      else if (schema.additionalProperties === false) out.push(say('pyhost.schema.unknown', { path: where + '.' + k }));
      else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') checkSchema(schema.additionalProperties, v, where + '.' + k, out);
    }
    for (const [k, p] of Object.entries(props)) if (value[k] === undefined && p && p.default !== undefined) value[k] = JSON.parse(JSON.stringify(p.default));
  }
  return out;
}
