# .nwd / .nwc: what is known (from files only)

Found 2026-12-16 by unpacking six sample files (5 .nwd, 1 .nwc) on the workstation, `~/cvt-samples/b-d/`. No other program's code or documents were used.

## Container (read by container.js, all six files consistent)
- Byte 0: text line `#LcUStream-V1.1 binary double release C lichunk-008\n`.
  Found: scanning for zlib headers (78 9C / 78 DA) left no unexplained bytes besides these lines and small fields.
- Then streams, each zlib.
- Near the end: a second line `... release utf8 navisworks:448 lizlib\n`, zero bytes up to the next multiple of 8, one zlib stream (the directory), 8 zero bytes, the first line again.
- Directory: u32 0xFFFFFFFF, u32 count; per entry u32 name length, name + NUL padded to 4, u32 (1), pad to 8,
  u64 offset, u64 length, u32 kind (4 on the chunked stream, else 0; NOT the chunk count), u32 packed chunk-table length
  (0 = one zlib stream).
  Found: offsets and lengths match the zlib stream boundaries exactly in every file.
- Chunked stream: u32 65536 (chunk size), the chunks, then the zlib chunk table: u32 word count, u32 chunk count, u32 packed length per chunk,
  then as many more u32 words as the first field says (37 and 9 seen; all 25 in the one file read out; meaning unknown).

## Streams in the six samples
| Name | Content |
|---|---|
| `LcOpDBCache` | the file's own name (UTF-8) |
| `cache\LcOpNwdGeometry` | chunked; binary, looks like 32-bit float coordinates; no text |
| `cache\LcOpNwdFragments` | binary records with rising numbers from 100 (object numbering) and doubles; no text |

## NOT found
No sample holds a scene tree, names, classes, layers, property categories, viewpoints or units: no stream for them, and no
ASCII or UTF-16 text in any stream. These are geometry caches only. Nothing about those structures can be stated or coded
until files that contain them are available (ask through /share-testfiles?tag=nwd: two files, different years, saved
with the model tree, properties and saved viewpoints, plus the top-level names as their viewer shows them).
