# Sketches in the "ResolvedFeatures" stream: what was found (sketch.js)

Worked out from the bytes of public sample files under the MIT license (formats 8000, 9000, 10000, 11000, 16000, 19000),
checked against the files' own dimension values and against the bounding boxes of their shapes. No other reader's code or
documents were opened. All numbers are little endian; lengths are meters.

## The stream
- `Contents/Config-N-ResolvedFeatures`, one per configuration: serialized objects. A class is named where it first occurs
  (`ff ff`, u16, u16 name length, ASCII name: `sgPointHandle`, `sgLineHandle`, `sgArcHandle`, `sgSplineHandle` …); later
  objects of the class carry only a number with the top bit set.
- A name is `ff fe ff`, u8 character count, UTF-16LE. The features come in the order they were made, each starting with its
  name (the names are those of `swXmlContents/KeyWords`). A sketch's records run from its name to the next feature's name.

## Records
Every entity's header ends with the double 1.0; newer formats (seen from 9000 or so on) put eight zero bytes after it.
Then one of:
- **A point:** `1e 00`, f64 x, f64 y (in the sketch's own axes). Points are numbered from 0 in the order they appear. A
  reference to something outside the sketch (for example "Point1@Origin") holds a point record of its own and counts.
- **A curve:** u16 start point, u16 end point, u16 1 (drawn) or 0 (construction), 2 zero bytes, f64 -1.0, int16 sense
  (0 line, 1 arc counter-clockwise from start to end, -1 clockwise), 2 bytes, u16 centre point (arcs). An arc whose start
  and end are the same point is a full circle.

Some points that a curve names are not written as point records (some references to outer geometry). Then the numbering
cannot be trusted, which shows as an index past the end, a line of no length, or an arc whose two ends differ in radius.
A sketch with any such drawn curve is not read at all. A construction record that does not add up is left out alone.

## Splines and edges written as B-splines
A curve record's int16 can also be a code instead of a sense:
- **54:** a B-spline follows the record (not always at once: class names and other fields lie between): u32 K, K f64 knots,
  u32 n, n poles of three f64 (x, y, z = 0, meters). Degree = K - n - 1. Straight edges of such a sketch are written the same
  way with degree 1 and two poles. It is taken only when the knots are clamped and the two end poles are the record's points.
- **62:** the whole curve a trimmed one was cut from, written beside it; it is not drawn and is skipped.
- **2:** a spline through points. Not read (only construction ones were seen).
No rational weights were seen; a pole of four numbers would fail the z = 0 check and be left out.

## Where the sketch lies
The last transform between the sketch's name and the next feature's name: nine f64 of a rotation R (rows), three f64 t,
then f64 1.0, with `sketch = model · R + t`. So the sketch's x axis is (R0, R3, R6), y is (R1, R4, R7), the normal is
x × y, and its origin is -(t0·x + t1·y + t2·n). A sketch with no transform lies on the plane of the model's x and y axes.

## Not read
Splines through points, ellipses, parabolas, sketch text (their classes are named in the report); relations and the places of dimensions;
which faces or edges a feature used. Some files hold no sketch records in this stream at all. An ellipse or a helper circle
may be missed or read as a circle in a sketch that otherwise adds up: compare before relying on it.
