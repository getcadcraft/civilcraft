/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: reference data with its sources (cited, mostly unread); the words around it come from lang/en.json (pk.*) */
/**
 * parking-regions.js — stall and aisle sizes for regions other than the US (SU.1815, "other regions"). Data in METRES, host-free.
 * EVERY entry is `read: false`: these are the typical design values the author knows for each region, NOT read against the printed standard or guide
 * named in `source` (rule 66). A host shows "not read against the printed source" next to them and lets the person type over every size.
 * The accessible-space count rule is deliberately null for these regions: nothing is entered until someone reads the local code.
 *
 *   REGIONS[id] = { name, source (the document to read), read: false, stall: { w, l, parallelW, parallelL }, aisle: { one, two } (metres, by traffic), accessibleStall: { w, l, aisleW }|null, accessibleCount: null }
 *   0.13 FX.720: `uk-surrey` and `uk-bucks` carry `cited: [{ field, value, source, url, read: '2026-12-02', note? }]`. A value is "read" only when it is listed there (citedFor(id, field));
 *   the region's own `read` stays false while anything in it is not cited (the aisle widths, the standard Buckinghamshire bay, the accessible count). Not read, so not typed: BS 8300-1,
 *   Manual for Streets, IStructE car park aisle widths, UK kerb sizes.
 *   forUnits(id, units) → the same in project units (feet when 'ft'), `read` and `source` kept; null for an unknown id
 */
/** 0.13 FX.720: the two UK sources that were read (2026-12-02). Every other value in this file stays `read: false`. */
const READ = '2026-12-02';
const SURREY = { source: 'Surrey County Council, Healthy Streets for Surrey, section 10.4 Parking space dimensions', url: 'https://www.surreycc.gov.uk/land-planning-and-development/healthy-streets/requirements-and-guidance/section?id=10.4' };
const BUCKS = { source: 'Buckinghamshire Council, Parking guidance for new developments, Blue Badge parking, Table 13 (district standards and DfT Traffic Advisory Leaflet 5/95)', url: 'https://www.buckinghamshire.gov.uk/planning-and-building-control/planning-policy/local-planning-guidance/parking-guidance-for-new-developments/blue-badge-parking' };
const CITE_SURREY = { source: SURREY.source, url: SURREY.url, read: READ };
const CITE_BUCKS = { source: BUCKS.source, url: BUCKS.url, read: READ };
export const REGIONS = {
  uk: { name: 'United Kingdom', source: 'Manual for Streets 2 and BS 8300 (accessible bays), local parking standards: read the edition you design to', read: false,
    stall: { w: 2.4, l: 4.8, parallelW: 2.0, parallelL: 6.0 }, aisle: { one: 3.6, two: 6.0 }, accessibleStall: { w: 3.6, l: 5.0, aisleW: 0 }, accessibleCount: null,   // 0.13 FX.720: the accessible length 4.8 became 5.0 (Surrey's echelon figure; Buckinghamshire's off-street figure is 5.1); the width stays the generic 3.6
    cited: [{ field: 'accessibleStall.l', value: 5.0, ...CITE_SURREY, note: 'the echelon figure; the generic UK table is otherwise not read' }] },
  'uk-surrey': { name: 'United Kingdom (Surrey County Council)', source: SURREY.source, read: false,
    // read: false stays at region level because the aisle widths are NOT cited (Surrey sets none); the cited fields are listed in `cited`
    stall: { w: 2.4, l: 4.8, parallelW: 2.0, parallelL: 6.0 }, aisle: { one: 3.6, two: 6.0 }, accessibleStall: { w: 2.8, l: 4.8, aisleW: 1.2 }, accessibleCount: null,
    extra: { nextToObstruction: 0.5, echelon: { w: 2.4, l: 4.8, accessible: { w: 3.6, l: 5.0 } }, parallelAccessible: { w: 2.7, l: 6.6, preferredW: 3.6 }, curtilage: { w: 2.6, l: 4.8, accessible: { w: 3.6, l: 4.8 } } },
    cited: [
      { field: 'stall.w', value: 2.4, ...CITE_SURREY }, { field: 'stall.l', value: 4.8, ...CITE_SURREY },
      { field: 'stall.parallelW', value: 2.0, ...CITE_SURREY }, { field: 'stall.parallelL', value: 6.0, ...CITE_SURREY },
      { field: 'accessibleStall.w', value: 2.8, ...CITE_SURREY }, { field: 'accessibleStall.l', value: 4.8, ...CITE_SURREY },
      { field: 'accessibleStall.aisleW', value: 1.2, ...CITE_SURREY, note: 'between two disabled bays' },
      { field: 'extra.nextToObstruction', value: 0.5, ...CITE_SURREY, note: 'added to a bay next to a wall, fence, hedge or tree' },
      { field: 'extra.echelon', value: '2.4 x 4.8; disabled 3.6 x 5.0', ...CITE_SURREY },
      { field: 'extra.parallelAccessible', value: '2.7 x 6.6 minimum, 3.6 x 6.6 preferred', ...CITE_SURREY },
      { field: 'extra.curtilage', value: '2.6 x 4.8; disabled 3.6 x 4.8', ...CITE_SURREY },
    ] },
  'uk-bucks': { name: 'United Kingdom (Buckinghamshire Council, accessible bays)', source: BUCKS.source, read: false,
    // accessible bays only; the standard bay is taken from `uk` (not read): the page that holds Buckinghamshire's standard bays returned 404 on 2026-12-02
    stall: { w: 2.4, l: 4.8, parallelW: 2.0, parallelL: 6.0 }, aisle: { one: 3.6, two: 6.0 }, accessibleStall: { w: 3.8, l: 5.1, aisleW: 0 }, accessibleCount: null,
    extra: { offStreetParallel: { w: 3.8, l: 6.6 }, onStreetAngled: { w: 3.3, l: 5.1 }, onStreetParallel: { w: 3.0, l: 6.6, ifFootwayNotReachable: 3.3 }, sharedZone: 1.2 },
    cited: [
      { field: 'accessibleStall.w', value: 3.8, ...CITE_BUCKS, note: 'off-street, adjacent; 1.2 m may be shared between two' },
      { field: 'accessibleStall.l', value: 5.1, ...CITE_BUCKS, note: 'off-street, adjacent' },
      { field: 'extra.offStreetParallel', value: '3.8 x 6.6', ...CITE_BUCKS },
      { field: 'extra.onStreetAngled', value: '3.3 x 5.1', ...CITE_BUCKS },
      { field: 'extra.onStreetParallel', value: '3.0 x 6.6 (3.3 if the footway cannot be reached)', ...CITE_BUCKS },
    ] },
  au: { name: 'Australia and New Zealand', source: 'AS/NZS 2890.1 (off-street parking) and AS/NZS 2890.6 (accessible parking): read the edition you design to', read: false,
    stall: { w: 2.4, l: 5.4, parallelW: 2.3, parallelL: 6.7 }, aisle: { one: 5.8, two: 5.8 }, accessibleStall: { w: 2.4, l: 5.4, aisleW: 2.4 }, accessibleCount: null },
  eu: { name: 'Continental Europe (generic)', source: 'The national garage or parking regulation of the country (for example the German EAR / Garagenverordnung): read the one that applies', read: false,
    stall: { w: 2.5, l: 5.0, parallelW: 2.0, parallelL: 6.0 }, aisle: { one: 4.0, two: 6.0 }, accessibleStall: { w: 3.5, l: 5.0, aisleW: 0 }, accessibleCount: null },
};
export const IDS = Object.keys(REGIONS);

/** The citation of one value (`stall.w`, `accessibleStall.aisleW`, …) as { source, url, read, note? }, or null when that value was not read against a printed source. */
export function citedFor(id, field) {
  const R = REGIONS[id], c = R && R.cited && R.cited.find((x) => x.field === field);
  return c ? { source: c.source, url: c.url, read: c.read, ...(c.note ? { note: c.note } : {}) } : null;
}

export function forUnits(id, units = 'm') {
  const R = REGIONS[id]; if (!R) return null;
  const f = units === 'ft' ? 1 / 0.3048 : 1, c = (v) => Math.round(v * f * 1000) / 1000, o = (x) => x && Object.fromEntries(Object.entries(x).map(([k, v]) => [k, c(v)]));
  return { id, name: R.name, source: R.source, read: R.read, stall: o(R.stall), aisle: o(R.aisle), accessibleStall: o(R.accessibleStall), accessibleCount: R.accessibleCount, cited: (R.cited || []).map((x) => ({ ...x })), units: units === 'ft' ? 'ft' : 'm' };
}
