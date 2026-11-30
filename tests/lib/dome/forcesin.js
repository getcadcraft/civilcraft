/* SPDX-License-Identifier: Apache-2.0 */
/**
 * forcesin.js — the inputs of the forces lane (0.12 DOME.7): how uneven the snow is, a creep coefficient, a tensile strength and the steel's stiffness.
 * Host-free. These are read from the raw input in design() and cleaned here, not in model.js: nothing in them is a code value.
 *   snowUneven  0 to 1: the share of the snow load moved from one side of the dome to the other (load = snow × (1 + share × cos θ) on plan). The person's own
 *               pattern, not a code's. 0 or empty = no uneven case.
 *   creep       the creep coefficient φ (≥ 0): long-term loads use the effective modulus E / (1 + φ). Empty = nothing is shown. There is no default.
 *   tensile     the concrete's tensile strength in MPa. Empty = nothing is shown. There is no default.
 *   steelModulus  the bars' elastic modulus in MPa. Empty = the starting figure 200,000 MPa, a textbook value for reinforcing steel and NOT from any standard.
 * 0.12 DOME.11 (forces-axi; the same names are used by lane fe3; listed in THERMAL_FIELDS, cleaned with the rest): temperature and shrinkage as INITIAL STRAINS, all typed, all empty = 0 = nothing shown.
 *   tempUniform   a uniform temperature change in degrees C (signed; + = warmer).
 *   tempGradient  the temperature difference through the thickness in degrees C, inside face minus outside face (signed; + = the inside is warmer).
 *   expansion     the coefficient of thermal expansion in 1/K. Empty (0) = the starting figure EXPANSION_START, a textbook value for concrete and NOT from any
 *                 standard; it is used only when a temperature is typed, and every table says it is the starting figure. `expansionFrom` = 'yours' | 'start'.
 *   shrinkage     a shrinkage strain (a positive number shortens the shell, e.g. 0.0003), the same in every direction.
 * windTable (a list of { angle, cp }, degrees round the dome from the windward point) is the person's own wind pressure table; windFitTol is how poor a fit of
 * harmonics 0 and 1 to it may be (the largest miss as a share of the table's own range) before it is refused. Both are read by patterns.js, not here.
 */
export const FORCE_FIELDS = ['snowUneven', 'creep', 'tensile', 'steelModulus'];   // an old test pins this list at four: the temperature fields have their own list
export const THERMAL_FIELDS = ['tempUniform', 'tempGradient', 'expansion', 'shrinkage'];
export const ALL_FORCE_FIELDS = [...FORCE_FIELDS, ...THERMAL_FIELDS];
export const STEEL_E_START = 200000;
/** Linear expansion of concrete, 1/K: 10e-6 is the round figure textbooks give (Neville, Properties of Concrete: 6 to 13e-6 depending on the aggregate). NOT from any standard. */
export const EXPANSION_START = 1e-5;
const LIMITS = { snowUneven: [0, 1], creep: [0, 10], tensile: [0, 20], steelModulus: [50000, 300000], tempUniform: [-150, 150], tempGradient: [-150, 150], expansion: [1e-6, 3e-5], shrinkage: [-0.005, 0.005] };

/** → { values: { snowUneven, creep, tensile, steelModulus (0 = not typed, except steelModulus: the starting figure), tempUniform, tempGradient, expansion (0 = not typed), shrinkage, expansionFrom },
 *   problems: [{ field, why: 'range', lo, hi }], steelFrom: 'yours' | 'start', expansionFrom: 'yours' | 'start' } */
export function cleanForceInput(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {}, values = {}, problems = [];
  for (const k of ALL_FORCE_FIELDS) {
    const v = src[k], [lo, hi] = LIMITS[k];
    if (v === undefined || v === null || v === '') { values[k] = k === 'steelModulus' ? STEEL_E_START : 0; continue; }
    const n = Number(v);
    if (!Number.isFinite(n) || n < lo || n > hi) { values[k] = k === 'steelModulus' ? STEEL_E_START : 0; problems.push({ field: k, why: 'range', lo, hi }); } else values[k] = n;
  }
  values.expansionFrom = values.expansion > 0 ? 'yours' : 'start';
  const typed = src.steelModulus !== undefined && src.steelModulus !== null && src.steelModulus !== '' && !problems.some((p) => p.field === 'steelModulus');
  return { values, problems, steelFrom: typed ? 'yours' : 'start', expansionFrom: values.expansionFrom };
}

/**
 * The initial strains of a design: a uniform strain e0 = α ΔT_u − shrinkage (the same along and round) and the free curvature of the gradient, κ0 = α ΔT_g / t
 * (1/mm, the same along and round; + stretches the inside face). → { on (anything typed), e0, g (= α ΔT_g: curvature is g / t), alpha, from, uniform, gradient, shrinkage }.
 * Source: the thermal strain of an isotropic body, ε = α ΔT, and for a linear temperature through a thickness the free curvature α ΔT / t (Timoshenko and
 * Woinowsky-Krieger, Theory of Plates and Shells, the plate with a temperature varying through its thickness). Without a temperature or shrinkage typed: off.
 */
export function initialStrains(d) {
  const u = Number(d.tempUniform) || 0, g = Number(d.tempGradient) || 0, sh = Number(d.shrinkage) || 0;
  const typed = Number(d.expansion) > 0, alpha = typed ? Number(d.expansion) : EXPANSION_START;
  const needAlpha = u !== 0 || g !== 0;
  return { on: needAlpha || sh !== 0, e0: alpha * u - sh, g: alpha * g, alpha, from: typed ? 'yours' : 'start', usesAlpha: needAlpha, uniform: u, gradient: g, shrinkage: sh };
}
