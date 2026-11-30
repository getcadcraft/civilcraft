/* SPDX-License-Identifier: Apache-2.0 */
/**
 * live-ui.js — the "Live data" fold of the WaterWorks tab (0.12 WN.14): sensor and SCADA readings against the model, change finding, night flow per zone and leak
 * location. The numbers are the engine's (lib/readings.js, anomaly.js, leaks.js, live.js); this file reads, shows and polls.
 *
 * Sources: pasted text, a file (re-read at every poll; where the browser allows it through a file handle, so a file that a logger keeps rewriting is read fresh), or a
 * web address the person types (GET only, `cache: no-store`; whatever the address needs to allow is the address's own business: CORS or a same-site proxy).
 * Nothing from the project goes with the request and nothing is sent anywhere else.
 *
 * HOOK for another add-on that has a live feed (documented, nothing provides it today; the Digital twin add-on is a ModelCraft add-on and cannot share this page):
 *   window.ccWaterworks.live.feed(textOrRows)          a CSV text, or rows [{ time, tag, value, quality? }]; analysed at once
 *   window.dispatchEvent(new CustomEvent('ccwaterworks:readings', { detail: { text } }))     the same, by event
 *   window.ccTwin.onReadings(fn) is subscribed when it exists (fn receives the same text or rows).
 */
import { el, field, numInput, select, table, download } from './ui.js';

const fx = (v, d = 1) => (Number.isFinite(v) ? Number(v).toLocaleString('en-US', { maximumFractionDigits: d }) : '–');
const SETUP_EXAMPLE = '# tag = kind node-or-pipe [unit] [sigma=] [scale=] [offset=] [min=] [max=]\nPT101 = pressure 12 psi sigma=0.3\nFT1 = flow 9 gpm sigma=5\nLT2 = level 2 ft\n# a zone: the pipes where water enters it (-pipe = flow leaves)\nzone North inlets 9 110 night 2-4';

export function mountLive(ctx, root, helpers) {
  const { t, WN } = ctx;
  const { say, needNet, errWords, fold } = helpers;
  const U = () => ctx.units();
  const unit = { q: () => (U() === 'm' ? 'L/s' : 'gpm'), p: () => (U() === 'm' ? 'kPa' : 'psi') };   // i18n-ignore: unit symbols
  const note = (k, v) => el('p', { className: 'wn-note' }, t(k, v));
  const btn = (label, attr, fn, cls = 'btn-plot') => el('button', { type: 'button', className: cls, ...attr, onclick: fn }, label);
  const area = (rows, ph, value = '') => el('textarea', { rows, placeholder: ph || '' }, value);
  const clock = (e) => WN.fmtTime(e);

  const setupBox = area(8, '', SETUP_EXAMPLE), rulesBox = area(3, 'LINK 9 OPEN IF NODE 2 BELOW 110'), readBox = area(8, 'Time, PT101 (psi), FT1 (gpm)\n2026-03-02 00:00, 62.1, 812'); // i18n-ignore: sample text in the control rule format
  const src = select([['box', t('wn.live.src.box')], ['file', t('wn.live.src.file')], ['url', t('wn.live.src.url')]], 'box');
  const urlIn = el('input', { type: 'url', placeholder: 'https://', autocomplete: 'off' });
  const fileIn = el('input', { type: 'file', accept: '.csv,.txt,.tsv,text/csv,text/plain' });
  const every = numInput(60, { min: 5 }), step = select([['900', '15 min'], ['1800', '30 min'], ['3600', '1 h']], '3600'), base = numInput(0, { min: 0 });
  const nightFrom = numInput(2, { min: 0, max: 24 }), nightTo = numInput(4, { min: 0, max: 24 });
  const showChk = el('input', { type: 'checkbox', checked: true }), locChk = el('input', { type: 'checkbox', checked: true });
  const out = el('div'), liveSay = el('p', { className: 'wn-note', role: 'status' });
  let last = null, lastText = null, handle = null, file = null, timer = null, runId = 0, markers = [], stopLoc = false, regd = false;

  // ---- the leak candidates on the drawing (the host's overlay list; removed itself when this panel is gone)
  const overlay = (c2d, v) => {
    if (!root.isConnected) { unreg(); return; }
    if (!showChk.checked || !markers.length) return;
    const C = v.colors || {};
    c2d.save(); c2d.font = '12px sans-serif'; c2d.lineWidth = 2.5;
    markers.slice().reverse().forEach((m) => {
      const p = v.toScreen(m.x, m.y), top = m.rank === 1, col = top ? '#c0392b' : m.rank <= 3 ? '#d98a00' : (C.blue || '#2c6fbb'), r = top ? 20 : 15;
      c2d.strokeStyle = col; c2d.fillStyle = col; c2d.globalAlpha = 0.18; c2d.beginPath(); c2d.arc(p.x, p.y, r, 0, 6.2832); c2d.fill();
      c2d.globalAlpha = 1; c2d.beginPath(); c2d.arc(p.x, p.y, r, 0, 6.2832); c2d.stroke();
      c2d.fillStyle = col; c2d.fillText(String(m.rank) + ' · ' + m.id + (m.amplitude > 0 ? ' · ' + fx(m.amplitude, 0) + ' ' + unit.q() : ''), p.x + r + 4, p.y + 4);
    });
    c2d.restore();
  };
  const reg = () => { const l = window.civilcraft?.gis?.reg?.overlay; if (l && !regd) { l.push(overlay); regd = true; } };
  const unreg = () => { const l = window.civilcraft?.gis?.reg?.overlay; if (l) { const i = l.indexOf(overlay); if (i >= 0) l.splice(i, 1); } regd = false; stopLive(); };
  const redraw = () => { try { window.civilcraft?.view?.invalidate(); } catch { /* the drawing may not be up yet */ } };
  const setMarkers = (rows) => { markers = rows || []; if (markers.length) reg(); redraw(); };
  showChk.addEventListener('change', redraw);

  // ---- reading the source
  const rowsToCsv = (rows) => WN.toCsv(['time', 'tag', 'value', 'quality'], rows.map((r) => [r.time, r.tag, r.value, r.quality ?? '']));
  async function getText() {
    const mode = src.value;
    if (mode === 'box') return readBox.value;
    if (mode === 'file') {
      if (handle) return (await handle.getFile()).text();
      if (file) return file.text();
      throw Object.assign(new Error('nofile'), { code: 'nofile' });
    }
    const u = urlIn.value.trim();
    if (!/^https?:\/\//i.test(u)) throw Object.assign(new Error('badurl'), { code: 'badurl' });
    const r = await fetch(u, { cache: 'no-store', credentials: 'omit' });
    if (!r.ok) throw Object.assign(new Error('http ' + r.status), { code: 'http', status: r.status });
    return r.text();
  }
  const pickFile = async () => {
    if (window.showOpenFilePicker) {
      try { [handle] = await window.showOpenFilePicker({ types: [{ description: 'CSV', accept: { 'text/*': ['.csv', '.txt', '.tsv'] } }] }); file = null; src.value = 'file'; say(t('wn.live.filechosen', { name: handle.name })); } catch (e) { if (e && e.name !== 'AbortError') say(errWords(e)); }
    } else fileIn.click();
  };
  fileIn.addEventListener('change', () => { file = fileIn.files[0] || null; handle = null; if (file) { src.value = 'file'; say(t('wn.live.filechosen', { name: file.name })); } });
  const dropZone = el('div', { className: 'wn-note', style: 'border:1px dashed var(--line,#7a8796);padding:.4rem;border-radius:4px' }, t('wn.live.drop'));
  dropZone.addEventListener('dragover', (e) => e.preventDefault());
  dropZone.addEventListener('drop', async (e) => {
    e.preventDefault();
    const it = e.dataTransfer?.items?.[0];
    try { const h = it && it.getAsFileSystemHandle ? await it.getAsFileSystemHandle() : null; if (h && h.kind === 'file') { handle = h; file = null; } else { file = e.dataTransfer.files[0] || null; handle = null; } } catch { file = e.dataTransfer.files[0] || null; handle = null; }
    if (handle || file) { src.value = 'file'; say(t('wn.live.filechosen', { name: (handle || file).name })); }
  });

  // ---- one pass
  const opts = () => ({ step: Number(step.value) || 3600, baselineHours: Number(base.value) > 0 ? Number(base.value) : undefined, rules: rulesBox.value, window: [Number(nightFrom.value), Number(nightTo.value)], locate: false });
  async function analyse(text) {
    const w = needNet(); if (!w) return null;
    const setup = WN.parseSetup(setupBox.value);
    if (!setup.tags.length) { say(t('wn.live.notags')); return null; }
    const id = ++runId;
    let res;
    try { say(t('wn.running')); res = WN.analyseLive(w, U(), text, setup, opts()); } catch (e) { say(errWords(e)); return null; }
    last = { res, leak: null, text };
    show(res, null);
    const ev = res.anomalies.confirmed[0];
    if (locChk.checked && ev) await locate(res, ev.since, id); else setMarkers([]);
    say(t('wn.done'));
    return res;
  }
  async function locate(res, from, id) {
    const w = ctx.model(), ids = res.compare.W.nodes.filter((n) => n.kind === 'junction').map((n) => n.id);
    const mu0 = new Map([...res.anomalies.sensors].filter(([, v]) => v.mu0 != null).map(([k, v]) => [k, v.mu0]));
    const rows = []; let probe, ssr0 = 0; stopLoc = false;
    for (let i = 0; i < ids.length && !stopLoc; i += 3) {
      if (id !== runId) return;
      const r = WN.locateLeak(w, U(), res.aligned, res.compare, { from, mu0, only: ids.slice(i, i + 3), probe, maxTimes: 12 });
      probe = r.probe; ssr0 = r.ssr0; rows.push(...r.rows);
      say(t('wn.progress.nodes', { done: Math.min(i + 3, ids.length), n: ids.length }));
      await new Promise((r2) => setTimeout(r2, 0));
    }
    if (id !== runId) return;
    const top = WN.rankLeakRows(rows, 5);
    last.leak = { rows, top, ssr0, from, probe };
    show(res, last.leak);
    setMarkers(top);
  }

  function show(res, leak) {
    const c = res.parsed.counts, A = res.aligned, kids = [];
    kids.push(el('p', {}, t('wn.live.summary', { n: c.read, good: c.good, tags: res.parsed.series.size, from: clock(res.parsed.span.from), to: clock(res.parsed.span.to), step: A.step / 60 }) + (res.compare.pinned ? ' ' + t('wn.live.pinned') : '')));
    const issues = ['bad_value', 'quality_bad', 'quality_uncertain', 'out_of_range', 'stuck', 'duplicate', 'time_back', 'time_bad', 'short_row'].filter((k) => c[k]).map((k) => ({ cells: [t('wn.live.p.' + k), c[k]] }));
    if (res.parsed.unmapped.length) issues.push({ cells: [t('wn.live.p.unmapped'), res.parsed.unmapped.slice(0, 8).join(', ')] });
    if (res.parsed.missing.length) issues.push({ cls: 'bad', cells: [t('wn.live.p.missing'), res.parsed.missing.slice(0, 8).join(', ')] });
    if (A.gaps.length) issues.push({ cells: [t('wn.live.p.gaps'), A.gaps.slice(0, 4).map((g) => g.tag + ' ' + clock(A.start + g.from) + ' (' + g.bins + ')').join('; ')] });
    for (const p of res.problems.filter((x) => x.code === 'unit_unknown' || x.code === 'unknown_id' || x.code === 'unit_assumed' || x.code === 'bad_tag_line' || x.code === 'bad_zone').slice(0, 8)) issues.push({ cls: p.code === 'unit_assumed' ? '' : 'bad', cells: [t('wn.live.p.' + p.code), (p.tag || p.id || (p.line ? '#' + p.line : '')) + (p.unit ? ' ' + p.unit : '')] });
    if (issues.length) kids.push(table([t('wn.live.issue'), t('wn.live.n')], issues));
    // sensors
    const an = res.anomalies;
    kids.push(el('p', { className: 'wn-note' }, t('wn.live.sensors')));
    kids.push(table([t('wn.live.tag'), t('wn.live.kind'), t('wn.col.node'), t('wn.live.rmse'), t('wn.live.bias'), t('wn.live.alarms')],
      [...res.compare.sensors.values()].map((s) => ({ cls: an.sensors.get(s.tag)?.alarms.length ? 'bad' : '', cells: [s.tag, t('wn.live.k.' + s.kind), s.id, s.stats ? fx(s.stats.rmse, 2) : '–', s.stats ? fx(s.stats.bias, 2) : '–', an.sensors.get(s.tag) ? an.sensors.get(s.tag).alarms.length + '/' + an.sensors.get(s.tag).spikes.length : '–'] }))));
    kids.push(note('wn.live.thresholds', { k: an.params.k, h: an.params.h, z: an.params.spikeZ, m: an.params.minSensors }));
    // events
    const ev = an.events.slice(0, 12);
    kids.push(ev.length ? table([t('wn.live.when'), t('wn.live.since'), t('wn.live.who'), t('wn.live.state')], ev.map((e) => ({ cls: e.confirmed ? 'bad' : '', cells: [clock(A.start + e.t), clock(A.start + e.since), e.tags.join(', '), e.confirmed ? t('wn.live.confirmed') : t('wn.live.lone')] }))) : note('wn.live.noevents'));
    // night flow
    for (const z of res.zones) {
      kids.push(el('p', { className: 'wn-note' }, t('wn.live.zone', { id: z.zone, d: fx(z.demand, 0), u: unit.q() })));
      if (z.nights.length) kids.push(table([t('wn.live.night'), t('wn.live.mnf', { q: unit.q() }), t('wn.live.legit', { q: unit.q() }), t('wn.live.leak', { q: unit.q() }), t('wn.live.pm')], z.nights.map((n) => ({ cls: n.leak > n.unc ? 'bad' : '', cells: [clock(A.start + n.atT), fx(n.mnf, 1), fx(n.legit, 1), fx(n.leak, 1), fx(n.unc, 1)] }))));
      else kids.push(note('wn.live.nonights', { why: z.problems.map((p) => t('wn.live.p.' + p.code, { pipe: p.pipe ?? '' })).join(', ') }));
    }
    // leak
    if (leak) {
      kids.push(el('p', {}, t('wn.live.leakhead', { n: leak.top.length, from: clock(A.start + leak.from) })));
      kids.push(table([t('wn.live.rank'), t('wn.col.node'), t('wn.live.est', { q: unit.q() }), t('wn.live.expl')], leak.top.map((r) => ({ cells: [r.rank, r.name, fx(r.amplitude, 1), fx(100 * r.explained, 0) + ' %'] }))));
      kids.push(note('wn.live.leaknote'));
    } else if (an.confirmed.length) kids.push(note('wn.live.locating'));
    kids.push(el('div', { className: 'wn-row' },
      btn(t('wn.live.csv.res'), {}, () => download('wn-residuals.csv', residualsCsv(res)), 'btn-line'),
      btn(t('wn.live.csv.ev'), {}, () => download('wn-live-events.csv', WN.toCsv(['When', 'Since', 'Sensors', 'Confirmed'], an.events.map((e) => [clock(A.start + e.t), clock(A.start + e.since), e.tags.join(' '), e.confirmed ? 'yes' : 'no']))), 'btn-line'),
      btn(t('wn.live.csv.nf'), {}, () => download('wn-night-flow.csv', WN.toCsv(['Zone', 'Night', 'Minimum night flow', 'Model demand', 'Leak', 'Plus or minus'], res.zones.flatMap((z) => z.nights.map((n) => [z.zone, clock(A.start + n.atT), n.mnf, n.legit, n.leak, n.unc])))), 'btn-line'), // i18n-ignore: column headers of a CSV export that other programs read
      leak ? btn(t('wn.live.csv.leak'), {}, () => download('wn-leak-candidates.csv', WN.toCsv(['Rank', 'Node', 'Leak flow', 'Share of the change explained', 'Misfit'], WN.rankLeakRows(leak.rows, leak.rows.length).map((r) => [r.rank, r.id, r.amplitude, r.explained, r.ssr]))), 'btn-line') : null)); // i18n-ignore: column headers of a CSV export that other programs read
    out.replaceChildren(...kids.filter(Boolean));
  }
  const residualsCsv = (res) => WN.toCsv(['Time', 'Sensor', 'Reading', 'Model', 'Reading minus model'], [...res.compare.sensors.values()].flatMap((s) => s.t.map((tt, i) => (s.obs[i] == null ? null : [clock(res.aligned.start + tt), s.tag, s.obs[i], s.model[i], s.resid[i]])).filter(Boolean))); // i18n-ignore: column headers of a CSV export that other programs read

  // ---- once, and live
  const once = async () => { try { return await analyse(await getText()); } catch (e) { say(errWords(e)); return null; } };
  function stopLive() { if (timer) clearTimeout(timer); timer = null; stopLoc = true; liveBtn.textContent = t('wn.live.start'); liveSay.textContent = ''; }
  async function tick() {
    if (!root.isConnected) return stopLive();
    try {
      const text = await getText(), same = text === lastText; lastText = text;
      liveSay.textContent = t(same ? 'wn.live.same' : 'wn.live.changed', { at: new Date().toLocaleTimeString() });
      if (!same) await analyse(text);
    } catch (e) { liveSay.textContent = errWords(e); }
    if (timer !== null) timer = setTimeout(tick, Math.max(5, Number(every.value) || 60) * 1000);
  }
  const liveBtn = btn(t('wn.live.start'), { 'data-wn-live-toggle': '' }, () => {
    if (timer) return stopLive();
    if (!needNet()) return;
    lastText = null; timer = setTimeout(tick, 0); liveBtn.textContent = t('wn.live.stop');
  }, 'btn-line');

  // ---- the hook
  const feed = (x) => { const text = Array.isArray(x) ? rowsToCsv(x) : String(x ?? ''); src.value = 'box'; readBox.value = text.length < 200000 ? text : ''; lastText = text; return analyse(text); };
  const onEvent = (e) => { if (!root.isConnected) { window.removeEventListener('ccwaterworks:readings', onEvent); return; } const d = e.detail || {}; feed(d.rows || d.text); };
  window.addEventListener('ccwaterworks:readings', onEvent);
  try { if (window.ccTwin && typeof window.ccTwin.onReadings === 'function') window.ccTwin.onReadings((x) => { if (root.isConnected) feed(x); }); } catch { /* the feed is optional */ }

  const live = fold(t('wn.sec.live'), note('wn.live.help'), note('wn.live.privacy'),
    field(t('wn.live.setup'), setupBox), note('wn.live.setuphelp'), field(t('wn.live.rules'), rulesBox),
    field(t('wn.live.src'), src), field(t('wn.live.paste'), readBox),
    el('div', { className: 'wn-row' }, btn(t('wn.live.choose'), { 'data-wn-live-file': '' }, pickFile, 'btn-line'), fileIn), dropZone,
    field(t('wn.live.url'), urlIn), field(t('wn.live.every'), every),
    field(t('wn.live.step'), step), field(t('wn.live.base'), base), field(t('wn.live.nightfrom'), nightFrom), field(t('wn.live.nightto'), nightTo),
    el('label', {}, locChk, ' ' + t('wn.live.locate')), el('label', {}, showChk, ' ' + t('wn.live.show')),
    el('div', { className: 'wn-row' }, btn(t('wn.live.analyse'), { 'data-wn-live-run': '' }, once), liveBtn), liveSay, out);
  fileIn.hidden = true;
  root.append(live);
  return {
    analyse: once, feed, analyseText: analyse, stop: stopLive, get last() { return last; }, get markers() { return markers; },
    set: { setup: (s) => { setupBox.value = s; }, rules: (s) => { rulesBox.value = s; }, readings: (s) => { readBox.value = s; src.value = 'box'; }, url: (s) => { urlIn.value = s; src.value = 'url'; }, every: (v) => { every.value = v; }, baseline: (v) => { base.value = v; }, night: (a, b) => { nightFrom.value = a; nightTo.value = b; }, step: (v) => { step.value = String(v); } },
  };
}
