#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * publish-trusted.mjs — flow step 21b (owner 2026-12-13; tried as 21b-t with 0.14.2-test.1 that day): publish @getcadcraft/mcp to npm with no sign-in and no
 * saved npm token. npm does not accept this server as a publisher; it trusts ONE workflow of ONE GitHub repository
 * (getcadcraft/mcp, .github/workflows/publish.yml: trusted publishing, OpenID Connect). So this command brings the public
 * repository to the release, pushes it, and publishes a GitHub release with the tag v<version>; the workflow there runs the
 * package's test and publishes. This server's part is done with its GitHub sign-in (git push, gh release create).
 *
 *   node tools/mcp/publish-trusted.mjs <version> [--build <release key>]            the plan and the checks; changes nothing
 *   node tools/mcp/publish-trusted.mjs <version> [--build <release key>] --apply    push, GitHub release, wait for npm
 *
 * <version> with a hyphen (0.14.2-test.1) is a trial: it goes out under the npm tag "test" ("latest" does not move), the GitHub
 * release is marked a pre-release, and no recorded go is needed. A plain version (0.15.0) needs the release's recorded go
 * (storage/release/<key>/go.json): the gate command records it once the gates pass, no person is waited for. --build defaults to the version without its trial suffix.
 * It never changes a workflow file on GitHub: this server's token may not (on purpose). If the repository's publish.yml is not
 * the one tools/mcp/repo.mjs writes, it stops and says so; the owner commits that file once.
 * Never unpublish: a wrong version gets a fixed one after it and `npm deprecate`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const REPO = 'getcadcraft/mcp', PKG = '@getcadcraft/mcp', OUT = path.join(ROOT, 'tmp/public-repos/mcp');
const args = process.argv.slice(2);
const V = args[0] || '';
const bi = args.indexOf('--build');
const APPLY = args.includes('--apply');
if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/.test(V)) { console.error('usage: node tools/mcp/publish-trusted.mjs <version> [--build <release key>] [--apply]'); process.exit(2); }
const TRIAL = V.includes('-');
const R = bi >= 0 ? args[bi + 1] : V.replace(/-.*$/, '');
const TAG = 'v' + V;

const run = (cmd, a, o = {}) => execFileSync(cmd, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...o }).trim();
const quiet = (cmd, a, o = {}) => { const r = spawnSync(cmd, a, { encoding: 'utf8', ...o }); return { code: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() }; };
const git = (...a) => run('git', a, { cwd: OUT });
const stop = (m) => { console.error('STOP: ' + m); process.exit(1); };
/** The registry's own answer (npm view lags for minutes after a publish). */
async function onNpm() {
  const r = await fetch('https://registry.npmjs.org/' + PKG.replace('/', '%2f') + '?t=' + Date.now(), { headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error('registry answered ' + r.status);
  const d = await r.json();
  return { has: Object.hasOwn(d.versions || {}, V), tags: d['dist-tags'] || {} };
}

// ---- checks (plan and apply)
const problems = [];
const frozen = path.join(ROOT, 'public_html/assets/apps/cadcraft', R);
if (!fs.existsSync(frozen)) problems.push('no frozen release ' + R + ' (public_html/assets/apps/cadcraft/' + R + '): name it with --build');
if (!TRIAL && !fs.existsSync(path.join(ROOT, 'storage/release', R, 'go.json'))) problems.push('release ' + R + ' has no recorded go: a real version is published only after the go');
const npm = await onNpm();
if (npm.has) problems.push(PKG + '@' + V + ' is already on npm (a version is never published twice)');
if (!fs.existsSync(path.join(OUT, '.git'))) problems.push('no checkout of ' + REPO + ' in ' + OUT);
else {
  if (!/github\.com[/:]getcadcraft\/mcp(\.git)?$/.test(git('remote', 'get-url', 'origin'))) problems.push(OUT + ' does not point at ' + REPO);
  git('fetch', '-q', 'origin', 'main');
  if (git('rev-parse', 'HEAD') !== git('rev-parse', 'origin/main')) problems.push('the checkout in ' + OUT + ' is not at GitHub\'s main: bring it level first');
}
// the workflow on GitHub must be the token-free one this tree writes
const want = (/put\('\.github\/workflows\/publish\.yml', `([\s\S]*?)`\);/.exec(fs.readFileSync(path.join(ROOT, 'tools/mcp/repo.mjs'), 'utf8')) || [])[1]?.replace(/\\\$/g, '$').replace(/\\`/g, '`') || '';
const live = quiet('gh', ['api', 'repos/' + REPO + '/contents/.github/workflows/publish.yml', '-q', '.content']);
const liveText = live.code === 0 ? Buffer.from(live.out, 'base64').toString('utf8') : '';
const norm = (t) => t.replace(/\r\n/g, '\n').replace(/[ \t]+$/gm, '').trim();   // a paste through GitHub's editor may change line ends or the last newline
if (!want) problems.push('could not read the workflow text out of tools/mcp/repo.mjs');
else if (norm(liveText) !== norm(want)) problems.push('publish.yml on GitHub is not the trusted-publishing workflow (it ' + (liveText.includes('NPM_TOKEN') ? 'still asks for NPM_TOKEN' : 'differs') + '). The owner commits it once; this server\'s token cannot change workflow files');
if (quiet('gh', ['api', 'repos/' + REPO + '/git/ref/tags/' + TAG]).code === 0) problems.push('the tag ' + TAG + ' is already on GitHub');

console.log(`${PKG} ${V}${TRIAL ? '  (trial: npm tag "test", "latest" stays ' + (npm.tags.latest || '?') + ')' : ''}`);
console.log(`  1. build the repository from the frozen release ${R}   node tools/mcp/repo.mjs --out tmp/public-repos/mcp --build ${R}${TRIAL ? ' --version ' + V : ''} --commit`);
console.log(`  2. push main to github.com/${REPO}`);
console.log(`  3. GitHub release ${TAG}${TRIAL ? ' (pre-release)' : ''}: starts the Publish workflow there (test, then npm publish with no token)`);
console.log(`  4. wait for the workflow, then for ${V} on the npm registry`);
if (problems.length) { console.log('\nNot ready:'); for (const p of problems) console.log('  - ' + p); process.exit(1); }
if (!APPLY) { console.log('\nChecks pass. Nothing changed: add --apply to run it.'); process.exit(0); }

// ---- apply
execFileSync(process.execPath, [path.join(ROOT, 'tools/mcp/repo.mjs'), '--out', OUT, '--build', R, ...(TRIAL ? ['--version', V] : []), '--commit'], { stdio: 'inherit' });
const built = JSON.parse(fs.readFileSync(path.join(OUT, 'package.json'), 'utf8')).version;
if (built !== V) stop('the repository was built as ' + built + ', not ' + V + ' (tools/mcp/package.json): nothing pushed');
if (git('status', '--porcelain')) stop('the checkout has uncommitted files after the build: nothing pushed');
if (git('diff', '--name-only', 'origin/main', 'HEAD', '--', '.github/workflows')) stop('the build changes a workflow file: the owner commits that on GitHub first. Nothing pushed');
execFileSync('git', ['push', 'origin', 'HEAD:main'], { cwd: OUT, stdio: 'inherit' });
const sha = git('rev-parse', 'HEAD');
const since = new Date(Date.now() - 5000).toISOString();
execFileSync('gh', ['release', 'create', TAG, '-R', REPO, '--target', sha, '--title', (TRIAL ? 'Trial ' : '') + V,
  '--notes', TRIAL ? 'A trial of the publishing process. Not for use: install the latest version instead.' : 'The CadCraft command line and MCP server ' + V + '. Notes: https://getcadcraft.com/news',
  ...(TRIAL ? ['--prerelease'] : [])], { stdio: 'inherit' });

// the workflow run this release started
let id = '';
for (let k = 0; k < 30 && !id; k++) {
  await new Promise((r) => setTimeout(r, 4000));
  const runs = JSON.parse(run('gh', ['run', 'list', '-R', REPO, '--workflow', 'publish.yml', '--limit', '5', '--json', 'databaseId,createdAt,url,event']));   // no --event: this server's gh does not have it
  const mine = runs.find((x) => x.event === 'release' && x.createdAt >= since);
  if (mine) { id = String(mine.databaseId); console.log('workflow run: ' + mine.url + '\n(if it says "Waiting", the environment npm wants an approval there)'); }
}
if (!id) stop('the release is published but no Publish run started: look at https://github.com/' + REPO + '/actions');
const w = spawnSync('gh', ['run', 'watch', id, '-R', REPO, '--exit-status', '--interval', '15'], { stdio: 'inherit' });
if (w.status !== 0) stop('the Publish run did not succeed; nothing reached npm unless its last step says so. A second try needs a new version (the tag ' + TAG + ' is used)');
for (let k = 0; k < 180; k++) {   // npm "processes" a new version for a while: the 2026-12-13 trial was not listed 5 minutes after the run ended
  const n = await onNpm();
  if (n.has) { console.log(`${PKG}@${V} is on npm. Tags: ${JSON.stringify(n.tags)}`); process.exit(0); }
  await new Promise((r) => setTimeout(r, 10000));
}
stop('the run succeeded but the registry does not list ' + V + ' after 30 minutes (npm accepted it if the Publish step of the run ended with a plus sign and the version): check https://www.npmjs.com/package/' + PKG + '?activeTab=versions');
