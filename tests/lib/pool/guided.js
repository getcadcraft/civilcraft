/* SPDX-License-Identifier: Apache-2.0 */
/**
 * guided.js — the pool generator's short step form (SG-2463 part 3): size → shape and steps → circulation equipment → review. Only the boxes of the
 * current step, in the units the panel is set to, an example on each, a check under the box, a live preview, the less common boxes folded under
 * "Advanced settings", Back that keeps what was typed. The full panel below it stays the direct tool and holds every box; this form only
 * fills the same boxes (host.apply(values) → the panel's own `set`).
 *
 * mountGuided(box, host) → the step form's handle. host = { t, sys(), raw(), apply(rawValues), design(rawLike) → the engine's result,
 *   picture(ents) → svg, sheet(result) → drawing entities, shapeLine(result) → text, showQ(value, unit, dp) → text, direct() }.
 * Needs window.ccStepForm (the shell's step-form.js, dev builds with "whatcan"); without it nothing is mounted and the panel is as it was.
 * DOM only through step-form.js and the preview nodes made here.
 */
import { DEFAULTS, KINDS, SETTINGS, OVERFLOWS } from './model.js';
import { FIELD_KIND, fieldUnit, showField, readField, imperial } from './units.js';

const CHOICES = { shape: ['rect', 'round', 'L'], steps: ['none', 'side', 'full'], kind: KINDS, setting: SETTINGS, overflow: OVERFLOWS };

/** One typed box → the stored figure (mm / number), undefined when empty, NaN when it is not a figure. */
export function toStored(key, text, sys) {
  const s = String(text ?? '').trim();
  if (s === '') return undefined;
  if (CHOICES[key]) return s;
  if (FIELD_KIND[key] && imperial(sys)) { const mm = readField(key, s, sys); return Number.isFinite(mm) ? Math.round(mm * 1000) / 1000 : NaN; }
  return Number(s);
}

/** The step definition (DOM-free: bin/test-whatcan.mjs runs it with a fake host). */
export function guidedDef(host) {
  const t = host.t, sys = () => host.sys();
  const shownValue = (k) => { const r = host.raw(); const v = r[k] ?? (k in DEFAULTS ? DEFAULTS[k] : ''); return CHOICES[k] ? String(v) : FIELD_KIND[k] && imperial(sys()) && v !== '' ? showField(k, v, sys()) : String(v); };
  const rawLike = (values, k, text) => {
    const out = { ...host.raw() };
    for (const [key, v] of Object.entries({ ...values, ...(k ? { [k]: text } : {}) })) { const s = toStored(key, v, sys()); if (s === undefined) delete out[key]; else if (!Number.isNaN(s)) out[key] = s; }
    return out;
  };
  const basisExample = (k) => { try { const b = host.design(host.raw()).basis[k]; return b ? (FIELD_KIND[k] && imperial(sys()) ? showField(k, b.value, sys()) : String(b.value)) : undefined; } catch { return undefined; } };
  const fld = (k, extra = {}) => {
    const choice = !!CHOICES[k];
    const f = { key: k, label: t('pool.f.' + k), kind: choice ? 'choice' : (FIELD_KIND[k] && imperial(sys()) ? 'text' : 'number'), example: choice ? undefined : (k in DEFAULTS ? (FIELD_KIND[k] && imperial(sys()) ? showField(k, DEFAULTS[k], sys()) : DEFAULTS[k]) : basisExample(k)), ...extra };
    if (choice) f.choices = CHOICES[k].map((c) => [c, t('pool.opt.' + k + '.' + c)]);
    else f.unit = FIELD_KIND[k] ? t('pool.u.' + fieldUnit(k, sys())) : t('pool.unit.' + k);
    if (!choice) f.check = (v, values) => {
      const s = toStored(k, v, sys());
      if (s === undefined) return '';
      if (Number.isNaN(s)) return t('pool.err.text', { text: String(v).slice(0, 30) });
      try { const r = host.design(rawLike(values, k, v)); const no = r.inputProblems.find((p) => p.field === k); return no ? t('pool.err.' + no.why, no) : ''; } catch { return ''; }
    };
    return f;
  };
  const live = (values) => { try { return host.design(rawLike(values)); } catch { return null; } };
  const textOf = (node) => { const p = document.createElement('p'); p.textContent = node; p.style.margin = '0'; return p; };
  const values0 = {};
  for (const k of ['length', 'width', 'depthShallow', 'depthDeep', 'freeboard', 'shape', 'steps', 'kind', 'setting', 'overflow', 'vSuction', 'vReturn', 'pumpEff']) values0[k] = shownValue(k);
  for (const k of ['turnoverH', 'filterRate']) values0[k] = host.raw()[k] === undefined ? '' : shownValue(k);
  return {
    values: values0,
    steps: [
      { id: 'size', title: t('pool.step.size'), intro: t('pool.step.size.intro'), fields: [fld('length'), fld('width'), fld('depthShallow'), fld('depthDeep'), fld('freeboard', { advanced: true })],
        preview: (v) => { const r = live(v); return r ? host.shapeLine(r) : null; } },
      { id: 'shape', title: t('pool.step.shape'), intro: t('pool.step.shape.intro'), fields: [fld('shape'), fld('steps'), fld('kind', { advanced: true }), fld('setting', { advanced: true }), fld('overflow', { advanced: true })],
        preview: (v) => { const r = live(v); if (!r) return null; try { return host.picture(host.sheet(r)); } catch { return null; } } },
      { id: 'water', title: t('pool.step.water'), intro: t('pool.step.water.intro'), fields: [fld('turnoverH', { optional: true }), fld('filterRate', { optional: true }), fld('vSuction', { advanced: true, optional: true }), fld('vReturn', { advanced: true, optional: true }), fld('pumpEff', { advanced: true })],
        preview: (v) => { const r = live(v); if (!r) return null; const c = r.circ; return textOf(t('pool.step.water.line', { flow: host.showQ(c.flow, 'm3/h'), turnover: Number(c.turnoverH).toLocaleString('en-US', { maximumFractionDigits: 2 }), pump: c.pump.count + ' x ' + Number(c.pump.flowEach).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' m3/h, ' + c.pump.motorKw + ' kW', filter: c.filter.count + ' x ' + c.filter.diameter + ' mm' })); } },
      { id: 'review', title: t('pool.step.review'), intro: t('pool.step.review.intro'), fields: [],
        preview: (v) => { const r = live(v); if (!r) return null; const box = document.createElement('div'); box.append(textOf(host.shapeLine(r)), textOf(t('pool.step.review.counts', { checks: r.checks.length + r.problems.length, items: r.quantities.rows.length }))); return box; } },
    ],
  };
}

export function mountGuided(box, host) {
  const SF = typeof window !== 'undefined' ? window.ccStepForm : null;
  if (!SF) return null;
  const def = guidedDef(host);
  const toRaw = (values) => { const out = {}; for (const [k, v] of Object.entries(values)) { const s = toStored(k, v, host.sys()); if (s !== undefined && !Number.isNaN(s)) out[k] = s; } return out; };
  const form = SF.mount(box, def, {
    t: host.t,
    direct: { label: host.t('pool.guided.direct'), run: () => host.direct() },
    onFinish: (values) => host.apply(toRaw(values), true),
  });
  // Back loses nothing: the form holds its own values; the panel's boxes are filled at Finish (host.apply)
  return { form, toRaw };
}
