/* SPDX-License-Identifier: Apache-2.0 */
/**
 * render-civil.js — Render a picture from CivilCraft's 3D view: opens the shared Render dialog (render/render-ui.js: our path tracer,
 * the fast render, outside engines) on the site (render-site.js), with the view's camera. Loaded the first time it is asked for.
 *
 *   openSiteRender({ project, species, viewState: { show }, camera: () → {eye, target, fov, persp, up?}, exag, origin, viewSize, parent, say })
 */
import * as THREE from 'three';
import { openRenderDialog } from './render/render-ui.js';
import { sunPosition } from './render/sun.js';
import { cleanSettings } from './render/looks.js';
import { buildRenderSite, siteRenderScene, OWN_LOOKS } from './render-site.js';
import { el } from './ui-util.js';
import { t } from './i18n.js';

const STORE = 'civilcraft.render';
const SUN_STORE = 'civilcraft.sun';   // the 3D view's own Sun menu (drive-ui.js)
export const FAST_BUDGET = 4e6, TRACE_BUDGET = 60e6;

const read = (key) => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
const fin = (v) => v !== null && v !== '' && Number.isFinite(Number(v));

/** The date, time and place the picture's sun starts from: the view's Sun menu where it is on, else 21 June, 15:00, at the site. */
async function siteSun(project) {
  const view = read(SUN_STORE) || {};
  let lat = null, lon = null;
  if (fin(view.lat) && fin(view.lon)) { lat = Number(view.lat); lon = Number(view.lon); }
  const o = project.state.site?.origin;
  if (lat === null && o && fin(o.lat) && fin(o.lon)) { lat = o.lat; lon = o.lon; }
  const at = project.state.alignments?.[0]?.pis?.[0] || project.state.pads?.[0]?.pts?.[0] || project.points?.[0] || project.state.landscape?.plants?.[0];
  if (lat === null && project.state.crs && at) {
    try {
      const { transformer } = await import('./crs.js');
      const [x, y] = transformer(project.state.crs, null)(at.x, at.y);
      if (Number.isFinite(x) && Number.isFinite(y) && Math.abs(y) <= 90) { lat = y; lon = x; }
    } catch { /* a system we cannot turn into latitude: assumed below */ }
  }
  const src = lat === null ? 'assumed' : 'site';
  if (lat === null) { lat = 40; lon = -105; }
  const d = view.on ? /^\d{4}-(\d\d)-(\d\d)$/.exec(view.date || '') : null, h = view.on ? /^(\d\d):(\d\d)/.exec(view.time || '') : null;
  return { month: d ? Number(d[1]) : 6, day: d ? Number(d[2]) : 21, hour: h ? Number(h[1]) + Number(h[2]) / 60 : 15, lat, lon, tz: view.on && fin(view.utc) ? Number(view.utc) : Math.round(lon / 15), src };
}

export async function openSiteRender({ project, species = null, show, camera, exag = 1, origin, viewSize, parent, say = () => {} }) {
  const built = buildRenderSite({ project, species, show });
  if (!built.site.meshes.length && !built.plants.length && !built.site.instances?.length) { say(t('v3d.empty')); return null; }
  let detail = null;
  if (built.plants.length) { try { detail = await import('./detail.js'); } catch { detail = null; } }
  const sun = await siteSun(project);
  const view = { ...camera(), exag, origin };
  const build = ({ settings = null, budget } = {}) => {
    const s = settings || cleanSettings(read(STORE) || {});
    const scene = siteRenderScene(THREE, built, { view, detail, budget: budget !== undefined ? budget : s.mode === 'hq' ? TRACE_BUDGET : FAST_BUDGET });
    const p = sunPosition(s.sun ? { ...sun, ...s.sun } : sun);
    scene.sun = p.up ? p.dir : null;
    return scene;
  };
  const counts = () => {
    const probe = build({ budget: 0 });
    const n = new Map();
    for (const it of probe.items) if (it.look.startsWith('#')) n.set(it.look, (n.get(it.look) || 0) + (it.geometry.attributes.position.count / 3));
    probe.dispose();
    return [...n].sort((a, b) => b[1] - a[1]).map(([key, faces]) => ({ key, faces, look: OWN_LOOKS[key] }));
  };
  const name = () => (project.state.name || 'site').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 80) || 'site';
  if (exag !== 1) say(t('v3d.picture.true', { x: exag }));
  return openRenderDialog({
    scene: (s) => build({ settings: s }),
    viewSize,
    colors: counts,
    modelSun: () => sun,
    settings: cleanSettings({ mode: 'hq', sky: 'physical', ...(read(STORE) || {}) }),
    save: (s) => { try { localStorage.setItem(STORE, JSON.stringify(s)); } catch { /* this visit only */ } },
    download: (blob, file) => { const a = el('a', { href: URL.createObjectURL(blob), download: file }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); },
    fileBase: name,
    viewHints: () => ({ section: false, inside: false }),
    handoff: async (s, z) => (await import('./handoff-civil.js')).civilHandoff({ build, name: name() })(s, z),
    say,
    parent,
  });
}
