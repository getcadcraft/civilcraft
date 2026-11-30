/* SPDX-License-Identifier: Apache-2.0 */
/**
 * chart-panel.js — the "State machine" section of the Block diagram panel (0.12 EC.14.2): a table editor for a chart, a drawn picture of it,
 * a step-by-step simulation, and C code. Called by panel.js with `X`, the panel's own helpers. Text is set as text; every word is a
 * `blockdiagram.*` key. The first form edits in tables and draws the chart; dragging boxes and arrows on the picture is not built.
 */
import { statechart as S, codecheck as K } from '../sys/index.js';

const NS = 'http://www.w3.org/2000/svg';
const sv = (name, attrs = {}, text) => { const n = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); if (text !== undefined) n.textContent = text; return n; };

export const CHART_EXAMPLES = {
  light() {
    const st = (id, name, extra = {}) => ({ id, name, parent: null, initial: false, entry: '', during: '', exit: '', ...extra });
    return { ...S.newChart('light'), vars: [{ name: 'cars', type: 'int', init: 0, kind: 'input' }, { name: 'timer', type: 'int', init: 0, kind: 'data' }, { name: 'greens', type: 'int', init: 0, kind: 'data' }], events: ['reset'],
      states: [st('red', 'Red', { initial: true, entry: 'timer = 0;', during: 'timer += 1;' }), st('green', 'Green', { entry: 'timer = 0; greens += 1;', during: 'timer += 1;' }), st('yellow', 'Yellow', { entry: 'timer = 0;', during: 'timer += 1;' })],
      transitions: [{ id: 't1', from: 'red', to: 'green', event: '', guard: 'timer >= 3 && cars > 0', action: '' }, { id: 't2', from: 'green', to: 'yellow', event: '', guard: 'timer >= 4 || cars == 0', action: '' }, { id: 't3', from: 'yellow', to: 'red', event: '', guard: 'timer >= 1', action: '' }, { id: 't4', from: 'green', to: 'red', event: 'reset', guard: '', action: '' }, { id: 't5', from: 'yellow', to: 'red', event: 'reset', guard: '', action: '' }] };
  },
  washer() {
    const st = (id, name, parent = null, extra = {}) => ({ id, name, parent, initial: false, entry: '', during: '', exit: '', ...extra });
    return { ...S.newChart('washer'), vars: [{ name: 'temp', type: 'int', init: 0, kind: 'input' }, { name: 'count', type: 'int', init: 0, kind: 'data' }, { name: 'heat', type: 'bool', init: 0, kind: 'data' }], events: ['start', 'stop', 'fault'],
      states: [st('off', 'Off', null, { initial: true, entry: 'heat = false;' }), st('on', 'On', null, { entry: 'count = 0;', exit: 'heat = false;' }), st('idle', 'Idle', 'on', { initial: true }), st('heating', 'Heating', 'on', { entry: 'heat = true;' }), st('hold', 'Hold', 'on', { during: 'count += 1;' }), st('failed', 'Failed')],
      transitions: [{ id: 't1', from: 'off', to: 'on', event: 'start', guard: '', action: '' }, { id: 't2', from: 'on', to: 'off', event: 'stop', guard: '', action: '' }, { id: 't3', from: 'idle', to: 'heating', event: '', guard: 'temp < 50', action: '' }, { id: 't4', from: 'heating', to: 'hold', event: '', guard: 'temp >= 80', action: '' }, { id: 't5', from: 'hold', to: 'idle', event: '', guard: 'count >= 3', action: '' }, { id: 't6', from: 'on', to: 'failed', event: 'fault', guard: '', action: 'heat = false;' }, { id: 't7', from: 'failed', to: 'off', event: 'stop', guard: '', action: '' }] };
  },
};
export const CHART_EXAMPLE_IDS = Object.keys(CHART_EXAMPLES);

/** Lines `event; name=value, name=value` → steps. `-` or an empty event is none. A line `*50` repeats the previous line 50 more times. */
export function parseSteps(text, chart) {
  const steps = [], errors = [];
  String(text || '').split(/\r?\n/).forEach((raw, i) => {
    const l = raw.replace(/#.*$/, '').trim(); if (!l) return;
    const rep = /^\*\s*(\d{1,5})$/.exec(l); if (rep) { const prev = steps[steps.length - 1]; if (!prev) { errors.push({ line: i + 1, text: l }); return; } for (let k = 0; k < Number(rep[1]); k++) steps.push({ ...prev, inputs: { ...(prev.inputs || {}) } }); return; }
    const semi = l.includes(';') ? l.indexOf(';') : (l.includes('=') ? -1 : l.length);   // `name=value` alone is inputs with no event
    const ev = semi < 0 ? '' : l.slice(0, semi), rest = semi < 0 ? l : l.slice(semi + 1); const e = ev.trim(); const st = {};
    if (e && e !== '-') { if (!chart.events.includes(e)) { errors.push({ line: i + 1, text: l }); return; } st.event = e; }
    for (const part of rest.split(',').map((x) => x.trim()).filter(Boolean)) { const m = /^([A-Za-z_]\w*)\s*=\s*(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)$/.exec(part); if (!m || !chart.vars.some((v) => v.name === m[1] && v.kind === 'input')) { errors.push({ line: i + 1, text: l }); return; } (st.inputs = st.inputs || {})[m[1]] = Number(m[2]); }
    steps.push(st);
  });
  return { steps, errors };
}

export function chartSection(X) {
  const { el, t, btn, field, input, select, table, say, host, put, get, xBtn } = X;
  const note = (text, cls = '', tag = '') => { const n = X.note(text, cls); if (tag) n.setAttribute('data-bd-chart', tag); return n; };
  const stored = get('chart', null);
  let chart = (stored && S.fromJSON(stored).chart) || CHART_EXAMPLES.light();
  let stepsText = get('chart-steps', '-; cars=2\n*4\n-; cars=0\n*5\nreset; cars=0');
  let sim = null, gen = null, picked = null, stepIdx = 0, codeFindings = null;
  const save = () => { put('chart', S.toJSON(chart)); };
  const uid = (p, list) => { let i = list.length + 1; while (list.some((x) => x.id === p + i)) i++; return p + i; };
  const changed = () => { save(); sim = null; gen = null; codeFindings = null; X.redraw(); };
  const act = () => { const v = S.validate(chart); return v; };
  const nameOf = (id) => { const s = chart.states.find((x) => x.id === id); return s ? s.name : id; };
  const ptext = (p) => t('blockdiagram.chart.problem.' + p.code.replace('chart.', ''), { ...(p.vars || {}), names: (p.ids || []).map(nameOf).join(', ') });

    const text = (obj, key, extra = {}) => { const i = input({ value: obj[key] ?? '', ...extra }); i.onchange = () => { obj[key] = i.value; changed(); }; return i; };
  const sel = (obj, key, options, extra = {}) => { const s = select(extra, options); s.value = obj[key] ?? ''; s.onchange = () => { obj[key] = s.value === '' && key === 'parent' ? null : s.value; changed(); }; return s; };

  // Tables of eight columns do not fit the narrow panel, so each variable, state and transition is a small card of labeled fields.
  const lab = (key, node, wide = false) => field(t('blockdiagram.chart.col.' + key), node, wide);
  const card = (kind, i, head, body, remove) => el('div', { className: 'bd-sel', 'data-bd-chart-card': kind, 'data-bd-chart-index': String(i) }, el('div', { className: 'bd-sel-head' }, head, remove), body);
  function varsTable() {
    return el('div', {}, chart.vars.map((v, i) => card('var', i, el('span', {}, v.name || '…'), el('div', { className: 'bd-grid' }, lab('name', text(v, 'name', { 'data-bd-chart': 'var-name-' + i })), lab('init', text(v, 'init')),
      lab('type', sel(v, 'type', [['int', t('blockdiagram.chart.type.int')], ['real', t('blockdiagram.chart.type.real')], ['bool', t('blockdiagram.chart.type.bool')]])), lab('kind', sel(v, 'kind', [['input', t('blockdiagram.chart.kind.input')], ['data', t('blockdiagram.chart.kind.data')]])) ),
      xBtn('blockdiagram.chart.remove', () => { chart.vars.splice(i, 1); changed(); }))));
  }
  function statesTable() {
    const parents = [['', t('blockdiagram.chart.top')], ...chart.states.map((s) => [s.id, s.name])];
    return el('div', {}, chart.states.map((s, i) => {
      const ini = el('input', { type: 'checkbox', className: 'form-check-input', 'data-bd-chart': 'state-initial-' + i }); ini.checked = !!s.initial;
      ini.onchange = () => { for (const o of chart.states) if ((o.parent ?? null) === (s.parent ?? null)) o.initial = false; s.initial = ini.checked; changed(); };
      return card('state', i, el('span', {}, s.name || '…'), el('div', { className: 'bd-grid' }, lab('name', text(s, 'name', { 'data-bd-chart': 'state-name-' + i })), lab('parent', sel(s, 'parent', parents.filter(([id]) => id !== s.id))),
        field(t('blockdiagram.chart.col.initial'), ini), lab('entry', text(s, 'entry'), true), lab('during', text(s, 'during'), true), lab('exit', text(s, 'exit'), true)),
      xBtn('blockdiagram.chart.remove', () => { const id = s.id; chart.states.splice(i, 1); chart.states = chart.states.filter((x) => x.parent !== id); chart.transitions = chart.transitions.filter((x) => x.from !== id && x.to !== id); changed(); }));
    }));
  }
  function transTable() {
    const ids = chart.states.map((s) => [s.id, s.name]);
    return el('div', {}, chart.transitions.map((x, i) => card('transition', i, el('span', {}, nameOf(x.from) + ' > ' + nameOf(x.to)), el('div', { className: 'bd-grid' }, lab('from', sel(x, 'from', ids)), lab('to', sel(x, 'to', ids)),
      lab('event', sel(x, 'event', [['', t('blockdiagram.chart.anyStep')], ...chart.events.map((e) => [e, e])]), true), lab('guard', text(x, 'guard'), true), lab('action', text(x, 'action'), true)),
      xBtn('blockdiagram.chart.remove', () => { chart.transitions.splice(i, 1); changed(); }))));
  }
  function picture() {
    const v = act(); if (!v.ok) return note(t('blockdiagram.chart.fix'), 'bd-warn');
    const L = S.layout(chart); const svg = sv('svg', { viewBox: `0 0 ${Math.max(200, L.width + 30)} ${Math.max(80, L.height + 20)}`, width: Math.max(200, L.width + 30), height: Math.max(80, L.height + 20), class: 'bd-canvas', role: 'img', 'aria-label': t('blockdiagram.chart.picture'), 'data-bd-chart': 'picture' });
    const defs = sv('defs'), mk = sv('marker', { id: 'bd-ch-arrow', viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 6, markerHeight: 6, orient: 'auto' }); mk.append(sv('path', { d: 'M0,0 L8,4 L0,8 z', fill: 'currentColor' })); defs.append(mk); svg.append(defs);
    const activePath = sim && sim.ok ? new Set(chartPathIds(sim.trace[Math.min(stepIdx, sim.trace.length - 1)].leaf)) : new Set();
    for (const b of L.boxes) {
      svg.append(sv('rect', { x: b.x, y: b.y, width: b.w, height: b.h, rx: 6, fill: activePath.has(b.id) ? (b.leaf ? 'rgba(21,128,61,.25)' : 'rgba(21,128,61,.08)') : 'rgba(47,127,216,.08)', stroke: activePath.has(b.id) ? '#15803d' : '#2f7fd8', 'stroke-width': activePath.has(b.id) ? 2 : 1, 'data-bd-chart-state': b.id }));
      svg.append(sv('text', { x: b.x + 8, y: b.y + 15, 'font-size': 11, fill: 'currentColor', 'font-weight': 600 }, b.name));
    }
    for (const e of L.edges) {
      const d = e.pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ',' + p[1]).join(' ');
      svg.append(sv('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.2, 'marker-end': 'url(#bd-ch-arrow)', 'data-bd-chart-edge': e.id }));
      const tr = chart.transitions.find((x) => x.id === e.id); const lab = [tr.event, tr.guard ? '[' + tr.guard + ']' : ''].filter(Boolean).join(' ');
      if (lab) { const a = e.pts[0], b = e.pts[e.pts.length - 1]; svg.append(sv('text', { x: (a[0] + b[0]) / 2 + 3, y: (a[1] + b[1]) / 2 - 3, 'font-size': 9, fill: 'currentColor', style: 'paint-order:stroke;stroke:rgba(255,255,255,.9);stroke-width:3px' }, lab.length > 26 ? lab.slice(0, 25) + '…' : lab)); }
    }
    return el('div', { style: 'overflow:auto' }, svg);
  }
  const chartPathIds = (leaf) => { const out = []; let n = chart.states.find((s) => s.id === leaf); while (n) { out.push(n.id); n = n.parent ? chart.states.find((s) => s.id === n.parent) : null; } return out; };

  function simBox() {
    const ta = el('textarea', { className: 'form-control', rows: 5, 'data-bd-chart': 'steps', spellcheck: 'false' }); ta.value = stepsText; ta.onchange = () => { stepsText = ta.value; put('chart-steps', stepsText); };
    const kids = [note(t('blockdiagram.chart.steps.help')), field(t('blockdiagram.chart.steps'), ta, true), el('div', { className: 'bd-row' }, btn('blockdiagram.chart.run', () => runSim(), { 'data-bd-act': 'chart-run', primary: true }, 'bi-play-fill'))];
    if (sim) {
      if (!sim.ok) kids.push(table(sim.problems.map((p) => ({ cls: 'bd-err', cells: [t('blockdiagram.sev.error'), ptext(p)] }))));
      else {
        const names = chart.vars.map((v) => v.name);
        kids.push(note(t('blockdiagram.chart.visited', { n: new Set(sim.trace.map((x) => x.leaf)).size, total: chart.states.filter((s) => !chart.states.some((k) => k.parent === s.id)).length, fired: new Set(sim.trace.map((x) => x.fired).filter(Boolean)).size, transitions: chart.transitions.length }), '', 'visited'));
        const scrub = el('input', { type: 'range', min: 0, max: sim.trace.length - 1, value: stepIdx, className: 'form-range', 'data-bd-chart': 'scrub', 'aria-label': t('blockdiagram.chart.scrub') }); scrub.oninput = () => { stepIdx = Number(scrub.value); X.redraw(); };
        kids.push(scrub, el('div', { style: 'overflow:auto;max-height:16rem', 'data-bd-chart': 'trace' }, table(sim.trace.map((x) => ({ cls: x.step === stepIdx ? 'bd-sel-row' : '', cells: [String(x.step), x.event || '-', x.path, x.fired || '', ...names.map((n) => String(Number(x.vars[n] !== undefined ? x.vars[n] : '') ))] })), [t('blockdiagram.chart.col.step'), t('blockdiagram.chart.col.event'), t('blockdiagram.chart.col.state'), t('blockdiagram.chart.col.fired'), ...names])));
      }
    }
    return kids;
  }
  function runSim() {
    const p = parseSteps(stepsText, chart);
    if (p.errors.length) { say(t('blockdiagram.chart.stepsbad', { lines: p.errors.map((e) => e.line).join(', ') }), true); return null; }
    sim = S.simulate(chart, p.steps); stepIdx = 0; X.open('chart'); X.redraw(); say(sim.ok ? t('blockdiagram.chart.ran', { n: p.steps.length }) : t('blockdiagram.run.failed'), !sim.ok); return sim;
  }
  function codeBox() {
    const kids = [el('div', { className: 'bd-row' }, btn('blockdiagram.chart.code', () => makeCode(), { 'data-bd-act': 'chart-code', primary: true }, 'bi-code-slash'))];
    if (gen) {
      if (!gen.ok) kids.push(table(gen.problems.map((p) => ({ cls: 'bd-err', cells: [t('blockdiagram.sev.error'), ptext(p)] }))));
      else {
        kids.push(field(gen.name + '.c', el('textarea', { className: 'form-control', rows: 10, readonly: true, 'data-bd-out': 'chart-c' }, gen.source), true),
          el('div', { className: 'bd-row' }, btn('blockdiagram.code.saveC', () => { host.download(gen.name + '.c', gen.source, 'text/x-c'); say(t('blockdiagram.code.savedFile', { file: gen.name + '.c' })); }, { 'data-bd-act': 'chart-save-c' }, 'bi-download'), btn('blockdiagram.code.saveH', () => { host.download(gen.name + '.h', gen.header, 'text/x-c'); say(t('blockdiagram.code.savedFile', { file: gen.name + '.h' })); }, { 'data-bd-act': 'chart-save-h' }, 'bi-download'),
            btn('blockdiagram.chart.saveCheck', () => { const text = checkProgram(); if (!text) { say(t('blockdiagram.chart.stepsbad', { lines: '?' }), true); return; } host.download(gen.name + '_check.c', text, 'text/x-c'); say(t('blockdiagram.code.savedFile', { file: gen.name + '_check.c' })); }, { 'data-bd-act': 'chart-save-check' }, 'bi-download'),
            btn('blockdiagram.chart.saveJson', () => { host.download((chart.name || 'chart') + '.chart.json', S.toJSON(chart), 'application/json'); say(t('blockdiagram.code.savedFile', { file: (chart.name || 'chart') + '.chart.json' })); }, { 'data-bd-act': 'chart-save-json' }, 'bi-filetype-json')));
        if (codeFindings) kids.push(note(codeFindings.length ? t('blockdiagram.code.findings', { n: codeFindings.length }) : t('blockdiagram.code.clean'), codeFindings.length ? 'bd-warn' : '', 'chart-code-check'), ...(codeFindings.length ? [table(codeFindings.map((f) => ({ cells: [f.file + ':' + f.line, t('blockdiagram.code.find.' + f.rule, f.vars)] })))] : []));
        kids.push(note(t('blockdiagram.chart.limits')));
      }
    }
    return kids;
  }
  function makeCode() { gen = S.generateC(chart); codeFindings = gen.ok ? K.checkCode(gen.files).findings : null; X.open('chart'); X.redraw(); say(gen.ok ? t('blockdiagram.chart.coded', { file: gen.name + '.c' }) : t('blockdiagram.run.failed'), !gen.ok); return gen; }
  function checkProgram() {
    if (!gen || !gen.ok) return null; const p = parseSteps(stepsText, chart); if (p.errors.length) return null;
    const r = S.simulate(chart, p.steps); if (!r.ok) return null; return S.harness(gen, chart, { steps: p.steps, expected: r.trace });
  }
  const fileIn = el('input', { type: 'file', accept: '.json,application/json', hidden: true, 'data-bd': 'chart-open' });
  fileIn.onchange = async () => { const f = fileIn.files && fileIn.files[0]; fileIn.value = ''; if (!f) return; const r = S.fromJSON(await f.text()); if (!r.chart) { say(t('blockdiagram.chart.badfile'), true); return; } chart = r.chart; changed(); say(t('blockdiagram.chart.opened', { name: chart.name })); };
  const exSel = select({ 'data-bd': 'chart-example', 'aria-label': t('blockdiagram.chart.example') }, CHART_EXAMPLE_IDS.map((id) => [id, t('blockdiagram.chart.example.' + id)]));
  const addInputs = { state: input({ placeholder: t('blockdiagram.chart.add.state.ph'), 'data-bd': 'chart-new-state' }), variable: input({ placeholder: 'count', 'data-bd': 'chart-new-var' }), events: input({ 'data-bd': 'chart-events' }) };
  addInputs.events.value = chart.events.join(', '); addInputs.events.onchange = () => { chart.events = addInputs.events.value.split(/[\s,;]+/).filter(Boolean); changed(); };

  function render() {
    const v = act(); const errors = v.problems.filter((p) => p.severity === 'error').length;
    const body = [
      note(t('blockdiagram.chart.intro')),
      el('div', { className: 'bd-row' }, exSel, btn('blockdiagram.chart.loadExample', () => { chart = CHART_EXAMPLES[exSel.value](); changed(); }, { 'data-bd-act': 'chart-example' }, 'bi-box-arrow-in-down'), fileIn, btn('blockdiagram.chart.open', () => fileIn.click(), { 'data-bd-act': 'chart-open' }, 'bi-folder2-open')),
      el('h4', {}, t('blockdiagram.chart.picture')), picture(),
      el('h4', {}, t('blockdiagram.chart.states')), statesTable(),
      el('div', { className: 'bd-row' }, input_(addInputs.state), btn('blockdiagram.chart.add.state', () => { const nm = addInputs.state.value.trim(); if (!nm) return; const parentless = chart.states.filter((s) => !s.parent); chart.states.push({ id: uid('s', chart.states), name: nm.replace(/[^A-Za-z0-9_]/g, '_'), parent: null, initial: parentless.length === 0, entry: '', during: '', exit: '' }); addInputs.state.value = ''; changed(); }, { 'data-bd-act': 'chart-add-state' }, 'bi-plus-lg')),
      el('h4', {}, t('blockdiagram.chart.transitions')), transTable(),
      el('div', { className: 'bd-row' }, btn('blockdiagram.chart.add.transition', () => { if (chart.states.length < 1) return; chart.transitions.push({ id: uid('t', chart.transitions), from: chart.states[0].id, to: chart.states[chart.states.length - 1].id, event: '', guard: '', action: '' }); changed(); }, { 'data-bd-act': 'chart-add-transition' }, 'bi-plus-lg')),
      el('h4', {}, t('blockdiagram.chart.vars')), varsTable(),
      el('div', { className: 'bd-row' }, input_(addInputs.variable), btn('blockdiagram.chart.add.var', () => { const nm = addInputs.variable.value.trim(); if (!/^[A-Za-z_]\w*$/.test(nm)) return; chart.vars.push({ name: nm, type: 'int', init: 0, kind: 'data' }); addInputs.variable.value = ''; changed(); }, { 'data-bd-act': 'chart-add-var' }, 'bi-plus-lg')),
      field(t('blockdiagram.chart.events'), addInputs.events, true),
      v.problems.length ? el('div', { 'data-bd-chart': 'problems' }, table(v.problems.map((p) => ({ cls: p.severity === 'error' ? 'bd-err' : 'bd-warn', cells: [t('blockdiagram.sev.' + (p.severity === 'error' ? 'error' : 'warning')), ptext(p)] })))) : note(t('blockdiagram.chart.valid'), '', 'valid'),
      el('h4', {}, t('blockdiagram.chart.sim')), ...simBox(),
      el('h4', {}, t('blockdiagram.chart.codeTitle')), ...codeBox(),
    ];
    void errors;
    return body;
  }
  function input_(i) { return el('div', { className: 'bd-field', style: 'flex:1 1 8rem' }, i); }
  return {
    render, api: {
      chart: () => chart, setChart(c) { const r = typeof c === 'string' ? S.fromJSON(c) : { chart: c }; if (r.chart) { chart = r.chart; changed(); } return r; },
      steps: (txt) => { if (txt !== undefined) { stepsText = txt; put('chart-steps', stepsText); X.redraw(); } return stepsText; },
      parse: () => parseSteps(stepsText, chart), run: runSim, simResult: () => sim, code: makeCode, codeResult: () => gen, checkProgram, scrub(i) { stepIdx = i; X.redraw(); },
    },
  };
}
