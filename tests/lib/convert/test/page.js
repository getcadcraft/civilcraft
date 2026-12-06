/* SPDX-License-Identifier: Apache-2.0 */
// The test page for lib/convert (CVT.1). The browser test (browser-test.mjs) drives it through window.cvtTest.
import { createConverter } from '../convert.js';
import { MODULES } from '../formats.js';

const $ = (id) => document.getElementById(id);
let cv = null;
let doc = null;

function converter() {
  if (!cv || cv.base !== $('base').value) {
    cv = createConverter({ base: $('base').value });
    cv.base = $('base').value;
  }
  return cv;
}

function progress(p) {
  const bar = $('bar');
  if (p.phase === 'download') {
    bar.max = p.total || 1;
    bar.value = p.bytes;
    $('phase').textContent = `Fetching the ${p.module} module: ${(p.bytes / 1e6).toFixed(1)} MB` + (p.total ? ` of ${(p.total / 1e6).toFixed(1)} MB` : '');
  } else if (p.phase === 'compile') {
    $('phase').textContent = `Compiling the ${p.module} module`;
  } else if (p.phase === 'open') {
    bar.removeAttribute('value');
    $('phase').textContent = `Opening the file with the ${p.module} module`;
  } else if (p.phase === 'done') {
    bar.max = 1;
    bar.value = 1;
    $('phase').textContent = `Opened in ${p.ms} ms`;
  }
}

function facts(rows) {
  const tb = $('facts').tBodies[0];
  tb.replaceChildren(...rows.map(([k, v]) => {
    const tr = document.createElement('tr');
    const th = document.createElement('th');
    const td = document.createElement('td');
    th.textContent = k;
    td.textContent = v;
    tr.append(th, td);
    return tr;
  }));
  $('facts').hidden = false;
}

async function openBytes(bytes, name) {
  if (doc) doc.close();
  doc = null;
  const t0 = performance.now();
  doc = await converter().open(bytes, { name, onProgress: progress });
  const s = doc.summary;
  const c = s.counts || {};
  const v = await doc.validate();
  facts([
    ['Module', doc.module],
    ['Format', s.format],
    ['Bodies, faces, edges', `${c.bodies}, ${c.faces}, ${c.edges}`],
    ['Validation', `${v.errors} errors, ${v.warnings} warnings`],
    ['Notes', (s.notes || []).length ? s.notes.join('; ') : 'none'],
    ['Time (fetch, compile, open)', `${Math.round(performance.now() - t0)} ms`],
  ]);
  $('to').replaceChildren(...Object.keys(MODULES).filter((m) => MODULES[m].writes.length).map((m) => new Option(MODULES[m].label, m)));
  $('saveRow').hidden = false;
  return { module: doc.module, summary: s, validate: v };
}

$('file').addEventListener('change', async () => {
  const f = $('file').files[0];
  if (!f) return;
  try { await openBytes(new Uint8Array(await f.arrayBuffer()), f.name); } catch (e) { $('phase').textContent = 'Could not open it: ' + e.message; }
});

$('save').addEventListener('click', async () => {
  if (!doc) return;
  const to = $('to').value;
  try {
    const bytes = await doc.save(to, { onProgress: progress });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes]));
    a.download = 'converted.' + MODULES[to].ext[0];
    a.click();
    $('phase').textContent = `Saved as ${MODULES[to].label}: ${bytes.length} bytes`;
  } catch (e) { $('phase').textContent = 'Could not save it: ' + e.message; }
});

$('json').addEventListener('click', async () => {
  if (!doc) return;
  const j = await doc.json();
  $('out').textContent = j.length > 200000 ? j.slice(0, 200000) + '\n…' : j;
  $('out').hidden = false;
});

// for the browser test: open a file from a URL, return what came in, the neutral model and a saved copy
window.cvtTest = {
  async run(url, name, saveAs) {
    const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
    const r = await openBytes(bytes, name);
    const json = await doc.json();
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(json)))).map((b) => b.toString(16).padStart(2, '0')).join('');
    let saved = null;
    if (saveAs) {
      const out = await doc.save(saveAs);
      saved = { bytes: out.length, head: new TextDecoder().decode(out.subarray(0, 16)) };
    }
    return { ...r, jsonSha256: digest, jsonBytes: json.length, saved, phase: $('phase').textContent };
  },
};
