// SPDX-License-Identifier: Apache-2.0
// Stages the CadCraft link plug-in as its own repository folder (0.8 RE.5; owner 2026-10-29: "plug-in repo separate; hold the editor plug-in until
// the trademark/EULA check (O3)"). Writes tmp/public-repos/cadcraft-unreal-link/ (or --out): the plug-in, Apache-2.0 LICENSE, .gitignore, a
// workflow that runs the plug-in's own logic test, and PUBLISHING-HOLD.md (what must be true before it is pushed). Never pushes, never creates the
// GitHub repo: both are the owner's, after the check. `--check` says whether the staged copy is in step with the site's working copy.
//   node tools/render/engines/unreal/make-repo.mjs [--out <dir>] [--check]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../..');
const argv = process.argv.slice(2);
const out = path.resolve(argv.includes('--out') ? argv[argv.indexOf('--out') + 1] : path.join(REPO, 'tmp/public-repos/cadcraft-unreal-link'));
const check = argv.includes('--check');
const walk = (d, base = d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.name === '__pycache__' ? [] : e.isDirectory() ? walk(path.join(d, e.name), base) : [path.relative(base, path.join(d, e.name))]));
const files = new Map();
for (const f of walk(path.join(HERE, 'plugin'))) files.set(f, fs.readFileSync(path.join(HERE, 'plugin', f)));
const licenseSrc = path.join(REPO, 'LICENSE');
files.set('LICENSE', fs.existsSync(licenseSrc) ? fs.readFileSync(licenseSrc) : Buffer.from('Apache License, Version 2.0 — see https://www.apache.org/licenses/LICENSE-2.0\n'));
files.set('.gitignore', Buffer.from('__pycache__/\n*.pyc\nIntermediate/\nBinaries/\nSaved/\n'));
files.set('.github/workflows/test.yml', Buffer.from('name: Tests\non: [push, pull_request]\njobs:\n  logic:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: python3 -I test_logic.py\n'));
files.set('PUBLISHING-HOLD.md', Buffer.from(`# Not published yet

This folder is the plug-in's repository, staged by the CadCraft site (tools/render/engines/unreal/make-repo.mjs). It is NOT pushed anywhere.
Before it is (the owner decides, after reading the terms themselves):

1. Epic's EULA terms for distributing a plug-in that talks to Unreal Engine (this plug-in holds no engine code and no Epic code).
2. Epic's trademark guidelines for the name "CadCraft link for Unreal Engine" (decision O3).
3. A hand check in a real Unreal Editor: \`probe_reload.py\` (docs/spikes/RE.5.md), then the plan's hand check (send a scene, change a wall, send again).
4. The GitHub repository \`getcadcraft/cadcraft-unreal-link\` created, this folder pushed, and the README's status line changed from "draft".

CadCraft's own half (Send to Unreal: the scene written into a project's CadCraft/<name>/ folder) works without this plug-in: Unreal can open that
folder's USD files itself.
`));
let bad = 0;
for (const [rel, buf] of files) {
  const dst = path.join(out, rel);
  const same = fs.existsSync(dst) && fs.readFileSync(dst).equals(buf);
  if (check) { if (!same) { console.log('differs: ' + rel); bad++; } continue; }
  if (!same) { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.writeFileSync(dst, buf); }
}
if (!check) console.log(`staged ${files.size} files in ${out}`);
process.exit(bad ? 1 : 0);
