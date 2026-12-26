/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ui-keys.js — stable control keys for civil_ui_list / ui_press / ui_type (T5).
 * Replaces positional suffixes such as "~2", "~11", "form-control-sm~85".
 */

/** Strip a trailing positional disambiguator added by the shell ("button:Run~11" → "button:Run"). */
export function baseId(id) {
  return String(id || '').replace(/(?:~\d+)+$/, '');
}

/** Derive a stable human key from a control's role, label and optional explicit data-cc-id. */
export function stableKey(control, used = new Set()) {
  if (!control) return '';
  if (control.dataCcId) return String(control.dataCcId);
  const role = String(control.role || 'control').replace(/[^a-z]/gi, '').toLowerCase() || 'control';
  const label = String(control.label || '')
    .replace(/[~▾…*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const key = slug ? `${role}:${slug}` : baseId(control.id) || role;
  if (!used.has(key)) { used.add(key); return key; }
  // Deterministic ordinal collision suffix, based on the visible order (not on an arbitrary DOM counter).
  let n = 2;
  while (used.has(`${key}#${n}`)) n++;
  const unique = `${key}#${n}`;
  used.add(unique);
  return unique;
}

/** Resolve either a stable key or a legacy id against a control list. */
export function resolveControl(controls, ref) {
  if (ref === undefined || ref === null || ref === '') return null;
  const s = String(ref);
  const exact = controls.filter((c) => c.id === s || c.key === s || baseId(c.id) === s);
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) {
    const err = new Error(`Ambiguous control "${s}": ${exact.map((c) => c.key || c.id).join(', ')}`);
    err.code = 'ambiguous_control';
    throw err;
  }
  return null;
}

/** Attach stable keys to a ui_list control array without mutating the input. */
export function withStableKeys(controls) {
  const used = new Set();
  return (controls || []).map((c) => ({ ...c, key: stableKey(c, used), legacyId: c.id }));
}
