/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: this is the language table itself */
/**
 * lang.mjs — the words of cc-acis (lib/acis: 3D solids from DWG/DXF; 0.7 D7.25). English comes from
 * lib/acis/messages.js (the library's own table, so Node and workers read the same words); es-MX is a draft, written by
 * session `acis` from the English, not yet reviewed — like the rest of that file. `node tools/acis/sync.mjs` writes both
 * into each app that carries lib/acis and removes ccacis.* keys the table no longer has. Other languages are filled by
 * `closing`. Record names (torus-surface …) stay as they are in every language.
 */
import { MESSAGES } from '../../lib/acis/messages.js';

export const EN = { ...MESSAGES };

export const ES = {
  'ccacis.why.no_data': 'no hay datos ACIS',
  'ccacis.why.not_acis': 'no son datos ACIS',
  'ccacis.why.too_big': 'son más grandes de lo que CadCraft lee (64 MB)',
  'ccacis.why.cut_off': 'están cortados',
  'ccacis.why.unknown_data': 'contienen datos que CadCraft no lee',
  'ccacis.why.too_many_records': 'tienen más de 2 millones de registros',
  'ccacis.why.too_many_fields': 'uno de sus registros es demasiado largo',
  'ccacis.why.too_deep': 'sus datos están anidados demasiado',
  'ccacis.not_drawn': 'Todavía no se dibujan (sólidos 3D): {list}.',
  'ccacis.nd.solid': '{n} sólidos cuyos datos ACIS no se pudieron leer ({why})',
  'ccacis.nd.surface': '{n} caras sobre {what}, una superficie que aún no se dibuja',
  'ccacis.nd.curve': '{n} caras con bordes en {what}, una curva que aún no se dibuja',
  'ccacis.nd.off_surface': '{n} caras sobre {what} cuyos bordes no están sobre ella',
  'ccacis.nd.off_curve': '{n} caras con un borde fuera de su {what}',
  'ccacis.nd.layout': '{n} caras sobre {what} que no se pudieron extender en plano',
  'ccacis.nd.loop_open': '{n} caras cuyos bordes no se cierran',
  'ccacis.nd.cut_off': '{n} caras a las que les falta un {what} (datos cortados o dañados)',
  'ccacis.nd.too_many': '{n} caras más allá del límite de 2 millones de triángulos',
  'ccacis.nd.wire_body': '{n} cuerpos sin caras',
  'ccacis.note.history': '{n} sólidos guardan un historial de formas anteriores; solo se dibuja la forma que tienen ahora.',
  'ccacis.note.read': '{n} sólidos 3D dibujados a partir de sus datos ACIS ({faces} caras); se muestran tal como son y no se pueden editar.',
  'ccacis.app.kept': '{n} sólidos 3D (ACIS) en este dibujo: la pestaña 3D los muestra tal como son (no se pueden editar), y al guardar como DWG se conservan sin cambios.',
  'ccacis.app.blocks': '{n} de ellos están dentro de bloques: se dibujan donde se coloque el bloque.',
  'ccacis.app.plan': '{n} sólidos 3D, superficies y mallas se dibujan en la vista en planta como estructura alámbrica vista desde arriba (no se pueden editar; al guardar como DWG se conservan los sólidos y las mallas tal como son, las superficies no se guardan).',
  'ccacis.app.drawn': 'Sólidos 3D: {solids} dibujados, {faces} caras.',
  'ccacis.app.left': 'Límite alcanzado: {n} copias de sólidos dentro de bloques no se dibujan.',
  'ccacis.app.dxf': '{n} sólidos 3D y mallas no están en este DXF: CadCraft solo los escribe en DWG. Guarde como DWG para conservarlos.',
  'ccacis.app.import': 'Entraron {n} sólidos 3D ({closed} cerrados, como sólidos).',
  'ccacis.q.h': 'Caras curvas de sólidos de otros programas',
  'ccacis.q.coarse': 'Gruesa',
  'ccacis.q.normal': 'Normal',
  'ccacis.q.fine': 'Fina',
  'ccacis.q.custom': 'Personalizada',
  'ccacis.q.angle': 'Ángulo entre facetas (grados)',
  'ccacis.q.sag': 'Distancia a la cara real (unidades del archivo, 0 = sin límite)',
  'ccacis.q.edge': 'Arista más larga (unidades del archivo, 0 = sin límite)',
  'ccacis.q.note': 'Las caras curvas más finas se ven más redondas pero hacen más triángulos: un dibujo más pesado, más lento de abrir, dibujar y exportar. Se usa al abrir un dibujo con sólidos 3D de otros programas, en Dibujar los sólidos de nuevo, las líneas de la vista en planta, las vistas de líneas ocultas y la exportación a STL, OBJ y GLB. Se guarda en los ajustes de esta aplicación, no en el DWG.',
  'ccacis.q.estimate': 'Unos {n} triángulos con este ajuste.',
  'ccacis.q.limit': 'Límite alcanzado: {asked} necesitaría más de {max} triángulos, así que los sólidos se dibujan en {used}. No falta ninguna cara.',
  'ccacis.q.limit.name': '{name}',
  'ccacis.q.limit.custom': 'ángulo {angle}°, distancia {sag}, arista más larga {edge}',
  'ccacis.q.again': 'Dibujar los sólidos de nuevo',
  'ccacis.q.again.h': 'Qué tan finos dibujar los sólidos',
  'ccacis.q.again.apply': 'Dibujar de nuevo',
  'ccacis.q.again.done': 'Sólidos dibujados de nuevo en {used}: {before} → {after} triángulos.',
  'ccacis.q.again.none': 'Este dibujo no tiene sólidos 3D de otros programas.',
  'ccacis.q.import.h': 'Caras curvas de los sólidos 3D',
  'ccacis.q.import.text': 'Este archivo tiene {n} sólidos 3D de otros programas. ¿Qué tan finas deben dibujarse sus caras curvas?',
  'ccacis.q.import.go': 'Importar',
  'ccacis.q.export': 'Los sólidos de otros programas también entraron en el archivo: {n} triángulos con la finura elegida en Ajustes.',
  'ccacis.q.open.go': 'Abrir',
  'ccacis.q.used': 'Caras curvas dibujadas en {used}: {n} triángulos.',
};
