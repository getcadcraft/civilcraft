/* SPDX-License-Identifier: Apache-2.0 */
/**
 * screen-tour-stops.js — the stops of the Tour of the screen in CivilCraft. The shell draws the card and the pointer
 * (assets/scripts/screen-tour.js); this says what each area is and how to find it in the layout the person has chosen. Each stop lists
 * where it can be (the chosen layout's ribbon and side areas and the app's own bars and panels); the shell shows the first one that is on
 * screen and skips a stop with none, so nothing points at nothing. It reads the page only: it presses nothing and changes no file.
 *
 *   screenTour(tr) → { words, stops }
 */
const q = (...sels) => () => sels.flatMap((s) => [...document.querySelectorAll(s)]);

export function screenTour(tr) {
  const stop = (id, ...sels) => ({ id, title: tr('tour.' + id + '.t'), say: tr('tour.' + id + '.s'), find: q(...sels) });
  return {
    words: { menu: tr('tour.menu'), title: tr('tour.title'), close: tr('tour.close'), back: tr('tour.back'), next: tr('tour.next'), done: tr('tour.done'), count: (n, of) => tr('tour.count', { n, of }) },
    stops: [
      stop('tools', '.ws-ribbon', '.ws-tb-shell', '.tbx-list', '.ws-launch-rail', '.ws-wheel-btn', '.cv-tools'),
      stop('view', '[data-stage]'),
      stop('tree', '.ws-browser', '.ws-side .cv-left', '.cv-left', '[data-ws-area] .cv-left'),
      stop('props', '.ws-properties', '.ws-side .cv-right', '.cv-right', '[data-ws-area] .cv-right'),
      stop('search', '[data-palette-open]', '.blk-tb-findbox', '.blk-tb-find', '[data-ws-shell="[data-palette-open]"]', '.ws-cmdline'),
      stop('help', '[data-help-open]', '[data-ws-shell="[data-help-open]"]'),
    ],
  };
}
