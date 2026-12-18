# SPDX-License-Identifier: Apache-2.0
# make-textrecover-pdfs.py — MW.958's test set: three PDF pages whose lettering Ghostscript turned into outlines
# (-dNoOutputFonts), and truth.json with where each text stands. Run where Ghostscript and the fonts are (the workstation):
#   python3 make-textrecover-pdfs.py <out folder>
import json, subprocess, sys, os

out = sys.argv[1]
S = 'LiberationSans'
# (text, font, size pt, x, y, angle)
PAGES = {
  'rooms': [('LIVING ROOM', S, 18, 60, 700, 0), ('KITCHEN 12.5', S, 18, 320, 700, 0), ('BEDROOM 2', S, 16, 60, 620, 0),
            ('BATH 3.2 m', S, 14, 320, 620, 0), ('ENTRY HALL', S, 14, 60, 540, 0), ('STAIR UP', S, 14, 320, 540, 0),
            ('UTILITY', S, 12, 60, 470, 0), ('GARAGE 24', S, 12, 320, 470, 0), ('FLOOR PLAN', S, 28, 180, 380, 0)],
  'angles': [('NORTH WALL', 'DejaVuSans', 16, 80, 700, 0), ('SECTION A-A', 'DejaVuSans', 16, 90, 420, 30),
             ('GRID LINE 4', S, 16, 500, 200, 90), ('SLOPE 1:50', S, 16, 300, 640, -30), ('DETAIL 7', 'DejaVuSans', 20, 300, 250, 45),
             ('ROOF EDGE', S, 16, 120, 200, 0), ('SCALE 1:100', S, 14, 300, 100, 0)],
  'mixed': [('GENERAL NOTES', S, 18, 60, 720, 0), ('CONCRETE SLAB', S, 14, 60, 660, 0), ('Window Schedule', 'NimbusRoman-Regular', 22, 60, 590, 0),
            ('TIMBER FRAME', 'NimbusMonoPS-Regular', 18, 60, 520, 0), ('DOOR TYPE B', S, 14, 60, 450, 0), ('Garden Terrace', 'C059-Roman', 20, 60, 380, 0),
            ('SEE DRAWING 12', S, 14, 60, 310, 0), ('REVISION 3', S, 14, 340, 310, 0)],
}
BUNDLED = {S, 'DejaVuSans'}
truth = {}
for name, texts in PAGES.items():
    ps = ['<< /PageSize [612 792] >> setpagedevice', '0 setgray']
    for text, font, size, x, y, ang in texts:
        esc = text.replace('\\', '\\\\').replace('(', '\\(').replace(')', '\\)')
        ps.append('gsave /%s findfont %d scalefont setfont %d %d translate %d rotate 0 0 moveto (%s) show grestore' % (font, size, x, y, ang, esc))
        # the capital height of this font at this size, told on stdout
        ps.append('gsave newpath /%s findfont 1000 scalefont setfont 0 0 moveto (H) false charpath pathbbox (CAP %s ) print 4 1 roll pop pop pop == grestore' % (font, font))
    # a frame and a few long lines: not lettering
    ps.append('0.7 setlinewidth newpath 30 30 moveto 582 30 lineto 582 762 lineto 30 762 lineto closepath stroke newpath 40 60 moveto 572 60 lineto stroke')
    ps.append('showpage')
    src = os.path.join(out, name + '.ps')
    open(src, 'w').write('\n'.join(ps) + '\n')
    r = subprocess.run(['gs', '-dBATCH', '-dNOPAUSE', '-dNOSAFER', '-sDEVICE=pdfwrite', '-dNoOutputFonts', '-sFONTPATH=/usr/share/fonts', '-o', os.path.join(out, name + '.pdf'), src], capture_output=True, text=True, check=True)
    caps = {}
    for line in r.stdout.splitlines():
        if line.startswith('CAP '):
            _, font, v = line.split()
            caps[font] = float(v) / 1000
    if 'substitut' in (r.stdout + r.stderr).lower():
        print(name, 'WARNING: a font was substituted', file=sys.stderr)
    truth[name] = [{'s': t, 'font': f, 'bundled': f in BUNDLED, 'h': round(sz * caps[f], 3), 'x': x, 'y': y, 'deg': a} for t, f, sz, x, y, a in texts]
    os.remove(src)
json.dump(truth, open(os.path.join(out, 'truth.json'), 'w'), indent=1)
print('made', ', '.join(PAGES))
