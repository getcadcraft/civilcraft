/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-sldprt is a standalone library; its errors are codes (the app words them). */
/**
 * read.js — cc-sldprt: what a .sldprt or .sldasm file holds (0.12 ORS4.17). Our own reader; no vendor SDK and no other
 * reader's code. The outer layout was worked out from real files (container.js), the geometry is the Parasolid XT data
 * inside, read per its published format reference (xt.js, shape.js), and the lists below come from the file's own XML
 * streams. The file is untrusted: sizes, counts and time are capped and nothing in it is run.
 *
 *   openSw(bytes) → Promise<doc>
 *   doc = { kind: 'part' | 'assembly', layout: 'records' | 'compound', format: number | null (the file's own version
 *           number), saved: 'YYYY-MM-DD' | null, configs: [{ id, name, active }], config: number | null (the one read),
 *           features: [{ id, name, type, dims: [{ name, value }] }] (a list only: what each one is built from is not
 *           read), components: [component] (assemblies), geometry() → Promise<{ models, source } | null> (parts) }
 *   component = { id, name, file (the part or assembly file it names, no folders), kind: 'part' | 'assembly',
 *           config: number, configName, suppressed, hidden, matrix: [12] | null, path: [names above it] }
 *           matrix: world = [m0 m1 m2 · x + m9, m3 m4 m5 · x + m10, m6 m7 m8 · x + m11], lengths in meters
 * Throws SwError { code, params }.
 */
import { openContainer, transmitStreams, SwError, LIMITS } from './container.js';
import { STREAM as PMI_STREAM, readRecords, callouts } from './pmi.js';
import { readTransmit, XtError } from './xt.js';
import { parseXml, kid, kidsOf } from './xml.js';
import { readSketches, unreadKinds } from './sketch.js';

export { SwError, XtError, LIMITS };
export { xtBodies } from './shape.js';

export const MAX_COMPONENTS = 5000, MAX_FEATURES = 5000, MAX_DEPTH = 20, MAX_LOCAL_BODIES = 200;

const clean = (s, max = 160) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const baseName = (p) => clean(String(p ?? '').split(/[\\/]/).pop(), 200);

/** Tree entries every document has: folders, lights, the default planes and the like. Not features a person made. */
const FURNITURE = new Set(['Annotations', 'Surface Bodies', 'Solid Bodies', 'SOLIDWORKS Materials', 'Ambient', 'Directional', 'Notes', 'Equations', 'Exploded Views', 'Sensors', 'Favorites', 'History', 'Selection Sets', 'Lights, Cameras and Scene', 'Lights and Cameras', 'Design Binder', 'Comments', 'Origin', 'Markups', 'Live Section Planes', 'Cut list', 'Tables', 'ConfigurationManager', 'Mates']);

async function xmlStream(c, name) {
  const d = await c.read(name);
  if (!d) return null;
  let at = d.indexOf(0x3c);                                                // some streams start with a length byte
  if (at < 0 || at > 8) return null;
  const utf16 = d[at + 1] === 0;
  return parseXml(new TextDecoder(utf16 ? 'utf-16le' : 'utf-8').decode(d.subarray(at)));
}

/** The feature tree entries the file lists by name, type and named values, in the order of their numbers. */
function featureList(root) {
  const out = [];
  for (const el of root?.kids || []) {
    if (el.tag === 'Configuration' || el.tag === 'Reference') continue;
    const type = clean(el.a.Type || el.tag, 80), name = clean(el.a.Name, 120);
    if (!name || FURNITURE.has(type) || /___EndTag___/.test(name) || (/^plane$/i.test(type) && /^(Front|Top|Right) Plane$/.test(name))) continue;
    // an entry that is only a sketch or a solid body of another names no type of its own
    const dims = kidsOf(el, 'Dimension').slice(0, 200).map((d) => ({ name: clean(d.a.Name, 60), value: clean(d.text.replace(/<MOD-DIAM>/g, '⌀'), 60) }));
    out.push({ id: Number(el.a.id) || 0, name, type: el.a.Type && el.a.Type !== el.a.Name ? type : clean(el.tag, 80), dims });
    if (out.length >= MAX_FEATURES) break;
  }
  return out.sort((a, b) => a.id - b.id);
}

/** A placement as the files write it: sixteen numbers, three rows of an affine matrix row by row, then the move, then the scale. */
function matrixOf(text) {
  const n = String(text ?? '').trim().split(/\s+/).map(Number);
  if (n.length !== 16 || !n.every(Number.isFinite)) return null;
  // the file lays the basis out as the images of the x, y and z axes: that is the transpose of the matrix used here
  const k = n[15] || 1;
  return [n[0] * k, n[4] * k, n[8] * k, n[1] * k, n[5] * k, n[9] * k, n[2] * k, n[6] * k, n[10] * k, n[12], n[13], n[14]];
}

/** a then b applied: p → a(b(p)). */
export function compose(a, b) {
  const out = new Array(12);
  for (let r = 0; r < 3; r++) {
    for (let col = 0; col < 3; col++) out[3 * r + col] = a[3 * r] * b[col] + a[3 * r + 1] * b[3 + col] + a[3 * r + 2] * b[6 + col];
    out[9 + r] = a[3 * r] * b[9] + a[3 * r + 1] * b[10] + a[3 * r + 2] * b[11] + a[9 + r];
  }
  return out;
}

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];

/** The component tree of an assembly, flattened to its leaves (parts, and assemblies the file does not look into). */
function componentTree(root) {
  const files = new Map(kidsOf(kid(root, 'swHeader'), 'swFile').map((f) => [f.a.id, f]));
  const models = new Map(kidsOf(kid(root, 'swModelList'), 'swModel').map((m) => [m.a.id, m]));
  const confs = kidsOf(kid(root, 'swConfigurationList'), 'swConfiguration');
  const conf = confs.find((c) => c.a.swMostRecentConfiguration === 'YES') || confs[0];
  const top = models.get(conf?.a.swModelRef);
  const out = [];
  let steps = 0;
  const go = (model, matrix, path, state, seen) => {
    for (const ref of kidsOf(model, 'swReference')) {
      if (++steps > MAX_COMPONENTS * 4 || out.length >= MAX_COMPONENTS) throw new SwError('ccsw.err.too_many_components', { max: MAX_COMPONENTS });
      const m = models.get(ref.a.swModelRef);
      const f = m ? files.get(m.a.swFileRef) : null;
      const own = matrixOf(ref.a.swTransform);
      const at = own && matrix ? compose(matrix, own) : null;
      const suppressed = state.suppressed || ref.a.swSuppressed === 'YES', hidden = state.hidden || ref.a.swHidden === 'YES';
      const name = clean(ref.a.swName, 120), number = clean(ref.a.swReferenceNumber, 12);
      const label = number ? `${name}-${number}` : name;
      const isAssembly = f?.a.swDocType === 'ASSEMBLY';
      if (isAssembly && m && kid(m, 'swReference') && !seen.has(m) && path.length < MAX_DEPTH) {
        seen.add(m);
        go(m, at, [...path, label], { suppressed, hidden }, seen);
        seen.delete(m);
        continue;
      }
      out.push({
        id: clean(ref.a.id, 12), name: label, file: baseName(f?.a.swPath) || name, kind: isAssembly ? 'assembly' : 'part',
        config: Number(m?.a.swConfigurationId) || 0, configName: clean(m?.a.swConfigurationName, 80), suppressed, hidden, matrix: at, path,
      });
    }
  };
  if (top) go(top, IDENTITY, [], { suppressed: false, hidden: false }, new Set([top]));
  return out;
}

export async function openSw(bytes) {
  try { return await readDocument(bytes); } catch (e) { if (e instanceof SwError || e instanceof XtError) throw e; throw new SwError('ccsw.err.damaged', {}); }
}

async function readDocument(bytes) {
  const c = openContainer(bytes);
  const version = c.names.map((n) => /^_MO_VERSION_(\d+)\//.exec(n)).find(Boolean);
  const tree = await xmlStream(c, 'swXmlContents/COMPINSTANCETREE');
  const feats = tree || await xmlStream(c, 'swXmlContents/Features');
  const keywords = await xmlStream(c, 'swXmlContents/KeyWords');
  const core = await xmlStream(c, 'docProps/core.xml');
  const modified = kid(core, 'dcterms:modified')?.text.trim();
  const configs = kidsOf(kid(feats, 'swConfigurationList'), 'swConfiguration')
    .map((x) => ({ id: Number(x.a.swID) || 0, name: clean(x.a.swName, 80), active: x.a.swMostRecentConfiguration === 'YES' }));
  if (!configs.length) for (const x of kidsOf(keywords, 'Configuration')) configs.push({ id: Number(x.a.id) || 0, name: clean(x.a.Name, 80), active: false });
  // parts carry their geometry per configuration
  const partitions = c.names.map((n) => /^(?:Contents\/)?Config-(\d+)-Partition$/.exec(n)).filter(Boolean)
    .map((m) => ({ id: Number(m[1]), stream: m[0] }));
  const docType = kidsOf(kid(feats, 'swHeader'), 'swFile')[0]?.a.swDocType;
  const isAssembly = docType === 'ASSEMBLY' || c.names.includes('swXmlContents/COMPINSTANCETREE') || (!partitions.length && c.names.some((n) => /MatesList$/.test(n)));
  if (!isAssembly && docType === 'DRAWING') throw new SwError('ccsw.err.drawing', {});
  if (!isAssembly && !partitions.length) throw new SwError(c.names.some((n) => /^(Contents\/)?(Sheet|DisplayLists)/.test(n)) ? 'ccsw.err.no_geometry' : 'ccsw.err.not_solid_model', {});
  const active = configs.find((x) => x.active);
  const order = partitions.sort((a, b) => (b.id === active?.id) - (a.id === active?.id) || a.id - b.id);
  const doc = {
    kind: isAssembly ? 'assembly' : 'part', layout: c.layout, format: version ? Number(version[1]) : null,
    saved: modified && /^\d{4}-\d\d-\d\d/.test(modified) ? modified.slice(0, 10) : null,
    configs, config: null, features: featureList(keywords), components: [],
    /** The sketches of a part's tree, in one configuration (sketch.js): → { sketches, kinds } | null when the file keeps
     *  no such stream. A name of `features` with type 'Sketch' and no entry here was not found in the stream. */
    async sketches(wanted = null) {
      if (isAssembly) return null;
      const at = [wanted, this.config, order[0]?.id].find((x) => x !== null && x !== undefined);
      const name = c.names.find((n) => n === `Contents/Config-${at}-ResolvedFeatures` || n === `Config-${at}-ResolvedFeatures`);
      const d = name ? await c.read(name) : null;
      if (!d) return null;
      const names = [], wantedNames = [];
      for (const el of keywords?.kids || []) {
        const n = String(el.a.Name ?? '');
        if (!n || el.tag === 'Configuration' || el.tag === 'Reference') continue;
        names.push(n);
        if (el.tag === 'Sketch' && el.a.Type !== 'Origin') wantedNames.push(n);
      }
      const sketches = readSketches(d, names, wantedNames).map((s) => ({ ...s, name: clean(s.name, 120) }));
      // a file that declares splines is only said to hold unread ones when one was left out, or none at all was read
      const splinesRead = sketches.some((s) => s.curves.some((q) => q.kind === 'spline')) && !sketches.some((s) => s.splinesLeft);
      return { sketches, kinds: unreadKinds(d).filter((k) => k !== 'spline' || !splinesRead) };
    },
    /** The callouts a part file stores beside its shapes (pmi.js): → { dims, symbols, plain, unread } | null (no such stream). */
    async pmi() {
      if (isAssembly || !c.names.includes(PMI_STREAM)) return null;
      const d = await c.read(PMI_STREAM);
      if (!d) return null;
      const r = readRecords(d), got = callouts(r.records);
      got.unread += r.unread;
      return got;
    },
    /** The Parasolid data of the part, from the configuration saved last when it is there. → { models: [xt], source:
     *  'part' | 'features' } | null. 'features': the part's own stream holds no faces, so these are the bodies the file
     *  keeps with its imported features; features added after them are not in these shapes. */
    async geometry(wanted = null) {
      if (isAssembly) return null;
      const list = wanted === null ? order : [...order].sort((a, b) => (b.id === wanted) - (a.id === wanted));
      let first = null;
      const faces = (xt) => (xt.counts.FACE || 0) > 0;
      for (const p of list) {
        const d = await c.read(p.stream);
        if (!d || !d.length) continue;
        const streams = await transmitStreams(d);
        if (!streams.length) continue;
        let xt = null;
        try { xt = readTransmit(streams[0]); } catch (e) { first ||= e; continue; }
        doc.config = p.id;
        if (faces(xt)) return { models: [xt], source: 'part' };
        const local = c.names.find((n) => new RegExp(`^(?:Contents/)?Config-${p.id}-FeatureBodies/LocalBodies$`).test(n));
        const kept = local ? await c.read(local) : null;
        if (kept) {
          const models = [];
          for (const x of (await transmitStreams(kept)).slice(0, MAX_LOCAL_BODIES)) {
            try { const one = readTransmit(x); if (faces(one)) models.push(one); } catch (e) { first ||= e; }
          }
          if (models.length) return { models, source: 'features' };
        }
        break;                                                              // this configuration's own shape is empty
      }
      if (first) throw first;
      return null;
    },
  };
  if (isAssembly) {
    if (!tree) throw new SwError('ccsw.err.no_component_list', {});
    doc.components = componentTree(tree);
  }
  return doc;
}
