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
N = 128
R1, R2, R3 = 165, 138, 118
H_BASE = 27
H_DEPTH = 10
SHARP = 0.41
DIRS = [(math.cos(math.radians(72 * i + 90)), math.sin(math.radians(72 * i + 90))) for i in range(5)]
FREQS = [(1, 2), (1, 3), (2, 1), (2, 3), (3, 1), (3, 2), (1, 4), (4, 1)]
LETTERS = list(range(0x391, 0x3AA))
LETTERS = [c for c in LETTERS if c != 0x3A2]
MARKS = [0x300, 0x301, 0x302, 0x303, 0x304, 0x306, 0x307, 0x308, 0x30A, 0x30B, 0x30C, 0x323, 0x328, 0x331, 0x345]


def params(index):
    f1, f2 = FREQS[index % 8]
    f3 = 1 + (index // 8) % 3
    rnd = math.sin(index * 12.9898 + 4.1) * 43758.5453
    ph = [(rnd * k) % (2 * math.pi) for k in (1.0, 2.7, 4.3)]
    return f1, f2, f3, ph


def point(t, prm, a, b, c, scale, cx, cy):
    f1, f2, f3, ph = prm
    x1, x2 = scale * R1 * math.cos(f1 * t + ph[0]), scale * R1 * math.sin(f1 * t + ph[0])
    x3, x4 = scale * R2 * math.cos(f2 * t + ph[1]), scale * R2 * math.sin(f2 * t + ph[1])
    x5 = scale * R3 * math.cos(f3 * t + ph[2])
    ca, sa, cb, sb = math.cos(a), math.sin(a), math.cos(b), math.sin(b)
    y1, y2 = x1 * ca - x2 * sa, x1 * sa + x2 * ca
    y3, y4 = x3 * cb - x4 * sb, x3 * sb + x4 * cb
    y5 = x5 * (1 + 0.8 * c)
    vec = (y1, y2, y3, y4, y5)
    sx = cx + sum(v * d[0] for v, d in zip(vec, DIRS))
    sy = cy + sum(v * d[1] for v, d in zip(vec, DIRS))
    return sx, sy, x5 / (scale * R3)


def build_outline(prm, mark, a, b, c):
    pen = TTGlyphPen(None)
    if mark:
        scale, cx, cy, n, base, depth = 0.34, -CX, 840, 36, 9, 4
    else:
        scale, cx, cy, n, base, depth = 1.0, CX, CY, N, H_BASE, H_DEPTH
    for i in range(n):
        t = 2 * math.pi * i / n
        sx, sy, d = point(t, prm, a, b, c, scale, cx, cy)
        h = base + depth * d
        k = SHARP * h
        ring = [(h, k), (k, h), (-k, h), (-h, k), (-h, -k), (-k, -h), (k, -h), (h, -k)]
        pen.moveTo((round(sx + ring[0][0]), round(sy + ring[0][1])))
        for (ox, oy) in ring[1:]:
            pen.lineTo((round(sx + ox), round(sy + oy)))
        pen.closePath()
    return pen.glyph()


def make_master(p, q, r, path):
    order = ['.notdef', 'space'] + ['uni%04X' % c for c in LETTERS + MARKS]
    cmap = {0x20: 'space'}
    for c in LETTERS + MARKS:
        cmap[c] = 'uni%04X' % c
    glyphs = {'.notdef': TTGlyphPen(None).glyph(), 'space': TTGlyphPen(None).glyph()}
    adv = {'.notdef': (ADV, 0), 'space': (320, 0)}
    a, b = p * math.pi, q * math.pi
    for i, c in enumerate(LETTERS):
        glyphs['uni%04X' % c] = build_outline(params(i), False, a, b, r)
    for i, c in enumerate(MARKS):
        glyphs['uni%04X' % c] = build_outline(params(i * 5 + 3), True, a, b, r)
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
