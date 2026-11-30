/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the English source of Block diagram (lib/sys)'s messages; the same keys are in the add-on's lang/en.json (docs/LANG.md, Shared libraries). */
/**
 * messages.js — every sentence Block diagram (lib/sys) says to a person (problems, errors, report text), keys `blockdiagram.m.*`.
 * The library runs in a page and in Node (tests, Studio runs), so it loads no language file of its own: msg() asks the page's
 * catalog through globalThis.ccI18n when it has the key, else it uses the English below. Fills are {name}; "{{" and "}}" are
 * literal braces. Imports nothing.
 */
export const MESSAGES = {
  // blocks
  'blockdiagram.m.blocks.unknown_block_type': 'unknown block type {type}',
  'blockdiagram.m.blocks.too_many_blocks': 'too many blocks',
  'blockdiagram.m.blocks.bad_or_repeated_block_id': 'bad or repeated block id {id}',
  'blockdiagram.m.blocks.connect_no_such_block': 'connect: no such block',
  'blockdiagram.m.blocks.connect_has_no_output': 'connect: {from} has no output',
  'blockdiagram.m.blocks.connect_has_no_input': 'connect: {to} has no input {port}',
  'blockdiagram.m.blocks.this_is_not_a_block': 'This is not a block diagram file.',
  'blockdiagram.m.blocks.this_diagram_was_saved_by': 'This diagram was saved by a newer version.',
  'blockdiagram.m.blocks.block_the_type_is_not': 'Block {id}: the type {type} is not known and was left out.',
  'blockdiagram.m.blocks.block_could_not_be_read': 'Block {id} could not be read and was left out.',
  'blockdiagram.m.blocks.a_wire_from_to_had': 'A wire from {from} to {to} had no block at one end and was left out.',
  'blockdiagram.m.blocks.the_upper_limit_is_below': '{id}: the upper limit is below the lower limit.',
  'blockdiagram.m.blocks.the_numerator_has_a_higher': '{id}: the numerator has a higher degree than the denominator, which cannot be simulated.',
  'blockdiagram.m.blocks.the_denominator_is_zero': '{id}: the denominator is zero.',
  'blockdiagram.m.blocks.the_numerator_has_a_higher_2': '{id}: the numerator has a higher degree than the denominator, so the output would need a future input.',
  'blockdiagram.m.blocks.the_block_type_is_not': '{id}: the block type {type} is not known.',
  'blockdiagram.m.blocks.input_is_not_connected': '{id}: input {i} is not connected.',
  'blockdiagram.m.blocks.the_diagram_has_no_blocks': 'The diagram has no blocks.',
  'blockdiagram.m.blocks.and_have_the_same_name': '{id} and {names} have the same name, {name}.',
  'blockdiagram.m.blocks.the_blocks_read_each_other': 'The blocks {left} read each other at once (an algebraic loop), which is not solved. Put a block with memory in the loop: an integrator, a transfer function with a lower numerator degree, or a unit delay.',
  'blockdiagram.m.blocks.the_end_time_and_the': 'The end time and the step must be more than zero.',
  'blockdiagram.m.blocks.that_is_steps_the_most': 'That is {nSteps} steps; the most is {points}. Use a larger step or a shorter end time.',
  'blockdiagram.m.blocks.its_sample_time_s_is': '{id}: its sample time {Ts} s is not a whole multiple of the step {dt} s.',
  'blockdiagram.m.blocks.value_not_number': '{id}: the value of {name} is not a number.',
  'blockdiagram.m.blocks.value_zero': '{id}: the value of {name} must be more than zero.',
  'blockdiagram.m.blocks.value_small': '{id}: the value of {name} is too small.',
  'blockdiagram.m.blocks.value_list': '{id}: the value of {name} must be numbers separated by commas.',
  'blockdiagram.m.blocks.value_coef': '{id}: the value of {name} has too many coefficients.',
  'blockdiagram.m.blocks.value_signs': '{id}: the value of {name} must be made of + and - only.',
  'blockdiagram.m.blocks.value_ops': '{id}: the value of {name} must be made of * and / only.',
  'blockdiagram.m.blocks.value_choice': '{id}: the value of {name} is not one of the choices.',
  'blockdiagram.m.blocks.value_name': '{id}: the value of {name} must be a plain name (letters, digits, _).',
  // cgen
  'blockdiagram.m.cgen.not_a_finite_number': 'not a finite number',
  'blockdiagram.m.cgen.c_code_is_made_from': 'C code is made from discrete diagrams only. These blocks are continuous: {cont}. Replace them with their discrete forms (the Control design section converts a transfer function).',
  'blockdiagram.m.cgen.the_discrete_blocks_have_different': 'The discrete blocks have {length} different sample times ({rates} s). The C code runs at one sample time.',
  'blockdiagram.m.cgen.the_diagram_has_no_outport': 'The diagram has no outport and no scope, so the code would have nothing to give back.',
  'blockdiagram.m.cgen.the_block_type_has_no': '{id}: the block type {type} has no C form.',
  // control
  'blockdiagram.m.control.tf_the_denominator_is_zero': 'tf: the denominator is zero or a coefficient is not a number',
  'blockdiagram.m.control.tf_the_two_systems_have': 'tf: the two systems have different sample times',
  'blockdiagram.m.control.tf_a_loop_with_a': 'tf: a loop with a delay has no rational closed form',
  'blockdiagram.m.control.tf2ss_the_numerator_has_a': 'tf2ss: the numerator has a higher degree than the denominator',
  'blockdiagram.m.control.c2d_the_system_is_already': 'c2d: the system is already discrete',
  'blockdiagram.m.control.c2d_a_delay_is_not': 'c2d: a delay is not converted',
  'blockdiagram.m.control.stepresponse_the_numerator_has_a': 'stepResponse: the numerator has a higher degree than the denominator',
  // fixedpoint
  'blockdiagram.m.fixed.the_signal_word_is_8': 'The signal word is 8, 16 or 32 bits.',
  'blockdiagram.m.fixed.the_block_type_has_no': '{id}: the block type {type} has no fixed-point form.',
  'blockdiagram.m.fixed.the_discrete_blocks_have_more': 'The discrete blocks have more than one sample time; the fixed-point code runs at one.',
  'blockdiagram.m.fixed.give_a_range_for_an': 'Give a range for: {needRange}. An input has no range of its own, and an integrator or a filter that is not stable can grow without limit.',
  'blockdiagram.m.fixed.the_range_to_does_not': '{id}: the range {v} to {v2} does not fit a {W}-bit word with any fraction bits. Use a wider word or a smaller range.',
  'blockdiagram.m.fixed.the_products_and_their_sum': '{id}: the products and their sum would not fit 64 bits.',
  'blockdiagram.m.fixed.ranges_given_by_you_are': 'Ranges given by you are taken as true; they are not checked here. A value outside its format saturates.',
  'blockdiagram.m.fixed.some_blocks_have_no_format': 'Some blocks have no format. Run the format step first.',
  'blockdiagram.m.fixed.the_diagram_has_no_outport': 'The diagram has no outport and no scope, so the code would have nothing to give back.',
  // model
  'blockdiagram.m.model.unknown_element_type': '{id}: unknown element type {type}',
  'blockdiagram.m.model.id_used_twice': '{id}: id used twice',
  'blockdiagram.m.model.node_is_but_this_element': '{id}: node {key} is {nodeDom} but this element is {dom}',
  'blockdiagram.m.model.resistive_needs_a_domain': '{id}: resistive needs a domain',
  'blockdiagram.m.model.resistive_needs_f_v_t': '{id}: resistive needs f(v, t)',
  'blockdiagram.m.model.needs_domain1_and_domain2': '{id}: {type} needs domain1 and domain2',
  'blockdiagram.m.model.needs_a_non_zero': '{id}: {type} needs a non-zero {kind}',
  'blockdiagram.m.model.must_be_a_positive_number': '{id}: {p} must be a positive number',
  'blockdiagram.m.model.both_ends_are_ground': '{id}: both ends are ground',
  'blockdiagram.m.model.both_ends_are_the_same': '{id}: both ends are the same node',
  // modelica
  'blockdiagram.m.modelica.unexpected_end_of_expression': 'unexpected end of expression',
  'blockdiagram.m.modelica.unknown_name': 'unknown name {t}',
  'blockdiagram.m.modelica.algorithm_sections_extends_when_and': 'algorithm sections, extends, when and if are not part of the supported subset.',
  'blockdiagram.m.modelica.parameter': 'parameter {mm}: {message}',
  'blockdiagram.m.modelica.cannot_read_the_declaration': 'Cannot read the declaration "{raw}".',
  'blockdiagram.m.modelica.the_class_is_not_in': '{cname}: the class {cls} is not in the supported subset.',
  'blockdiagram.m.modelica.start': '{cname}.{sm}(start): {message}',
  'blockdiagram.m.modelica.cannot_read_the_modifier': '{cname}: cannot read the modifier "{part}".',
  'blockdiagram.m.modelica.has_no_parameter_in_this': '{cname}: {cls} has no parameter {em} in this subset.',
  'blockdiagram.m.modelica.only_connect_a_b_equations': 'Only connect(a, b) equations are supported; found "{e}".',
  'blockdiagram.m.modelica.the_electrical_part_has_no': 'The electrical part has no Ground component, so its potentials are undetermined.',
  // solve
  'blockdiagram.m.solve.the_operating_point_did_not': 'The operating point did not converge.',
  'blockdiagram.m.solve.tend_must_be_positive': 'tEnd must be positive.',
  'blockdiagram.m.solve.no_node': 'no node {name}',
  'blockdiagram.m.solve.nothing_ties_nodes': 'Nothing ties {list} and {n} more nodes to ground, so its value is undetermined. Connect it to `gnd` through an element.',
  'blockdiagram.m.solve.nothing_ties_node': 'Nothing ties node {list} to ground, so its value is undetermined. Connect it to `gnd` through an element.',
  'blockdiagram.m.solve.singular': 'The equations are singular: a loop of voltage-like sources, a cut set of flow-like sources, or an inductive loop with no resistance can make them so.',
  'blockdiagram.m.solve.singular_operating_point': 'The equations are singular at the operating point: a loop of voltage-like sources, a cut set of flow-like sources, or an inductive loop with no resistance can make them so.',
  'blockdiagram.m.solve.singular_at_time': 'The equations are singular at t = {t} s: a loop of voltage-like sources, a cut set of flow-like sources, or an inductive loop with no resistance can make them so.',
  'blockdiagram.m.solve.newton_failed': 'Newton did not converge at t = {t} s.',
  'blockdiagram.m.solve.newton_failed_step': 'Newton did not converge at t = {t} s. Try a smaller step or check for a nonlinear element with no operating point.',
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
