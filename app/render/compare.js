/* SPDX-License-Identifier: Apache-2.0 */
/**
 * compare.js: keep a finished picture and compare it with the next one (0.13 ORS4.44, session model-13). Part of the shared Render
 * dialog (canonical in modelcraft/dev/render/, copied to BimCraft and PartCraft by tools/render/sync.mjs). DOM only through `el`.
 *
 *   clampPos(v)                       the divider position, a whole percent from 0 to 100 (50 when not a number)
 *   clipFor(pos)                      the CSS clip-path of the NEW picture for a divider at pos percent: shows its right side
 *   sameSize(a, b)                    true when both pictures have the same pixel size
 *   buildCompare({el, t, kept, now})  the comparing view: the kept picture on the left of a sliding divider, the new one on the right.
 *                                     kept / now = { url, w, h }. Returns { node, setPos(v), pos() }.
 *   copyPicture(blob, nav)            put the picture on the clipboard as PNG; resolves true, or false when the browser will not
 */
export const clampPos = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 50; };
export const clipFor = (pos) => `inset(0 0 0 ${clampPos(pos)}%)`;
export const sameSize = (a, b) => !!a && !!b && a.w === b.w && a.h === b.h;

export function buildCompare({ el, t, kept, now }) {
  let p = 50;
  const img = (src, alt) => el('img', { src, alt, draggable: 'false', style: 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain' });
  const under = img(kept.url, t('render.compare.kept')), over = img(now.url, t('render.compare.new'));
  const bar = el('div', { className: 'cc-render-compare-bar', 'aria-hidden': 'true' });
  const tagL = el('span', { className: 'cc-render-compare-tag', style: 'left:.4rem' }, t('render.compare.kept')), tagR = el('span', { className: 'cc-render-compare-tag', style: 'right:.4rem' }, t('render.compare.new'));
  const slider = el('input', { type: 'range', min: '0', max: '100', step: '1', value: '50', className: 'cc-render-compare-slider', 'aria-label': t('render.compare.divider'), dataset: { renderCompareDivider: '' } });
  const box = el('div', { className: 'cc-render-compare-box', style: `aspect-ratio:${now.w} / ${now.h}` /* i18n-ignore: CSS */ }, under, over, bar, tagL, tagR); // i18n-ignore: CSS
  const note = sameSize(kept, now) ? null : el('p', { className: 'cc-render-note', dataset: { renderCompareNote: '' } }, t('render.compare.sizes', { a: kept.w + ' x ' + kept.h, b: now.w + ' x ' + now.h }));
  const node = el('div', { className: 'cc-render-compare', dataset: { renderCompare: '' } }, box, slider, note);
  const setPos = (v) => { p = clampPos(v); over.style.clipPath = clipFor(p); bar.style.left = p + '%'; slider.value = String(p); slider.setAttribute('aria-valuetext', t('render.compare.at', { pct: p })); };
  slider.addEventListener('input', () => setPos(slider.value));
  setPos(50);
  return { node, setPos, pos: () => p };
}

export async function copyPicture(blob, nav = globalThis.navigator) {
  try {
    if (!blob || !nav?.clipboard?.write || typeof ClipboardItem === 'undefined') return false;
    await nav.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch { return false; }
}
