/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — code page names and escape syntax; nothing here is read by a person. */
/**
 * dxf-decode.js — a DXF file's bytes → text, and its text escapes (0.7 D7.16). DOM-free.
 *
 * An ASCII DXF has no encoding of its own: R2007 (AC1021) and later files are UTF-8, older ones are in the code page the
 * header names ($DWGCODEPAGE: ANSI_1251 Cyrillic, ANSI_949 Korean, ANSI_936 Simplified Chinese, ANSI_932 Japanese …). Many
 * programs write UTF-8 under an older tag as well, so a file that is valid UTF-8 and names a Western code page (or none) is
 * read as UTF-8. Older multibyte text can also come as \M+ escapes inside a string (a double-byte code in hex).
 *
 *   decodeDxfBytes(bytes) → { text, encoding }       the file as text
 *   unescapeText(s, codepage = '')                    \U+XXXX and \M+ escapes → characters
 */

/** $DWGCODEPAGE name → TextDecoder label (single-byte ones only matter for Cyrillic, Central European, Greek …). */
const LABELS = {
  ANSI_1250: 'windows-1250', ANSI_1251: 'windows-1251', ANSI_1252: 'windows-1252', ANSI_1253: 'windows-1253', ANSI_1254: 'windows-1254',
  ANSI_1255: 'windows-1255', ANSI_1256: 'windows-1256', ANSI_1257: 'windows-1257', ANSI_1258: 'windows-1258', ANSI_874: 'windows-874',
  ANSI_932: 'shift_jis', DOS932: 'shift_jis', ANSI_936: 'gbk', GB2312: 'gbk', ANSI_949: 'euc-kr', KSC5601: 'euc-kr', ANSI_950: 'big5', BIG5: 'big5',
  DOS866: 'ibm866', 'ISO8859-2': 'iso-8859-2', 'ISO8859-3': 'iso-8859-3', 'ISO8859-4': 'iso-8859-4', 'ISO8859-5': 'iso-8859-5',
  'ISO8859-6': 'iso-8859-6', 'ISO8859-7': 'iso-8859-7', 'ISO8859-8': 'iso-8859-8', 'ISO8859-9': 'iso-8859-9', 'MAC-ROMAN': 'macintosh',
  'ISO8859-1': 'windows-1252', ASCII: 'windows-1252', DOS437: 'ibm437', DOS850: 'ibm850', DOS852: 'ibm852', DOS855: 'ibm855', DOS857: 'ibm857',
  DOS860: 'ibm860', DOS861: 'ibm861', DOS863: 'ibm863', DOS864: 'ibm864', DOS865: 'ibm865', DOS869: 'ibm869',   // 0.12 ORS3.4: the rest of the DOS pages the code page list names
  ANSI_1361: 'johab', JOHAB: 'johab', 'MAC-ROMAN': 'macintosh', MACINTOSH: 'macintosh', 'ISO8859-15': 'iso-8859-15',
};
/** Upper halves (bytes 0x80-0xFF) of the DOS code pages a TextDecoder does not have (0.12 ORS3.4); the lower half is ASCII. */
const SBCS = {
  ibm437: '\u00c7\u00fc\u00e9\u00e2\u00e4\u00e0\u00e5\u00e7\u00ea\u00eb\u00e8\u00ef\u00ee\u00ec\u00c4\u00c5\u00c9\u00e6\u00c6\u00f4\u00f6\u00f2\u00fb\u00f9\u00ff\u00d6\u00dc\u00a2\u00a3\u00a5\u20a7\u0192\u00e1\u00ed\u00f3\u00fa\u00f1\u00d1\u00aa\u00ba\u00bf\u2310\u00ac\u00bd\u00bc\u00a1\u00ab\u00bb\u2591\u2592\u2593\u2502\u2524\u2561\u2562\u2556\u2555\u2563\u2551\u2557\u255d\u255c\u255b\u2510\u2514\u2534\u252c\u251c\u2500\u253c\u255e\u255f\u255a\u2554\u2569\u2566\u2560\u2550\u256c\u2567\u2568\u2564\u2565\u2559\u2558\u2552\u2553\u256b\u256a\u2518\u250c\u2588\u2584\u258c\u2590\u2580\u03b1\u00df\u0393\u03c0\u03a3\u03c3\u00b5\u03c4\u03a6\u0398\u03a9\u03b4\u221e\u03c6\u03b5\u2229\u2261\u00b1\u2265\u2264\u2320\u2321\u00f7\u2248\u00b0\u2219\u00b7\u221a\u207f\u00b2\u25a0\u00a0',
  ibm850: '\u00c7\u00fc\u00e9\u00e2\u00e4\u00e0\u00e5\u00e7\u00ea\u00eb\u00e8\u00ef\u00ee\u00ec\u00c4\u00c5\u00c9\u00e6\u00c6\u00f4\u00f6\u00f2\u00fb\u00f9\u00ff\u00d6\u00dc\u00f8\u00a3\u00d8\u00d7\u0192\u00e1\u00ed\u00f3\u00fa\u00f1\u00d1\u00aa\u00ba\u00bf\u00ae\u00ac\u00bd\u00bc\u00a1\u00ab\u00bb\u2591\u2592\u2593\u2502\u2524\u00c1\u00c2\u00c0\u00a9\u2563\u2551\u2557\u255d\u00a2\u00a5\u2510\u2514\u2534\u252c\u251c\u2500\u253c\u00e3\u00c3\u255a\u2554\u2569\u2566\u2560\u2550\u256c\u00a4\u00f0\u00d0\u00ca\u00cb\u00c8\u0131\u00cd\u00ce\u00cf\u2518\u250c\u2588\u2584\u00a6\u00cc\u2580\u00d3\u00df\u00d4\u00d2\u00f5\u00d5\u00b5\u00fe\u00de\u00da\u00db\u00d9\u00fd\u00dd\u00af\u00b4\u00ad\u00b1\u2017\u00be\u00b6\u00a7\u00f7\u00b8\u00b0\u00a8\u00b7\u00b9\u00b3\u00b2\u25a0\u00a0',
  ibm852: '\u00c7\u00fc\u00e9\u00e2\u00e4\u016f\u0107\u00e7\u0142\u00eb\u0150\u0151\u00ee\u0179\u00c4\u0106\u00c9\u0139\u013a\u00f4\u00f6\u013d\u013e\u015a\u015b\u00d6\u00dc\u0164\u0165\u0141\u00d7\u010d\u00e1\u00ed\u00f3\u00fa\u0104\u0105\u017d\u017e\u0118\u0119\u00ac\u017a\u010c\u015f\u00ab\u00bb\u2591\u2592\u2593\u2502\u2524\u00c1\u00c2\u011a\u015e\u2563\u2551\u2557\u255d\u017b\u017c\u2510\u2514\u2534\u252c\u251c\u2500\u253c\u0102\u0103\u255a\u2554\u2569\u2566\u2560\u2550\u256c\u00a4\u0111\u0110\u010e\u00cb\u010f\u0147\u00cd\u00ce\u011b\u2518\u250c\u2588\u2584\u0162\u016e\u2580\u00d3\u00df\u00d4\u0143\u0144\u0148\u0160\u0161\u0154\u00da\u0155\u0170\u00fd\u00dd\u0163\u00b4\u00ad\u02dd\u02db\u02c7\u02d8\u00a7\u00f7\u00b8\u00b0\u00a8\u02d9\u0171\u0158\u0159\u25a0\u00a0',
  ibm855: '\u0452\u0402\u0453\u0403\u0451\u0401\u0454\u0404\u0455\u0405\u0456\u0406\u0457\u0407\u0458\u0408\u0459\u0409\u045a\u040a\u045b\u040b\u045c\u040c\u045e\u040e\u045f\u040f\u044e\u042e\u044a\u042a\u0430\u0410\u0431\u0411\u0446\u0426\u0434\u0414\u0435\u0415\u0444\u0424\u0433\u0413\u00ab\u00bb\u2591\u2592\u2593\u2502\u2524\u0445\u0425\u0438\u0418\u2563\u2551\u2557\u255d\u0439\u0419\u2510\u2514\u2534\u252c\u251c\u2500\u253c\u043a\u041a\u255a\u2554\u2569\u2566\u2560\u2550\u256c\u00a4\u043b\u041b\u043c\u041c\u043d\u041d\u043e\u041e\u043f\u2518\u250c\u2588\u2584\u041f\u044f\u2580\u042f\u0440\u0420\u0441\u0421\u0442\u0422\u0443\u0423\u0436\u0416\u0432\u0412\u044c\u042c\u2116\u00ad\u044b\u042b\u0437\u0417\u0448\u0428\u044d\u042d\u0449\u0429\u0447\u0427\u00a7\u25a0\u00a0',
  ibm857: '\u00c7\u00fc\u00e9\u00e2\u00e4\u00e0\u00e5\u00e7\u00ea\u00eb\u00e8\u00ef\u00ee\u0131\u00c4\u00c5\u00c9\u00e6\u00c6\u00f4\u00f6\u00f2\u00fb\u00f9\u0130\u00d6\u00dc\u00f8\u00a3\u00d8\u015e\u015f\u00e1\u00ed\u00f3\u00fa\u00f1\u00d1\u011e\u011f\u00bf\u00ae\u00ac\u00bd\u00bc\u00a1\u00ab\u00bb\u2591\u2592\u2593\u2502\u2524\u00c1\u00c2\u00c0\u00a9\u2563\u2551\u2557\u255d\u00a2\u00a5\u2510\u2514\u2534\u252c\u251c\u2500\u253c\u00e3\u00c3\u255a\u2554\u2569\u2566\u2560\u2550\u256c\u00a4\u00ba\u00aa\u00ca\u00cb\u00c8\ufffd\u00cd\u00ce\u00cf\u2518\u250c\u2588\u2584\u00a6\u00cc\u2580\u00d3\u00df\u00d4\u00d2\u00f5\u00d5\u00b5\ufffd\u00d7\u00da\u00db\u00d9\u00ec\u00ff\u00af\u00b4\u00ad\u00b1\ufffd\u00be\u00b6\u00a7\u00f7\u00b8\u00b0\u00a8\u00b7\u00b9\u00b3\u00b2\u25a0\u00a0',
  ibm860: '\u00c7\u00fc\u00e9\u00e2\u00e3\u00e0\u00c1\u00e7\u00ea\u00ca\u00e8\u00cd\u00d4\u00ec\u00c3\u00c2\u00c9\u00c0\u00c8\u00f4\u00f5\u00f2\u00da\u00f9\u00cc\u00d5\u00dc\u00a2\u00a3\u00d9\u20a7\u00d3\u00e1\u00ed\u00f3\u00fa\u00f1\u00d1\u00aa\u00ba\u00bf\u00d2\u00ac\u00bd\u00bc\u00a1\u00ab\u00bb\u2591\u2592\u2593\u2502\u2524\u2561\u2562\u2556\u2555\u2563\u2551\u2557\u255d\u255c\u255b\u2510\u2514\u2534\u252c\u251c\u2500\u253c\u255e\u255f\u255a\u2554\u2569\u2566\u2560\u2550\u256c\u2567\u2568\u2564\u2565\u2559\u2558\u2552\u2553\u256b\u256a\u2518\u250c\u2588\u2584\u258c\u2590\u2580\u03b1\u00df\u0393\u03c0\u03a3\u03c3\u00b5\u03c4\u03a6\u0398\u03a9\u03b4\u221e\u03c6\u03b5\u2229\u2261\u00b1\u2265\u2264\u2320\u2321\u00f7\u2248\u00b0\u2219\u00b7\u221a\u207f\u00b2\u25a0\u00a0',
  ibm861: '\u00c7\u00fc\u00e9\u00e2\u00e4\u00e0\u00e5\u00e7\u00ea\u00eb\u00e8\u00d0\u00f0\u00de\u00c4\u00c5\u00c9\u00e6\u00c6\u00f4\u00f6\u00fe\u00fb\u00dd\u00fd\u00d6\u00dc\u00f8\u00a3\u00d8\u20a7\u0192\u00e1\u00ed\u00f3\u00fa\u00c1\u00cd\u00d3\u00da\u00bf\u2310\u00ac\u00bd\u00bc\u00a1\u00ab\u00bb\u2591\u2592\u2593\u2502\u2524\u2561\u2562\u2556\u2555\u2563\u2551\u2557\u255d\u255c\u255b\u2510\u2514\u2534\u252c\u251c\u2500\u253c\u255e\u255f\u255a\u2554\u2569\u2566\u2560\u2550\u256c\u2567\u2568\u2564\u2565\u2559\u2558\u2552\u2553\u256b\u256a\u2518\u250c\u2588\u2584\u258c\u2590\u2580\u03b1\u00df\u0393\u03c0\u03a3\u03c3\u00b5\u03c4\u03a6\u0398\u03a9\u03b4\u221e\u03c6\u03b5\u2229\u2261\u00b1\u2265\u2264\u2320\u2321\u00f7\u2248\u00b0\u2219\u00b7\u221a\u207f\u00b2\u25a0\u00a0',
  ibm863: '\u00c7\u00fc\u00e9\u00e2\u00c2\u00e0\u00b6\u00e7\u00ea\u00eb\u00e8\u00ef\u00ee\u2017\u00c0\u00a7\u00c9\u00c8\u00ca\u00f4\u00cb\u00cf\u00fb\u00f9\u00a4\u00d4\u00dc\u00a2\u00a3\u00d9\u00db\u0192\u00a6\u00b4\u00f3\u00fa\u00a8\u00b8\u00b3\u00af\u00ce\u2310\u00ac\u00bd\u00bc\u00be\u00ab\u00bb\u2591\u2592\u2593\u2502\u2524\u2561\u2562\u2556\u2555\u2563\u2551\u2557\u255d\u255c\u255b\u2510\u2514\u2534\u252c\u251c\u2500\u253c\u255e\u255f\u255a\u2554\u2569\u2566\u2560\u2550\u256c\u2567\u2568\u2564\u2565\u2559\u2558\u2552\u2553\u256b\u256a\u2518\u250c\u2588\u2584\u258c\u2590\u2580\u03b1\u00df\u0393\u03c0\u03a3\u03c3\u00b5\u03c4\u03a6\u0398\u03a9\u03b4\u221e\u03c6\u03b5\u2229\u2261\u00b1\u2265\u2264\u2320\u2321\u00f7\u2248\u00b0\u2219\u00b7\u221a\u207f\u00b2\u25a0\u00a0',
  ibm864: '\u00b0\u00b7\u2219\u221a\u2592\u2500\u2502\u253c\u2524\u252c\u251c\u2534\u2510\u250c\u2514\u2518\u03b2\u221e\u03c6\u00b1\u00bd\u00bc\u2248\u00ab\u00bb\ufef7\ufef8\ufffd\ufffd\ufefb\ufefc\ufffd\u00a0\u00ad\ufe82\u00a3\u00a4\ufe84\ufffd\ufffd\ufe8e\ufe8f\ufe95\ufe99\u060c\ufe9d\ufea1\ufea5\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669\ufed1\u061b\ufeb1\ufeb5\ufeb9\u061f\u00a2\ufe80\ufe81\ufe83\ufe85\ufeca\ufe8b\ufe8d\ufe91\ufe93\ufe97\ufe9b\ufe9f\ufea3\ufea7\ufea9\ufeab\ufead\ufeaf\ufeb3\ufeb7\ufebb\ufebf\ufec1\ufec5\ufecb\ufecf\u00a6\u00ac\u00f7\u00d7\ufec9\u0640\ufed3\ufed7\ufedb\ufedf\ufee3\ufee7\ufeeb\ufeed\ufeef\ufef3\ufebd\ufecc\ufece\ufecd\ufee1\ufe7d\u0651\ufee5\ufee9\ufeec\ufef0\ufef2\ufed0\ufed5\ufef5\ufef6\ufedd\ufed9\ufef1\u25a0\ufffd',
  ibm865: '\u00c7\u00fc\u00e9\u00e2\u00e4\u00e0\u00e5\u00e7\u00ea\u00eb\u00e8\u00ef\u00ee\u00ec\u00c4\u00c5\u00c9\u00e6\u00c6\u00f4\u00f6\u00f2\u00fb\u00f9\u00ff\u00d6\u00dc\u00f8\u00a3\u00d8\u20a7\u0192\u00e1\u00ed\u00f3\u00fa\u00f1\u00d1\u00aa\u00ba\u00bf\u2310\u00ac\u00bd\u00bc\u00a1\u00ab\u00a4\u2591\u2592\u2593\u2502\u2524\u2561\u2562\u2556\u2555\u2563\u2551\u2557\u255d\u255c\u255b\u2510\u2514\u2534\u252c\u251c\u2500\u253c\u255e\u255f\u255a\u2554\u2569\u2566\u2560\u2550\u256c\u2567\u2568\u2564\u2565\u2559\u2558\u2552\u2553\u256b\u256a\u2518\u250c\u2588\u2584\u258c\u2590\u2580\u03b1\u00df\u0393\u03c0\u03a3\u03c3\u00b5\u03c4\u03a6\u0398\u03a9\u03b4\u221e\u03c6\u03b5\u2229\u2261\u00b1\u2265\u2264\u2320\u2321\u00f7\u2248\u00b0\u2219\u00b7\u221a\u207f\u00b2\u25a0\u00a0',
  ibm869: '\ufffd\ufffd\ufffd\ufffd\ufffd\ufffd\u0386\ufffd\u00b7\u00ac\u00a6\u2018\u2019\u0388\u2015\u0389\u038a\u03aa\u038c\ufffd\ufffd\u038e\u03ab\u00a9\u038f\u00b2\u00b3\u03ac\u00a3\u03ad\u03ae\u03af\u03ca\u0390\u03cc\u03cd\u0391\u0392\u0393\u0394\u0395\u0396\u0397\u00bd\u0398\u0399\u00ab\u00bb\u2591\u2592\u2593\u2502\u2524\u039a\u039b\u039c\u039d\u2563\u2551\u2557\u255d\u039e\u039f\u2510\u2514\u2534\u252c\u251c\u2500\u253c\u03a0\u03a1\u255a\u2554\u2569\u2566\u2560\u2550\u256c\u03a3\u03a4\u03a5\u03a6\u03a7\u03a8\u03a9\u03b1\u03b2\u03b3\u2518\u250c\u2588\u2584\u03b4\u03b5\u2580\u03b6\u03b7\u03b8\u03b9\u03ba\u03bb\u03bc\u03bd\u03be\u03bf\u03c0\u03c1\u03c3\u03c2\u03c4\u0384\u00ad\u00b1\u03c5\u03c6\u03c7\u00a7\u03c8\u0385\u00b0\u00a8\u03c9\u03cb\u03b0\u03ce\u25a0\u00a0',
};

/** A DXF's $DWGCODEPAGE as written by different programs (any case; ISO8859-1, ISO8859_1, 8859_1; MAC_ROMAN) → the key LABELS uses. */
export function codepageKey(cp) {
  let k = String(cp || '').trim().toUpperCase().replace(/_/g, '-');
  if (/^(ISO)?8859-?\d+$/.test(k)) k = 'ISO8859-' + k.replace(/^(ISO)?8859-?/, '');
  if (k === 'MAC-ROMAN' || k === 'MACROMAN') return 'MAC-ROMAN';
  if (/^ANSI-\d+$/.test(k)) k = k.replace('-', '_');
  if (/^DOS-?\d+$/.test(k)) k = k.replace('-', '');
  if (/^CP\d+$/.test(k)) k = (/^CP(125\d|874|93[26]|949|950)$/.test(k) ? 'ANSI_' : 'DOS') + k.slice(2);
  return LABELS[k] ? k : String(cp || '').trim().toUpperCase();
}
const NATIVE = new Map();
/** Has this engine a TextDecoder for the label? (The DOS pages above and johab have none: decoderFor makes one.) */
export function hasNativeDecoder(label) {
  if (!NATIVE.has(label)) { let ok = true; try { new TextDecoder(label); } catch { ok = false; } NATIVE.set(label, ok); }
  return NATIVE.get(label);
}
/** A { decode(bytes) → string } for a label of LABELS: a TextDecoder, or a table for the DOS pages. Unknown → windows-1252. */
export function decoderFor(label) {
  if (hasNativeDecoder(label)) return new TextDecoder(label);
  const hi = SBCS[label];
  if (!hi) return new TextDecoder('windows-1252');
  return { decode(bytes) { let s = ''; for (let i = 0; i < bytes.length; i++) { const b = bytes[i]; s += b < 128 ? String.fromCharCode(b) : hi[b - 128]; } return s; } };
}

const WESTERN = new Set(['', 'ANSI_1252', 'ASCII', 'ISO8859-1', 'UNDEFINED']);

/** The header's $ACADVER and $DWGCODEPAGE, found in the bytes (ASCII; the header comes first in any DXF). */
export function dxfHeaderInfo(bytes) {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 65536)));
  const grab = (name) => { const m = new RegExp('\\$' + name + '\\r?\\n\\s*\\d+\\r?\\n([^\\r\\n]*)', 'i').exec(head); return m ? m[1].trim() : ''; };
  return { version: grab('ACADVER').toUpperCase(), codepage: codepageKey(grab('DWGCODEPAGE')) };   // 0.12 ORS3.4: any spelling of the name
}

export function decodeDxfBytes(bytes) {
  const { version, codepage } = dxfHeaderInfo(bytes);
  const utf8 = () => { try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return null; } };
  const modern = /^AC10(2[1-9]|[3-9]\d)$/.test(version) || /^AC1[1-9]\d\d$/.test(version) && version > 'AC1020';
  if (modern || WESTERN.has(codepage) || !LABELS[codepage]) {
    const u = utf8();
    if (u !== null) return { text: u, encoding: 'utf-8' };
    return { text: decoderFor(LABELS[codepage] || 'windows-1252').decode(bytes), encoding: LABELS[codepage] || 'windows-1252' };
  }
  // an older file naming a non-Western code page: that code page, unless the bytes are UTF-8 with non-ASCII text in them and
  // would not make sense in it (a clean UTF-8 reading of multi-byte text is almost never also valid in a legacy code page)
  const label = LABELS[codepage];
  if (/^(windows-1251|windows-125[0-8]|iso-8859-\d+|ibm\d+|windows-874)$/.test(label)) {
    const u = utf8();
    if (u !== null && /[^\x00-\x7f]/.test(u) && !/[\u0080-ÿ]{2}/.test(u)) return { text: u, encoding: 'utf-8' };
  }
  return { text: decoderFor(label).decode(bytes), encoding: label };
}

/** \M+ code groups 1–5 → the double-byte code page they stand for. */
const MIF = { 1: 'shift_jis', 2: 'big5', 3: 'euc-kr', 4: 'johab', 5: 'gbk' };
const decoders = new Map();
function dbcs(label, hi, lo) {
  let d = decoders.get(label);
  if (d === undefined) { try { d = new TextDecoder(label); } catch { d = null; } decoders.set(label, d); }
  if (!d) return null;
  const s = d.decode(Uint8Array.of(hi, lo));
  return s && !s.includes('�') && s.length <= 2 ? s : null;
}

/** \U+XXXX and \M+ escapes → characters; an escape that does not decode stays as it was. */
export function unescapeText(s, codepage = '') {
  if (s.indexOf('\\') < 0) return s;
  const cpLabel = LABELS[codepageKey(codepage)];
  return s
    .replace(/\\U\+([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\M\+([1-5])([0-9a-fA-F]{4})|\\M\+([0-9a-fA-F]{4})/gi, (m, g, h5, h4) => {
      const h = h5 || h4, hi = parseInt(h.slice(0, 2), 16), lo = parseInt(h.slice(2), 16);
      const label = g ? MIF[g] : /^(shift_jis|gbk|euc-kr|big5)$/.test(cpLabel || '') ? cpLabel : 'gbk';
      return dbcs(label, hi, lo) ?? m;
    });
}
