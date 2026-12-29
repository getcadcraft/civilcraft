/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — check results are read by assistants (MCP), not shown on the page. */
/**
 * verify.js — script verification against fixtures, control numbers and tolerances (ТЗ-007 FR-5).
 * Missing fixture or missing params schema is WARNING, never PASS (FR-5.5).
 */
import { findScript, schemaOf } from './params.js';
import { parseCsv, pickMeta } from './reports.js';
import { isDenied, textOf } from './registry.js';

const numeric = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const m = String(v ?? '').trim().match(/^[-+]?\d[\d,]*(?:\.\d+)?(?:e[-+]?\d+)?/i);
  if (!m) return null;
  const n = Number(m[0].replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
};

const flattenNumbers = (obj, prefix = '', out = {}) => {
  if (!obj || typeof obj !== 'object') return out;
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? prefix + '.' + k : k;
    if (typeof v === 'number' && Number.isFinite(v)) out[key] = v;
    else if (Array.isArray(v)) v.forEach((x, i) => flattenNumbers(x, key + '[' + i + ']', out));
    else if (v && typeof v === 'object') flattenNumbers(v, key, out);
  }
  return out;
};

/** Extract control numbers from CSV/Markdown/JSON text for fixture comparison. */
export function numbersFromText(text, format = 'text') {
  if (format === 'csv') {
    const csv = parseCsv(text);
    const out = {};
    for (const row of csv.rows) {
      for (const col of csv.header) {
        const n = numeric(row[col]);
        if (n !== null) out['csv.' + col + '.' + String(row[csv.header[0] || ''] || Object.keys(out).length)] = n;
      }
    }
    const sums = {};
    for (const col of csv.header) {
      const vals = csv.rows.map((r) => numeric(r[col])).filter((x) => x !== null);
      if (vals.length) sums['csv.' + col + '.sum'] = vals.reduce((a, b) => a + b, 0);
    }
    return { ...out, ...sums };
  }
  if (format === 'json') {
    try { return flattenNumbers(JSON.parse(text)); } catch { /* not JSON */ }
  }
  const out = { ...pickMeta(text).fields };
  for (const m of text.matchAll(/([A-Za-z][A-Za-z0-9 _/-]{1,40})\s*[:=]\s*([-+]?\d[\d,]*(?:\.\d+)?)/g)) {
    const key = m[1].trim().toLowerCase().replace(/\s+/g, '_');
    const n = numeric(m[2]);
    if (n !== null && out[key] === undefined) out[key] = n;
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, numeric(v)]).filter(([, v]) => v !== null));
}

const readFixture = async (reg, root, rel) => {
  const abs = reg.path.join(root, rel);
  if (isDenied(rel, [])) return null;
  try { return textOf(await reg.fs.readFile(abs)); } catch { return null; }
};

/** Compare actual control numbers against expected with per-field or global tolerance. */
export function compareNumbers(actual, expected, tolerance = {}) {
  const tol = (key) => {
    const t = tolerance || {};
    for (const [k, v] of Object.entries(t)) if (key.toLowerCase().includes(k.toLowerCase().replace(/m3$|_m$|_m2$/g, '').toLowerCase()) && typeof v === 'number') return v;
    return typeof t.default === 'number' ? t.default : 0.01;
  };
  const deviations = [], warnings = [];
  const norm = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');
  const byNorm = new Map(Object.entries(actual).map(([k, v]) => [norm(k), v]));
  for (const [key, exp] of Object.entries(expected)) {
    const got = byNorm.has(norm(key)) ? byNorm.get(norm(key)) : actual[key];
    if (got === undefined) { warnings.push({ field: key, message: 'Control number is missing from the result.' }); continue; }
    const delta = got - exp, allowed = tol(key);
    deviations.push({ field: key, expected: exp, actual: got, delta: Math.round(delta * 1e6) / 1e6, tolerance: allowed, ok: Math.abs(delta) <= allowed });
  }
  const failed = deviations.filter((d) => !d.ok);
  const maxDeviation = deviations.length ? Math.max(...deviations.map((d) => Math.abs(d.delta))) : 0;
  return { passed: failed.length === 0 && warnings.length === 0, failed, deviations, warnings, maxDeviation };
}

export function createVerifyTools(reg, { runner, paramTools } = {}) {
  const files = reg.fs, path = reg.path;

  /** Static check of import/require references in the script source. */
  const dependencies = async (p, s) => {
    const rel = s.entryPoint;
    let text;
    try { text = textOf(await files.readFile(path.join(p.root, rel))); } catch { return []; }
    const refs = [];
    for (const m of text.matchAll(/(?:from\s+|import\s*\(?\s*|require\s*\(\s*)(['"])(\.{1,2}\/[^'"\n]+)\1/g)) refs.push(m[2]);
    const missing = [];
    for (const ref of refs) {
      const resolved = path.normalize(path.join(path.dirname(rel), ref));
      if (isDenied(resolved, p.denyRead)) { missing.push({ ref, reason: 'denied' }); continue; }
      try {
        const st = await (files.lstat ? files.lstat(path.join(p.root, resolved)) : files.stat(path.join(p.root, resolved)));
        if (!st) missing.push({ ref, reason: 'missing' });
      } catch { missing.push({ ref, reason: 'missing' }); }
    }
    return missing;
  };

  const check = async (plugin, scriptRef, fixtureRef = null) => {
    const p = await reg.get(plugin), s = await findScript(reg, plugin, scriptRef);
    const checks = [];
    const add = (name, status, detail) => checks.push({ name, status, detail });
    let status = 'PASS', reason = null, deviation = 0;

    const raise = (next, why) => { if (next === 'FAIL' || (next === 'WARNING' && status === 'PASS')) { status = next; reason = why; } };
    let fileText = null;
    try { fileText = textOf(await files.readFile(path.join(p.root, s.entryPoint))); add('file_exists', 'PASS', s.entryPoint); }
    catch { add('file_exists', 'FAIL', 'Entry file is missing or unreadable: ' + s.entryPoint); raise('FAIL', 'Entry file is missing.'); }

    const sch = await schemaOf(reg, plugin, scriptRef);
    if (sch) add('params_schema', 'PASS', 'Schema at ' + sch.source);
    else { add('params_schema', 'WARNING', 'No params schema'); raise('WARNING', 'No params schema'); }

    if (fileText !== null) {
      const missing = await dependencies(p, s);
      if (missing.length) { add('dependencies', 'FAIL', missing.map((m) => m.ref + ' (' + m.reason + ')').join(', ')); raise('FAIL', 'Missing local dependencies.'); }
      else add('dependencies', 'PASS', 'All local imports resolve');
    }

    // Fixture resolution: explicit argument, manifest entry, or tests/fixtures/<id>.
    let fixtureDir = null, expected = null, fixtureParams = {};
    const candidates = [fixtureRef, s.fixture, 'tests/fixtures/' + s.id, 'tests/fixtures/' + s.entryPoint.replace(/\.[^.]+$/, '')].filter(Boolean);
    for (const c of candidates) {
      if (typeof c !== 'string') continue;
      const clean = c.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
      const base = path.join(p.root, clean);
      const isDir = await (files.lstat ? files.lstat(base).then((x) => x && (x.isDirectory ? x.isDirectory() : false)).catch(() => false) : Promise.resolve(false));
      const dir = isDir ? clean : path.dirname(clean);
      const inFile = isDir ? null : path.basename(clean);
      const paramsTxt = await readFixture(reg, p.root, dir + '/input.json') || await readFixture(reg, p.root, dir + '/params.json') || (inFile && String(inFile).match(/\.json$/i) ? await readFixture(reg, p.root, clean) : null);
      const expTxt = await readFixture(reg, p.root, dir + '/expected.json') || await readFixture(reg, p.root, dir + '/expected.csv') || await readFixture(reg, p.root, dir + '/expected.md');
      if (paramsTxt || expTxt) {
        fixtureDir = dir;
        if (paramsTxt) { try { fixtureParams = JSON.parse(paramsTxt); } catch { fixtureParams = {}; } }
        if (expTxt) {
          const ext = path.extname(dir + '/expected' + (expTxt.startsWith('{') || expTxt.startsWith('[') ? '.json' : expTxt.includes(',') ? '.csv' : '.md'));
          expected = numbersFromText(expTxt, ext.replace('.', ''));
        }
        break;
      }
    }
    if (!fixtureDir && !s.hasTests && (!fixtureRef || typeof fixtureRef !== 'object')) {
      add('fixture', 'WARNING', 'No fixture'); raise('WARNING', 'No fixture');
    } else if (fixtureDir) {
      add('fixture', 'PASS', fixtureDir);
      if (!expected) { add('expected', 'WARNING', 'No expected control numbers'); raise('WARNING', 'No expected control numbers'); }
      else if (runner && typeof runner.run === 'function') {
        const res = await runner.run(p.id, s.id, fixtureParams, { mode: 'preview', timeoutSec: 30 }, { validate: paramTools && paramTools.validate, skipEcho: true });
        if (!res.ok) { add('fixture_run', 'FAIL', res.message); raise('FAIL', res.message); }
        else {
          const text = res.structured && res.structured.reportText || res.stdout || (res.artifacts || []).join('\n');
          const actual = numbersFromText(text, String(text).match(/\.csv$/i) ? 'csv' : 'text');
          const cmp = compareNumbers(actual, expected, s.tolerance || {});
          deviation = cmp.maxDeviation;
          add('control_numbers', cmp.passed ? 'PASS' : 'FAIL',
            cmp.passed ? 'All ' + cmp.deviations.length + ' control numbers within tolerance (max deviation ' + deviation + ')'
              : [...cmp.failed.map((d) => d.field + ': expected ' + d.expected + ', got ' + d.actual + ' (tol ' + d.tolerance + ')'),
                ...cmp.warnings.map((w) => w.field + ': ' + w.message)].join('; '));
          if (!cmp.passed) raise('FAIL', 'Control numbers deviate beyond tolerance.');
          else if (cmp.warnings.length) raise('WARNING', cmp.warnings.map((w) => w.message).join('; '));
        }
      } else {
        add('fixture_run', 'WARNING', 'No isolated executor available; fixture was not executed'); raise('WARNING', 'No isolated executor available');
      }
    } else if (fixtureRef && typeof fixtureRef === 'object') {
      add('fixture', 'PASS', 'Inline fixture');
      const expectedInline = flattenNumbers(fixtureRef.expected || {});
      if (Object.keys(expectedInline).length && runner) {
        const res = await runner.run(p.id, s.id, fixtureRef.params || {}, { mode: 'preview', timeoutSec: 30 }, { validate: paramTools && paramTools.validate });
        const actual = numbersFromText(res.stdout || '', 'text');
        const cmp = compareNumbers(actual, expectedInline, s.tolerance || {});
        deviation = cmp.maxDeviation;
        add('control_numbers', cmp.passed ? 'PASS' : 'FAIL', 'max deviation ' + deviation);
        if (!cmp.passed) raise('FAIL', 'Control numbers deviate beyond tolerance.');
      }
    } else {
      add('fixture', 'WARNING', 'No fixture'); raise('WARNING', 'No fixture');
    }

    const row = {
      ok: status !== 'FAIL', plugin: p.id, script: s.id, status, checks,
      deviation: Math.round(deviation * 1e6) / 1e6, reason,
      version: p.version, hostVersion: reg.hostVersion, sha256: s.sha256,
      at: new Date().toISOString(),
    };
    reg.noteCheck({ plugin: p.id, script: s.id, status, checks, deviation: row.deviation, reason, version: p.version, sha256: s.sha256 });
    reg.noteAudit({ tool: 'plugin_script_check', plugin: p.id, script: s.id, status, version: p.version, sha256: s.sha256 });
    return row;
  };

  const selfTest = async (plugin, { fixture } = {}) => {
    const p = await reg.get(plugin);
    const scripts = await reg.listScripts(p.id, { limit: 10000 });
    const results = [];
    for (const s of scripts) results.push(await check(p.id, s.id, fixture));
    reg.noteAudit({ tool: 'plugin_self_test', plugin: p.id, status: results.some((r) => r.status === 'FAIL') ? 'FAIL' : 'ok', version: p.version });
    return {
      ok: !results.some((r) => r.status === 'FAIL'), plugin: p.id, version: p.version, hostVersion: reg.hostVersion,
      summary: { total: results.length, pass: results.filter((r) => r.status === 'PASS').length,
        warning: results.filter((r) => r.status === 'WARNING').length, fail: results.filter((r) => r.status === 'FAIL').length },
      results: results.map((r) => ({ script: r.script, status: r.status, checks: r.checks, deviation: r.deviation, reason: r.reason, version: r.version })),
    };
  };

  const history = async (plugin, script, limit = 50) => {
    const cap = Math.min(200, Math.max(1, Number(limit) || 50));
    return {
      ok: true, plugin: plugin || null, script: script || null, total: 0,
      entries: reg.state.checkHistory.filter((e) => (!plugin || e.plugin === plugin) && (!script || e.script === script)).slice(-cap).reverse(),
      hostVersion: reg.hostVersion,
    };
  };

  return { check, selfTest, history, compareNumbers };
}
