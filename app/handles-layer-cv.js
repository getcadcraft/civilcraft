/* SPDX-License-Identifier: Apache-2.0 */
/**
 * handles-layer-cv.js: the color of a selected object's outline and grips in the plan (0.15 VX.9, owner 2026-12-15). DOM-free.
 *
 *   readHandlesSetting(storage)                                  true unless Settings > Global (cc-settings-global, handlesLayer) is off
 *   layerHandleColor(layers, layer, on, bg, colorOf, normal)     the color the plan draws `layer` in (scene.js LAYERS: a theme token or a
 *                                                                #rrggbb, read through colorOf), when the switch is on and it shows on bg
 *                                                                (3:1, handlecolor.js); else `normal`
 *
 * The plan's layers carry their display color already (token + DXF color number); the person does not pick a layer for an alignment,
 * pad, structure, pipe or feature line, so no swatch is added: the object takes the color of the layer its kind is drawn on.
 */
import { handleColor, handleMode } from './handlecolor.js';

export function readHandlesSetting(storage) {
  try { const g = JSON.parse(storage.getItem('cc-settings-global') || 'null'); return !(g && g.handlesLayer === false); } catch { return true; }
}

export function layerHandleColor(layers, layer, on, bg, colorOf, normal) {
  if (handleMode(on) !== 'layer') return normal;
  const l = layers.find((x) => x.name === layer);
  const c = l && colorOf(l.token);
  return c ? handleColor(c, bg, normal) : normal;
}
