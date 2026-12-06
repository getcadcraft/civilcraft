/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the English source of the swept path engine's messages; the add-on's lang/en.json carries the same keys. */
/**
 * messages.js — the sentences the swept path engine says to a person (a refused vehicle pack, a run that cannot start), keys
 * `sp.lib.*` (docs/LANG.md § Shared libraries). The engine runs in pages and in Node: msg() asks the page's catalog
 * (globalThis.ccI18n) when it has the key, else it uses the English below. Fills are {name}. Imports nothing.
 */
export const MESSAGES = {
  'sp.lib.run.no_vehicle': 'no vehicle',
  'sp.lib.run.two_points': 'The path needs at least two points.',
  'sp.lib.run.no_solver': 'The swept path solver was not handed in (configure).',
  'sp.lib.run.too_short': 'The path is too short.',
  'sp.lib.fit.kind': 'Fit mode plans a road vehicle or an aircraft.',
  'sp.lib.fit.trailers': 'Fit mode plans a vehicle with no trailer: a trailer\'s position cannot be carried from one gear to the next. Plan the tractor, then drive the trailer by hand.',
  'sp.lib.fit.poses': 'Each pose needs x, y and a heading in degrees.',
  'sp.lib.fit.lock': 'The vehicle needs a wheelbase and a steering lock above zero.',
  'sp.lib.fit.none': 'No forward and reverse sequence was found between the two poses.',
  'sp.lib.fit.same': 'The two poses are the same: nothing to drive.',
  'sp.lib.fig.name': 'figure name',
  'sp.lib.fig.not_object': 'not an object',
  'sp.lib.fig.not_number': 'value is not a number',
  'sp.lib.fig.unit': 'unit must be one of {units}',
  'sp.lib.fig.no_document': 'source.document is missing',
  'sp.lib.fig.no_section': 'source.section is missing',
  'sp.lib.fig.url': 'source.url must be an https link',
  'sp.lib.fig.read_on': 'source.read_on must be a past or present date, YYYY-MM-DD',
  'sp.lib.veh.not_object': 'not an object',
  'sp.lib.veh.key': 'key must be lower case letters, digits and dashes',
  'sp.lib.veh.kind': 'kind must be road, aircraft or rail',
  'sp.lib.veh.range': '{field} is missing or out of range',
  'sp.lib.veh.unsourced': 'Marked checked but figures without a source: {list}: shown as a placeholder.',
  'sp.lib.veh.no_source': 'Marked checked but no source named: shown as a placeholder.',
  'sp.lib.pack.format': 'not a vehicle pack (format {format} version 1)',
  'sp.lib.pack.id': 'pack id must be lower case letters, digits, dots and dashes',
  'sp.lib.pack.dup': 'vehicle {key}: duplicate key',
  'sp.lib.air.no_span': 'no span',
  'sp.lib.exch.not_json': 'not JSON',
  'sp.lib.junc.lane': 'The circulating lane must fit inside the inscribed circle.',
  'sp.lib.junc.legs': 'A roundabout needs three to eight legs.',
  'sp.lib.junc.close': 'Two legs are closer than 20 degrees.',
  'sp.lib.junc.island': 'The island would have no size: reduce the lane or the apron.',
  'sp.lib.junc.boundary': 'The boundary needs three corners.',
  'sp.lib.junc.bay_angle': 'The stall angle must be between 30 and 90 degrees.',
  'sp.lib.junc.bay': 'Bay width, bay length and aisle width must be positive.',
  'sp.lib.rep.verified': 'vehicle figures verified',
  'sp.lib.rep.yes': 'yes',
  'sp.lib.rep.no_placeholder': 'NO (placeholder)',
  'sp.lib.rep.path_length': 'path length',
  'sp.lib.rep.max_steer': 'max steer',
  'sp.lib.rep.steer_limit': 'steer limit',
  'sp.lib.rep.max_art': 'max articulation',
  'sp.lib.rep.art_limit': 'articulation limit',
  'sp.lib.rep.swath_csv': 'swath width (area / length)',
  'sp.lib.rep.margin_csv': 'clearance margin',
  'sp.lib.rep.title': 'Swept path report',
  'sp.lib.rep.placeholder': 'placeholder figures, not checked against a standard',
  'sp.lib.rep.checked': 'figures checked',
  'sp.lib.rep.table_head': '| Item | Value |',
  'sp.lib.rep.path_len': 'Path length',
  'sp.lib.rep.steer': 'Largest steering angle',
  'sp.lib.rep.hitch': 'Largest hitch angle',
  'sp.lib.rep.swath': 'Swath width',
  'sp.lib.rep.margin': 'Clearance margin',
  'sp.lib.rep.limit': '{value} against a limit of {limit}',
  'sp.lib.rep.none': 'None found by the run.',
  'sp.lib.rep.not_checked': 'Not checked.',
  'sp.lib.rep.no_conflicts': 'No conflicts with the chosen obstacles.',
  'sp.lib.ground.aircraft_needed': 'an aircraft run is needed',
  'sp.lib.ground.tug_figures': 'bar, length and width must be positive',
  'sp.lib.ground.rail_needed': 'a rail run and a platform line are needed',
  'sp.lib.ground.no_car': 'no such car',
  'sp.lib.std.exhibit_range': 'Exhibit 6-13 lists {lanes}-lane inscribed diameters {from} to {to} m only',
  'sp.lib.std.path_distance': 'path or distance',
  'sp.lib.rep.aid': 'A planning aid: the engineer decides. No dynamics, braking, speed or driver behavior.',
};

export function msg(key, fill = {}) {
  let s;
  try { s = globalThis.ccI18n?.has?.(key) ? globalThis.ccI18n.t(key, fill) : undefined; } catch { s = undefined; }
  if (typeof s === 'string') return s;
  s = MESSAGES[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (m, k) => (k in fill ? String(fill[k]) : m));
}
