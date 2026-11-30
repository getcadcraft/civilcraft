/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ec62-ui.js — the sports lighting and "daylight over a year" parts of the Interior lighting design panel (0.12 EC.6.2). Called from main.js with the panel's own
 * builders (h, field, choice, t, S, R ...), so the two files look alike. Text is set as text. The engines are lib/sports.js and lib/annual.js.
 */
import { runSports, sidePoles, cornerPoles, parsePitch, parseCameras, SPORTS_NOTE } from './lib/sports.js';
import { readYear, runAnnual, ANNUAL_NOTE } from './lib/annual.js';
import { heatColor } from './lib/photometry.js';

export const EC62_DEFAULTS = {
  spOn: false, spPitch: '0, 0, 90000, 45000', spNx: 10, spNy: 6, spLayout: 'sides', spPerSide: 3, spSetback: 3000, spHeight: 18000, spAim: 0.5, spVH: 1500, spCams: '',
  spEm: 0, spU1: 0, spU2: 0, spEvCam: 0, spUv1: 0, spUv2: 0, spGr: 0, spGlare: false,
  anNorth: 0, anFrom: 8, anTo: 18, anTarget: 300, anShare: 50, anSun: true,
};

export function makeEc62(ctx) {
  const { h, field, choice, t, S, R, fmt, num, save, render, photoOf, obstaclesOf, api } = ctx;
  const text = (key, label, rows = 3) => h('label', { style: 'display:block' }, label, h('textarea', { 'data-ld': key, rows, onchange: (e) => { S[key] = e.target.value; R.sports = null; save(); } }, S[key]));
  const check = (key, label, after) => h('label', {}, h('input', { type: 'checkbox', 'data-ld': key, checked: !!S[key], onchange: (e) => { S[key] = e.target.checked; save(); if (after) after(); render(); } }), label);
  const table = (rows, attr) => h('table', attr, rows.map(([a, b]) => h('tr', {}, h('th', { class: 'ld-note' }, a), h('td', {}, b))));

  // ---------------------------------------------------------------------------------------------------- sports
  function sportsRun() {
    R.sportsError = ''; R.sports = null;
    try {
      const pitch = parsePitch(S.spPitch);
      if (!pitch) throw Object.assign(new Error('pitch'), { key: 'err.sports.pitch' });
      const photo = photoOf(), mk = S.spLayout === 'corners' ? cornerPoles(pitch, { setback: num(S.spSetback, 3000), height: num(S.spHeight, 18000), photo, aimAt: [0.5, 0.5] }) : sidePoles(pitch, { perSide: num(S.spPerSide, 3), setback: num(S.spSetback, 3000), height: num(S.spHeight, 18000), aimAcross: num(S.spAim, 0.5), photo });
      const obs = obstaclesOf();
      R.sports = runSports({ pitch, luminaires: mk, llf: num(S.llf, 0.8), nx: num(S.spNx, 10), ny: num(S.spNy, 6), vHeight: num(S.spVH, 1500), cameras: parseCameras(S.spCams), obstacles: obs.length ? obs : null,
        requirement: { em: num(S.spEm, 0), u1: num(S.spU1, 0), u2: num(S.spU2, 0), evCam: num(S.spEvCam, 0), uv1: num(S.spUv1, 0), uv2: num(S.spUv2, 0), grMax: num(S.spGr, 0) }, glare: !!S.spGlare });
    } catch (e) { R.sportsError = e && e.key ? t(e.key) : t('err.sports.generic', { why: String((e && e.message) || e) }); }
    render();
    return R.sports;
  }
  function sportsPanel() {
    const kids = [h('h4', {}, t('sec.sports')), h('div', { class: 'ld-row' }, check('spOn', t('sp.on')))];
    if (!S.spOn) return kids;
    kids.push(h('p', { class: 'ld-note' }, t('sp.help')));
    kids.push(text('spPitch', t('sp.pitch'), 1));
    kids.push(h('div', { class: 'ld-row' }, field('spNx', t('sp.nx'), { step: 1, min: 1, max: 200 }), field('spNy', t('sp.ny'), { step: 1, min: 1, max: 200 }), field('spVH', t('sp.vh'), { unit: 'mm', min: 0 })));
    kids.push(h('div', { class: 'ld-row' }, choice('spLayout', t('sp.layout'), [['sides', t('sp.layout.sides')], ['corners', t('sp.layout.corners')]]),
      S.spLayout === 'sides' ? field('spPerSide', t('sp.perside'), { step: 1, min: 1 }) : null, field('spSetback', t('sp.setback'), { unit: 'mm', min: 0 }), field('spHeight', t('sp.height'), { unit: 'mm', min: 1000 }), S.spLayout === 'sides' ? field('spAim', t('sp.aim'), { step: 0.05, min: 0, max: 1 }) : null));
    kids.push(text('spCams', t('sp.cameras'), 3));
    kids.push(h('div', { class: 'ld-row' }, field('spEm', t('sp.req.em'), { unit: 'lx', min: 0 }), field('spU1', t('sp.req.u1'), { step: 0.05, min: 0, max: 1 }), field('spU2', t('sp.req.u2'), { step: 0.05, min: 0, max: 1 })));
    kids.push(h('div', { class: 'ld-row' }, field('spEvCam', t('sp.req.evcam'), { unit: 'lx', min: 0 }), field('spUv1', t('sp.req.uv1'), { step: 0.05, min: 0, max: 1 }), field('spUv2', t('sp.req.uv2'), { step: 0.05, min: 0, max: 1 }), field('spGr', t('sp.req.gr'), { min: 0 }), check('spGlare', t('sp.glare'))));
    kids.push(h('p', { class: 'ld-warn', 'data-ld-sp-note': '' }, t('sp.note') + ' ' + SPORTS_NOTE));
    kids.push(h('div', { class: 'ld-row' }, h('button', { type: 'button', class: 'btn-plot btn-sm-cc', 'data-ld': 'sportsCalc', onclick: () => sportsRun() }, t('sp.calc'))));
    if (R.sportsError) kids.push(h('p', { class: 'ld-err', role: 'alert', 'data-ld-sp-error': '' }, R.sportsError));
    const r = R.sports;
    if (r) {
      const e = r.eh;
      kids.push(table([[t('sp.r.count'), r.count + ' · ' + fmt(r.lumens) + ' lm · ' + fmt(r.watts) + ' W (' + fmt(r.wattsPerM2, 1) + ' W/m²)'], [t('sp.r.grid'), r.grid.nx + ' × ' + r.grid.ny + ' = ' + r.grid.points.length],
        [t('sp.r.eh'), fmt(e.avg) + ' lx (' + fmt(e.min) + ' / ' + fmt(e.max) + ')'], [t('sp.r.u'), 'U1 ' + fmt(e.u1, 2) + ' · U2 ' + fmt(e.u2, 2)],
        ...r.cameras.map((c) => [t('sp.r.cam', { name: c.label }), fmt(c.avg) + ' lx (' + fmt(c.min) + ' / ' + fmt(c.max) + ') · Uv1 ' + fmt(c.u1, 2) + ' · Uv2 ' + fmt(c.u2, 2)]),
        [t('sp.r.sides'), ['xp', 'xn', 'yp', 'yn'].map((k) => k + ' ' + fmt(r.sides[k].avg)).join(' · ') + ' lx'],
        ...(r.glare ? [[t('sp.r.gr'), r.glare.gr === null ? '-' : fmt(r.glare.gr, 1)]] : [])], { 'data-ld-sports': '' }));
      // the horizontal map, one coloured cell per grid point
      const cells = r.grid.values.map((v, i) => h('div', { 'data-ld-sp-cell': String(i), title: fmt(v) + ' lx', style: 'background:' + heatColor(v, e.max) + ';height:1.1rem' }));
      kids.push(h('div', { class: 'ld-map', 'data-ld-sp-map': '', style: 'display:grid;grid-template-columns:repeat(' + r.grid.nx + ',1fr);gap:1px;max-width:30rem;margin:.4rem 0' }, cells));
      if (r.checks.length) kids.push(h('ul', { 'data-ld-sp-checks': '' }, r.checks.map((c) => h('li', { class: c.ok ? 'ld-ok' : 'ld-warn', 'data-ld-sp-check': c.key + (c.ok ? ':ok' : ':fail') }, (c.ok ? '✓ ' : '✗ ') + t('chk.' + c.key) + (c.camera ? ' (' + c.camera + ')' : '') + ' ' + (c.op === '>=' ? '≥' : '≤') + ' ' + fmt(c.req, c.req < 5 ? 2 : 0) + ': ' + fmt(c.found, c.found < 5 ? 2 : 0)))));
      kids.push(h('ul', { class: 'ld-note' }, r.notes.map((k) => h('li', {}, t(k)))));
    }
    return kids;
  }

  // ---------------------------------------------------------------------------------------------------- daylight over a year
  async function useWeatherAddon() {
    R.annualError = '';
    try {
      const w = globalThis.ccWeather && globalThis.ccWeather.panel;
      if (!w || typeof w.yearText !== 'function') throw Object.assign(new Error('no weather'), { key: 'err.annual.noaddon' }); // i18n-ignore: developer fallback; the person sees the language key carried in `key`
      const y = await w.yearText();
      if (!y) throw Object.assign(new Error('no station'), { key: 'err.annual.nostation' }); // i18n-ignore: developer fallback; the person sees the language key carried in `key`
      loadYear(y.text, y.name, y.credit);
    } catch (e) { R.annualError = e && e.key ? t(e.key) : String((e && e.message) || e); render(); }
  }
  function loadYear(textIn, name, credit = '') {
    const r = readYear(textIn);
    if (!r.ok) { R.annualError = t('err.annual.badfile'); R.year = null; render(); return; }
    R.year = { epw: r.epw, name, credit }; R.annual = null; R.annualError = ''; render();
  }
  async function loadFile(file) {
    if (!file) return;
    try { loadYear(new TextDecoder('latin1').decode(new Uint8Array(await file.arrayBuffer())), file.name); } catch { R.annualError = t('err.annual.badfile'); render(); }
  }
  function annualRun() {
    R.annualError = '';
    try {
      const d = R.result && R.result.daylight;
      if (!d) throw Object.assign(new Error('no daylight'), { key: 'err.annual.nodaylight' }); // i18n-ignore: developer fallback; the person sees the language key carried in `key`
      if (!R.year) throw Object.assign(new Error('no weather'), { key: 'err.annual.noweather' }); // i18n-ignore: developer fallback; the person sees the language key carried in `key`
      R.annual = runAnnual({ daylight: d, epw: R.year.epw, north: num(S.anNorth, 0), schedule: { from: num(S.anFrom, 8), to: num(S.anTo, 18) }, target: num(S.anTarget, 300), daShare: num(S.anShare, 50), sun: !!S.anSun });
    } catch (e) { R.annualError = e && e.key ? t(e.key) : String((e && e.message) || e); R.annual = null; }
    render();
    return R.annual;
  }
  function annualPanel() {
    const kids = [h('h4', {}, t('sec.annual')), h('p', { class: 'ld-note' }, t('an.help'))];
    kids.push(h('div', { class: 'ld-row' },
      h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-ld': 'anWeather', onclick: () => useWeatherAddon() }, t('an.useWeather')),
      h('label', {}, t('an.openFile'), h('input', { type: 'file', accept: '.epw', 'data-ld': 'anFile', onchange: (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; loadFile(f); } }))));
    kids.push(h('p', { class: 'ld-note', 'data-ld-an-year': '' }, R.year ? t('an.year', { name: R.year.name || R.year.epw.location.city, lat: fmt(R.year.epw.location.lat, 2), lon: fmt(R.year.epw.location.lon, 2) }) + (R.year.credit ? ' ' + R.year.credit : '') : t('an.noyear')));
    kids.push(h('div', { class: 'ld-row' }, field('anNorth', t('an.north'), { unit: '°', step: 1 }), field('anFrom', t('an.from'), { unit: 'h', min: 0, max: 24 }), field('anTo', t('an.to'), { unit: 'h', min: 0, max: 24 }), field('anTarget', t('an.target'), { unit: 'lx', min: 1 }), field('anShare', t('an.share'), { unit: '%', min: 0, max: 100 }), check('anSun', t('an.sun'))));
    kids.push(h('div', { class: 'ld-row' }, h('button', { type: 'button', class: 'btn-plot btn-sm-cc', 'data-ld': 'annualCalc', onclick: () => annualRun() }, t('an.calc'))));
    if (R.annualError) kids.push(h('p', { class: 'ld-err', role: 'alert', 'data-ld-an-error': '' }, R.annualError));
    const a = R.annual;
    if (a) {
      kids.push(table([[t('an.r.sda', { t: a.target, s: a.daShare }), fmt(a.sDA * 100, 1) + ' %'], [t('an.r.da'), fmt(a.da.avg * 100, 1) + ' % (' + fmt(a.da.min * 100) + ' / ' + fmt(a.da.max * 100) + ')'],
        [t('an.r.udi'), fmt(a.udi.useful * 100, 1) + ' % (' + fmt(a.udi.under * 100, 1) + ' / ' + fmt(a.udi.over * 100, 1) + ')'], [t('an.r.ase'), a.sun ? fmt(a.ase * 100, 1) + ' %' : '-'],
        [t('an.r.mean'), fmt(a.meanLux) + ' lx'], [t('an.r.hours'), a.occupiedHours + ' h']], { 'data-ld-annual': '' }));
      kids.push(h('div', { class: 'ld-note', 'data-ld-an-months': '' }, a.monthly.map((m, i) => 'M' + (i + 1) + ' ' + (m === null ? '-' : fmt(m))).join(' · ')));
      const max = Math.max(1, ...a.profile.flat().filter((x) => x !== null));
      kids.push(h('div', { 'data-ld-an-profile': '', style: 'display:grid;grid-template-columns:repeat(24,1fr);gap:1px;max-width:30rem;margin:.4rem 0' }, a.profile.flatMap((row, mo) => row.map((v, hr) => h('div', { title: t('an.cell', { m: mo + 1, h: hr, v: v === null ? '-' : fmt(v) }), style: 'height:.55rem;background:' + (v === null ? 'transparent' : heatColor(v, max)) })))));
      if (a.estimated) kids.push(h('p', { class: 'ld-warn', 'data-ld-an-est': '' }, t('an.estimated')));
      kids.push(h('ul', { class: 'ld-note' }, a.notes.map((k) => h('li', {}, t(k)))));
      kids.push(h('p', { class: 'ld-note' }, ANNUAL_NOTE));
    }
    return kids;
  }
  return { sportsPanel, annualPanel, sportsRun, annualRun, loadYear, useWeatherAddon };
}
