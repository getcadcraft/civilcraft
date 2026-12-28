/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the English strings of the Render window's saved-view line (MW.1621), kept here until the translation run copies them
   into lang/en.json; other languages fall back to this English. Read through VW(), which lets t() win when it knows the key. */
import { t, has } from '../i18n.js';

export const STRINGS = {
  // Translator: heading of the box in the Render window about the saved view that is open.
  'render.view.h': 'Saved view',
  // Translator: {name} is a saved view. It remembers its own exposure, white balance, tone, sun, sky, lens and shadows.
  'render.view.kept': 'These settings are the ones the view {name} keeps.',
  'render.view.changed': 'You changed the settings of the view {name}. Press Save to this view to keep them; otherwise they are dropped when another view opens.',
  'render.view.none': 'The view {name} keeps no render settings: these are this browser’s. Changes made now are kept only if you press Save to this view.',
  // Translator: below the line above, when the view keeps settings. Says where else BimCraft uses them (MW.1789).
  'render.view.where': 'Exposure and white balance of this view are also used in the 3D view and Walk, on sheets and in presentation videos. The Live view takes its sun, sky and lens too, and a walkthrough video uses them when you choose this view.',
  'render.view.save': 'Save to this view',
  'render.view.clear': 'Clear from this view',
  // Translator: small mark beside a group of settings whose values come from the saved view.
  'render.view.mark': 'from the view',
  // Translator: {file} is a file name; the file has to be chosen again because files are not stored in the model.
  'render.view.missing.sky': 'The view uses the sky picture {file}, which is not loaded. The built-in sky is used until you choose it.',
  'render.view.missing.horizon': 'The view uses the horizon picture {file}, which is not loaded. No horizon picture is drawn until you choose it.',
  'render.view.missing.lut': 'The view uses the color table {file}, which is not loaded. No color table is used until you choose it.',
  'render.view.missing.volume': 'The view uses the smoke or cloud file {file}, which is not loaded. It is left out until you choose it.',
  'render.view.pick': 'Choose {file}',
};
export function VW(key, vars) {
  if (has(key)) return t(key, vars);
  return (STRINGS[key] || key).replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? String(vars[k]) : m));
}
