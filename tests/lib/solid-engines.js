/* SPDX-License-Identifier: Apache-2.0 */
/**
 * solid-engines.js — the geometry engines a person can pick, each with its kind (Mesh or Solid). The status bar of PartCraft and
 * ModelCraft lists these (owner 2026-12-26/27). Only the mesh engine is built in. Every other engine is registered by an add-on the
 * person has switched on, in its activate(), and taken away when it is switched off:
 *   (window.ccSolidEngines ||= []).push({ id, kind: 'solid', name, icon, addon })     then dispatch the add-on's change event
 * A new kind also needs its words `engine.kind.<kind>`.
 * Master: lib/solid-engines.js, copied byte for byte to <app>/dev/ for partcraft and modelcraft.
 *
 * The pick is kept under KEY ('mesh' | 'exact' | 'smlib'; nothing stored = Exact Solids). Picking Mesh leaves the add-on switched on.
 */
export const MESH = { id: 'mesh', kind: 'mesh', name: 'Manifold', icon: 'bi-hash' };   // i18n-ignore: a product name
export const engines = () => [MESH, ...(Array.isArray(globalThis.ccSolidEngines) ? globalThis.ccSolidEngines : [])];
const KEY = 'cc.solid.engine';
export const preferred = () => { try { return localStorage.getItem(KEY) || 'exact'; } catch { return 'exact'; } };
export const prefer = (id) => { try { localStorage.setItem(KEY, String(id)); } catch { /* not kept */ } };
/** The engine in use: the pick when an add-on that is on brings it, else the first solid one, else mesh. */
export const current = () => { const all = engines(), p = preferred(); return all.find((e) => e.id === p) || all[1] || MESH; };
/** "Solid: SMLib", in the app's words. */
export const engineLabel = (t, id) => { const e = engines().find((x) => x.id === id) || MESH; return t('engine.kind.' + e.kind, { name: e.name }); };
