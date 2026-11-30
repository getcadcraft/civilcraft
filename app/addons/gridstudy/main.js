/* SPDX-License-Identifier: Apache-2.0 */
/**
 * main.js — the Grid study add-on (0.12 EC.11, add-on API 1.4). The same file in every host; the app's own part is host.js.
 * Off until the person switches it on (Settings › Add-ons). The engines are copies made by `node tools/gridstudy/sync.mjs`:
 * network/ (lib/network: load flow, short circuit, protection, stability, IEC 60909), lib/ (lib/grid: tables, drawing, plant, SCL, the panel)
 * and weather/ (lib/weather: the weather-file reader and the sun's position). Nothing is sent anywhere; files are read in the browser.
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
  try { if (api.problems && typeof api.problems.source === 'function') source = api.problems.source({ id: 'gridstudy', label: api.t('gridstudy.name') }); } catch { source = null; }
  const ctx = { api, host, panel: null };
  api.ui.panelTab({
    id: 'gridstudy', title: api.t('gridstudy.name'),
    render: (body) => {
      const root = document.createElement('div');
      root.setAttribute('data-gridstudy-panel', '');
      body.append(root);
      try { ctx.panel && ctx.panel.unmount(); } catch { /* the old tab body is gone */ }
      ctx.panel = mountPanel(root, { t: api.t, storage: api.storage, download, problems: source, actions: host.actions, notes: host.notes });
    },
  });
  window.ccGridStudy = ctx;   // the tests and a lab pass reach the add-on here
  api.onDeactivate(() => { try { ctx.panel && ctx.panel.unmount(); } catch { /* the tab is gone already */ } if (window.ccGridStudy === ctx) delete window.ccGridStudy; });
}
