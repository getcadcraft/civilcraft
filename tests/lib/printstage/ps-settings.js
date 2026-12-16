/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: no words; the files are for other programs */
/**
 * ps-settings.js — the print settings of a job as text parts for a 3MF (roadmap MW.611). Imports only ps-profiles.js, no DOM.
 * Our own plain key = value text and JSON, written from the job; nothing is copied from another program.
 *
 *   settingsParts(job, { height }) → [{ name, data }]   Metadata/cc-print.ini (key = value lines) · Metadata/cc-process.json (one JSON object of strings)
 *     · Metadata/Slic3r_PE.config (the lines again as `; key = value` comments, the form the first family of slicers reads in a 3MF)
 *     · Metadata/project_settings.config (the JSON again, plus the bed, in the place the second family reads)
 *     · with pauses inside `height` (mm, the part's): the per-layer custom code list of each family (MW.647)
 *     Names of the files are the zip path; hosts add them to the zip beside the model. Values are those of cleanJob(job), vase mode applied.
 *   settingsIni(job) · settingsJson(job)    the two forms
 *
 * The keys are the slicers' public setting names; which program reads what was checked by running them on our files (help lists it).
 */
import { cleanJob, effective, layerGrid, pauseLayers, pauseLines, startLines, endLines } from './ps-profiles.js';

const one = (v) => String(Math.round(v * 1000) / 1000);
const first = (j) => Math.max(j.layer, Math.min(0.3, j.nozzle * 0.75));
const gcodeIni = (lines) => lines.join('\\n');

const xml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/\n/g, '&#10;');

export function settingsIni(job) {
  const j = effective(cleanJob(job)), ring = j.brim > 0 ? 0 : j.skirt ? 1 : 0;
  return [
    `bed_shape = 0x0,${j.bed[0]}x0,${j.bed[0]}x${j.bed[1]},0x${j.bed[1]}`, `max_print_height = ${j.bed[2]}`,
    `layer_height = ${one(j.layer)}`, `first_layer_height = ${one(first(j))}`, `nozzle_diameter = ${j.nozzle}`, `filament_diameter = ${j.filament}`,
    `temperature = ${j.nozzle_temp}`, `first_layer_temperature = ${j.nozzle_temp}`, `bed_temperature = ${j.bed_temp}`, `first_layer_bed_temperature = ${j.bed_temp}`,
    `perimeters = ${j.walls}`, `top_solid_layers = ${j.top}`, `bottom_solid_layers = ${j.bottom}`, `fill_density = ${one(j.infill)}%`,
    `support_material = ${j.supports ? 1 : 0}`, ...(j.supports && j.supportStyle === 'tree' ? ['support_material_style = organic'] : []), `skirts = ${ring}`, `brim_width = ${one(j.brim)}`,
    `max_fan_speed = ${one(j.fan)}`, `min_fan_speed = ${one(j.fan)}`, `retract_length = ${one(j.retract)}`, `perimeter_speed = ${one(j.speed)}`, `infill_speed = ${one(j.speed)}`,
    `spiral_vase = ${j.vase ? 1 : 0}`, `pause_print_gcode = ${gcodeIni(pauseLines(j))}`,
    'use_relative_e_distances = 1', 'layer_gcode = G92 E0', `start_gcode = ${gcodeIni(startLines(j))}`, `end_gcode = ${gcodeIni(endLines(j))}`, '',
  ].join('\n');
}

function processKeys(j) {
  const s = (v) => String(v);
  return {
    type: 'process', name: 'cc-process', print_settings_id: 'cc-process',
    layer_height: s(one(j.layer)), initial_layer_print_height: s(one(first(j))),
    wall_loops: s(j.walls), top_shell_layers: s(j.top), bottom_shell_layers: s(j.bottom), sparse_infill_density: one(j.infill) + '%',
    enable_support: s(j.supports ? 1 : 0), ...(j.supports && j.supportStyle === 'tree' ? { support_type: 'tree(auto)', support_style: 'default' } : {}), skirt_loops: s(j.brim > 0 ? 0 : j.skirt ? 1 : 0),
    brim_type: j.brim > 0 ? 'outer_only' : 'no_brim', brim_width: s(one(j.brim)),
    outer_wall_speed: s(one(j.speed * 0.6)), inner_wall_speed: s(one(j.speed)), sparse_infill_speed: s(one(j.speed)),
    nozzle_temperature: [s(j.nozzle_temp)], hot_plate_temp: [s(j.bed_temp)],
    spiral_mode: s(j.vase ? 1 : 0), machine_pause_gcode: pauseLines(j).join('\n'),
  };
}

export const settingsJson = (job) => JSON.stringify(processKeys(effective(cleanJob(job))), null, 1) + '\n';

/** The second family keeps one JSON file for process, filament and machine together. */
function projectJson(j) {
  const s = (v) => String(v), one1 = (v) => [s(one(v))];
  return JSON.stringify({
    ...processKeys(j), from: 'project', name: 'project_settings', type: undefined,
    printable_area: ['0x0', `${j.bed[0]}x0`, `${j.bed[0]}x${j.bed[1]}`, `0x${j.bed[1]}`], printable_height: s(j.bed[2]),
    nozzle_diameter: [s(j.nozzle)], filament_diameter: [s(j.filament)],
    nozzle_temperature_initial_layer: [s(j.nozzle_temp)], hot_plate_temp_initial_layer: [s(j.bed_temp)],
    retraction_length: one1(j.retract), fan_max_speed: one1(j.fan), fan_min_speed: one1(j.fan),
    use_relative_e_distances: '1', layer_change_gcode: 'G92 E0', gcode_flavor: 'marlin',
    machine_start_gcode: startLines(j).join('\n'), machine_end_gcode: endLines(j).join('\n'),
  }, null, 1) + '\n';
}

function pauseParts(j, height) {
  const at = pauseLayers(j, height).at;
  if (!at.length) return [];
  const gc = xml(pauseLines(j).join('\n'));
  const row = (tag, z, attr) => ` <${tag} ${attr}="${one(z)}" type="1" extruder="1" color="" extra="" gcode="${gc}"/>\n`;
  const head = '<?xml version="1.0" encoding="utf-8"?>\n';
  return [
    { name: 'Metadata/Prusa_Slicer_custom_gcode_per_print_z.xml', data: head + '<custom_gcodes_per_print_z>\n' + at.map((a) => row('code', a.z, 'print_z')).join('') + ' <mode value="SingleExtruder"/>\n</custom_gcodes_per_print_z>\n' },
    { name: 'Metadata/custom_gcode_per_layer.xml', data: head + '<custom_gcodes_per_layer>\n<plate>\n <plate_info id="1"/>\n' + at.map((a) => row('layer', a.z, 'top_z')).join('') + ' <mode value="SingleExtruder"/>\n</plate>\n</custom_gcodes_per_layer>\n' },
  ];
}

export function settingsParts(job, { height = Infinity } = {}) {
  const ini = settingsIni(job), j = effective(cleanJob(job));
  return [
    { name: 'Metadata/cc-print.ini', data: ini },
    { name: 'Metadata/Slic3r_PE.config', data: ini.split('\n').map((l) => (l ? '; ' + l : l)).join('\n') },
    { name: 'Metadata/cc-process.json', data: settingsJson(job) },
    { name: 'Metadata/project_settings.config', data: projectJson(j) },
    ...pauseParts(j, Math.min(height, j.bed[2], layerGrid(j).h * 100000)),
  ];
}
