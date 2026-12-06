import itertools
import math
import os
import sys
import tempfile

from fontTools.designspaceLib import AxisDescriptor, DesignSpaceDocument, SourceDescriptor
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools import varLib

UPM = 1000
ADV = 700
CX = 350
CY = 340
S = 92
SAMPLES = 12
EDGE_H = 15
DEPTH_H = 4
NODE_H = 24
DIRS = [(math.cos(math.radians(72 * i + 90)), math.sin(math.radians(72 * i + 90))) for i in range(5)]
LETTERS = [c for c in range(0x391, 0x3AA) if c != 0x3A2]
MARKS = [0x300, 0x301, 0x302, 0x303, 0x304, 0x306, 0x307, 0x308, 0x30A, 0x30B, 0x30C, 0x323, 0x328, 0x331, 0x345]
FREQUENT = [0x3A3, 0x39A, 0x399, 0x392, 0x394, 0x3A8, 0x395, 0x39F, 0x39C, 0x3A1, 0x39D, 0x397]


def subsets():
    out = []
    for size in (5, 4, 3, 2):
        out += [c for c in itertools.combinations(range(5), size)]
    return out[:24]


def assignment():
    order = FREQUENT + [c for c in LETTERS if c not in FREQUENT]
    return {c: sub for c, sub in zip(order, subsets())}


def corners(sub):
    pts = []
    for bits in itertools.product((-1, 1), repeat=len(sub)):
        v = [0, 0, 0, 0, 0]
        for axis, b in zip(sub, bits):
            v[axis] = b
        pts.append(tuple(v))
    return pts


def edges(sub):
    pts = corners(sub)
    out = []
    for i, a in enumerate(pts):
        for j in range(i + 1, len(pts)):
            if sum(1 for x, y in zip(a, pts[j]) if x != y) == 1:
                out.append((a, pts[j]))
    return out


def project(v, scale, a, b, c, cx, cy):
    x1, x2, x3, x4, x5 = (k * scale for k in v)
    ca, sa, cb, sb = math.cos(a), math.sin(a), math.cos(b), math.sin(b)
    y = (x1 * ca - x2 * sa, x1 * sa + x2 * ca, x3 * cb - x4 * sb, x3 * sb + x4 * cb, x5 * (1 + 0.8 * c))
    sx = cx + sum(t * d[0] for t, d in zip(y, DIRS))
    sy = cy + sum(t * d[1] for t, d in zip(y, DIRS))
    return sx, sy


def fit(sub):
    pts = corners(sub)
    cs = [project(v, 1.0, 0, 0, 0, 0, 0) for v in pts]
    r = max(math.hypot(x, y) for x, y in cs)
    return min(S * 1.9, 335.0 / r / 1.0) / 1.0


def square(pen, x, y, h):
    pen.moveTo((round(x - h), round(y - h)))
    pen.lineTo((round(x - h), round(y + h)))
    pen.lineTo((round(x + h), round(y + h)))
    pen.lineTo((round(x + h), round(y - h)))
    pen.closePath()


def build_outline(sub, mark, a, b, c):
    pen = TTGlyphPen(None)
    if mark:
        scale, cx, cy, n, eh, nh, dh = 30.0, -CX, 850, 5, 6, 9, 2
    else:
        scale, cx, cy, n, eh, nh, dh = fit(sub) * 1.0, CX, CY, SAMPLES, EDGE_H, NODE_H, DEPTH_H
    for (p0, p1) in edges(sub):
        for i in range(n):
            t = i / n
            v = tuple(u + (w - u) * t for u, w in zip(p0, p1))
            sx, sy = project(v, scale, a, b, c, cx, cy)
            square(pen, sx, sy, eh + dh * v[4])
    for v in corners(sub):
        sx, sy = project(v, scale, a, b, c, cx, cy)
        square(pen, sx, sy, nh + dh * 2 * v[4] if not mark else nh)
    return pen.glyph()


def make_master(p, q, r, path):
    order = ['.notdef', 'space'] + ['uni%04X' % c for c in LETTERS + MARKS]
    cmap = {0x20: 'space'}
    for c in LETTERS + MARKS:
        cmap[c] = 'uni%04X' % c
    glyphs = {'.notdef': TTGlyphPen(None).glyph(), 'space': TTGlyphPen(None).glyph()}
    adv = {'.notdef': (ADV, 0), 'space': (320, 0)}
    a, b = p * math.pi, q * math.pi
    sets = assignment()
    for c in LETTERS:
        glyphs['uni%04X' % c] = build_outline(sets[c], False, a, b, r)
    squares = [s for s in itertools.combinations(range(5), 2)]
    for i, c in enumerate(MARKS):
        glyphs['uni%04X' % c] = build_outline(squares[i % len(squares)], True, a, b, r)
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
    for i in range(2):
        for k in range(-6, 7):
            if k:
                loc = [0, 0, 0]
                loc[i] = k / 6
                locs.append(tuple(loc))
    locs += [(0, 0, -1), (0, 0, 1)]
    for (p, q, r) in locs:
        path = os.path.join(tmp, 'm_%d_%d_%d.ttf' % (round(p * 6), round(q * 6), round(r)))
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
