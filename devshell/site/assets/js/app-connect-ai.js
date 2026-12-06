/* SPDX-License-Identifier: Apache-2.0 */
/**
 * app-connect-ai.js — "Connect your AI" without a hub (FX.835, SuperCad Studio: one app, no Studio window). Settings > Studio > AI in Studio
 * loads this when the shell has the `connect` commands and no hub. It finds the AI apps on this computer, says in plain words what it would
 * add to each one's settings, shows the exact text, and writes it only after Yes. The list and every writer are tools/mcp/clients.mjs
 * (served here as mcp-clients.js, one file: nothing is copied), the same code the hub's Connect your AI (studio/hub/connect-ai.js) and
 * `cadcraft-mcp setup` use; the file access is the shell's `connect` commands, which only touch those AI apps' own settings files
 * (desktop-shell connect.rs). The entry written is the file server on the folder the person picked: `npx -y @getcadcraft/mcp --root <folder>`.
 * No hub, no key, no secret.
 *
 *   mountConnectAi(box, { desk, T, getFolder, setFolder, say })   desk = window.cadcraftDesktop
 */
import { CLIENTS, detect, plan, apply, remove, undo, rootEntry } from './mcp-clients.js';

export function mountConnectAi(box, o) {
  const { desk, T, say } = o;
    const cn = desk.connect;
  const io = {
    exists: (p) => cn.exists(p), read: (p) => cn.read(p), write: (p, s) => cn.write(p, s), rename: (a, b) => cn.rename(a, b),
    mkdirp: (p) => cn.mkdirp(p), which: (c) => cn.which(c), run: (c, a) => cn.run(c, a),
  };
  let env = null, entry = null, folder = '', rows = [], open = null, last = null, busy = false;

  const el = (tag, attrs, ...kids) => {
    const n = document.createElement(tag);
    for (const [a, v] of Object.entries(attrs || {})) { if (a === 'onclick') n.addEventListener('click', v); else if (v !== false && v != null) n.setAttribute(a, v === true ? '' : v); }
    for (const c of kids) if (c != null && c !== false) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    return n;
  };
  const btn = (label, attrs, fn) => el('button', { type: 'button', class: 'btn-line btn-sm-cc', ...attrs, onclick: fn }, label);
  const why = (e) => String((e && e.message) || e).slice(0, 220);
  const undoneText = (mode, name) => T(mode === 'restored' ? 'shell.settings.studio.connect.undone.restored' : mode === 'removed' ? 'shell.settings.studio.connect.undone.removed' : mode === 'cli' ? 'shell.settings.studio.connect.undone.cli' : 'shell.settings.studio.connect.undone.nothing', { name });
  const restartLine = (c) => (c.restart ? T('shell.settings.studio.connect.restart', { name: c.name }) : T('shell.settings.studio.connect.start', { name: c.name }));

  async function scan() {
    rows = [];
    env = await cn.env();
    env.now = () => Date.now();
    entry = rootEntry(folder, env.platform);
    for (const c of CLIENTS) {
      let d;
      try { d = await detect(c, env, io); } catch (e) { d = { found: false, why: why(e), configured: false }; }
      rows.push({ c, d });
    }
  }

  async function guarded(fn) {
    if (busy) return;
    busy = true;
    try { await fn(); } catch (e) { say(T('shell.settings.studio.connect.failed', { why: why(e) })); }
    busy = false;
    if (folder) { try { await scan(); } catch (e) { say(T('shell.settings.studio.connect.failed', { why: why(e) })); } }
    paint();
  }

  const go = () => guarded(async () => {
    let f = (o.getFolder() || '').trim();
    if (!f && typeof desk.openFolderDialog === 'function') {
      const p = await desk.openFolderDialog({ title: T('shell.settings.studio.connect.pick') });
      if (p) { o.setFolder(p); f = String(p).trim(); }
    }
    if (!f) { folder = ''; rows = []; say(T('shell.settings.studio.connect.needfolder')); return; }
    folder = f; open = null; last = null;
    say('');
    // a typo or a path that cannot be used is said here, in words, before anything is scanned
    rootEntry(folder, (await cn.env()).platform);
  });

  const pick = async () => {
    if (typeof desk.openFolderDialog !== 'function') return;
    try { const p = await desk.openFolderDialog({ title: T('shell.settings.studio.connect.pick') }); if (p) { o.setFolder(p); folder = ''; open = null; paint(); } } catch (e) { say(T('shell.settings.studio.connect.failed', { why: why(e) })); }
  };

  function confirmBox(c, d) {
    const p = open.p;
    return el('div', { class: 'shell-hint-text', 'data-connect-confirm': c.id },
      d.otherEntry ? el('p', { 'data-connect-other': c.id }, T('shell.settings.studio.connect.other', { name: c.name })) : (p.replaces ? el('p', {}, T('shell.settings.studio.connect.replaces', { name: c.name })) : ''),
      el('p', {}, p.cli ? T('shell.settings.studio.connect.will.cli', { name: c.name }) : T('shell.settings.studio.connect.will', { file: p.path })),
      el('p', {}, T('shell.settings.studio.connect.reach', { name: c.name, folder })),
      p.cli ? '' : el('p', {}, p.backup ? T('shell.settings.studio.connect.backup', { backup: p.backup }) : T('shell.settings.studio.connect.nobackup')),
      el('pre', { 'data-connect-diff': true }, p.cli ? p.command : p.after),
      el('p', {}, restartLine(c)),
      el('div', {}, btn(T('shell.settings.studio.connect.yes'), { 'data-connect-yes': c.id }, () => guarded(async () => {
        const applied = await apply(c, env, io, entry);
        last = { c, applied, mode: null };
        open = null;
        say(applied.path ? T('shell.settings.studio.connect.done', { name: c.name, file: applied.path }) : T('shell.settings.studio.connect.done.cli', { name: c.name, cmd: applied.command }));
      })), ' ', btn(T('shell.settings.studio.connect.no'), {}, () => { open = null; paint(); })));
  }

  function resultBox() {
    if (!last) return '';
    const { c, applied, mode } = last;
    if (mode) return el('div', { class: 'shell-hint-text', 'data-connect-result': c.id }, el('p', {}, undoneText(mode, c.name)), mode === 'removed' && last.backup ? el('p', {}, T('shell.settings.studio.connect.removed.backup', { backup: last.backup })) : '');
    return el('div', { class: 'shell-hint-text', 'data-connect-result': c.id },
      el('p', {}, applied.path ? T('shell.settings.studio.connect.done', { name: c.name, file: applied.path }) : T('shell.settings.studio.connect.done.cli', { name: c.name, cmd: applied.command })),
      applied.path ? el('p', {}, applied.backup ? T('shell.settings.studio.connect.backup', { backup: applied.backup }) : T('shell.settings.studio.connect.nobackup')) : '',
      el('p', {}, restartLine(c)),
      el('p', {}, T('shell.settings.studio.connect.test')),
      btn(T('shell.settings.studio.connect.undo'), { 'data-connect-undo': c.id }, () => guarded(async () => { const r = await undo(c, env, io, applied); last = { ...last, mode: r.mode, backup: r.backup }; say(undoneText(r.mode, c.name)); })));
  }

  function paint() {
    if (!folder || !rows.length) { box.replaceChildren(); return; }
    const found = rows.filter((r) => r.d.found);
    const list = el('ul', { class: 'list-unstyled', 'data-connect-list': true }, ...rows.map(({ c, d }) => {
      const state = !d.found ? T('shell.settings.studio.connect.notfound') : d.configured ? T('shell.settings.studio.connect.connected') : T('shell.settings.studio.connect.found');
      const kids = [el('div', {}, el('strong', {}, c.name), ' ', el('span', { class: 'shell-hint-text', 'data-connect-state': c.id }, state))];
      if (!d.found) kids.push(el('a', { href: c.install, target: '_blank', rel: 'noopener', class: 'shell-hint-text' }, T('shell.settings.studio.connect.install', { name: c.name })));
      else {
        if (c.unverified && !d.configured) kids.push(el('p', { class: 'shell-hint-text' }, T('shell.settings.studio.connect.unverified')));
        kids.push(btn(d.configured ? T('shell.settings.studio.connect.update') : T('shell.settings.studio.connect.add'), { 'data-connect-add': c.id }, () => guarded(async () => { last = null; open = { c, p: await plan(c, env, io, entry) }; })));
        if (d.configured) kids.push(' ', btn(T('shell.settings.studio.connect.remove'), { 'data-connect-remove': c.id }, () => guarded(async () => { const r = await remove(c, env, io); last = null; say(r.removed ? T('shell.settings.studio.connect.removed', { name: c.name, backup: r.backup || '' }) : T('shell.settings.studio.connect.undone.nothing', { name: c.name })); })));
      }
      if (open && open.c.id === c.id) kids.push(confirmBox(c, d));
      if (last && last.c.id === c.id) kids.push(resultBox());
      return el('li', { 'data-connect-row': c.id }, ...kids);
    }));
    box.replaceChildren(el('p', { class: 'shell-hint-text', 'data-connect-folder': true }, T('shell.settings.studio.connect.reach.folder', { folder })), found.length ? '' : el('p', { 'data-connect-none': true }, T('shell.settings.studio.connect.none')), list);
  }

  const goBtn = btn(T('shell.settings.studio.connect.go'), { 'data-connect-go': true }, go);
  const pickBtn = typeof desk.openFolderDialog === 'function' ? btn(T('shell.settings.studio.connect.pick'), { 'data-connect-pick': true }, pick) : null;
  return { goBtn, pickBtn, paint };
}
