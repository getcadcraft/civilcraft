# Contents/PMISemanticDataDB: what was found (from the bytes of real MIT-licensed sample parts; no other reader)

- Present in part files saved by newer releases (formats 16000 and 19000 among our samples). Older samples have none.
- A key-value page file; it starts "unqlite", page size = big-endian u32 at byte 19 (the public domain UnQLite store's layout).
- Cell: hash u32, key length u32 (36, an id in 8-4-4-4-12 form), data length u64, next cell u16, overflow page u64, then key and data
  when the overflow page is 0; else they run through pages (u64 next page; 10 more header bytes on the first).
- Values are MessagePack maps. Dimension: annoType 1, cadText ("D1@Sketch1"), dispListText, dimXpertAnnotation, dimItems[] of
  { class "DimSemData", dimSubType ("Diameter", "Linear", "Radial", "Angle", ""), value (meters / radians), isBasic, isInspection,
  isReferenceOnly, tolType, maxVariation, minVariation }. Surface finish: annoType 8, sfSymType, roughnessValue1..3, referenceData
  [{ faceID, faceNodeID }] (how those ids map to the Parasolid faces is NOT known: callouts are listed, not placed).
- tolType 4 is read as symmetric; any other toleranced type is shown as limits value+min … value+max (only one sample with a
  deviation pair: tolType 2, max 5e-5, min 3e-5).
- Not seen in any sample, so not read by name: geometric tolerance frames, datum symbols (they would come out as "other" with their
  display text, or be counted unread). SWIFT/…-Schema streams in the samples are empty schemas.
