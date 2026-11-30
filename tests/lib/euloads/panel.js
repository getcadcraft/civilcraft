/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel.js — the European loads add-on's panel (0.12 SU.1979): the only DOM file of lib/euloads. Country and national values, the weather
 * year and design temperatures, the room inputs, Calculate, the room schedule, one room's breakdown, CSV, the printable report, and the loads
 * saved on the rooms.
 *
 *   mountPanel(root, { t, storage, download, openReport, host, weatherFromAddon }) → { refresh, reset, modelChanged, weatherOffered, fieldsFor,
 *       unmount, state, run, setWeatherText, set, setParam, setRoom, pickRoom, tryBlind, csv, report, save }
 *   host = { hasModel(), modelName(), read() → building | null, select(id), selection(), writeResults(rows, method), settings: { read, write } }
 * What the designer states is kept in the drawing (host.settings, written a moment after the last change, one undo step); "my values for a
 * country" are kept in the add-on's own storage (key `mine`). Any change of an input, and any edit of the model, marks the results out of date:
 * they stay on screen, struck with a notice, until Calculate runs again.
 */
import { PARAMS, COUNTRIES, METHOD, resolve, cleanTyped } from './profiles.js';
import { cleanSettings, calc, roomWithBlind, roomInputs, ROOM_DEFAULTS, ROOM_LIMITS } from './run.js';
import { readYear, design } from './climate.js';
import { reportCsv, reportHtml, kW, W0, stampText } from './report.js';

const CSS = `
.eul-panel{display:flex;flex-direction:column;gap:.6rem;padding:.25rem .5rem 1rem;font-size:.8125rem}
.eul-prow{display:flex;flex-wrap:wrap;align-items:center;gap:.25rem .5rem;padding:.3rem 0;border-bottom:1px solid var(--cc-line,#8884)}
.eul-prow>span:first-child{flex:1 1 9rem}
.eul-prow input{width:6.5rem;padding:.2rem .35rem;border:1px solid var(--cc-line,#8886);border-radius:.25rem;background:transparent;color:inherit;font:inherit}
.eul-panel details{border:1px solid var(--cc-line,#8884);border-radius:.375rem;padding:.35rem .55rem}
.eul-panel summary{cursor:pointer;font-weight:600;padding:.15rem 0}
.eul-note{margin:.3rem 0;opacity:.85}
.eul-stale{border:1px solid #b45309;border-left-width:4px;border-radius:.25rem;padding:.4rem .55rem;margin:0}
.eul-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(9.5rem,1fr));gap:.4rem .6rem;margin:.35rem 0}
.eul-field{display:flex;flex-direction:column;gap:.15rem}
.eul-field span{opacity:.85}
.eul-field input,.eul-field select{width:100%;min-width:0;padding:.2rem .35rem;border:1px solid var(--cc-line,#8886);border-radius:.25rem;background:transparent;color:inherit;font:inherit}
.eul-chip{display:inline-block;border:1px solid currentColor;border-radius:1rem;padding:0 .4rem;font-size:.6875rem;opacity:.8;white-space:nowrap}
.eul-chip.is-missing{color:#b91c1c;opacity:1}
.eul-table{width:100%;border-collapse:collapse;margin:.3rem 0}
.eul-table th,.eul-table td{border-bottom:1px solid var(--cc-line,#8884);padding:.2rem .3rem;text-align:left;vertical-align:top}
.eul-table td.n,.eul-table th.n{text-align:right;white-space:nowrap}
.eul-table tr[data-eul-row]{cursor:pointer}
.eul-table tr.is-on{outline:2px solid currentColor;outline-offset:-2px}
.eul-old .eul-table td{text-decoration:line-through;opacity:.6}
.eul-scroll{overflow-x:auto}
.eul-btns{display:flex;flex-wrap:wrap;gap:.4rem;margin:.4rem 0}
.eul-h{font-weight:600;margin:.5rem 0 .15rem}
`;
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) { if (v === null || v === undefined || v === false) continue; if (k === 'className') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'value') e.value = v; else e.setAttribute(k, v === true ? '' : v); }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) e.append(k);
  return e;
};
const SHOWN_INPUTS = ['thetaH', 'thetaC', 'cooled', 'ach', 'qSupA', 'qExhA', 'etaRec', 'perPerson', 'wPerson', 'gPerson', 'wLights', 'wEquip', 'standby', 'occFrom', 'occTo', 'days', 'kappaExt', 'kappaInt', 'gGlass', 'frame', 'aSol', 'blind', 'blindFactor', 'blindAt', 'humid', 'rhMin', 'rhMax'];
const ROOM_OWN = ['heated', 'thetaH', 'thetaC', 'thetaU', 'cooled', 'blind', 'perPerson', 'wLights', 'wEquip', 'ach', 'qSupA', 'qExhA', 'humid'];
const CHOICE = { days: ['all', 'weekdays'], blind: ['none', 'auto', 'closed'] };
const YESNO = new Set(['heated', 'cooled', 'humid']);
const GROUPS = ['vent', 'trans', 'ground', 'room', 'site', 'tau', 'gfit'];

export function mountPanel(root, { t, storage = null, download = () => {}, openReport = () => false, host, weatherFromAddon = () => null }) {
  if (typeof document !== 'undefined' && !document.getElementById('eul-panel-css')) document.head.append(el('style', { id: 'eul-panel-css' }, CSS));
  const S = { settings: cleanSettings(null), building: null, year: null, weatherName: '', weatherError: '', result: null, when: '', stale: false, busy: false, said: '', bad: false, room: null, blindTry: null, mine: {}, loaded: false, ownWrite: 0, open: { country: true, climate: true, inputs: false, results: true } };
  let saveTimer = null, alive = true, lastSel = null;
  root.className = 'eul-panel';

  const say = (text, bad = false) => { S.said = text; S.bad = bad; };
  const touch = () => { if (S.result) S.stale = true; S.blindTry = null; queueSave(); };
  function queueSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      if (!alive || !host.hasModel()) return;
      try { S.ownWrite = Date.now(); await host.settings.write(JSON.stringify(S.settings)); S.ownWrite = Date.now(); } catch { /* no model open: the inputs stay in the panel */ }
    }, 700);
  }
  async function loadMine() { try { const m = storage ? await storage.get('mine') : null; S.mine = m && typeof m === 'object' ? m : {}; } catch { S.mine = {}; } }
  async function load() {
    await loadMine();
    let json = null;
    try { json = await host.settings.read(); } catch { json = null; }
    let o = null;
    try { o = json ? JSON.parse(json) : null; } catch { o = null; }
    S.settings = cleanSettings(o);
    S.loaded = true;
    const w = weatherFromAddon();
    if (w && !S.year) takeWeather(w.text, w.name, false);
    draw();
  }

  function takeWeather(text, name, mark = true) {
    const y = readYear(text);
    if (!y.ok) { S.weatherError = t('eul.weather.err.' + y.error); return false; }
    S.year = y; S.weatherName = String(name || '').slice(0, 120); S.weatherError = '';
    if (mark && S.result) S.stale = true;
    return true;
  }
  const P = () => resolve(S.settings.typed);
  const stamp = () => new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

  // ---------------------------------------------------------------- actions
  const api = {
    state: S,
    refresh: load,
    reset() { S.building = null; S.result = null; S.stale = false; S.room = null; S.blindTry = null; say(''); return load(); },
    modelChanged() { if (S.result && !S.stale) { S.stale = true; S.blindTry = null; draw(); } },   // the host leaves out the add-on's own writes
    weatherOffered() { const w = weatherFromAddon(); if (w && takeWeather(w.text, w.name)) { say(t('eul.weather.taken', { name: S.weatherName })); draw(); } },
    setWeatherText(text, name) { const ok = takeWeather(text, name); say(ok ? t('eul.weather.read', { name: S.weatherName }) : S.weatherError, !ok); draw(); return ok; },
    /** a building-wide value: country, soil, perimeter, a climate figure (`climate.thetaE`) or a room input default (`in.thetaH`) */
    set(key, value) {
      const s = JSON.parse(JSON.stringify(S.settings));
      if (key === 'country') s.country = value; else if (key === 'soil') s.soil = value; else if (key === 'perimeter') s.perimeter = value === '' ? null : value;
      else if (key.startsWith('climate.')) s.climate[key.slice(8)] = value === '' ? null : value;
      else if (key.startsWith('in.')) s.defaults[key.slice(3)] = value;
      S.settings = cleanSettings(s); touch(); draw();
    },
    setParam(id, value) { const s = JSON.parse(JSON.stringify(S.settings)); if (value === '' || value === null) delete s.typed[id]; else s.typed[id] = value; S.settings = cleanSettings(s); touch(); draw(); },
    setRoom(guid, key, value) {
      const s = JSON.parse(JSON.stringify(S.settings)), r = s.rooms[guid] || {};
      if (value === '' || value === null) delete r[key]; else r[key] = value;
      if (Object.keys(r).length) s.rooms[guid] = r; else delete s.rooms[guid];
      S.settings = cleanSettings(s); touch(); draw();
    },
    async saveMine() { if (!S.settings.country || !storage) return; S.mine = { ...S.mine, [S.settings.country]: cleanTyped(S.settings.typed) }; try { await storage.set('mine', S.mine); say(t('eul.mine.saved', { country: t('eul.c.' + S.settings.country) })); } catch { say(t('eul.mine.failed'), true); } draw(); },
    useMine() { const m = S.mine[S.settings.country]; if (!m) return; const s = JSON.parse(JSON.stringify(S.settings)); s.typed = { ...s.typed, ...cleanTyped(m) }; S.settings = cleanSettings(s); touch(); say(t('eul.mine.used', { country: t('eul.c.' + S.settings.country) })); draw(); },
    async run() {
      if (S.busy) return null;
      if (!host.hasModel()) { say(t('eul.err.no-model'), true); draw(); return null; }
      S.busy = true; say(t('eul.reading')); draw();
      await new Promise((r) => setTimeout(r, 30));
      try {
        const b = await host.read();
        if (!b || !b.rooms.length) { S.building = b; S.result = null; say(t('eul.err.no-rooms'), true); return null; }
        S.building = b;
        const res = await calc(b, S.settings, S.year, { tick: async (n, of, name) => { say(t('eul.working', { n, of, name })); draw(); await new Promise((r) => setTimeout(r, 0)); } });
        S.result = res; S.stale = false; S.when = stamp(); S.blindTry = null;
        if (!S.room || !b.rooms.some((r) => r.guid === S.room)) S.room = null;
        say(res.heating.ok ? (res.hourly ? t('eul.done', { n: b.rooms.length }) : t('eul.done.heat-only', { n: b.rooms.length })) : (res.hourly ? t('eul.done.hourly-only', { n: b.rooms.length }) : t('eul.done.nothing')), !res.heating.ok && !res.hourly);
        return res;
      } catch (e) { say(t('eul.err.failed', { why: String(e && e.message || e) }), true); return null; } finally { S.busy = false; draw(); }
    },
    pickRoom(guid, select = true) { S.room = guid; S.blindTry = null; const r = S.building?.rooms.find((x) => x.guid === guid); if (r && select) { lastSel = r.id; host.select(r.id); } draw(); },
    async tryBlind() {
      const b = S.result?.hourly?.rooms.find((x) => x.guid === S.room);
      if (!b || !b.conditioned || !S.year || S.busy) return null;
      const to = b.blind === 'closed' ? 'none' : 'closed';
      S.busy = true; draw();
      try { const other = await roomWithBlind(S.building, S.settings, S.year, S.room, to); S.blindTry = other ? { guid: S.room, to, peak: other.peakCool, at: other.peakCoolAt, glazing: other.atPeak ? other.atPeak.glazing : 0, base: b.peakCool, baseGlazing: b.atPeak ? b.atPeak.glazing : 0, sameHour: other.peakCoolIndex === b.peakCoolIndex } : null; return S.blindTry; } finally { S.busy = false; draw(); }
    },
    ctx: () => ({ t, building: S.building, settings: S.settings, result: S.result, weatherName: S.weatherName, when: S.when, stale: S.stale }),
    csv() { if (!S.result) return null; const text = reportCsv(api.ctx()); download('eu-loads-rooms.csv', text, 'text/csv'); return text; },
    report() { if (!S.result) return null; const html = reportHtml(api.ctx()); openReport('eu-loads-report.html', html); return html; },
    rowsToSave() {
      const h = S.result?.heating.ok ? S.result.heating.result : null, hr = S.result?.hourly;
      return (S.building?.rooms || []).map((r) => { const a = h?.rooms.find((x) => x.id === r.id), b = hr?.rooms.find((x) => x.id === r.id); return { guid: r.guid, heat: a && a.heated ? a.total : null, heatSpecific: a && a.heated ? a.specific : null, cool: b && b.conditioned ? b.peakCool : null, coolAt: b && b.conditioned ? stampText(t, b.peakCoolAt) : '', heatKWh: b && b.conditioned ? b.heatKWh : null, coolKWh: b && b.conditioned ? b.coolKWh : null }; }).filter((x) => x.heat !== null || x.cool !== null);
    },
    async save() {
      if (!S.result || S.stale || S.busy) return 0;
      S.busy = true; draw();
      try { S.ownWrite = Date.now(); const n = await host.writeResults(api.rowsToSave(), METHOD.heating + ' / ' + METHOD.hourly + ', ' + S.when); S.ownWrite = Date.now(); say(t('eul.saved', { n })); return n; } catch (e) { say(t('eul.err.failed', { why: String(e && e.message || e) }), true); return 0; } finally { S.busy = false; draw(); }
    },
    /** Properties: the loads of the first selected element that is a room of the last calculation. */
    fieldsFor(selection) {
      const r = (S.building?.rooms || []).find((x) => (selection || []).map(Number).includes(x.id));
      if (!r || !S.result) return [];
      const h = S.result.heating.ok ? S.result.heating.result.rooms.find((x) => x.id === r.id) : null, b = S.result.hourly?.rooms.find((x) => x.id === r.id);
      const out = [];
      if (S.stale) out.push({ label: t('eul.props.state'), value: t('eul.stale.short') });
      if (h && h.heated) out.push({ label: t('eul.props.heat'), value: kW(h.total) + ' kW (' + h.specific.toFixed(1) + ' W/m²)' });
      if (b && b.conditioned) { out.push({ label: t('eul.props.cool'), value: kW(b.peakCool) + ' kW, ' + stampText(t, b.peakCoolAt) }); if (b.atPeak) out.push({ label: t('eul.props.glazing'), value: W0(b.atPeak.glazing) + ' W' }); out.push({ label: t('eul.props.need'), value: W0(b.heatKWh) + ' / ' + W0(b.coolKWh) + ' kWh' }); }
      return out;
    },
    unmount() { alive = false; clearTimeout(saveTimer); clearInterval(selTimer); root.replaceChildren(); },
  };

  // a room picked in the model shows here too
  const selTimer = setInterval(() => {
    if (!alive || !S.building || !root.isConnected || root.offsetParent === null) return;
    const sel = host.selection().map(Number), first = sel[0] ?? null;
    if (first === lastSel) return;
    lastSel = first;
    const r = S.building.rooms.find((x) => x.id === first);
    if (r && r.guid !== S.room) { S.room = r.guid; S.blindTry = null; draw(); }
  }, 600);

  // ---------------------------------------------------------------- drawing
  const numBox = (attrs, value, onSet, { placeholder = '', step = 'any' } = {}) => el('input', { type: 'number', step, placeholder, value: value === null || value === undefined ? '' : String(value), ...attrs, onchange: (ev) => onSet(ev.target.value.trim() === '' ? '' : Number(ev.target.value)) });
  const field = (label, control, hint = null) => el('label', { className: 'eul-field' }, el('span', {}, label), control, hint ? el('small', { className: 'eul-note' }, hint) : null);
  const sect = (key, title, ...kids) => el('details', { open: S.open[key], 'data-eul-sect': key, ontoggle: (ev) => { S.open[key] = ev.target.open; } }, el('summary', {}, title), ...kids);
  function inputControl(k, value, onSet, attrs, placeholder = '') {
    if (CHOICE[k]) return el('select', { ...attrs, onchange: (ev) => onSet(ev.target.value) }, placeholder ? el('option', { value: '' }, placeholder) : null, ...CHOICE[k].map((c) => el('option', { value: c, selected: value === c }, t('eul.' + k + '.' + c))));
    if (YESNO.has(k)) return el('select', { ...attrs, onchange: (ev) => onSet(ev.target.value === '' ? '' : Number(ev.target.value)) }, placeholder ? el('option', { value: '' }, placeholder) : null, el('option', { value: '1', selected: value === 1 }, t('eul.yes')), el('option', { value: '0', selected: value === 0 }, t('eul.no')));
    return numBox({ ...attrs, min: ROOM_LIMITS[k][0], max: ROOM_LIMITS[k][1] }, value, onSet, { placeholder });
  }

  function countryBlock() {
    const p = P(), c = S.settings.country;
    const byGroup = (g) => p.rows.filter((r) => r.group === g);
    const row = (r) => el('div', { className: 'eul-prow', 'data-eul-prow': r.id },
      el('span', {}, t('eul.p.' + r.id)),
      numBox({ 'data-eul-p': r.id, 'aria-label': t('eul.p.' + r.id) }, r.state === 'missing' ? null : r.value, (v) => api.setParam(r.id, v)),
      el('span', {}, r.unit),
      el('span', {}, el('span', { className: 'eul-chip' + (r.state === 'missing' && r.basis === 'supply' ? ' is-missing' : ''), 'data-eul-state': r.state }, r.state === 'missing' && r.basis !== 'supply' ? t('eul.state.unused') : t('eul.state.' + r.state))));
    const table = (g) => el('div', {}, ...byGroup(g).map(row));
    return sect('country', t('eul.sec.country'),
      el('p', { className: 'eul-note' }, t('eul.method', { heat: METHOD.heating, hourly: METHOD.hourly, ground: METHOD.ground })),
      field(t('eul.f.country'), el('select', { 'data-eul-country': '', onchange: (ev) => api.set('country', ev.target.value) }, el('option', { value: '' }, t('eul.country.pick')), ...COUNTRIES.map((k) => [k, t('eul.c.' + k)]).sort((a, b) => a[1].localeCompare(b[1])).map(([k, name]) => el('option', { value: k, selected: c === k }, name)))),
      el('p', { className: 'eul-note', 'data-eul-profile': '' }, c ? t('eul.profile.none.for', { country: t('eul.c.' + c) }) : t('eul.profile.none')),
      p.missing.length ? el('p', { className: 'eul-stale', 'data-eul-missing': '', role: 'status' }, t('eul.missing', { n: p.missing.length }) + ' ' + p.missing.map((k) => t('eul.p.' + k)).join('; ')) : el('p', { className: 'eul-note', 'data-eul-complete': '' }, t('eul.missing.none')),
      ...['vent', 'trans', 'ground', 'room'].map((g) => [el('div', { className: 'eul-h' }, t('eul.group.' + g)), table(g)]),
      ...['site', 'tau', 'gfit'].map((g) => el('details', { 'data-eul-group': g }, el('summary', {}, t('eul.group.' + g)), el('p', { className: 'eul-note' }, t('eul.group.' + g + '.note')), table(g))),
      el('div', { className: 'eul-btns' },
        el('button', { type: 'button', className: 'btn-line', 'data-eul-mine-save': '', disabled: !c || !storage, onclick: () => api.saveMine() }, t('eul.mine.save')),
        c && S.mine[c] ? el('button', { type: 'button', className: 'btn-line', 'data-eul-mine-use': '', onclick: () => api.useMine() }, t('eul.mine.use')) : null));
  }

  function climateBlock() {
    const y = S.year, d = y ? design(y) : null, c = S.settings.climate, offered = weatherFromAddon();
    return sect('climate', t('eul.sec.climate'),
      y ? el('p', { 'data-eul-weather': '' }, t('eul.weather.line', { file: S.weatherName, station: [y.place.name, y.place.region, y.place.country].filter(Boolean).join(', '), lat: y.place.lat.toFixed(2), lon: y.place.lon.toFixed(2), elev: Math.round(y.place.elev), period: y.period.label, source: y.place.source || t('eul.weather.nosource') }))
        : el('p', { className: 'eul-note', 'data-eul-noweather': '' }, t('eul.weather.none.long')),
      S.weatherError ? el('p', { className: 'eul-stale', 'data-eul-weather-error': '', role: 'alert' }, S.weatherError) : null,
      y ? el('p', { className: 'eul-note', 'data-eul-file-design': '' }, t('eul.weather.design', { winter: d.winter996.toFixed(1), summer: d.summer004.toFixed(1), mean: d.mean.toFixed(1) })) : null,
      el('div', { className: 'eul-btns' },
        el('label', { className: 'btn-line' }, t('eul.weather.pick'), el('input', { type: 'file', accept: '.epw,text/plain', hidden: true, 'data-eul-epw': '', onchange: async (ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (!f) return; if (f.size > 12e6) { S.weatherError = t('eul.weather.err.big'); draw(); return; } api.setWeatherText(await f.text(), f.name); } })),
        offered && offered.name !== S.weatherName ? el('button', { type: 'button', className: 'btn-line', 'data-eul-weather-addon': '', onclick: () => api.weatherOffered() }, t('eul.weather.addon', { name: offered.name })) : null),
      el('p', { className: 'eul-note' }, t('eul.weather.europe')),
      el('div', { className: 'eul-grid' },
        field(t('eul.f.thetaE'), numBox({ 'data-eul-climate': 'thetaE' }, c.thetaE, (v) => api.set('climate.thetaE', v), { placeholder: d ? d.winter996.toFixed(1) : '' }), c.thetaE === null ? (d ? t('eul.f.fromfile') : t('eul.f.needed')) : t('eul.f.typed')),
        field(t('eul.f.thetaEm'), numBox({ 'data-eul-climate': 'thetaEm' }, c.thetaEm, (v) => api.set('climate.thetaEm', v), { placeholder: d ? d.mean.toFixed(1) : '' }), c.thetaEm === null ? (d ? t('eul.f.fromfile') : t('eul.f.needed')) : t('eul.f.typed')),
        field(t('eul.f.thetaSummer'), numBox({ 'data-eul-climate': 'thetaSummer' }, c.thetaSummer, (v) => api.set('climate.thetaSummer', v), { placeholder: d ? d.summer004.toFixed(1) : '' }), c.thetaSummer === null ? t('eul.f.hottest') : t('eul.f.typed')),
        field(t('eul.f.hBuild'), numBox({ 'data-eul-climate': 'hBuild' }, c.hBuild, (v) => api.set('climate.hBuild', v))),
        field(t('eul.f.soil'), el('select', { 'data-eul-soil': '', onchange: (ev) => api.set('soil', ev.target.value) }, ...['clay', 'sand', 'rock'].map((k) => el('option', { value: k, selected: S.settings.soil === k }, t('eul.soil.' + k))))),
        field(t('eul.f.perimeter'), numBox({ 'data-eul-perimeter': '' }, S.settings.perimeter, (v) => api.set('perimeter', v), { placeholder: S.building?.perimeter ? S.building.perimeter.toFixed(1) : '' }), t('eul.f.perimeter.note'))));
  }

  function inputsBlock() {
    const D = S.settings.defaults;
    return sect('inputs', t('eul.sec.inputs'),
      el('p', { className: 'eul-note' }, t('eul.inputs.note')),
      el('div', { className: 'eul-grid' }, ...SHOWN_INPUTS.map((k) => field(t('eul.in.' + k), inputControl(k, D[k], (v) => api.set('in.' + k, v === '' ? ROOM_DEFAULTS[k] : v), { 'data-eul-in': k })))));
  }

  function flagsBlock() {
    const b = S.building;
    if (!b) return null;
    const f = b.flags || { defaults: [], open: [], sealed: [], windows: 0 }, lines = [];
    if (!b.north) lines.push(el('li', { 'data-eul-flag': 'north' }, t('eul.flag.north')));
    if (f.defaults.length) lines.push(el('li', { 'data-eul-flag': 'defaults' }, t('eul.flag.defaults', { n: f.defaults.length }) + ' ', ...f.defaults.slice(0, 12).map((x, i) => [i ? ', ' : '', el('a', { href: '#', onclick: (ev) => { ev.preventDefault(); host.select(x.id); } }, x.name || t('eul.kind.' + x.kind))]), f.defaults.length > 12 ? ' …' : ''));
    if (f.open.length) lines.push(el('li', { 'data-eul-flag': 'open' }, t('eul.flag.open', { n: f.open.length }) + ' ' + f.open.map((x) => x.name + ' (' + x.area.toFixed(1) + ' m²)').join(', ')));
    if (f.sealed.length) lines.push(el('li', { 'data-eul-flag': 'sealed' }, t('eul.flag.sealed') + ' ' + f.sealed.map((x) => x.name).join(', ')));
    if (f.windows) lines.push(el('li', { 'data-eul-flag': 'windows' }, t('eul.flag.windows', { n: f.windows })));
    if (!lines.length) return el('p', { className: 'eul-note', 'data-eul-flags-none': '' }, t('eul.flag.none'));
    return el('div', { 'data-eul-flags': '' }, el('div', { className: 'eul-h' }, t('eul.flag.h')), el('ul', {}, ...lines), el('p', { className: 'eul-note' }, t('eul.flag.fix')));
  }

  function resultsBlock() {
    const res = S.result, b = S.building;
    if (!res || !b) return null;
    const hg = res.heating, h = hg.ok ? hg.result : null, hr = res.hourly, B = hr ? hr.building : null;
    const rows = b.rooms.map((r) => {
      const a = h ? h.rooms.find((x) => x.id === r.id) : null, c = hr ? hr.rooms.find((x) => x.id === r.id) : null, heated = roomInputs(S.settings, r.guid).heated;
      return el('tr', { 'data-eul-row': r.guid, className: r.guid === S.room ? 'is-on' : '', tabindex: '0', onclick: () => api.pickRoom(r.guid), onkeydown: (ev) => { if (ev.key === 'Enter') api.pickRoom(r.guid); } },
        el('td', {}, r.name + (heated ? '' : ' (' + t('eul.unheated') + ')')), el('td', { className: 'n' }, r.area.toFixed(1)),
        el('td', { className: 'n', 'data-eul-heat': '' }, a && a.heated ? kW(a.total) : ''), el('td', { className: 'n' }, a && a.heated ? a.specific.toFixed(1) : ''),
        el('td', { className: 'n', 'data-eul-cool': '' }, c && c.conditioned ? kW(c.peakCool) : ''), el('td', { className: 'n' }, c && c.conditioned && r.area > 0 ? (c.peakCool / r.area).toFixed(1) : ''), el('td', { 'data-eul-cool-at': '' }, c && c.conditioned ? stampText(t, c.peakCoolAt) : ''),
        el('td', { className: 'n' }, c && c.conditioned ? W0(c.heatKWh) : ''), el('td', { className: 'n' }, c && c.conditioned ? W0(c.coolKWh) : ''));
    });
    const total = el('tr', { 'data-eul-building': '' }, el('th', {}, t('eul.row.building')), el('th', { className: 'n' }, (h ? h.building.area : B ? B.area : 0).toFixed(1)),
      el('th', { className: 'n', 'data-eul-b-heat': '' }, h ? kW(h.building.total) : ''), el('th', { className: 'n' }, h && h.building.specific !== null ? h.building.specific.toFixed(1) : ''),
      el('th', { className: 'n', 'data-eul-b-cool': '' }, B ? kW(B.coincidentCool) : ''), el('th', { className: 'n' }, B && B.area > 0 ? (B.coincidentCool / B.area).toFixed(1) : ''), el('th', { 'data-eul-b-cool-at': '' }, B ? stampText(t, B.coincidentCoolAt) : ''),
      el('th', { className: 'n' }, B ? W0(B.heatKWh) : ''), el('th', { className: 'n' }, B ? W0(B.coolKWh) : ''));
    return sect('results', t('eul.sec.results'),
      S.stale ? el('p', { className: 'eul-stale', 'data-eul-stale': '', role: 'status' }, t('eul.stale')) : null,
      !hg.ok ? el('p', { className: 'eul-stale', 'data-eul-heat-blocked': '' }, t('eul.heat.blocked') + ' ' + [...hg.missing.map((k) => t('eul.p.' + k)), ...hg.need.map((k) => t('eul.need.' + k))].join('; ')) : null,
      !hr ? el('p', { className: 'eul-note', 'data-eul-hourly-blocked': '' }, t('eul.hourly.blocked')) : null,
      el('div', { className: 'eul-scroll' + (S.stale ? ' eul-old' : '') }, el('table', { className: 'eul-table', 'data-eul-table': '' },
        el('thead', {}, el('tr', {}, el('th', {}, t('eul.col.room')), el('th', { className: 'n' }, t('eul.col.area')), el('th', { className: 'n' }, t('eul.col.heat-kw')), el('th', { className: 'n' }, t('eul.col.heat-wm2')), el('th', { className: 'n' }, t('eul.col.cool-kw')), el('th', { className: 'n' }, t('eul.col.cool-wm2')), el('th', {}, t('eul.col.cool-at')), el('th', { className: 'n' }, t('eul.col.heat-kwh')), el('th', { className: 'n' }, t('eul.col.cool-kwh')))),
        el('tbody', {}, ...rows), el('tfoot', {}, total))),
      el('p', { className: 'eul-note' }, t('eul.rep.units')),
      h ? el('p', { 'data-eul-b-heat-line': '' }, t('eul.rep.building-heat', { total: kW(h.building.total), sum: kW(h.building.sumRooms) })) : null,
      B ? el('p', { 'data-eul-b-cool-line': '' }, t('eul.rep.building-cool', { peak: kW(B.coincidentCool), at: stampText(t, B.coincidentCoolAt), sum: kW(B.sumOfPeaksCool) })) : null,
      B ? el('p', { 'data-eul-day-line': '' }, t('eul.day.line', { day: hr.day.day + ' ' + t('eul.mon.' + hr.day.month), max: hr.day.max.toFixed(1), peak: kW(B.dayCoincident), hour: B.dayHour >= 0 ? String(B.dayHour).padStart(2, '0') + ':00' : '' })) : null,
      B && (B.dehumKWh > 0 || B.humKWh > 0) ? el('p', { 'data-eul-latent-line': '' }, t('eul.rep.building-latent', { dehum: W0(B.dehumKWh), hum: W0(B.humKWh), peak: kW(B.peakDehum) })) : null,
      hr && hr.assumed.includes('no-humidity-data') ? el('p', { className: 'eul-note' }, t('eul.assumed.no-humidity-data')) : null,
      el('div', { className: 'eul-btns' },
        el('button', { type: 'button', className: 'btn-line', 'data-eul-csv': '', onclick: () => api.csv() }, t('eul.btn.csv')),
        el('button', { type: 'button', className: 'btn-line', 'data-eul-report': '', onclick: () => api.report() }, t('eul.btn.report')),
        el('button', { type: 'button', className: 'btn-line', 'data-eul-save': '', disabled: S.stale || S.busy, onclick: () => api.save() }, t('eul.btn.save'))),
      el('p', { className: 'eul-note' }, t('eul.save.note')),
      roomBlock());
  }

  function roomBlock() {
    const b = S.building, r = b?.rooms.find((x) => x.guid === S.room);
    if (!r) return el('p', { className: 'eul-note', 'data-eul-noroom': '' }, t('eul.room.pick'));
    const res = S.result, a = res.heating.ok ? res.heating.result.rooms.find((x) => x.id === r.id) : null, c = res.hourly ? res.hourly.rooms.find((x) => x.id === r.id) : null;
    const own = S.settings.rooms[r.guid] || {}, D = S.settings.defaults, out = [el('div', { className: 'eul-h', 'data-eul-room-name': '' }, r.name)];
    if (a && a.heated) {
      out.push(el('div', { className: 'eul-scroll' }, el('table', { className: 'eul-table', 'data-eul-heat-parts': '' },
        el('thead', {}, el('tr', {}, el('th', {}, t('eul.col.part')), el('th', {}, t('eul.col.to')), el('th', { className: 'n' }, t('eul.col.area')), el('th', { className: 'n' }, t('eul.col.u')), el('th', { className: 'n' }, t('eul.col.loss-w')))),
        el('tbody', {}, ...a.rows.map((x) => el('tr', {}, el('td', {}, x.name || t('eul.kind.' + (x.kind || 'other'))), el('td', {}, t('eul.exp.' + x.exposure)), el('td', { className: 'n' }, x.area.toFixed(2)), el('td', { className: 'n' }, x.u.toFixed(3)), el('td', { className: 'n' }, W0(x.phi)))),
          el('tr', {}, el('td', { colspan: '4' }, t('eul.row.vent', { q: a.vent.qOut.toFixed(1) })), el('td', { className: 'n' }, W0(a.phiV))),
          a.phiHu ? el('tr', {}, el('td', { colspan: '4' }, t('eul.row.hu')), el('td', { className: 'n' }, W0(a.phiHu))) : null,
          el('tr', {}, el('th', { colspan: '4' }, t('eul.row.heat-total')), el('th', { className: 'n', 'data-eul-room-heat': '' }, W0(a.total)))))));
      if (a.tall) out.push(el('p', { className: 'eul-note' }, t('eul.assumed.tall-rooms')));
    }
    if (c && c.conditioned && c.atPeak) {
      const p = c.atPeak;
      out.push(el('table', { className: 'eul-table', 'data-eul-peak-parts': '' },
        el('thead', {}, el('tr', {}, el('th', {}, t('eul.col.at-peak', { at: stampText(t, c.peakCoolAt) })), el('th', { className: 'n' }, t('eul.col.w')))),
        el('tbody', {}, ...[['glazing', p.glazing], ['internal', p.internal], ['air', p.air], ['envelope', p.envelope], ['fabric', p.fabric]].map(([k, v]) => el('tr', { 'data-eul-peak': k }, el('td', {}, t('eul.peak.' + k)), el('td', { className: 'n' }, W0(v)))),
          el('tr', {}, el('th', {}, t('eul.peak.total')), el('th', { className: 'n', 'data-eul-room-cool': '' }, W0(c.peakCool))))));
      out.push(el('p', { className: 'eul-note' }, t('eul.peak.note', { out: p.tOut.toFixed(1), op: p.tOp.toFixed(1) }) + ' ' + t('eul.day.room', { peak: kW(c.day.peak), hour: c.day.hour >= 0 ? String(c.day.hour).padStart(2, '0') + ':00' : '' })));
      if (c.latent) out.push(el('p', { 'data-eul-room-latent': '' }, t('eul.rep.room-latent', { dehum: W0(c.latent.dehumKWh), hum: W0(c.latent.humKWh), peak: W0(c.latent.peakDehum) })));
      out.push(el('div', { className: 'eul-btns' }, el('button', { type: 'button', className: 'btn-line', 'data-eul-blind-try': '', disabled: S.busy || S.stale, onclick: () => api.tryBlind() }, c.blind === 'closed' ? t('eul.blind.try.open') : t('eul.blind.try.closed'))));
      const bt = S.blindTry && S.blindTry.guid === r.guid ? S.blindTry : null;
      if (bt) out.push(el('p', { 'data-eul-blind-result': '' }, t(bt.to === 'closed' ? 'eul.blind.result.closed' : 'eul.blind.result.open', { factor: roomInputs(S.settings, r.guid).blindFactor, glazing: W0(bt.glazing), baseGlazing: W0(bt.baseGlazing), peak: kW(bt.peak), base: kW(bt.base), at: stampText(t, bt.at) })));
    }
    out.push(el('div', { className: 'eul-h' }, t('eul.room.own')), el('p', { className: 'eul-note' }, t('eul.room.own.note')),
      el('div', { className: 'eul-grid' }, ...ROOM_OWN.map((k) => field(t('eul.in.' + k), inputControl(k, own[k] ?? (CHOICE[k] || YESNO.has(k) ? '' : null), (v) => api.setRoom(r.guid, k, v), { 'data-eul-own': k }, CHOICE[k] ? t('eul.' + k + '.' + D[k]) + ' ' + t('eul.room.same') : YESNO.has(k) ? (D[k] ? t('eul.yes') : t('eul.no')) + ' ' + t('eul.room.same') : String(D[k]))))));
    return el('div', { 'data-eul-room': r.guid }, ...out);
  }

  // a redraw is put off to the next turn: the box that was just changed is still losing focus, and must not be removed under the browser
  let drawQueued = false;
  function draw() { if (drawQueued || !alive) return; drawQueued = true; setTimeout(() => { drawQueued = false; drawNow(); }, 0); }
  function drawNow() {
    if (!alive) return;
    const act = document.activeElement, keep = act && root.contains(act) ? ['data-eul-p', 'data-eul-in', 'data-eul-own', 'data-eul-climate'].map((a) => (act.hasAttribute(a) ? '[' + a + '="' + act.getAttribute(a) + '"]' : null)).find(Boolean) : null;
    const scroll = root.parentElement ? root.parentElement.scrollTop : 0;
    root.replaceChildren(...[
      el('p', { className: 'eul-note', 'data-eul-notice': '' }, t('eul.notice')),
      !host.hasModel() ? el('p', { className: 'eul-stale', 'data-eul-nomodel': '' }, t('eul.err.no-model')) : null,
      countryBlock(), climateBlock(), inputsBlock(),
      el('div', { className: 'eul-btns' }, el('button', { type: 'button', className: 'btn-plot', 'data-eul-run': '', disabled: S.busy, onclick: () => api.run() }, S.busy ? t('eul.btn.running') : S.result ? t('eul.btn.rerun') : t('eul.btn.run'))),
      S.said ? el('p', { className: 'eul-note', 'data-eul-said': '', role: 'status', style: S.bad ? 'color:#b91c1c' : '' }, S.said) : null,
      flagsBlock(), resultsBlock()].filter(Boolean));
    if (root.parentElement) root.parentElement.scrollTop = scroll;
    if (keep) { const again = root.querySelector(keep); if (again) again.focus({ preventScroll: true }); }
  }
  drawNow();
  load();
  return api;
}
