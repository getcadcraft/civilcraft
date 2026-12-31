/* SPDX-License-Identifier: Apache-2.0 */
/**
 * revit-core.js — DOM-free core of ТЗ-007: Revit's default navigation bindings, typed command
 * buffers and the view (pan/zoom) history. No DOM, no app imports, so tests drive it directly.
 *
 *   mouseAction(kind, e)            'pan' | 'orbit' | 'zoom' | 'none' for a pointerdown event-like object
 *   REVIT_NAV_COMMANDS              ZR/ZZ/ZE/ZF/ZX/ZA/ZO/ZV/ZP/ZC/ZS -> command id
 *   REVIT_SNAP_OVERRIDES            SO/SE/SM/... -> snap override id
 *   parseCommandBuffer(text)       { kind: 'nav' | 'snap', command } | null
 *   wheelZoomFactor(e, factor)      factor < 1 zooms in, keeping the pointer still
 *   RevitNavHistory                 push/prev/next of view states (never part of project Undo)
 */

export const REVIT_NAV_COMMANDS = {
  ZR: 'zoomRegion', ZZ: 'zoomRegion',
  ZE: 'zoomFit', ZF: 'zoomFit', ZX: 'zoomFit',
  ZA: 'zoomAllFit',
  ZO: 'zoomOut2x', ZV: 'zoomOut2x',
  ZP: 'zoomPrev', ZC: 'zoomPrev',
  ZS: 'zoomSheet',
};

export const REVIT_SNAP_OVERRIDES = {
  SO: 'off', SE: 'endpoint', SM: 'midpoint', SN: 'nearest', SW: 'grid',
  SQ: 'quadrant', SI: 'intersection', SC: 'center', SP: 'perpendicular',
  ST: 'tangent', SX: 'point', SR: 'remote', S2: 'mid2', SZ: 'close',
  SS: 'clear', PC: 'pointcloud',
};

export const REVIT_TYPED_COMMANDS = { ...REVIT_NAV_COMMANDS, ...REVIT_SNAP_OVERRIDES };

/** SteeringWheels sectors (F8 / Shift+W): [key, label, camera command]. */
export const REVIT_WHEEL_SECTORS = Object.freeze([
  ['zoom', 'Zoom', 'zoom'], ['rewind', 'Rewind', 'prev'], ['pan', 'Pan', 'pan'],
  ['orbit', 'Orbit', 'orbit'], ['center', 'Center', 'center'], ['updown', 'Up/Down', 'upDown'],
  ['look', 'Look', 'look'], ['walk', 'Walk', 'look'],
]);

/** Latin letter for a physical key, independent of the active keyboard layout (Russian, etc.). */
export function layoutKey(e) {
  const code = e && e.code;
  if (typeof code === 'string' && code.match(/^Key[A-Z]$/)) return code.slice(3).toLowerCase();
  const key = e && e.key;
  return typeof key === 'string' && key.match(/^[a-zA-Z]$/) ? key.toLowerCase() : null;
}

/** Two-letter commands are typed into a view without Enter; only Z* and S* / PC are used by Revit navigation. */
export function parseCommandBuffer(text) {
  const k = String(text || '').slice(0, 2).toUpperCase();
  const nav = REVIT_NAV_COMMANDS[k];
  if (nav) return { kind: 'nav', command: nav, code: k };
  const snap = REVIT_SNAP_OVERRIDES[k];
  if (snap) return { kind: 'snap', command: snap, code: k };
  return null;
}

/**
 * Revit mouse mapping: middle drag pans, Shift+middle orbits in 3D, Ctrl+middle zooms vertically.
 * `kind` is '2d' or '3d'; `e` needs button, shiftKey, ctrlKey (and optionally pointerType).
 */
export function mouseAction(kind, e) {
  if (!e || e.pointerType === 'touch') return 'none';
  const b = e.button, shift = !!e.shiftKey, ctrl = !!e.ctrlKey;
  if (b !== 1) {
    // Without a middle button: Shift+right starts the fallback navigation gesture (handled by the view).
    if (b === 2 && shift) return kind === '3d' ? 'orbit' : 'pan';
    return 'none';
  }
  if (ctrl && !shift) return 'zoom';
  if (shift) return kind === '3d' ? 'orbit' : 'pan';
  return 'pan';
}

/** Revit wheel: scroll up / negative deltaY zooms IN → factor > 1 (PlanView.zoomAt convention). */
export function wheelZoomFactor(e, factor = 1) {
  const dy = (Number(e?.deltaY) || 0) * (e?.deltaMode === 1 ? 16 : 1);
  return Math.exp(-dy * 0.0015 * factor);
}

/** Bounded stack of view states for Previous / Next Pan/Zoom. Independent of project Undo. */
export class RevitNavHistory {
  constructor(limit = 50) { this.limit = limit; this.items = []; this.at = -1; }
  get canPrev() { return this.at > 0; }
  get canNext() { return this.at >= 0 && this.at < this.items.length - 1; }
  reset() { this.items = []; this.at = -1; }
  push(state) {
    const s = JSON.parse(JSON.stringify(state));
    if (this.at < this.items.length - 1) this.items.length = this.at + 1;
    this.items.push(s);
    if (this.items.length > this.limit) this.items.shift();
    this.at = this.items.length - 1;
  }
  prev() { if (!this.canPrev) return null; this.at--; return JSON.parse(JSON.stringify(this.items[this.at])); }
  next() { if (!this.canNext) return null; this.at++; return JSON.parse(JSON.stringify(this.items[this.at])); }
}
