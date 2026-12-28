/* SPDX-License-Identifier: Apache-2.0 */
/**
 * render-ui.js — the Render dialog (0.5 RC.11 (a)), shared by ModelCraft and BimCraft: canonical in modelcraft/dev/render/,
 * byte-identical copy in bimcraft/dev/render/ (node tools/render/sync.mjs). Words through t() with keys `render.*`; the
 * sync script copies those keys from ModelCraft's lang/en.json into BimCraft's.
 *
 *   openRenderDialog({
 *     scene(settings) → scene        the app's adapter (render-mc.js / render-bim.js); called at each Render
 *     viewSize() → {w, h}            the 3D view in CSS pixels (the "view" sizes)
 *     colors() → [{key, faces, look?}]   the colours on screen ('default' = unpainted) and their own look, for Materials
 *     modelSun() → {month, day, hour, src, lat} | null   the base date and time; src 'style' (ModelCraft's Style › sun),
 *                                    'site' (the file's site latitude) or 'assumed' (no location in the file)
 *     settings, save(settings)       the remembered settings (looks.js cleanSettings) and where to keep changes
 *     download(blob, name), fileBase() → string, onClose()
 *     lamps() → [{key, name, lumens, on}], setLamp(key, {on | lumens})   optional: the model's lamps listed to switch and dim
 *                                    (BimCraft's light fixtures; ModelCraft edits its lamps in its own Lights panel)
 *     engines                        optional: the engine registry (engines.js); default = the page's shared one for `where`
 *     where: 'web' | 'studio'        which edition this is (outside engines run only in Studio; the web saves their package)
 *     handoff(settings, {w, h}) → {files, manifest}   optional: the hand-off package for an outside engine (handoff.js, RE.2)
 *     viewHints() → {section, inside}   optional: what the view is (looks.js viewHints); default = read from scene() once, when asked
 *     camera() → {eye, target, fov, persp, aspect}   optional (0.14 MW.390): the app's view camera in the scene's own axes (fov = vertical degrees);
 *     setCamera({fov} | {eye, target, fov, persp})   optional: puts the view camera there (the field of view box and the ready cameras need both)
 *       Keep the size sends {fov, eye, keepUp, step}: camera() may give minDist / maxDist; keepUp keeps a rolled view's up; step names an undo step, if the app has one
 *     addScene(name) → name | null   optional: saves the view as it now is in the app's scene list (the ready cameras use it)
 *     view: {state() → {name, kept, changed} | null, settings() → the view's keys, save(), clear(), onChange(fn(kind)) → off}
 *                                    optional (MW.1621, BimCraft): a saved view that keeps render settings; the window names it
 *     nightLamps() → {total, switched} | null   optional: switches the model's lamps on for the Night light
 *     front() → [x, y]               optional: the horizontal direction from the model toward the viewer who sees its front (default −Y)
 *     parent                         where the dialog goes (the app's root, so its own key handling sees a dialog open)
 *   }) → {dialog, close()}
 *
 * A modal <dialog>: settings on the right, the picture on the left, filling in as the passes add up. Render ⇄ Stop
 * (Stop keeps the picture so far); Save PNG downloads the last picture. High quality on WebGPU (0.7 RN.1) can Resume a
 * stopped picture (the same samples carry on) until a setting changes or Render starts again; the status line says which
 * engine path traced it. Nothing here touches the model.
 */
import { t, locale } from "../i18n.js";
import { LOOKS, GLOW_STEPS, GLOW_MIN, GLOW_MAX, GLOW_DEFAULT, parseGlow, DISP_KEYS, ABBE_MIN, ABBE_MAX, parseDispersion, QUALITY, SIZES, SKIES, LOOK_KEYS, MODES, MINUTES, IES_MAX_TEXT, IES_MAX_LAMPS, CAM_FSTOPS, CAM_SHUTTERS, CAM_ISOS, CAM_BLADES, PROJECTIONS, cleanSettings, sizeFor, SCENE_KEYS, DENOISE_ON, applyScene, sceneOf, viewHints, defaultScene } from "./looks.js";
import { ev100 } from "./pt-camera.js";
import { FOV_MIN, FOV_MAX, SIDE_KEYS, LIGHT_KEYS, fovHFromV, fovVFromH, clampFov, lensFromFov, fovFromLens, lightSettings, lightOf, readyForScene, keepSizeEye } from "./ready-cams.js";   // 0.14 MW.390
import { buildCompare, copyPicture } from './compare.js';   // 0.13 ORS4.44: keep a picture, compare, copy
import { BUILTIN, sharedRegistry, engineFor, modeFor, cleanEngineOpts, defaultEngine, saveDefaultEngine } from "./engines.js";
import { compose, mixKey, cleanMix, SHOW, MAX_PRESETS } from "./pt-mix.js";
import { VIEWS, STREAKS, cleanPost } from "./pt-post.js";
import { readHorizonFile } from "./horizon-file.js";
import { SESSION, hdriFor, horizonFor, lutFor, volumeFor } from "./session.js";
import { VW } from './view-words.js';   // MW.1621
import { mountMedia } from "./media-ui.js";
import { lenBox } from './len-box.js';
import { keeper, cleanKeep, SECS_MIN, SECS_MAX, SECS_DEFAULT } from './keep-copy.js';   // 0.14 MW.362: keep the saved copy up to date
import { readCcvol } from "./pt-volume.js";
import { renderStill, webglInfo } from "./render-core.js";
import { WARM_MIN, WARM_MAX } from "./light-tune.js";
import { applyBackdrop, STRENGTH_DEFAULT } from "./backdrop.js";   // 0.16 ORS4.44: a picture behind the model
// MW.182: the tone when a long render ends, by the shared rule in the app's app-busy.js; a refused or missing sound never changes the render.
const startSound = async () => { try { return (await import('../app-busy.js')).soundJob(); } catch { return { end() {} }; } };

const CSS = `
.cc-render { width: min(64rem, calc(100vw - 2rem)); max-height: calc(100vh - 2rem); padding: 0; color: var(--ink); background: var(--sheet-2);
  border: var(--pen-2, 1.5px) solid var(--ink); border-radius: var(--radius, 2px); }
.cc-render-head, .cc-render-foot { display: flex; align-items: center; gap: .75rem; padding: .6rem 1rem; }
.cc-render-head { border-bottom: var(--pen-1, 1px) solid var(--line); }
.cc-render-head h2 { margin: 0; font-size: var(--fs-md, 1.1rem); flex: 1; }
.cc-render-foot { border-top: var(--pen-1, 1px) solid var(--line); flex-wrap: wrap; }
.cc-render-status { flex: 1; min-width: 12rem; font-size: var(--fs-sm, .875rem); color: var(--ink-2); }
.cc-render-body { display: grid; grid-template-columns: minmax(0, 1fr) 18rem; gap: 1rem; padding: 1rem; overflow: auto; max-height: calc(100vh - 9rem); }
.cc-render-pic { display: grid; place-items: center; min-height: 14rem; background: var(--sheet); border: var(--pen-1, 1px) solid var(--line); }
.cc-render-pic canvas, .cc-render-pic img { display: block; max-width: 100%; max-height: calc(100vh - 12rem); height: auto; }
.cc-render-pic p { margin: 1rem; color: var(--ink-2); text-align: center; }
.cc-render-form { display: grid; gap: .7rem; align-content: start; font-size: var(--fs-sm, .875rem); }
.cc-render-form label { display: grid; gap: .2rem; }
.cc-render-form .cc-render-check { display: flex; gap: .45rem; align-items: center; }
.cc-render-form fieldset { border: 0; padding: 0; margin: 0; display: grid; gap: .4rem; }
.cc-render-form legend { float: none; width: auto; font-size: inherit; font-weight: 600; line-height: inherit; padding: 0; margin-bottom: .2rem; }
.cc-render-row { display: flex; gap: .5rem; align-items: center; }
.cc-render-row > * { flex: 1 1 0; min-width: 0; }
.cc-render-date { display: grid; grid-template-columns: minmax(0, 1fr) 4rem; gap: .5rem; }
.cc-render-date input[type=time] { grid-column: 1 / -1; }
.cc-render .form-control { background-color: var(--sheet-2); color: var(--ink); border-color: var(--line); }
.cc-render .form-control:disabled, .cc-render select:disabled { background-color: var(--sheet); color: var(--ink-2); border-color: var(--line); opacity: 1; }
.cc-render-note { margin: 0; color: var(--ink-2); font-size: var(--fs-sm, .875rem); }
.cc-render-form fieldset[data-render-view][hidden] { display: none; }
.cc-render-viewmark { display: inline-block; justify-self: start; margin-left: .4rem; padding: 0 .3rem; font-size: .75rem; font-weight: 400; color: var(--ink-2); border: var(--pen-1, 1px) solid var(--line); border-radius: var(--radius, 2px); }
.cc-render-looks { display: grid; gap: .35rem; max-height: 14rem; overflow: auto; padding-right: .25rem; }
.cc-render-look { display: grid; grid-template-columns: 1.25rem minmax(0, 1fr) 7.5rem; gap: .45rem; align-items: center; }
.cc-render-swatch { width: 1.25rem; height: 1.25rem; border: var(--pen-1, 1px) solid var(--ink); }
.cc-render-look span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cc-render input[type=range] { width: 100%; }
.cc-render-scenes { display: flex; flex-wrap: wrap; gap: .35rem; }
.cc-render-compare-box { position: relative; width: 100%; background: var(--sheet); border: var(--pen-1, 1px) solid var(--line); overflow: hidden; }
.cc-render-compare-bar { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--ink); pointer-events: none; }
.cc-render-compare-tag { position: absolute; top: .4rem; padding: .1rem .4rem; background: var(--sheet-2); color: var(--ink); border: var(--pen-1, 1px) solid var(--ink); font-size: var(--fs-sm, .875rem); pointer-events: none; }
.cc-render-compare-slider { margin-top: .4rem; }
@media (max-width: 760px) { .cc-render-body { grid-template-columns: 1fr; } }
`;

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'className') e.className = v;
    else if (k === 'dataset') Object.assign(e.dataset, v);
    else if (k === 'style') e.style.cssText = v;
    else if (k in e && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return e;
}

/** The dialogs' styles (this one and the video dialog, video-ui.js), added to the page once. */
export function injectCss() {
  if (document.getElementById('cc-render-css')) return;
  const s = document.createElement('style');
  s.id = 'cc-render-css';
  s.textContent = CSS;
  document.head.append(s);
}

// the sky picture (HDRI) and the colour table chosen in this session: kept in memory only (session.js; settings keep the names)
const MAX_HDRI_BYTES = 256 * 1024 * 1024;

const pad = (n) => String(n).padStart(2, '0');
const hourText = (h) => pad(Math.floor(h)) + ':' + pad(Math.round((h % 1) * 60) % 60);

export function openRenderDialog(o) {
  injectCss();
  let settings = cleanSettings(o.settings);
  // "Show planting at": only where the app has listed plants (o.planting = { years: {young, established: {min, max}}, value?, set? })
  const stageWord = (k) => (k === 'plant' ? t('render.planting.plant') : k === 'young' ? t('render.planting.young') : k === 'established' ? t('render.planting.established') : t('render.planting.mature'));
  const stageLabel = (k) => { const r = o.planting.years?.[k]; return r ? t('render.planting.approx', { stage: stageWord(k), n: r.min === r.max ? r.min : r.min + '–' + r.max }) : stageWord(k); };
  const plantSel = o.planting ? el('select', { className: 'select-cc', dataset: { renderPlanting: '' } }, ['plant', 'young', 'established', 'mature'].map((k) => el('option', { value: k, selected: k === (o.planting.value || settings.planting || 'mature') }, stageLabel(k)))) : null;
  plantSel?.addEventListener('change', () => { settings = cleanSettings({ ...settings, planting: plantSel.value }); o.planting.set?.(plantSel.value); o.save?.(settings); });
  const gl = webglInfo();
  let running = null, lastBlob = null, lastPic = null, resumable = null;
  const dropResume = () => { if (resumable) { resumable.release?.(); resumable = null; } resumeBtn.hidden = true; };
  const msun = o.modelSun ? o.modelSun() : null;
  const loc = (() => { try { return locale(); } catch { return 'en'; } })();
  const monthName = (m) => { try { return new Date(2026, m - 1, 1).toLocaleDateString(loc === 'en-XA' ? 'en' : loc, { month: 'long' }); } catch { return String(m); } };

  const opt = (value, label, cur) => el('option', { value, selected: value === cur }, label);
  const v = o.viewSize();
  const sizeLabel = (k) => {
    const z = sizeFor({ size: k }, v.w, v.h);
    return t('render.size.' + k, { w: z.w, h: z.h });
  };
  const sizeSel = el('select', { className: 'select-cc', dataset: { renderSize: '' } }, Object.keys(SIZES).map((k) => opt(k, sizeLabel(k), settings.size)));
  // 0.8 RE.1: the Engine choice above Mode. Our two engines are the Mode's two values; the rest are plug-ins (engines.js).
  const where = o.where || (globalThis.cadcraftDesktop ? 'studio' : 'web');   // Studio's shell hands the page window.cadcraftDesktop
  const registry = o.engines || sharedRegistry(where);
  const engineSel = el('select', { className: 'select-cc', dataset: { renderEngine: '' } }, [opt('', t('render.engine.loading'), '')]);
  const engineNote = el('p', { className: 'cc-render-note', dataset: { renderEngineNote: '' } }, '');
  const engineFs = el('fieldset', { dataset: { renderEngineOpts: '' }, hidden: true });
  let engineRows = [];
  const engineId = () => engineSel.value || engineFor(settings);
  const isOutside = () => !BUILTIN.includes(engineId());
  const modeSel = el('select', { className: 'select-cc', dataset: { renderMode: '' } }, MODES.map((k) => opt(k, t('render.mode.' + k), settings.mode)));
  const minSel = el('select', { className: 'select-cc', dataset: { renderMinutes: '' } }, MINUTES.map((k) => opt(String(k), k ? t('render.minutes', { n: k }) : t('render.minutes.none'), String(settings.minutes))));
  const minRow = el('label', { dataset: { renderMinutesRow: '' } }, t('render.limit'), minSel);
  const modeNote = el('p', { className: 'cc-render-note', dataset: { renderModeNote: '' } }, '');
  const qualSel = el('select', { className: 'select-cc', dataset: { renderQuality: '' } }, Object.keys(QUALITY).map((k) => opt(k, t('render.quality.' + k, { n: QUALITY[k] }), settings.quality)));
  const skySel = el('select', { className: 'select-cc', dataset: { renderSky: '' } }, Object.keys(SKIES).map((k) => opt(k, t('render.sky.' + k), settings.sky)));
  const expIn = el('input', { type: 'range', min: '-3', max: '3', step: '0.5', value: String(settings.exposure), dataset: { renderExposure: '' } });
  const expOut = el('output', {}, '');
  // 0.7 RN.3: the physical sky's haze; the sky picture, its turn and brightness (path tracer on the graphics card only)
  const turbIn = el('input', { type: 'range', min: '2', max: '10', step: '0.5', value: String(settings.turbidity), dataset: { renderTurbidity: '' } });
  const turbOut = el('output', {}, '');
  const turbRow = el('label', { dataset: { renderTurbidityRow: '' } }, el('span', {}, t('render.sky.turbidity'), ' ', turbOut), turbIn);
  // MW.1303: clouds in the physical sky and a deeper blue overhead
  const cloudIn = el('input', { type: 'range', min: '0', max: '100', step: '5', value: String(settings.cloudCover), dataset: { renderCloudCover: '' } });
  const cloudSizeIn = el('input', { type: 'range', min: '0', max: '100', step: '5', value: String(settings.cloudSize), dataset: { renderCloudSize: '' } });
  const cloudSeedIn = el('input', { type: 'number', min: '0', max: '99999', step: '1', value: String(settings.cloudSeed), className: 'form-control form-control-sm', dataset: { renderCloudSeed: '' } });
  const blueIn = el('input', { type: 'range', min: '0', max: '100', step: '5', value: String(settings.blueOverhead), dataset: { renderBlueOverhead: '' } });
  const cloudOut = el('output', {}, ''), cloudSizeOut = el('output', {}, ''), blueOut = el('output', {}, '');
  const cloudRows = el('div', { dataset: { renderCloudRows: '' } },
    el('label', {}, el('span', {}, t('render.sky.clouds'), ' ', cloudOut), cloudIn),
    el('label', {}, el('span', {}, t('render.sky.cloud_size'), ' ', cloudSizeOut), cloudSizeIn),
    el('label', {}, t('render.sky.cloud_seed'), cloudSeedIn),
    el('label', {}, el('span', {}, t('render.sky.blue'), ' ', blueOut), blueIn));
  const hdriFile = el('input', { type: 'file', accept: '.hdr,.exr', className: 'visually-hidden', dataset: { renderHdriFile: '' } });
  const hdriBtn = el('button', { type: 'button', className: 'btn-line btn-sm-cc', dataset: { renderHdriPick: '' } }, t('render.hdri.pick'));
  const hdriName = el('span', { className: 'cc-render-note', dataset: { renderHdriName: '' } }, '');
  const rotIn = el('input', { type: 'range', min: '-180', max: '180', step: '5', value: String(settings.envRotation), dataset: { renderEnvRotation: '' } });
  const rotOut = el('output', {}, '');
  const envExpIn = el('input', { type: 'range', min: '-5', max: '5', step: '0.5', value: String(settings.envExposure), dataset: { renderEnvExposure: '' } });
  const envExpOut = el('output', {}, '');
  const hdriRows = el('div', { dataset: { renderHdriRows: '' } },
    el('div', { className: 'cc-render-check' }, hdriBtn, hdriName, hdriFile),
    el('label', {}, el('span', {}, t('render.hdri.rotation'), ' ', rotOut), rotIn),
    el('label', {}, el('span', {}, t('render.hdri.exposure'), ' ', envExpOut), envExpIn));
  const skyNote = el('p', { className: 'cc-render-note', dataset: { renderSkyNote: '' } }, t('render.sky.gpu.note'));
  hdriBtn.addEventListener('click', () => hdriFile.click());
  hdriFile.addEventListener('change', async () => {
    const f = hdriFile.files && hdriFile.files[0];
    hdriFile.value = '';
    if (!f) return;
    if (f.size > MAX_HDRI_BYTES) { status.textContent = t('render.hdri.too_big'); return; }
    try {
      const { readHdrImage } = await import('../exr/index.js');
      const img = readHdrImage(new Uint8Array(await f.arrayBuffer()));
      SESSION.hdri = { name: f.name, img };
      settings = { ...readForm(), hdriName: f.name };
      settings = cleanSettings(settings);
      o.save?.(settings);
      dropResume();
      syncForm();
      status.textContent = t('render.hdri.loaded', { file: f.name, w: img.width, h: img.height });
    } catch (e) { status.textContent = t('render.hdri.bad', { error: String(e?.message || e) }); }
  });
  // MW.1090: a picture laid at the horizon (a skyline, hills): chosen here, kept for this session, drawn by the high-quality render
  const horFile = el('input', { type: 'file', accept: '.png,.jpg,.jpeg,.webp', className: 'visually-hidden', dataset: { renderHorizonFile: '' } });
  const horBtn = el('button', { type: 'button', className: 'btn-line btn-sm-cc', dataset: { renderHorizonPick: '' } }, t('render.horizon.pick'));
  const horClear = el('button', { type: 'button', className: 'btn-line btn-sm-cc', dataset: { renderHorizonClear: '' } }, t('render.horizon.remove'));
  const horName = el('span', { className: 'cc-render-note', dataset: { renderHorizonName: '' } }, '');
  const horTurnIn = el('input', { type: 'range', min: '0', max: '360', step: '5', value: String(settings.horizonTurn), dataset: { renderHorizonTurn: '' } });
  const horTurnOut = el('output', {}, '');
  const horTopIn = el('input', { type: 'range', min: '2', max: '45', step: '1', value: String(settings.horizonTop), dataset: { renderHorizonTop: '' } });
  const horTopOut = el('output', {}, '');
  const horNote = el('p', { className: 'cc-render-note', dataset: { renderHorizonNote: '' } }, t('render.horizon.note'));
  const horRows = el('div', { dataset: { renderHorizonRows: '' } },
    el('div', { className: 'cc-render-check' }, el('span', {}, t('render.horizon')), horBtn, horClear, horName, horFile),
    el('label', {}, el('span', {}, t('render.horizon.turn'), ' ', horTurnOut), horTurnIn),
    el('label', {}, el('span', {}, t('render.horizon.height'), ' ', horTopOut), horTopIn),
    horNote);
  horBtn.addEventListener('click', () => horFile.click());
  horClear.addEventListener('click', () => {
    SESSION.horizon = null;
    settings = cleanSettings({ ...readForm(), horizonName: '' });
    o.save?.(settings);
    dropResume();
    syncForm();
    status.textContent = t('render.horizon.removed');
  });
  horFile.addEventListener('change', async () => {
    const f = horFile.files && horFile.files[0];
    horFile.value = '';
    if (!f) return;
    try {
      SESSION.horizon = { name: f.name, img: await readHorizonFile(f) };
      settings = cleanSettings({ ...readForm(), horizonName: f.name });
      o.save?.(settings);
      dropResume();
      syncForm();
      status.textContent = t('render.horizon.loaded', { file: f.name, w: SESSION.horizon.img.width, h: SESSION.horizon.img.height });
    } catch (e) { status.textContent = e && ['too_big', 'bad_type'].includes(e.code) ? t('render.horizon.' + e.code) : t('render.horizon.bad', { error: e && e.code === 'pixels' ? t('render.horizon.pixels') : String(e?.message || e) }); }
  });
  // 0.7 RN.4: the physical camera (projection, lens and white balance on the graphics card; exposure everywhere)
  const shutterText = (x) => (x < 1 ? t('render.cam.shutter.frac', { n: Math.round(1 / x) }) : t('render.cam.shutter.s', { n: x }));
  const projSel = el('select', { className: 'select-cc', dataset: { renderProjection: '' } }, PROJECTIONS.map((k) => opt(k, t('render.cam.proj.' + k), settings.projection)));
  const expModeSel = el('select', { className: 'select-cc', dataset: { renderExposureMode: '' } }, ['slider', 'camera'].map((k) => opt(k, t('render.cam.exp.' + k), settings.exposureMode)));
  const fSel = el('select', { className: 'select-cc', 'aria-label': t('render.cam.fstop'), dataset: { renderFstop: '' } }, CAM_FSTOPS.map((x) => opt(String(x), 'f/' + x, String(settings.fstop))));
  const shSel = el('select', { className: 'select-cc', 'aria-label': t('render.cam.shutter'), dataset: { renderShutter: '' } }, CAM_SHUTTERS.map((x) => opt(String(x), shutterText(x), String(settings.shutter))));
  const isoSel = el('select', { className: 'select-cc', 'aria-label': t('render.cam.iso'), dataset: { renderIso: '' } }, CAM_ISOS.map((x) => opt(String(x), t('render.cam.iso.n', { n: x }), String(settings.iso))));
  const evOut = el('output', { dataset: { renderEv: '' } }, '');
  const camRow = el('div', { className: 'cc-render-date', dataset: { renderCameraRow: '' } }, fSel, shSel, isoSel, evOut);
  const dofIn = el('input', { type: 'checkbox', checked: settings.dof, dataset: { renderDof: '' } });
  const focusIn = el('input', { type: 'number', min: '0', max: '10000', step: '0.1', value: settings.focus ? String(settings.focus) : '', placeholder: t('render.cam.focus.auto'), className: 'form-control form-control-sm', 'aria-label': t('render.cam.focus'), dataset: { renderFocus: '' } });
  lenBox(focusIn, { read: o.len, unit: 'm', refuse: (why) => { status.textContent = why; } });   // MW.1780
  const bladeSel = el('select', { className: 'select-cc', 'aria-label': t('render.cam.blades'), dataset: { renderBlades: '' } }, CAM_BLADES.map((n) => opt(String(n), n ? t('render.cam.blades.n', { n }) : t('render.cam.blades.round'), String(settings.blades))));
  const dofRow = el('div', { className: 'cc-render-date', dataset: { renderDofRow: '' } }, el('label', {}, t('render.cam.focus'), focusIn), bladeSel);
  const twoIn = el('input', { type: 'checkbox', checked: settings.twoPoint, dataset: { renderTwoPoint: '' } });
  const wbIn = el('input', { type: 'range', min: '2000', max: '12000', step: '100', value: String(settings.whiteBalance), dataset: { renderWhiteBalance: '' } });
  const wbOut = el('output', {}, '');
  const camFs = el('fieldset', { dataset: { renderCamera: '' } }, el('legend', {}, t('render.cam')),
    el('label', {}, t('render.cam.proj'), projSel),
    el('label', {}, t('render.cam.exp'), expModeSel), camRow,
    el('label', { className: 'cc-render-check' }, dofIn, t('render.cam.dof')), dofRow,
    el('label', { className: 'cc-render-check' }, twoIn, t('render.cam.two')),
    el('label', {}, el('span', {}, t('render.cam.wb'), ' ', wbOut), wbIn),
    el('p', { className: 'cc-render-note', dataset: { renderCameraNote: '' } }, t('render.cam.note')));
  // 0.7 RN.6: render elements and light mixing (asked before the render; mixed after it, without rendering again)
  const elemIn = el('input', { type: 'checkbox', checked: settings.elements, dataset: { renderElements: '' } });
  const denoiseIn = el('input', { type: 'checkbox', checked: settings.denoise, dataset: { renderDenoise: '' } });   // RN.5
  // MW.1159: where the denoiser runs; greyed while the tick is off (syncForm)
  const dnOnSel = el('select', { className: 'select-cc', dataset: { renderDenoiseOn: '' } }, DENOISE_ON.map((k) => opt(k, t('render.denoise.where.' + k), settings.denoiseOn)));
  const mixIn = el('input', { type: 'checkbox', checked: settings.lightMix, dataset: { renderLightMix: '' } });
  const layersFs = el('fieldset', { dataset: { renderLayers: '' } }, el('legend', {}, t('render.mix.title')),
    el('label', { className: 'cc-render-check' }, denoiseIn, t('render.denoise.on')),
    el('label', {}, t('render.denoise.where'), dnOnSel),
    el('label', { className: 'cc-render-check' }, mixIn, t('render.mix.on')),
    el('label', { className: 'cc-render-check' }, elemIn, t('render.elements.on')),
    el('p', { className: 'cc-render-note' }, t('render.mix.hint')));
  // after a render: what to show, a row per light group, named mixes
  const mixPanel = el('fieldset', { dataset: { renderMixPanel: '' }, hidden: true }, el('legend', {}, t('render.mix.after')));
  let layers = null, showKey = 'beauty', mixTimer = 0;
  // mixing changes the picture shown, never the render's own settings: keep these events from the form's listeners (Resume stays)
  for (const ev of ['input', 'change']) mixPanel.addEventListener(ev, (e) => e.stopPropagation());
  const groupLabel = (g) => (g.kind === 'lamp' ? (g.name || t('render.mix.lamp')) : t('render.mix.' + g.kind));
  const recompose = (keepBlob = false) => {
    if (!layers) return;
    const bytes = compose(layers, settings.mix, { exposure: layers.exposure, wb: layers.wb, show: showKey, post: settings.post, lut: lutFor(settings) });
    const c = el('canvas', { width: layers.w, height: layers.h, role: 'img', 'aria-label': t('render.alt'), dataset: { renderImage: '' } });
    c.getContext('2d').putImageData(new ImageData(bytes, layers.w, layers.h), 0, 0);
    pic.replaceChildren(c);
    if (keepBlob) return;
    clearTimeout(mixTimer);
    mixTimer = setTimeout(() => c.toBlob((b) => { if (b) lastBlob = b; }, 'image/png'), 150);   // i18n-ignore: a media type
  };
  let dnTimer = 0, dnRun = 0;
  const saveMix = (m) => {
    settings = cleanSettings({ ...readForm(), mix: m, mixPresets: settings.mixPresets });
    o.save?.(settings);
    // RN.5: a mixed picture is denoised again once the controls rest (the noisy mix shows meanwhile)
    if (layers && layers.denoised && layers.aux && layers.stride > layers.nElements) {
      clearTimeout(dnTimer);
      const run = ++dnRun, mix = settings.mix;
      dnTimer = setTimeout(async () => {
        try {
          const [{ denoiseLayers }, { mixedLinear, isPlainMix }] = await Promise.all([import('./denoise.js'), import('./pt-mix.js')]);
          if (isPlainMix(mix)) return;
          const d = await denoiseLayers(layers, mixedLinear(layers, mix), { on: settings.denoiseOn });
          if (run !== dnRun || !layers) return;
          layers.denoisedMix = { key: JSON.stringify(mix), lin: d.lin };
          recompose();
        } catch (e) { if (e?.code === 'no_gpu' && run === dnRun) status.textContent = t('render.denoise.nogpu'); /* the noisy mix stays */ }
      }, 450);
    }
  };
  function buildMixPanel() {
    mixPanel.replaceChildren(el('legend', {}, t('render.mix.after')));
    if (!layers) { mixPanel.hidden = true; return; }
    mixPanel.hidden = false;
    const guides = ['albedo', 'normal', 'depth'];
    const opts = SHOW.filter((k) => k === 'beauty' || (k === 'noisy' && layers.denoised) || (layers.nElements >= 10 && k !== 'noisy') || (layers.nElements >= 2 && guides.includes(k)));
    const showSel = el('select', { className: 'select-cc', dataset: { renderShow: '' } }, opts.map((k) => opt(k, t('render.show.' + k.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase())), showKey)));
    showSel.addEventListener('change', () => { showKey = showSel.value; recompose(); });
    mixPanel.append(el('label', {}, t('render.show'), showSel));
    if (!layers.groups || !layers.groups.length || !(layers.stride > layers.nElements)) return;
    const rows = el('div', { className: 'cc-render-looks', dataset: { renderMixGroups: '' } });
    for (const g of layers.groups) {
      const key = mixKey(g), cur = settings.mix[key] || { on: true, color: '#ffffff', stops: 0 };
      const on = el('input', { type: 'checkbox', checked: cur.on !== false, 'aria-label': t('render.mix.group.on', { name: groupLabel(g) }), dataset: { renderMixOn: key } });
      const col = el('input', { type: 'color', value: cur.color || '#ffffff', 'aria-label': t('render.mix.group.color', { name: groupLabel(g) }), dataset: { renderMixColor: key } });
      const st = el('input', { type: 'range', min: '-6', max: '6', step: '0.1', value: String(cur.stops || 0), 'aria-label': t('render.mix.group.stops', { name: groupLabel(g) }), dataset: { renderMixStops: key } });
      const out = el('output', {}, '');
      const sync1 = () => { const v = Number(st.value); out.value = (v > 0 ? '+' : '') + v.toFixed(1); };
      const apply = () => { sync1(); saveMix({ ...settings.mix, [key]: { on: on.checked, color: col.value, stops: Number(st.value) } }); showKey = 'beauty'; showSel.value = 'beauty'; recompose(); };
      for (const x of [on, col, st]) x.addEventListener('input', apply);
      sync1();
      rows.append(el('div', { className: 'cc-render-look' }, on, el('span', { title: groupLabel(g) }, groupLabel(g)), col, st, out));
    }
    mixPanel.append(rows);
    // named mixes
    const presetSel = el('select', { className: 'select-cc', 'aria-label': t('render.mix.presets'), dataset: { renderMixPreset: '' } },
      [el('option', { value: '', className: 'select-placeholder' }, t('render.mix.presets.choose')), ...Object.keys(settings.mixPresets).map((n) => opt(n, n, ''))]);
    const nameIn = el('input', { type: 'text', maxlength: '60', className: 'form-control form-control-sm', placeholder: t('render.mix.presets.name'), 'aria-label': t('render.mix.presets.name'), dataset: { renderMixName: '' } });
    const keep = el('button', { type: 'button', className: 'btn-line btn-sm-cc', dataset: { renderMixKeep: '' } }, t('render.mix.presets.save'));
    const reset = el('button', { type: 'button', className: 'btn-line btn-sm-cc', dataset: { renderMixReset: '' } }, t('render.mix.reset'));
    presetSel.addEventListener('change', () => { const m = settings.mixPresets[presetSel.value]; if (m) { saveMix(cleanMix(m)); buildMixPanel(); recompose(); } });
    keep.addEventListener('click', () => {
      const nm = nameIn.value.trim();
      if (!nm) { nameIn.focus(); return; }
      if (!settings.mixPresets[nm] && Object.keys(settings.mixPresets).length >= MAX_PRESETS) { status.textContent = t('render.mix.presets.many', { n: MAX_PRESETS }); return; }
      settings = cleanSettings({ ...readForm(), mix: settings.mix, mixPresets: { ...settings.mixPresets, [nm]: settings.mix } });
      o.save?.(settings);
      status.textContent = t('render.mix.presets.saved', { name: nm });
      buildMixPanel();
    });
    reset.addEventListener('click', () => { saveMix({}); buildMixPanel(); recompose(); });
    mixPanel.append(el('div', { className: 'cc-render-date' }, presetSel, nameIn, keep, reset));
  }
  // 0.7 RN.8: post and colour on the linear picture — changes after the render redraw it, never render again
  const P0 = settings.post;
  const viewSel = el('select', { className: 'select-cc', dataset: { renderView: '' } }, VIEWS.map((k) => opt(k, t('render.post.view.' + k), P0.view)));
  const slider = (key, min, max, step, val) => el('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(val), dataset: { renderPost: key } });
  const contrastIn = slider('contrast', -0.5, 0.5, 0.05, P0.contrast), hiIn = slider('highlights', 0, 1, 0.05, P0.highlights);
  const bloomIn = slider('bloom', 0, 1, 0.05, P0.bloom), glareIn = slider('glare', 0, 1, 0.05, P0.glare), vigIn = slider('vignette', 0, 1, 0.05, P0.vignette);
  const streakSel = el('select', { className: 'select-cc', 'aria-label': t('render.post.streaks'), dataset: { renderStreaks: '' } }, STREAKS.map((n) => opt(String(n), t('render.post.streaks.n', { n }), String(P0.streaks))));
  const lutFile = el('input', { type: 'file', accept: '.cube', className: 'visually-hidden', dataset: { renderLutFile: '' } });
  const lutBtn = el('button', { type: 'button', className: 'btn-line btn-sm-cc', dataset: { renderLutPick: '' } }, t('render.post.lut.pick'));
  const lutName = el('span', { className: 'cc-render-note', dataset: { renderLutName: '' } }, '');
  const lutStr = slider('lutStrength', 0, 1, 0.05, P0.lutStrength);
  const postFs = el('fieldset', { dataset: { renderPostFs: '' } }, el('legend', {}, t('render.post')),
    el('label', {}, t('render.post.view'), viewSel),
    el('label', {}, t('render.post.contrast'), contrastIn), el('label', {}, t('render.post.highlights'), hiIn),
    el('label', {}, t('render.post.bloom'), bloomIn), el('div', { className: 'cc-render-date' }, el('label', {}, t('render.post.glare'), glareIn), streakSel),
    el('label', {}, t('render.post.vignette'), vigIn),
    el('div', { className: 'cc-render-check' }, lutBtn, lutName, lutFile), el('label', { dataset: { renderLutRow: '' } }, t('render.post.lut.strength'), lutStr),
    el('p', { className: 'cc-render-note' }, t('render.post.hint')));
  const readPost = () => cleanPost({ view: viewSel.value, contrast: Number(contrastIn.value), highlights: Number(hiIn.value), bloom: Number(bloomIn.value),
    glare: Number(glareIn.value), streaks: Number(streakSel.value), vignette: Number(vigIn.value), lutName: settings.post.lutName, lutStrength: Number(lutStr.value), bloomSize: settings.post.bloomSize });
  const syncPost = () => {
    lutName.textContent = settings.post.lutName ? (SESSION.lut && SESSION.lut.name === settings.post.lutName ? settings.post.lutName : t('render.post.lut.again', { file: settings.post.lutName })) : t('render.post.lut.none');
    lutStr.closest('label').hidden = !settings.post.lutName;
    lutBtn.textContent = settings.post.lutName ? t('render.post.lut.clear') : t('render.post.lut.pick');
  };
  /** Put settings.post into the controls (a reopened render file brings its own). */
  const postToForm = () => {
    const P = settings.post;
    viewSel.value = P.view; contrastIn.value = String(P.contrast); hiIn.value = String(P.highlights); bloomIn.value = String(P.bloom);
    glareIn.value = String(P.glare); streakSel.value = String(P.streaks); vigIn.value = String(P.vignette); lutStr.value = String(P.lutStrength);
    syncPost();
  };
  const postChanged = () => { settings = cleanSettings({ ...settings, post: readPost() }); o.save?.(settings); syncPost(); recompose(); };
  for (const ev of ['input', 'change']) postFs.addEventListener(ev, (e) => { e.stopPropagation(); if (e.target !== lutFile) postChanged(); });
  lutBtn.addEventListener('click', () => {
    if (settings.post.lutName) { settings = cleanSettings({ ...settings, post: { ...readPost(), lutName: '' } }); o.save?.(settings); syncPost(); recompose(); return; }
    lutFile.click();
  });
  lutFile.addEventListener('change', async () => {
    const f = lutFile.files && lutFile.files[0];
    lutFile.value = '';
    if (!f) return;
    if (f.size > 64 * 1024 * 1024) { status.textContent = t('render.post.lut.bad', { error: '64 MB' }); return; }
    try {
      const { readCube } = await import('../exr/cube.js');
      SESSION.lut = { name: f.name, lut: readCube(await f.text()) };
      settings = cleanSettings({ ...settings, post: { ...readPost(), lutName: f.name } });
      o.save?.(settings);
      syncPost(); recompose();
      status.textContent = t('render.post.lut.loaded', { file: f.name });
    } catch (e) { status.textContent = t('render.post.lut.bad', { error: String(e?.message || e) }); }
  });
  syncPost();
  // 0.7 RN.10: the render queue (queue-ui.js): this picture added as it is set now; the list is the page's one queue
  const queueBox = el('div', { dataset: { renderQueue: '' } });
  const queueAdd = el('button', { type: 'button', className: 'btn-line btn-sm-cc', dataset: { renderQueueAdd: '' } }, t('render.queue.add'));
  const queueFs = el('fieldset', { dataset: { renderQueueFs: '' } }, el('legend', {}, t('render.queue')), queueAdd, queueBox);
  let queueUi = null;
  import('./queue-ui.js').then(({ mountQueue }) => { queueUi = mountQueue({ el, t, box: queueBox, o, getSettings: () => settings }); }).catch(() => { queueFs.hidden = true; });
  queueAdd.addEventListener('click', async () => {
    if (!queueUi) return;
    queueAdd.disabled = true;
    try { settings = readForm(); await queueUi.addStill(); status.textContent = t('render.queue.added'); }
    catch (e) { status.textContent = t('render.failed', { error: String(e?.message || e) }); }
    finally { queueAdd.disabled = false; }
  });
  const edgesIn = el('input', { type: 'checkbox', checked: settings.edges, dataset: { renderEdges: '' } });
  const groundIn = el('input', { type: 'checkbox', checked: settings.ground, dataset: { renderGround: '' } });
  // MW.1190: shown only where the app has a scan to draw (o.scans() → {count} | null); the dots come from the scene's own hook
  const scanOn = el('input', { type: 'checkbox', checked: settings.scans, dataset: { renderScans: '' } });
  const dotIn = el('input', { type: 'number', min: '0.5', max: '1000', step: 'any', value: settings.dotSize ? String(settings.dotSize) : '', placeholder: t('render.scans.size.auto'), className: 'form-control form-control-sm', dataset: { renderDotSize: '' } });
  lenBox(dotIn, { read: o.len, unit: 'mm', refuse: (why) => { status.textContent = why; } });   // MW.1780
  const scanLine = el('p', { className: 'cc-render-note', hidden: true, role: 'status', dataset: { renderScanLine: '' } }, '');
  const scanFs = el('fieldset', { hidden: !(o.scans && o.scans()), dataset: { renderScanGroup: '' } }, el('legend', {}, t('render.scans')),
    el('label', { className: 'cc-render-check' }, scanOn, t('render.scans.show')), el('label', {}, t('render.scans.size'), dotIn),
    el('p', { className: 'cc-render-note' }, t('render.scans.hint')), scanLine);
  // 0.16 ORS4.44: a background picture behind the model. It stays in this dialog (not saved in the file); the render's sky and ground are replaced
  // by it and the ground shadow is kept, darkened by the strength below.
  let backdrop = null;
  const bgFile = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', className: 'visually-hidden', dataset: { renderBackdropFile: '' } });
  const bgPick = el('button', { type: 'button', className: 'btn-line btn-sm-cc', dataset: { renderBackdropPick: '' } }, t('render.backdrop.pick'));
  const bgClear = el('button', { type: 'button', className: 'btn-line btn-sm-cc', hidden: true, dataset: { renderBackdropClear: '' } }, t('render.backdrop.clear'));
  const bgStrength = el('input', { type: 'range', min: '0', max: '100', step: '5', value: String(Math.round(STRENGTH_DEFAULT * 100)), 'aria-label': t('render.backdrop.strength'), dataset: { renderBackdropStrength: '' } });
  const bgNote = el('p', { className: 'cc-render-note', dataset: { renderBackdropNote: '' } }, t('render.backdrop.hint'));
  const bgFs = el('fieldset', { dataset: { renderBackdrop: '' } }, el('legend', {}, t('render.backdrop')), el('div', { className: 'cc-render-row' }, bgPick, bgClear, bgFile),
    el('label', {}, t('render.backdrop.strength'), bgStrength), bgNote);
  bgPick.addEventListener('click', () => bgFile.click());
  bgClear.addEventListener('click', () => { backdrop = null; bgFile.value = ''; bgClear.hidden = true; bgNote.textContent = t('render.backdrop.hint'); });
  bgFile.addEventListener('change', async () => {
    const f = bgFile.files && bgFile.files[0];
    if (!f) return;
    try {
      const bmp = await createImageBitmap(f);
      backdrop = { image: bmp, name: f.name };
      bgClear.hidden = false;
      bgNote.textContent = t('render.backdrop.on', { name: f.name, w: bmp.width, h: bmp.height });
    } catch { backdrop = null; bgClear.hidden = true; bgNote.textContent = t('render.backdrop.bad'); }
  });

  // the sun: the model's own date and time, or this render's
  let sunFs = null, ownIn = null, monSel = null, dayIn = null, timeIn = null, sunNote = null;
  if (msun) {
    const cur = settings.sun || msun;
    ownIn = el('input', { type: 'checkbox', checked: !!settings.sun, dataset: { renderSunOwn: '' } });
    monSel = el('select', { className: 'select-cc', 'aria-label': t('render.sun.month') }, Array.from({ length: 12 }, (_, i) => opt(String(i + 1), monthName(i + 1), String(cur.month))));
    dayIn = el('input', { type: 'number', min: '1', max: '31', step: '1', value: String(cur.day), 'aria-label': t('render.sun.day'), className: 'form-control form-control-sm' });
    timeIn = el('input', { type: 'time', step: '900', value: hourText(cur.hour), 'aria-label': t('render.sun.time'), className: 'form-control form-control-sm', dataset: { renderSunTime: '' } });
    const sunKey = msun.src === 'site' ? 'render.sun.site' : msun.src === 'assumed' ? 'render.sun.assumed' : 'render.sun.model';
    sunNote = el('p', { className: 'cc-render-note', dataset: { renderSunNote: '' } }, t(sunKey, { date: monthName(msun.month) + ' ' + msun.day, time: hourText(msun.hour), lat: Math.round((msun.lat ?? 0) * 10) / 10 }));
    sunFs = el('fieldset', {}, el('legend', {}, t('render.sun')), sunNote,
      el('label', { className: 'cc-render-check' }, ownIn, t('render.sun.own')),
      el('div', { className: 'cc-render-date' }, monSel, dayIn, timeIn));
  }

  // Warmth and Shadow softness of this lighting (light-tune.js): a slider with its number beside it
  const tuneRow = (key, label, min, max, step) => {
    const name = 'render' + key[0].toUpperCase() + key.slice(1);
    const range = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(settings[key]), 'aria-label': label, dataset: { [name]: '' } });
    const num = el('input', { type: 'number', min: String(min), max: String(max), step: '1', value: String(settings[key]), className: 'form-control form-control-sm', 'aria-label': label, dataset: { [name + 'Num']: '' } });
    range.addEventListener('input', () => { num.value = range.value; });
    num.addEventListener('input', (e) => { const v = Number(num.value); if (num.value !== '' && v >= min && v <= max) range.value = num.value; else e.stopPropagation(); });   // a half-typed number waits
    num.addEventListener('change', () => { const v = Number(num.value); if (num.value !== '' && Number.isFinite(v)) range.value = String(Math.min(max, Math.max(min, v))); num.value = range.value; });
    return { range, num, row: el('div', {}, el('span', {}, label), el('div', { className: 'cc-render-row' }, range, num)) };
  };
  // the slider's step is 1 so that a typed value is kept as typed
  const warmth = tuneRow('warmth', t('render.light.warmth'), WARM_MIN, WARM_MAX, 1), softness = tuneRow('softness', t('render.light.softness'), 0, 100, 1);
  const tuneFs = el('div', { dataset: { renderTune: '' } }, warmth.row, softness.row, el('p', { className: 'cc-render-note' }, t('render.light.hint')));

  // materials: a look per colour on screen
  const lookSel = new Map(), dispSel = new Map(), glowSel = new Map();
  const colors = o.colors ? o.colors().slice(0, 200) : [];
  const ownLook = new Map(colors.map((c) => [c.key, LOOK_KEYS.includes(c.look) ? c.look : 'matte']));
  const looksBox = el('div', { className: 'cc-render-looks', dataset: { renderLooks: '' } }, colors.map(({ key, faces, noGlow }) => {
    const sel = el('select', { className: 'select-cc', 'aria-label': t('render.look.for', { color: key === 'default' ? t('render.default') : key }), dataset: { renderLook: key } },
      LOOK_KEYS.filter((k) => !(noGlow && k === 'glow')).map((k) => opt(k, t('render.look.' + k), settings.looks[key] || ownLook.get(key))));
    lookSel.set(key, sel);
    // MW.521: Dispersion, for a look that lets light through (None | Glass | Crystal | Diamond | Own number)
    const d0 = parseDispersion(settings.disp && settings.disp[key]);
    const dSel = el('select', { className: 'select-cc', style: 'flex:1;min-width:8rem', 'aria-label': t('render.disp.for', { color: key === 'default' ? t('render.default') : key }), title: t('render.disp.tip'), dataset: { renderDisp: key } },
      DISP_KEYS.map((k) => opt(k, t('render.disp.' + k), d0 ? d0.kind : 'none')));
    const dAbbe = el('input', { type: 'number', min: String(ABBE_MIN), max: String(ABBE_MAX), step: '1', value: String(d0 && d0.kind === 'own' ? d0.abbe : 40), className: 'form-control form-control-sm', style: 'width:5rem', 'aria-label': t('render.disp.abbe'), title: t('render.disp.abbe.tip'), dataset: { renderDispAbbe: key } });
    dispSel.set(key, { sel: dSel, abbe: dAbbe });
    const dRow = el('div', { className: 'cc-render-disp', style: 'flex-basis:100%;display:flex;gap:.5rem;align-items:center', dataset: { renderDispRow: key } }, el('span', {}, t('render.disp')), dSel, dAbbe);
    // MW.1127: Glowing: a brightness (three named steps and a typed number, in cd/m²) and a note that fast mode lights nothing
    const g0 = parseGlow(settings.glow && settings.glow[key]) ?? GLOW_DEFAULT, kname = key === 'default' ? t('render.default') : key;
    const gStep = el('select', { className: 'select-cc', style: 'flex:1 1 9rem;min-width:9rem', 'aria-label': t('render.glow.step', { color: kname }), title: t('render.glow.tip'), dataset: { renderGlowStep: key } },
      [...Object.entries(GLOW_STEPS).map(([n, v]) => opt(String(v), t('render.glow.' + n) + ' · ' + v, String(g0))), opt('own', t('render.glow.custom'), Object.values(GLOW_STEPS).includes(g0) ? String(g0) : 'own')]);
    const gNum = el('input', { type: 'number', min: String(GLOW_MIN), max: String(GLOW_MAX), step: '10', value: String(g0), className: 'form-control form-control-sm', style: 'flex:none;width:6.5rem', 'aria-label': t('render.glow.for', { color: kname }), title: t('render.glow.tip'), dataset: { renderGlow: key } });
    glowSel.set(key, gNum);
    gStep.addEventListener('change', () => { if (gStep.value !== 'own') gNum.value = gStep.value; });
    gNum.addEventListener('input', () => { const v = String(parseGlow(gNum.value)); gStep.value = Object.values(GLOW_STEPS).map(String).includes(v) ? v : 'own'; });
    const gNote = el('span', { className: 'cc-render-note', style: 'flex-basis:100%', dataset: { renderGlowNote: key } }, t('render.glow.fast'));
    const gRow = el('div', { className: 'cc-render-glow', style: 'flex-basis:100%;display:flex;flex-wrap:wrap;gap:.5rem;align-items:center', dataset: { renderGlowRow: key } }, el('span', { style: 'flex:none;overflow:visible;text-overflow:clip;white-space:nowrap' }, t('render.glow.label')), gStep, gNum, el('span', { style: 'flex:none;overflow:visible;text-overflow:clip;white-space:nowrap' }, t('render.glow.unit')), gNote);
    const showGlow = () => { gRow.style.display = sel.value === 'glow' ? 'flex' : 'none'; gNote.hidden = modeSel.value !== 'fast'; };
    sel.addEventListener('change', showGlow); modeSel.addEventListener('change', showGlow); showGlow();
    const showDisp = () => { const on = LOOKS[sel.value] && LOOKS[sel.value].glass > 0; dRow.style.display = on ? 'flex' : 'none'; dAbbe.hidden = dSel.value !== 'own'; };
    sel.addEventListener('change', showDisp); dSel.addEventListener('change', showDisp); showDisp();
    return el('div', { className: 'cc-render-look' },
      el('span', { className: 'cc-render-swatch', style: 'background:' + (key === 'default' ? 'var(--sheet)' : key) }),
      el('span', { title: t('render.faces', { n: faces }) }, key === 'default' ? t('render.default') : key),
      sel, dRow, gRow);
  }));

  // the model's lamps (when the app lists them): switch each on or off and set its brightness; saved in the model
  const lamps = o.lamps ? o.lamps().slice(0, 100) : [];
  const lampsFs = lamps.length ? el('fieldset', { dataset: { renderLamps: '' } }, el('legend', {}, t('render.lamps')), el('p', { className: 'cc-render-note' }, t('render.lamps.hint')),
    el('div', { className: 'cc-render-looks' }, lamps.map((L) => {
      const on = el('input', { type: 'checkbox', checked: L.on, 'aria-label': t('render.lamp.on', { name: L.name }), dataset: { renderLampOn: String(L.key) } });
      const lm = el('input', { type: 'number', min: '1', max: '200000', step: '50', value: String(L.lumens), className: 'form-control form-control-sm', 'aria-label': t('render.lamp.lumens', { name: L.name }), dataset: { renderLampLumens: String(L.key) } });
      on.addEventListener('change', () => o.setLamp(L.key, { on: on.checked }));
      lm.addEventListener('change', () => { const v = Number(lm.value); if (Number.isFinite(v) && v > 0) o.setLamp(L.key, { lumens: v }); });
      // an IES light profile for every lamp of this name (path tracer on the graphics card)
      const iesFile = el('input', { type: 'file', accept: '.ies', className: 'visually-hidden' });
      const iesBtn = el('button', { type: 'button', className: 'btn-line btn-sm-cc', dataset: { renderLampIes: String(L.key) } }, '');
      const iesShow = () => { const v = settings.ies[L.name]; iesBtn.textContent = v ? t('render.ies.named', { file: v.file || 'IES' }) : t('render.ies.pick'); iesBtn.title = v ? t('render.ies.clear') : t('render.ies.hint'); };
      iesBtn.addEventListener('click', () => {
        if (settings.ies[L.name]) { const ies = { ...settings.ies }; delete ies[L.name]; settings = cleanSettings({ ...settings, ies }); o.save?.(settings); dropResume(); iesShow(); return; }
        iesFile.click();
      });
      iesFile.addEventListener('change', async () => {
        const f = iesFile.files && iesFile.files[0];
        iesFile.value = '';
        if (!f) return;
        if (f.size > IES_MAX_TEXT) { status.textContent = t('render.ies.too_big'); return; }
        const text = await f.text();
        try {
          const { readIes } = await import('./pt-ies.js');
          readIes(text);
        } catch (e) { status.textContent = t('render.ies.bad', { file: f.name, code: String(e?.code || 'bad_numbers') }); return; }
        if (!settings.ies[L.name] && Object.keys(settings.ies).length >= IES_MAX_LAMPS) { status.textContent = t('render.ies.many', { n: IES_MAX_LAMPS }); return; }
        settings = cleanSettings({ ...settings, ies: { ...settings.ies, [L.name]: { file: f.name, text } } });
        o.save?.(settings);
        dropResume();
        iesShow();
        status.textContent = t('render.ies.loaded', { file: f.name, name: L.name });
      });
      iesShow();
      return el('div', { className: 'cc-render-look' }, on, el('span', { title: L.name }, L.name), lm, iesBtn, iesFile);
    }))) : null;
  const pic = el('div', { className: 'cc-render-pic', dataset: { renderPic: '' } }, el('p', {}, gl.ok ? t('render.placeholder') : t('render.nogl')));
  const status = el('p', { className: 'cc-render-status', role: 'status', dataset: { renderStatus: '' } }, '');
  const media = mountMedia({ el, t, settings, SESSION, readCcvol, onStatus: (m) => { status.textContent = m; }, blocked: () => elemIn.checked || mixIn.checked, len: o.len });   // 0.7 RN.7: fog, a smoke or cloud volume, adaptive sampling
  const goBtn = el('button', { type: 'button', className: 'btn-plot btn-sm-cc', dataset: { renderGo: '' }, disabled: !gl.ok }, t('render.go'));
  const resumeBtn = el('button', { type: 'button', className: 'btn-line btn-sm-cc', dataset: { renderResume: '' }, hidden: true }, t('render.resume'));
  const saveBtn = el('button', { type: 'button', className: 'btn-line btn-sm-cc', dataset: { renderSave: '' }, disabled: true }, t('render.save'));
  // 0.7 RN.9: what Save writes, and reopening a render file
  const FORMATS = ['png', 'png16', 'jpeg', 'webp', 'exr', 'ccrender'], NEEDS_LAYERS = new Set(['png16', 'exr', 'ccrender']);
  const fmtSel = el('select', { className: 'select-cc', 'aria-label': t('render.out.format'), dataset: { renderFormat: '' } }, FORMATS.map((k) => opt(k, t('render.out.' + k), 'png')));
  const openFile = el('input', { type: 'file', accept: '.ccrender', className: 'visually-hidden', dataset: { renderOpenFile: '' } });
  const openBtn = el('button', { type: 'button', className: 'btn-line btn-sm-cc', dataset: { renderOpen: '' } }, t('render.out.open'));
  let lastSamples = 0;
  const syncFormats = () => { for (const op of fmtSel.options) op.disabled = NEEDS_LAYERS.has(op.value) && !layers; if (fmtSel.selectedOptions[0]?.disabled) fmtSel.value = 'png'; };
  const closeBtn = el('button', { type: 'button', className: 'btn-line btn-sm-cc', dataset: { renderClose: '' } }, t('render.close'));
  // 0.13 ORS4.44: keep a finished picture, compare it with the next with a sliding divider, copy it to the clipboard
  const keepBtn = el('button', { type: 'button', className: 'btn-line btn-sm-cc', dataset: { renderKeep: '' }, disabled: true }, t('render.keep'));
  const compareBtn = el('button', { type: 'button', className: 'btn-line btn-sm-cc', dataset: { renderCompareBtn: '' }, disabled: true, 'aria-pressed': 'false' }, t('render.compare'));
  const copyBtn = el('button', { type: 'button', className: 'btn-line btn-sm-cc', dataset: { renderCopy: '' }, disabled: true }, t('render.copy'));
  let kept = null;   // { blob, url, w, h }

  // 0.10 BK.12: scene presets. One click sets the sky, brightness, ground, edge lines, quality and sun; every setting stays below.
  const sceneBtns = SCENE_KEYS.map((k) => el('button', { type: 'button', className: 'btn-line btn-sm-cc', title: t('render.scene.' + k + '.tip'), 'aria-pressed': 'false', dataset: { renderScene: k } }, t('render.scene.' + k)));
  const sceneAuto = el('button', { type: 'button', className: 'btn-line btn-sm-cc', title: t('render.scene.auto.tip'), dataset: { renderSceneAuto: '' } }, t('render.scene.auto'));
  const sceneNote = el('p', { className: 'cc-render-note', dataset: { renderSceneNote: '' } }, '');
  const sceneFs = el('fieldset', { dataset: { renderScenes: '' } }, el('legend', {}, t('render.scene')), el('div', { className: 'cc-render-scenes' }, sceneBtns, sceneAuto), sceneNote);

  // 0.14 MW.390: the typed field of view, the ready cameras and the lights by name. The field of view is the app's own view camera
  // (the adapter's camera() / setCamera()); the box shows the horizontal angle, the camera keeps the vertical one.
  const camApi = typeof o.camera === 'function' && typeof o.setCamera === 'function';
  const fovIn = el('input', { type: 'number', min: String(FOV_MIN), max: String(FOV_MAX), step: '1', className: 'form-control form-control-sm', 'aria-label': t('render.fov'), dataset: { renderFov: '' } });
  const lensIn = el('input', { type: 'number', min: '1', max: '1000', step: '0.1', className: 'form-control form-control-sm', 'aria-label': t('render.fov.lens'), dataset: { renderLens: '' } });
  const fovNote = el('p', { className: 'cc-render-note', dataset: { renderFovNote: '' } }, t('render.fov.hint'));
  const keepIn = el('input', { type: 'checkbox', checked: settings.keepSize, dataset: { renderKeepSize: '' } });
  const keepLab = el('label', { className: 'cc-render-check', title: t('render.fov.keep.tip') }, keepIn, t('render.fov.keep'));
  const fovFs = el('fieldset', { hidden: !camApi, dataset: { renderFovBox: '' } }, el('legend', {}, t('render.fov')),
    el('div', { className: 'cc-render-date' }, el('label', {}, t('render.fov'), fovIn), el('label', {}, t('render.fov.lens'), lensIn)), keepLab, fovNote);
  const aspectNow = () => { try { const z = o.viewSize(); return Math.max(1, z.w) / Math.max(1, z.h); } catch { return 1.5; } };
  function readFov() {
    if (!camApi) return;
    try {
      const c = o.camera(), h = fovHFromV(c.fov, c.aspect || aspectNow());
      fovIn.value = String(Math.round(h * 10) / 10); lensIn.value = String(Math.round(lensFromFov(h) * 10) / 10);
      keepIn.disabled = c.persp === false;   // a parallel view has no perspective to change; the scale is kept either way the tick is set
    } catch { /* no camera yet: the boxes stay as they were */ }
  }
  /** A typed angle (or the lens it means): kept to 15..100, put on the view camera, both boxes shown again. */
  function typeFov(h) {
    if (!camApi || running) return;
    const r = clampFov(h), c = o.camera();
    const fov = fovVFromH(r.value, c.aspect || aspectNow());
    const next = { fov };
    if (keepIn.checked && c.eye && c.target) {
      const k = keepSizeEye(c.eye, c.target, c.fov, fov, c);
      if (k.why) {   // the moved camera would not fit: the angle stays at the last one that did
        readFov();
        status.textContent = t(k.why === 'near' ? 'render.fov.keep.near' : 'render.fov.keep.far', { fov: fovIn.value, want: Math.round(r.value * 10) / 10 });
        return;
      }
      if (Math.abs(fov - c.fov) > 1e-9) Object.assign(next, { eye: k.eye, keepUp: true, step: t('render.fov.undo') });
    }
    o.setCamera(next);
    readFov();
    fovNote.textContent = r.clamped ? t('render.fov.clamped', { min: FOV_MIN, max: FOV_MAX }) : t('render.fov.hint');
    status.textContent = t('render.fov.set', { fov: fovIn.value, lens: lensIn.value });
    dropResume();
  }
  fovIn.addEventListener('change', () => typeFov(fovIn.value === '' ? NaN : Number(fovIn.value)));
  lensIn.addEventListener('change', () => { const mm = Number(lensIn.value); typeFov(mm > 0 ? fovFromLens(mm) : NaN); });
  const readyBtns = SIDE_KEYS.map((k) => el('button', { type: 'button', className: 'btn-line btn-sm-cc', title: t('render.ready.tip'), dataset: { renderReady: k } }, t('render.ready.' + k)));
  const readyFs = el('fieldset', { hidden: !camApi, dataset: { renderReadyCams: '' } }, el('legend', {}, t('render.ready')), el('div', { className: 'cc-render-scenes' }, readyBtns), el('p', { className: 'cc-render-note' }, t('render.ready.note')));
  /** Put the view camera at a ready camera for the model's box and save it as a scene of that name. */
  async function useReady(side) {
    if (!camApi || running) return;
    const sc = o.scene(settings);
    const c0 = o.camera(), aspect = c0.aspect || aspectNow();
    let rc = null;
    try {
      let front = null;
      try { front = o.front?.() || null; } catch { front = null; }
      rc = readyForScene(side, sc, c0, { aspect, front });
    } finally { sc.dispose?.(); }
    if (!rc) { status.textContent = t('render.ready.nobox'); return; }
    o.setCamera({ eye: rc.eye, target: rc.target, fov: rc.fov, persp: true });
    twoIn.checked = rc.twoPoint;
    syncForm(); settings = readForm(); o.save?.(settings);   // MW.1621: first, so that the view saved below holds two-point as set
    const name = t('render.ready.' + side);
    let saved = null;
    try { saved = (await o.addScene?.(name)) ?? null; } catch { saved = null; }
    dropResume(); readFov();
    status.textContent = t('render.ready.done', { name: saved || name });
  }
  for (const b of readyBtns) b.addEventListener('click', () => useReady(b.dataset.renderReady));
  const lightBtns = LIGHT_KEYS.map((k) => el('button', { type: 'button', className: 'btn-line btn-sm-cc', title: t('render.light.' + k + '.tip'), 'aria-pressed': 'false', dataset: { renderLight: k } }, t('render.light.' + k)));
  const lightNote = el('p', { className: 'cc-render-note', dataset: { renderLightNote: '' } }, '');
  const lightFs = el('fieldset', { dataset: { renderLights: '' } }, el('legend', {}, t('render.light')), el('div', { className: 'cc-render-scenes' }, lightBtns), lightNote);
  const siteNow = () => (msun ? { month: msun.month, day: msun.day, lat: msun.lat, lon: msun.lon, tz: msun.tz } : {});
  /** A named light: sky, sun (height and direction) and brightness together, kept editable below; Night also lights the lamps. */
  function useLight(key) {
    if (running) return;
    const s = lightSettings(key, readForm(), siteNow());
    skySel.value = s.sky; expIn.value = String(s.exposure); groundIn.checked = s.ground; edgesIn.checked = s.edges; qualSel.value = s.quality;
    if (ownIn) {
      ownIn.checked = !!s.sun;
      const d = s.sun || msun;
      monSel.value = String(d.month); dayIn.value = String(d.day); timeIn.value = hourText(d.hour);
    } else settings = { ...settings, sun: s.sun };
    let extra = '';
    if (key === 'night') {
      try {
        if (o.lamps && o.setLamp) { const L = o.lamps(); for (const l of L) if (!l.on) o.setLamp(l.key, { on: true }); extra = L.length ? t('render.light.lamps', { n: L.length }) : t('render.light.nolamps'); }
        else if (o.nightLamps) { const r = o.nightLamps(); extra = r && r.total ? t('render.light.lamps', { n: r.total }) : t('render.light.nolamps'); }
      } catch { extra = ''; }
    }
    syncForm(); settings = readForm(); o.save?.(settings); dropResume();
    status.textContent = t('render.light.set', { name: t('render.light.' + key) }) + (extra ? ' ' + extra : '');
  }
  for (const b of lightBtns) b.addEventListener('click', () => useLight(b.dataset.renderLight));
  /** Which named light the form's values are now: its button is pressed. */
  function syncLight() {
    let cur = '';
    try { cur = lightOf(readForm(), siteNow()); } catch { cur = ''; }
    for (const b of lightBtns) b.setAttribute('aria-pressed', String(b.dataset.renderLight === cur));
    lightNote.textContent = cur ? t('render.light.' + cur + '.tip') : t('render.light.own');
    lightFs.dataset.renderLights = cur;
  }

  // 0.14 MW.362: Keep the copy up to date (USD / glTF file engines): the tick is chosen before Save so the file picker can run at the click
  const canKeep = typeof globalThis.showSaveFilePicker === 'function';
  const keepOn = el('input', { type: 'checkbox', disabled: !canKeep, dataset: { renderKeepOn: '' } });
  const keepWhen = el('select', { className: 'select-cc', disabled: !canKeep, dataset: { renderKeepWhen: '' } }, el('option', { value: 'save' }, t('render.keep.when.save')), el('option', { value: 'pause' }, t('render.keep.when.pause')));
  const keepSecs = el('input', { type: 'number', min: String(SECS_MIN), max: String(SECS_MAX), value: String(SECS_DEFAULT), className: 'form-control form-control-sm', 'aria-label': t('render.keep.secs'), disabled: !canKeep, dataset: { renderKeepSecs: '' } });
  const keepNow = el('button', { type: 'button', className: 'btn-line btn-sm-cc', dataset: { renderKeepNow: '' } }, t('render.keep.write'));
  const keepStop = el('button', { type: 'button', className: 'btn-line btn-sm-cc', dataset: { renderKeepStop: '' } }, t('render.keep.stop'));
  const keepResume = el('button', { type: 'button', className: 'btn-line btn-sm-cc', dataset: { renderKeepResume: '' } }, '');
  const keepNote = el('p', { className: 'cc-render-note', dataset: { renderKeepNote: '' } }, canKeep ? '' : t('render.keep.nohandle'));
  const keepFs = el('fieldset', { hidden: true, dataset: { renderKeepCopy: '' } }, el('legend', {}, t('render.keep.copy')),
    el('label', { className: 'cc-render-check' }, keepOn, t('render.keep.copy')), el('label', {}, t('render.keep.when'), keepWhen), el('label', {}, t('render.keep.secs'), keepSecs),
    el('div', {}, keepNow, keepStop, keepResume), keepNote);

  // MW.1621: the saved view that is open: its name, Save to this view, Clear from this view, and files it names that are not loaded
  const viewLine = el('p', { className: 'cc-render-note', role: 'status', dataset: { renderViewLine: '' } }, '');
  const viewSaveBtn = el('button', { type: 'button', className: 'btn-line btn-sm-cc', dataset: { renderViewSave: '' } }, VW('render.view.save'));
  const viewClearBtn = el('button', { type: 'button', className: 'btn-line btn-sm-cc', dataset: { renderViewClear: '' } }, VW('render.view.clear'));
  const viewMissing = el('div', { dataset: { renderViewMissing: '' } });
  const viewWhere = el('p', { className: 'cc-render-note', dataset: { renderViewWhere: '' } }, VW('render.view.where'));   // MW.1789
  const viewFs = el('fieldset', { hidden: true, dataset: { renderView: '' } }, el('legend', {}, VW('render.view.h')), viewLine, viewWhere,
    el('div', { className: 'cc-render-row' }, viewSaveBtn, viewClearBtn), viewMissing);
  viewSaveBtn.addEventListener('click', async () => { settings = readForm(); o.save?.(settings); await o.view.save(); syncView(); });
  viewClearBtn.addEventListener('click', async () => { await o.view.clear(); syncView(); });
  let viewMarks = [], missingShown = '';
  /** The group headings that get the "from the view" mark. */
  const markAt = () => [skySel.closest('label'), expIn.closest('label'), camFs.querySelector('legend'), postFs.querySelector('legend'), sunFs?.querySelector('legend'), tuneFs, media.fs.querySelector('legend'), groundIn.closest('label')];
  function syncView() {
    const st = o.view?.state() || null;
    viewFs.hidden = !st;
    viewWhere.hidden = !st?.kept;
    for (const m of viewMarks) m.remove();
    viewMarks = [];
    if (!st) { viewMissing.replaceChildren(); missingShown = ''; return; }
    viewLine.textContent = VW(st.changed ? 'render.view.changed' : st.kept ? 'render.view.kept' : 'render.view.none', { name: st.name });
    viewClearBtn.disabled = !st.kept;
    const own = st.kept || st.changed;
    if (own) for (const at of markAt()) { if (!at) continue; const m = el('span', { className: 'cc-render-viewmark', dataset: { renderViewMark: '' } }, VW('render.view.mark')); at.append(m); viewMarks.push(m); }
    const s = settings, sky = SKIES[s.sky] || {};
    const list = !own ? [] : [
      sky.hdri && s.hdriName && SESSION.hdri?.name !== s.hdriName ? ['sky', s.hdriName, () => hdriFile.click()] : null,
      (sky.hdri || sky.physical) && s.horizonName && SESSION.horizon?.name !== s.horizonName ? ['horizon', s.horizonName, () => horFile.click()] : null,
      s.post.lutName && SESSION.lut?.name !== s.post.lutName ? ['lut', s.post.lutName, () => lutFile.click()] : null,
      s.volume.on && s.volume.kind === 'file' && s.volume.name && SESSION.volume?.name !== s.volume.name ? ['volume', s.volume.name, () => media.pick()] : null,
    ].filter(Boolean);
    const key = JSON.stringify(list.map((x) => [x[0], x[1]]));
    if (key === missingShown) return;   // the buttons stay while the form changes (a click is not lost)
    missingShown = key;
    viewMissing.replaceChildren(...list.map(([kind, file, pick]) => {
      const b = el('button', { type: 'button', className: 'btn-line btn-sm-cc', dataset: { renderViewPick: kind } }, VW('render.view.pick', { file }));
      b.addEventListener('click', pick);
      return el('div', {}, el('p', { className: 'cc-render-note' }, VW('render.view.missing.' + kind, { file })), b);
    }));
  }
  /** MW.1621: another saved view's values into the controls (the output settings stay as they are). */
  function viewToForm() {
    const s = settings;
    skySel.value = s.sky; expIn.value = String(s.exposure); groundIn.checked = s.ground;
    turbIn.value = String(s.turbidity); cloudIn.value = String(s.cloudCover); cloudSizeIn.value = String(s.cloudSize); cloudSeedIn.value = String(s.cloudSeed); blueIn.value = String(s.blueOverhead);
    rotIn.value = String(s.envRotation); envExpIn.value = String(s.envExposure); horTurnIn.value = String(s.horizonTurn); horTopIn.value = String(s.horizonTop);
    projSel.value = s.projection; expModeSel.value = s.exposureMode; fSel.value = String(s.fstop); shSel.value = String(s.shutter); isoSel.value = String(s.iso);
    dofIn.checked = s.dof; focusIn.value = s.focus ? String(s.focus) : ''; bladeSel.value = String(s.blades); twoIn.checked = s.twoPoint; wbIn.value = String(s.whiteBalance); keepIn.checked = s.keepSize;
    for (const [c, k] of [[warmth, 'warmth'], [softness, 'softness']]) { c.range.value = String(s[k]); c.num.value = String(s[k]); }
    if (ownIn) {
      ownIn.checked = !!s.sun;
      const d = s.sun || msun;
      monSel.value = String(d.month); dayIn.value = String(d.day); timeIn.value = hourText(d.hour);
    }
    postToForm();
    media.load(s);
  }
  const offView = o.view?.onChange((kind) => {
    if (kind === 'open') { settings = cleanSettings({ ...settings, ...o.view.settings() }); viewToForm(); syncForm(); dropResume(); }
    else if (kind === 'edit') syncView();
  });

  const form = el('form', { className: 'cc-render-form', method: 'dialog' },
    viewFs,
    sceneFs,
    lightFs,
    readyFs,
    fovFs,
    el('label', {}, t('render.engine'), engineSel),
    engineNote,
    keepFs,
    engineFs,
    el('label', { dataset: { renderModeRow: '' } }, t('render.mode'), modeSel),
    modeNote,
    minRow,
    el('label', {}, t('render.size'), sizeSel),
    plantSel ? el('label', {}, t('render.planting'), plantSel) : null,
    el('label', {}, t('render.quality'), qualSel),
    el('label', {}, t('render.sky'), skySel),
    turbRow,
    cloudRows,
    hdriRows,
    horRows,
    skyNote,
    sunFs,
    tuneFs,
    el('label', {}, el('span', {}, t('render.exposure'), ' ', expOut), expIn),
    camFs,
    media.fs,
    el('label', { className: 'cc-render-check' }, groundIn, t('render.ground')),
    scanFs,
    bgFs,
    el('label', { className: 'cc-render-check' }, edgesIn, t('render.edges')),
    postFs,
    layersFs,
    mixPanel,
    queueFs,
    colors.length ? el('fieldset', {}, el('legend', {}, t('render.looks')), el('p', { className: 'cc-render-note' }, t('render.looks.hint')), looksBox) : null,
    lampsFs);
  form.addEventListener('submit', (e) => e.preventDefault());
  const dlg = el('dialog', { className: 'cc-render', 'aria-labelledby': 'cc-render-h', dataset: { renderDialog: '' } },
    el('div', { className: 'cc-render-head' }, el('h2', { id: 'cc-render-h' }, t('render.title'))),
    el('div', { className: 'cc-render-body' }, pic, form),
    el('div', { className: 'cc-render-foot' }, status, goBtn, resumeBtn, fmtSel, saveBtn, copyBtn, keepBtn, compareBtn, openBtn, openFile, closeBtn));

  /** The outside engine's own fields (its `settings` list) → {engineId: {key: value}} for the engine now chosen. */
  function readEngineOpts() {
    const id = engineSel.value, row = engineRows.find((r) => r.id === id);
    if (!row || !row.settings.length) return {};
    const cur = {};
    for (const f of row.settings) { const i = engineFs.querySelector('[data-engine-field="' + f.key + '"]'); if (i) cur[f.key] = f.type === 'check' ? i.checked : f.type === 'number' ? Number(i.value) : i.value; }
    return { [id]: cleanEngineOpts(cur, row.settings) };
  }
  /** Fill the Engine select from the registry: unavailable engines stay listed, with the reason (D1). */
  async function loadEngines() {
    if (where === 'studio' && !o.engines) { try { (await import('./engine-unreal.js')).registerUnreal(registry, globalThis); } catch { /* the engines Studio has are simply not listed */ } }   // 0.8 RE.5 (no Blender: rule 43, RE.4 decided 2026-10-30)
    if (!o.engines) { try { (await import('./engine-unreal.js')).registerUnrealFile(registry); } catch { /* the Unreal folder file is simply not listed */ } }   // 0.8 RE.5 the folder as a zip, web and Studio
    if (!o.engines) { try { await (await import('./engine-open.js')).registerOpenIn(registry, globalThis); } catch { /* Open in … is simply not listed */ } }   // 0.8 RE.6
    engineRows = await registry.describe(t);
    const want = settings.engine || defaultEngine(globalThis.localStorage) || engineFor(settings);
    const cur = engineRows.some((r) => r.id === want) ? want : engineFor(settings);
    engineSel.replaceChildren(...engineRows.map((r) => {
      const why = r.saveOnly ? t('render.engine.why.save_only') : r.ok ? '' : t('render.engine.why.' + (r.why || 'unknown'), { name: r.name });
      const op = opt(r.id, r.name + (why ? ' — ' + why : ''), cur);
      op.disabled = !r.ok && !r.saveOnly;
      return op;
    }));
    engineSel.value = cur;
    if (cur !== settings.engine && !BUILTIN.includes(cur)) { settings = { ...settings, engine: cur }; }
    if (BUILTIN.includes(cur)) modeSel.value = modeFor(cur);
    drawEngineFields();
    syncForm();
  }
  function drawEngineFields() {
    const row = engineRows.find((r) => r.id === engineSel.value);
    engineFs.replaceChildren();
    engineFs.hidden = !row || !row.settings.length;
    if (engineFs.hidden) return;
    const mine = cleanEngineOpts((settings.engineOpts || {})[row.id], row.settings);
    engineFs.append(el('legend', {}, t('render.engine.opts', { name: row.name })), ...row.settings.map((f) => {
      const lab = f.labelKey ? t(f.labelKey) : f.label || f.key;
      const input = f.type === 'select' ? el('select', { className: 'select-cc', dataset: { engineField: f.key } }, f.options.map((p) => opt(String(p.value), p.labelKey ? t(p.labelKey) : p.label || String(p.value), String(mine[f.key]))))
        : f.type === 'check' ? el('input', { type: 'checkbox', checked: !!mine[f.key], dataset: { engineField: f.key } })
        : el('input', { type: f.type === 'number' ? 'number' : 'text', value: String(mine[f.key] ?? ''), min: f.min, max: f.max, step: f.step, className: 'form-control form-control-sm', dataset: { engineField: f.key } });
      return el('label', f.type === 'check' ? { className: 'cc-render-check' } : {}, ...(f.type === 'check' ? [input, lab] : [lab, input]));
    }));
  }
  const readForm = () => {
    const s = {
      planting: plantSel ? plantSel.value : settings.planting,
      mode: modeSel.value, engine: engineSel.value && !BUILTIN.includes(engineSel.value) ? engineSel.value : '', engineOpts: { ...settings.engineOpts, ...readEngineOpts() }, minutes: Number(minSel.value),
      size: sizeSel.value, quality: qualSel.value, sky: skySel.value, exposure: Number(expIn.value), edges: edgesIn.checked, ground: groundIn.checked,
      scans: scanOn.checked, dotSize: Number(dotIn.value) || 0,
      sun: null, looks: {}, glow: {}, disp: {},
      warmth: Number(warmth.range.value), softness: Number(softness.range.value),
      turbidity: Number(turbIn.value), cloudCover: Number(cloudIn.value), cloudSize: Number(cloudSizeIn.value), cloudSeed: Number(cloudSeedIn.value), blueOverhead: Number(blueIn.value), envRotation: Number(rotIn.value), envExposure: Number(envExpIn.value),
      hdriName: settings.hdriName, horizonName: settings.horizonName, horizonTurn: Number(horTurnIn.value), horizonTop: Number(horTopIn.value), ies: settings.ies, keepCopy: settings.keepCopy,
      projection: projSel.value, exposureMode: expModeSel.value, fstop: Number(fSel.value), shutter: Number(shSel.value), iso: Number(isoSel.value),
      dof: dofIn.checked, focus: Number(focusIn.value) || 0, blades: Number(bladeSel.value), bladeRot: settings.bladeRot,
      twoPoint: twoIn.checked, whiteBalance: Number(wbIn.value), keepSize: keepIn.checked,
      elements: elemIn.checked, lightMix: mixIn.checked, denoise: denoiseIn.checked, denoiseOn: dnOnSel.value, mix: settings.mix, mixPresets: settings.mixPresets, post: settings.post,
      ...media.read(),
    };
    if (ownIn && ownIn.checked) {
      const [hh, mm] = (timeIn.value || '12:00').split(':').map(Number);
      s.sun = { month: Number(monSel.value), day: Number(dayIn.value), hour: (hh || 0) + (mm || 0) / 60 };
    }
    else if (!ownIn) s.sun = settings.sun;   // no sun controls in this app: a preset's sun stays
    for (const [k, sel] of lookSel) if (sel.value !== ownLook.get(k)) s.looks[k] = sel.value;
    // keep looks of colours not on screen now (hidden tags, other scenes)
    for (const [k, val] of Object.entries(settings.looks)) if (!lookSel.has(k)) s.looks[k] = val;
    for (const [k, num] of glowSel) if ((s.looks[k] || ownLook.get(k)) === 'glow') s.glow[k] = Number(num.value) || GLOW_DEFAULT;   // MW.1127
    for (const [k, val] of Object.entries(settings.glow || {})) if (!glowSel.has(k)) s.glow[k] = val;
    for (const [k, { sel: dS, abbe }] of dispSel) {   // MW.521
      const look = s.looks[k] || ownLook.get(k);
      if (LOOKS[look] && LOOKS[look].glass > 0 && dS.value !== 'none') s.disp[k] = dS.value === 'own' ? 'own:' + (Number(abbe.value) || 40) : dS.value;
    }
    for (const [k, val] of Object.entries(settings.disp || {})) if (!dispSel.has(k)) s.disp[k] = val;
    return cleanSettings(s);
  };
  const syncForm = () => {
    const ext = isOutside();
    if (!ext && engineSel.value && modeSel.value !== modeFor(engineSel.value)) modeSel.value = modeFor(engineSel.value);
    const erow = engineRows.find((r) => r.id === engineSel.value);
    engineNote.textContent = erow ? (erow.saveOnly ? t('render.engine.note.save_only', { name: erow.name }) : erow.ok && erow.version ? t('render.engine.note.version', { name: erow.name, version: erow.version }) : '') : '';
    modeSel.closest('label').hidden = ext;
    keepShow();
    if (!running && typeof goBtn !== 'undefined') goBtn.textContent = goLabel();
    const hq = modeSel.value === 'hq';
    minRow.hidden = !hq;
    modeNote.textContent = ext ? '' : t(hq ? 'render.mode.hq.note' : 'render.mode.fast.note');
    edgesIn.closest('label').hidden = hq;
    const ev = Number(expIn.value);
    expOut.value = (ev > 0 ? '+' : '') + ev;
    const sk = SKIES[skySel.value] || {};
    turbRow.hidden = !sk.physical;
    cloudRows.hidden = !sk.physical;
    cloudOut.value = cloudIn.value + '%';
    blueOut.value = blueIn.value + '%';
    cloudSizeOut.value = cloudSizeIn.value + '%';
    // the sky's Turn also turns the clouds: with clouds in the physical sky it shows alone (the picture's button and brightness do not)
    const turnClouds = !!sk.physical && Number(cloudIn.value) > 0;
    hdriRows.hidden = !sk.hdri && !turnClouds;
    tuneFs.hidden = ext;   // other engines light the scene their own way
    for (const x of [hdriBtn.parentElement, envExpIn.parentElement]) x.hidden = !sk.hdri;
    skyNote.hidden = !(sk.physical || sk.hdri);
    horRows.hidden = !(sk.physical || sk.hdri);
    horTurnOut.value = horTurnIn.value + '°';
    horTopOut.value = horTopIn.value + '°';
    horClear.hidden = !(SESSION.horizon || settings.horizonName);
    horName.textContent = SESSION.horizon && SESSION.horizon.name === settings.horizonName ? SESSION.horizon.name : settings.horizonName ? t('render.horizon.again', { file: settings.horizonName }) : t('render.horizon.none');
    turbOut.value = String(Number(turbIn.value));
    rotOut.value = rotIn.value + '°';
    const ee = Number(envExpIn.value);
    envExpOut.value = (ee > 0 ? '+' : '') + ee;
    media.sync(hq, settings);
    layersFs.hidden = !hq || ext;
    dnOnSel.disabled = !denoiseIn.checked || !!running;
    postFs.hidden = !hq || ext;
    queueFs.hidden = !hq;
    camRow.hidden = expModeSel.value !== 'camera';
    dofRow.hidden = !dofIn.checked || !hq;
    // exposure from the camera works in every mode; the projection, lens, two-point view and white balance need the path tracer
    for (const x of [projSel.closest('label'), dofIn.closest('label'), twoIn.closest('label'), wbIn.closest('label'), camFs.querySelector('[data-render-camera-note]')]) x.hidden = !hq;
    evOut.value = t('render.cam.ev', { ev: (Math.round(ev100({ fstop: Number(fSel.value), shutter: Number(shSel.value), iso: Number(isoSel.value) }) * 10) / 10).toString() });
    wbOut.value = t('render.cam.wb.k', { k: wbIn.value });
    hdriName.textContent = SESSION.hdri && (!settings.hdriName || SESSION.hdri.name === settings.hdriName) ? SESSION.hdri.name : settings.hdriName ? t('render.hdri.again', { file: settings.hdriName }) : t('render.hdri.none');
    if (ownIn) for (const x of [monSel, dayIn, timeIn]) x.disabled = !ownIn.checked || !!running;
    syncScene();
    syncView();
  };
  /** Which preset the form's values are now: its button is pressed; none = the person's own settings. */
  function syncScene() {
    let cur = '';
    try { cur = sceneOf(readForm()); } catch { cur = ''; }
    for (const b of sceneBtns) b.setAttribute('aria-pressed', String(b.dataset.renderScene === cur));
    sceneNote.textContent = cur ? t('render.scene.' + cur + '.note') : t('render.scene.own');
    sceneFs.dataset.renderScenes = cur;
    syncLight();
  }
  /** A preset's values into the form's own controls (so they stay editable), then saved like any other change. */
  function useScene(key) {
    if (running) return;
    const s = applyScene(key, readForm(), { lat: msun?.lat ?? 0 });
    skySel.value = s.sky; expIn.value = String(s.exposure); groundIn.checked = s.ground; edgesIn.checked = s.edges; qualSel.value = s.quality;
    if (ownIn) {
      ownIn.checked = !!s.sun;
      const d = s.sun || msun;
      monSel.value = String(d.month); dayIn.value = String(d.day); timeIn.value = hourText(d.hour);
    } else settings = { ...settings, sun: s.sun };
    syncForm(); settings = readForm(); o.save?.(settings); dropResume();
    status.textContent = t('render.scene.set', { name: t('render.scene.' + key) });
  }
  /** The preset for this view: a section cut → Section view, the camera inside the model → Interior, else Exterior. */
  function hintsNow() {
    try {
      if (o.viewHints) return o.viewHints();
      const z = o.viewSize(), sc = o.scene(settings);
      try { return viewHints(sc, Math.max(1, z.w) / Math.max(1, z.h)); } finally { sc.dispose?.(); }
    } catch { return {}; }
  }
  for (const b of sceneBtns) b.addEventListener('click', () => useScene(b.dataset.renderScene));
  sceneAuto.addEventListener('click', () => useScene(defaultScene(hintsNow())));
  engineSel.addEventListener('change', () => {
    if (!BUILTIN.includes(engineSel.value)) settings = { ...settings, engine: engineSel.value };
    else { modeSel.value = modeFor(engineSel.value); settings = { ...settings, engine: '' }; }
    saveDefaultEngine(globalThis.localStorage, engineSel.value);
    drawEngineFields();
  });
  for (const ev of ['input', 'change']) modeSel.addEventListener(ev, () => { if (BUILTIN.includes(engineSel.value) || !engineSel.value) engineSel.value = modeSel.value === 'hq' ? 'pt' : 'fast'; });   // before the form's own listener puts Mode back
  form.addEventListener('input', () => { syncForm(); settings = readForm(); o.save?.(settings); dropResume(); });
  form.addEventListener('change', () => { syncForm(); settings = readForm(); o.save?.(settings); dropResume(); });
  syncForm();
  readFov();
  if (!o.settings) useScene(defaultScene(hintsNow()));   // BK.12, nothing remembered yet: start from the preset this view asks for
  loadEngines();

  /** The Render button's words: "Send to …" / "Open in …" / "Save for …" for engines that do not draw the picture here. */
  function goLabel() {
    const r = engineRows.find((x) => x.id === engineSel.value);
    if (!r || BUILTIN.includes(r.id)) return t('render.go');
    if (registry.get(r.id)?.saveAs) return t('render.engine.go.file', { name: r.name });
    return r.saveOnly ? t('render.engine.go.save', { name: r.name }) : r.kind === 'link' ? t('render.engine.go.link', { name: r.name }) : r.kind === 'open' ? t('render.engine.go.open', { name: r.name }) : t('render.go');
  }
  const setRunning = (on) => {
    for (const x of form.querySelectorAll('input, select, button')) x.disabled = on;
    goBtn.textContent = on ? t('render.stop') : goLabel();
    goBtn.className = (on ? 'btn-line' : 'btn-plot') + ' btn-sm-cc';
    saveBtn.disabled = on || !lastBlob;
    syncKeep(on);
    fmtSel.disabled = on; openBtn.disabled = on;
    resumeBtn.disabled = on;
    if (on) resumeBtn.hidden = true;
    syncForm();
  };

  const engineLine = (r) => (r.engine === 'webgpu' ? ' ' + t('render.engine.webgpu') : r.engine === 'webgl' ? ' ' + t(r.fallback && r.fallback !== 'no-webgpu' ? 'render.engine.webgl.failed' : 'render.engine.webgl') : '');
  /** Show a finished (or stopped) result and its status line. */
  const finish = (r, hq, sunUp) => {
    layers = r.layers || null;
    lastSamples = r.passes || 0;
    showKey = 'beauty';
    buildMixPanel();
    syncFormats();
    if (layers && Object.keys(settings.mix).length && r.blob) {
      // a mix chosen earlier applies to the new picture too
      lastBlob = r.blob;
      recompose();
    } else if (r.blob) {
      lastBlob = r.blob;
      if (lastPic) URL.revokeObjectURL(lastPic);
      lastPic = URL.createObjectURL(r.blob);
      pic.replaceChildren(el('img', { src: lastPic, alt: t('render.alt'), width: String(r.w), height: String(r.h), dataset: { renderImage: '' } }));
    }
    const s = (r.ms / 1000).toFixed(1);
    const adNote = r.adaptive ? ' ' + t(r.adaptive.converged ? 'render.adaptive.converged' : 'render.adaptive.done', { avg: r.adaptive.avg, max: r.adaptive.max }) : '';
    const dnNote = r.layers && r.layers.denoised ? ' ' + t(r.layers.denoiseEngine === 'cpu' ? 'render.denoise.done.cpu' : 'render.denoise.done') : r.layers && r.layers.denoiseError ? ' ' + (r.layers.denoiseError === 'no_gpu' ? t('render.denoise.nogpu') : r.layers.denoiseError === 'cancelled' ? t('render.denoise.stopped') : t('render.denoise.failed', { code: r.layers.denoiseError }))
      : hq && r.engine === 'webgl' && settings.denoise && settings.denoiseOn !== 'auto' ? ' ' + t('render.denoise.webgl') : '';
    status.textContent = (r.budget ? t('render.budget', { passes: r.passes, s })
      : r.stopped ? (r.passes ? t(hq ? 'render.hq.stopped' : 'render.stopped', { passes: r.passes, s }) : t('render.stopped.none'))
      : t(hq ? 'render.hq.done' : 'render.done', { w: r.w, h: r.h, passes: r.passes, s })) + (hq ? engineLine(r) : '') + (sunUp ? '' : ' ' + t('render.sun.down')) + (hq && SKIES[settings.sky]?.hdri && !hdriFor(settings) ? ' ' + t('render.hdri.missing') : '') + adNote + dnNote;
    if (r.resume) { resumable = r; resumeBtn.hidden = false; }
    single = null; syncKeep(false);
  };
  const progressTo = (w, h, n, hq) => {
    let shown = null;
    return (f, canvas) => {
      if (!shown) { shown = el('canvas', { width: w, height: h, 'aria-label': t('render.alt'), role: 'img' }); pic.replaceChildren(shown); }
      shown.getContext('2d').drawImage(canvas, 0, 0);
      status.textContent = t(hq ? 'render.hq.progress' : 'render.progress', { done: Math.round(f * n), n });
    };
  };
  // MW.1159: the denoiser's own stop: a Stop pressed while it works ends it, even when an earlier Stop had ended the render
  let dnStop = null, dnBusy = false;
  const denoiseOpts = () => {
    const ctl = dnStop = new AbortController();
    dnBusy = false;
    return { denoiseSignal: ctl.signal, onDenoise: (f) => { dnBusy = true; if (!ctl.signal.aborted) status.textContent = t('render.denoise.progress', { pct: Math.round(f * 100) }); } };
  };
  const stopRun = () => { if (dnBusy) dnStop?.abort(); running.abort(); };
  let lastSunUp = true;
  async function resume() {
    if (!resumable || running) return;
    const r0 = resumable;
    resumable = null;
    running = new AbortController();
    setRunning(true);
    const snd = await startSound();
    let outcome = 'done';
    const stopCtl = running;
    try {
      const n = QUALITY[settings.quality];
      const r = await r0.resume({ signal: running.signal, onProgress: progressTo(r0.w, r0.h, n, true), seconds: settings.minutes * 60, ...denoiseOpts() });
      finish(r, true, lastSunUp);
    } catch (e) {
      r0.release?.(); outcome = 'thrown';
      status.textContent = t('render.failed', { error: String(e?.message || e) });
    } finally {
      snd.end(stopCtl.signal.aborted ? 'stopped' : outcome);
      running = null;
      setRunning(false);
    }
  }
  // ---- 0.14 MW.362: Keep the copy up to date ----
  let keptHandle = null;
  /** The browser writes to a swap file and swaps it in on close, so the other program never reads half a file. */
  async function writeHandle(fh, blob) {
    if (typeof fh.queryPermission === 'function') {
      let p = await fh.queryPermission({ mode: 'readwrite' });
      if (p === 'prompt' && typeof fh.requestPermission === 'function') p = await fh.requestPermission({ mode: 'readwrite' });
      if (p !== 'granted') throw new Error(t('render.keep.perm'));
    }
    const wr = await fh.createWritable();
    try { await wr.write(blob); await wr.close(); } catch (e) { try { await wr.abort(); } catch { /* already closed */ } throw e; }
  }
  function keepSay(s) {
    if (!o.say) return;
    if (s.error) o.say(t('render.keep.stopped', { file: s.file, reason: s.error }));
    else if (s.on && s.lastAt && !s.running) o.say(t('render.keep.written', { file: s.file, time: new Date(s.lastAt).toLocaleTimeString(locale ? locale() : undefined, { hour12: false }) }) + (s.widened ? ' ' + t('render.keep.widened', { s: s.pause }) : ''));
    else if (!s.on && s.file && !s.error && keepWasOn) o.say(t('render.keep.off', { file: s.file }));
    keepWasOn = s.on;
  }
  let keepWasOn = false;
  if (!keeper.sayHooked && o.say) { keeper.sayHooked = true; keeper.subscribe(keepSay); }
  function startKeep(fh, eng, base, w, h) {
    const cfg = cleanKeep({ file: fh.name, format: eng.id === 'open.glb' ? 'glb' : 'usd', when: keepWhen.value, secs: Number(keepSecs.value) });
    const kind = cfg.format;
    const write = async () => {
      const pkg = await o.handoff(settings, { w, h, glb: kind === 'glb' });
      const out = await eng.saveAs(pkg, { base, opts: {} });
      await writeHandle(fh, out.blob);
    };
    keeper.start(cfg, write); keeper.forBase = o.keepKey ? o.keepKey() : base;   // the apps tell the link about saves of this model only
    settings.keepCopy = cfg; o.save?.(settings);
    keepShow();
  }
  /** The kept copy's controls: shown for the two file engines; Resume when the model file remembers one that is not running. */
  function keepShow() {
    const row = engineRows.find((r) => r.id === engineSel.value), eng = row && registry.get(row.id);
    keepFs.hidden = !(eng && eng.saveAs);
    const st = keeper.state(), mine = settings.keepCopy || null;
    keepResume.hidden = !(mine && !st.on && !st.error) || !canKeep;
    keepResume.textContent = mine ? t('render.keep.resume', { file: mine.file }) : '';
    keepNow.hidden = keepStop.hidden = !(st.file && (st.on || st.error));
    if (mine && !keepFs.dataset.seeded) { keepFs.dataset.seeded = '1'; keepWhen.value = mine.when; keepSecs.value = String(mine.secs); }
    if (st.error) keepNote.textContent = t('render.keep.stopped', { file: st.file, reason: st.error });
    else if (st.on) keepNote.textContent = t('render.keep.running', { file: st.file });
    else keepNote.textContent = canKeep ? '' : t('render.keep.nohandle');
  }
  keeper.subscribe(() => { try { keepShow(); } catch { /* the dialog is gone */ } });
  keepNow.addEventListener('click', () => { keeper.writeNow(); });
  keepStop.addEventListener('click', () => { keeper.stop(''); });
  keepWhen.addEventListener('change', () => { if (keeper.state().on) keeper.setWhen(keepWhen.value, Number(keepSecs.value)); });
  keepSecs.addEventListener('change', () => { if (keeper.state().on) keeper.setWhen(keepWhen.value, Number(keepSecs.value)); });
  keepResume.addEventListener('click', async () => {   // never by itself: the click is the permission, and the picker finds the file again
    const mine = settings.keepCopy, eng = registry.get(mine && mine.format === 'usd' ? 'open.usd' : 'open.glb');
    if (!mine || !eng || !o.handoff) return;
    try {
      const fh = await globalThis.showSaveFilePicker({ suggestedName: mine.file, id: 'cc-render-keep',
        types: [mine.format === 'glb' ? { description: 'glTF', accept: { 'model/gltf-binary': ['.glb'] } } : { description: 'USD', accept: { 'model/vnd.usd': ['.usdc', '.usdz', '.usda'] } }] });   // i18n-ignore: file type names
      keepWhen.value = mine.when; keepSecs.value = String(mine.secs);
      const { w, h } = o.viewSize ? o.viewSize() : { w: 1280, h: 720 };
      startKeep(fh, eng, o.fileBase ? o.fileBase() : 'scene', w, h);
      await keeper.writeNow();
    } catch (e) { if (!(e && e.name === 'AbortError')) status.textContent = t('render.failed', { error: String(e?.message || e) }); }
  });
  /**
   * An outside engine (0.8 RE.1): the hand-off package (o.handoff) goes to the engine. A 'render' engine hands the picture back, which is
   * shown like our own and labelled with the engine that drew it (D5); 'link' and 'open' engines send the package and say so; on the web
   * (saveOnly) the package is saved as a file (D4) and nothing runs.
   */
  async function goOutside(w, h) {
    const row = engineRows.find((r) => r.id === engineSel.value), eng = registry.get(engineSel.value);
    if (!row || !eng) { status.textContent = t('render.engine.gone'); return; }
    if (!row.ok && !row.saveOnly) { status.textContent = t('render.engine.why.' + (row.why || 'unknown'), { name: row.name }); return; }
    if (!o.handoff) { status.textContent = t('render.engine.nohandoff'); return; }
    keptHandle = null;
    if (eng.saveAs && keepOn.checked && canKeep) {   // the picker needs the click: ask before the scene is made
      const glb = eng.id === 'open.glb', base0 = o.fileBase ? o.fileBase() : 'scene';
      try {
        keptHandle = await globalThis.showSaveFilePicker({ suggestedName: base0 + (glb ? '.glb' : '.usdc'), id: 'cc-render-keep',
          types: [glb ? { description: 'glTF', accept: { 'model/gltf-binary': ['.glb'] } } : { description: 'USD', accept: { 'model/vnd.usd': ['.usdc', '.usdz', '.usda'] } }] });   // i18n-ignore: file type names
      } catch (e) { if (e && e.name === 'AbortError') { status.textContent = t('render.stopped.none'); return; } keptHandle = null; }
    }
    running = new AbortController();
    setRunning(true);
    status.textContent = t('render.engine.preparing', { name: row.name });
    try {
      const eopts = cleanEngineOpts((settings.engineOpts || {})[eng.id], eng.settings);
      const wantGlb = typeof eng.needsGlb === 'function' ? !!eng.needsGlb(eopts) : !!eng.needsGlb;
      const pkg = await o.handoff(settings, { w, h, glb: wantGlb });
      const base = o.fileBase ? o.fileBase() : 'scene';
      if (eng.saveAs) {
        // a file for any program that reads it (USD or glTF): the scene file alone
        const out = await eng.saveAs(pkg, { base, opts: eopts });
        if (keptHandle) {   // 0.14 MW.362: written through the handle the picker gave, so the same file can be written again
          const fh = keptHandle; keptHandle = null;
          await writeHandle(fh, out.blob);
          status.textContent = t('render.engine.saved', { file: fh.name, name: row.name });
          startKeep(fh, eng, base, w, h);
          return;
        }
        o.download(out.blob, out.name);
        status.textContent = t('render.engine.saved', { file: out.name, name: row.name });
        return;
      }
      if (row.saveOnly) {
        const { zipPackage } = await import('./handoff.js');
        const name = (o.fileBase ? o.fileBase() : 'scene') + ' for ' + row.name + '.zip';
        o.download(new Blob([zipPackage(pkg)], { type: 'application/zip' }), name);   // i18n-ignore: media type
        status.textContent = t('render.engine.saved', { file: name, name: row.name });
        return;
      }
      if (eng.kind === 'link' || eng.kind === 'open') {
        const r = await eng.send(pkg, { settings, opts: eopts, base, signal: running.signal });
        status.textContent = t(eng.kind === 'link' ? 'render.engine.sent' : 'render.engine.opened', { name: row.name }) + (r && r.note ? ' ' + t('render.engine.opened.where', { folder: r.note }) : '');
        return;
      }
      const t0 = Date.now();
      const r = await eng.render({ id: 'dialog', kind: 'still', w, h, settings, engine: eng.id, pkg, opts: cleanEngineOpts((settings.engineOpts || {})[eng.id], eng.settings) },
        { signal: running.signal, onProgress: (f) => { status.textContent = t('render.engine.progress', { name: row.name, pct: Math.round(f * 100) }); } });
      if (!r || !r.blob) { status.textContent = running.signal.aborted ? t('render.stopped.none') : t('render.engine.nopicture', { name: row.name }); return; }
      layers = null; lastSamples = 0;
      buildMixPanel(); syncFormats();
      lastBlob = r.blob;
      if (lastPic) URL.revokeObjectURL(lastPic);
      lastPic = URL.createObjectURL(r.blob);
      pic.replaceChildren(el('img', { src: lastPic, alt: t('render.alt'), width: String(r.w || w), height: String(r.h || h), dataset: { renderImage: '' } }));
      const made = r.madeBy || { engine: row.name, version: row.version };
      status.textContent = t('render.engine.done', { w: r.w || w, h: r.h || h, s: ((Date.now() - t0) / 1000).toFixed(1), name: made.engine || row.name, version: made.version || '' });
    } catch (e) {
      status.textContent = e?.code === 'cancelled' ? t('render.stopped.none') : e?.code === 'no_glb' ? t('render.engine.noglb') : t('render.failed', { error: String(e?.message || e) });
    } finally {
      running = null;
      setRunning(false);
    }
  }
  async function go() {
    if (running) { stopRun(); return; }
    dropResume();
    settings = readForm();
    o.save?.(settings);
    const vs = o.viewSize(), { w, h } = sizeFor(settings, vs.w, vs.h);
    if (isOutside()) return goOutside(w, h);
    let scene;
    try { await o.prepare?.(); scene = o.scene(settings); } catch (e) { status.textContent = t('render.failed', { error: String(e?.message || e) }); return; }
    if (scene.scanInfo) { const si = scene.scanInfo, nf = (v) => v.toLocaleString('en-US'); scanLine.hidden = false; scanLine.textContent = si.drawn < si.total ? t('render.scans.line', { drawn: nf(si.drawn), total: nf(si.total) }) : t('render.scans.line.all', { total: nf(si.total) }); } else scanLine.hidden = true;
    if (!scene.items.some((it) => !it.lines)) { scene.dispose?.(); status.textContent = t('render.empty'); return; }
    running = new AbortController();
    setRunning(true);
    const snd = await startSound();
    let outcome = 'done';
    const stopCtl = running;
    const n = QUALITY[settings.quality], hq = settings.mode === 'hq';
    status.textContent = hq ? t('render.hq.preparing') : t('render.progress', { done: 0, n });
    try {
      const onProgress = progressTo(w, h, n, hq);
      let r;
      if (hq) {
        let PTm;
        try { PTm = await import('./render-pt.js'); } catch (e) { throw new Error(t('render.hq.load', { error: String(e?.message || e) })); }
        r = await PTm.pathTraceStill(scene, settings, { w, h, signal: running.signal, onProgress, seconds: settings.minutes * 60, hdri: hdriFor(settings), horizon: horizonFor(settings), lut: lutFor(settings), volumeData: volumeFor(settings), ...denoiseOpts() });
      } else r = await renderStill(scene, settings, { w, h, signal: running.signal, onProgress });
      if (backdrop && r && r.blob) {
        status.textContent = t('render.backdrop.applying');
        try { r = { ...r, blob: await applyBackdrop(r.blob, scene, { image: backdrop.image, strength: Number(bgStrength.value) / 100, ground: settings.ground, softness: settings.softness, w: r.w || w, h: r.h || h }) }; }
        catch (e) { status.textContent = t('render.backdrop.failed', { error: String(e?.message || e) }); }
      }
      lastSunUp = !!scene.sun;
      finish(r, hq, lastSunUp);
    } catch (e) {
      outcome = 'thrown';
      status.textContent = e?.code === 'aux_too_big' ? t('render.mix.too_big') : t('render.failed', { error: String(e?.message || e) });
    } finally {
      snd.end(stopCtl.signal.aborted ? 'stopped' : outcome);
      scene.dispose?.();
      running = null;
      setRunning(false);
    }
  }
  syncFormats();
  goBtn.addEventListener('click', go);
  resumeBtn.addEventListener('click', resume);
  const shownCanvas = () => {
    const x = pic.querySelector(':scope > canvas, :scope > img');
    if (!x || x.tagName === 'CANVAS') return x;
    const c = el('canvas', { width: x.naturalWidth, height: x.naturalHeight });
    c.getContext('2d').drawImage(x, 0, 0);
    return c;
  };
  const inCompare = () => !!pic.querySelector(':scope > .cc-render-compare');
  let single = null;   // what the picture area held before comparing
  const canvasBlob = (c) => new Promise((res) => c.toBlob(res, 'image/png'));   // i18n-ignore: a media type
  function syncKeep(on = !!running) {
    const have = !!shownCanvas() || inCompare();
    keepBtn.disabled = on || !have; copyBtn.disabled = on || !have;
    compareBtn.disabled = on || !kept || !have;
    const c = inCompare();
    compareBtn.setAttribute('aria-pressed', String(c));
    compareBtn.textContent = c ? t('render.compare.stop') : t('render.compare');
    keepBtn.textContent = kept ? t('render.keep.again') : t('render.keep');
  }
  function leaveCompare() { if (inCompare() && single) { pic.replaceChildren(...single); single = null; } syncKeep(); }
  keepBtn.addEventListener('click', async () => {
    leaveCompare();
    const c = shownCanvas(); if (!c) return;
    const blob = await canvasBlob(c); if (!blob) return;
    if (kept) URL.revokeObjectURL(kept.url);
    kept = { blob, url: URL.createObjectURL(blob), w: c.width, h: c.height };
    status.textContent = t('render.keep.done', { w: kept.w, h: kept.h });
    syncKeep();
  });
  compareBtn.addEventListener('click', async () => {
    if (inCompare()) { leaveCompare(); return; }
    const c = shownCanvas(); if (!kept || !c) return;
    const blob = await canvasBlob(c); if (!blob) return;
    const url = URL.createObjectURL(blob);
    const cmp = buildCompare({ el, t, kept, now: { url, w: c.width, h: c.height } });
    single = [...pic.childNodes];
    pic.replaceChildren(cmp.node);
    status.textContent = t('render.compare.on');
    syncKeep();
  });
  copyBtn.addEventListener('click', async () => {
    leaveCompare();
    const c = shownCanvas(); if (!c) return;
    const blob = await canvasBlob(c);
    status.textContent = (await copyPicture(blob)) ? t('render.copy.done') : t('render.copy.failed');
  });
  saveBtn.addEventListener('click', async () => {
    leaveCompare();
    if (!lastBlob) return;
    const fmt = fmtSel.value, base = (o.fileBase ? o.fileBase() : 'render') + ' render';
    const MIME = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };   // i18n-ignore: media types
    try {
      let blob = lastBlob, name = base + '.png';
      if (fmt === 'jpeg' || fmt === 'webp') {
        const c = shownCanvas();
        blob = await new Promise((res) => c.toBlob(res, MIME[fmt], 0.92));
        if (!blob || blob.type !== MIME[fmt]) { status.textContent = t('render.out.unsupported', { format: t('render.out.' + fmt) }); return; }
        name = base + (fmt === 'jpeg' ? '.jpg' : '.webp');
      } else if (NEEDS_LAYERS.has(fmt) && layers) {
        const OUT = await import('./pt-output.js');
        const lut = lutFor(settings);
        let bytes;
        if (fmt === 'png16') {
          const f = compose(layers, settings.mix, { exposure: layers.exposure, wb: layers.wb, show: showKey, post: settings.post, lut, float: true });
          bytes = f instanceof Float32Array ? OUT.png16(f, layers.w, layers.h) : OUT.pngBytes(layers.w, layers.h, Uint16Array.from({ length: layers.w * layers.h * 3 }, (_, i) => f[Math.floor(i / 3) * 4 + (i % 3)] * 257), 16);
          name = base + ' 16-bit.png';
        } else if (fmt === 'exr') { bytes = OUT.exrBytes(layers, { samples: lastSamples, app: o.appName || 'CadCraft' }); name = base + '.exr'; }
        else { bytes = OUT.writeRenderFile(layers, settings, { samples: lastSamples, app: o.appName || 'CadCraft', created: new Date().toISOString() }); name = base + '.ccrender'; }
        blob = new Blob([bytes], { type: fmt === 'png16' ? 'image/png' : 'application/octet-stream' });   // i18n-ignore: media types
      }
      o.download(blob, name);
      status.textContent = t('render.saved', { file: name });
    } catch (e) { status.textContent = t('render.failed', { error: String(e?.message || e) }); }
  });
  openBtn.addEventListener('click', () => openFile.click());
  openFile.addEventListener('change', async () => {
    const f = openFile.files && openFile.files[0];
    openFile.value = '';
    if (!f || running) return;
    try {
      if (f.size > 4 * 1024 * 1024 * 1024) throw Object.assign(new Error('too big'), { code: 'too_big' });   // i18n-ignore: caught below
      const [OUT, EXR] = await Promise.all([import('./pt-output.js'), import('../exr/exr.js')]);
      const r = OUT.readRenderFile(new Uint8Array(await f.arrayBuffer()), EXR.readExr);
      dropResume();
      layers = r.layers;
      lastSamples = r.meta.samples;
      const fs = cleanSettings({ ...settings, mix: r.settings.mix, mixPresets: { ...settings.mixPresets, ...(r.settings.mixPresets || {}) }, post: r.settings.post });
      settings = fs;
      o.save?.(settings);
      postToForm();
      showKey = 'beauty';
      buildMixPanel(); syncFormats();
      recompose();
      saveBtn.disabled = false;
      status.textContent = t('render.out.opened', { file: f.name, w: layers.w, h: layers.h, n: Math.round(r.meta.samples) });
    } catch (e) { status.textContent = t('render.out.bad', { file: f.name, code: String(e?.code || 'damaged') }); }
  });
  const close = () => { if (running) stopRun(); if (dlg.open) dlg.close(); };
  closeBtn.addEventListener('click', close);
  // Esc while rendering stops the render and keeps the dialog (handled on keydown: a prevented cancel is not reliable)
  dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape' && running) { e.preventDefault(); e.stopPropagation(); stopRun(); } });
  dlg.addEventListener('cancel', (e) => { if (running) { e.preventDefault(); stopRun(); } });
  dlg.addEventListener('close', () => { offView?.(); queueUi?.dispose(); dropResume(); if (lastPic) URL.revokeObjectURL(lastPic); if (kept) URL.revokeObjectURL(kept.url); dlg.remove(); o.onClose?.(); });
  (o.parent || document.body).append(dlg);
  dlg.showModal();
  (gl.ok ? goBtn : closeBtn).focus();
  return { dialog: dlg, close };
}
