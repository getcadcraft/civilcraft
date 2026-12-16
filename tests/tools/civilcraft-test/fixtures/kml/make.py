#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# Writes the KML / KMZ fixtures of lane cv (FX.1212) the way a map program saves them. Run: python3 -I make.py
import zipfile, os
H = os.path.dirname(os.path.abspath(__file__))
HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2" xmlns:kml="http://www.opengis.net/kml/2.2" xmlns:atom="http://www.w3.org/2005/Atom">\n'
STYLE = '''<Style id="pole"><IconStyle><scale>1.1</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle></Style>
<StyleMap id="route"><Pair><key>normal</key><styleUrl>#pole</styleUrl></Pair></StyleMap>
'''
def doc(name, body):
    return HEAD + '<Document>\n<name>' + name + '</name>\n<open>1</open>\n' + STYLE + body + '</Document>\n</kml>\n'
def pm(name, geom, desc='', extra=''):
    d = '<description><![CDATA[' + desc + ']]></description>\n' if desc else ''
    return '<Placemark>\n<name>' + name + '</name>\n' + d + '<styleUrl>#pole</styleUrl>\n' + extra + geom + '\n</Placemark>\n'
def pt(lon, lat, z=None): return '<Point><coordinates>%s,%s%s</coordinates></Point>' % (lon, lat, '' if z is None else ',' + str(z))
def ls(cs, alt=''): return '<LineString>' + alt + '<tessellate>1</tessellate><coordinates>' + ' '.join('%s,%s,0' % c for c in cs) + '</coordinates></LineString>'
def poly(outer, inner=None):
    r = lambda cs: '<LinearRing><coordinates>' + ' '.join('%s,%s,0' % c for c in cs) + '</coordinates></LinearRing>'
    s = '<Polygon><tessellate>1</tessellate><outerBoundaryIs>' + r(outer) + '</outerBoundaryIs>'
    if inner: s += '<innerBoundaryIs>' + r(inner) + '</innerBoundaryIs>'
    return s + '</Polygon>'
# --- zone 51N: near longitude 121, latitude 14.6 (Manila); A and B are about 1 km apart
A = (121.0000000, 14.6000000); B = (121.0090000, 14.6000000)
C = (121.0090000, 14.6060000); D = (121.0180000, 14.6060000)
body = ('<Folder>\n<name>Cabinets</name>\n'
  + pm('Cabinet A', pt(*A), '<b>Main cabinet</b><br>Fed from the <i>central office</i>')
  + pm('Cabinet B', pt(*B), 'Handhole 12')
  + pm('Pole 7', pt(C[0], C[1], 0), 'Pole &amp; anchor')
  + '</Folder>\n<Folder>\n<name>Routes</name>\n<Folder>\n<name>Feeder</name>\n'
  + pm('Feeder 1', ls([A, (121.0045, 14.6012), B], '<gx:altitudeMode>clampToGround</gx:altitudeMode>'), 'Underground duct', '<ExtendedData><Data name="cable"><displayName>Cable</displayName><value>96F</value></Data></ExtendedData>\n')
  + pm('Lateral 2', ls([B, C, D]))
  + '</Folder>\n'
  + pm('Two spans', '<MultiGeometry>' + ls([A, (120.9990, 14.5990)]) + ls([D, (121.0200, 14.6100)]) + '</MultiGeometry>')
  + pm('Drive test', '<gx:Track><when>2026-01-01T00:00:00Z</when><when>2026-01-01T00:01:00Z</when><gx:coord>121.0005 14.6005 0</gx:coord><gx:coord>121.0050 14.6020 0</gx:coord></gx:Track>')
  + '</Folder>\n'
  + pm('Service area', poly([(120.9990, 14.5990), (121.0200, 14.5990), (121.0200, 14.6100), (120.9990, 14.6100), (120.9990, 14.5990)], [(121.0050, 14.6020), (121.0100, 14.6020), (121.0100, 14.6050), (121.0050, 14.6050), (121.0050, 14.6020)]), 'Franchise area'))
k = doc('OSP route', body)
open(os.path.join(H, 'osp-zone51n.kml'), 'w', encoding='utf-8').write(k)
with zipfile.ZipFile(os.path.join(H, 'osp-zone51n.kmz'), 'w', zipfile.ZIP_DEFLATED) as z: z.writestr('doc.kml', k)
# --- southern hemisphere: zone 56S (Sydney)
S = doc('South', '<Folder><name>Sites</name>' + pm('Site 1', pt(151.2000, -33.8700)) + pm('Site 2', pt(151.2100, -33.8700))
  + pm('Link', ls([(151.2000, -33.8700), (151.2100, -33.8700)])) + '</Folder>')
open(os.path.join(H, 'south-zone56s.kml'), 'w', encoding='utf-8').write(S)
# --- straddles two zones: the line of zones 51 and 52 is longitude 126
X = doc('Spans', '<Folder><name>Cross</name>' + pm('West end', pt(125.9900, 10.0000)) + pm('East end', pt(126.0300, 10.0000)) + pm('Link', ls([(125.9900, 10.0000), (126.0300, 10.0000)])) + '</Folder>')
open(os.path.join(H, 'spans-zones51-52.kml'), 'w', encoding='utf-8').write(X)
print('written')
