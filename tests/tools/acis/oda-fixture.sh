#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
# oda-fixture.sh — cc-acis' black-box check (0.7 D7.25): the hand-made solids of fixtures.mjs as SAT 400 in R2000 DXFs
# (oda-fixture.py), then the ODA File Converter saves each as DWG in every version and writes its own DXF of every DWG.
# Its modeler reads our SAT and writes its own SAB, so the DWGs hold ACIS data we did not write. Kept outside git in
# /var/www/CADCRAFT/testfiles/acis/ (small files; made once, re-made only when fixtures.mjs changes):
#   oda/dwg/<name>-<AC10xx>.dwg   oda/dxf/<name>-<AC10xx>.dxf
set -e
cd "$(dirname "$0")/../.."
T=/var/www/CADCRAFT/testfiles/acis/oda
ODA=tools/civilcraft-test/venv/dwg-readers/oda/AppRun
rm -rf $T && mkdir -p $T/sat $T/src $T/dwg $T/dxf $T/w
node tools/acis/fixtures.mjs --write $T/sat
tools/civilcraft-test/venv/bin/python -I tools/acis/oda-fixture.py $T/sat $T/src
for v in ACAD2000:AC1015 ACAD2004:AC1018 ACAD2007:AC1021 ACAD2010:AC1024 ACAD2013:AC1027 ACAD2018:AC1032; do
  o=${v%%:*}; d=${v##*:}; rm -rf $T/w/$d $T/w/x$d; mkdir -p $T/w/$d $T/w/x$d
  xvfb-run -a $ODA $T/src $T/w/$d $o DWG 0 1 "*.dxf" >/dev/null 2>&1 || true
  for f in $T/w/$d/*.dwg; do [ -s "$f" ] && cp "$f" $T/dwg/$(basename "$f" .dwg)-$d.dwg; done
  for f in $T/w/$d/*.err; do [ -f "$f" ] && echo "ODA .err $o $(basename "$f"): $(cat "$f")"; done
  xvfb-run -a $ODA $T/w/$d $T/w/x$d $o DXF 0 1 "*.dwg" >/dev/null 2>&1 || true
  for f in $T/w/x$d/*.dxf; do [ -s "$f" ] && cp "$f" $T/dxf/$(basename "$f" .dxf)-$d.dxf; done
done
rm -rf $T/w
ls $T/dwg | wc -l; ls $T/dxf | wc -l
