/* SPDX-License-Identifier: Apache-2.0 */
/**
 * input-mouse.js — the mouse half of the input profile in use (0.5 part 4, track IP.1). DOM-free, import-free.
 * The shell's input engine sets it (input-bimcraft.js hooks().mouse); the views read it at each event (model-planview.js, dwg-view.js, dwg-view3d.js) or follow it
 * (viewer3d.js: OrbitControls' buttons and zoom speed). Before any profile is set it is BimCraft's own behaviour.
 *   mouse()           { wheel 1|-1, zoomSpeed 0.25–4, pan2d ['middle','right'], orbit3d { left, middle, right } | null }
 *                     orbit3d null = each 3D view keeps its own buttons (the CadCraft style)
 *   wheelFactor()     multiply a wheel delta's zoom exponent by this (direction × speed)
 *   panButton(b)      does this pointer button (0 left, 1 middle, 2 right) pan the 2D views?
 *   dragSelect() / setDragSelect(on)   with Select, a left drag on empty plan picks by window (true) or pans (false, default)
 *   action3d(b)       'orbit' | 'pan' | 'zoom' | 'none' for this button in the 3D views, or null = the view's own
 */

import { mouseAction as revitMouseAction } from './revit-core.js';

let cur = { wheel: 1, zoomSpeed: 1, pan2d: ['middle', 'right'], orbit3d: null };
/** ТЗ-007: Revit navigation is the default; Settings › CivilCraft can switch back to Legacy. */
let revit = true;
const subs = new Set();
const NAME = ['left', 'middle', 'right'];

export function mouse() { return cur; }
export function setMouse(m) { cur = m; for (const f of subs) f(cur); }
/** Call fn now and whenever the settings change; returns the unsubscribe function. */
export function onMouse(fn) { subs.add(fn); fn(cur); return () => subs.delete(fn); }
export function revitNav() { return revit; }
export function setRevitNav(on) { revit = !!on; for (const f of subs) f(cur); }
/** ТЗ-007: Revit button bindings (middle pan, Shift+middle orbit, Ctrl+middle zoom). */
export function revitAction(kind, e) { return revit ? revitMouseAction(kind, e) : null; }
export function wheelFactor() { return cur.wheel * cur.zoomSpeed; }
export function panButton(b) { return revit ? b === 1 : cur.pan2d.includes(NAME[b]); }
/** m-1711 (owner 2026-11-29): with Select, a left drag that starts on empty plan pans (default) or draws a window / crossing pick.
 *  BimCraft's own setting (Settings › BimCraft, bcPlanDrag), not the shared input profile. */
let dragSel = false;
export function setDragSelect(on) { dragSel = !!on; }
export function dragSelect() { return dragSel; }
/** m-2739 (Ivo, 2026-12-12): Settings › BimCraft › Mouse wheel in 2D. false = automatic (a trackpad's two-finger swipe pans, a mouse wheel zooms:
 *  wheel-pad.js cannot tell a smooth-scrolling mouse from a trackpad, so that wheel pans); true = the wheel and the swipe always zoom at the pointer. */
let wheelZoom = false;
export function setWheelAlwaysZoom(on) { wheelZoom = !!on; }
export function wheelAlwaysZoom() { return wheelZoom; }
export function action3d(b) { return revit ? null : (cur.orbit3d ? (cur.orbit3d[NAME[b]] || 'none') : null); }
