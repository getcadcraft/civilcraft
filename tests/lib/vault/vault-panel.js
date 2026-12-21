/* SPDX-License-Identifier: Apache-2.0 */
/**
 * vault-panel.js — the Documents panel, the same in every app that has one (0.8 SU.1058, sessions `sx-vault`, `vault-08`).
 * Canonical here (lib/vault); each app's copy (dev/vault/) is written by `node tools/vault/sync.mjs`. A project folder's files with
 * their revision and state, check out / check in with locks, submit, approve or reject, a new revision from a released one, broken
 * locks with a reason, archive and bring back, tick several and move them to a folder or copy them into another project folder, history, what a file uses and what uses it, a BOM
 * as CSV, and the project settings. Text through t();
 * names from files only through el() text nodes. What differs per app is the `app` adapter:
 *
 *   createVaultPanel({ el, t, print, focusCommandLine, fileHost, app }) → { open, close, node, state, useFolder, saveBlocked }
 *     fileHost  host.js getHost() (pickFolder, account); folders: Studio's bridge (window.cadcraftDesktop) or the browser's
 *               File System Access API (Chromium); elsewhere the panel says it needs one of them
 *     app = {
 *       cloud?: { request(method, url, { body, headers }) → { status, bytes() }, available?() → bool, base? ('/api/v1/vault') }   a cloud folder
 *                                         (0.8 SU.1058 step 8, VaultCloud on B2): the app's signed-in transport; absent = no cloud button
 *       kinds: ['dwg','dxf']              the file kinds this app opens (lib/vault kindOf)
 *       saveBlob(name, text, mime)        hand a file to the person (the BOM as CSV)
 *       open(rec, bytes, folder)          open the file in the app; mark it as the vault's (so openRef() answers)
 *       openRef()                         → { id, folder } of the vault file that is open now, or null
 *       current(rec)                      → { bytes, links? } the open file as the app saves it, { wrong: true } when its format is not
 *                                           the file's, or null (checked in as it lies in the folder). links = what it uses
 *       afterCheckin(rec)                 the open file is now the vault's copy (mark it saved)
 *       extras: ['fields', …]             extra per-file action names (strings sx.vault.act.<name>), shown for the open file
 *       runExtra(name, rec, H)            → true when handled;  revActions(rec, r, H) → node | null (a revision row's buttons)
 *       propose(rec, H) / review(rec, H)  MW.1186: Propose changes on a file you cannot check out / go through the proposals sent to the one you hold;
 *                                         saveNote() → sentence | null (SAVE refused)
 *       detail(rec, H)                    → node | null (under a Revisions list);  afterApprove(rec, H);  onSelect();  onClose()
 *     }
 *   H (handed to the adapter) = { st, run(fn), say(r, key, vars), btn(label, onclick, cls, data), render(), refresh(), print, t, el }
 */
import { openVault, initVault, kindOf, cleanFolder } from './vault.js';
import { fromHostFolder } from './vault-fs.js';
import { cloudFs } from './vault-cloud.js';
import { whereUsed, usesOf, bom, bomCsv, revisionTable } from './vault-links.js';
import { actionsFor, errorKey, stateKey, identity, saveIdentity, folderNote, readOnlyKey, settingsForm, settingsPatch, ASME_SKIP,
  searchFiles, searchPaths, searchWords, fileName, folderOf, openProposals } from './vault-model.js';
import { createBackupUi } from './vault-backup-ui.js';

const MAX_UNTRACKED = 200;
const SET_LABEL = { approvers: 'sx.vault.set.approvers', admins: 'sx.vault.set.admins', revSkip: 'sx.vault.set.revskip', staleLockDays: 'sx.vault.set.stale' };
const CSV_COLS = ['item', 'level', 'number', 'name', 'path', 'rev', 'state', 'qty', 'total', 'note'];
const when = (iso) => { try { return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); } catch { return String(iso || ''); } };
const base = (p) => String(p).split('/').pop();

export function createVaultPanel({ el: baseEl, t, print, focusCommandLine, fileHost, app }) {
  // the apps' el() helpers differ on `dataset` (one assigns it, one sets it); data-* attributes work with all of them
  const kebab = (k) => 'data-' + k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
  const el = (tag, props = {}, ...kids) => {
    if (!props || !props.dataset) return baseEl(tag, props, ...kids);
    const { dataset, ...rest } = props;
    for (const [k, v] of Object.entries(dataset)) rest[kebab(k)] = v === '' ? true : String(v);
    return baseEl(tag, rest, ...kids);
  };
  const canOpenRec = (rec) => !!rec && (app.kinds || []).includes(rec.kind);
  let node = null, body = null, find = null;   // body: [top, search bar, list]; the bar is never rebuilt, so focus and caret stay in it
  const bridge = typeof window !== 'undefined' && window.cadcraftDesktop && Number(window.cadcraftDesktop.version) >= 1 ? window.cadcraftDesktop : null;
  const store = (() => { try { return window.localStorage; } catch { return null; } })();
  const st = { settings: {}, setOpen: false, fsx: null, folder: '', vault: null, files: [], scan: null, sel: null, busy: false, error: '', notice: '', prompt: null,
    who: identity(store, fileHost?.account?.() || null), detail: 'history', events: [], query: '', unOpen: false, showArchived: false,
    ticked: new Set(), move: null, moving: null, report: null, copy: null, handle: null };   // ticked: 'i:' + id (in the vault) or 'p:' + path (not in it)
  const forgetPicks = () => { st.ticked.clear(); st.move = null; st.copy = null; st.report = null; };

  const canPick = () => !!(bridge?.openFolderDialog || (typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function'));
  const ctx = () => ({ user: st.who.user, machine: st.who.machine });
  const say = (r, okKey, vars = {}) => {
    if (r && r.ok) { st.error = ''; st.notice = t(okKey, vars); print(st.notice); }
    else { st.notice = ''; st.error = t(errorKey(r?.code), { who: r?.lock?.user || '', machine: r?.lock?.machine || '', state: r?.state ? t(stateKey(r.state)) : '' }); }
  };
  const recOf = (id) => st.files.find((f) => f.id === id) || null;
  const isOpen = (rec) => { const r = rec && app.openRef?.(); return !!r && r.id === rec.id && r.folder === st.folder; };

  async function refresh({ scan = true } = {}) {
    if (!st.vault) { render(); return; }
    try {
      st.files = await st.vault.files();
      st.settings = (await st.vault.state()).settings;
      if (scan) st.scan = await st.vault.scan({ hash: true });
      const here = new Set([...st.files.map((f) => 'i:' + f.id), ...(st.scan?.untracked || []).map((p) => 'p:' + p)]);
      for (const k of st.ticked) if (!here.has(k)) st.ticked.delete(k);
      if (!st.ticked.size) { st.move = null; st.copy = null; }
      if (st.sel) st.events = await st.vault.history(st.sel);
    } catch (e) { st.error = t('sx.vault.err.read', { why: e?.message || '' }); }
    render();
  }
  async function run(fn) {
    if (st.busy) return;
    st.busy = true; render();
    try { await fn(); } catch (e) { console.error(e); st.error = t('sx.vault.err.other', { why: e?.message || '' }); }
    st.busy = false;
    await refresh();
  }

  async function pickFolder() {
    const f = await fileHost.pickFolder({ write: true, id: 'cadcraft-vault', title: t('sx.vault.pick') }).catch(() => null);
    if (!f) return;
    st.fsx = fromHostFolder(f, bridge);
    if (!st.fsx) { st.error = t('sx.vault.err.folder'); render(); return; }
    st.folder = f.path || f.name; st.handle = f.handle || null;
    st.query = ''; st.showArchived = false; forgetPicks();
    st.vault = await openVault(st.fsx, ctx());
    st.sel = null; st.scan = null; st.error = ''; st.notice = '';
    await refresh();
  }
  // ---- a cloud folder (VaultCloud: the server supplies the strict exclusive create the vault's locks need)
  const cloudOk = () => { const c = app.cloud; return !!(c && typeof c.request === 'function' && (typeof c.available !== 'function' || c.available())); };
  const cloudBase = () => String(app.cloud?.base || '/api/v1/vault').replace(/\/+$/, '');
  async function pickCloud() {
    st.error = '';
    try {
      const r = await app.cloud.request('GET', cloudBase() + '/folders');
      if (r.status === 401 || r.status === 403) { st.error = t('sx.vault.cloud.signin'); st.cloudList = null; render(); return; }
      if (r.status !== 200) { st.error = t('sx.vault.cloud.err', { status: r.status }); st.cloudList = null; render(); return; }
      st.cloudList = (JSON.parse(new TextDecoder().decode(await r.bytes())).data?.folders || []).slice(0, 100);
    } catch (e) { st.error = t('sx.vault.cloud.err', { status: e?.status || 0 }); st.cloudList = null; }
    render();
  }
  async function useCloud(f) {
    st.fsx = cloudFs(app.cloud.request, cloudBase() + '/' + encodeURIComponent(f.uuid));
    st.folder = f.workspace + ' / ' + f.name; st.handle = null; st.cloudList = null; st.query = ''; st.showArchived = false; forgetPicks();
    try { st.vault = await openVault(st.fsx, ctx()); } catch (e) { st.vault = null; st.error = t('sx.vault.err.read', { why: e?.message || '' }); }
    st.sel = null; st.scan = null; st.notice = '';
    await refresh();
  }
  const reopen = async () => { if (st.fsx) st.vault = await openVault(st.fsx, ctx()); };

  // ---- actions
  async function act(name, rec, text = '') {
    const v = st.vault;
    if (!st.who.user) { st.prompt = { kind: 'who' }; render(); return; }
    if (name === 'open') return run(async () => {
      const bytes = await st.fsx.read(rec.path);
      if (!bytes) { st.error = t('sx.vault.err.missing_file'); return; }
      await app.open(rec, bytes, st.folder);
      api.close();   // it is a modal dialog: the person opened the file to see it
      print(t(rec.archived ? 'sx.vault.opened.archived' : rec.lock?.mine ? 'sx.vault.opened.mine' : 'sx.vault.opened.readonly', { name: rec.path, rev: rec.rev }));
    });
    if (name === 'checkout') return run(async () => say(await v.checkOut(rec.id, { note: text }), 'sx.vault.done.checkout', { name: rec.path }));
    if (name === 'newrev') return run(async () => { const r = await v.checkOut(rec.id, { newRevision: true }); say(r, 'sx.vault.done.newrev', { name: rec.path, next: r.next || '' }); });
    if (name === 'checkin') return run(async () => {
      let uses;
      if (isOpen(rec)) {
        if (app.beforeCheckin && !(await app.beforeCheckin(rec))) return;   // 0.16: the app may ask first (a project policy); optional, absent = no question
        const cur = app.current?.(rec);
        if (cur && cur.wrong) { st.error = t('sx.vault.err.format', { name: rec.path }); return; }
        if (cur) { await st.fsx.write(rec.path, cur.bytes); uses = cur.links; }
        app.afterCheckin?.(rec);
      }
      const r = await v.checkIn(rec.id, { note: text, ...(uses ? { uses } : {}) });
      say(r, r.same ? 'sx.vault.done.checkin.same' : 'sx.vault.done.checkin', { name: rec.path, rev: r.rev || '' });
    });
    if (name === 'undo') return run(async () => say(await v.undoCheckOut(rec.id, { revert: false }), 'sx.vault.done.undo', { name: rec.path }));
    if (name === 'submit') return run(async () => say(await v.submit(rec.id, { note: text }), 'sx.vault.done.submit', { name: rec.path }));
    if (name === 'approve') return run(async () => { const r = await v.approve(rec.id, { approver: text }); say(r, 'sx.vault.done.approve', { name: rec.path, rev: r.rev || '', who: text }); if (r.ok) await app.afterApprove?.(rec, H); });
    if (name === 'reject') return run(async () => say(await v.reject(rec.id, { reason: text }), 'sx.vault.done.reject', { name: rec.path }));
    if (name === 'obsolete') return run(async () => say(await v.obsolete(rec.id, { reason: text }), 'sx.vault.done.obsolete', { name: rec.path }));
    if (name === 'archive') return run(async () => say(await v.archive(rec.id, { reason: text }), 'sx.vault.done.archive', { name: rec.path }));
    if (name === 'unarchive') return run(async () => say(await v.unarchive(rec.id), 'sx.vault.done.unarchive', { name: rec.path }));
    if (name === 'breaklock') return run(async () => say(await v.breakLock(rec.id, { reason: text }), 'sx.vault.done.breaklock', { name: rec.path }));
    if (name === 'propose' && app.propose) return app.propose(rec, H);   // MW.1186: the app opens a working copy and sends it
    if (name === 'review' && app.review) return app.review(rec, H);
    if (await app.runExtra?.(name, rec, H)) return;
  }
  // actions that take a typed value first (approver, reason, note)
  const ASKS = { approve: 'sx.vault.ask.approver', reject: 'sx.vault.ask.reason', breaklock: 'sx.vault.ask.break', obsolete: 'sx.vault.ask.obsolete', checkin: 'sx.vault.ask.note', archive: 'sx.vault.ask.archive' };
  /** Archiving a file others use: the question names up to five of them and says how many there are. */
  function archiveQuestion(rec) {
    const users = [...new Set(whereUsed(st.files, rec.id).map((u) => u.file.path))];
    if (!users.length) return t('sx.vault.ask.archive');
    return t(users.length > 5 ? 'sx.vault.ask.archive.more' : 'sx.vault.ask.archive.used', { n: users.length, names: users.slice(0, 5).join(', ') });
  }
  function start(name, rec) {
    if (ASKS[name]) { st.prompt = { kind: name, id: rec.id, value: name === 'approve' ? st.who.user : '' }; render(); body.querySelector('[data-vault-prompt] input')?.focus(); return; }
    act(name, rec);
  }

  // ---- views
  const btn = (label, onclick, cls = 'btn-line', data = {}) => el('button', { type: 'button', className: cls === 'cc-linkbtn' ? 'cc-vlink btn-link-cc' : 'cc-vbtn btn-xs-cc ' + (cls === 'btn-plot' ? 'btn-plot' : 'btn-line') + (cls === 'btn-danger' ? ' btn-danger' : ''), disabled: st.busy, onclick, dataset: data }, label);

  function promptView() {
    const p = st.prompt;
    if (!p) return null;
    const asked = p.kind === 'who' ? t('sx.vault.ask.who') : p.kind === 'init' ? t('sx.vault.ask.name') : p.kind === 'archive' && recOf(p.id) ? archiveQuestion(recOf(p.id)) : t(ASKS[p.kind]);
    const input = el('input', { type: 'text', className: 'cc-vinput field-cc', value: p.kind === 'who' ? st.who.user : p.value || '', maxLength: p.kind === 'who' ? 80 : 500,
      'aria-label': asked });
    const machine = p.kind === 'who' ? el('input', { type: 'text', className: 'cc-vinput field-cc', value: st.who.machine, maxLength: 80, 'aria-label': t('sx.vault.ask.machine') }) : null;
    const ok = async () => {
      const val = input.value.trim();
      const rec = recOf(p.id);
      st.prompt = null;
      if (p.kind === 'who') { st.who = { user: val, machine: machine.value.trim() || st.who.machine }; saveIdentity(store, st.who); await reopen(); return refresh({ scan: false }); }
      if (p.kind === 'init') return run(async () => { const r = await initVault(st.fsx, { name: val }, ctx()); if (r.ok) st.vault = r.vault; say(r, 'sx.vault.done.init', { name: val }); });
      if (rec) act(p.kind, rec, val);
    };
    const form = el('form', { className: 'cc-vault-prompt', dataset: { vaultPrompt: p.kind }, onsubmit: (e) => { e.preventDefault(); ok(); } },
      el('label', {}, asked, ' ', input),
      machine ? el('label', {}, t('sx.vault.ask.machine'), ' ', machine) : null,
      el('div', { className: 'cc-vault-acts' }, el('button', { type: 'submit', className: 'cc-vbtn btn-plot btn-xs-cc' }, t('sx.vault.ok')), btn(t('sx.vault.cancel'), () => { st.prompt = null; render(); })));
    return form;
  }

  async function saveSettings(form) {
    if (!st.who.user) { st.prompt = { kind: 'who' }; render(); return; }
    return run(async () => say(await st.vault.setSettings(settingsPatch(form)), 'sx.vault.done.settings'));
  }
  function settingsView() {
    const cur = settingsForm(st.settings);
    const field = (key, area) => (area
      ? el('textarea', { className: 'cc-vinput field-cc', rows: 3, name: key, value: cur[key], 'aria-label': t(SET_LABEL[key]) })
      : el('input', { className: 'cc-vinput field-cc', type: key === 'staleLockDays' ? 'number' : 'text', name: key, value: cur[key], 'aria-label': t(SET_LABEL[key]), ...(key === 'staleLockDays' ? { min: 1, max: 3650 } : {}) }));
    const approvers = field('approvers', true), admins = field('admins', true), revSkip = field('revSkip'), stale = field('staleLockDays');
    const four = el('input', { type: 'checkbox', name: 'approverNotAuthor', checked: cur.approverNotAuthor });
    const asme = el('input', { type: 'checkbox', name: 'asme', checked: cur.revSkip === ASME_SKIP, onchange: () => { revSkip.value = asme.checked ? ASME_SKIP : ''; } });
    const read = () => ({ approvers: approvers.value, admins: admins.value, approverNotAuthor: four.checked, revSkip: revSkip.value, staleLockDays: stale.value });
    return el('details', { className: 'cc-vault-settings', open: !!st.setOpen, ontoggle: (e) => { st.setOpen = e.target.open; }, dataset: { vaultSettings: '' } },
      el('summary', {}, t('sx.vault.set.title')),
      el('form', { onsubmit: (e) => { e.preventDefault(); saveSettings(read()); } },
        el('label', {}, t('sx.vault.set.approvers'), approvers), el('label', {}, t('sx.vault.set.admins'), admins),
        el('label', { className: 'cc-vault-check' }, four, ' ', t('sx.vault.set.foureyes')),
        el('label', { className: 'cc-vault-check' }, asme, ' ', t('sx.vault.set.asme')),
        el('label', {}, t('sx.vault.set.revskip'), revSkip), el('label', {}, t('sx.vault.set.stale'), stale),
        el('p', { className: 'cc-note' }, t('sx.vault.set.note')),
        el('div', { className: 'cc-vault-acts' }, el('button', { type: 'submit', className: 'cc-vbtn btn-plot btn-xs-cc', disabled: st.busy }, t('sx.vault.set.save')))));
  }

  const archivedMark = (f) => (f.archived ? ' — ' + t('sx.vault.csv.archived') : '');
  function detailView(rec) {
    const tabs = ['history', 'revisions', 'uses', 'used'].map((k) => el('label', { className: 'cc-vault-tab' },
      el('input', { type: 'radio', name: 'cc-vault-detail', value: k, checked: st.detail === k, onchange: () => { st.detail = k; render(); } }), ' ', t('sx.vault.detail.' + k)));
    let list;
    const moved = (e) => e.type === 'rename' && fileName(e.from || '') === fileName(e.to || '') && folderOf(e.from || '') !== folderOf(e.to || '');
    if (st.detail === 'history') list = st.events.map((e) => el('li', {}, el('strong', {}, moved(e) ? t('sx.vault.ev.moved', { to: e.to }) : t('sx.vault.ev.' + e.type.replace(/-/g, '_'), { rev: e.rev || '', to: e.to || '', next: e.next || '', n: e.n || '', accepted: e.accepted ?? '', declined: e.declined ?? '', base: e.base?.rev || '' })), ' ',
      el('span', { className: 'cc-note' }, [when(e.at), e.by + (e.machine ? ' (' + e.machine + ')' : ''), e.approver ? t('sx.vault.by.approver', { who: e.approver }) : '', e.type === 'add' && e.from ? t('sx.vault.ev.copied_from', { from: e.from }) : '', e.reason || e.note || ''].filter(Boolean).join(' · '))));
    else if (st.detail === 'revisions') list = [...rec.revs].reverse().map((r) => el('li', { className: 'cc-vault-rev-row', dataset: { vaultRev: r.rev } }, el('strong', {}, r.rev), ' ', el('span', { className: 'cc-note' }, [when(r.at), r.by, r.approver ? t('sx.vault.by.approver', { who: r.approver }) : '', r.note].filter(Boolean).join(' · ')),
      app.revActions?.(rec, r, H) || null));
    else if (st.detail === 'uses') list = usesOf(st.files, rec.id).map((u) => el('li', {}, u.file ? u.file.path + ' (' + u.file.rev + ')' + archivedMark(u.file) : u.link.ref || u.link.name || '', u.file ? null : el('span', { className: 'cc-note' }, ' ' + t('sx.vault.notinvault')),
      u.link.qty ? el('span', { className: 'cc-note' }, ' × ' + u.link.qty) : null));
    else list = whereUsed(st.files, rec.id).map((u) => el('li', {}, u.file.path + ' (' + u.file.rev + ')' + archivedMark(u.file)));
    const rows = revisionTable(rec);
    return el('section', { className: 'cc-vault-detail', 'aria-label': t('sx.vault.detail.title', { name: rec.path }) },
      el('div', { className: 'cc-vault-tabs', role: 'radiogroup', 'aria-label': t('sx.vault.detail.title', { name: rec.path }) }, ...tabs),
      list.length ? el('ul', { className: 'cc-vault-events' }, ...list) : el('p', { className: 'cc-note' }, t('sx.vault.detail.none')),
      st.detail === 'revisions' ? app.detail?.(rec, H) || null : null,
      el('div', { className: 'cc-vault-acts' },
        rec.uses?.length ? btn(t('sx.vault.bom'), () => { app.saveBlob?.(base(rec.path).replace(/\.[^.]+$/, '') + '-bom.csv', bomCsv(bom(st.files, rec.id), { head: CSV_COLS.map((k) => t('sx.vault.csv.' + k)), missing: t('sx.vault.notinvault'), cycle: t('sx.vault.csv.cycle'), archived: t('sx.vault.csv.archived'), state: (x) => t(stateKey(x)) }), 'text/csv'); }, 'btn-line', { vaultBom: '' }) : null,
        rows.length ? el('span', { className: 'cc-note' }, t('sx.vault.released.count', { n: rows.length })) : null));
  }

  // ---- tick several and move them into a folder (MW.814)
  const topName = () => t('sx.vault.move.top');
  const folderName = (f) => f || topName();
  function tickBox(key, path) {
    const box = el('input', { type: 'checkbox', className: 'cc-vault-tick', checked: st.ticked.has(key), disabled: st.busy, 'aria-label': t('sx.vault.move.tick', { name: path }),
      dataset: { vaultTick: path }, onchange: () => { if (box.checked) st.ticked.add(key); else st.ticked.delete(key); st.report = null; if (!st.ticked.size) { st.move = null; st.copy = null; } renderSel(); } });
    return box;
  }
  /** The rows of a list under one heading per folder, the top of the project first; no heading while nothing is in a folder. */
  function byFolder(items, pathOf, row) {
    const groups = new Map();
    for (const x of items) { const f = folderOf(pathOf(x)); if (!groups.has(f)) groups.set(f, []); groups.get(f).push(x); }
    if (groups.size === 1 && groups.has('')) return items.map((x) => row(x, false));
    return [...groups.keys()].sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1)).flatMap((f) => [
      el('li', { className: 'cc-vault-folderhead', dataset: { vaultFolder: f } }, el('i', { className: 'bi bi-folder', 'aria-hidden': 'true' }), ' ', folderName(f)),
      ...groups.get(f).map((x) => row(x, true))]);
  }
  async function openMove() {
    if (!st.who.user) { st.prompt = { kind: 'who' }; render(); return; }
    let folders = [];
    try { folders = await st.vault.folders(); } catch (e) { st.error = t('sx.vault.err.read', { why: e?.message || '' }); render(); return; }
    st.move = { folders, to: folders.length ? folders[0] : null, name: '' }; st.report = null; st.copy = null;   // to: null = a new folder
    renderSel();
    find.sel.querySelector(st.move.to === null ? '[data-vault-newfolder]' : 'select')?.focus();
  }
  const clock = (ms) => { const d = Math.floor(ms / 100); return String(Math.floor(d / 600)).padStart(2, '0') + ':' + String(Math.floor(d / 10) % 60).padStart(2, '0') + '.' + (d % 10); };
  function doMove() {
    const m = st.move;
    if (!m || st.busy) return;
    const folder = m.to === null ? m.name.trim() : m.to;
    if (m.to === null && !folder) { find.sel.querySelector('[data-vault-newfolder]')?.focus(); return; }
    const items = [...st.ticked].map((k) => (k.startsWith('i:') ? { id: k.slice(2) } : { path: k.slice(2) }));
    run(async () => {
      const began = Date.now();
      st.moving = { n: 0, total: items.length, began };
      const tick = setInterval(() => { if (st.moving) renderSel(); }, 100);
      let r;
      try { r = await st.vault.moveFiles(items, folder, { onProgress: (n, total) => { st.moving = { n, total, began }; renderSel(); } }); } finally { clearInterval(tick); st.moving = null; }
      if (!r.ok) { if (st.move) st.move.error = t(errorKey(r.code)); return; }   // said in the form, where the name was typed
      st.error = ''; st.notice = '';
      for (const x of r.moved) st.ticked.delete(x.id ? 'i:' + x.id : 'p:' + x.from);
      st.move = null;
      const why = (x) => (x.code === 'exists' ? t('sx.vault.move.skip.exists', { folder: folderName(r.folder) }) : x.code === 'here' ? t('sx.vault.move.skip.here')
        : t(errorKey(x.code), { who: x.lock?.user || '', machine: x.lock?.machine || '', state: '', why: x.code }));
      st.report = { text: r.moved.length ? t('sx.vault.move.done', { n: r.moved.length, folder: folderName(r.folder) }) : t('sx.vault.move.none'),
        skipped: r.skipped.map((x) => ({ path: x.path, why: why(x) })), left: r.left, broken: r.broken };
      print([st.report.text, ...st.report.skipped.map((x) => x.path + ': ' + x.why), r.left.length ? t('sx.vault.move.left', { names: r.left.join(', ') }) : '',
        r.broken.length ? t('sx.vault.move.broken') + ' ' + r.broken.map((b) => t('sx.vault.move.link', { name: b.path, target: b.uses })).join('; ') : ''].filter(Boolean).join(' '));
    });
  }
  // ---- tick several and copy them into another project folder (MW.887): project folders on this computer only
  const canCopy = () => canPick() && st.fsx?.kind !== 'cloud';
  const pickedItems = () => [...st.ticked].map((k) => (k.startsWith('i:') ? { id: k.slice(2) } : { path: k.slice(2) }));
  /** The folder picker first (called straight from the press, as the browser asks); cancelled = nothing changes. */
  async function openCopy() {
    if (st.busy) return;
    if (!st.who.user) { st.prompt = { kind: 'who' }; render(); return; }
    const f = await fileHost.pickFolder({ write: true, id: 'cadcraft-vault-copy', title: t('sx.vault.copy.pick') }).catch(() => null);
    if (!f) return;
    const fsx = fromHostFolder(f, bridge);
    if (!fsx) { st.error = t('sx.vault.err.folder'); render(); return; }
    let same = !!f.path && f.path === st.folder;
    if (!same && f.handle && st.handle) { try { same = await f.handle.isSameEntry(st.handle); } catch { same = false; } }
    if (same) {   // said in the bar, where the button was pressed
      st.copy = null; st.report = { copy: true, error: true, text: t('sx.vault.err.same_folder'), copied: [], skipped: [], failed: [] }; renderSel(); return;
    }
    const name = f.path || f.name;
    st.error = ''; st.notice = ''; st.move = null; st.report = null;
    st.copy = { fsx, folder: name, sub: '', withUses: false, error: '' };
    renderSel();
    find.sel.querySelector('[data-vault-copy-sub]')?.focus();
  }
  function doCopy() {
    const c = st.copy;
    if (!c || st.busy) return;
    if (cleanFolder(c.sub) === null) { c.error = t(errorKey('bad_folder')); renderSel(); find.sel.querySelector('[data-vault-copy-sub]')?.focus(); return; }
    const items = pickedItems();
    run(async () => {
      const began = Date.now();
      st.moving = { n: 0, total: items.length, began, copy: true };
      const tick = setInterval(() => { if (st.moving) renderSel(); }, 100);
      let r;
      try {
        const from = (await st.vault.state()).name || base(st.folder);
        r = await st.vault.copyTo(c.fsx, items, { sub: c.sub, withUses: c.withUses, from, onProgress: (n, total) => { st.moving = { n, total, began, copy: true }; renderSel(); } });
      } finally { clearInterval(tick); st.moving = null; }
      if (!r.ok) { if (st.copy) st.copy.error = t(errorKey(r.code)); return; }
      st.error = ''; st.notice = '';
      for (const x of r.copied) { st.ticked.delete('p:' + x.from); const rec = st.files.find((f) => f.path === x.from); if (rec) st.ticked.delete('i:' + rec.id); }
      st.copy = null;
      const where = r.folder ? c.folder + '/' + r.folder : c.folder;
      const how = (x) => [x.source === 'working' ? t('sx.vault.copy.how.working') : x.lockedBy ? t('sx.vault.copy.how.locked', { who: x.lockedBy })
        : x.changed ? t('sx.vault.copy.how.changed') : x.source === 'file' ? t('sx.vault.copy.how.file') : t('sx.vault.copy.how.checkin')].join('');
      st.report = { copy: true,
        text: r.copied.length ? t(r.inVault ? 'sx.vault.copy.done.vault' : 'sx.vault.copy.done.plain', { n: r.copied.length, folder: where }) : t('sx.vault.copy.none', { folder: where }),
        copied: r.copied.map((x) => ({ path: x.from, why: how(x) })),
        skipped: r.skipped.map((x) => ({ path: x.path, why: t('sx.vault.copy.skip.exists') })),
        failed: r.failed.map((x) => ({ path: x.path, why: t(errorKey(x.code), { who: '', machine: '', state: '', why: x.code }) })) };
      const line = (head, list) => (list.length ? head + ' ' + list.map((x) => x.path + ' (' + x.why + ')').join('; ') : '');
      print([st.report.text, line(t('sx.vault.copy.copied'), st.report.copied), line(t('sx.vault.copy.skipped'), st.report.skipped), line(t('sx.vault.copy.failed'), st.report.failed)].filter(Boolean).join(' '));
    });
  }
  function copyForm() {
    const c = st.copy;
    const name = el('input', { type: 'text', className: 'cc-vinput field-cc', value: c.sub, maxLength: 200, spellcheck: false, autocomplete: 'off', dataset: { vaultCopySub: '' },
      oninput: () => { st.copy.sub = name.value; st.copy.error = ''; } });
    const uses = el('input', { type: 'checkbox', checked: c.withUses, dataset: { vaultCopyUses: '' }, onchange: () => { st.copy.withUses = uses.checked; } });
    return el('form', { className: 'cc-vault-moveform cc-vault-copyform', onsubmit: (e) => { e.preventDefault(); doCopy(); } },
      el('p', { className: 'cc-note', dataset: { vaultCopyTo: '' } }, t('sx.vault.copy.to', { name: c.folder })),
      el('label', {}, el('span', {}, t('sx.vault.copy.sub')), ' ', name),
      el('label', { className: 'cc-vault-check' }, uses, ' ', t('sx.vault.copy.uses')),
      el('p', { className: 'cc-note' }, t('sx.vault.copy.about')),
      el('button', { type: 'submit', className: 'cc-vbtn btn-plot btn-xs-cc', disabled: st.busy, dataset: { vaultCopyGo: '' } }, t('sx.vault.copy.go')),
      btn(t('sx.vault.cancel'), () => { st.copy = null; renderSel(); }),
      c.error ? el('p', { className: 'cc-note cc-vault-error', role: 'alert' }, c.error) : null);
  }
  function copyReportView() {
    const r = st.report;
    const part = (key, list, attr) => (list.length ? [el('p', { className: 'cc-note' + (key === 'sx.vault.copy.failed' ? ' cc-vault-error' : '') }, t(key)),
      el('ul', {}, ...list.map((x) => el('li', { dataset: { [attr]: x.path } }, el('span', { className: 'cc-vault-path' }, x.path), ' ', el('span', { className: 'cc-note' }, x.why))))] : []);
    return el('div', { className: 'cc-vault-report', role: 'status', dataset: { vaultCopyReport: '' } },
      el('p', { className: 'cc-note' + (r.error ? ' cc-vault-error' : '') }, r.text),
      ...part('sx.vault.copy.copied', r.copied, 'vaultCopied'), ...part('sx.vault.copy.skipped', r.skipped, 'vaultSkipped'), ...part('sx.vault.copy.failed', r.failed, 'vaultFailed'),
      btn(t('sx.vault.move.close'), () => { st.report = null; renderSel(); }, 'btn-line', { vaultReportClose: '' }));
  }
  function moveForm() {
    const m = st.move, NEW = '/new';   // no folder path starts with a slash
    const name = el('input', { type: 'text', className: 'cc-vinput field-cc', value: m.name, maxLength: 200, spellcheck: false, autocomplete: 'off', dataset: { vaultNewfolder: '' },
      oninput: () => { st.move.name = name.value; st.move.error = ''; } });
    const nameRow = el('label', { hidden: m.to !== null }, el('span', {}, t('sx.vault.move.name')), ' ', name);
    const sel = el('select', { className: 'cc-vinput field-cc', dataset: { vaultMoveTo: '' }, onchange: () => { st.move.to = sel.value === NEW ? null : sel.value; nameRow.hidden = st.move.to !== null; if (st.move.to === null) name.focus(); } },
      ...[['', topName()], ...m.folders.map((f) => [f, f]), [NEW, t('sx.vault.move.new')]].map(([v, label]) => el('option', { value: v }, label)));
    sel.value = m.to === null ? NEW : m.to;
    return el('form', { className: 'cc-vault-moveform', onsubmit: (e) => { e.preventDefault(); doMove(); } },
      el('label', {}, el('span', {}, t('sx.vault.move.folder')), ' ', sel), nameRow,
      el('button', { type: 'submit', className: 'cc-vbtn btn-plot btn-xs-cc', disabled: st.busy, dataset: { vaultMoveGo: '' } }, t('sx.vault.move.go')),
      btn(t('sx.vault.cancel'), () => { st.move = null; renderSel(); }),
      m.error ? el('p', { className: 'cc-note cc-vault-error', role: 'alert' }, m.error) : null);
  }
  function reportView() {
    const r = st.report;
    return el('div', { className: 'cc-vault-report', role: 'status', dataset: { vaultMoveReport: '' } },
      el('p', { className: 'cc-note' }, r.text),
      r.skipped.length ? el('p', { className: 'cc-note' }, t('sx.vault.move.skipped')) : null,
      r.skipped.length ? el('ul', {}, ...r.skipped.map((x) => el('li', { dataset: { vaultSkipped: x.path } }, el('span', { className: 'cc-vault-path' }, x.path), ' ', el('span', { className: 'cc-note' }, x.why)))) : null,
      r.left.length ? el('p', { className: 'cc-note cc-vault-error' }, t('sx.vault.move.left', { names: r.left.join(', ') })) : null,
      r.broken.length ? el('p', { className: 'cc-note cc-vault-mod' }, t('sx.vault.move.broken')) : null,
      r.broken.length ? el('ul', {}, ...r.broken.map((b) => el('li', { dataset: { vaultBroken: b.path } }, t('sx.vault.move.link', { name: b.path, target: b.uses })))) : null,
      btn(t('sx.vault.move.close'), () => { st.report = null; renderSel(); }, 'btn-line', { vaultReportClose: '' }));
  }
  /** The bar that stays at the foot of the panel while files are ticked, moving, or just moved. */
  function renderSel() {
    if (!node || node.hidden || !find) return;
    const parts = [];
    if (st.moving) {
      const { n, total, began } = st.moving;
      const bar = el('progress', { max: total, 'aria-label': t(st.moving.copy ? 'sx.vault.copy.btn' : 'sx.vault.move.btn') });
      bar.value = Math.max(0, n - 1);
      parts.push(el('p', { className: 'cc-note', dataset: { vaultMoving: '' } }, t(st.moving.copy ? 'sx.vault.copy.busy' : 'sx.vault.move.busy', { n, total, time: clock(Date.now() - began) })), bar);
    } else if (st.vault) {
      if (st.report) parts.push(st.report.copy ? copyReportView() : reportView());
      if (st.ticked.size) {
        const shown = new Set([...find.list.querySelectorAll('.cc-vault-tick')].map((b) => b.getAttribute('data-vault-tick')));
        const hidden = [...st.ticked].filter((k) => !shown.has(k.startsWith('i:') ? recOf(k.slice(2))?.path : k.slice(2))).length;
        parts.push(el('div', { className: 'cc-vault-selrow' },
          el('strong', { dataset: { vaultSelcount: '' } }, t('sx.vault.move.selected', { n: st.ticked.size })),
          hidden && searchWords(st.query).length ? el('span', { className: 'cc-note' }, t('sx.vault.move.hidden', { n: hidden })) : null,
          st.move ? null : btn(t('sx.vault.move.btn'), () => openMove(), 'btn-plot', { vaultMove: '' }),
          st.copy || !canCopy() ? null : btn(t('sx.vault.copy.btn'), () => openCopy(), 'btn-line', { vaultCopy: '' }),
          btn(t('sx.vault.move.clear'), () => { forgetPicks(); renderList(); }, 'btn-line', { vaultMoveClear: '' })));
        if (st.move) parts.push(moveForm());
        if (st.copy) parts.push(copyForm());
      }
    }
    find.sel.hidden = !parts.length;
    find.sel.replaceChildren(...parts);
  }

  function fileRow(rec, grouped = false) {
    const acts = actionsFor(rec, { open: isOpen(rec), canOpen: canOpenRec(rec), extras: app.extras || [], canPropose: !!app.propose });
    const nOpen = openProposals(rec).length;
    const answers = (Array.isArray(rec.proposals) ? rec.proposals : []).filter((p) => p && p.state === 'closed' && p.answer && String(p.by).toLowerCase() === String(st.who.user).toLowerCase()).slice(-2);
    const arc = rec.archived;
    const lock = rec.lock;
    const lockText = lock ? t(lock.mine ? 'sx.vault.lock.mine' : lock.stale ? 'sx.vault.lock.stale' : 'sx.vault.lock.other', { who: lock.user, machine: lock.machine, when: when(lock.at) }) : '';
    const modified = st.scan?.modified.includes(rec.id), missing = st.scan?.missing.includes(rec.id);
    const sel = st.sel === rec.id;
    const searching = searchWords(st.query).length > 0;
    return el('li', { className: 'cc-vault-row' + (sel ? ' is-sel' : '') + (arc ? ' is-archived' : ''), dataset: { vaultId: rec.id, vaultState: rec.state, ...(arc ? { vaultArchived: '' } : {}) } },
      tickBox('i:' + rec.id, rec.path),
      el('button', { type: 'button', className: 'cc-vault-name', 'aria-expanded': String(sel), onclick: async () => { app.onSelect?.(); st.sel = sel ? null : rec.id; st.events = st.sel ? await st.vault.history(rec.id) : []; render(); } },
        app.kindIcon?.(rec.path) || null,
        el('span', { className: 'cc-vault-path' }, searching || grouped ? fileName(rec.path) : rec.path), ' ', el('span', { className: 'cc-vault-rev' }, rec.rev + (rec.next ? ' → ' + rec.next : ''))),
      searching ? folderNoteOf(rec.path) : null,
      el('span', { className: 'cc-vault-chip is-' + rec.state }, t(stateKey(rec.state))),
      lock ? el('span', { className: 'cc-note cc-vault-lock' + (lock.mine ? ' is-mine' : '') }, lockText) : null,
      nOpen ? el('span', { className: 'cc-note cc-vault-prop', dataset: { vaultProposals: nOpen } }, t('sx.vault.prop.count', { n: nOpen })) : null,
      ...answers.map((p) => el('span', { className: 'cc-note cc-vault-propanswer', dataset: { vaultAnswer: p.n } }, t('sx.vault.prop.answer', { n: p.n, who: p.answer.by, accepted: p.accepted | 0, declined: p.declined | 0 }) + (p.answer.note ? ' — ' + p.answer.note : ''))),
      modified ? el('span', { className: 'cc-note cc-vault-mod' }, t(lock?.mine ? 'sx.vault.modified' : 'sx.vault.modified.unlocked')) : null,
      missing ? el('span', { className: 'cc-note cc-vault-mod' }, t('sx.vault.missing')) : null,
      arc ? el('span', { className: 'cc-note cc-vault-arc' }, t('sx.vault.archived.line', { who: arc.by, when: when(arc.at), reason: arc.reason })) : null,
      el('div', { className: 'cc-vault-acts' }, ...acts.map((a) => btn(t('sx.vault.act.' + a), () => start(a, rec), a === 'checkin' || a === 'approve' ? 'btn-plot' : a === 'undo' ? 'btn-danger' : 'btn-line', { vaultAct: a }))),
      sel ? detailView(rec) : null);
  }

  // ---- find a file (MW.732). listPool() + visibleFiles() are the one place that picks the files listed: archived ones only when
  // asked for, after the others; then the search narrows whatever that is.
  const listPool = () => [...st.files.filter((f) => !f.archived), ...(st.showArchived ? st.files.filter((f) => f.archived) : [])];
  const visibleFiles = (pool) => searchFiles(pool, st.query, { stateLabel: (s) => t(stateKey(s)) });
  const folderNoteOf = (path) => el('span', { className: 'cc-note cc-vault-in' }, folderOf(path) || t('sx.vault.find.top'));
  function setQuery(text) { st.query = text; renderList(); }
  function clearQuery() { find.input.value = ''; setQuery(''); find.input.focus(); }
  function firstHit() {
    const hit = find.list.querySelector('.cc-vault-list .cc-vault-name');
    if (hit) return hit.focus();
    const un = find.list.querySelector('.cc-vault-untracked');
    if (un) { un.open = true; un.querySelector('[data-vault-add]')?.focus(); }
  }
  /** Up and Down between the files found; Up from the first goes back to the box. */
  function walkHits(e) {
    if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || !searchWords(st.query).length || !e.target.matches('.cc-vault-name')) return;
    const hits = [...find.list.querySelectorAll('.cc-vault-name')], i = hits.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1);
    e.preventDefault();
    if (i < 0) find.input.focus(); else hits[i]?.focus();
  }
  function findBar() {
    const input = el('input', { type: 'search', className: 'cc-vinput field-cc cc-vault-q', maxLength: 200, spellcheck: false, autocomplete: 'off', dataset: { vaultSearch: '' },
      oninput: () => setQuery(input.value),
      onkeydown: (e) => {
        if (e.isComposing) return;
        if (e.key === 'Escape' && input.value) { e.preventDefault(); e.stopPropagation(); clearQuery(); }   // an empty box: Esc closes the panel, as before
        else if (e.key === 'ArrowDown' && st.query) { e.preventDefault(); firstHit(); }
      } });
    const count = el('span', { className: 'cc-note cc-vault-count', 'aria-live': 'polite', dataset: { vaultCount: '' } });
    const list = el('div', { className: 'cc-vault-part', onkeydown: walkHits });
    const arcBox = el('input', { type: 'checkbox', dataset: { vaultShowArchived: '' }, onchange: () => { st.showArchived = arcBox.checked; renderList(); } });
    const arcText = el('span', {});
    const arcRow = el('label', { className: 'cc-vault-showarc', hidden: true }, arcBox, ' ', arcText);
    const bar = el('div', { className: 'cc-vault-find', hidden: true }, el('label', {}, el('span', {}, t('sx.vault.search')), input), count, arcRow);
    return { bar, input, count, list, arcRow, arcBox, arcText };
  }
  /** The vault list and the files not in it, narrowed by what is typed. */
  function renderList() {
    if (!node || node.hidden) return;
    const all = st.vault ? st.files : [], untracked = st.vault ? st.scan?.untracked || [] : [];
    const searching = searchWords(st.query).length > 0;
    find.bar.hidden = !(all.length || untracked.length);
    const nArc = all.filter((f) => f.archived).length;
    if (!nArc) st.showArchived = false;
    find.arcRow.hidden = !nArc;
    find.arcBox.checked = st.showArchived;
    find.arcText.textContent = t('sx.vault.archived.show', { n: nArc });
    if (find.input.value !== st.query) find.input.value = st.query;
    const parts = [];
    if (st.vault) {
      const pool = listPool(), files = visibleFiles(pool), paths = searchPaths(untracked, st.query);   // the whole list is searched, then capped
      find.count.textContent = searching ? t('sx.vault.find.count', { n: files.length + paths.length, total: pool.length + untracked.length }) : '';
      if (searching && !files.length && !paths.length) parts.push(el('p', { className: 'cc-note', dataset: { vaultNomatch: '' } }, t('sx.vault.find.none'), ' ', btn(t('sx.vault.find.clear'), clearQuery, 'btn-line', { vaultClear: '' })));
      else if (files.length) parts.push(el('ul', { className: 'cc-vault-list', 'aria-label': t('sx.vault.files') }, ...(searching ? files.map((f) => fileRow(f)) : byFolder(files, (f) => f.path, fileRow))));
      else if (!searching) parts.push(el('p', { className: 'cc-note' }, t(nArc ? 'sx.vault.empty.archived' : 'sx.vault.empty')));
      const un = paths.slice(0, MAX_UNTRACKED);
      if (un.length) parts.push(el('details', { className: 'cc-vault-untracked', open: searching || st.unOpen, ontoggle: (e) => { if (!searching) st.unOpen = e.target.open; } },
        el('summary', {}, t('sx.vault.untracked', { n: paths.length })),
        el('ul', {}, ...(searching ? un.map((p) => looseRow(p, false)) : byFolder(un, (p) => p, looseRow)))));
      function looseRow(p, grouped) {
        return el('li', {}, tickBox('p:' + p, p), ' ', app.kindIcon?.(p) || null, el('span', {}, searching || grouped ? fileName(p) : p), ' ', searching ? folderNoteOf(p) : null, searching ? ' ' : null,
          el('span', { className: 'cc-note' }, t('sx.vault.kind.' + kindOf(p))), ' ',
          btn(t('sx.vault.act.add'), () => run(async () => say(await st.vault.add(p), 'sx.vault.done.add', { name: p })), 'btn-line', { vaultAdd: p }));
      }
      parts.push(btn(t('sx.vault.refresh'), () => run(async () => {}), 'cc-linkbtn', { vaultRefresh: '' }));
    } else find.count.textContent = '';
    const had = node.contains(document.activeElement);
    const onName = document.activeElement?.matches?.('.cc-vault-name') ? document.activeElement.closest('[data-vault-id]')?.getAttribute('data-vault-id') : null;
    find.list.replaceChildren(...parts);
    renderSel();
    if (onName) find.list.querySelector('[data-vault-id="' + CSS.escape(onName) + '"] .cc-vault-name')?.focus();   // Enter on a row keeps the keys on it
    if (had && !node.contains(document.activeElement)) node.focus();
  }

  function render() {
    if (!node || node.hidden) return;
    const parts = [];
    if (!st.fsx) {
      parts.push(el('p', { className: 'cc-note' }, t('sx.vault.intro')));
      if (cloudOk()) {
        parts.push(btn(t('sx.vault.cloud.pick'), () => pickCloud(), canPick() ? 'btn-line' : 'btn-plot', { vaultCloud: '' }));
        if (st.cloudList) parts.push(st.cloudList.length ? el('ul', { className: 'cc-vault-cloudlist' }, ...st.cloudList.map((f) => el('li', {}, btn(f.workspace + ' / ' + f.name, () => useCloud(f), 'cc-linkbtn', { vaultCloudFolder: f.uuid }))))
          : el('p', { className: 'cc-note', dataset: { vaultCloudNone: '' } }, t('sx.vault.cloud.none')));
      }
      parts.push(canPick() ? btn(t('sx.vault.pick'), () => pickFolder(), 'btn-plot', { vaultPick: '' }) : el('p', { className: 'cc-note', dataset: { vaultNoFolders: '' } }, cloudOk() ? '' : t('sx.vault.nofolders')));
    } else {
      parts.push(el('p', { className: 'cc-note cc-vault-folder' }, t('sx.vault.folder', { name: st.folder }), ' ', btn(t('sx.vault.pick.other'), () => pickFolder(), 'cc-linkbtn')));
      parts.push(el('p', { className: 'cc-note' }, st.who.user ? t('sx.vault.you', { who: st.who.user, machine: st.who.machine }) : t('sx.vault.you.none'), ' ',
        btn(t('sx.vault.you.change'), () => { st.prompt = { kind: 'who' }; render(); }, 'cc-linkbtn', { vaultWho: '' })));
      if (!st.vault) parts.push(el('p', { className: 'cc-note' }, t('sx.vault.novault')), btn(t('sx.vault.init'), () => { if (!st.who.user) st.prompt = { kind: 'who' }; else st.prompt = { kind: 'init', value: '' }; render(); }, 'btn-plot', { vaultInit: '' }));
      else parts.push(el('p', { className: 'cc-note' }, t(folderNote(st.fsx))));
      parts.push(backup.buttons(), backup.view());   // the whole folder to a zip and back, with or without a vault
    }
    const pv = promptView();
    if (pv) parts.push(pv);
    if (st.error) parts.push(el('p', { className: 'cc-note cc-vault-error', role: 'alert' }, st.error));
    if (st.notice) parts.push(el('p', { className: 'cc-note', role: 'status' }, st.notice));
    if (st.vault) parts.push(settingsView());
    const had = node.contains(document.activeElement);
    find.top.replaceChildren(...parts.filter(Boolean));
    renderList();
    if (had && (!node.contains(document.activeElement) || document.activeElement === node)) (body.querySelector('[data-vault-prompt] input') || node).focus();   // keys stay in the panel (Esc)
  }

  function build() {
    const close = el('button', { type: 'button', className: 'cc-vault-x', 'aria-label': t('sx.vault.close'), title: t('sx.vault.close'), onclick: () => api.close() },
      el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    body = el('div', { className: 'cc-vault-body dlg-body-cc' });
    find = { ...findBar(), top: el('div', { className: 'cc-vault-part' }), sel: el('div', { className: 'cc-vault-sel', hidden: true }) };
    body.append(find.top, find.bar, find.list, find.sel);
    // a modal <dialog> (owner 2026-11-06: the box pinned to the stage's corner was easy to miss, worse the larger the screen): centred on the window whatever the
    // layout, the page dimmed behind it. In <body>, as a layout may hide or move the stage.
    node = el('dialog', { className: 'cc-vaultpanel', tabIndex: -1, 'aria-label': t('sx.vault.title'), dataset: { vaultPanel: '' } },
      el('div', { className: 'cc-vault-head dlg-head-cc' }, el('h2', { className: 'cc-vault-h' }, t('sx.vault.title')), close), body);
    node.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { if (st.prompt) { st.prompt = null; render(); } else if ((st.move || st.copy) && !st.busy) { st.move = null; st.copy = null; renderSel(); node.focus(); } else api.close(); } });
    node.setAttribute('aria-label', t('sx.vault.title'));
    node.addEventListener('cancel', (e) => e.preventDefault());   // Esc is the keydown above: it backs out of a prompt first
    node.addEventListener('close', () => { if (!node.hidden) api.close(); });   // a browser may close it by itself on a second Esc
    node.addEventListener('mousedown', (e) => {   // a press on the dimmed page closes it, unless a question is open
      if (e.target !== node || st.prompt || st.move || st.copy) return;
      const r = node.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) api.close();
    });
    document.body.append(node);
  }
  const api = {
    async open() { if (!node) build(); node.hidden = false; if (!node.open) node.showModal(); await refresh(); node.querySelector('button')?.focus(); },
    close() { app.onClose?.(); if (node) { node.hidden = true; if (node.open) node.close(); } focusCommandLine?.(); },
    get node() { return node; },
    /**
     * SAVE asks this first (cadcraft.js saveFile, in place only): a drawing opened from the vault is saved over only while it is
     * checked out to you. → the sentence to print when SAVE must not go ahead, else null. Read fresh from the vault each time.
     */
    async saveBlocked() {
      const note = app.saveNote?.();   // MW.1186: a working copy of a proposal is sent, never saved over a file
      if (note) return note;
      const m = app.openRef?.();
      if (!m || !st.vault || m.folder !== st.folder) return null;
      let rec = null;
      try { rec = await st.vault.file(m.id); } catch { return null; }   // an unreadable folder must not trap the person's work
      const key = readOnlyKey(rec);
      if (!key) return null;
      return t(key, { name: rec.path, rev: rec.rev, who: rec.lock?.user || '', machine: rec.lock?.machine || '', state: t(stateKey(rec.state)) });
    },

    state: st,
    /** For tests and Studio: use a VaultFs directly (no picker). */
    async useFolder(fsx, name) { st.fsx = fsx; st.folder = name; st.handle = null; st.query = ''; st.showArchived = false; forgetPicks(); st.vault = await openVault(fsx, ctx()); await refresh(); },
  };
  const H = { st, run, say, btn, render, refresh, print, t, el };
  const backup = createBackupUi({ st, el, t, btn, run, render, print, pickFolder, reopen, saveBlob: (name, data, mime) => app.saveBlob?.(name, data, mime), facts: app.facts, kinds: app.factKinds });
  return api;
}
