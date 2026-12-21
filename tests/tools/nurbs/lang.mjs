#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * lang.mjs — the words cc-nurbs (lib/nurbs, 0.8 SU.747b, session `nurbs`) needs in an app that mounts it: its error codes
 * (nurbs.err.*), command names (nurbs.cmd.*), Problems lines (nurbs.prob.*, nurbs.fix.*) and the Surfaces panel's headings
 * (nurbs.panel.*). The library itself speaks only codes and keys. Each app's OWNER runs this for their app (rule 31: always
 * named, never all apps at once); it writes that app's dev/lang/en.json and es-MX.json (draft) line by line — a key's line is
 * replaced, a new key goes before the closing brace, nothing else moves — and the @context line when the file has one.
 *
 *   node tools/nurbs/lang.mjs <modelcraft|partcraft|supercadcraft> [--check]
 *   node tools/nurbs/lang.mjs --list            (print the keys, write nothing)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// key: [English, context, es-MX draft]
export const NURBS_KEYS = {
  'nurbs.err.not_curve': ['That is not a curve.', 'A NURBS curve could not be read.', 'Eso no es una curva.'],
  'nurbs.cmd.move_poles': ['Move control points', 'Surfaces: the command and the name of its undo step.', 'Mover puntos de control'],
  'nurbs.err.pole_none': ['Pick a control point first.', 'Move control points with nothing picked.', 'Primero elija un punto de control.'],
  'nurbs.err.pole_bad': ['That control point or direction is not there.', 'Move control points: bad index or direction.', 'Ese punto de control o esa dirección no existe.'],
  'nurbs.err.pole_value': ['The distance must be a number of at most 1,000,000 mm.', 'Move control points: bad distance.', 'La distancia debe ser un número de 1 000 000 mm como máximo.'],
  'nurbs.err.pole_dir': ['The net has no {dir} direction at that point. Choose another direction.', 'Move control points at a collapsed row. {dir} = U, V or N.', 'La red no tiene dirección {dir} en ese punto. Elija otra dirección.'],
  'nurbs.err.pole_solid': ['“{id}” is a face of the solid “{solid}”: ungroup it first.', 'Move control points refused on a face of a solid.', '«{id}» es una cara del sólido «{solid}»: desagrúpelo primero.'],
  'nurbs.err.not_surface': ['That is not a surface.', 'A NURBS surface could not be read.', 'Eso no es una superficie.'],
  'nurbs.err.degree': ['The degree must be a whole number from 1 to {max}.', 'Curve or surface degree out of range.', 'El grado debe ser un número entero de 1 a {max}.'],
  'nurbs.err.cv_count': ['At least {min} control points are needed.', 'Too few control points for the degree.', 'Se necesitan al menos {min} puntos de control.'],
  'nurbs.err.cv_grid': ['The control points do not form a full grid.', 'A surface net with rows of different lengths.', 'Los puntos de control no forman una cuadrícula completa.'],
  'nurbs.err.cv_value': ['A control point is not a number.', 'A control point with a missing or non-numeric coordinate.', 'Un punto de control no es un número.'],
  'nurbs.err.weights': ['Every weight must be a number above zero, one per control point.', 'Rational weights missing, zero or negative.', 'Cada peso debe ser un número mayor que cero, uno por punto de control.'],
  'nurbs.err.too_many': ['More than {max} control points: too many to open here.', 'Size limit.', 'Más de {max} puntos de control: demasiados para abrirlos aquí.'],
  'nurbs.err.too_big': ['The file is too big to open here.', 'File size limit.', 'El archivo es demasiado grande para abrirlo aquí.'],
  'nurbs.err.knots_count': ['The knot vector has the wrong number of values for this degree and these control points.', 'Knots ≠ control points + degree + 1.', 'El vector de nudos tiene un número de valores incorrecto para este grado y estos puntos de control.'],
  'nurbs.err.knots_order': ['The knots must never decrease.', 'Knot vector out of order.', 'Los nudos nunca deben disminuir.'],
  'nurbs.err.knots_clamp': ['The curve must start and end on its end control points (the end knots repeated degree + 1 times).', 'Unclamped knot vector.', 'La curva debe empezar y terminar en sus puntos de control extremos (los nudos extremos repetidos grado + 1 veces).'],
  'nurbs.err.knots_mult': ['An inner knot is repeated more times than the degree.', 'Interior knot multiplicity above the degree.', 'Un nudo interior se repite más veces que el grado.'],
  'nurbs.err.knots_value': ['A knot is not a number, or the knots do not span any length.', 'Bad knot value.', 'Un nudo no es un número, o los nudos no abarcan ninguna longitud.'],
  'nurbs.err.knot_outside': ['That position is not inside the curve.', 'Knot insertion/split outside the domain.', 'Esa posición no está dentro de la curva.'],
  'nurbs.err.knot_mult': ['A knot cannot be repeated more times than the degree.', 'Knot insertion would exceed the degree.', 'Un nudo no puede repetirse más veces que el grado.'],
  'nurbs.err.formula_char': ['The formula has a character that is not allowed: {text} (position {at}).', 'Formula curve.', 'La fórmula tiene un carácter no permitido: {text} (posición {at}).'],
  'nurbs.err.formula_empty': ['A formula box is empty.', 'Formula curve.', 'Un cuadro de fórmula está vacío.'],
  'nurbs.err.formula_long': ['A formula is longer than {max} characters.', 'Formula curve.', 'Una fórmula tiene más de {max} caracteres.'],
  'nurbs.err.formula_syntax': ['The formula cannot be read at position {at}.', 'Formula curve.', 'No se puede leer la fórmula en la posición {at}.'],
  'nurbs.err.formula_deep': ['The formula is nested deeper than {max} levels.', 'Formula curve.', 'La fórmula tiene más de {max} niveles de anidación.'],
  'nurbs.err.formula_func': ['{text} is not a function that can be used here (position {at}).', 'Formula curve.', '{text} no es una función que se pueda usar aquí (posición {at}).'],
  'nurbs.err.formula_args': ['{text} takes {n} value(s) (position {at}).', 'Formula curve.', '{text} recibe {n} valor(es) (posición {at}).'],
  'nurbs.err.formula_name': ['{text} is not known (position {at}): use t, pi, e or a named number.', 'Formula curve.', '{text} no se conoce (posición {at}): use t, pi, e o un número con nombre.'],
  'nurbs.err.formula_names': ['The named numbers need the form name = value (letters, digits and _; not t, pi, e or a function name): {text}.', 'Formula curve.', 'Los números con nombre deben tener la forma nombre = valor (letras, dígitos y _; no t, pi, e ni nombre de función): {text}.'],
  'nurbs.err.formula_tol_range': ['The tolerance must be from 0.000001 to 1000 mm.', 'Formula curve.', 'La tolerancia debe estar entre 0.000001 y 1000 mm.'],
  'nurbs.err.formula_range': ['The range of t must run upward: from {t0} to {t1} is not a range.', 'Formula curve.', 'El intervalo de t debe ir hacia arriba: de {t0} a {t1} no es un intervalo.'],
  'nurbs.err.formula_nonfinite': ['The formulas give no finite value near t = {t}: there is a gap (a division by zero, a root of a negative number or a huge value). Change the range to leave it out.', 'Formula curve.', 'Las fórmulas no dan un valor finito cerca de t = {t}: hay un hueco (división entre cero, raíz de un negativo o un valor enorme). Cambie el intervalo para dejarlo fuera.'],
  'nurbs.err.formula_jump': ['The curve jumps near t = {t}: it cannot be drawn as one curve. Split the range there.', 'Formula curve.', 'La curva da un salto cerca de t = {t}: no se puede dibujar como una sola curva. Divida el intervalo ahí.'],
  'nurbs.err.formula_fit': ['The curve could not be fitted within {tol} mm (the best was {error} mm). Use a shorter range or a larger tolerance.', 'Formula curve.', 'No se pudo ajustar la curva a {tol} mm (lo mejor fue {error} mm). Use un intervalo más corto o una tolerancia mayor.'],
  'nurbs.cmd.curve_formula': ['Curve from formulas', 'Command.', 'Curva desde fórmulas'],
  'nurbs.err.reduce': ['The degree cannot be lowered without moving the curve more than {tol} mm.', 'Degree reduction refused.', 'No se puede bajar el grado sin mover la curva más de {tol} mm.'],
  'nurbs.err.arc': ['An arc needs an angle.', 'Zero-angle arc.', 'Un arco necesita un ángulo.'],
  'nurbs.err.axis': ['The axis has no direction.', 'Revolve axis of zero length.', 'El eje no tiene dirección.'],
  'nurbs.err.on_axis': ['The whole profile lies on the axis: there is nothing to turn.', 'Revolve profile on the axis.', 'Todo el perfil está sobre el eje: no hay nada que girar.'],
  'nurbs.err.join_gap': ['Curve {index} does not touch the one before it.', 'Join: a gap between curves.', 'La curva {index} no toca la anterior.'],
  'nurbs.err.fit_singular': ['Those points cannot be fitted (some lie on top of each other).', 'Interpolation/approximation system singular.', 'Esos puntos no se pueden ajustar (algunos están uno encima de otro).'],
  'nurbs.err.sections': ['A loft needs at least {min} curves.', 'Too few loft sections.', 'Una solevación necesita al menos {min} curvas.'],
  'nurbs.err.loft_end_flat': ['Square to the section needs a flat section: this curve is not flat. Pick Along a direction instead.', 'Loft end condition on a curve that is not planar.', 'Perpendicular a la sección necesita una sección plana: esta curva no es plana. Elija En una dirección.'],
  'nurbs.err.loft_end_edge': ['That curve does not lie on the chosen edge of the surface, so the loft cannot run tangent to it. Use the edge as the first curve.', 'Tangent loft end where the section is not on the edge.', 'Esa curva no está sobre el borde elegido de la superficie, así que la solevación no puede ser tangente. Use el borde como primera curva.'],
  'nurbs.err.loft_end_kind': ['That is not a way to leave the end of a loft.', 'Unknown end condition.', 'Esa no es una forma de salir del extremo de una solevación.'],
  'nurbs.err.loft_end_strength': ['Strength must be zero or more.', 'Negative end strength.', 'La intensidad debe ser cero o mayor.'],
  'nurbs.err.loft_end_dir': ['Type a direction that is not zero, for example 0, 0, 1.', 'Zero end direction.', 'Escriba una dirección distinta de cero, por ejemplo 0, 0, 1.'],
  'nurbs.err.loft_end_need': ['Pick the surface edge this end should meet.', 'Tangent end without an edge.', 'Elija el borde de superficie con el que debe encontrarse este extremo.'],
  'nurbs.err.sections_order': ['Two loft curves are in the same place.', 'Loft sections with equal parameters.', 'Dos curvas de la solevación están en el mismo lugar.'],
  'nurbs.err.rails_meet': ['The two rails meet: the profile would shrink to nothing.', 'Two-rail sweep: rails touch.', 'Los dos rieles se tocan: el perfil se reduciría a nada.'],
  'nurbs.err.profile_off_rails': ['The profile\'s ends must start on the two rails.', 'Two-rail sweep: profile ends not on the rails.', 'Los extremos del perfil deben empezar sobre los dos rieles.'],
  'nurbs.err.network_size': ['A network needs at least two curves each way.', 'Network surface: too few curves.', 'Una red necesita al menos dos curvas en cada dirección.'],
  'nurbs.err.network_gap': ['The network\'s curves do not meet (gap {gap} mm).', 'Network surface: profiles and guides do not cross.', 'Las curvas de la red no se cruzan (separación {gap} mm).'],
  'nurbs.err.corners': ['The four curves do not meet at their corners (gap {gap} mm).', 'Coons patch: corners apart.', 'Las cuatro curvas no se unen en sus esquinas (separación {gap} mm).'],
  'nurbs.err.blend_ends': ['The two ends are in the same place: there is nothing to blend.', 'Blend between touching ends.', 'Los dos extremos están en el mismo lugar: no hay nada que fusionar.'],
  'nurbs.err.continuity': ['Choose G0, G1 or G2.', 'Unknown continuity level.', 'Elija G0, G1 o G2.'],
  'nurbs.err.edge': ['That is not an edge of the surface.', 'Unknown edge name.', 'Ese no es un borde de la superficie.'],
  'nurbs.err.dir': ['Choose the u or v direction.', 'Unknown surface direction.', 'Elija la dirección u o v.'],
  'nurbs.err.length': ['The length must be above zero.', 'Extend length not positive.', 'La longitud debe ser mayor que cero.'],
  'nurbs.err.need': ['Pick {n} {kind} first.', 'A command is missing its picks.', 'Elija primero {n} {kind}.'],
  'nurbs.err.no_item': ['That curve or surface is not in the model.', 'A command names a missing item.', 'Esa curva o superficie no está en el modelo.'],
  'nurbs.err.no_command': ['Unknown surface command.', 'Command id not known.', 'Comando de superficie desconocido.'],
  'nurbs.err.not_doc': ['That is not a CadCraft NURBS file.', 'Patch set JSON not recognised.', 'Ese no es un archivo NURBS de CadCraft.'],
  'nurbs.err.doc_version': ['The NURBS file has no valid version.', 'Patch set version missing.', 'El archivo NURBS no tiene una versión válida.'],
  'nurbs.err.doc_newer': ['This NURBS file was saved by a newer version (format {version}); update to open it.', 'Patch set from a newer release.', 'Este archivo NURBS se guardó con una versión más nueva (formato {version}); actualice para abrirlo.'],
  'nurbs.err.item': ['Item {index} in the NURBS file cannot be read.', 'A patch set item is broken.', 'No se puede leer el elemento {index} del archivo NURBS.'],
  'nurbs.err.step_not': ['That is not a STEP file.', 'STEP read failed.', 'Ese no es un archivo STEP.'],
  'nurbs.err.step_syntax': ['The STEP file is damaged.', 'STEP syntax error.', 'El archivo STEP está dañado.'],
  'nurbs.err.step_number': ['A number cannot be written to STEP.', 'Non-finite number on STEP export.', 'Un número no se puede escribir en STEP.'],
  'nurbs.err.step_point': ['A point in the STEP file cannot be read.', 'Broken CARTESIAN_POINT.', 'No se puede leer un punto del archivo STEP.'],
  'nurbs.err.step_empty': ['The STEP file holds no B-spline curve or surface.', 'STEP file with no B-spline geometry.', 'El archivo STEP no contiene ninguna curva ni superficie B-spline.'],
  'nurbs.err.iges_not': ['That is not an IGES file.', 'IGES read failed.', 'Ese no es un archivo IGES.'],
  'nurbs.err.iges_number': ['A number in the IGES file cannot be read.', 'Bad IGES number.', 'No se puede leer un número del archivo IGES.'],
  'nurbs.err.iges_pointer': ['The IGES file points past its own end.', 'Bad directory entry pointer.', 'El archivo IGES apunta más allá de su propio final.'],
  'nurbs.err.iges_entity': ['A B-spline entity in the IGES file is damaged.', 'Broken entity 126/128.', 'Una entidad B-spline del archivo IGES está dañada.'],
  'nurbs.err.iges_empty': ['The IGES file holds no B-spline curve (126) or surface (128).', 'IGES with nothing to read.', 'El archivo IGES no contiene ninguna curva (126) ni superficie (128) B-spline.'],
  'nurbs.cmd.curve_points': ['Curve through points', 'Command.', 'Curva por puntos'],
  'nurbs.cmd.curve_cvs': ['Curve by control points', 'Command.', 'Curva por puntos de control'],
  'nurbs.cmd.trim_curve': ['Trim by a curve', 'Command: cut a surface along a closed curve lying on it.', 'Recortar con una curva'],
  'nurbs.cmd.trim_rect': ['Trim to a rectangle', 'Command: keep (or cut out) a rectangle of the surface.', 'Recortar a un rectángulo'],
  'nurbs.cmd.trim_circle': ['Trim with a circle', 'Command: cut a round hole in a surface, or keep a round part.', 'Recortar con un círculo'],
  'nurbs.cmd.isocurve': ['Isocurve', 'Command: keep the curve of a surface at a typed place as a curve of its own.', 'Isocurva'],
  'nurbs.err.iso_at': ['Where must be a number from 0 to 1.', 'Isocurve place outside 0 to 1.', 'Dónde debe ser un número de 0 a 1.'],
  'nurbs.err.iso_count': ['How many must be a whole number from 1 to 64.', 'Isocurve count not 1 to 64.', 'Cuántas debe ser un número entero de 1 a 64.'],
  'nurbs.err.iso_dir': ['Direction must be along u, along v or both.', 'Isocurve direction unknown.', 'La dirección debe ser a lo largo de u, de v o ambas.'],
  // MW.259: curves from edges and borders, Rebuild curve to a tolerance
  'nurbs.cmd.curve_edges': ['Curve from edges', 'Command.', 'Curvas desde aristas'],
  'nurbs.err.edges_none': ['There is no edge or border to copy: pick edges or faces of the part, or a surface with a border.', 'Curve from edges with nothing to copy.', 'No hay arista ni borde que copiar: elija aristas o caras de la pieza, o una superficie con borde.'],
  'nurbs.err.rebuild_tol': ['No curve with fewer than {was} control points stays within {tol} mm: the curve is unchanged.', 'Rebuild curve to a tolerance found nothing smaller.', 'Ninguna curva con menos de {was} puntos de control se mantiene a menos de {tol} mm: la curva no cambia.'],
  // MW.1035: Rebuild surface by spans or control points, kept only within a tolerance
  'nurbs.err.rebuild_surface_tol': ['Not rebuilt: the nearest surface of that size is {mm} mm away, more than the {tol} mm allowed. The surface is unchanged.', 'Rebuild surface refused: the measured distance is over the tolerance typed. {mm} is rounded up.', 'No se reconstruyó: la superficie más cercana de ese tamaño está a {mm} mm, más de los {tol} mm permitidos. La superficie no cambia.'],
  'nurbs.err.rebuild_surface_points': ['Control points must be at least the degree plus 1 in each direction (here at least {min}).', 'Rebuild surface: too few control points for the degree.', 'Los puntos de control deben ser al menos el grado más 1 en cada dirección (aquí al menos {min}).'],
  'nurbs.err.rebuild_surface_trim': ['This surface is trimmed and its parameters do not run from 0 to 1, so a rebuild would move the trim. It is not rebuilt.', 'Rebuild surface refuses a trimmed surface whose parameter range is not 0 to 1.', 'Esta superficie está recortada y sus parámetros no van de 0 a 1, así que reconstruirla movería el recorte. No se reconstruye.'],
  'nurbs.err.rebuild_surface_tolerance': ['Fewest within a tolerance needs a tolerance above 0 mm.', 'Rebuild surface: the tolerance box is empty or not positive.', 'Con la menor cantidad dentro de una tolerancia hace falta una tolerancia mayor que 0 mm.'],
  'nurbs.err.rebuild_surface_size': ['The size must be a whole number of 1 or more in each direction.', 'Rebuild surface: size box not a whole number.', 'El tamaño debe ser un número entero de 1 o más en cada dirección.'],
  'nurbs.err.rebuild_surface_opt': ['Choose Control points or Spans, and By count or Fewest within a tolerance.', 'Rebuild surface: an option value is not one of the choices.', 'Elija Puntos de control o Tramos, y Por cantidad o La menor cantidad dentro de una tolerancia.'],
  // MW.409: Project and Pull a curve onto a surface
  'nurbs.cmd.curve_project': ['Project curve onto surface', 'Command: put a curve onto a surface along a direction and keep it as a curve.', 'Proyectar curva sobre superficie'],
  'nurbs.cmd.curve_pull': ['Pull curve onto surface', 'Command: put a curve onto a surface by the nearest point and keep it as a curve.', 'Llevar curva a la superficie'],
  'nurbs.err.project_miss': ['The curve does not reach the surface along that direction: nothing was added.', 'Project or Pull found no hit.', 'La curva no llega a la superficie en esa dirección: no se agregó nada.'],
  'nurbs.err.project_silhouette': ['The direction runs along the surface where the curve meets it: nothing was added. Try another direction.', 'Project found only places where the direction is tangent to the surface.', 'La dirección corre a lo largo de la superficie donde la curva la encuentra: no se agregó nada. Pruebe otra dirección.'],
  'nurbs.err.project_dir': ['The direction needs three numbers that are not all zero.', 'Project direction invalid.', 'La dirección necesita tres números que no sean todos cero.'],
  'nurbs.err.project_view': ['This view gives no direction to project along: type one.', 'Project along the view: the host gave none.', 'Esta vista no da una dirección para proyectar: escriba una.'],
  'nurbs.cmd.reverse_normal': ['Reverse normal', 'Command: turn the surface over, so its front side becomes its back.', 'Invertir normal'],
  'nurbs.cmd.fair_surface': ['Fair surface', 'Command: smooth a surface within a tolerance and report how far it moved and how rough it was before and after.', 'Suavizar superficie'],
  'nurbs.err.fair_tol': ['The tolerance must be more than zero.', 'Fair surface: bad tolerance.', 'La tolerancia debe ser mayor que cero.'],
  'nurbs.err.fair_passes': ['The number of passes must be a whole number from 1 to 500.', 'Fair surface: bad pass count.', 'El número de pasadas debe ser un entero de 1 a 500.'],
  'nurbs.err.fair_small': ['The surface has no inner control points to smooth (it needs at least 3 by 3).', 'Fair surface on a net that is too small.', 'La superficie no tiene puntos de control interiores que suavizar (necesita al menos 3 por 3).'],
  'nurbs.err.fair_solid': ['Surface {id} is a face of {solid}: its edges must keep meeting the other faces, so it is not faired.', 'Fair surface refused on a face of a solid.', 'La superficie {id} es una cara de {solid}: sus bordes deben seguir encontrando las otras caras, así que no se suaviza.'],
  'nurbs.err.reverse_solid': ['Surface {id} is a face of {solid}: a face of a solid keeps pointing out of it, so it is not turned over.', 'Reverse normal on a face of a solid.', 'La superficie {id} es una cara de {solid}: una cara de un sólido sigue apuntando hacia afuera, así que no se invierte.'],
  // 0.13 MW.41: a flat face from closed flat curves
  'nurbs.cmd.planar': ['Flat surface', 'Command: one flat face from the picked closed flat curves; curves inside another curve become holes.', 'Superficie plana'],
  'nurbs.err.planar_open': ['Curve {name} is not closed (its ends are {gap} mm apart): a flat surface needs closed curves.', 'Flat surface from an open curve.', 'La curva {name} no está cerrada (sus extremos están a {gap} mm): una superficie plana necesita curvas cerradas.'],
  'nurbs.err.planar_off': ['The curves are not flat: curve {name} is {mm} mm off the best plane (the limit is {tol} mm).', 'Flat surface from curves that do not lie in one plane.', 'Las curvas no son planas: la curva {name} está a {mm} mm del mejor plano (el límite es {tol} mm).'],
  'nurbs.err.planar_cross': ['Curve {name} crosses curve {other}: curves for a flat surface must not cross (or touch) themselves or each other.', 'Flat surface from curves that cross.', 'La curva {name} cruza la curva {other}: las curvas de una superficie plana no deben cruzarse ni tocarse.'],
  'nurbs.err.planar_degenerate': ['The curves enclose no area (they are a line or a point).', 'Flat surface from curves with no area.', 'Las curvas no encierran área (son una línea o un punto).'],
  // 0.14 MW.285: Unroll (a developable surface flat at true size) and Wrap back
  'nurbs.cmd.unroll': ['Unroll flat', 'Command: lay a cylinder, cone or ruled surface flat at true size, with fold lines.', 'Desenrollar plano'],
  'nurbs.cmd.wrap_back': ['Wrap back', 'Command: carry curves drawn on the unrolled flat piece back onto the surface.', 'Envolver de vuelta'],
  'nurbs.err.unroll_not_developable': ['This surface is curved both ways: it cannot lie flat without stretching, by up to {pct} % of an edge length here. Choose the approximate option to flatten it anyway.', 'Unroll refused: the surface is doubly curved.', 'Esta superficie está curvada en ambos sentidos: no puede quedar plana sin estirarse, hasta un {pct} % de la longitud de una arista aquí. Elija la opción aproximada para aplanarla de todos modos.'],
  'nurbs.err.unroll_no_converge': ['The approximate flattening did not settle (it would still stretch by {pct} %): this surface is too curved to flatten.', 'Approximate flattening refused.', 'El aplanado aproximado no se estabilizó (aún se estiraría un {pct} %): esta superficie está demasiado curvada para aplanarla.'],
  'nurbs.err.unroll_option': ['The option {name} must be a number from 0 up.', 'Unroll option out of range.', 'La opción {name} debe ser un número desde 0.'],
  'nurbs.err.net_empty': ['There is no body to unfold. Make or select one first.', 'Unfold body with nothing to unfold.', 'No hay ningún cuerpo que desplegar. Cree o seleccione uno primero.'],
  'nurbs.err.net_big': ['This body has {n} triangles; unfolding takes at most {max}. Reduce the mesh first.', 'Unfold body refused on a very large mesh.', 'Este cuerpo tiene {n} triángulos; el despliegue admite {max} como máximo. Reduzca primero la malla.'],
  'nurbs.err.wrap_outside': ['A point of the curve at {at} lies outside the flat piece: draw it inside the outline.', 'Wrap back: a curve leaves the flat piece.', 'Un punto de la curva en {at} queda fuera de la pieza plana: dibújela dentro del contorno.'],
  'nurbs.cmd.net': ['Control net', 'Command: list the control points of a surface as a table.', 'Red de control'],
  'nurbs.cmd.net_check': ['Check control net', 'Command: look for doubled control points, kinks and spare knots.', 'Revisar red de control'],
  'nurbs.cmd.remove_spare_knots': ['Remove spare knots', 'Command: take out the knots that change the surface by less than the tolerance.', 'Quitar nudos sobrantes'],
  'nurbs.err.net_option': ['The tolerance must be above zero and the kink factor above 1.', 'Control net check option out of range.', 'La tolerancia debe ser mayor que cero y el factor de pliegue mayor que 1.'],
  'nurbs.cmd.untrim': ['Remove the trim', 'Command: show the whole surface again.', 'Quitar el recorte'],
  'nurbs.err.trim_loop': ['That trim outline cannot be used (it needs at least three points and some area).', 'A trim loop is too short, flat or not numbers.', 'Ese contorno de recorte no se puede usar (necesita al menos tres puntos y algo de área).'],
  'nurbs.err.trim_open': ['That curve is not closed: a trim needs a closed curve.', 'Trim by an open curve.', 'Esa curva no está cerrada: un recorte necesita una curva cerrada.'],
  'nurbs.err.trim_off': ['That curve does not lie on the surface (it is {mm} mm away).', 'Trim by a curve that is not on the surface.', 'Esa curva no está sobre la superficie (está a {mm} mm).'],
  'nurbs.err.trim_self': ['The trim outline crosses itself or another outline.', 'Trim loops cross.', 'El contorno de recorte se cruza consigo mismo o con otro.'],
  'nurbs.err.trim_outside': ['A hole must lie inside the kept part.', 'Hole outside the outer loop.', 'Un agujero debe quedar dentro de la parte conservada.'],
  // 0.9 DC.54 (session nurbs-09): IGES trimmed faces, solids bounded by surfaces, and Booleans on them
  'nurbs.cmd.solid_box': ['Box solid', 'Command: a box whose six faces are flat surfaces.', 'Sólido caja'],
  'nurbs.cmd.solid_cylinder': ['Cylinder solid', 'Command: a cylinder (round side and two trimmed flat ends).', 'Sólido cilindro'],
  'nurbs.cmd.solid_sphere': ['Sphere solid', 'Command: a sphere (one revolved surface).', 'Sólido esfera'],
  'nurbs.cmd.solid_make': ['Solid from surfaces', 'Command: group surfaces that close a volume into a solid.', 'Sólido a partir de superficies'],
  'nurbs.cmd.solid_union': ['Union', 'Command: join two solids into one.', 'Unión'],
  'nurbs.cmd.solid_subtract': ['Subtract', 'Command: take the second solid away from the first.', 'Restar'],
  'nurbs.cmd.solid_intersect': ['Intersect', 'Command: keep only what two solids share.', 'Intersecar'],
  'nurbs.cmd.solid_ungroup': ['Ungroup the solid', 'Command: keep the faces as plain surfaces.', 'Desagrupar el sólido'],
  // 0.9 SU.1082 (session reverse-nurbs-09): surfaces fitted to a scan mesh
  'nurbs.cmd.scan_fit': ['Fit surfaces to the scan', 'Command: detect planes, cylinders and free-form patches in a scanned mesh and build trimmed surfaces.', 'Ajustar superficies al escaneo'],
  'nurbs.cmd.scan_solid': ['Stitch the surfaces to a solid', 'Command: sew every shown surface that is not in a solid into one closed solid.', 'Unir las superficies en un sólido'],
  // 0.9 D9.8 (SubD cages that are exact NURBS)
  'nurbs.cmd.cage_surfaces': ['SubD cage to exact surfaces', 'Command: turn each regular quad of a polygon mesh cage into an exact bicubic B-spline surface (the Catmull–Clark limit).', 'Jaula SubD a superficies exactas'],
  'nurbs.err.cage_none': ['There is no cage: select a mesh first.', 'SubD cage command without a mesh.', 'No hay una jaula: seleccione primero una malla.'],
  'nurbs.err.cage_nopatch': ['None of the {n} quads can be made exact: each touches the cage border or a vertex that does not have four edges.', 'A cage with no regular quads.', 'Ninguno de los {n} cuadriláteros puede hacerse exacto: todos tocan el borde de la jaula o un vértice que no tiene cuatro aristas.'],
  'nurbs.err.scan_none': ['There is no scan to fit: select a mesh first.', 'Fit to scan without a mesh.', 'No hay un escaneo que ajustar: seleccione primero una malla.'],
  'nurbs.err.scan_empty': ['That mesh has no usable triangles.', 'Empty or degenerate scan.', 'Esa malla no tiene triángulos utilizables.'],
  'nurbs.err.scan_big': ['That scan has more than {max} triangles: reduce it first.', 'Scan too big for the in-browser fit.', 'Ese escaneo tiene más de {max} triángulos: redúzcalo primero.'],
  'nurbs.err.no_solid': ['That solid is not in the drawing any more.', 'A solid id that does not exist.', 'Ese sólido ya no está en el dibujo.'],
  'nurbs.err.transform': ['This solid cannot be moved or mirrored that way.', 'solid.transform (0.12): the matrix is not a rigid motion or a reflection, or a mirror was asked of a solid with free-form faces or fitted edges.', 'Este sólido no se puede mover ni reflejar de esa manera.'],
  'nurbs.err.solid_none': ['Pick the surfaces that close the solid (or show some first).', 'Solid from surfaces with nothing to use.', 'Seleccione las superficies que cierran el sólido (o muestre algunas primero).'],
  'nurbs.err.solid_taken': ['Surface {id} is already a face of {solid}.', 'A surface can belong to one solid only.', 'La superficie {id} ya es una cara de {solid}.'],
  'nurbs.err.solid_size': ['Sizes must be numbers above zero.', 'Primitive with a zero, negative or missing size.', 'Las medidas deben ser números mayores que cero.'],
  'nurbs.err.solid_open': ['These surfaces do not close a volume: {edges} edges stay open (they must meet within {gap} mm). Nothing was changed.', 'Sewing found gaps or loose edges.', 'Estas superficies no cierran un volumen: quedan {edges} bordes abiertos (deben coincidir a menos de {gap} mm). No se cambió nada.'],
  'nurbs.err.bool_engine': ['The solid engine could not be loaded, so the Boolean did not run.', 'manifold-3d missing or failed to load.', 'No se pudo cargar el motor de sólidos, así que la operación booleana no se ejecutó.'],
  'nurbs.err.bool_op': ['That is not a Boolean this panel knows.', 'Unknown Boolean operation.', 'Esa no es una operación booleana que este panel conozca.'],
  'nurbs.err.bool_same': ['Pick two different solids.', 'The same solid twice.', 'Seleccione dos sólidos distintos.'],
  'nurbs.err.bool_input': ['The solid engine refused {name}: its faces close, but not cleanly enough for a Boolean. Try a smaller tolerance.', 'manifold-3d rejected an input mesh.', 'El motor de sólidos rechazó {name}: sus caras cierran, pero no con la limpieza suficiente para una operación booleana. Pruebe una tolerancia menor.'],
  'nurbs.err.bool_empty': ['The result is empty: the two solids share nothing (or the first is inside the second). Nothing was changed.', 'Boolean gave no volume.', 'El resultado está vacío: los dos sólidos no comparten nada (o el primero está dentro del segundo). No se cambió nada.'],
  'nurbs.err.bool_trim': ['A face of the result ({name}) could not be cut cleanly along the intersection. Nothing was changed.', 'New trim loops crossed or did not close.', 'Una cara del resultado ({name}) no se pudo cortar limpiamente a lo largo de la intersección. No se cambió nada.'],
  'nurbs.err.bool_detail': ['An intersection needs more than {max} points on one face. Try a larger tolerance.', 'Trim loop too long.', 'Una intersección necesita más de {max} puntos en una cara. Pruebe una tolerancia mayor.'],
  // 0.9 SU.747c (nurbs-s3-09): fillets, thickening. English only (KICKOFF rule 57: lang-final-09 runs the other languages); null = no draft
  'nurbs.cmd.solid_fillet': ['Fillet between faces', 'Command: round the edge where two faces of a solid meet with a rolling ball.', null],
  'nurbs.cmd.solid_fillet_edges': ['Fillet several edges', 'Command: round several edges of one solid at once (pick the two faces of each edge in turn).', null],
  'nurbs.cmd.solid_thicken': ['Thicken into a solid', 'Command: give a surface a thickness, making a solid.', null],
  'nurbs.err.fillet_face': ['{id} is not a face of the solid {solid}. Pick two faces of one solid.', 'Fillet picks not in one solid.', null],
  'nurbs.err.fillet_edge': ['The faces {a} and {b} do not meet along an edge, so there is no edge to round.', 'Fillet: no shared edge.', null],
  'nurbs.err.fillet_edges': ['The faces {a} and {b} meet along {n} separate edges. Rounding several at once is not built yet.', 'Fillet: more than one shared edge.', null],
  'nurbs.err.fillet_size': ['The radius must be a number above zero.', 'Fillet radius missing or not positive.', null],
  'nurbs.err.fillet_radius': ['A rolling ball of radius {radius} mm does not fit on the face {name}: it would leave the face or the face curves tighter than that. Try a smaller radius. Nothing was changed.', 'Fillet radius too large for a face.', null],
  'nurbs.err.fillet_closed_var': ['A radius that changes along the edge needs an edge with two ends; this edge goes all the way round.', 'Variable fillet on a closed edge.', null],
  'nurbs.err.fillet_closed_zero': ['A radius of 0 is not allowed on an edge that goes all the way round: it has no end to taper to. Use a radius above zero. Nothing was changed.', 'Radius point of 0 on a closed edge (MW.1137).', null],
  'nurbs.err.fillet_chain_gap': ['The picked edges do not form one run: the edge between {a} and {b} does not join the others end to end. Pick edges that follow each other, or turn off One setting along the chain. Nothing was changed.', 'Chain fillet: edges not connected into one run (MW.1137).', null],
  'nurbs.err.fillet_chain_branch': ['Three or more of the picked edges meet at one point (near the edge between {a} and {b}), so they are not one run. Pick edges that follow each other, or turn off One setting along the chain. Nothing was changed.', 'Chain fillet: a branch (MW.1137).', null],
  'nurbs.err.fillet_chain_angle': ['The edges between {a} and {b} meet at a joint that turns by {angle} degrees; edges in one run must flow into each other within {max} degree. Turn off One setting along the chain to give each edge its own setting. Nothing was changed.', 'Chain fillet: a joint that is not tangent (MW.1137). {max} is 1.', null],
  'nurbs.err.fillet_chain_convex': ['A run of edges can be rounded only along an outside (convex) run, and the edges between {a} and {b} are not all outside edges. Turn off One setting along the chain to round each edge on its own. Nothing was changed.', 'Chain fillet: an inside or mixed run (MW.1137).', null],
  'nurbs.err.fillet_chain_joint': ['The joint {at} is named twice or is not on this run (joints are 0 to {max}). Nothing was changed.', 'Chain fillet: a bad joint index (MW.1137).', null],
  'nurbs.err.fillet_end': ['An inside fillet can end only on a flat face square to the edge; the face {name} at its end is not. Nothing was changed.', 'Concave fillet with a slanted or curved end face.', null],
  'nurbs.err.fillet_none': ['Pick the two faces of each edge to round, one pair after the other. Nothing was changed.', 'Several-edge fillet with no faces (or more than 64 edges).', null],
  'nurbs.err.fillet_dup': ['The edge between {a} and {b} was picked twice. Nothing was changed.', 'Several-edge fillet: the same pair of faces twice.', null],
  'nurbs.err.fillet_section': ['The fillet section "{section}" is not one of circular, conic or curvature. Nothing was changed.', 'Unknown fillet section shape.', null],
  'nurbs.err.fillet_rho': ['Rho {rho} is outside {min} to {max}. A lower rho gives a flatter round, a higher one a sharper round. Nothing was changed.', 'Conic fillet rho out of range.', null],
  'nurbs.err.fillet_two_circular': ['Two distances need a conic or a curvature section: a circular arc cannot reach different distances on the two faces. Choose Conic or Curvature. Nothing was changed.', 'Two distances with a circular section.', null],
  'nurbs.err.fillet_two_curved': ['Two distances are measured along a flat face and {name} is curved. Use a radius, or fillet between flat faces. Nothing was changed.', 'Two distances on a curved face.', null],
  'nurbs.err.fillet_two_corner': ['Two distances where rounded edges of {name} meet in a corner are not built: the corner cannot be made. Fillet those edges one at a time or use one radius. Nothing was changed.', 'Two distances at a shared corner.', null],
  'nurbs.err.fillet_law': ['The fillet law "{law}" is not smooth or linear. Nothing was changed.', 'Unknown radius law.', null],
  'nurbs.err.fillet_points': ['The radius points are not usable ({why}): each needs a place from 0 to 1 along the edge and a radius; the places must rise and none may repeat; a radius of 0 is allowed only at an end. Nothing was changed.', 'Radius points refused.', null],
  'nurbs.err.fillet_law_excl': ['Radius points, a constant width and two distances cannot be combined: use one of them. Nothing was changed.', 'Radius points and width together.', null],
  'nurbs.err.fillet_law_section': ['Radius points and a constant width are built for the circular section only; this section is not built with them. Nothing was changed.', 'Radius law with another section.', null],
  'nurbs.err.fillet_law_corner': ['Radius points or a constant width on the edge between {name} are not built where rounded edges meet in a corner. Use one radius there. Nothing was changed.', 'Radius law at a rounded corner.', null],
  'nurbs.err.fillet_width': ['No ball radius gives a chord of {width} mm between the touch points on {name} along the whole edge. Try a smaller width. Nothing was changed.', 'Constant width does not fit.', null],
  'nurbs.err.fillet_conic': ['The two faces of {name} are too flat to each other (or meet behind the touch points) for a conic round. Use a smaller size or another edge. Nothing was changed.', 'Conic fillet has no corner point.', null],
  'nurbs.err.fillet_curv': ['A curvature round cannot be made between the faces of {name} here: their tangent lines do not meet. Nothing was changed.', 'Curvature fillet has no corner point.', null],
  'nurbs.err.fillet_corner': ['Three rounded edges meet at a corner of {name} and the radius {radius} mm leaves no room for a spherical corner on a short edge (an edge must be at least twice the radius where both its ends are such corners). Use a smaller radius. Nothing was changed.', 'Corner blend of three fillets does not fit.', null],
  'nurbs.err.fillet_hits': ['The fillet would also change other parts of the solid {name} (about {mm3} mm³ more than the rounded edge). Try a smaller radius. Nothing was changed.', 'Fillet tool reached other material.', null],
  'nurbs.err.thicken_size': ['The thickness must be a number above zero.', 'Thicken thickness missing or not positive.', null],
  'nurbs.err.thicken_second': ['The second thickness must be zero or a number above zero.', 'Thicken: the other side\'s thickness is negative or not a number.', null],
  'nurbs.err.thicken_fold': ['The surface {name} curves tighter (radius {radius} mm, near {at}) than the thickness {thickness} mm on that side, so the offset would fold over. Use a smaller thickness or the other side. Nothing was changed.', 'Thicken: offset folds.', null],
  'nurbs.err.thicken_self': ['Thickening {name} by {thickness} mm runs into another part of the same surface (only {gap} mm away, near {at}). Use a smaller thickness or the other side. Nothing was changed.', 'Thicken: offset crosses the surface.', null],
  'nurbs.err.thicken_open': ['The thickened faces of {name} did not close into a solid. Nothing was changed.', 'Thicken: faces did not sew.', null],
  'nurbs.cmd.insert_knot': ['Insert knot', 'Command.', 'Insertar nudo'],
  'nurbs.cmd.remove_knot': ['Remove knot', 'Command.', 'Quitar nudo'],
  'nurbs.cmd.elevate': ['Raise degree', 'Command.', 'Subir grado'],
  'nurbs.cmd.reduce': ['Lower degree', 'Command.', 'Bajar grado'],
  'nurbs.cmd.rebuild': ['Rebuild curve', 'Command.', 'Reconstruir curva'],
  'nurbs.cmd.match_curve': ['Match curve', 'Command: make a curve end meet another with G0/G1/G2.', 'Igualar curva'],
  'nurbs.cmd.curve_tween': ['Tween curves', 'Command.', 'Curvas intermedias'],   // DC.131
  'nurbs.err.tween_compat': ['The two curves could not be matched up.', 'Tween: the curves could not be made compatible.', 'No se pudieron emparejar las dos curvas.'],
  'nurbs.err.tween_count': ['The number of curves in between must be a whole number from 1 to {max}.', 'Tween count out of range.', 'El número de curvas intermedias debe ser un entero de 1 a {max}.'],
  'nurbs.err.tween_match': ['Match the points by parameter or by length.', 'Tween: unknown match mode.', 'Empareja los puntos por parámetro o por longitud.'],
  'nurbs.cmd.blend_curve': ['Blend curve', 'Command.', 'Curva de fusión'],
  'nurbs.cmd.join': ['Join curves', 'Command.', 'Unir curvas'],
  'nurbs.cmd.curve_on_surface': ['Curve on surface', 'Command: click points on a surface to draw a curve that stays on it.', 'Curva sobre superficie'],
  'nurbs.cmd.curve_offset_surface': ['Offset along surface', 'Command: an offset of a curve measured along the surface it lies on.', 'Desfasar sobre la superficie'],
  'nurbs.err.onsurf_off': ['A point is {mm} mm off the surface (allowed {tol} mm).', 'Curve on surface: a curve or end that does not lie on the surface.', 'Un punto está a {mm} mm de la superficie (se permiten {tol} mm).'],
  'nurbs.err.onsurf_same': ['Point {n} is in the same place as the point before it.', 'Curve on surface: two clicks on one place.', 'El punto {n} está en el mismo lugar que el anterior.'],
  'nurbs.err.onsurf_seam': ['The short way from point {n} to point {m} crosses the seam of this surface. Curves across a seam are not drawn: add a point in between on the same side, or keep to one side.', 'Curve on surface: across the seam.', 'El camino corto del punto {n} al punto {m} cruza la costura de esta superficie. No se dibujan curvas a través de una costura: añada un punto intermedio del mismo lado o manténgase en un lado.'],
  'nurbs.err.onsurf_pole': ['The curve would run through a pole of the surface, where its direction is not defined. Keep the points away from the pole.', 'Curve on surface: through a pole.', 'La curva pasaría por un polo de la superficie, donde su dirección no está definida. Aleje los puntos del polo.'],
  'nurbs.err.onsurf_runs_off': ['The curve would run off the surface near point {n}. Move the points away from the edge or add one in between.', 'Curve on surface: leaves the surface.', 'La curva se saldría de la superficie cerca del punto {n}. Aleje los puntos del borde o añada uno intermedio.'],
  'nurbs.err.onsurf_points': ['The points of this curve cannot be read.', 'Curve on surface: broken points.', 'No se pueden leer los puntos de esta curva.'],
  'nurbs.err.onsurf_few': ['At least {n} points are needed.', 'Curve on surface: too few points.', 'Se necesitan al menos {n} puntos.'],
  'nurbs.err.onsurf_tol': ['The tolerance of {tol} mm cannot be held. Use a larger tolerance.', 'Curve on surface: tolerance.', 'No se puede mantener la tolerancia de {tol} mm. Use una tolerancia mayor.'],
  'nurbs.err.onsurf_tangent': ['The other curve leaves the surface at {deg}° there, so its direction cannot be matched. Choose Position.', 'Curve on surface: tangent match refused.', 'La otra curva sale de la superficie a {deg}° ahí, así que no se puede igualar su dirección. Elija Posición.'],
  'nurbs.err.onsurf_curv': ['The curvature cannot be matched: across the surface the other curve bends {want} per mm at that end, but the surface itself bends {have} per mm in that direction, and a curve drawn on it cannot differ there. Choose Position and tangent. If the other curve was drawn on this surface earlier, move one of its points and try again.', 'Curve on surface: curvature match refused. {want} and {have} are signed curvatures.', 'No se puede igualar la curvatura: a través de la superficie, la otra curva se dobla {want} por mm en ese extremo, pero la propia superficie se dobla {have} por mm en esa dirección, y una curva dibujada sobre ella no puede diferir ahí. Elija Posición y tangente. Si la otra curva se dibujó antes sobre esta superficie, mueva uno de sus puntos y vuelva a intentarlo.'],
  'nurbs.err.onsurf_curv_miss': ['The curvature at that end could not be matched within 1 percent. Add a point nearer that end, or choose Position and tangent.', 'Curve on surface: curvature match not reached.', 'No se pudo igualar la curvatura en ese extremo con un margen del 1 por ciento. Añada un punto más cerca de ese extremo o elija Posición y tangente.'],
  'nurbs.err.onsurf_closed_match': ['A closed curve has no ends to match.', 'Curve on surface: match on a closed curve.', 'Una curva cerrada no tiene extremos que ajustar.'],
  'nurbs.err.onsurf_match_self': ['Pick an end of another curve.', 'Curve on surface: match to itself.', 'Elija un extremo de otra curva.'],
  'nurbs.err.onsurf_distance': ['The offset distance must not be zero.', 'Offset along surface: zero distance.', 'La distancia de desfase no puede ser cero.'],
  'nurbs.err.onsurf_offset_off': ['The offset would run off the surface. Use a smaller distance or the other side.', 'Offset along surface: past the edge.', 'El desfase se saldría de la superficie. Use una distancia menor o el otro lado.'],
  'nurbs.err.onsurf_offset_seam': ['The offset would cross the seam of this surface, which is not drawn. Use a smaller distance, or draw the curve away from the seam.', 'Offset along surface: across the seam.', 'El desfase cruzaría la costura de esta superficie, lo que no se dibuja. Use una distancia menor o dibuje la curva lejos de la costura.'],
  'nurbs.err.onsurf_offset_fold': ['An offset of {mm} mm is too large for the bends of this curve: it would fold over itself.', 'Offset along surface: self-crossing.', 'Un desfase de {mm} mm es demasiado grande para las curvas de esta línea: se doblaría sobre sí misma.'],
  'nurbs.err.onsurf_offset_corner': ['This curve has a sharp corner, where an offset would leave a gap. Offset a smooth curve.', 'Offset along surface: corners.', 'Esta curva tiene una esquina viva, donde el desfase dejaría un hueco. Desfase una curva suave.'],
  'nurbs.cmd.curve_arc3': ['Arc through three points', 'Command.', 'Arco por tres puntos'],
  'nurbs.cmd.curve_line': ['Line between two points', 'Command.', 'Línea entre dos puntos'],
  'nurbs.err.arc3_line': ['These three points do not make an arc: two of them are the same, or all three lie on one straight line. Move one point.', 'Arc through three points.', 'Estos tres puntos no forman un arco: dos son iguales o los tres están en una línea recta. Mueva un punto.'],
  'nurbs.err.arc3_many': ['An arc through three points takes exactly three points, and {n} are set. Remove the extra ones.', 'Arc through three points.', 'Un arco por tres puntos usa exactamente tres puntos y hay {n}. Quite los sobrantes.'],
  'nurbs.err.line_many': ['A line takes exactly two points, and {n} are set. Remove the extra ones, or use Path.', 'Line between two points.', 'Una línea usa exactamente dos puntos y hay {n}. Quite los sobrantes o use Trayectoria.'],
  'nurbs.cmd.curve_path': ['Path with corner radii', 'Command.', 'Trayectoria con radios de esquina'],
  'nurbs.err.path_radius': ['The radius must be zero or more.', 'Path with corner radii.', 'El radio debe ser cero o mayor.'],
  'nurbs.err.path_back': ['The path folds straight back at corner {n} (point {at}): no arc fits there. Move the point or set the radius to 0.', 'Path with corner radii.', 'La trayectoria se pliega sobre sí misma en la esquina {n} (punto {at}): ningún arco cabe ahí. Mueva el punto o ponga el radio en 0.'],
  'nurbs.err.path_fit': ['Radius {r} mm does not fit at corner {n} (point {at}): the straight to point {m} is {len} mm long. The largest radius that fits every corner is {max} mm.', 'Path with corner radii.', 'El radio de {r} mm no cabe en la esquina {n} (punto {at}): el tramo recto hasta el punto {m} mide {len} mm. El mayor radio que cabe en todas las esquinas es {max} mm.'],
  'nurbs.err.join_apart': ['These curves do not meet: {a} and {b} are {gap} mm apart (tolerance {tol} mm).', 'Join: a gap between curves.', 'Estas curvas no se tocan: {a} y {b} están separadas {gap} mm (tolerancia {tol} mm).'],
  'nurbs.err.join_branch': ['More than two curve ends meet at one place ({a} and {b}): one curve cannot branch. Drop one of them.', 'Join: a branch.', 'Más de dos extremos de curva se juntan en un lugar ({a} y {b}): una curva no puede ramificarse. Quite una.'],
  'nurbs.err.smooth_tol': ['The distance the corners may move must be above zero.', 'Join: Smooth the corners.', 'La distancia que pueden moverse las esquinas debe ser mayor que cero.'],
  'nurbs.cmd.split': ['Split curve', 'Command.', 'Dividir curva'],
  'nurbs.cmd.loft': ['Loft', 'Command: surface through curves.', 'Solevar'],
  'nurbs.cmd.ruled': ['Ruled surface', 'Command.', 'Superficie reglada'],
  'nurbs.cmd.extrude': ['Extrude curve', 'Command.', 'Extruir curva'],
  'nurbs.cmd.revolve': ['Revolve curve', 'Command.', 'Revolucionar curva'],
  'nurbs.cmd.sweep1': ['Sweep along one rail', 'Command.', 'Barrido por un riel'],
  'nurbs.cmd.sweep2': ['Sweep along two rails', 'Command.', 'Barrido por dos rieles'],
  'nurbs.cmd.network': ['Surface from a curve network', 'Command.', 'Superficie desde una red de curvas'],
  'nurbs.cmd.coons': ['Patch from four edges', 'Command.', 'Parche desde cuatro bordes'],
  'nurbs.cmd.match_surface': ['Match surface', 'Command: make a surface edge meet another with G0/G1/G2.', 'Igualar superficie'],
  'nurbs.cmd.blend_surface': ['Blend surface', 'Command.', 'Superficie de fusión'],
  'nurbs.cmd.offset': ['Offset surface', 'Command.', 'Desfasar superficie'],
  'nurbs.cmd.extend': ['Extend surface', 'Command.', 'Extender superficie'],
  'nurbs.cmd.rebuild_surface': ['Rebuild surface', 'Command.', 'Reconstruir superficie'],
  'nurbs.prob.g0': ['Gap of {gap} mm between {a} and {b} (wanted {want})', 'Problems line: G0 missed on a shared edge.', 'Separación de {gap} mm entre {a} y {b} (se quería {want})'],
  'nurbs.prob.g1': ['{a} and {b} meet at an angle of {angle}° (wanted {want})', 'Problems line: G1 missed.', '{a} y {b} se unen con un ángulo de {angle}° (se quería {want})'],
  'nurbs.prob.g2': ['Curvature jumps by {dk} 1/mm between {a} and {b} (wanted {want})', 'Problems line: G2 missed.', 'La curvatura salta {dk} 1/mm entre {a} y {b} (se quería {want})'],
  'nurbs.fix.match': ['Match the edge ({want})', 'Problems fix button.', 'Igualar el borde ({want})'],
  'nurbs.panel.title': ['Surfaces', 'Panel title.', 'Superficies'],
  'nurbs.panel.degree': ['Degree', 'Panel column.', 'Grado'],
  'nurbs.panel.cvs': ['Control points', 'Panel column.', 'Puntos de control'],
  'nurbs.panel.rational': ['Rational', 'Panel column: has weights.', 'Racional'],
  'nurbs.panel.edges': ['Shared edges', 'Panel heading of the continuity table.', 'Bordes compartidos'],
  'nurbs.panel.want': ['Wanted', 'Continuity table column.', 'Deseado'],
  'nurbs.panel.got': ['Measured', 'Continuity table column.', 'Medido'],
  'nurbs.panel.gap': ['Gap (mm)', 'Continuity table column: G0.', 'Separación (mm)'],
  'nurbs.panel.angle': ['Angle (°)', 'Continuity table column: G1.', 'Ángulo (°)'],
  'nurbs.panel.dk': ['Curvature jump (1/mm)', 'Continuity table column: G2.', 'Salto de curvatura (1/mm)'],
  'nurbs.panel.none': ['Apart', 'Continuity measured below G0.', 'Separados'],
  'nurbs.panel.note': ['Measured on the exact surfaces at {n} points per edge. G3 and class-A quality are not measured.', 'Panel footnote.', 'Medido sobre las superficies exactas en {n} puntos por borde. La continuidad G3 y la calidad clase A no se miden.'],
};

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APPS = ['modelcraft', 'partcraft', 'supercadcraft'];

function setLine(src, key, value, { inContext = false } = {}) {
  const line = '  ' + (inContext ? '  ' : '') + JSON.stringify(key) + ': ' + JSON.stringify(value);
  const lines = src.split('\n');
  let lo = 0, hi = lines.length;
  if (inContext) {
    lo = lines.findIndex((l) => /^ {2}"@context": \{\s*$/.test(l));
    if (lo < 0) throw new Error('no @context block');
    hi = lines.findIndex((l, i) => i > lo && /^ {2}\},?\s*$/.test(l));
  }
  const pre = (inContext ? '    ' : '  ') + JSON.stringify(key) + ':';
  for (let i = lo + 1; i < hi; i++) {
    if (!lines[i].startsWith(pre)) continue;
    lines[i] = line + (/,\s*$/.test(lines[i]) ? ',' : '');
    return lines.join('\n');
  }
  const end = inContext ? hi : lines.map((l) => l.trim()).lastIndexOf('}');
  let last = end - 1;
  while (last > lo && !lines[last].trim()) last--;
  if (!/,\s*$/.test(lines[last]) && !/\{\s*$/.test(lines[last])) lines[last] += ',';
  lines.splice(last + 1, 0, line);
  return lines.join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.includes('--list')) { for (const [k, r] of Object.entries(NURBS_KEYS)) console.log(k + '\t' + r[0]); process.exit(0); }
  const check = args.includes('--check');
  const app = args.find((a) => !a.startsWith('--'));
  if (!APPS.includes(app)) { console.error('name the app: node tools/nurbs/lang.mjs <' + APPS.join('|') + '> [--check]'); process.exit(2); }
  let differs = false;
  for (const [file, col] of [['en.json', 0], ['es-MX.json', 2]]) {
    const p = path.join(ROOT, 'public_html/assets/apps', app, 'dev/lang', file);
    const src = readFileSync(p, 'utf8');
    let out = src;
    const hasContext = /^ {2}"@context": \{/m.test(src);
    for (const [k, row] of Object.entries(NURBS_KEYS)) {
      if (row[col] == null) continue;   // no draft in this language (rule 57: English first, the language round adds the rest)
      out = setLine(out, k, row[col]);
      if (col === 0 && hasContext) out = setLine(out, k, row[1], { inContext: true });
    }
    JSON.parse(out);
    if (out !== src) { differs = true; if (!check) writeFileSync(p, out); }
    console.log(`${app}/${file}: ${out === src ? 'up to date' : check ? 'DIFFERS' : 'written'} (${Object.keys(NURBS_KEYS).length} keys)`);
  }
  if (check && differs) process.exit(1);
}
