/* SPDX-License-Identifier: Apache-2.0 */
/**
 * report.js — the room schedule as CSV and the printable report of the European loads add-on (0.12 SU.1979). Host-free: text in, text out.
 * Every word comes through t(); every name from the model is escaped. The report names the methods with their editions, the country, each
 * parameter with where its value came from, the weather file and its station, and everything the calculation assumed.
 *
 *   ctx = { t, building, settings, result (run.js calc), weatherName, when, stale }
 *   reportCsv(ctx) → text (CRLF, formula-looking cells quoted)   ·   reportHtml(ctx) → a whole HTML page (no script)
 *   kW(w), W0(w), stampText(t, at)   the number formats: a design load in kW (two decimals), a part in whole W, energy in whole kWh
 *   WORDS  the language keys built at run time (so the test can check that each exists)
 */
import { METHOD, PARAMS, COUNTRIES, resolve } from './profiles.js';
import { ROOM_DEFAULTS, roomInputs } from './run.js';

const ASSUMED = ['one-zone', 'ground-13370', 'perimeter-square', 'thetaE-file', 'thetaEm-file', 'tall-rooms', 'no-north', 'zone-per-room', 'adjacent-same', 'no-shading', 'year-of-file', 'ground-slab', 'no-humidity-data'];
const STATES = ['missing', 'yours', 'profile', 'start', 'changed'];
const INPUT_KEYS = Object.keys(ROOM_DEFAULTS);
export const WORDS = Object.freeze([...ASSUMED.map((k) => 'eul.assumed.' + k), ...STATES.map((k) => 'eul.state.' + k), ...INPUT_KEYS.map((k) => 'eul.in.' + k), ...Array.from({ length: 12 }, (_, i) => 'eul.mon.' + (i + 1)),
  ...['vent', 'trans', 'ground', 'room', 'site', 'tau', 'gfit'].map((k) => 'eul.group.' + k), ...['clay', 'sand', 'rock'].map((k) => 'eul.soil.' + k), ...['none', 'auto', 'closed'].map((k) => 'eul.blind.' + k), ...['all', 'weekdays'].map((k) => 'eul.days.' + k),
  ...['wall', 'roof', 'floor', 'window', 'door', 'other'].map((k) => 'eul.kind.' + k), ...['outside', 'ground', 'adjacent'].map((k) => 'eul.exp.' + k), ...['typed', 'model', 'square'].map((k) => 'eul.perimeter.' + k), 'eul.need.thetaE', 'eul.need.thetaEm']);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const kW = (w) => (Number.isFinite(w) ? (w / 1000).toFixed(2) : '');
export const W0 = (w) => (Number.isFinite(w) ? String(Math.round(w)) : '');
const n1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : '');
const two = (h) => String(h).padStart(2, '0');
export const stampText = (t, at) => (at ? at.day + ' ' + t('eul.mon.' + at.month) + ' ' + two(at.from) + ':00–' + two(at.to % 24) + ':00' : '');
const hourText = (h) => (h >= 0 ? two(h) + ':00–' + two((h + 1) % 24) + ':00' : '');
const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?([eE][+-]?\d+)?$/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

function rowsOf(ctx) {
  const { building, settings, result } = ctx, h = result.heating.ok ? result.heating.result : null, hr = result.hourly;
  return building.rooms.map((r) => {
    const I = roomInputs(settings, r.guid), a = h ? h.rooms.find((x) => x.id === r.id) : null, b = hr ? hr.rooms.find((x) => x.id === r.id) : null;
    return { r, I, a: a && a.heated ? a : null, b: b && b.conditioned ? b : null };
  });
}

export function reportCsv(ctx) {
  const { t, result } = ctx, hr = result.hourly, h = result.heating.ok ? result.heating.result : null;
  const head = [t('eul.col.room'), t('eul.col.area'), t('eul.col.setH'), t('eul.col.heat-kw'), t('eul.col.heat-wm2'), t('eul.col.trans-w'), t('eul.col.vent-w'), t('eul.col.hu-w'), t('eul.col.cool-kw'), t('eul.col.cool-wm2'), t('eul.col.cool-at'),
    t('eul.col.day-kw'), t('eul.col.day-at'), t('eul.col.latent-kw'), t('eul.col.heat-kwh'), t('eul.col.cool-kwh'), t('eul.col.dehum-kwh'), t('eul.col.hum-kwh'), t('eul.col.guid')];
  const lines = [head];
  for (const { r, I, a, b } of rowsOf(ctx)) lines.push([r.name, r.area.toFixed(2), I.heated ? I.thetaH : t('eul.unheated'), a ? kW(a.total) : '', a ? n1(a.specific) : '', a ? W0(a.phiT) : '', a ? W0(a.phiV) : '', a ? W0(a.phiHu) : '',
    b ? kW(b.peakCool) : '', b && r.area > 0 ? n1(b.peakCool / r.area) : '', b ? stampText(t, b.peakCoolAt) : '', b ? kW(b.day.peak) : '', b ? hourText(b.day.hour) : '', b && b.latent ? kW(b.latent.peakDehum) : '',
    b ? W0(b.heatKWh) : '', b ? W0(b.coolKWh) : '', b && b.latent ? W0(b.latent.dehumKWh) : '', b && b.latent ? W0(b.latent.humKWh) : '', r.guid]);
  const B = hr ? hr.building : null;
  lines.push([t('eul.row.building'), (h ? h.building.area : B ? B.area : 0).toFixed(2), '', h ? kW(h.building.total) : '', h ? n1(h.building.specific) : '', h ? W0(h.building.phiT) : '', h ? W0(h.building.phiV) : '', h ? W0(h.building.phiHu) : '',
    B ? kW(B.coincidentCool) : '', B && B.area > 0 ? n1(B.coincidentCool / B.area) : '', B ? stampText(t, B.coincidentCoolAt) : '', B ? kW(B.dayCoincident) : '', B ? hourText(B.dayHour) : '', B ? kW(B.peakDehum) : '',
    B ? W0(B.heatKWh) : '', B ? W0(B.coolKWh) : '', B ? W0(B.dehumKWh) : '', B ? W0(B.humKWh) : '', '']);
  lines.push([]);
  for (const [k, v] of factsOf(ctx)) lines.push([k, v]);
  return lines.map((l) => l.map(cell).join(',')).join('\r\n') + '\r\n';
}

/** The assumptions as [label, value] pairs: methods, country, parameters, weather, what was assumed. */
function factsOf(ctx) {
  const { t, settings, result, weatherName, when, stale } = ctx, out = [];
  out.push([t('eul.rep.when'), when + (stale ? ' — ' + t('eul.stale') : '')]);
  out.push([t('eul.rep.method-heat'), METHOD.heating], [t('eul.rep.method-hourly'), METHOD.hourly], [t('eul.rep.method-ground'), METHOD.ground]);
  out.push([t('eul.rep.country'), settings.country && COUNTRIES.includes(settings.country) ? t('eul.c.' + settings.country) : t('eul.country.none')], [t('eul.rep.profile'), t('eul.profile.none')]);
  for (const row of resolve(settings.typed).rows) { if (row.state === 'missing' && row.basis === 'optional') continue; out.push([t('eul.p.' + row.id) + (row.unit ? ' [' + row.unit + ']' : ''), (row.value === null ? '' : String(row.value)) + ' — ' + t('eul.state.' + row.state)]); }
  const w = result.weather;
  if (w) {
    out.push([t('eul.rep.weather'), weatherName || ''], [t('eul.rep.station'), [w.name, w.region, w.country].filter(Boolean).join(', ') + (w.wmo ? ' (' + w.wmo + ')' : '')], [t('eul.rep.position'), n1(w.lat) + '°, ' + n1(w.lon) + '°, ' + W0(w.elev) + ' m'],
      [t('eul.rep.period'), w.period], [t('eul.rep.source'), w.source], [t('eul.rep.file-winter'), n1(w.design.winter996) + ' °C'], [t('eul.rep.file-summer'), n1(w.design.summer004) + ' °C'], [t('eul.rep.file-mean'), n1(w.design.mean) + ' °C']);
  } else out.push([t('eul.rep.weather'), t('eul.weather.none')]);
  const hg = result.heating;
  if (hg.ok) {
    out.push([t('eul.rep.thetaE'), n1(hg.thetaE.theta) + ' °C — ' + (hg.thetaE.fromFile ? t('eul.from.file') : t('eul.from.typed'))], [t('eul.rep.thetaEm'), n1(hg.thetaE.mean) + ' °C']);
    if (hg.ground) out.push([t('eul.rep.ground'), t('eul.soil.' + hg.ground.soil) + '; ' + n1(hg.ground.area) + ' m², ' + n1(hg.ground.perimeter) + ' m (' + t('eul.perimeter.' + hg.ground.how) + '); B′ ' + hg.ground.B.toFixed(2) + ' m']);
  }
  if (result.hourly) out.push([t('eul.rep.day'), result.hourly.day.day + ' ' + t('eul.mon.' + result.hourly.day.month) + ', ' + n1(result.hourly.day.max) + ' °C — ' + (result.hourly.day.typed ? t('eul.from.typed') : t('eul.from.file'))]);
  for (const k of INPUT_KEYS) { const v = settings.defaults[k]; out.push([t('eul.in.' + k), k === 'blind' ? t('eul.blind.' + v) : k === 'days' ? t('eul.days.' + v) : String(v)]); }
  const own = Object.keys(settings.rooms).length;
  if (own) out.push([t('eul.rep.own'), String(own)]);
  for (const a of new Set([...(hg.ok ? hg.assumed : []), ...(result.hourly ? result.hourly.assumed : [])])) out.push([t('eul.rep.assumed'), t('eul.assumed.' + a)]);
  return out;
}

export function reportHtml(ctx) {
  const { t, building, result, stale } = ctx, hr = result.hourly, hg = result.heating, h = hg.ok ? hg.result : null, rows = rowsOf(ctx), B = hr ? hr.building : null;
  const th = (...c) => '<tr>' + c.map((x) => '<th>' + esc(x) + '</th>').join('') + '</tr>';
  const td = (...c) => '<tr>' + c.map((x, i) => '<td' + (i ? ' class="n"' : '') + '>' + esc(x) + '</td>').join('') + '</tr>';
  const out = ['<!doctype html><html><head><meta charset="utf-8"><title>' + esc(t('eul.rep.title')) + '</title><style>',
    'body{font:13px/1.45 system-ui,sans-serif;color:#111;margin:24px;max-width:1100px}h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:22px 0 6px;border-bottom:1px solid #999;padding-bottom:2px}h3{font-size:13px;margin:14px 0 4px}',
    'table{border-collapse:collapse;width:100%;margin:4px 0 10px}th,td{border:1px solid #bbb;padding:3px 6px;text-align:left;vertical-align:top}th{background:#eee}td.n{text-align:right;white-space:nowrap}.note{border:1px solid #999;padding:8px 10px;margin:10px 0}.stale{border:2px solid #b00;padding:8px 10px;margin:10px 0;font-weight:600}',
    '@media print{body{margin:10mm}h2{break-after:avoid}table{break-inside:auto}tr{break-inside:avoid}}',
    '</style></head><body>'];
  out.push('<h1>' + esc(t('eul.rep.title')) + '</h1><p>' + esc(building.name || '') + '</p>');
  if (stale) out.push('<p class="stale">' + esc(t('eul.stale')) + '</p>');
  out.push('<p class="note">' + esc(t('eul.notice')) + '</p>');
  // the schedule
  out.push('<h2>' + esc(t('eul.rep.schedule')) + '</h2><table>' + th(t('eul.col.room'), t('eul.col.area'), t('eul.col.heat-kw'), t('eul.col.heat-wm2'), t('eul.col.cool-kw'), t('eul.col.cool-wm2'), t('eul.col.cool-at'), t('eul.col.day-kw'), t('eul.col.heat-kwh'), t('eul.col.cool-kwh')));
  for (const { r, I, a, b } of rows) out.push(td(r.name + (I.heated ? '' : ' (' + t('eul.unheated') + ')'), r.area.toFixed(1), a ? kW(a.total) : '', a ? n1(a.specific) : '', b ? kW(b.peakCool) : '', b && r.area > 0 ? n1(b.peakCool / r.area) : '', b ? stampText(t, b.peakCoolAt) : '', b ? kW(b.day.peak) : '', b ? W0(b.heatKWh) : '', b ? W0(b.coolKWh) : ''));
  out.push(td(t('eul.row.building'), (h ? h.building.area : B ? B.area : 0).toFixed(1), h ? kW(h.building.total) : '', h ? n1(h.building.specific) : '', B ? kW(B.coincidentCool) : '', B && B.area > 0 ? n1(B.coincidentCool / B.area) : '', B ? stampText(t, B.coincidentCoolAt) : '', B ? kW(B.dayCoincident) : '', B ? W0(B.heatKWh) : '', B ? W0(B.coolKWh) : '') + '</table>');
  out.push('<p>' + esc(t('eul.rep.units')) + '</p>');
  if (!hg.ok) out.push('<p class="note">' + esc(t('eul.heat.blocked')) + ' ' + esc([...hg.missing.map((k) => t('eul.p.' + k)), ...hg.need.map((k) => t('eul.need.' + k))].join('; ')) + '</p>');
  if (h) out.push('<p>' + esc(t('eul.rep.building-heat', { total: kW(h.building.total), sum: kW(h.building.sumRooms) })) + '</p>');
  if (B) out.push('<p>' + esc(t('eul.rep.building-cool', { peak: kW(B.coincidentCool), at: stampText(t, B.coincidentCoolAt), sum: kW(B.sumOfPeaksCool) })) + '</p>');
  if (B && (B.dehumKWh > 0 || B.humKWh > 0)) out.push('<p>' + esc(t('eul.rep.building-latent', { dehum: W0(B.dehumKWh), hum: W0(B.humKWh), peak: kW(B.peakDehum) })) + '</p>');
  // each room
  out.push('<h2>' + esc(t('eul.rep.rooms')) + '</h2>');
  for (const { r, a, b } of rows) {
    if (!a && !b) continue;
    out.push('<h3>' + esc(r.name) + '</h3>');
    if (a) {
      out.push('<table>' + th(t('eul.col.part'), t('eul.col.to'), t('eul.col.area'), t('eul.col.u'), t('eul.col.u-used'), t('eul.col.loss-w')));
      for (const x of a.rows) out.push(td(x.name || t('eul.kind.' + (x.kind || 'other')), t('eul.exp.' + x.exposure), x.area.toFixed(2), x.u.toFixed(3), x.uUsed.toFixed(3), W0(x.phi)));
      out.push(td(t('eul.row.vent', { q: n1(a.vent.qOut) }), '', '', '', '', W0(a.phiV)), td(t('eul.row.hu'), '', '', '', '', W0(a.phiHu)), td(t('eul.row.heat-total'), '', '', '', '', W0(a.total)) + '</table>');
    }
    if (b && b.atPeak) {
      const p = b.atPeak;
      out.push('<table>' + th(t('eul.col.at-peak', { at: stampText(t, b.peakCoolAt) }), t('eul.col.w')) + td(t('eul.peak.glazing'), W0(p.glazing)) + td(t('eul.peak.internal'), W0(p.internal)) + td(t('eul.peak.air'), W0(p.air)) + td(t('eul.peak.envelope'), W0(p.envelope)) + td(t('eul.peak.fabric'), W0(p.fabric)) + td(t('eul.peak.total'), W0(b.peakCool)) + '</table>');
      if (b.latent) out.push('<p>' + esc(t('eul.rep.room-latent', { dehum: W0(b.latent.dehumKWh), hum: W0(b.latent.humKWh), peak: W0(b.latent.peakDehum) })) + '</p>');
    }
  }
  // months
  if (B) {
    out.push('<h2>' + esc(t('eul.rep.months')) + '</h2><table>' + th(t('eul.col.month'), t('eul.col.heat-kwh'), t('eul.col.cool-kwh')));
    for (let m = 0; m < 12; m++) out.push(td(t('eul.mon.' + (m + 1)), W0(B.monthlyHeat[m]), W0(B.monthlyCool[m])));
    out.push(td(t('eul.row.year'), W0(B.heatKWh), W0(B.coolKWh)) + '</table>');
  }
  out.push('<h2>' + esc(t('eul.rep.basis')) + '</h2><table>');
  for (const [k, v] of factsOf(ctx)) out.push(td(k, v).replace(' class="n"', ''));
  out.push('</table><p>' + esc(t('eul.rep.copyright')) + '</p></body></html>');
  return out.join('\n');
}
