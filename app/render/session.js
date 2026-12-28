/* SPDX-License-Identifier: Apache-2.0 */
/**
 * session.js — what the renderer keeps for this page only (0.7 RN.3 / RN.8 / RN.11): the sky picture (HDRI) and the colour table
 * (.cube) a person chose. Pictures and tables can be large, so the settings keep only their names; the Render dialog
 * (render-ui.js) and the interactive render in the view (ipr.js) share them through this object. No DOM.
 *
 *   SESSION.hdri = {name, img (lib/exr readHdrImage)} | null      SESSION.lut = {name, lut (lib/exr readCube)} | null
 *   SESSION.volume = {name, vol: {nx, ny, nz, data} (pt-volume.js readCcvol)} | null                       (RN.7)
 *   hdriFor(settings) / lutFor(settings) / volumeFor(settings) → the picture / table / grid when the settings name the one in the session, else null
 */
import { SKIES } from './looks.js';

export const SESSION = { hdri: null, lut: null, volume: null, horizon: null };   // horizon = {name, img {width, height, data RGBA}} (MW.1090)
// MW.1621: a named file is used only when it is the one in the session (a saved view can name a file that was not chosen on this page)
export const hdriFor = (s) => (s && SKIES[s.sky]?.hdri && SESSION.hdri && (!s.hdriName || SESSION.hdri.name === s.hdriName) ? SESSION.hdri.img : null);
export const lutFor = (s) => (s && s.post && s.post.lutName && SESSION.lut && SESSION.lut.name === s.post.lutName ? SESSION.lut.lut : null);
export const volumeFor = (s) => (s && s.volume && s.volume.on && s.volume.kind === 'file' && SESSION.volume && (!s.volume.name || SESSION.volume.name === s.volume.name) ? SESSION.volume.vol : null);
/** The horizon picture with the settings' turn and height when the settings name the one in the session, else null. */
export const horizonFor = (s) => (s && s.horizonName && SESSION.horizon && SESSION.horizon.name === s.horizonName && SKIES[s.sky] && (SKIES[s.sky].physical || SKIES[s.sky].hdri) ? { img: SESSION.horizon.img, turn: s.horizonTurn || 0, top: s.horizonTop || 10 } : null);
