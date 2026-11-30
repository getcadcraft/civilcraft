/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: this is the language table itself */
/**
 * lang.mjs — the words of cc-exr (lib/exr: EXR, .hdr, .cube; 0.7 XF.5). English comes from lib/exr/messages.js (the
 * library's own table, so Node and workers read the same words); es-MX is a draft, written by session `interchange`
 * from the English, not yet reviewed — like the rest of that file. `node tools/exr/sync.mjs` writes both into each app
 * that carries lib/exr and removes ccexr.* keys the table no longer has. Other languages are filled by `closing`.
 */
import { MESSAGES } from '../../lib/exr/messages.js';

export const EN = { ...MESSAGES };

export const ES = {
  'ccexr.not_exr': 'Esta no es una imagen OpenEXR.',
  'ccexr.damaged': 'Esta imagen EXR está dañada: {reason}.',
  'ccexr.too_big': 'Esta imagen EXR es más grande de lo que CadCraft lee ({what}).',
  'ccexr.unsupported': 'Esta imagen EXR usa algo que CadCraft todavía no lee: {what}.',
  'ccexr.unsupported.version': 'la versión {version} del formato',
  'ccexr.unsupported.deep': 'datos profundos (deep)',
  'ccexr.unsupported.compression': 'compresión {name}',
  'ccexr.unsupported.tiled_sampling': 'canales submuestreados en una imagen por mosaicos',
  'ccexr.damaged.header_end': 'su encabezado no tiene final',
  'ccexr.damaged.attribute': 'el atributo "{name}" está cortado o tiene un tamaño incorrecto',
  'ccexr.damaged.required': 'falta el atributo obligatorio "{name}"',
  'ccexr.damaged.window': 'su ventana de datos es imposible',
  'ccexr.damaged.channels': 'su lista de canales está rota',
  'ccexr.damaged.no_channels': 'no tiene canales',
  'ccexr.damaged.offsets': 'su tabla de bloques se sale del final del archivo',
  'ccexr.damaged.chunk': 'un bloque de píxeles no se puede desempacar ({why})',
  'ccexr.damaged.parts': 'su lista de partes está rota',
  'ccexr.too_big.pixels': '{n} millones de píxeles',
  'ccexr.too_big.channels': '{n} canales',
  'ccexr.too_big.attributes': 'más de {n} atributos',
  'ccexr.note.missing_chunks': 'Faltan {n} bloques de píxeles o están dañados; se dejan en negro.',
  'ccexr.note.rebuilt_offsets': 'La tabla de bloques estaba dañada; los bloques se encontraron leyendo el archivo de principio a fin.',
  'ccexr.note.levels': 'Solo se lee el nivel de tamaño completo de esta imagen {kind}.',
  'ccexr.write.bad_image': 'Esta imagen no se puede guardar como EXR: {why}.',
  'ccexr.hdr.not_hdr': 'Esta no es una imagen Radiance HDR (.hdr).',
  'ccexr.hdr.damaged': 'Esta imagen HDR está dañada: {reason}.',
  'ccexr.hdr.format': 'no está en formato RGBE (dice {format})',
  'ccexr.hdr.size': 'falta su línea de tamaño o es imposible',
  'ccexr.hdr.short': 'termina antes de la última fila de píxeles',
  'ccexr.hdr.run': 'una fila de píxeles no se puede desempacar',
  'ccexr.hdr.too_big': 'Esta imagen HDR es más grande de lo que CadCraft lee ({n} millones de píxeles).',
  'ccexr.cube.damaged': 'Esta tabla de color .cube está dañada: {reason}.',
  'ccexr.cube.no_size': 'no indica el tamaño de la tabla (LUT_1D_SIZE o LUT_3D_SIZE)',
  'ccexr.cube.size': 'su tamaño de tabla {n} está fuera de lo que permite el formato',
  'ccexr.cube.count': 'tiene {have} filas y su tamaño necesita {want}',
  'ccexr.cube.line': 'la línea {line} no son tres números',
  'ccexr.cube.domain': 'su dominio es imposible',
  'ccexr.cube.keyword': 'la línea {line} tiene una palabra clave después de las filas de la tabla ({word})',
  'ccexr.cube.skipped': 'Se omitieron palabras clave que la especificación Cube no define: {words}.',
};
