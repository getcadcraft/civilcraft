/* SPDX-License-Identifier: Apache-2.0 */
/**
 * vault-backup-ui.js — "Back up folder" and "Restore a backup" in the Documents panel (0.15 MW.776). The work is in vault-backup.js.
 *
 *   createBackupUi({ st, el, t, btn, run, render, print, saveBlob, pickFolder, reopen }) → { buttons(), view() }
 *     st is the panel's state; st.restore = { name, entries, sub, useSub, plan, result, fsx } while a backup is being restored.
 */
import { makeBackup, readBackup, planRestore, restore, LIMITS } from './vault-backup.js';
import { listFolder, listCsv, LIST_LIMITS } from './vault-list.js';

const SHOW = 500;
const GB = (n) => (n / 1024 ** 3).toLocaleString(undefined, { maximumFractionDigits: 2 });
const size = (n) => (n < 1024 * 1024 ? (n / 1024).toLocaleString(undefined, { maximumFractionDigits: 1 }) + ' KB' : (n / 1024 / 1024).toLocaleString(undefined, { maximumFractionDigits: 1 }) + ' MB');
const today = () => { const d = new Date(), two = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()); };
const folderName = (path) => (String(path).split(/[\\/]/).filter(Boolean).pop() || 'project').replace(/[<>:"|?*\u0000-\u001f]/g, '-');

export function createBackupUi({ st, el, t, btn, run, render, print, saveBlob, pickFolder, reopen, facts, kinds }) {
  let node = null, parts = null, input = null, planned = 0;
  const limit = () => ({ gb: GB(LIMITS.bytes), n: LIMITS.files.toLocaleString() });
  const why = (r) => t('sx.vault.backup.err.' + r.code, { path: r.path || '', ...limit() });
  const fail = (r) => { st.notice = ''; st.error = why(r); };

  async function backUp() {
    await run(async () => {
      st.error = ''; st.notice = '';
      const r = await makeBackup(st.fsx);
      if (!r.ok) return fail(r);
      const name = folderName(st.folder) + '-backup-' + today() + '.zip';
      await saveBlob(name, new Blob(r.parts, { type: 'application/zip' }), 'application/zip');
      st.notice = t('sx.vault.backup.done', { name, n: r.files, size: size(r.bytes) });
      print(st.notice);
    });
  }

  /** 0.16 MW.1076: one CSV line for every file of the folder tree (vault-list.js). `facts(path, bytes)` is the app's small reader, or absent. */
  const COLS = ['name', 'folder', 'kind', 'size', 'changed', 'added', 'rev', 'state', 'by', 'note', 'objects', 'sheets'];
  async function listFiles() {
    await run(async () => {
      st.error = ''; st.notice = '';
      let last = 0;
      let r;
      try {
        r = await listFolder(st.fsx, { files: st.vault ? st.files || [] : [], facts, kinds: kinds || [],   // st.files is not cleared when a folder without a history is chosen
          onProgress: (n, total) => { const now = Date.now(); if (now - last > 200) { last = now; st.notice = t('sx.vault.list.reading', { n, total }); render(); } } });
      } catch (e) { st.notice = ''; st.error = t('sx.vault.list.err.other', { why: e?.message || '' }); return; }
      if (!r.ok) { st.notice = ''; st.error = t('sx.vault.list.err.' + r.code, { n: LIST_LIMITS.files.toLocaleString() }); return; }
      const text = listCsv(r.rows, { head: COLS.map((c) => t('sx.vault.list.col.' + c)), archived: t('sx.vault.csv.archived'), state: (x) => t('sx.vault.state.' + x) });
      const name = folderName(st.folder) + '-files-' + today() + '.csv';
      await saveBlob(name, text, 'text/csv');
      st.notice = (r.skipped ? t('sx.vault.list.done', { name, n: r.rows.length }).replace(/\.$/, '') + t('sx.vault.list.skipped', { k: r.skipped }) : t('sx.vault.list.done', { name, n: r.rows.length }));
      print(st.notice);
    });
  }

  async function open(file) {
    st.error = ''; st.notice = '';
    await run(async () => {
      st.restore = null;
      if (file.size > LIMITS.bytes + LIMITS.files * 1024) return fail({ code: 'too_big' });
      const r = readBackup(new Uint8Array(await file.arrayBuffer()));
      if (!r.ok) return fail(r);
      st.restore = { name: file.name, entries: r.entries, useSub: false, sub: 'restored-' + today(), plan: null, result: '' };
      node = null;
    });
  }

  function buttons() {
    if (!st.fsx || st.fsx.kind === 'cloud') return null;
    if (!input) input = el('input', { type: 'file', accept: '.zip,application/zip', hidden: true, onchange: () => { const f = input.files[0]; input.value = ''; if (f) open(f); } });
    input.setAttribute('data-vault-restore-file', '');
    return el('div', { className: 'cc-vault-backup' },
      el('div', { className: 'cc-vault-acts' },
        btn(t('sx.vault.backup.make'), () => backUp(), 'btn-line', { vaultBackup: '' }),
        btn(t('sx.vault.backup.restore'), () => input.click(), 'btn-line', { vaultRestore: '' }),
        btn(t('sx.vault.list.make'), () => listFiles(), 'btn-line', { vaultList: '' })),
      input,
      el('p', { className: 'cc-note' }, t('sx.vault.backup.about', limit()), ' ', t('sx.vault.list.about')));
  }

  const sub = () => (st.restore.useSub ? st.restore.sub.trim().replace(/[\\/]+$/, '') : '');

  async function replan() {
    const r = st.restore;
    if (!r) return;
    const mine = ++planned;
    r.fsx = st.fsx; r.plan = null; fill();
    let plan;
    try { plan = r.useSub && !sub() ? { ok: false, code: 'outside' } : await planRestore(st.fsx, r.entries, sub()); } catch (e) { plan = { ok: false, code: 'read', path: e?.message || '' }; }
    if (mine !== planned || st.restore !== r) return;
    r.plan = plan; fill();
  }

  async function doRestore() {
    const r = st.restore;
    await run(async () => {
      st.error = ''; st.notice = '';
      const done = await restore(st.fsx, r.entries, sub());
      if (!done.written) return fail(done);
      r.result = t('sx.vault.backup.restored', { n: done.written.length, left: done.left });
      if (done.failed.length) st.error = t('sx.vault.backup.failed', { n: done.failed.length, names: done.failed.slice(0, 5).join(', ') });
      print(r.result);
      await reopen();
      r.fsx = null;   // list it again
    });
  }

  /** Only the list and the Restore button are redrawn, so the box being typed in keeps its caret. */
  function fill() {
    const r = st.restore;
    if (!r || !parts) return;
    const plan = r.plan, list = [];
    parts.go.disabled = st.busy || !plan?.ok || !plan.items.some((i) => i.state === 'new');
    parts.name.disabled = !r.useSub;
    if (!plan) list.push(el('p', { className: 'cc-note' }, t('sx.vault.backup.reading')));
    else if (!plan.ok) list.push(el('p', { className: 'cc-note cc-vault-error', role: 'alert' }, t('sx.vault.backup.err.sub')));
    else {
      const c = plan.counts, files = plan.items.filter((i) => !i.entry.dir && i.state !== 'lock');
      list.push(el('p', { className: 'cc-note', role: 'status', dataset: { vaultRestoreCount: '' } }, t('sx.vault.backup.counts', { n: c.new, same: c.same + c.differs, left: c.blocked + c.vault })));
      if (files.some((i) => i.entry.path.startsWith('.ccvault/'))) list.push(el('p', { className: 'cc-note', dataset: { vaultRestoreNote: '' } },
        t(plan.otherVault ? 'sx.vault.backup.othervault' : r.useSub ? 'sx.vault.backup.history.sub' : 'sx.vault.backup.history')));
      list.push(el('ul', { className: 'cc-vault-events cc-vault-restore-list' }, ...files.slice(0, SHOW).map((i) => el('li', { dataset: { vaultRestoreState: i.state } },
        el('span', { className: 'cc-vault-path' }, i.path), ' ', el('span', { className: 'cc-note' }, t('sx.vault.backup.st.' + i.state))))));
      if (files.length > SHOW) list.push(el('p', { className: 'cc-note' }, t('sx.vault.backup.more', { n: files.length - SHOW })));
    }
    parts.list.replaceChildren(...list);
    parts.result.textContent = r.result;
  }

  function view() {
    const r = st.restore;
    if (!r || !st.fsx || st.fsx.kind === 'cloud') return null;
    if (!node) {
      const box = el('input', { type: 'checkbox', checked: r.useSub, onchange: () => { st.restore.useSub = box.checked; st.restore.result = ''; replan(); } });
      box.setAttribute('data-vault-restore-usesub', '');
      const name = el('input', { type: 'text', className: 'cc-vinput field-cc', value: r.sub, maxLength: 200, spellcheck: false, 'aria-label': t('sx.vault.backup.subname'),
        oninput: () => { st.restore.sub = name.value; st.restore.result = ''; replan(); } });
      name.setAttribute('data-vault-restore-sub', '');
      const into = el('span', {});
      const go = btn(t('sx.vault.backup.go'), () => doRestore(), 'btn-plot', { vaultRestoreGo: '' });
      parts = { into, name, go, list: el('div', {}), result: el('p', { className: 'cc-note', role: 'status' }) };
      parts.result.setAttribute('data-vault-restore-result', '');
      node = el('section', { className: 'cc-vault-restore', 'aria-label': t('sx.vault.backup.title', { name: r.name }) },
        el('h3', { className: 'cc-vault-h' }, t('sx.vault.backup.title', { name: r.name })),
        el('p', { className: 'cc-note' }, into, ' ', btn(t('sx.vault.pick.other'), () => { st.restore.result = ''; pickFolder(); }, 'cc-linkbtn')),
        el('label', { className: 'cc-vault-sub' }, box, ' ', t('sx.vault.backup.usesub'), ' ', name),
        el('p', { className: 'cc-note' }, t('sx.vault.backup.never')),
        parts.list, parts.result,
        el('div', { className: 'cc-vault-acts' }, go, btn(t('sx.vault.backup.close'), () => { st.restore = null; node = null; st.error = ''; render(); }, 'btn-line', { vaultRestoreClose: '' })));
    }
    parts.into.textContent = t('sx.vault.backup.into', { name: st.folder });
    for (const b of node.querySelectorAll('button')) b.disabled = st.busy;
    if (r.fsx !== st.fsx && !st.busy) replan(); else fill();
    return node;
  }

  return { buttons, view };
}
