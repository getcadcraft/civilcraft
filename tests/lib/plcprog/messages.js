/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the English source of PLC programming (lib/plcprog)'s messages; the same keys are in the add-on's lang/en.json (docs/LANG.md, Shared libraries). */
/**
 * messages.js — every sentence PLC programming (lib/plcprog) says to a person (problems, errors, report text), keys `plcprog.m.*`.
 * The library runs in a page and in Node (tests, Studio runs), so it loads no language file of its own: msg() asks the page's
 * catalog through globalThis.ccI18n when it has the key, else it uses the English below. Fills are {name}; "{{" and "}}" are
 * literal braces. Imports nothing.
 */
export const MESSAGES = {
  // batch
  'plcprog.m.batch.no_object_type': 'No object type {type}.',
  'plcprog.m.batch.is_not_a_name_a': '"{name}" is not a name a controller accepts (letters, digits, underscores, not starting with a digit).',
  'plcprog.m.batch.the_name_is_used_twice': 'The name {name} is used twice.',
  'plcprog.m.batch.needs_a_number': '{name} needs a number.',
  'plcprog.m.batch.is_outside_to': '{name} = {value} is outside {min} to {max}{unit}.',
  'plcprog.m.batch.phase_sets_which_is_not': 'Phase {name} sets {k}, which is not a parameter.',
  'plcprog.m.batch.phase_needs_an_end_condition': 'Phase {name} needs an end condition (a variable test or a time).',
  'plcprog.m.batch.the_controller_did_not_take': 'The controller did not take {name} ({path}).',
  'plcprog.m.batch.reads_back_not': '{name} reads back {back}, not {value}.',
  'plcprog.m.batch.the_controller_did_not_take_2': 'The controller did not take {k}.',
  'plcprog.m.batch.phase_did_not_finish_in': 'Phase {name} did not finish in {limit} ms: the batch stops here.',
  'plcprog.m.batch.takeover_by': 'takeover by {name}',
  'plcprog.m.batch.back_as_standby': '{name} back as standby',
  // download
  'plcprog.m.download.this_is_not_a_cadcraft': 'This is not a CadCraft download package.',
  'plcprog.m.download.the_package_has_no_project': 'The package has no project.xml.',
  'plcprog.m.download.the_checksum_does_not_match': 'The checksum does not match project.xml (the file changed after it was packed).',
  'plcprog.m.download.manifest_json_is_not_readable': 'manifest.json is not readable.',
  'plcprog.m.download.the_manifest_was_written_for': 'The manifest was written for a different project.xml.',
  'plcprog.m.download.project_xml_could_not_be': 'project.xml could not be read: {message}',
  'plcprog.m.download.the_project_does_not_compile': 'The project does not compile: {text}',
  'plcprog.m.download.the_controller_is_running_stop': 'The controller is running. Stop it first, or use change while running.',
  'plcprog.m.download.change_while_running_needs_a': 'Change while running needs a running controller.',
  'plcprog.m.download.not_while_running_the_type': 'Not while running: the type of {clash} changed. Stop the controller and download.',
  'plcprog.m.download.changed_while_running': 'changed while running',
  // drive
  'plcprog.m.drive.give_a_move_angle_and': 'Give a move angle and a time above 0, an acceleration share up to one half, a ratio above 0 and an efficiency up to 1.',
  'plcprog.m.drive.the_acceleration_share_is_too': 'The acceleration share is too large for the profile.',
  'plcprog.m.drive.row_is_skipped_every_figure': 'Row {n} is skipped: every figure must be a number above 0.',
  'plcprog.m.drive.move_not_valid': 'move not valid',
  'plcprog.m.drive.rms_torque_above_rated': 'rms torque {rms} above rated {ratedTorque}',
  'plcprog.m.drive.peak_torque_above': 'peak torque {peak} above {peakTorque}',
  'plcprog.m.drive.speed_rpm_above': 'speed {motorSpeedRpm} rpm above {maxSpeedRpm}',
  'plcprog.m.drive.inertia_ratio_above': 'inertia ratio {inertiaRatio} above {maxInertiaRatio}',
  // gcode
  'plcprog.m.gcode.could_not_read': 'could not read "{raw}".',
  'plcprog.m.gcode.the_word_has_no_number': 'the word {x} has no number.',
  'plcprog.m.gcode.g_is_not_supported': 'G{g} is not supported.',
  'plcprog.m.gcode.m_is_not_supported': 'M{m} is not supported.',
  'plcprog.m.gcode.f_needs_a_feed_above': 'F needs a feed above 0.',
  'plcprog.m.gcode.g4_needs_p_the_seconds': 'G4 needs P, the seconds to wait.',
  'plcprog.m.gcode.a_cutting_move_needs_a': 'a cutting move needs a feed (F) first.',
  'plcprog.m.gcode.an_arc_needs_a_feed': 'an arc needs a feed (F) first.',
  'plcprog.m.gcode.the_radius_does_not_reach': 'the radius {R} does not reach the end point.',
  'plcprog.m.gcode.an_arc_needs_i_and': 'an arc needs I and J, or R.',
  'plcprog.m.gcode.the_arc_does_not_end': 'the arc does not end on its circle (radius {r1} at the start, {r2} at the end).',
  // ladtext
  'plcprog.m.ladtext.expected_a_name_found': 'Expected a name, found {v}',
  'plcprog.m.ladtext.the_instance_is_used_twice': 'The instance {inst} is used twice in one rung',
  'plcprog.m.ladtext.unexpected_after_the_rung': 'Unexpected {k} after the rung',
  'plcprog.m.ladtext.rung_on_line': 'Rung on line {idx}: {message}',
  'plcprog.m.ladtext.expected_found': 'Expected {k}, found {found}',
  'plcprog.m.ladtext.expected_at_the_end': 'Expected {k} at the end of the line',
  'plcprog.m.ladtext.expected_a_name_end': 'Expected a name at the end of the line',
  // model
  'plcprog.m.model.global_variables': 'Global variables: {message}',
  'plcprog.m.model.global_variables_only_var_global': 'Global variables: only VAR_GLOBAL ... END_VAR blocks belong here',
  'plcprog.m.model.a_unit_needs_a_name': 'A unit needs a name made of letters, digits and underscores (found "{name}")',
  'plcprog.m.model.two_units_are_named': 'Two units are named {name}',
  'plcprog.m.model.task_names_the_program_which': 'Task {name} names the program {program}, which the project does not have',
  // netplan
  'plcprog.m.netplan.link_to_names_a_device': 'Link {a} to {b} names a device that is not in the list.',
  'plcprog.m.netplan.the_copper_link_to_is': 'The copper link {a} to {b} is {length} m: twisted pair reaches 100 m.',
  'plcprog.m.netplan.the_flow_names_a_device': 'The flow {name} names a device that is not in the list.',
  'plcprog.m.netplan.the_flow_needs_a_period': 'The flow {name} needs a period above 0 ms.',
  'plcprog.m.netplan.there_is_no_path_for': 'There is no path for the flow {name}.',
  'plcprog.m.netplan.the_flow_needs_us_to': 'The flow {name} needs {latencyUs} us to arrive but repeats every {everyMs} ms.',
  'plcprog.m.netplan.the_link_to_is_loaded': 'The link {a} to {b} is loaded {load} percent.',
  // scada
  'plcprog.m.scada.no_tag': 'No tag {name}.',
  'plcprog.m.scada.is_read_only': '{name} is read only.',
  'plcprog.m.scada.the_value_is_outside_to': 'The value {value} is outside {min} to {max}.',
  'plcprog.m.scada.the_controller_did_not_take': 'The controller did not take the value.',
  'plcprog.m.scada.no_such_screen': 'No such screen.',
  'plcprog.m.scada.unknown_request': 'Unknown request.',
  // sample (the example project, read when the example is made) and the soft target
  'plcprog.m.sample.project': 'Filling line',
  'plcprog.m.sample.screen_start': 'Start',
  'plcprog.m.sample.screen_stop': 'Stop',
  'plcprog.m.sample.screen_bottle': 'Bottle at filler',
  'plcprog.m.sample.screen_motor': 'Motor',
  'plcprog.m.sample.screen_valve': 'Valve',
  'plcprog.m.sample.screen_filled': 'Bottles filled',
  'plcprog.m.sample.screen_raise': 'Raise the lift',
  'plcprog.m.sample.screen_target': 'Lift target',
  'plcprog.m.sample.screen_height': 'Lift height',
  'plcprog.m.sample.group_switch': 'Hall lights, switch',
  'plcprog.m.sample.group_dim': 'Hall lights, dim value',
  'plcprog.m.sample.hall': 'Hall',
  'plcprog.m.sample.hall_lighting': 'Hall lighting',
  'plcprog.m.sample.hall_temperature': 'Hall temperature',
  'plcprog.m.sample.hall_lights': 'Hall lights',
  'plcprog.m.sample.device_button': 'Push button',
  'plcprog.m.sample.lighting_gateway': 'Lighting gateway',
  'plcprog.m.sample.device_sensor': 'Room sensor',
  'plcprog.m.sample.room_controller': 'Room controller',
  'plcprog.m.sample.device_driver1': 'Driver 1',
  'plcprog.m.sample.device_driver2': 'Driver 2',
  'plcprog.m.sample.device_presence': 'Presence sensor',
  'plcprog.m.sample.object_setpoint': 'Hall setpoint',
  'plcprog.m.soft.name': 'Soft PLC',
};

const FILL = /\{\{|\}\}|\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

/** The text for `key` with its fills: the page's language when its catalog has the key, else the English above. */
export function msg(key, fills = {}) {
  const i18n = globalThis.ccI18n;
  if (i18n && typeof i18n.has === 'function' && i18n.has(key)) return i18n.t(key, fills);
  let s = MESSAGES[key];
  if (s === undefined) return key;
  if (typeof s === 'object') s = s['=' + fills.n] ?? (Number(fills.n) === 1 ? s.one : s.other) ?? s.other;
  return s.replace(FILL, (m, k) => (m === '{{' ? '{' : m === '}}' ? '}' : fills[k] !== undefined && fills[k] !== null ? String(fills[k]) : m));
}
