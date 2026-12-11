/* SPDX-License-Identifier: Apache-2.0 */
/**
 * main.js — the Lightning, earthing and busbars add-on (0.12 EC.13, add-on API 1.4). The same file in every host; the app's own part is host.js.
 * Off until the person switches it on (Settings › Add-ons). lib/ is a copy of lib/substation made by `node tools/substation/sync.mjs`.
 * Nothing is sent anywhere.
 */
import { mountPanel } from './lib/panel.js';
import { makeHost } from './host.js';

function download(name, text, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

export function activate(api) {
  const host = makeHost(api);
  let source = null;
  try { if (api.problems && typeof api.problems.source === 'function') source = api.problems.source({ id: 'substation', label: api.t('substation.name') }); } catch { source = null; }
  const ctx = { api, host, panel: null };   // the browser tests read the model through ctx.api
  api.ui.panelTab({
    id: 'substation', title: api.t('substation.name'),
    render: (body) => {
      const root = document.createElement('div');
      root.setAttribute('data-substation-panel', '');
      body.append(root);
      try { ctx.panel && ctx.panel.unmount(); } catch { /* the old tab body is gone */ }
      ctx.panel = mountPanel(root, { t: api.t, storage: api.storage, download, problems: source, actions: host.actions, notes: host.notes, structure: host.structure, terrain: host.terrain, lps: host.lps });
    },
  });
  if (host.lps) { let later = 0; host.lps.onChange(() => { clearTimeout(later); later = setTimeout(() => { try { ctx.panel && ctx.panel.modelChanged(); } catch { /* the tab is gone */ } }, 200); }); }
  window.ccSubstation = ctx;   // the tests and a lab pass reach the add-on here
  api.onDeactivate(() => { try { ctx.panel && ctx.panel.unmount(); } catch { /* the tab is gone already */ } if (window.ccSubstation === ctx) delete window.ccSubstation; });
}
