/* SPDX-License-Identifier: Apache-2.0 */
/**
 * addon-catalog.js — declarative catalog of the 26 CivilCraft 0.16 add-ons and their assistant-facing actions (T3/T4).
 * Every action has a stable key, group, JSON result shape and explicit prerequisites (needsData / needsFile /
 * needsNetwork / destructive). `delegate` points to an existing CivilCraft assistant tool when one exists;
 * otherwise `uiPress` / `uiType` drive the add-on panel through the injected uiAdapter.
 */

const str = { type: 'string' };
const num = { type: 'number' };
const bool = { type: 'boolean' };
const path = { type: 'string', minLength: 1, maxLength: 4096, description: 'Path inside the allowed folders.' };

const def = (o) => ({
  group: 'read', destructive: false, needsData: false, needsFile: false,
  needsNetwork: false, inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  ...o,
});

const read = (key, title, delegate, extra = {}) => def({
  key, title, group: 'read', delegate,
  description: `Read ${title.toLowerCase()} as structured JSON from the open CivilCraft site.`,
  ...extra,
});

const calc = (key, title, uiPress, extra = {}) => def({
  key, title, group: 'read', uiPress, resultKeys: extra.resultKeys || ['status', 'warnings'],
  needsData: true,
  description: `Run ${title.toLowerCase()} in the add-on panel and return its numbers as JSON.`,
  ...extra,
});

const act = (key, title, uiPress, extra = {}) => def({
  key, title, group: 'edit', uiPress,
  description: `${title} in the add-on panel (one undo step, attributed to the add-on).`,
  ...extra,
});

const file = (key, title, uiType, extra = {}) => def({
  key, title, group: 'read', uiType, needsFile: true,
  inputSchema: { type: 'object', properties: { path }, required: ['path'], additionalProperties: false },
  description: `Load ${title.toLowerCase()} from a file inside the allowed folders (no system file picker).`,
  ...extra,
});

/** The 26 add-ons in the exact order shown in Settings › Add-ons (T10). */
export const ADDON_CATALOG = [
  {
    id: 'regs', name: 'Building regulations', version: '0.2.2', panel: true, kind: 'panel',
    actions: [
      read('principles', 'Principles and known results', 'civil_principles_get'),
      read('problems', 'Problems list', 'civil_problems_list'),
      read('signoff', 'Sign-off status', 'civil_signoff_status'),
      read('totals', 'Status bar totals', 'civil_totals_get'),
      calc('summary_sheet', 'Code summary sheet', 'button:Code summary sheet', { needsData: false, destructive: false }),
    ],
  },
  {
    id: 'site-geocode-osm', name: 'Address search (OpenStreetMap)', version: '0.8.1', panel: false, kind: 'data',
    actions: [
      def({ key: 'geocode', title: 'Geocode an address', group: 'read', needsNetwork: true, networkSource: 'osm-geocode',
        inputSchema: { type: 'object', properties: { query: str }, required: ['query'], additionalProperties: false },
        description: 'Resolve an address with OpenStreetMap through the live geocoder.' }),
      def({ key: 'address_to_site', title: 'Address to site context', group: 'edit', destructive: true, needsNetwork: true, networkSource: 'osm-geocode',
        inputSchema: { type: 'object', properties: { address: str, confirm: bool }, required: ['address'], additionalProperties: false },
        description: 'Look up an address on the map; committing geometry into the site needs confirm: true.' }),
    ],
  },
  {
    id: 'site-osm-buildings', name: 'Buildings (OpenStreetMap)', version: '0.8.1', panel: false, kind: 'data',
    actions: [
      def({ key: 'buildings', title: 'Buildings around a site', group: 'read', needsNetwork: true, networkSource: 'osm-overpass',
        inputSchema: { type: 'object', properties: { bbox: { type: 'array', items: num, minItems: 4, maxItems: 4 }, endpoint: str, limit: { type: 'integer', minimum: 1, maximum: 100 } }, additionalProperties: false },
        description: 'List neighboring buildings from OpenStreetMap Overpass.' }),
    ],
  },
  {
    id: 'site-osm-roads', name: 'Roads, water and green areas (OpenStreetMap)', version: '0.2.0', panel: false, kind: 'data',
    actions: [
      def({ key: 'context', title: 'Roads, water and green areas', group: 'read', needsNetwork: true, networkSource: 'osm-overpass',
        inputSchema: { type: 'object', properties: { bbox: { type: 'array', items: num, minItems: 4, maxItems: 4 }, kind: str, limit: { type: 'integer', minimum: 1, maximum: 100 } }, additionalProperties: false },
        description: 'List roads, water and green areas from OpenStreetMap Overpass; pass kind: "highway" or "natural".' }),
    ],
  },
  {
    id: 'site-fr-ban', name: 'Address search (BAN, France)', version: '0.12.1', panel: false, kind: 'data',
    actions: [
      def({ key: 'geocode', title: 'Geocode a French address (BAN)', group: 'read', needsNetwork: true, networkSource: 'ban-geocode',
        inputSchema: { type: 'object', properties: { query: str }, required: ['query'], additionalProperties: false },
        description: 'Resolve a French address with the Base Adresse Nationale.' }),
    ],
  },
  {
    id: 'site-fr-rgealti', name: 'Ground elevation (RGE ALTI, France)', version: '0.12.1', panel: false, kind: 'data',
    actions: [
      def({ key: 'elevation', title: 'Ground elevation (RGE ALTI)', group: 'read', needsNetwork: true, networkSource: 'fr-rgealti',
        inputSchema: { type: 'object', properties: { lat: num, lon: num }, additionalProperties: false },
        description: 'Read the ground elevation at a French point from IGN RGE ALTI.' }),
    ],
  },
  {
    id: 'site-fr-bdtopo', name: 'Buildings (BD TOPO, France)', version: '0.12.1', panel: false, kind: 'data',
    actions: [
      def({ key: 'buildings', title: 'Buildings from BD TOPO', group: 'read', needsNetwork: true, networkSource: 'fr-wfs',
        inputSchema: { type: 'object', properties: { bbox: { type: 'array', items: num, minItems: 4, maxItems: 4 }, layer: str }, additionalProperties: false },
        description: 'List buildings from the French BD TOPO WFS.' }),
    ],
  },
  {
    id: 'site-fr-pci', name: 'Parcels (cadastre PCI, France)', version: '0.12.1', panel: false, kind: 'data',
    actions: [
      def({ key: 'parcels', title: 'Parcels from cadastre PCI', group: 'read', needsNetwork: true, networkSource: 'fr-wfs',
        inputSchema: { type: 'object', properties: { bbox: { type: 'array', items: num, minItems: 4, maxItems: 4 }, layer: str }, additionalProperties: false },
        description: 'List cadastral parcels from the PCI WFS.' }),
    ],
  },
  {
    id: 'site-fr-plu', name: 'Zoning (PLU, France)', version: '0.12.1', panel: false, kind: 'data',
    actions: [
      def({ key: 'zoning', title: 'Zoning from PLU', group: 'read', needsNetwork: true, networkSource: 'fr-wfs',
        inputSchema: { type: 'object', properties: { bbox: { type: 'array', items: num, minItems: 4, maxItems: 4 }, layer: str }, additionalProperties: false },
        description: 'List urban-planning zones from the PLU WFS.' }),
    ],
  },
  {
    id: 'climate-futures', name: 'Climate futures', version: '0.9.2', panel: false, kind: 'data',
    actions: [
      def({ key: 'series', title: 'Climate series (bundled sample)', group: 'read', needsNetwork: false, needsData: false,
        inputSchema: { type: 'object', properties: { station: str, scenario: str }, additionalProperties: false },
        description: 'Return the bundled climate-futures sample pack (three places, one model).' }),
    ],
  },
  {
    id: 'pointcloud', name: 'Point clouds (drone and scan)', version: '0.9.2', panel: true, kind: 'panel',
    actions: [
      file('open', 'Open a cloud', 'disclosure:Open a cloud'),
      calc('build_cloud', 'Build the cloud', 'button:Build the cloud', { needsData: true }),
      calc('classify', 'Classify vegetation and buildings', 'button:Classify vegetation and buildings', { destructive: true, group: 'edit' }),
      calc('zoom', 'Zoom to the cloud', 'button:Zoom to the cloud', { needsData: true }),
      file('export_cleaned', 'Export cleaned LAS/LAZ', null, { group: 'export', destructive: false }),
    ],
  },
  {
    id: 'waterworks', name: 'WaterWorks', version: '0.12.1', panel: true, kind: 'panel',
    actions: [
      read('describe', 'Water network description', 'civil_water_describe'),
      read('solve', 'Steady-state solve', 'civil_water_solve'),
      read('fire_flow', 'Fire flow', 'civil_water_fire_flow', {
        inputSchema: { type: 'object', properties: { node: str, flow: num, residual: num }, required: ['node'], additionalProperties: false },
      }),
      read('fittings', 'Fittings and schedule', 'civil_water_fittings'),
      file('load_inp', 'Load EPANET INP', 'civil_water_inp', { group: 'edit', destructive: true, needsFile: true }),
      calc('water_age', 'Water age and chlorine', 'button:Calculate', { needsData: true }),
    ],
  },
  {
    id: 'swept-path', name: 'Swept path (vehicles, aircraft, light rail)', version: '0.13.1', panel: true, kind: 'panel',
    actions: [
      act('run', 'Run a swept path', 'button:Run~11', { needsData: true, destructive: true }),
      calc('check_clearance', 'Check the run clearance', 'button:Check the run', { needsData: true }),
      calc('roundabout', 'Draw a roundabout', 'button:Draw it', { needsData: true, destructive: true, group: 'edit' }),
      calc('parking', 'Lay out parking bays', 'button:Lay out bays', { needsData: true, destructive: true, group: 'edit' }),
      calc('hardest_bay', 'Check the hardest bay', 'button:Check the hardest bay', { needsData: true }),
    ],
  },
  {
    id: 'land-records', name: 'Land records and field walk', version: '0.13.1', panel: true, kind: 'panel',
    actions: [
      read('parcels', 'Parcels list', 'civil_parcels_list'),
      read('geo_list', 'Saved GIS items', 'civil_geo_list'),
      file('open_records', 'Open records from CSV', null, { needsFile: true }),
      calc('compare', 'Check drawing against records', 'button:Check the drawing against the records', { needsData: true }),
      calc('work_it_out', 'Work out parcel change', 'button:Work it out', { needsData: true, destructive: true, group: 'edit' }),
    ],
  },
  {
    id: 'weather', name: 'Weather files', version: '0.11.3', panel: true, kind: 'panel',
    actions: [
      act('use_station', 'Use the weather station', 'button:Use the Weather files station', { needsData: true }),
      def({ key: 'hourly_year', title: 'Hourly weather from Open-Meteo', group: 'read', needsNetwork: true, networkSource: 'open-meteo',
        inputSchema: { type: 'object', properties: { lat: num, lon: num, start_date: str, end_date: str }, additionalProperties: false },
        description: 'Fetch historical hourly weather for a point; use to build an EPW-like year.' }),
    ],
  },
  {
    id: 'land-rules-us-ca', name: 'Land rules: California', version: '0.11.2', panel: false, kind: 'data',
    actions: [def({ key: 'rules', title: 'California land rules', group: 'read', description: 'Return the California rule pack limits.' })],
  },
  {
    id: 'land-rules-us-ca-la', name: 'Land rules: City of Los Angeles', version: '0.11.3', panel: false, kind: 'data',
    actions: [def({ key: 'rules', title: 'Los Angeles land rules', group: 'read', description: 'Return the City of Los Angeles rule pack limits.' })],
  },
  {
    id: 'land-rules-tr', name: 'Land rules: Türkiye', version: '0.11.3', panel: false, kind: 'data',
    actions: [def({ key: 'rules', title: 'Türkiye land rules', group: 'read', description: 'Return the Türkiye rule pack limits.' })],
  },
  {
    id: 'outdoor-noise', name: 'Outdoor noise (CNOSSOS-EU)', version: '0.11.2', panel: true, kind: 'panel',
    actions: [
      calc('work_out_levels', 'Work out the noise levels', 'button:Work out the levels', { needsData: true, resultKeys: ['Lden', 'Lday', 'Levening', 'Lnight', 'warnings'] }),
    ],
  },
  {
    id: 'lightdesign', name: 'Interior lighting design', version: '0.12.1', panel: true, kind: 'panel',
    actions: [
      calc('calculate', 'Calculate lighting', 'button:Calculate', { needsData: true, resultKeys: ['lux', 'uniformity', 'UGR', 'W/m2'] }),
      calc('calculate_year', 'Calculate the year', 'button:Calculate the year', { needsData: true }),
      calc('report', 'Lighting report', 'button:Report', { group: 'export' }),
    ],
  },
  {
    id: 'gridstudy', name: 'Grid study', version: '0.12.2', panel: true, kind: 'panel',
    actions: [
      calc('load_example', 'Load the example network', 'button:Load example', { needsData: false, group: 'read' }),
      calc('load_flow', 'Load flow', 'button:Load flow', { needsData: true, resultKeys: ['voltages', 'flows', 'problems'] }),
      calc('short_circuit', 'Short circuit', 'button:Short circuit', { needsData: true }),
      calc('stability', 'Stability', 'button:Stability', { needsData: true }),
      calc('protection_curves', 'Protection curves', 'button:Protection curves', { needsData: true }),
    ],
  },
  {
    id: 'lightdesign-catalogue-generic', name: 'Generic luminaires (luminaire catalogue)', version: '0.12.0', panel: false, kind: 'data',
    actions: [def({ key: 'catalogue', title: 'Generic luminaire catalogue', group: 'read', description: 'Return the generic luminaire entries and photometry.' })],
  },
  {
    id: 'substation', name: 'Lightning, earthing and busbars', version: '0.13.0', panel: true, kind: 'panel',
    actions: [
      calc('rods_at_corners', 'Rods at the corners', 'button:Rods at the corners', { group: 'edit', destructive: true }),
      calc('mesh_on_roof', 'Mesh on the roof', 'button:Mesh on the roof', { group: 'edit', destructive: true }),
      calc('roll_sphere', 'Roll the sphere', 'button:Roll the sphere', { needsData: true }),
      calc('risk', 'Lightning risk management', 'button:Lightning risk management', { needsData: true }),
      calc('calculation_page', 'Calculation page', 'button:Calculation page', { group: 'export' }),
    ],
  },
  {
    id: 'python', name: 'Python scripting', version: '0.3.0', panel: true, kind: 'panel',
    actions: [
      def({ key: 'run', title: 'Run a Python script', group: 'edit', destructive: true, needsData: true,
        inputSchema: { type: 'object', properties: { script: str, confirm: bool }, required: ['script'], additionalProperties: false },
        description: 'Run a Python script in the add-on editor (requires explicit confirmation).' }),
      file('open_py', 'Open a .py file', null, { needsFile: true }),
    ],
  },
  {
    id: 'game-racer', name: 'Blueprint Racer', version: '0.2.0', panel: false, kind: 'data',
    actions: [
      def({ key: 'status', title: 'Blueprint Racer status', group: 'read', description: 'Return the add-on status.' }),
    ],
  },
  {
    id: 'model-edit-demo', name: 'Demo site', version: '0.1.0', panel: true, kind: 'panel',
    actions: [
      def({ key: 'create', title: 'Create demo site', group: 'edit', destructive: true, uiPress: 'button:Create demo site~2',
        inputSchema: { type: 'object', properties: { confirm: bool }, required: [], additionalProperties: false },
        description: 'Create 25 demo survey points and a GIS boundary in one undo step.' }),
      def({ key: 'clear', title: 'Clear demo site', group: 'edit', destructive: true, uiPress: 'button:Clear demo site~2',
        inputSchema: { type: 'object', properties: { confirm: bool }, required: [], additionalProperties: false },
        description: 'Remove only demo points and the demo-site GIS layer.' }),
    ],
  },
];

/** Map addon.json id → catalog entry (covering registered ids that differ from the directory name). */
export const ID_ALIASES = {
  'model-edit-demo': 'model-edit-demo',
  'site-geocode-osm': 'site-geocode-osm',
  'site-osm-buildings': 'site-osm-buildings',
  'site-osm-roads': 'site-osm-roads',
};

export function catalogById(id) {
  const key = ID_ALIASES[id] || id;
  return ADDON_CATALOG.find((a) => a.id === key) || null;
}

export function allActions() {
  return ADDON_CATALOG.flatMap((a) => a.actions.map((action) => ({ addon: a.id, ...action })));
}
