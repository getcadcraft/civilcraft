/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: no words; the files are for other programs */
/**
 * ps-settings.js — the print settings of a job as text parts for a 3MF (roadmap MW.611). Imports only ps-profiles.js, no DOM.
 * Our own plain key = value text and JSON, written from the job; nothing is copied from another program.
 *
 *   settingsParts(job) → [{ name, data }]   Metadata/cc-print.ini (key = value lines) · Metadata/cc-process.json (one JSON object of strings)
 *     · Metadata/Slic3r_PE.config (the key = value lines again, in the place the first family of slicers looks in a 3MF)
 *     Names of the files are the zip path; hosts add them to the zip beside the model. Values are those of cleanJob(job).
 *   settingsIni(job) · settingsJson(job)    the two forms
 */
import { cleanJob, startLines, endLines } from './ps-profiles.js';

const one = (v) => String(Math.round(v * 1000) / 1000);
const first = (j) => Math.max(j.layer, Math.min(0.3, j.nozzle * 0.75));
const gcodeIni = (lines) => lines.join('\\n');

export function settingsIni(job) {
  const j = cleanJob(job), ring = j.brim > 0 ? 0 : j.skirt ? 1 : 0;
  return [
    `bed_shape = 0x0,${j.bed[0]}x0,${j.bed[0]}x${j.bed[1]},0x${j.bed[1]}`, `max_print_height = ${j.bed[2]}`,
    `layer_height = ${one(j.layer)}`, `first_layer_height = ${one(first(j))}`, `nozzle_diameter = ${j.nozzle}`, `filament_diameter = ${j.filament}`,
    `temperature = ${j.nozzle_temp}`, `first_layer_temperature = ${j.nozzle_temp}`, `bed_temperature = ${j.bed_temp}`, `first_layer_bed_temperature = ${j.bed_temp}`,
    `perimeters = ${j.walls}`, `top_solid_layers = ${j.top}`, `bottom_solid_layers = ${j.bottom}`, `fill_density = ${one(j.infill)}%`,
    `support_material = ${j.supports ? 1 : 0}`, `skirts = ${ring}`, `brim_width = ${one(j.brim)}`,
    `max_fan_speed = ${one(j.fan)}`, `min_fan_speed = ${one(j.fan)}`, `retract_length = ${one(j.retract)}`, `perimeter_speed = ${one(j.speed)}`, `infill_speed = ${one(j.speed)}`,
    'use_relative_e_distances = 1', `start_gcode = ${gcodeIni(startLines(j))}`, `end_gcode = ${gcodeIni(endLines(j))}`, '',
  ].join('\n');
}

export function settingsJson(job) {
  const j = cleanJob(job), s = (v) => String(v);
  return JSON.stringify({
    type: 'process', name: 'cc-process', print_settings_id: 'cc-process',
    layer_height: s(one(j.layer)), initial_layer_print_height: s(one(first(j))),
    wall_loops: s(j.walls), top_shell_layers: s(j.top), bottom_shell_layers: s(j.bottom), sparse_infill_density: one(j.infill) + '%',
    enable_support: s(j.supports ? 1 : 0), skirt_loops: s(j.brim > 0 ? 0 : j.skirt ? 1 : 0),
    brim_type: j.brim > 0 ? 'outer_only' : 'no_brim', brim_width: s(one(j.brim)),
    outer_wall_speed: s(one(j.speed * 0.6)), inner_wall_speed: s(one(j.speed)), sparse_infill_speed: s(one(j.speed)),
    nozzle_temperature: [s(j.nozzle_temp)], hot_plate_temp: [s(j.bed_temp)],
  }, null, 1) + '\n';
}

export function settingsParts(job) {
  const ini = settingsIni(job);
  return [{ name: 'Metadata/cc-print.ini', data: ini }, { name: 'Metadata/Slic3r_PE.config', data: ini }, { name: 'Metadata/cc-process.json', data: settingsJson(job) }];
}
