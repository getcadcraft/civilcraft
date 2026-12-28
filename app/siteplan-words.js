/* SPDX-License-Identifier: Apache-2.0 */
/**
 * siteplan-words.js — the English words of the Site plan set (MW.1682). A language key that exists wins (t()); until the
 * language files carry these (a translation run holds them), the English here is used.
 *   w(key, vars) → text
 * Translator notes: "sheet" is a page of a drawing set; "match line" is where one tile of a plan meets the next; "tile" is one
 * part of a plan too large for one sheet; "invert" is the inside bottom of a pipe; "rim" the top of a manhole or inlet.
 */
import { t, has } from "./i18n.js";

export const EN = {
  'sp.title': 'Site plan set',
  'sp.sheet.cover': 'Cover and index', 'sp.sheet.site': 'Site plan', 'sp.sheet.grading': 'Grading plan', 'sp.sheet.utility': 'Utility plan',
  'sp.sheet.erosion': 'Erosion and sediment control plan', 'sp.sheet.planting': 'Planting plan', 'sp.sheet.lighting': 'Exterior lighting plan',
  'sp.index': 'Index of sheets', 'sp.number': 'Number', 'sp.sheettitle': 'Sheet title', 'sp.notinset': 'not in this set',
  'sp.notes': 'General notes', 'sp.confirm': 'Designer is responsible for confirming values',
  'sp.tb.project': 'Project', 'sp.tb.client': 'Client', 'sp.tb.address': 'Site address', 'sp.tb.title': 'Sheet title', 'sp.tb.number': 'Sheet number',
  'sp.tb.of': 'Sheet {n} of {total}', 'sp.tb.scale': 'Scale', 'sp.tb.date': 'Date', 'sp.tb.drawn': 'Drawn by', 'sp.tb.checked': 'Checked by',
  'sp.tb.rev': 'Revisions', 'sp.tb.rev.no': 'No.', 'sp.tb.rev.date': 'Date', 'sp.tb.rev.note': 'Note', 'sp.tb.stamp': 'Stamp',
  'sp.keyplan': 'Key plan', 'sp.nts': 'As shown',
  'sp.why.site': 'Nothing to show: no lot lines, buildings, roads, parking or paving.',
  'sp.why.grading': 'Nothing to show: there is no ground surface.',
  'sp.why.utility': 'Nothing to show: there are no pipes, water mains or utility lines.',
  'sp.why.erosion': 'Nothing to show: no erosion control measures or ponds.',
  'sp.why.planting': 'Nothing to show: there is no planting.',
  'sp.why.noaddon': 'The Lighting design add-on is not added.',
  'sp.why.nolayout': 'The Lighting design add-on has no outdoor layout for this site yet: pick a site area in it and Calculate.',
  'sp.match': 'MATCH LINE - SEE SHEET {n}', 'sp.tile': 'Tile {i} of {n}', 'sp.keymap': 'Key map (this tile is shaded)',
  'sp.legend': 'Legend', 'sp.cont': 'continued',
  'sp.l.existing': 'Existing contour', 'sp.l.existing.major': 'Existing index contour', 'sp.l.proposed': 'Proposed contour', 'sp.l.proposed.major': 'Proposed index contour',
  'sp.l.spot': 'Spot elevation', 'sp.l.pad': 'Pad and finished height', 'sp.spot': '{z}', 'sp.padz': 'FG {z}',
  'sp.l.lot': 'Lot line', 'sp.l.setback': 'Setback line', 'sp.l.building': 'Building or pad', 'sp.l.road': 'Road', 'sp.l.parking': 'Parking', 'sp.l.paving': 'Paving',
  'sp.setback': 'Setback line', 'sp.stalls': '{n} stalls ({a} accessible)',
  'sp.l.storm': 'Storm drain', 'sp.l.sanitary': 'Sanitary sewer', 'sp.l.water': 'Water main', 'sp.l.gas': 'Gas', 'sp.l.power': 'Power', 'sp.l.telecom': 'Telecom', 'sp.l.structure': 'Structure',
  'sp.structures': 'Structures', 'sp.col.name': 'Name', 'sp.col.type': 'Type', 'sp.col.rim': 'Rim', 'sp.col.invin': 'Invert in', 'sp.col.invout': 'Invert out',
  'sp.type.structure': 'Structure', 'sp.type.junction': 'Water node', 'sp.type.reservoir': 'Reservoir', 'sp.type.tank': 'Tank',
  'sp.ponds': 'Sediment ponds', 'sp.col.pond': 'Pond', 'sp.col.area': 'Drains', 'sp.col.bottom': 'Bottom', 'sp.col.top': 'Top',
  'sp.limitarea': 'Disturbed area: {a}',
  'sp.fixtures': 'Fixture schedule', 'sp.col.fixture': 'Fixture', 'sp.col.qty': 'Qty', 'sp.col.lumens': 'Lumens', 'sp.col.watts': 'Watts',
  'sp.levels': 'Light levels (lx)', 'sp.lv.min': 'Smallest', 'sp.lv.max': 'Largest', 'sp.lv.avg': 'Average',
  'sp.l.luminaire': 'Luminaire', 'sp.l.iso': 'Line of equal light level (lx)', 'sp.l.value': 'Light level at a grid point (lx)',
  // the window
  'sp.ui.open': 'Site plan set…', 'sp.ui.h': 'Site plan set', 'sp.ui.lede': 'Fill in the title block once, tick the sheets and plot one PDF with a cover, an index and every ticked sheet.',
  'sp.ui.title': 'Title block', 'sp.ui.sheets': 'Sheets', 'sp.ui.prefix': 'Number prefix', 'sp.ui.start': 'Start number', 'sp.ui.paper': 'Paper', 'sp.ui.scale': 'Scale',
  'sp.ui.auto': 'Fit the site', 'sp.ui.mode': 'If the site does not fit the scale', 'sp.ui.mode.fit': 'Use a smaller scale that fits', 'sp.ui.mode.tiles': 'Tiles with match lines',
  'sp.ui.notes': 'General notes (printed on the cover)', 'sp.ui.addrev': 'Add a revision row', 'sp.ui.delrev': 'Remove this revision row',
  'sp.ui.go': 'Plot PDF', 'sp.ui.zip': 'PDF and DWGs (zip)', 'sp.ui.preview': 'Preview', 'sp.ui.previewing': 'Drawing the previews…',
  'sp.ui.close': 'Close', 'sp.ui.done': 'Saved {file}: {n} sheets at {scale}.', 'sp.ui.zipdone': 'Saved {file}: {n} sheets and {d} DWG files.',
  'sp.ui.none': 'Tick at least one sheet with something to show.', 'sp.ui.missing': '{n} characters are not in the PDF font and print as "?".',
  'sp.ui.sample': 'Open the sample site', 'sp.ui.sample.note': 'A small site with something for every sheet. Its lighting sheet also needs the Lighting design add-on: add it, pick the parking lot area in it, choose Outdoors and Calculate.',
  'sp.ui.help': 'Help', 'sp.ui.undo': 'set the site plan set',
  'sp.ui.toomany': 'That scale needs more than {n} tiles a sheet, so the set uses {scale}.',
  'sp.ui.tiles': '{c} by {r} tiles per plan sheet at {scale}.',
};
export function w(key, vars = {}) {
  if (has(key)) return t(key, vars);
  const s = EN[key] ?? key;
  return s.replace(/\{([A-Za-z_]+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}
