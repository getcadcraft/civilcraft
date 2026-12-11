/* SPDX-License-Identifier: Apache-2.0 */
/**
 * designtab.js — the dome's design checks (pitfalls.js) in the shape a host's Design checks tab takes (0.12 DOME.22; BimCraft's design-hook.js).
 * Host-free and DOM-free: a design result, the host's translator and two functions in; findings with every text already worded out.
 * It adds no check of its own.
 *
 *   figureText(figure, t, system) → "Width: 3 ft"        (also what the dome panel's own section prints)
 *   designFindings(result, { t, system, guids(finding) → [GlobalId], apply(patch) | null }) → [{ id, level, title, why, figures, guids, fix? }]
 */
import { shown, lengthText } from './units.js';
import { fixVars } from './pitfalls.js';

const fx = (v, dp = 2) => (Number.isFinite(v) ? Number(v).toLocaleString('en-US', { maximumFractionDigits: dp }) : '–');

export function figureText(f, t, system) {
  let v;
  if (f.unit === 'mm') v = lengthText(f.value, system);
  else if (f.unit === 'm') v = lengthText(f.value * 1000, system);
  else if (f.unit === '%') v = fx(f.value, 0) + ' %';
  else if (f.unit === 'ratio') v = '1 in ' + fx(f.value, 1);
  else if (f.unit === 'deg') v = fx(f.value, 1) + '°';
  else if (f.unit === 'W/m2K') v = fx(f.value, 3) + ' W/m²K';
  else if (f.unit === '') v = fx(f.value, 0);
  else { const x = shown(f.value, f.unit, system); v = fx(x.value, 2) + ' ' + x.unit; }
  return t('dome.pit.fig.' + f.id) + ': ' + v;
}

export function designFindings(result, { t, system = 'metric', guids = () => [], apply = null } = {}) {
  const P = result && result.pitfalls;
  if (!P) return [];
  const order = { act: 0, look: 1, ok: 2 };
  return P.findings.slice().sort((a, b) => order[a.level] - order[b.level] || a.problem - b.problem).map((f) => ({
    id: 'dome:' + f.id, level: f.level, title: t(f.title, f.vars), why: t(f.why, f.vars), figures: f.figures.map((x) => figureText(x, t, system)), guids: guids(f), basis: { kind: 'method', text: t('dome.dc.basis') },   // 0.14 MW.595
    ...(f.fix && apply && f.level !== 'ok' ? { fix: { label: t(f.fix.label, fixVars(f.fix.vars, system)), run: () => apply(f.fix.patch) } } : {}),
  }));
}
