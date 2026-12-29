/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — diagnostics are read by assistants (MCP), not shown on the page. */
/**
 * params.js — parameter schemas, pre-run validation (types, units, CRS) and presets (ТЗ-007 FR-3.1–3.3).
 * Validation never starts a script and never writes to the plugin root.
 */
import { cleanRelative, guardFail } from './registry.js';

const TYPE_OF = (v) => Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v;

const readJsonRel = async (reg, pluginRoot, rel) => {
  if (!rel || String(rel).match(/^https?:/i)) return null;
  try {
    const clean = cleanRelative(rel);
    const raw = await reg.fs.readFile(reg.path.join(pluginRoot, clean));
    const text = typeof raw === 'string' ? raw : new TextDecoder().decode(raw);
    return JSON.parse(text);
  } catch { return null; }
};

/** Find one script by id, name, entry path or file stem (exact first, then case-insensitive). */
export async function findScript(reg, plugin, scriptRef) {
  const all = await reg.listScripts(plugin, { limit: 10000 });
  const q = String(scriptRef || '').trim();
  if (!q) guardFail('not_found', 'A script id is required.');
  const stem = q.replace(/\.[^.]+$/, '');
  return all.find((s) => s.id === q || s.relativePath === q || s.entryPoint === q)
    || all.find((s) => s.id.toLowerCase() === q.toLowerCase() || s.relativePath.toLowerCase() === q.toLowerCase())
    || all.find((s) => s.id === stem || s.relativePath.replace(/\.[^.]+$/, '') === stem)
    || guardFail('not_found', 'No script "' + q + '" in plugin "' + plugin + '". Call plugin_scripts_list to see the scripts.');
}

/** Resolve a JSON Schema from the manifest entry or from schemas/<stem>.json. */
export async function schemaOf(reg, plugin, scriptRef) {
  const p = await reg.get(plugin);
  const s = await findScript(reg, plugin, scriptRef);
  if (s.schemaInline) return { schema: { type: 'object', ...s.schemaInline }, source: 'embedded-catalog', plugin: p.id, script: s.id, version: p.version };
  const stem = reg.path.basename(s.entryPoint).replace(/\.[^.]+$/, '');
  let schema = s.paramsSchema && typeof s.paramsSchema === 'object' ? s.paramsSchema : null;
  let source = 'manifest';
  if (!schema && s.paramsSchema && typeof s.paramsSchema === 'string') {
    schema = await readJsonRel(reg, p.root, s.paramsSchema);
    source = s.paramsSchema;
  }
  if (!schema) {
    schema = await readJsonRel(reg, p.root, 'schemas/' + stem + '.json');
    source = 'schemas/' + stem + '.json';
  }
  if (!schema) {
    schema = await readJsonRel(reg, p.root, 'schemas/' + s.id + '.json');
    source = 'schemas/' + s.id + '.json';
  }
  if (!schema || typeof schema !== 'object' || !schema.properties) return null;
  return { schema: { type: 'object', ...schema }, source, plugin: p.id, script: s.id, version: p.version };
}

export function defaultsOf(schema) {
  const out = {};
  for (const [k, v] of Object.entries(schema.properties || {})) {
    if (v.default !== undefined) out[k] = v.default;
    else if (v.type === 'object' && v.properties) out[k] = defaultsOf(v);
  }
  return out;
}

/** Validate params against a JSON Schema subset; returns field-level errors and warnings (units, CRS). */
export function validateParams(schema, params = {}) {
  const errors = [], warnings = [];
  const add = (list, field, message) => list.push({ field, message });
  const props = schema.properties || {};
  const data = params && typeof params === 'object' && !Array.isArray(params) ? params : {};

  for (const key of schema.required || []) {
    if (data[key] === undefined || data[key] === null || data[key] === '') add(errors, key, 'Required field is missing.');
  }
  for (const [key, value] of Object.entries(data)) {
    const rule = props[key];
    if (!rule) {
      if (schema.additionalProperties === false) add(errors, key, 'Unknown parameter (not in the schema).');
      continue;
    }
    const type = rule.type;
    if (type === 'string' && typeof value !== 'string') add(errors, key, 'Must be a string.');
    else if (type === 'boolean' && typeof value !== 'boolean') add(errors, key, 'Must be a boolean.');
    else if (type === 'number' && (TYPE_OF(value) !== 'number' || !Number.isFinite(value))) add(errors, key, 'Must be a finite number.');
    else if (type === 'integer' && (TYPE_OF(value) !== 'number' || !Number.isInteger(value))) add(errors, key, 'Must be an integer.');
    else if (type === 'array' && !Array.isArray(value)) add(errors, key, 'Must be an array.');
    else if (type === 'object' && (TYPE_OF(value) !== 'object' || Array.isArray(value))) add(errors, key, 'Must be an object.');

    if (typeof value === 'string') {
      if (rule.minLength && value.length < rule.minLength) add(errors, key, 'String is shorter than ' + rule.minLength + '.');
      if (rule.maxLength && value.length > rule.maxLength) add(errors, key, 'String is longer than ' + rule.maxLength + '.');
      if (rule.pattern && !String(value).match(new RegExp(rule.pattern))) add(errors, key, 'Does not match the required pattern.');
    }
    if (typeof value === 'number') {
      if (rule.minimum !== undefined && value < rule.minimum) add(errors, key, 'Must be >= ' + rule.minimum + (rule.unit ? ' ' + rule.unit : '') + '.');
      if (rule.maximum !== undefined && value > rule.maximum) add(errors, key, 'Must be <= ' + rule.maximum + (rule.unit ? ' ' + rule.unit : '') + '.');
      if (rule.exclusiveMinimum !== undefined && value <= rule.exclusiveMinimum) add(errors, key, 'Must be > ' + rule.exclusiveMinimum + '.');
    }
    if (Array.isArray(value)) {
      if (rule.minItems && value.length < rule.minItems) add(errors, key, 'Needs at least ' + rule.minItems + ' items.');
      if (rule.maxItems && value.length > rule.maxItems) add(errors, key, 'Needs at most ' + rule.maxItems + ' items.');
    }
    if (Array.isArray(rule.enum) && !rule.enum.some((x) => JSON.stringify(x) === JSON.stringify(value))) {
      add(errors, key, 'Must be one of: ' + rule.enum.join(', ') + '.');
    }
    // Unit / CRS checks (FR-3.2): a schema may declare `unit`, `units` or `allowedUnits`.
    const expected = rule.unit || rule.units || null;
    const allowed = Array.isArray(rule.allowedUnits) ? rule.allowedUnits : expected ? [expected] : null;
    if (allowed && allowed.length && typeof value === 'object' && value !== null && value.unit !== undefined) {
      if (!allowed.includes(String(value.unit))) add(errors, key, 'Unit "' + value.unit + '" is not allowed; expected ' + allowed.join(' | ') + '.');
    } else if (allowed && allowed.length && typeof value === 'string' && value.match(/^[\d.,+-]+\s*[a-zA-Z°%]+$/)) {
      const suffix = value.replace(/^[\d.,+-]+\s*/, '');
      if (!allowed.includes(suffix)) add(errors, key, 'Unit "' + suffix + '" is not allowed; expected ' + allowed.join(' | ') + '.');
    }
    if ((key === 'crs' || key === 'epsg' || key === 'coordSystem') && rule.enum && (value === undefined || value === null || value === '')) {
      add(warnings, key, 'Coordinate reference system is not stated; the project CRS will be assumed.');
    }
  }
  for (const [key, rule] of Object.entries(props)) {
    if (data[key] === undefined && rule.unit && !rule.enum) add(warnings, key, 'No unit given; the schema expects ' + rule.unit + '.');
  }
  return { valid: errors.length === 0, errors, warnings };
}

export function createParamTools(reg) {
  const schema = async (plugin, script) => {
    const found = await schemaOf(reg, plugin, script);
    if (!found) {
      const p = await reg.get(plugin), s = await findScript(reg, plugin, script);
      return {
        ok: false, code: 'no_schema', plugin: p.id, script: s.id,
        schema: { type: 'object', properties: {}, additionalProperties: true },
        message: 'No params schema is declared for "' + s.id + '"; supply parameters manually after reading the script source.',
        hostVersion: reg.hostVersion, pluginVersion: p.version,
      };
    }
    return {
      ok: true, plugin: found.plugin, script: found.script, source: found.source,
      schema: found.schema, defaults: defaultsOf(found.schema),
      hostVersion: reg.hostVersion, pluginVersion: found.version,
    };
  };

  const validate = async (plugin, script, params = {}) => {
    const p = await reg.get(plugin), s = await findScript(reg, plugin, script);
    const found = await schemaOf(reg, plugin, script);
    if (!found) {
      return {
        ok: true, valid: true, plugin: p.id, script: s.id, noSchema: true,
        errors: [], warnings: [{ field: '*', message: 'No params schema: only basic argument shape was checked.' }],
        params, hostVersion: reg.hostVersion, pluginVersion: p.version,
      };
    }
    const v = validateParams(found.schema, params);
    return {
      ok: v.valid, valid: v.valid, plugin: p.id, script: s.id, source: found.source,
      errors: v.errors, warnings: v.warnings,
      defaults: defaultsOf(found.schema), params,
      hostVersion: reg.hostVersion, pluginVersion: p.version,
    };
  };

  const presets = async (plugin, script) => {
    const p = await reg.get(plugin), s = await findScript(reg, plugin, script);
    const stem = reg.path.basename(s.entryPoint).replace(/\.[^.]+$/, '');
    let raw = s.presets && typeof s.presets === 'object' ? s.presets : null;
    let source = 'manifest';
    if (!raw && s.presets && typeof s.presets === 'string') {
      raw = await readJsonRel(reg, p.root, s.presets);
      source = s.presets;
    }
    if (!raw) {
      raw = await readJsonRel(reg, p.root, 'presets/' + stem + '.json') || await readJsonRel(reg, p.root, 'presets/' + s.id + '.json');
      source = 'presets/' + stem + '.json';
    }
    const list = Array.isArray(raw) ? raw.map((x) => ({ name: String(x.name || 'default'), description: x.description || '', params: x.params || {} }))
      : raw && typeof raw === 'object' ? Object.entries(raw).map(([name, val]) => (val && typeof val === 'object' && val.params ? { name, ...val } : { name, description: '', params: val || {} })) : [];
    return { ok: true, plugin: p.id, script: s.id, source, presets: list, hostVersion: reg.hostVersion, pluginVersion: p.version };
  };

  return { schema, validate, presets, schemaOf, defaultsOf };
}
