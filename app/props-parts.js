/* SPDX-License-Identifier: Apache-2.0 */
/**
 * props-parts.js — the parts of the Properties panel, set out so that each one folds by itself.
 *
 *   ownParts(panel)   civilcraft.js renderProps calls it each time the panel is drawn, whatever is selected; on a panel already set out it changes nothing
 *
 * The panel folds by its headings: an h3.cv-h3 that is the panel's own child folds what follows it, up to the next one (afterRenderProps; the shell's
 * app-settings.js, mode 'flat'). Two things would fold away with a part they do not belong to, and are put right here for every panel:
 *   - a part that comes in a box with its heading inside (Corners, Move, copy and rotate, Earthwork): the heading is moved out, to stand before its box.
 *     What follows such boxes without a heading of its own stays with the part above them, where it was.
 *   - Delete after the last part: its row goes before the first heading, where nothing folds. Where an Apply bar stands there it goes above the bar: the bar
 *     loses its note when Apply is pressed, and what is below it moves up under the pointer.
 */
const HEAD = 'h3.cv-h3', DELETE = '.cv-danger, [data-rt-del]';   // i18n-ignore: selectors ([data-rt-del]: a curve return's, intersection-ui.js)

export function ownParts(panel) {
  let boxed = null;   // the heading of the first of the boxes that stand here one after the other
  for (const n of [...panel.children]) {
    if (n.matches(HEAD)) { boxed = null; continue; }
    const h = n.firstElementChild;
    if (h?.matches(HEAD)) { n.before(h); boxed ||= h; } else boxed?.before(n);
  }
  const kids = [...panel.children], first = kids.findIndex((n) => n.matches(HEAD));
  if (first < 0) return;   // nothing folds
  const at = kids.slice(0, first).find((n) => n.matches('[data-ap]')) || kids[first];
  for (const n of kids.slice(first)) if (n.matches('.cv-actions') && [...n.children].some((b) => b.matches(DELETE))) at.before(n);
}
