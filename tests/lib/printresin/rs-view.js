/* SPDX-License-Identifier: Apache-2.0 */
/**
 * rs-view.js — the viewer for an opened resin slice file (roadmap CVT.3): a small dialog with the file's print settings, its preview picture and a layer slider that
 * draws the decoded layer. Takes what rs-goo-read.js / rs-sl1-read.js / rs-ctb-read.js / rs-pwmx-read.js return; knows no file format itself.
 *
 *   showResinFile(info, { t, name?, size? }) → { dialog, goTo(i) → Promise, close() }
 *     info   the readers' shape: { format, version, resolution, displayMm?, pixelMm?, layerHeight, layers, settings, thumbnails, printer, software, layer(i), layerInfo?(i) }
 *     t(key, fills)   the words (keys rv.*)
 *   The dialog carries data-rsv-viewer; its canvas data-rsv-canvas, the slider data-rsv-layer, the caption data-rsv-cap, each setting row data-rsv-set="<key>".
 *   Only layout is styled here (a <style data-rs-view> with sizes and gaps); colors, frames and buttons are the site's (dlg-*-cc, btn-xs-cc, field-cc).
 */
const CSS = `
dialog.rsv { width: min(60rem, 94vw); max-height: 94vh; padding: 0; display: flex; flex-direction: column; }
dialog.rsv:not([open]) { display: none; }
.rsv .dlg-head-cc { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
.rsv .dlg-head-cc h2 { margin: 0; font-size: 1rem; overflow-wrap: anywhere; }
.rsv-body { display: grid; grid-template-columns: minmax(0, 1fr) 17rem; gap: .75rem; overflow: auto; }
.rsv-main { min-width: 0; display: flex; flex-direction: column; gap: .4rem; }
.rsv-canvas { width: 100%; height: auto; max-height: 60vh; object-fit: contain; image-rendering: auto; }
.rsv-bar { display: flex; align-items: center; gap: .4rem; }
.rsv-bar input[type=range] { flex: 1 1 auto; min-width: 0; }
.rsv-cap { min-height: 2.6em; overflow-wrap: anywhere; }
.rsv-side { display: flex; flex-direction: column; gap: .6rem; min-width: 0; }
.rsv-thumb { max-width: 100%; height: auto; align-self: flex-start; }
.rsv-set { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: .15rem .6rem; }
.rsv-set dt { font-weight: normal; }
.rsv-set dd { margin: 0; text-align: right; overflow-wrap: anywhere; }
@media (max-width: 40rem) { .rsv-body { grid-template-columns: minmax(0, 1fr); } }
`;

const num = (v, digits = 2) => (Number.isFinite(v) ? String(Math.round(v * 10 ** digits) / 10 ** digits) : null);
const duration = (s) => { const m = Math.round(s / 60), h = Math.floor(m / 60); return h ? `${h} h ${m % 60} min` : `${m} min`; };   // i18n-ignore: unit symbols after a number (mm, ml, min, h, mm/min)

/** The settings rows [key, label key, text] that the file actually has. */
export function settingRows(info, t) {
  const s = info.settings || {}, r = info.resolution, d = info.displayMm, p = info.pixelMm;
  const rows = [
    ['format', t('rv.fmt.' + info.format) + (info.version ? ' ' + info.version : '')],
    ['resolution', r ? `${r.x} × ${r.y}` : null],
    ['display', d && Number.isFinite(d.x) ? `${num(d.x, 2)} × ${num(d.y, 2)} mm` : null],   // i18n-ignore: unit symbols after a number (mm, ml, min, h, mm/min)
    ['pixel', p && Number.isFinite(p.x) ? `${num(p.x * 1000, 2)} µm` : null],
    ['layers', num(info.layers, 0)],
    ['layerh', Number.isFinite(info.layerHeight) && info.layerHeight > 0 ? `${num(info.layerHeight, 4)} mm` : null],   // i18n-ignore: unit symbols after a number (mm, ml, min, h, mm/min)
    ['height', Number.isFinite(info.layerHeight) && info.layers ? `${num(info.layerHeight * info.layers, 2)} mm` : null],   // i18n-ignore: unit symbols after a number (mm, ml, min, h, mm/min)
    ['exposure', Number.isFinite(s.exposure) ? `${num(s.exposure)} s` : null],
    ['bottomexp', Number.isFinite(s.bottomExposure) ? `${num(s.bottomExposure)} s` : null],
    ['bottomlayers', Number.isFinite(s.bottomLayers) ? num(s.bottomLayers, 0) : null],
    ['lift', Number.isFinite(s.liftHeight) ? `${num(s.liftHeight)} mm` : null],   // i18n-ignore: unit symbols after a number (mm, ml, min, h, mm/min)
    ['liftspeed', Number.isFinite(s.liftSpeed) ? `${num(s.liftSpeed, 1)} mm/min` : null],   // i18n-ignore: unit symbols after a number (mm, ml, min, h, mm/min)
    ['retractspeed', Number.isFinite(s.retractSpeed) ? `${num(s.retractSpeed, 1)} mm/min` : null],   // i18n-ignore: unit symbols after a number (mm, ml, min, h, mm/min)
    ['lightoff', Number.isFinite(s.lightOff) ? `${num(s.lightOff)} s` : null],
    ['time', Number.isFinite(s.printSeconds) && s.printSeconds > 0 ? duration(s.printSeconds) : null],
    ['volume', Number.isFinite(s.volumeMl) && s.volumeMl > 0 ? `${num(s.volumeMl)} ml` : null],   // i18n-ignore: unit symbols after a number (mm, ml, min, h, mm/min)
    ['printer', info.printer || null],
    ['software', info.software || null],
    ['profile', info.profile || null],
  ];
  return rows.filter(([, v]) => v !== null && v !== '').map(([k, v]) => [k, t('rv.s.' + k), v]);
}

/** gray (W × H, 8-bit) → the canvas, averaged down to at most 800 pixels wide. → the number of lit pixels. */
export function paintLayer(canvas, gray, W, H) {
  const k = Math.max(1, Math.ceil(W / 800)), w = Math.max(1, Math.floor(W / k)), h = Math.max(1, Math.floor(H / k));
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d'), img = ctx.createImageData(w, h), d = img.data, area = k * k;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let dy = 0; dy < k; dy++) { const row = (y * k + dy) * W + x * k; for (let dx = 0; dx < k; dx++) { const g = gray[row + dx]; sum += g; } }
      const v = Math.round(sum / area), o = (y * w + x) * 4;
      d[o] = d[o + 1] = d[o + 2] = v; d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  let lit = 0;   // counted over every pixel of the layer, not the averaged picture
  for (let i = 0; i < gray.length; i++) if (gray[i]) lit++;
  return lit;
}

export function showResinFile(info, { t, name = '', size = 0 } = {}) {
  if (!document.querySelector('style[data-rs-view]')) { const st = document.createElement('style'); st.dataset.rsView = ''; st.textContent = CSS; document.head.append(st); }
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k === 'data') for (const [dk, dv] of Object.entries(v)) e.dataset[dk] = dv; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v === true ? '' : v); }
    for (const c of kids.flat()) if (c !== null && c !== undefined) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  };
  const last = Math.max(0, info.layers - 1);
  const canvas = el('canvas', { class: 'rsv-canvas', data: { rsvCanvas: '' }, role: 'img', 'aria-label': t('rv.canvas') });
  const cap = el('div', { class: 'rsv-cap', data: { rsvCap: '' }, 'aria-live': 'polite' });
  const slider = el('input', { type: 'range', min: '0', max: String(last), step: '1', value: '0', 'aria-label': t('rv.layer'), data: { rsvLayer: '' } });
  const prev = el('button', { type: 'button', class: 'btn-line btn-xs-cc', 'aria-label': t('rv.prev'), data: { rsvPrev: '' }, onclick: () => step(-1) }, el('i', { class: 'bi bi-chevron-left' }));
  const next = el('button', { type: 'button', class: 'btn-line btn-xs-cc', 'aria-label': t('rv.next'), data: { rsvNext: '' }, onclick: () => step(1) }, el('i', { class: 'bi bi-chevron-right' }));
  const dl = el('dl', { class: 'rsv-set', data: { rsvSettings: '' } });
  for (const [k, label, text] of settingRows(info, t)) dl.append(el('dt', { data: { rsvLabel: k } }, label), el('dd', { data: { rsvSet: k } }, text));
  const side = el('div', { class: 'rsv-side' });
  let thumbUrl = null;
  const th = (info.thumbnails || [])[0];
  if (th && th.rgba) {
    const c = el('canvas', { class: 'rsv-thumb', width: String(th.w), height: String(th.h), role: 'img', 'aria-label': t('rv.thumb'), data: { rsvThumb: '' } });
    c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(th.rgba), th.w, th.h), 0, 0);
    c.style.width = Math.min(th.w, 272) + 'px';
    side.append(c);
  } else if (th && th.png) {
    thumbUrl = URL.createObjectURL(new Blob([th.png], { type: 'image/png' }));
    side.append(el('img', { class: 'rsv-thumb', src: thumbUrl, width: String(Math.min(th.w, 272)), alt: t('rv.thumb'), data: { rsvThumb: '' } }));
  }
  side.append(dl);
  const dlg = el('dialog', { class: 'rsv', 'aria-labelledby': 'rsv-h', data: { rsvViewer: info.format } },
    el('div', { class: 'dlg-head-cc' }, el('h2', { id: 'rsv-h' }, name || t('rv.untitled')), el('button', { type: 'button', 'aria-label': t('rv.close'), data: { rsvX: '' }, onclick: () => close() }, el('i', { class: 'bi bi-x-lg' }))),
    el('div', { class: 'dlg-body-cc rsv-body' }, el('div', { class: 'rsv-main' }, canvas, el('div', { class: 'rsv-bar' }, prev, slider, next), cap), side),
    el('div', { class: 'dlg-foot-cc' }, el('button', { type: 'button', class: 'btn-line btn-xs-cc', data: { rsvClose: '' }, onclick: () => close() }, t('rv.close'))));
  const host = document.querySelector('[data-modelcraft]') || document.body;
  host.append(dlg);

  let want = 0, drawing = false, shown = -1;
  async function draw() {
    if (drawing) return;
    drawing = true;
    try {
      while (shown !== want) {
        const i = want;
        try {
          const gray = await info.layer(i);
          if (i !== want) continue;   // moved on while it decoded: draw the latest only
          const lit = paintLayer(canvas, gray, info.resolution.x, info.resolution.y);
          shown = i;
          const li = info.layerInfo ? info.layerInfo(i) : {};
          const px = info.pixelMm && Number.isFinite(info.pixelMm.x) ? info.pixelMm.x * info.pixelMm.y : null;
          const z = Number.isFinite(li.z) ? li.z : (i + 1) * (info.layerHeight || 0);
          cap.textContent = t('rv.cap', { i: i + 1, n: info.layers, z: num(z, 3) ?? '', lit: lit.toLocaleString('en-US') })
            + (px ? ' ' + t('rv.cap.area', { area: num(lit * px, 1) }) : '') + (Number.isFinite(li.exposure) ? ' ' + t('rv.cap.exp', { s: num(li.exposure) }) : '');
          cap.dataset.rsvShown = String(i);
        } catch (e) {
          shown = i;
          cap.textContent = t('rv.fail', { i: i + 1, why: String(e?.message || e) });
          cap.dataset.rsvShown = 'error';
        }
      }
    } finally { drawing = false; }
  }
  const goTo = (i) => { want = Math.max(0, Math.min(last, Math.round(+i) || 0)); slider.value = String(want); slider.setAttribute('aria-valuetext', t('rv.val', { i: want + 1, n: info.layers })); prev.disabled = want <= 0; next.disabled = want >= last; return draw(); };
  const step = (d) => goTo(want + d);
  slider.addEventListener('input', () => goTo(slider.value));
  function close() { if (dlg.open) dlg.close(); }
  dlg.addEventListener('close', () => { if (thumbUrl) URL.revokeObjectURL(thumbUrl); dlg.remove(); });
  dlg.showModal();
  goTo(0);
  return { dialog: dlg, goTo, close };
}
