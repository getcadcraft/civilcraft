/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sitelink-ui.js — the "Site link" window in CivilCraft (0.13 FX.720, lane site-link): start a link to BimCraft, send the site now, save the link file,
 * and see each linked object with its state. The package work is sitelink-civil.js and ./sitelink.js; this file is DOM only.
 *
 *   createSiteLink({ root, el, project, say, download, fileStem, bimUrl, bimApp }) → { open(), start(), send(), saveFile(), state(), refreshWindow() }   window.ccSiteLink
 *
 * Menu: a "Site link" entry is added to the Surface group's More menu (the page's menu list is built by ui.inc, which this lane does not edit).
 * "Send ground to BimCraft" in the Point clouds add-on calls window.ccSiteLink.start() (no link yet) or .send() (a link exists).
 */
import * as SL from './sitelink.js';
import { packageFromProject, newLinkRecord, nextRev, objectsOf, refsFromPackage, applyIncoming, padFromRef, parcelFromRef } from './sitelink-civil.js';
import { newHandoffId, putHandoff } from './handoff.js';
import { openWin } from './eg-win.js';
import { t } from './i18n.js';

export function createSiteLink(h) {
  const { root, el, say } = h;
  const store = SL.idbStore(globalThis.indexedDB), channel = SL.openChannel();
  const sent = new Map();   // object id → hash at the last send (this visit)
  let win = null, busy = '', lastSent = null, replies = [], refs = [], lastBimRev = 0;
  const P = () => h.project();
  const words = (e) => (e && e.code ? t(e.code, e.vars) : String((e && e.message) || e));
  const link = () => P().state.siteLink || null;
  const btn = (label, icon, fn, attr = '') => { const b = el('button', { type: 'button', className: 'btn-line btn-sm-cc', ...(attr ? { [attr]: '' } : {}) }, el('i', { className: 'bi bi-' + icon, 'aria-hidden': 'true' }), ' ' + label); b.onclick = fn; return b; };   // i18n-ignore: CSS class part

  const now = () => { const l = link(); if (!l) return null; const { pkg } = packageFromProject(P(), { link: l.link, rev: 0, origin: l.origin }); return pkg; };
  /** One state per linked object: new / changed / sent, against the hashes of the last send. */
  function rows() {
    const l = link();
    if (!l) return [];
    let objs = [];
    try { objs = objectsOf(P(), l.origin).map((o) => ({ ...o, hash: SL.objectHash(o) })); } catch { return []; }
    return objs.map((o) => ({ id: o.id, kind: o.kind, name: o.name, state: !sent.has(o.id) ? 'new' : sent.get(o.id) === o.hash ? 'sent' : 'changed' }));
  }

  /** Publish the package where BimCraft's tab finds it (IndexedDB + channel). → { pkg, n } */
  async function send() {
    const l = link();
    if (!l) return start();
    busy = 'send'; redraw();
    try {
      const { pkg } = packageFromProject(P(), { link: l.link, rev: nextRev(globalThis.localStorage || { getItem() {}, setItem() {} }, l.link), origin: l.origin, replies: takeReplies() });
      await SL.publish(store, channel, pkg);
      for (const o of pkg.objects) sent.set(o.id, o.hash);
      lastSent = { at: new Date(), n: pkg.objects.length, rev: pkg.rev };
      say(t('sl.c.sent', { n: pkg.objects.length, app: h.bimApp() || 'BimCraft' }));
      return { pkg, n: pkg.objects.length };
    } catch (e) { say(t('sl.c.failed', { error: words(e) }), true); }
    finally { busy = ''; redraw(); }
  }

  /** Make the link (one undo step) and open BimCraft with the first package. Call it inside a click: the tab opens first. */
  async function start() {
    const url = h.bimUrl();
    if (!P().eg()?.surface) { say(t('sl.c.noground'), true); return; }
    if (!link()) P().change(t('sl.c.undo.start'), (s) => { s.siteLink = newLinkRecord(P()); });
    const l = link();
    let tab = null, id = null;
    if (url) { id = newHandoffId(); tab = globalThis.open(url + '?handoff=' + id, '_blank'); if (!tab) { say(t('sl.c.blocked'), true); return; } }
    busy = 'start'; redraw();
    try {
      const { pkg } = packageFromProject(P(), { link: l.link, rev: nextRev(globalThis.localStorage || { getItem() {}, setItem() {} }, l.link), origin: l.origin });
      const file = new File([SL.packageText(pkg)], fileName(), { type: 'application/json' });
      await SL.publish(store, channel, pkg);
      if (id) await putHandoff(id, file, 'civilcraft', { kind: 'sitelink', n: pkg.objects.length });
      else saveBlob(file);
      for (const o of pkg.objects) sent.set(o.id, o.hash);
      lastSent = { at: new Date(), n: pkg.objects.length, rev: pkg.rev };
      say(t(id ? 'sl.c.started' : 'sl.c.saved', { n: pkg.objects.length, app: h.bimApp() || 'BimCraft', file: file.name }));
    } catch (e) { tab?.close(); say(t('sl.c.failed', { error: words(e) }), true); }
    finally { busy = ''; redraw(); }
  }
  const fileName = () => (h.fileStem?.() || 'site') + SL.FILE_SUFFIX;
  const saveBlob = (file) => h.download(file.name, file);
  async function saveFile() {
    const l = link();
    if (!l) return start();
    try {
      const { pkg } = packageFromProject(P(), { link: l.link, rev: nextRev(globalThis.localStorage || { getItem() {}, setItem() {} }, l.link), origin: l.origin });
      saveBlob(new File([SL.packageText(pkg)], fileName(), { type: 'application/json' }));
      say(t('sl.c.saved', { n: pkg.objects.length, file: fileName() }));
    } catch (e) { say(t('sl.c.failed', { error: words(e) }), true); }
  }

  const takeReplies = () => { const r = replies; replies = []; return r; };
  /** BimCraft's objects (buildings, the site outline, terrain regions) as reference outlines; kept with the store's package, not in the project history. */
  async function takeBim() {
    const l = link();
    if (!l) return;
    let raw = null;
    try { raw = await store.get('package', SL.packageKey(l.link, 'bimcraft')); } catch { return; }
    if (!raw) return;
    try {
      const pkg = SL.readPackage(raw);
      if (pkg.from !== 'bimcraft' || pkg.rev <= lastBimRev) return;
      lastBimRev = pkg.rev; refs = refsFromPackage(pkg, P().state.units);
      if (JSON.stringify(P().state.siteRefs || []) !== JSON.stringify(refs)) P().change(t('sl.c.undo.refs'), (st) => { st.siteRefs = refs; if (!st.siteRefs.length) delete st.siteRefs; });   // saved in the file and one undo step
      globalThis.civilcraft?.mounts?.redraw?.();
      redraw();
    } catch { /* a damaged package is left */ }
  }
  /** Changes BimCraft sent (walls, lots): applied by lane B's applyChange, one undo step each, then the site goes back with the owner's answers. */
  async function takeChanges() {
    const l = link();
    if (!l) return;
    const changes = await SL.takeChanges(store, l.link);
    if (!changes.length) return;
    let apply = async () => ({ ok: false, problems: ['sitelink.unavailable'] });
    try { apply = (await import('./sitelink-civil-apply.js')).applyChange; } catch { /* lane B's file is not there yet */ }
    // the owner's version wins: a change made against an older version of the object (its hash is not the object's hash now) is refused as stale
    const now = new Map(objectsOf(P(), l.origin, { kinds: ['wall', 'lot'] }).map((o) => [o.id, SL.objectHash(o)]));
    const fresh = changes.filter((c) => !c.baseHash || now.get(c.id) === c.baseHash), stale = changes.filter((c) => !fresh.includes(c));
    replies = [...stale.map((c) => ({ id: c.id, ok: false, problems: ['sitelink.stale'] })), ...(await applyIncoming(P(), fresh, { ...l, units: P().state.units }, apply))];
    globalThis.civilcraft?.refresh?.();
    await send();
  }
  channel.on((m) => { if (!m || m.link !== link()?.link) return; if (m.type === 'package' && m.from === 'bimcraft') takeBim(); else if (m.type === 'change') takeChanges(); });
  globalThis.addEventListener?.('focus', () => { takeBim(); takeChanges(); });
  globalThis.civilcraft?.mounts?.overlay?.((c2d, v) => {
    for (const r of P().state.siteRefs || []) {
      if (!r.ring?.length) continue;
      c2d.save(); c2d.strokeStyle = r.kind === 'bldg' ? '#c0392b' : r.kind === 'site' ? '#7f8c8d' : '#27ae60'; c2d.setLineDash([6, 4]); c2d.lineWidth = 1.5; c2d.beginPath();
      r.ring.forEach((p, i) => { const q = v.toScreen(p.x, p.y); if (i) c2d.lineTo(q.x, q.y); else c2d.moveTo(q.x, q.y); });
      c2d.closePath(); c2d.stroke(); c2d.restore();
    }
  });

  function build(body) {
    const l = link(), R = rows();
    const kids = [el('p', { className: 'cv-note' }, t('sl.c.lead', { app: h.bimApp() || 'BimCraft' }))];
    if (!l) {
      kids.push(el('div', { className: 'cv-actions' }, btn(t('sl.c.start', { app: h.bimApp() || 'BimCraft' }), 'box-arrow-up-right', start, 'data-sl-start')));
      if (!P().eg()?.surface) kids.push(el('p', { className: 'cv-note', 'data-sl-noground': '' }, t('sl.c.noground')));
    } else {
      kids.push(el('p', { className: 'cv-note', 'data-sl-link': l.link }, t('sl.c.linked', { name: l.bim?.name || h.bimApp() || 'BimCraft' }) + (lastSent ? ' ' + t('sl.c.last', { n: lastSent.n, time: lastSent.at.toLocaleTimeString() }) : '')));
      kids.push(el('div', { className: 'cv-actions' },
        btn(t('sl.c.send'), 'arrow-repeat', send, 'data-sl-send'),
        btn(t('sl.c.open', { app: h.bimApp() || 'BimCraft' }), 'box-arrow-up-right', start, 'data-sl-open'),
        btn(t('sl.c.file'), 'file-earmark-arrow-down', saveFile, 'data-sl-file')));
      kids.push(el('h3', { className: 'cv-h3' }, t('sl.c.objects')));
      kids.push(R.length ? el('ul', { className: 'cv-plainlist', 'data-sl-list': '' }, ...R.map((r) => el('li', { 'data-sl-row': r.id, 'data-sl-state': r.state }, el('strong', {}, r.name || r.id), ' ', el('span', { className: 'cv-note' }, t('sl.c.kind.' + r.kind) + ' - ' + t('sl.c.state.' + r.state))))) : el('p', { className: 'cv-note' }, t('sl.c.none')));
    }
    const refRows = P().state.siteRefs || [];
    if (l) {
      kids.push(el('h3', { className: 'cv-h3' }, t('sl.c.frombim', { app: h.bimApp() || 'BimCraft' })));
      kids.push(refRows.length ? el('ul', { className: 'cv-plainlist', 'data-sl-refs': '' }, ...refRows.map((r) => el('li', { 'data-sl-ref': r.id },
        el('strong', {}, r.name), ' ', el('span', { className: 'cv-note' }, t('sl.c.ref.' + r.kind)), ' ',
        r.kind === 'bldg' ? btn(t('sl.c.makepad'), 'bounding-box', () => { padFromRef(P(), r); globalThis.civilcraft?.refresh?.(); say(t('sl.c.padmade', { name: r.name })); }, 'data-sl-makepad') : null,
        r.kind === 'site' ? btn(t('sl.c.makeparcel'), 'pentagon', () => { parcelFromRef(P(), r); globalThis.civilcraft?.refresh?.(); say(t('sl.c.parcelmade')); }, 'data-sl-makeparcel') : null))) : el('p', { className: 'cv-note' }, t('sl.c.frombim.none', { app: h.bimApp() || 'BimCraft' })));
    }
    if (busy) kids.push(el('p', { className: 'cv-note', role: 'status' }, t('sl.c.busy')));
    body.replaceChildren(...kids);
  }
  function redraw() { win?.redraw(); }
  function open() {
    if (win && document.body.contains(win.dlg)) { win.redraw(); win.dlg.focus?.(); return; }
    win = openWin({ root, el }, 'cv-sitelink', 'sl.c.title', build);
    win.onClose = () => { win = null; };
  }
  // the menu entry, in the Surface group's More menu
  const list = root.querySelector('[data-group-menu="Surface"] .cv-menu-list');
  if (list && !list.querySelector('[data-sl-menu]')) {
    const b = el('button', { type: 'button', role: 'menuitem', 'data-cmd': 'site-link', 'data-sl-menu': '', title: t('sl.c.tb.title', { app: h.bimApp() || 'BimCraft' }) }, t('sl.c.tb'));
    b.addEventListener('click', () => { b.closest('details')?.removeAttribute('open'); open(); });
    list.append(b);
  }
  takeBim(); takeChanges();
  const api = { open, start, send, saveFile, takeBim, takeChanges, refs: () => P().state.siteRefs || [], state: () => ({ linked: !!link(), link: link()?.link || '', rows: rows(), lastSent }), refreshWindow: () => { if (win) win.redraw(); } };
  globalThis.ccSiteLink = api;
  return api;
}
