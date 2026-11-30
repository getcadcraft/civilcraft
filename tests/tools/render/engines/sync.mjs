// SPDX-License-Identifier: Apache-2.0
// Copies the engine scripts Studio ships (opt-in, `node build.mjs studio … --with-engines blender`) from the site into desktop-shell/engines/<id>/ (0.8 RE.3 / RE.4).
//   node tools/render/engines/sync.mjs [--check] [--to <desktop-shell folder>]       default: CADCRAFT_SHELL, else ../desktop-shell beside the site's deploy root
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const to = path.resolve((argv.includes('--to') ? argv[argv.indexOf('--to') + 1] : '') || process.env.CADCRAFT_SHELL || path.join(HERE, '../../../../desktop-shell'));
const check = argv.includes('--check');
const FILES = { blender: ['cc_blender_render.py', 'cc_blender_open.py'] };   // cantera: its script is the process-engine session's (CH.7)
let bad = 0;
for (const [id, files] of Object.entries(FILES)) for (const f of files) {
  const src = path.join(HERE, id, f), dst = path.join(to, 'engines', id, f);
  if (!fs.existsSync(src)) { console.error('missing ' + src); bad++; continue; }
  const same = fs.existsSync(dst) && fs.readFileSync(dst).equals(fs.readFileSync(src));
  if (check) { if (!same) { console.log('differs: ' + dst); bad++; } continue; }
  if (!same) { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst); console.log('copied ' + dst); }
}
process.exit(bad ? 1 : 0);
