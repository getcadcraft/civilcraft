/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.353 (0.14): looks and moods of the 3D view. Run: node bin/test-bimcraft.mjs --looks3d
 * looks3d.js: names clean to Shaded, mood presets in order, the sun for a place and hour, toon steps of a known colour, and the
 * look kept with a saved view (written into an IFC property row and read back). */
import path from 'node:path';

export async function looks3dMode({ APP }) {
  let good = 0, bad = 0;
  const ok = (c, m, d = '') => { if (c) good++; else { bad++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
  const L = await import(path.join(APP, 'looks3d.js'));
  const V = await import(path.join(APP, 'views-bim.js'));
  console.log('== Names and settings');
  ok(L.cleanLook('toon') === 'toon' && L.cleanLook('watercolour') === 'shaded' && L.cleanLook(null) === 'shaded' && L.cleanLook({}) === 'shaded', 'an unknown look is Shaded');
  ok(L.LOOKS3D.join() === 'shaded,wireframe,hidden,clay,toon,sketch,wash,water', 'the look list, in order');
  ok(L.cleanTime('abc') === 12 && L.cleanTime(-5) === 0 && L.cleanTime(99) === 24 && L.cleanTime('17.54') === 17.5, 'the hour is clamped, a bad one is noon');
  ok(L.cleanMood('dusk') === 'day' && L.moodOfTime(12) === 'day' && L.moodOfTime(17) === 'evening' && L.moodOfTime(23) === 'night' && L.moodOfTime(2) === 'night' && L.moodOfTime(6.5) === 'evening', 'the mood an hour belongs to');
  console.log('== The sun');
  const el = (h) => L.sunAt(h).elevation;
  ok(el(L.MOOD_TIME.day) > el(L.MOOD_TIME.evening) && el(L.MOOD_TIME.evening) > 0 && el(L.MOOD_TIME.night) <= 0, 'Day > Evening > 0 >= Night', [12, 17, 23].map(el).map((x) => x.toFixed(1)).join(' '));
  ok(Math.abs(el(12) - 42) < 1, 'noon at 48 N at the equinox is about 42 degrees', String(el(12)));
  ok(Math.abs(L.sunAt(12, { lat: 0, doy: 80 }).elevation - 90) < 3, 'at the equator the equinox sun is overhead');
  ok(L.sunAt(9).azimuth > 60 && L.sunAt(9).azimuth < 140 && L.sunAt(15).azimuth > 220 && L.sunAt(15).azimuth < 300, 'morning sun in the east, afternoon sun in the west');
  const noon = L.moodLight(12), eve = L.moodLight(17), night = L.moodLight(23);
  ok(eve.color[0] > eve.color[2] + 0.2 && noon.color[2] > 0.95, 'the evening light is warm, noon is white');
  ok(night.night && night.intensity < eve.intensity && night.hemi < eve.hemi && night.background[2] < 0.2, 'night is darker than evening');
  const d = L.sunDir(30, 0); ok(Math.abs(d[2] + Math.cos(Math.PI / 6)) < 1e-9 && Math.abs(d[1] - 0.5) < 1e-9, 'north is -Z, up is +Y');
  const long = (h) => 1 / Math.tan((L.sunAt(h).elevation * Math.PI) / 180);
  ok(long(17) > long(12) * 3, 'evening shadows are much longer than noon shadows');
  console.log('== The project\'s place and date');
  ok(L.doyOf('2026-06-21') === 172 && L.doyOf('2026-03-21') === 80 && L.doyOf('2026-02-30') === null && L.doyOf('x') === null && L.doyOf('') === null, 'day of the year; a bad date is nothing');
  const june60 = L.sunAt(12, { lat: 60, doy: L.doyOf('2026-06-21') }).elevation, mar48 = L.sunAt(12, { lat: 48, doy: L.doyOf('2026-03-21') }).elevation;
  ok(june60 > mar48 && Math.abs(june60 - 53.4) < 1, '60 N in June has a higher noon sun than 48 N in March', june60.toFixed(1) + ' > ' + mar48.toFixed(1));
  ok(L.sunAt(12, { lat: -33, doy: 172 }).elevation < 35 && L.sunAt(12, { lat: -33, doy: 172 }).azimuth === 0, 'southern winter: low noon sun, in the north');
  ok(L.placeOf(null) === null && L.placeOf({ lat: 'x' }) === null && L.placeOf({ lat: 95 }) === null && L.placeOf({}) === null, 'no usable place is null (the default stays)');
  ok(L.placeOf({ lat: 60, north: [0, 1] }).turn === 0 && Math.abs(L.placeOf({ lat: 60, north: [1, 0] }).turn - 90) < 1e-9 && L.placeOf({ lat: 1, north: [0, 0] }).turn === 0, 'true north turns the sun round the model');
  ok(Math.abs(L.moodLight(15, 48, 80, 90).azimuth - ((L.sunAt(15).azimuth + 90) % 360)) < 1e-9 && L.moodLight(12, 48, 80).azimuth === L.moodLight(12, 48, 80, 0).azimuth, 'moodLight turns the sun by the site north only');
  console.log('== Toon steps');
  ok(L.toonQuant('#ffffff') === '#ffffff' && L.toonQuant('#000000') === '#000000' && L.toonQuant('nonsense') === null, 'white, black and a bad colour');
  const t = L.toonQuant('#808080'); ok(t === '#aaaaaa', 'mid grey sits in the middle of three steps', t);
  const a = L.toonQuant('#806040'), b = L.toonQuant('#826141'); const lm = (h) => { const v = parseInt(h.slice(1), 16); return (0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) / 255; };
  ok(Math.abs(lm(a) - lm(b)) < 0.01 && Math.abs(lm(a) - 2 / 3) < 0.02, 'near colours land in the same light step', a + ' ' + b);
  ok(new Set(['#101010', '#606060', '#a0a0a0', '#f0f0f0'].map((x) => L.toonQuant(x))).size === 3, 'any grey is one of three');
  console.log('== Kept with a saved view');
  ok(L.encodeLook({ look: 'shaded', time: 12 }) === '' && L.encodeLook({}) === '' && L.decodeLook('') === null && L.decodeLook('shaded 12') === null, 'Shaded at noon writes nothing');
  ok(L.encodeLook({ look: 'sketch', time: 17.5 }) === 'sketch 17.5', 'sketch at dusk');
  const r = L.decodeLook('sketch 17.5'); ok(r && r.look === 'sketch' && r.time === 17.5 && r.mood === 'evening', 'it reads back with its mood');
  ok(L.decodeLook('toon') === null && L.decodeLook('toon x y') === null && L.decodeLook('oil 12') === null, 'a bad row is nothing, never an error');
  ok(L.decodeLook('oil 20').look === 'shaded' && L.decodeLook('oil 20').time === 20, 'an unknown look in a file falls back to Shaded, the time stays');
  const op = V.writeViewsOp({ views: [{ name: 'Sketch at dusk', pos: [1, 2, 3], dir: [0, 1, 0], fov: 45, look: 'sketch', time: 17.5 }, { name: 'Plain', pos: [0, 0, 1], dir: [1, 0, 0], fov: 45, look: 'shaded', time: 12 }], walks: [] });
  ok(typeof op === 'function', 'writeViewsOp builds the op');
  console.log('== A saved 3D view on a sheet');
  const S = await import(path.join(APP, 'res-sheets.js'));
  const asked = [], pic = { image: { kind: 'jpeg', comps: 3, w: 945, h: 650, bytes: new Uint8Array(4) }, w: 945, h: 650, href: 'data:image/jpeg;base64,AAAAAA==' };
  const input = { plans: [], elevations: [], sections: [], schedules: [], views3d: [{ ref: 'Toon at dusk', title: 'Toon at dusk', picture: (w, h) => { asked.push([w, h]); return pic; } }] };
  const sheet = S.composeSheet({ number: 'A-501', title: 't', views: [{ kind: 'view3d', ref: 'Toon at dusk', x: 200, y: 150, ratio: 0, w: 160, h: 110 }] }, input, { paper: 'tabloid' });
  const img = sheet.items.filter((i) => i.t === 'image');
  ok(img.length === 1 && Math.abs(img[0].m[0] * img[0].w - 160) < 1e-9 && Math.abs(-img[0].m[3] * img[0].h - 110) < 1e-9 && img[0].m[4] === 120 && img[0].m[5] === 205, 'an image item the size of the box, top left at the box corner', JSON.stringify(img[0] && img[0].m));
  ok(asked.join() === '160,110' && sheet.views.length === 1 && sheet.views[0].box.join() === '120,95,280,205' && sheet.views[0].ratio === 0 && !sheet.missing.length, 'the placed view has the box and no scale');
  const svg = S.sheetSvg(sheet, { paper: 'tabloid' }), pdf = Buffer.from(S.setPdf([sheet], { paper: 'tabloid' })).toString('latin1');
  ok(/<image href="data:image\/jpeg/.test(svg) && /\/Subtype \/Image \/Width 945 \/Height 650/.test(pdf) && /DCTDecode/.test(pdf), 'the SVG and the PDF carry the picture');
  const gone = S.composeSheet({ views: [{ kind: 'view3d', ref: 'Deleted', x: 200, y: 150 }] }, input, { paper: 'tabloid' });
  ok(!gone.items.some((i) => i.t === 'image') && gone.views.length === 1 && gone.missing.join() === '0' && gone.items.filter((i) => i.t === 'line').length >= 2, 'a deleted view leaves a framed box, counted as gone');
  const M = await import(path.join(APP, 'views-model.js'));
  const later = S.composeSheet({ views: [{ kind: 'hologram', ref: 'x', x: 1, y: 1 }] }, input, { paper: 'tabloid' });
  ok(M.SHEET_KINDS.includes('view3d') && !later.views.length && later.missing.join() === '0', 'a kind this build does not know is left out (readSheets keeps only SHEET_KINDS)');
  console.log(good + ' ok, ' + bad + ' failed');
  return { bad, good };
}
