#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cam2d-words.mjs — writes the words of Manufacture from a sketch or a DXF, the back-and-forth pocket and the detail bit
 * (0.14 MW.275) into PartCraft's lang/en.json (with their @context lines) and lang/es-MX.json (the draft). Only these keys are
 * added or changed (new ones at the end); every other key and the order of the file are left as they are. `--check`: exit 1 when
 * a file is out of step, write nothing.
 *   node tools/partcraft-test/cam2d-words.mjs [--check]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** key → [English, es-MX draft, context for translators] */
const W = {
  'mfg.study.sketch_geo': ['The sketch shapes of an operation in this file cannot be read.', 'No se pueden leer las formas de croquis de una operación de este archivo.', 'Error when opening a file with a damaged manufacturing job.'],
  'mfg.sk.title': ['Shapes of a sketch', 'Formas de un croquis', 'Heading in a Pocket or Contour operation: the closed shapes of a sketch that it cuts.'],
  'mfg.sk.drawing': ['Sketch', 'Croquis', 'Field: which sketch the shapes are taken from.'],
  'mfg.sk.all': ['All shapes', 'Todas las formas', 'Button: pick every closed shape of the sketch.'],
  'mfg.sk.all.title': ['Pick every closed shape of the sketch. A pocket takes the outlines; the shapes inside them stand.', 'Elige todas las formas cerradas del croquis. Una cajera toma los contornos exteriores; las formas de adentro quedan en pie.', 'Tooltip of the All shapes button.'],
  'mfg.sk.window': ['Pick with a window', 'Elegir con ventana', 'Button: drag a rectangle in the 3D view to pick shapes.'],
  'mfg.sk.window.title': ['Drag a rectangle in the view: every shape wholly inside it is picked.', 'Arrastra un rectángulo en la vista: se elige cada forma que quede completa adentro.', 'Tooltip of the Pick with a window button.'],
  'mfg.sk.window_on': ['Drag a rectangle round the shapes. Esc to stop.', 'Arrastra un rectángulo alrededor de las formas. Esc para salir.', 'Status line while the pick window is waiting.'],
  'mfg.sk.window_none': ['No shape is wholly inside that rectangle.', 'Ninguna forma quedó completa dentro del rectángulo.', 'Status line after a pick window that caught nothing.'],
  'mfg.sk.clear': ['Drop all', 'Quitar todas', 'Button: remove every picked shape from the operation.'],
  'mfg.sk.pick': ['Click a shape of the sketch: on its outline, or inside it. Click again to drop it; Done or Esc when finished.', 'Haz clic en una forma del croquis: sobre su contorno o adentro. Otro clic la quita; Listo o Esc al terminar.', 'Status line while picking shapes of a sketch.'],
  'mfg.sk.circle': ['Shape {n}: circle ⌀{d} mm', 'Forma {n}: círculo ⌀{d} mm', 'Name of a picked round shape; n is its number, d its diameter.'],
  'mfg.sk.size': ['Shape {n}: {w} × {h} mm', 'Forma {n}: {w} × {h} mm', 'Name of a picked shape; n is its number, w and h its width and height.'],
  'mfg.sk.more': ['More shapes picked than are listed: {n}.', 'Formas elegidas que no aparecen en la lista: {n}.', 'Note under a long list of picked shapes.'],
  'mfg.sk.side_auto': ['Automatic', 'Automático', 'Choice of the side to cut for one shape: outlines outside, holes inside.'],
  'mfg.sk.side_of': ['Side to cut for {shape}', 'Lado de corte para {shape}', 'Accessible name of the side choice of one shape.'],
  'mfg.sk.bit_of': ['Bit for {shape}', 'Fresa para {shape}', 'Accessible name of the choice of cutter for one shape.'],
  'mfg.sk.use.both': ['Main and detail bit', 'Fresa principal y de detalle', 'Choice of which cutters cut one shape.'],
  'mfg.sk.use.main': ['Main bit only', 'Solo la principal', 'Choice of which cutters cut one shape.'],
  'mfg.sk.use.detail': ['Detail bit only', 'Solo la de detalle', 'Choice of which cutters cut one shape.'],
  'mfg.sk.depth': ['Depth (mm)', 'Profundidad (mm)', 'Field: how deep the shapes are cut below Top.'],
  'mfg.sk.depth_hint': ['Blank cuts down to the bottom of the stock.', 'En blanco corta hasta el fondo del material.', 'Note under the Depth field.'],
  'mfg.sk.open_left': ['Curves of this sketch left out because they do not close: {n}.', 'Curvas de este croquis omitidas porque no cierran: {n}.', 'Note: sketch curves that make no closed shape.'],
  'mfg.sk.shapes': ['shapes of {name}: {n}', 'formas de {name}: {n}', 'Summary of the geometry of an operation; name is the sketch.'],
  'mfg.sk.shape': ['a shape of the sketch', 'una forma del croquis', 'Names a region inside a warning, e.g. "does not fit in a shape of the sketch".'],
  'mfg.sk.thickness': ['Sheet thickness (mm)', 'Espesor de la lámina (mm)', 'Setup field when there is no solid: thickness of the stock.'],
  'mfg.sk.margin': ['Margin round the shapes (mm)', 'Margen alrededor de las formas (mm)', 'Setup field when there is no solid: extra stock round the shapes.'],
  'mfg.sk.sheet_note': ['With no solid, the stock is a sheet: the box round the shapes plus the margin. The sketch lies on its top, and the tool comes straight down on the sketch.', 'Sin sólido, el material es una lámina: la caja alrededor de las formas más el margen. El croquis queda en la cara superior y la herramienta baja a escuadra sobre él.', 'Note in Setup when there is no solid.'],
  'mfg.sk.sheet_sim': ['With no solid the simulation shows what is left of the sheet; there is no part to check it against.', 'Sin sólido la simulación muestra lo que queda de la lámina; no hay pieza contra la cual revisarla.', 'Note under the simulation summary when there is no solid.'],
  'mfg.sk.gone': ['The sketch this operation cuts is gone or does not build. Pick the shapes again.', 'El croquis que corta esta operación ya no está o no se construye. Elige las formas de nuevo.', 'Operation error.'],
  'mfg.sk.shape_gone': ['A picked shape is no longer a closed shape of the sketch. Drop all and pick the shapes again.', 'Una forma elegida ya no es una forma cerrada del croquis. Quita todas y elige de nuevo.', 'Operation error.'],
  'mfg.sk.not_square': ['The sketch is not square to the tool axis. Set the tool axis in Setup to match the sketch.', 'El croquis no está a escuadra con el eje de la herramienta. Ajusta el eje en Preparación para que coincida.', 'Operation error.'],
  'mfg.sk.needs_solid': ['This operation needs a solid. With only a sketch, use Pocket or Contour on its shapes.', 'Esta operación necesita un sólido. Con solo un croquis, usa Cajera o Contorno sobre sus formas.', 'Error and tooltip for operations that cannot cut a bare sketch.'],
  'mfg.sk.pick_first': ['Pick the shapes of the sketch to cut.', 'Elige las formas del croquis que se van a cortar.', 'Operation error: no shape picked yet.'],
  'mfg.choice.side.on': ['On the line', 'Sobre la línea', 'choice of the operation parameter "Side": the tool centre follows the line itself'],
  'mfg.choice.pattern.offset': ['Follow the shape', 'Siguiendo la forma', 'choice of the pocket parameter "Pattern": passes parallel to the walls'],
  'mfg.choice.pattern.raster': ['Back and forth', 'De ida y vuelta', 'choice of the pocket parameter "Pattern": straight passes to and fro'],
  'mfg.param.pocket_pattern': ['Pattern', 'Patrón', 'Pocket parameter: how the floor is cleared.'],
  'mfg.detail.bit': ['Detail bit', 'Fresa de detalle', 'Field and undo label: a second, smaller cutter for the corners.'],
  'mfg.detail.none': ['None', 'Ninguna', 'Choice: no detail bit.'],
  'mfg.detail.note': ['Choosing a detail bit adds a second operation after this one, with a tool change in the program.', 'Al elegir una fresa de detalle se agrega una segunda operación después de esta, con cambio de herramienta en el programa.', 'Note under the Detail bit field.'],
  'mfg.detail.no_smaller': ['To use a detail bit, add a smaller end mill in the Tools tab.', 'Para usar una fresa de detalle, agrega una fresa más chica en la pestaña Herramientas.', 'Note under the Detail bit field when no tool is small enough.'],
  'mfg.detail.name': ['{name} detail', '{name} detalle', 'Name of the added operation; name is the one it follows.'],
  'mfg.detail.added': ['Added {name} after this operation: the program changes tools there.', 'Se agregó {name} después de esta operación: ahí el programa cambia de herramienta.', 'Status line.'],
  'mfg.detail.removed': ['Removed {name}.', 'Se quitó {name}.', 'Status line.'],
  'mfg.detail.of': ['Cuts only what {name} cannot reach. The shapes, depth and side come from {name}.', 'Corta solo lo que {name} no alcanza. Las formas, la profundidad y el lado vienen de {name}.', 'Note in a detail operation.'],
  'mfg.detail.no_main': ['The operation this detail bit follows is gone. Delete this one.', 'La operación que sigue esta fresa de detalle ya no existe. Borra esta.', 'Operation error.'],
  'mfg.detail.no_main_tool': ['Choose a tool for {name} first.', 'Primero elige una herramienta para {name}.', 'Operation error.'],
  'mfg.detail.not_smaller': ['The detail bit (⌀{d}) must be smaller than the main bit (⌀{main}).', 'La fresa de detalle (⌀{d}) debe ser más chica que la principal (⌀{main}).', 'Operation error.'],
  'mfg.op.corners': ['Corner passes', 'Pasadas de esquina', 'Row in an operation\'s results: how many separate corner cuts.'],
  'mfg.undo.shapes': ['Pick shapes', 'Elegir formas', 'Undo label.'],
  'mfg.undo.sheet': ['Sheet stock', 'Material en lámina', 'Undo label.'],
};
export const EN = Object.fromEntries(Object.entries(W).map(([k, v]) => [k, v[0]]));

const LANG = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/lang/');
const check = process.argv.includes('--check');
let off = 0;
for (const [file, i] of [['en.json', 0], ['es-MX.json', 1]]) {
  const p = path.join(LANG, file);
  const text = fs.readFileSync(p, 'utf8');
  const cur = JSON.parse(text);
  const bad = Object.entries(W).filter(([k, v]) => cur[k] !== v[i] || (i === 0 && cur['@context']?.[k] !== v[2]));
  if (!bad.length) { console.log(file + ': in step (' + Object.keys(W).length + ' words)'); continue; }
  off++;
  if (check) { console.log(file + ': out of step (' + bad.length + ')'); continue; }
  for (const [k, v] of bad) { cur[k] = v[i]; if (i === 0 && cur['@context']) cur['@context'][k] = v[2]; }
  const indent = /\n( +)"/.exec(text)?.[1].length || 2;
  fs.writeFileSync(p, JSON.stringify(cur, null, indent) + '\n');
  console.log(file + ': wrote ' + bad.length + ' words');
}
if (check && off) process.exit(1);
