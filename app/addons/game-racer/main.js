/* SPDX-License-Identifier: Apache-2.0 */
/**
 * main.js — the Blueprint Racer add-on (add-on API 1.0, CadCraft). A racing game for fun and a showcase of what an add-on can do:
 *   RACE        drive a circuit made from the open drawing (a closed outline is the road), alone against the clock or against rivals
 *   RACEMAP     draw a demo circuit into the drawing: its centerline, its road edges and a start line, as ordinary entities on layers RACE-*
 *   RACEPATH    draw the line you drove into the drawing, in three colors of speed, with a ring at each braking point
 *   RACESHEET   put your race on a NEW SHEET (an A3 layout): the circuit with every line driven, numbered corners, results, laps, a speed trace
 * The game is drawn on a canvas laid exactly over the drawing area, or in a window of its own; from the driver's seat, from behind the car,
 * or top-down over your real drawing (Tab). Keyboard, or a gamepad or racing wheel when the person switches that on. In a TeamWork
 * session, "Race the people in this session" races the others (lib/together.js): each car's position goes to the session, nothing else.
 * The engine is lib/ (no DOM, tested by bin/test-racer.mjs). Off until the person switches it on (Settings › Add-ons).
 */
import { buildTrack } from './lib/track.js';
import { createRace, step, summary, fmt, place } from './lib/race.js';
import { drawFrame, drawPlan } from './lib/render.js';
import { drawDemo, drawPath, drawSheet, demoEntities, TRACK_NAMES } from './lib/ents.js';
import { readPad, firstPad, ease, merge, PAD_DEFAULTS } from './lib/input.js';
import { civilHost, HILLS } from './host-civil.js';
import { raceConfig, readyIds, startMessage, findStart, packCar, applyOthers } from './lib/together.js';

const MM = { millimeters: 1, centimeters: 10, meters: 1000, kilometers: 1e6, inches: 25.4, feet: 304.8, yards: 914.4 };
const DEFAULTS = { mode: 'race', track: 'drawing', laps: 3, rivals: 5, difficulty: 'normal', width: 12, look: 'neon', camera: 'cockpit', display: 'canvas', sound: true, minimap: true, hills: 2, ...PAD_DEFAULTS };
const CSS = `
.race-dlg { width: min(96vw, 33rem); max-height: 96vh; padding: 0; overflow: hidden; }
.race-dlg[data-display="window"] { width: min(96vw, 1180px, calc((96vh - 9rem) * 1.6)); }
.race-dlg .race-body { padding: 0; }
.race-stage { position: static; line-height: 1.4; }
.race-dlg[data-display="window"] .race-stage { position: relative; background: #04030c; line-height: 0; }
.race-stage canvas { display: none; width: 100%; height: auto; aspect-ratio: 16 / 10; outline: none; }
.race-dlg[data-display="window"] .race-stage canvas { display: block; }
.race-card { position: static; margin: 0; padding: 1rem 1.25rem; display: flex; flex-direction: column; gap: .5rem; max-height: calc(96vh - 7rem); overflow: auto; }
.race-dlg[data-display="window"] .race-card { position: absolute; inset: 0; margin: auto; width: min(31rem, 92%); height: fit-content; max-height: 96%; }
.race-card[hidden] { display: none; }
.race-card p { margin: 0; }
.race-row { display: flex; align-items: center; justify-content: space-between; gap: .75rem; }
.race-row[hidden] { display: none; }
.race-row > label { flex: 1 1 auto; }
.race-row .field-cc { flex: 0 0 11rem; }
.race-controls { font-size: .75rem; opacity: .8; }
.race-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: .5rem; }
.race-stats { font-size: .8125rem; white-space: pre-line; }
.race-over { position: fixed; z-index: 20; touch-action: none; outline: none; background: transparent; }
`;

export function activate(api) {
  const t = api.t;
  const host = !api.doc && typeof window !== 'undefined' && window.civilcraft ? civilHost(api, t) : null;   // CivilCraft: no drawing document or commands, the circuit comes from the project (host-civil.js)
  const out = (m) => (host ? host.say(m) : api.print(m));
  const settings = () => ({ ...DEFAULTS, ...(api.storage.get('settings') || {}) });
  const save = (s) => api.storage.set('settings', s);
  const style = document.createElement('style'); style.setAttribute('data-race-style', ''); style.textContent = CSS; document.head.append(style);
  let ui = null, last = null, lastMeta = null;   // the open window, the last race, and what it was

  const upm = (doc) => 1000 / (MM[String(doc?.meta?.units || '').toLowerCase()] || 1000);   // drawing units in a meter; a drawing with no units is in meters
  const trackOf = (doc, width) => buildTrack(doc.model.values(), { layers: doc.layers, width });
  const zoomTo = (doc) => { try { api.zoomTo({ min: { x: 0, y: 0 }, max: { x: 450 * upm(doc), y: 320 * upm(doc) } }); } catch { /* the view stays */ } };

  /** The circuit for a race: the drawing's own, or a demo (drawn into a drawing with no outline, else driven from memory). → { track, virtual, name } */
  function circuit(doc, s, note, shared = false) {
    let track = trackOf(doc, s.width);
    // a shared race never draws into everyone's file: with no outline, the demo circuit is driven from memory
    if (shared && !track) { const name = TRACK_NAMES.includes(s.track) ? s.track : TRACK_NAMES[0]; return { track: buildTrack(demoEntities(1, name, s.width), { width: s.width }), virtual: true, name: t('track.' + name) }; }
    if (s.track === 'drawing' || !TRACK_NAMES.includes(s.track)) {
      if (!track) { const n = drawDemo(doc, upm(doc), 'flow', s.width); note(t('demo.drawn', { n })); zoomTo(doc); track = trackOf(doc, s.width); }
      return { track, virtual: false, name: track ? t('track.drawing') : '' };
    }
    if (!track) { const n = drawDemo(doc, upm(doc), s.track, s.width); note(t('demo.drawn', { n })); zoomTo(doc); return { track: trackOf(doc, s.width), virtual: false, name: t('track.' + s.track) }; }
    note(t('track.virtual', { name: t('track.' + s.track) }));
    return { track: buildTrack(demoEntities(1, s.track, s.width), { width: s.width }), virtual: true, name: t('track.' + s.track) };
  }

  // ---- sound: an engine that follows the revs, tires, the lights ----------------------------------------------------------------------
  function makeAudio() {
    let ac = null, eng = null, skid = null;
    const ctx = () => { if (!ac) { const C = window.AudioContext || window.webkitAudioContext; if (C) ac = new C(); } return ac; };
    const beep = (f0, f1, d, type = 'square', v = 0.05) => {
      const a = ctx(); if (!a) return;
      const o = a.createOscillator(), g = a.createGain(), n = a.currentTime;
      o.type = type; o.frequency.setValueAtTime(f0, n); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), n + d);
      g.gain.setValueAtTime(v, n); g.gain.exponentialRampToValueAtTime(0.0001, n + d);
      o.connect(g); g.connect(a.destination); o.start(n); o.stop(n + d + 0.02);
    };
    const noiseBuf = (d) => { const a = ctx(), buf = a.createBuffer(1, Math.floor(a.sampleRate * d), a.sampleRate), data = buf.getChannelData(0); for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1; return buf; };
    const thud = (v) => { const a = ctx(); if (!a) return; const src = a.createBufferSource(), g = a.createGain(), f = a.createBiquadFilter(); src.buffer = noiseBuf(0.3); f.type = 'lowpass'; f.frequency.value = 400; g.gain.setValueAtTime(v, a.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 0.3); src.connect(f); f.connect(g); g.connect(a.destination); src.start(); };
    function start() {
      const a = ctx(); if (!a || eng) return;
      const o = a.createOscillator(), o2 = a.createOscillator(), f = a.createBiquadFilter(), g = a.createGain();
      o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 900; g.gain.value = 0;
      o.connect(f); o2.connect(f); f.connect(g); g.connect(a.destination); o.start(); o2.start(); eng = { o, o2, g, f };
      const s = a.createBufferSource(), sg = a.createGain(), sf = a.createBiquadFilter(); s.buffer = noiseBuf(1); s.loop = true; sf.type = 'bandpass'; sf.frequency.value = 1800; sg.gain.value = 0; s.connect(sf); sf.connect(sg); sg.connect(a.destination); s.start(); skid = { s, g: sg };
    }
    const by = {
      count: () => beep(440, 440, 0.18, 'square', 0.05), go: () => beep(880, 880, 0.5, 'square', 0.06), lap: () => beep(660, 990, 0.2, 'triangle', 0.06), best: () => (beep(660, 990, 0.18, 'triangle', 0.06), setTimeout(() => beep(990, 1320, 0.25, 'triangle', 0.06), 160)),
      finish: () => (beep(523, 523, 0.2, 'square', 0.06), setTimeout(() => beep(659, 659, 0.2, 'square', 0.06), 200), setTimeout(() => beep(784, 784, 0.5, 'square', 0.06), 400)),
      crash: (e) => thud(Math.min(0.3, 0.05 + e.power * 0.02)), bump: (e) => thud(Math.min(0.2, 0.03 + e.power * 0.01)), wrong: () => beep(300, 200, 0.4, 'sawtooth', 0.06),
    };
    return {
      play(e) { try { (by[e.type] || (() => {}))(e); } catch { /* no sound is fine */ } },
      drive(p, on) { try { start(); if (!eng) return; const a = ac; eng.o.frequency.setTargetAtTime(38 + p.rpm * 190, a.currentTime, 0.05); eng.o2.frequency.setTargetAtTime(19 + p.rpm * 95, a.currentTime, 0.05); eng.f.frequency.setTargetAtTime(500 + p.rpm * 1500, a.currentTime, 0.05); eng.g.gain.setTargetAtTime(on ? 0.02 + 0.03 * p.throttle + 0.015 * p.rpm : 0, a.currentTime, 0.08); skid.g.gain.setTargetAtTime(on && p.skid ? 0.03 : 0, a.currentTime, 0.05); } catch { /* none */ } },
      silence() { try { if (eng) eng.g.gain.value = 0; if (skid) skid.g.gain.value = 0; } catch { /* none */ } },
      close() { try { eng && (eng.o.stop(), eng.o2.stop()); skid && skid.s.stop(); ac && ac.close(); } catch { /* gone */ } ac = eng = skid = null; },
    };
  }

  // ---- the window: settings, pause and results; and, in "window" display, the picture too ----------------------------------------------
  function open() {
    if (ui) { ui.show(); return; }
    const doc = api.doc, s = settings();
    const el = (tag, props = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(props)) { if (k === 'class') n.className = v; else if (k === 'dataset') Object.assign(n.dataset, v); else if (k.includes('-')) n.setAttribute(k, v); else if (v !== undefined) n[k] = v; } n.append(...kids.filter((k) => k !== null && k !== undefined)); return n; };
    const select = (id, opts, value) => { const x = el('select', { id, class: 'field-cc select-cc' }); for (const [v, label] of opts) x.append(el('option', { value: String(v), textContent: label, selected: String(v) === String(value) })); return x; };
    const row = (label, ctl, id) => el('div', { class: 'race-row', dataset: { for: id } }, el('label', { htmlFor: id, textContent: label }), ctl);
    const nums = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => [a + i, String(a + i)]);

    const canvas = el('canvas', { width: 1280, height: 800, tabIndex: 0 });
    canvas.setAttribute('aria-label', t('title'));
    const f = {
      mode: select('race-mode', [['race', t('mode.race')], ['time', t('mode.time')]], s.mode),
      track: select('race-track', host ? host.trackOptions() : [['drawing', t('track.drawing')], ...TRACK_NAMES.map((n) => [n, t('track.' + n)])], s.track),
      hills: select('race-hills', HILLS.map((n) => [n, t(n === 1 ? 'civil.hills.true' : 'civil.hills.n', { n })]), s.hills),
      laps: select('race-laps', [1, 2, 3, 5, 10].map((n) => [n, t('start.laps.n', { n })]), s.laps),
      rivals: select('race-rivals', nums(1, 7), s.rivals),
      skill: select('race-skill', [['easy', t('start.skill.easy')], ['normal', t('start.skill.normal')], ['hard', t('start.skill.hard')]], s.difficulty),
      width: select('race-width', [8, 10, 12, 16].map((n) => [n, t('start.width.n', { n })]), s.width),
      look: select('race-look', [['neon', t('look.neon')], ['blueprint', t('look.blueprint')]], s.look),
      camera: select('race-camera', [['cockpit', t('camera.cockpit')], ['chase', t('camera.chase')], ['plan', t('camera.plan')]], s.camera),
      display: select('race-display', [['canvas', t('display.canvas')], ['window', t('display.window')]], s.display),
      together: el('input', { id: 'race-together', type: 'checkbox', checked: false }),
      sound: el('input', { id: 'race-sound', type: 'checkbox', checked: !!s.sound }),
      mini: el('input', { id: 'race-mini', type: 'checkbox', checked: !!s.minimap }),
      pad: el('input', { id: 'race-pad', type: 'checkbox', checked: !!s.pad }),
      padmode: select('race-padmode', [['standard', t('padmode.standard')], ['wheel', t('padmode.wheel')]], s.padMode),
      steerAxis: select('race-steeraxis', nums(0, 7), s.steerAxis), throttleAxis: select('race-throttleaxis', nums(0, 7), s.throttleAxis), brakeAxis: select('race-brakeaxis', nums(0, 7), s.brakeAxis),
      rest: select('race-rest', [['min', t('rest.min')], ['max', t('rest.max')], ['zero', t('rest.zero')]], s.pedalRest),
    };
    const who = el('p', { class: 'race-controls', 'aria-live': 'polite' });
    const info = el('p', { class: 'race-stats' }), note = el('p', { class: 'race-controls' }), padLive = el('p', { class: 'race-controls' });
    const play = el('button', { type: 'button', class: 'btn-plot btn-sm-cc', textContent: t('start.play') });
    const again = el('button', { type: 'button', class: 'btn-line btn-sm-cc', textContent: t('start.new'), hidden: true });
    const sheetBtn = el('button', { type: 'button', class: 'btn-line btn-sm-cc', textContent: t('draw.sheet'), disabled: true });
    const pathBtn = el('button', { type: 'button', class: 'btn-line btn-sm-cc', textContent: t('draw.path'), disabled: true });
    if (host) { pathBtn.hidden = sheetBtn.hidden = true; }
    const closeBtn = el('button', { type: 'button', class: 'btn-line btn-sm-cc', textContent: t('close') });
    const xBtn = el('button', { type: 'button', 'aria-label': t('close') }, el('i', { class: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const card = el('div', { class: 'race-card dlg-cc', role: 'group' },
      el('p', { textContent: t(host ? 'civil.lead' : 'start.lead') }), info,
      row(t('start.together'), f.together, 'race-together'), who,
      row(t('start.mode'), f.mode, 'race-mode'), row(t('start.track'), f.track, 'race-track'), row(t('civil.hills'), f.hills, 'race-hills'), row(t('start.laps'), f.laps, 'race-laps'), row(t('start.rivals'), f.rivals, 'race-rivals'),
      row(t('start.skill'), f.skill, 'race-skill'), row(t('start.width'), f.width, 'race-width'), row(t('start.look'), f.look, 'race-look'), row(t('start.camera'), f.camera, 'race-camera'),
      row(t('start.display'), f.display, 'race-display'), row(t('start.sound'), f.sound, 'race-sound'), row(t('start.minimap'), f.mini, 'race-mini'),
      row(t('start.pad'), f.pad, 'race-pad'), row(t('start.padmode'), f.padmode, 'race-padmode'), row(t('start.steeraxis'), f.steerAxis, 'race-steeraxis'),
      row(t('start.throttleaxis'), f.throttleAxis, 'race-throttleaxis'), row(t('start.brakeaxis'), f.brakeAxis, 'race-brakeaxis'), row(t('start.rest'), f.rest, 'race-rest'), padLive,
      el('p', { class: 'race-controls', textContent: t('start.controls') }), note,
      el('div', { class: 'race-actions' }, pathBtn, sheetBtn, again, play));
    const dlg = el('dialog', { class: 'race-dlg', 'aria-labelledby': 'race-title', dataset: { display: s.display } },
      el('div', { class: 'dlg-head-cc' }, el('h2', { id: 'race-title', class: 'cc-h', textContent: t('title') }), xBtn),
      el('div', { class: 'dlg-body-cc race-body' }, el('div', { class: 'race-stage' }, canvas, card)),
      el('div', { class: 'dlg-foot-cc' }, el('span', { class: 'cc-note', textContent: t('hint') }), closeBtn));
    document.body.append(dlg);

    const audio = makeAudio();
    const st = { race: null, track: null, virtual: false, name: '', paused: true, playing: false, menu: true, over: false, quit: false, surface: null, camera: s.camera, look: s.look, keys: new Set(), steerKey: 0, kb: { steer: 0, throttle: 0, brake: 0, hand: 0 },
      resetLatch: false, minimap: !!s.minimap, sound: !!s.sound, cfg: { ...PAD_DEFAULTS }, banner: '', bannerUntil: 0, display: s.display, live: null, seen: new Set(), heard: new Map(), say: '', raf: 0, prev: 0, res: 1, slow: 0, ms: 16, topSpeed: 0, planFit: null };
    ui = { dlg, st, card, canvas };
    window.ccRacer = { live: () => st.live, race: () => st.race, track: () => st.track, state: st, open, surface: () => st.surface, step: (secs, input) => { for (let x = 0; x < secs; x += 0.05) step(st.race, 0.05, { ...(input || {}) }); st.race.events.length = 0; } };

    const cur = () => ({ mode: f.mode.value, track: f.track.value, hills: Number(f.hills.value), laps: Number(f.laps.value), rivals: Number(f.rivals.value), difficulty: f.skill.value, width: Number(f.width.value), look: f.look.value, camera: f.camera.value, display: f.display.value, sound: f.sound.checked, minimap: f.mini.checked,
      pad: f.pad.checked, padMode: f.padmode.value, steerAxis: Number(f.steerAxis.value), throttleAxis: Number(f.throttleAxis.value), brakeAxis: Number(f.brakeAxis.value), pedalRest: f.rest.value, steerRange: 1 });
    const syncRows = () => {
      const m = f.mode.value, wheel = f.padmode.value === 'wheel', on = f.pad.checked;
      card.querySelector('[data-for="race-rivals"]').hidden = m === 'time';
      card.querySelector('[data-for="race-skill"]').hidden = m === 'time';
      for (const k of ['padmode']) card.querySelector(`[data-for="race-${k}"]`).hidden = !on;
      for (const k of ['steeraxis', 'throttleaxis', 'brakeaxis', 'rest']) card.querySelector(`[data-for="race-${k}"]`).hidden = !(on && wheel);
      card.querySelector('[data-for="race-hills"]').hidden = !host;
      if (f.together.checked) for (const k of ['mode', 'rivals', 'skill']) card.querySelector(`[data-for="race-${k}"]`).hidden = true;
      padLive.hidden = !on; dlg.dataset.display = f.display.value;
    };
    for (const k of ['mode', 'display', 'pad', 'padmode', 'together']) f[k].addEventListener('change', syncRows);
    syncRows();
    // the controller read-out: which number is which axis, live, so a wheel's pedals can be found
    const padTimer = setInterval(() => {
      if (!dlg.open || padLive.hidden) return;
      const p = firstPad(navigator.getGamepads ? navigator.getGamepads() : []);
      padLive.textContent = p ? t('start.padlive', { id: String(p.id).slice(0, 48), axes: Array.from(p.axes).map((v, i) => `${i}: ${v.toFixed(2)}`).join('  ') }) : t('start.padnone');
    }, 200);
    note.textContent = t('start.padoff');

    // -- the picture's surface: a canvas laid exactly over the drawing area, or the window's own
    const base = document.querySelector('[data-base]');
    function makeSurface(kind) {
      if (kind === 'canvas' && base) {
        const cv = document.createElement('canvas'); cv.className = 'race-over'; cv.tabIndex = 0; cv.setAttribute('aria-label', t('title'));
        document.body.append(cv);
        const sf = { kind, canvas: cv, ctx: cv.getContext('2d'), w: 1, h: 1, scale: 1, rect: null };
        sf.place = () => {
          const r = base.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2) * st.res;
          cv.style.left = r.left + 'px'; cv.style.top = r.top + 'px'; cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px';
          const w = Math.max(320, Math.floor(r.width * dpr)), h = Math.max(200, Math.floor(r.height * dpr));
          if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
          sf.w = w; sf.h = h; sf.scale = w / Math.max(1, r.width); sf.rect = r;
        };
        sf.place();
        sf.ro = new ResizeObserver(sf.place); sf.ro.observe(base); window.addEventListener('resize', sf.place);
        sf.dispose = () => { sf.ro.disconnect(); window.removeEventListener('resize', sf.place); cv.remove(); };
        return sf;
      }
      const sf = { kind: 'window', canvas, ctx: canvas.getContext('2d'), w: canvas.width, h: canvas.height, scale: 1, rect: null };
      sf.place = () => { const r = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2) * st.res; const w = Math.max(320, Math.floor(r.width * dpr)), h = Math.floor(w / 1.6); if (canvas.width !== w) { canvas.width = w; canvas.height = h; } sf.w = canvas.width; sf.h = canvas.height; };
      sf.place(); window.addEventListener('resize', sf.place);
      sf.dispose = () => window.removeEventListener('resize', sf.place);
      return sf;
    }
    const dropSurface = () => { if (st.surface) { st.surface.dispose(); st.surface = null; } };

    // -- input
    const MINE = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyC', 'KeyM', 'KeyP', 'KeyR', 'Tab'];
    const keyDown = (e) => {
      if (!st.playing || st.menu || e.ctrlKey || e.metaKey || e.altKey) return;
      const c = e.code;
      if (c === 'Escape') { e.preventDefault(); e.stopPropagation(); pause(); return; }
      if (!MINE.includes(c)) return;
      e.preventDefault(); e.stopPropagation();
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(c)) { st.keys.add(c); return; }
      if (e.repeat) return;
      if (c === 'KeyC') st.camera = st.camera === 'cockpit' ? 'chase' : st.camera === 'chase' ? 'cockpit' : 'cockpit';
      else if (c === 'KeyM') st.minimap = !st.minimap;
      else if (c === 'KeyP') pause();
      else if (c === 'KeyR') st.resetLatch = true;
      else if (c === 'Tab') st.camera = st.camera === 'plan' ? 'cockpit' : 'plan';
    };
    const keyUp = (e) => { st.keys.delete(e.code); };
    const blur = () => { if (st.playing && !st.over && !st.menu && !st.paused) pause(); };
    const readInput = (dt) => {
      const k = st.keys, dir = (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) - (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0);
      st.kb.steer = ease(st.kb.steer, dir, dt);
      st.kb.throttle = k.has('KeyW') || k.has('ArrowUp') ? 1 : 0; st.kb.brake = k.has('KeyS') || k.has('ArrowDown') ? 1 : 0; st.kb.hand = k.has('Space') ? 1 : 0;
      const pad = st.cfg.pad ? readPad(firstPad(navigator.getGamepads ? navigator.getGamepads() : []), st.cfg) : null;
      return merge({ ...st.kb }, pad);
    };

    // -- racing the other people in a TeamWork session ------------------------------------------------------------------------------
    const live = api.live || null;
    const inSession = () => { if (!live) return false; const x = live.status(); return x.session && x.on && x.canSend; };
    const together = () => f.together.checked && inSession();
    let lobby = '';
    /** What I share now: ready while the box is ticked, my start, and my car while I am in a race. */
    function publish() {
      if (!live) return;
      if (!f.together.checked) { live.state.clear(); return; }
      const x = { r: st.live && st.playing ? 0 : 1 };
      if (st.live) { x.in = st.live.id; if (st.live.start && st.playing) x.g = st.live.start; if (st.race) x.c = packCar(st.race.player); }
      live.state.set(x);
    }
    /** The window's row and names, redrawn when the session or its people change. */
    function syncLobby() {
      const line = card.querySelector('[data-for="race-together"]');
      const x = live ? live.status() : null;
      const off = !!x && x.session && !x.on;
      line.hidden = !inSession();
      if (line.hidden && f.together.checked) { f.together.checked = false; syncRows(); }
      let text = off ? t('live.off') : '';
      if (together()) {
        const all = live.players(), ready = all.filter((p) => p.same && p.state && p.state.r).map((p) => p.name || t('live.someone'));
        const old = all.filter((p) => p.version && !p.same).map((p) => p.name || t('live.someone'));
        text = ready.length ? t('live.ready', { names: ready.join(', ') }) : t('live.waiting');
        if (old.length) text += ' ' + t('live.version', { names: old.join(', ') });
      }
      if (text === lobby) return;
      lobby = text; who.textContent = text; who.hidden = !text;
      if (!st.playing) play.textContent = together() ? t('live.start') : st.over ? t('start.again') : t('start.play');
    }
    f.together.addEventListener('change', () => { publish(); lobby = null; syncLobby(); });
    /** A start from someone else: take it if I am waiting for one. */
    function watchStart() {
      if (!together() || st.playing) return;
      const g = findStart(live.players(), live.status().me.id, st.seen);
      if (g) begin(g);
    }

    // -- the race
    function say(text, secs = 2.2) { st.banner = text; st.bannerUntil = performance.now() + secs * 1000; }
    function showMenu(title) {
      st.menu = true;
      if (st.playing && !st.over) st.paused = true;
      const over = st.over, running = !!st.race && st.playing && !over;
      play.textContent = running ? t('start.resume') : over ? t('start.again') : t('start.play');
      again.hidden = !running || !!st.live; again.textContent = t('start.new');
      if (!running && together()) play.textContent = t('live.start');
      sheetBtn.disabled = pathBtn.disabled = !last || !!host;
      card.hidden = false; audio.silence();
      if (title !== undefined) info.textContent = title;
      if (!dlg.open) dlg.showModal();
      play.focus();
    }
    function hideMenu() { st.menu = false; if (f.display.value === 'canvas' || !dlg.open) { if (dlg.open) dlg.close(); } else card.hidden = true; }
    function pause() {
      if (!st.playing || st.over || st.menu) return;
      st.paused = true;   // in a shared race the others keep going: only your car waits st.keys.clear();
      showMenu(t('paused'));
    }
    function resume() { st.paused = false; st.prev = 0; hideMenu(); (st.surface?.canvas || canvas).focus(); }
    function begin(start = null) {
      let s2 = cur(); save(s2);
      st.live = null;
      if (start) {   // a race someone started: their circuit and laps, my own looks and controls
        s2 = { ...s2, ...start.cfg, mode: 'race' };
        st.seen.add(start.id);
      }
      st.sound = s2.sound; st.minimap = s2.minimap; st.camera = s2.camera; st.look = s2.look; st.display = s2.display; st.cfg = { ...PAD_DEFAULTS, ...s2 };
      const notes = [];
      let c;
      try { c = host ? host.circuit(s2, (m) => { notes.push(m); out(m); }) : circuit(doc, s2, (m) => { notes.push(m); out(m); }, !!start); } catch (err) { out(t('loading.err', { why: String(err && err.message || err) })); return; }
      if (!c.track) { out(t('loading.err', { why: t('loading.no-track') })); return; }
      st.track = c.track; st.virtual = c.virtual; st.onPlan = host ? !!c.onPlan : !c.virtual; st.name = c.name; st.topSpeed = 0;
      let grid = {};
      if (start) {
        const me = live.status().me.id, names = new Map(live.players().map((p) => [p.id, p.name || t('live.someone')]));
        grid = { others: start.grid.filter((x) => x !== me).map((peer) => ({ peer, name: names.get(peer) || t('live.someone') })), mySlot: start.grid.indexOf(me) };
        st.live = { id: start.id, start: start.mine ? { id: start.id, grid: start.grid, cfg: start.cfg } : null };
        st.heard.clear();
      }
      st.race = createRace(c.track, { mode: s2.mode, laps: s2.laps, rivals: s2.rivals, difficulty: s2.difficulty, seed: (Date.now() & 0xffff) || 1, start: 'back', ...grid });
      last = st.race; lastMeta = { trackName: c.name, track: c.track };
      dropSurface(); st.surface = makeSurface(s2.display);
      st.playing = true; st.over = false; st.paused = false; st.prev = 0; st.keys.clear(); st.kb = { steer: 0, throttle: 0, brake: 0, hand: 0 };
      info.textContent = ''; note.textContent = notes.join(' ') || t('start.padoff');
      dlg.dataset.display = s2.display; hideMenu(); (document.activeElement && document.activeElement.blur) && document.activeElement.blur();
      st.surface.canvas.focus(); audio.drive(st.race.player, false);
      publish();
    }
    const table = () => summary(st.race).table.map((r) => `${r.place}. ${r.you ? t('hud.you') : r.name}  ${fmt(r.best)}  ${r.total ? fmt(r.total) : ''}`).join('\n');
    function finish() {
      const S = summary(st.race), p = st.race.player;
      const text = st.race.mode === 'time' ? t('trial', { best: fmt(S.best) }) : p.finished ? (S.place === 1 ? t('win', { time: fmt(S.total) }) : t('place', { place: S.place, of: S.of, time: fmt(S.total) })) : t('dnf', { place: S.place, of: S.of });
      st.over = true; st.playing = false; st.keys.clear();
      st.say = `${text}  ${t('stats', { top: Math.round(st.topSpeed * 3.6) })}`;
      showMenu(`${st.say}\n${table()}`);
    }
    function endSurface() { st.playing = false; st.paused = true; st.keys.clear(); dropSurface(); }
    function mapSheet() {
      if (!last) { out(t('draw.none')); return; }
      const when = new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'long' });
      const r = drawSheet(doc, last, lastMeta.track, { when, t, trackName: lastMeta.trackName });
      out(t('sheet.done', { name: r.name, n: r.count }));
      endSurface(); doc.setSpace(r.layout);
      if (ui) ui.close();
    }

    const frame = (now) => {
      st.raf = requestAnimationFrame(frame);
      const g = st.race, sf = st.surface;
      if (live) { syncLobby(); watchStart(); }   // before the surface: the lobby has none yet
      if (!sf) return;
      const dt = st.prev ? Math.min(0.1, (now - st.prev) / 1000) : 0; st.prev = now;
      st.ms = st.ms * 0.95 + dt * 1000 * 0.05;
      // others still on the road after my finish: their cars and the results table keep moving
      if (g && st.live) {
        applyOthers(g, live.players(), st.live.id, now, dt, st.heard);
        if (st.over) { const text = `${st.say}\n${table()}`; if (info.textContent !== text) info.textContent = text; }
      }
      const held = !!st.live && st.playing && (st.paused || st.menu);
      if (g && st.playing && (held || (!st.paused && !st.menu))) {
        const inp = held ? { steer: 0, throttle: 0, brake: 1, hand: 0 } : readInput(dt);
        if (st.resetLatch) { st.resetLatch = false; const p = g.player; place(p, g.track, p.s, 0); p.prog = p.prog; say(t('banner.reset'), 1.2); }
        step(g, dt, inp);
        st.topSpeed = Math.max(st.topSpeed, Math.abs(g.player.speed));
        if (st.sound) { for (const e of g.events) audio.play(e); audio.drive(g.player, g.t > 0 && !g.player.finished); }
        for (const e of g.events) {
          if (e.type === 'lap') say(t('banner.lap', { n: e.lap, time: fmt(e.time) }));
          else if (e.type === 'best') say(t('banner.best', { time: fmt(e.time) }));
          else if (e.type === 'finish') say(t('banner.finish', { place: e.place }), 3);
        }
        g.events.length = 0;
        if (g.over) finish();
      } else if (g) g.events.length = 0;
      if (st.live) publish();
      if (st.ms > 26) { st.slow++; if (st.slow > 90 && st.res > 0.5) { st.res = Math.max(0.5, st.res * 0.8); st.slow = 0; sf.place(); } } else st.slow = 0;
      const c2 = sf.ctx;
      if (!g) { c2.fillStyle = '#04030c'; c2.fillRect(0, 0, sf.w, sf.h); return; }
      const message = performance.now() < st.bannerUntil ? st.banner : '';
      if (st.camera === 'plan') {
        const v = host ? host.view() : window.cadcraft?.view, tr = st.track;
        let toScreen;
        if (st.onPlan && v && sf.kind === 'canvas') toScreen = (x, y) => { const d = tr.toDrawing(x, y), q = v.toScreen(d.x, d.y); return { x: q.x * sf.scale, y: q.y * sf.scale }; };
        else { const k = Math.min((sf.w - 40) / tr.width, (sf.h - 40) / tr.height), ox = (sf.w - tr.width * k) / 2, oy = (sf.h + tr.height * k) / 2; st.planFit = { k, ox, oy }; toScreen = (x, y) => ({ x: ox + x * k, y: oy - y * k }); }
        drawPlan(c2, g, { t, theme: st.look, width: sf.w, height: sf.h, message, paused: st.paused && st.playing }, toScreen);
      } else drawFrame(c2, g, { t, theme: st.look, camera: st.camera, width: sf.w, height: sf.h, paused: st.paused && st.playing, minimap: st.minimap, message });
    };

    play.addEventListener('click', () => {
      if (st.race && st.playing && !st.over && st.paused) { resume(); return; }
      if (!together()) { begin(); return; }
      const me = live.status().me.id, id = me + '-' + Date.now().toString(36);
      begin({ ...startMessage(me, live.players(), cur(), id), mine: true });
    });
    again.addEventListener('click', () => begin());
    sheetBtn.addEventListener('click', mapSheet);
    pathBtn.addEventListener('click', () => { if (!last) { out(t('draw.none')); return; } out(t('path.done', { n: drawPath(doc, last, lastMeta.track) })); });
    const quit = () => { st.quit = true; if (dlg.open) dlg.close(); else cleanup(); };
    closeBtn.addEventListener('click', quit); xBtn.addEventListener('click', quit);
    window.addEventListener('keydown', keyDown, true); window.addEventListener('keyup', keyUp, true); window.addEventListener('blur', blur);
    function cleanup() {
      if (live) live.state.clear();
      cancelAnimationFrame(st.raf); clearInterval(padTimer); audio.close(); dropSurface();
      window.removeEventListener('keydown', keyDown, true); window.removeEventListener('keyup', keyUp, true); window.removeEventListener('blur', blur);
      dlg.remove(); ui = null; if (window.ccRacer && window.ccRacer.state === st) delete window.ccRacer;
    }
    dlg.addEventListener('cancel', (e) => { if (st.playing && !st.over && st.paused) { e.preventDefault(); resume(); } });
    dlg.addEventListener('close', () => { if (st.quit || !st.playing) cleanup(); });
    ui.close = () => { st.quit = true; if (dlg.open) dlg.close(); else cleanup(); };
    ui.show = () => { if (st.playing && !st.over && !st.menu) pause(); else showMenu(); };
    showMenu();
    syncLobby();
    st.raf = requestAnimationFrame(frame);
  }

  if (host) {
    api.ui.toolbarGroup({ id: 'racer', label: t('ui.group'), tools: [{ id: 'racer', label: t('ui.play'), icon: 'bi-speedometer2', title: t('civil.tool'), run: () => open() }] });
    api.onDeactivate(() => { try { ui && ui.close && ui.close(); } catch { /* gone */ } style.remove(); });
    return;
  }
  const cmd = (name, aliases, fn, extra = {}) => api.commands.add(name, aliases.filter((a) => !api.commands.has(a)), fn, { ...extra, help: () => t('cmd.' + name.toLowerCase() + '.help') });
  const yes = (r) => (r?.option ?? r);
  cmd('RACE', ['RACER', 'DRIVE'], async () => { open(); }, { noRepeat: true });
  cmd('RACEMAP', [], async (c) => {
    const opt = (k, l) => api.commands.option(k, l);
    const k = String(yes(await c.keyword(t('ask.map'), { options: [opt('F', t('track.flow')), opt('S', t('track.stadium')), opt('H', t('track.hairpins')), opt('L', t('track.hills')), opt('O', t('track.oval')), opt('B', t('track.blocks')), opt('M', t('track.meander')), opt('U', t('track.summit'))], default: 'F' })) || 'F').toUpperCase();
    const name = ({ S: 'stadium', H: 'hairpins', L: 'hills', O: 'oval', B: 'blocks', M: 'meander', U: 'summit' })[k] || 'flow';
    const n = drawDemo(api.doc, upm(api.doc), name, settings().width); zoomTo(api.doc);
    out(t('demo.drawn', { n }));
  }, { noRepeat: true });
  cmd('RACEPATH', [], async () => { if (!last) { out(t('draw.none')); return; } out(t('path.done', { n: drawPath(api.doc, last, lastMeta.track) })); }, { noRepeat: true });
  cmd('RACESHEET', [], async () => {
    if (!last) { out(t('draw.none')); return; }
    if (ui) ui.close();
    const when = new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'long' });
    const r = drawSheet(api.doc, last, lastMeta.track, { when, t, trackName: lastMeta.trackName });
    api.doc.setSpace(r.layout);
    out(t('sheet.done', { name: r.name, n: r.count }));
  }, { noRepeat: true });
  api.toolbar.group({ id: 'racer', label: t('ui.group'), tools: [{ id: 'racer', label: t('ui.play'), icon: 'bi-speedometer2', title: t('cmd.race.help'), command: 'RACE' }] });
  api.onDeactivate(() => { try { ui && ui.close && ui.close(); } catch { /* gone */ } style.remove(); });
}
