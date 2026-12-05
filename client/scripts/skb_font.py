import math
import os
import sys
import tempfile

from fontTools.designspaceLib import AxisDescriptor, DesignSpaceDocument, SourceDescriptor
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools import varLib

UPM = 1000
ADV = 640
CAP = 700
X0 = 70
WIDTH = 500
BRUSH = 62
MARK_BRUSH = 34
STEP = 11
AMP = 0.22
BASE = (0.4, -0.35, 0.28)


def arc(cx, cy, rx, ry, a0, a1, n=14):
    pts = []
    for i in range(n + 1):
        t = math.radians(a0 + (a1 - a0) * i / n)
        pts.append((cx + rx * math.cos(t), cy + ry * math.sin(t)))
    return pts


def ellipse(cx, cy, rx, ry):
    return arc(cx, cy, rx, ry, 90, 450, 28)


GLYPHS = {
    0x391: [[(0, 0), (.5, 1), (1, 0)], [(.2, .38), (.8, .38)]],
    0x392: [[(0, 0), (0, 1)], [(0, 1), (.55, 1)] + arc(.55, .77, .36, .23, 90, -90) + [(0, .54)], [(0, .54), (.6, .54)] + arc(.6, .27, .4, .27, 90, -90) + [(0, 0)]],
    0x393: [[(0, 0), (0, 1), (1, 1)]],
    0x394: [[(0, 0), (.5, 1), (1, 0), (0, 0)]],
    0x395: [[(1, 1), (0, 1), (0, 0), (1, 0)], [(0, .5), (.75, .5)]],
    0x396: [[(0, 1), (1, 1), (0, 0), (1, 0)]],
    0x397: [[(0, 0), (0, 1)], [(1, 0), (1, 1)], [(0, .5), (1, .5)]],
    0x398: [ellipse(.5, .5, .5, .5), [(.28, .5), (.72, .5)]],
    0x399: [[(.5, 0), (.5, 1)]],
    0x39A: [[(0, 0), (0, 1)], [(1, 1), (0, .45)], [(.25, .62), (1, 0)]],
    0x39B: [[(0, 0), (.5, 1), (1, 0)]],
    0x39C: [[(0, 0), (0, 1), (.5, .45), (1, 1), (1, 0)]],
    0x39D: [[(0, 0), (0, 1), (1, 0), (1, 1)]],
    0x39E: [[(0, 1), (1, 1)], [(.2, .5), (.8, .5)], [(0, 0), (1, 0)]],
    0x39F: [ellipse(.5, .5, .5, .5)],
    0x3A0: [[(0, 0), (0, 1), (1, 1), (1, 0)]],
    0x3A1: [[(0, 0), (0, 1)], [(0, 1), (.55, 1)] + arc(.55, .72, .4, .28, 90, -90) + [(0, .44)]],
    0x3A3: [[(1, 1), (0, 1), (.55, .5), (0, 0), (1, 0)]],
    0x3A4: [[(0, 1), (1, 1)], [(.5, 1), (.5, 0)]],
    0x3A5: [[(0, 1), (.5, .5), (1, 1)], [(.5, .5), (.5, 0)]],
    0x3A6: [[(.5, 0), (.5, 1)], ellipse(.5, .5, .46, .27)],
    0x3A7: [[(0, 0), (1, 1)], [(0, 1), (1, 0)]],
    0x3A8: [[(.5, 0), (.5, 1)], [(0, 1), (0, .55)] + arc(.5, .55, .5, .4, 180, 360) + [(1, 1)]],
    0x3A9: [[(0, 0), (.3, 0)] + arc(.5, .55, .5, .45, 235, -55, 22) + [(.7, 0), (1, 0)]],
}

MARKS = {
    0x300: [[(.25, .92), (.4, .82)]],
    0x301: [[(.4, .92), (.55, .82)]],
    0x302: [[(.22, .8), (.4, .95), (.58, .8)]],
    0x303: [arc(.3, .88, .1, .07, 180, 360, 8) + arc(.5, .88, .1, .07, 180, 0, 8)],
    0x304: [[(.2, .88), (.6, .88)]],
    0x306: [arc(.4, .9, .2, .1, 180, 360, 12)],
    0x307: [[(.4, .9), (.4, .9)]],
    0x308: [[(.28, .9), (.28, .9)], [(.52, .9), (.52, .9)]],
    0x30A: [ellipse(.4, .9, .09, .07)],
    0x30B: [[(.25, .92), (.37, .82)], [(.45, .92), (.57, .82)]],
    0x30C: [[(.22, .95), (.4, .8), (.58, .95)]],
    0x323: [[(.4, -.1), (.4, -.1)]],
    0x328: [[(.5, 0), (.55, -.1), (.65, -.12)]],
    0x331: [[(.2, -.12), (.6, -.12)]],
    0x345: [[(.4, -.08), (.4, -.2)]],
}


def densify(poly, step):
    out = []
    for (a, b) in zip(poly, poly[1:]):
        dx, dy = b[0] - a[0], b[1] - a[1]
        d = math.hypot(dx, dy)
        n = max(1, int(math.ceil(d / step)))
        for i in range(n):
            out.append((a[0] + dx * i / n, a[1] + dy * i / n))
    out.append(poly[-1])
    if len(poly) == 1:
        return poly
    return out


def lift(x, y, seed):
    X, Y = x / 1000.0, y / 1000.0
    s1, s2, s3 = seed * 1.37, seed * 2.11 + 1.0, seed * 0.73 + 2.0
    z = AMP * math.sin(7.0 * X + 4.0 * Y + s1)
    w = AMP * math.sin(6.0 * Y - 5.0 * X + s2)
    v = AMP * math.sin(5.0 * X + 5.0 * Y + s3 + 2.0 * math.sin(3.0 * X - 4.0 * Y))
    return z * 1000.0, w * 1000.0, v * 1000.0


def project(x, y, hid, p, q, r):
    z, w, v = hid
    return x + z * p + v * r, y + w * q + v * r * 0.6


def build_outline(polys, mark, seed, p, q, r):
    brush = MARK_BRUSH if mark else BRUSH
    half = brush / 2.0
    pen = TTGlyphPen(None)
    for poly in polys:
        pts = []
        for (u, v) in poly:
            if mark:
                pts.append((-ADV + 40 + u * (ADV - 80) * 0.9, v * CAP))
            else:
                pts.append((X0 + u * WIDTH, v * CAP))
        pts = densify(pts, STEP)
        for (x, y) in pts:
            hid = lift(x, y, seed)
            px, py = project(x, y, hid, p + BASE[0], q + BASE[1], r + BASE[2])
            px, py = round(px), round(py)
            h = round(half)
            ring = [(h, 0.41 * h), (0.41 * h, h), (-0.41 * h, h), (-h, 0.41 * h), (-h, -0.41 * h), (-0.41 * h, -h), (0.41 * h, -h), (h, -0.41 * h)]
            pen.moveTo((px + round(ring[0][0]), py + round(ring[0][1])))
            for (ox, oy) in ring[1:]:
                pen.lineTo((px + round(ox), py + round(oy)))
            pen.closePath()
    return pen.glyph()


def make_master(p, q, r, path):
    order = ['.notdef', 'space'] + ['uni%04X' % c for c in list(GLYPHS) + list(MARKS)]
    cmap = {0x20: 'space'}
    for c in list(GLYPHS) + list(MARKS):
        cmap[c] = 'uni%04X' % c
    glyphs = {'.notdef': TTGlyphPen(None).glyph(), 'space': TTGlyphPen(None).glyph()}
    adv = {'.notdef': (ADV, 0), 'space': (320, 0)}
    for c, polys in GLYPHS.items():
        name = 'uni%04X' % c
        g = build_outline(polys, False, c % 97, p, q, r)
        glyphs[name] = g
    for c, polys in MARKS.items():
        name = 'uni%04X' % c
        glyphs[name] = build_outline(polys, True, c % 89 + 3, p, q, r)
    fb = FontBuilder(UPM, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    metrics = {}
    glyf = fb.font['glyf']
    for name in order:
        g = glyf[name]
        if hasattr(g, 'recalcBounds'):
            g.recalcBounds(glyf)
        lsb = getattr(g, 'xMin', 0) if g.numberOfContours else 0
        a = 320 if name == 'space' else (0 if name.startswith('uni03') and int(name[3:], 16) < 0x346 else ADV)
        metrics[name] = (a, lsb)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=905, descent=-212, lineGap=33)
    fb.setupNameTable({'familyName': 'SKB5D', 'styleName': 'Regular'})
    fb.setupOS2(sTypoAscender=905, sTypoDescender=-212, sTypoLineGap=33, usWinAscent=905, usWinDescent=212, fsType=0)
    fb.setupPost()
    fb.save(path)


def main(out):
    tmp = tempfile.mkdtemp()
    doc = DesignSpaceDocument()
    for tag, name in (('DIMA', 'Z'), ('DIMB', 'W'), ('DIMC', 'V')):
        ax = AxisDescriptor()
        ax.tag, ax.name = tag, name
        ax.minimum, ax.default, ax.maximum = -1, 0, 1
        doc.addAxis(ax)
    locs = [(0, 0, 0)]
    for i in range(3):
        for s in (-1, 1):
            loc = [0, 0, 0]
            loc[i] = s
            locs.append(tuple(loc))
    for (p, q, r) in locs:
        path = os.path.join(tmp, 'm_%d_%d_%d.ttf' % (p, q, r))
        make_master(p, q, r, path)
        src = SourceDescriptor()
        src.path = path
        src.location = {'Z': p, 'W': q, 'V': r}
        src.familyName = 'SKB5D'
        src.styleName = 'Regular'
        doc.addSource(src)
    dsp = os.path.join(tmp, 'skb.designspace')
    doc.write(dsp)
    vf, _, _ = varLib.build(dsp)
    vf.flavor = 'woff'
    vf.save(out)
    print(out, os.path.getsize(out))


if __name__ == '__main__':
    main(sys.argv[1])
