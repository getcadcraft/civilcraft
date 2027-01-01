/* SPDX-License-Identifier: Apache-2.0 */
/**
 * numbering.js — sequential numbering of add-ons shared by Settings › Add-ons and civil_addon_list (T10).
 * Pure module: no DOM, no upstream imports.
 */

const knownKinds = new Set(['panel', 'data', 'engine']);

/** Stable id used by the Settings checkbox. */
export function checkboxId(id) {
  return '#shell-addon-' + String(id || '').replace(/[^a-z0-9-]/g, '-');
}

/** Infer the kind of an add-on from its manifest permissions and id. */
const permissionsOf = (entry) => (Array.isArray(entry?.permissions) ? entry.permissions
  : (Array.isArray(entry?.manifest?.permissions) ? entry.manifest.permissions : []));

export function kindOf(entry) {
  const perms = permissionsOf(entry);
  const id = String(entry && (entry.id || entry.manifest?.id) || '');
  if (perms.includes('panel')) return 'panel';
  if (id.match(/(engine|addon-.*-catalogue|lumaire)/i)) return 'engine';
  return 'data';
}

/** True when the add-on can show a panel of its own. */
export function hasPanel(entry) {
  return permissionsOf(entry).includes('panel');
}

/**
 * Build the numbered list in the exact order shown in Settings.
 * `rows` is an ordered array of { id, name?, version?, state?, permissions?, ... } (already filtered by the UI).
 * Returns [{ index, id, name, version, kind, hasPanel, permissions, state, ... }], 1-based.
 */
export function numberAddons(rows) {
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] || {};
    const id = String(r.id || r.manifest?.id || '');
    if (!id) continue;
    const permissions = Array.isArray(r.permissions) ? r.permissions
      : (Array.isArray(r.manifest?.permissions) ? r.manifest.permissions : []);
    out.push({
      ...r,
      index: out.length + 1,
      id,
      name: r.name || r.manifest?.name || id,
      version: r.version || r.manifest?.version || '',
      kind: knownKinds.has(r.kind) ? r.kind : kindOf(r),
      hasPanel: r.hasPanel !== undefined ? !!r.hasPanel : hasPanel(r),
      permissions,
      state: r.state || 'off',
    });
  }
  return out;
}

/** Prefix a visible Settings row label with its ordinal number: "1. Building regulations 0.2.2". */
export function numberedLabel(row, label) {
  const text = label || [row.name, row.version].filter(Boolean).join(' ');
  return row.index != null ? `${row.index}. ${text}` : text;
}

/** Resolve a 1-based index or an exact id from a numbered list. */
export function findAddonByRef(rows, ref) {
  if (ref === undefined || ref === null || ref === '') return null;
  if (typeof ref === 'number' || String(ref).match(/^\d+$/)) {
    const n = Number(ref);
    return rows.find((r) => r.index === n) || null;
  }
  const s = String(ref);
  return rows.find((r) => r.id === s) || null;
}
