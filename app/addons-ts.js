/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — compiler messages are for add-on developers (developer mode only); the words around them are addons.js's. */
/**
 * addons-ts.js — TypeScript add-ons in developer mode (MW.1612). Loaded on demand by addons.js (never in the first load, never in
 * the offline core list), and only for a package added in this browser that has .ts files. It turns each .ts file of the package
 * into a .js file (types removed, modern modules kept, relative imports of ./x.ts or ./x pointed at ./x.js) and checks the types
 * against addon-api.d.ts. The same two steps as the add-on template's `npm run check` and `npm run pack`.
 */

/** A .ts file that is code (a .d.ts file is types only). */
export const isTsCode = (p) => /\.ts$/.test(p) && !/\.d\.ts$/.test(p);

const SPEC_RE = /(\bimport\s*\(\s*|\bimport\s+(?:[\w*{}\s,$]+\s+from\s+)?|\bexport\s+(?:[\w*{}\s,$]+\s+)?from\s+)(['"])(\.{1,2}\/[^'"\n]+)\2/g;

/** "./a/../b" seen from a file path inside a package → a path inside it, or null. */
function join(from, rel) {
  const parts = from.split('/').slice(0, -1);
  for (const seg of rel.split('/')) {
    if (seg === '.' || seg === '') continue;
    if (seg === '..') { if (!parts.length) return null; parts.pop(); } else parts.push(seg);
  }
  return parts.join('/');
}

/** The .ts file a relative import means, or null when it names something else (a .js or data file). */
function tsTarget(from, spec, has) {
  const p = join(from, spec);
  if (p === null) return null;
  if (isTsCode(p) && has(p)) return p;
  if (has(p)) return null;
  for (const c of [p + '.ts', p.replace(/\.js$/, '.ts'), p + '/index.ts']) if (isTsCode(c) && has(c)) return c;
  return null;
}

export const jsName = (p) => p.replace(/\.ts$/, '.js');

/** texts: { path: source } of the package's .ts files; all: every path of the package → { files: { x.js: code }, renamed: { x.ts: x.js } }. */
export function transpileTs(ts, texts, all = Object.keys(texts)) {
  const have = new Set(all), has = (p) => have.has(p);
  const files = {}, renamed = {};
  for (const [p, src] of Object.entries(texts)) {
    if (!isTsCode(p)) continue;
    const out = jsName(p);
    if (have.has(out)) throw Object.assign(new Error(p + ' and ' + out + ' are both in the add-on: keep one'), { code: 'link' });
    const js = ts.transpileModule(src, { fileName: '/' + p, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
    files[out] = js.replace(SPEC_RE, (m, head, q, spec) => {
      const t = tsTarget(p, spec, has);
      if (t === null) return m;
      const dirUp = spec.endsWith('/' + t.split('/').pop().replace(/\.ts$/, '')) || spec.endsWith('.ts') || spec.endsWith('.js');
      const next = dirUp ? spec.replace(/(\.ts|\.js)?$/, '.js') : spec.replace(/\/?$/, '/index.js');
      return head + q + next + q;
    });
    renamed[p] = out;
  }
  return { files, renamed };
}

// The vendored compiler carries the ECMAScript library only. The page's own names are any here; `npm run check` in the add-on
// template checks them properly with TypeScript's DOM library.
const DOM_VALUES = 'window document console localStorage sessionStorage navigator location history fetch setTimeout clearTimeout setInterval clearInterval requestAnimationFrame cancelAnimationFrame requestIdleCallback queueMicrotask structuredClone crypto performance alert confirm prompt self CustomEvent Event KeyboardEvent MouseEvent PointerEvent MutationObserver ResizeObserver IntersectionObserver Worker WebSocket Image Path2D OffscreenCanvas createImageBitmap atob btoa getComputedStyle matchMedia indexedDB caches';
const DOM_CLASSES = 'HTMLElement Element Node HTMLInputElement HTMLSelectElement HTMLButtonElement HTMLCanvasElement HTMLDivElement HTMLTextAreaElement HTMLAnchorElement SVGElement CanvasRenderingContext2D File Blob FileReader FormData Headers Request Response URL URLSearchParams TextEncoder TextDecoder AbortSignal AbortController DOMParser XMLSerializer ImageData ImageBitmap Transferable';
const SHIM = DOM_VALUES.split(' ').map((n) => 'declare var ' + n + ': any;').join('\n') + '\n'
  + DOM_CLASSES.split(' ').map((n) => 'interface ' + n + ' { [key: string]: any }\ndeclare var ' + n + ': any;').join('\n')
  + "\ndeclare module 'engine:*';\ndeclare module 'host:*';\n";

/** Type errors of the package's .ts files → [{ file, line, col, message }]. o = { types: addon-api.d.ts text, lib: lib.script.d.ts text }. */
export function checkTs(ts, texts, { types, lib, all = Object.keys(texts), others = {} }) {
  const TYPES = '/__types__/addon-api.d.ts';
  const src = new Map([['/__lib__.d.ts', lib], ['/__shim__.d.ts', SHIM], [TYPES, types]]);
  for (const [p, v] of Object.entries(others)) src.set('/' + p, v);
  for (const [p, v] of Object.entries(texts)) src.set('/' + p, v);
  const options = { strict: true, noEmit: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, allowImportingTsExtensions: true, allowJs: true, checkJs: false, types: [] };
  const host = {
    getSourceFile: (n, v) => (src.has(n) ? ts.createSourceFile(n, src.get(n), v, true) : undefined), writeFile() {}, getCurrentDirectory: () => '/', getCanonicalFileName: (f) => f,
    useCaseSensitiveFileNames: () => true, getNewLine: () => '\n', fileExists: (n) => src.has(n), readFile: (n) => src.get(n), getDefaultLibFileName: () => '/__lib__.d.ts', directoryExists: () => true, getDirectories: () => [],
    resolveModuleNameLiterals: (names, from) => names.map((lit) => {
      const spec = lit.text, at = from.slice(1);
      let hit = null;
      if (/(^|\/)addon-api(\.d\.ts|\.ts|\.js)?$/.test(spec)) hit = TYPES;
      else if (/^\.{1,2}\//.test(spec)) {
        const p = join(at, spec);
        for (const c of p === null ? [] : [p, p + '.ts', p.replace(/\.js$/, '.ts'), p + '.d.ts', p + '.js', p + '/index.ts']) if (src.has('/' + c)) { hit = '/' + c; break; }
      }
      if (!hit) return { resolvedModule: undefined };
      const ext = hit.endsWith('.d.ts') ? ts.Extension.Dts : hit.endsWith('.ts') ? ts.Extension.Ts : hit.endsWith('.json') ? ts.Extension.Json : ts.Extension.Js;
      return { resolvedModule: { resolvedFileName: hit, extension: ext, isExternalLibraryImport: false } };
    }),
  };
  const roots = ['/__shim__.d.ts', ...Object.keys(texts).map((p) => '/' + p)];
  const program = ts.createProgram(roots, options, host);
  const out = [];
  for (const p of Object.keys(texts)) {
    if (!isTsCode(p)) continue;
    const sf = program.getSourceFile('/' + p);
    if (!sf) continue;
    for (const d of [...program.getSyntacticDiagnostics(sf), ...program.getSemanticDiagnostics(sf)]) {
      const at = sf.getLineAndCharacterOfPosition(d.start || 0);
      out.push({ file: p, line: at.line + 1, col: at.character + 1, message: ts.flattenDiagnosticMessageText(d.messageText, ' ') });
    }
  }
  return out.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.col - b.col);
}

const VENDOR = '/assets/vendor/typescript/5.9.3/';
let loading = null;
/** The compiler, the ECMAScript library and the add-on types, fetched once. */
function load() {
  if (!loading) {
    const text = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return r.text(); };
    loading = Promise.all([import(VENDOR + 'typescript.mjs'), text(VENDOR + 'lib.script.d.ts'), text('/assets/scripts/addon-api.d.ts')])
      .then(([m, lib, types]) => ({ ts: m.default, lib, types }));
    loading.catch(() => { loading = null; });
  }
  return loading;
}

/**
 * The package's files with every .ts file turned into its .js → { files, renamed, errors }. files keeps everything that is not
 * a .ts file as it was. check: false = no type check (the link check when a package is added).
 */
export async function compilePackage(files, { check = true, loader = load } = {}) {
  const c = await loader();
  const texts = {}, others = {};
  const dec = new TextDecoder();
  const read = async (v) => (typeof v === 'string' ? v : v instanceof Uint8Array || v instanceof ArrayBuffer ? dec.decode(v) : new Blob([v]).text());
  for (const [p, v] of Object.entries(files)) {
    if (/\.ts$/.test(p)) texts[p] = await read(v);
    else if (/\.(m?js|json)$/.test(p)) others[p] = await read(v);
  }
  const all = Object.keys(files);
  const t = transpileTs(c.ts, texts, all);
  const out = {};
  for (const [p, v] of Object.entries(files)) if (!/\.ts$/.test(p)) out[p] = v;
  Object.assign(out, t.files);
  let errors = [];
  if (check) { try { errors = checkTs(c.ts, texts, { types: c.types, lib: c.lib, all, others }); } catch (e) { errors = [{ file: Object.keys(texts)[0] || '', line: 1, col: 1, message: 'the types could not be checked: ' + ((e && e.message) || e) }]; } }
  return { files: out, renamed: t.renamed, errors };
}
