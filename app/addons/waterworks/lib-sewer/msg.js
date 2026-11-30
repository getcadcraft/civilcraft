/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the English source table of this module's messages; the same keys are in the add-on's lang/en.json. */
/**
 * msg.js — the words the DOM-free sewer engine hands to a person: what a SWMM import could not carry over. The English table is the source; the same keys
 * are in the WaterWorks lang/en.json. msg() prefers the page's catalog (globalThis.ccI18n, set by i18n.js) and falls back to this table, so Node and the
 * tests read English with no init.
 */
export const MESSAGES = {
  'sew.swmm.routing': 'FLOW_ROUTING {mode} is not supported; kinematic wave used',
  'sew.swmm.infiltration': 'INFILTRATION {mode} is not supported; subcatchments run without infiltration loss',
  'sew.swmm.series-file': 'time series FILE {name} is not supported',
  'sew.swmm.gage-form': 'rain gage {name}: only INTENSITY data is supported',
  'sew.swmm.gage-source': 'rain gage {name}: only a time series is supported',
  'sew.swmm.outfall-tidal': 'outfall {name}: TIDAL is not supported, free outfall used',
  'sew.swmm.storage-shape': 'storage {name}: shape {shape} is not supported',
  'sew.swmm.xsection': 'cross-section {shape} of {link} is not supported; a circular pipe of the same height used',
  'sew.swmm.pump-curve': 'pump {name}: no pump curve, treated as off',
  'sew.swmm.subarea-routing': 'subcatchment {name}: routing {mode} is not supported; OUTLET used',
};

const FILL = /\{\{|\}\}|\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

export function msg(key, fills = {}) {
  const i18n = globalThis.ccI18n;
  if (i18n && typeof i18n.has === 'function' && i18n.has(key)) return i18n.t(key, fills);
  let s = MESSAGES[key];
  if (s === undefined) return key;
  if (typeof s === 'object') {
    const n = fills.n;
    s = s['=' + n] !== undefined ? s['=' + n] : s[new Intl.PluralRules('en').select(Number(n))] ?? s.other;
  }
  return s.replace(FILL, (m, k) => (m === '{{' ? '{' : m === '}}' ? '}' : fills[k] !== undefined && fills[k] !== null ? String(fills[k]) : m));
}
