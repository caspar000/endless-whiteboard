"""
Adds Georgian to a Shantell Sans face, drawn in Shantell's own manner: a round marker.

The 33 letters of modern Georgian are drawn by hand in `letters.py`, as strokes through points.
This script traces each stroke with a round nib as wide as Shantell's, thins it where it springs
from another stroke and swells it a little at its ends, as Shantell's Latin letters do. Capitals
(Mtavruli) are the same drawings stretched to cap height. The rarely typed rest (the old letters,
Asomtavruli and Nuskhuri) has no drawing yet: those are traced from Noto Sans Georgian Thin with
the same nib, so at least their weight matches.

Run it once per face, on the upstream Shantell files (it refuses a face that already has Georgian):

    pip install fonttools brotli pyclipper
    curl -LO "https://github.com/google/fonts/raw/main/ofl/notosansgeorgian/NotoSansGeorgian%5Bwdth,wght%5D.ttf"
    python add-georgian.py NotoSansGeorgian[wdth,wght].ttf Shantell_Sans-Normal-SemiBold.woff2 out.woff2
"""

import math
import os
import sys

import pyclipper
from fontTools.pens.basePen import BasePen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from letters import LETTERS  # noqa: E402

# The nib, in font units. Shantell's own stems measure about 128 (SemiBold) and 170 (ExtraBold).
NIB = {'SemiBold': 118, 'ExtraBold': 158}
BULB = 1.08  # how much a stroke's free end swells
SIDE = 46  # sidebearing, as Shantell's round letters have
SCALE = 16  # clipper works in integers
CAP = 690  # where a capital's centreline tops out

# Noto's design space, which the drawings are in, onto Shantell's centreline metrics.
NOTO_BASE, NOTO_X, NOTO_ASC = 16, 520, 745


def to_shantell(x, y):
	if y > NOTO_X:
		y = 448 + (y - NOTO_X) * 1.08
	elif y >= NOTO_BASE:
		y = 52 + (y - NOTO_BASE) * (396 / (NOTO_X - NOTO_BASE))
	else:
		y = 52 + (y - NOTO_BASE) * 1.03
	return x * 1.04, y


def jitter(x, y, seed):
	"""A hand never puts a point exactly where it meant to."""
	h = math.sin(x * 12.9898 + y * 78.233 + seed) * 43758.5453
	a = (h - math.floor(h)) * math.tau
	return x + math.cos(a) * 7, y + math.sin(a) * 7


def tilt(pts, seed):
	"""Each stroke a degree or two off true, about its middle, the way a hand drifts."""
	h = math.sin(seed * 91.17) * 43758.5453
	angle = math.radians(((h - math.floor(h)) - 0.5) * 5)
	cx = sum(p[0] for p in pts) / len(pts)
	cy = sum(p[1] for p in pts) / len(pts)
	c, s = math.cos(angle), math.sin(angle)
	return [(cx + (p[0] - cx) * c - (p[1] - cy) * s, cy + (p[0] - cx) * s + (p[1] - cy) * c) + tuple(p[2:]) for p in pts]


def spline(points, closed):
	"""Catmull–Rom through the points, sampled every few units, with the pen width at each sample."""
	pts = list(points)
	if closed:
		ext = [pts[-1]] + pts + [pts[0], pts[1]]
	else:
		first = tuple(2 * a - b for a, b in zip(pts[0][:2], pts[1][:2])) + (pts[0][2],)
		last = tuple(2 * a - b for a, b in zip(pts[-1][:2], pts[-2][:2])) + (pts[-1][2],)
		ext = [first] + pts + [last]
	out = []
	for i in range(1, len(ext) - 2):
		p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
		c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
		c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
		n = max(2, int(math.dist(p1[:2], p2[:2]) / 5))
		for k in range(n):
			t = k / n
			m = 1 - t
			out.append((
				m**3 * p1[0] + 3 * m * m * t * c1[0] + 3 * m * t * t * c2[0] + t**3 * p2[0],
				m**3 * p1[1] + 3 * m * m * t * c1[1] + 3 * m * t * t * c2[1] + t**3 * p2[1],
				p1[2] + (p2[2] - p1[2]) * t,
			))
	if not closed:
		out.append(pts[-1])
	else:
		out.append(out[0])
	return out


def circle(x, y, r, n=20):
	return [(x + r * math.cos(i * math.tau / n), y + r * math.sin(i * math.tau / n)) for i in range(n)]


def hull(points):
	pts = sorted(set(points))
	if len(pts) < 3:
		return pts

	def cross(o, a, b):
		return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

	lower, upper = [], []
	for p in pts:
		while len(lower) >= 2 and cross(lower[-2], lower[-1], p) <= 0:
			lower.pop()
		lower.append(p)
	for p in reversed(pts):
		while len(upper) >= 2 and cross(upper[-2], upper[-1], p) <= 0:
			upper.pop()
		upper.append(p)
	return lower[:-1] + upper[:-1]


def stroke_polygons(stroke, nib, seed):
	closed = isinstance(stroke, dict)
	raw = tilt(stroke['pts'] if closed else stroke, seed)
	pts = []
	for i, p in enumerate(raw):
		x, y = to_shantell(*jitter(p[0], p[1], seed + i))
		end = not closed and i in (0, len(raw) - 1)
		pts.append((x, y, p[2] if len(p) > 2 else (BULB if end else 1.0)))
	samples = spline(pts, closed)
	polys = []
	for a, b in zip(samples, samples[1:]):
		ca = circle(a[0], a[1], nib * a[2] / 2)
		cb = circle(b[0], b[1], nib * b[2] / 2)
		polys.append(hull(ca + cb))
	return polys


def outline_from_drawing(strokes, nib, seed, stretch=None):
	polys = []
	for k, s in enumerate(strokes):
		polys += stroke_polygons(s, nib, seed + k * 101)
	if stretch:
		lo, hi = stretch
		polys = [[(x, 52 + (y - lo) * (CAP - 52) / (hi - lo)) for x, y in p] for p in polys]
	return union(polys)


def union(polys):
	c = pyclipper.Pyclipper()
	c.AddPaths([[(round(x * SCALE), round(y * SCALE)) for x, y in p] for p in polys if len(p) > 2], pyclipper.PT_SUBJECT, True)
	shapes = c.Execute(pyclipper.CT_UNION, pyclipper.PFT_NONZERO, pyclipper.PFT_NONZERO)
	return [[(x / SCALE, y / SCALE) for x, y in s] for s in shapes]


def drawing_extent(strokes):
	ys = [to_shantell(p[0], p[1])[1] for s in strokes for p in (s['pts'] if isinstance(s, dict) else s)]
	return min(ys), max(ys)


# --- Fallback for letters with no drawing: Noto Sans Georgian Thin, traced with the same nib. ---


class Flatten(BasePen):
	def __init__(self, glyphSet):
		super().__init__(glyphSet)
		self.paths, self.cur = [], []

	def _moveTo(self, p):
		self.cur = [p]

	def _lineTo(self, p):
		self.cur.append(p)

	def _qCurveToOne(self, a, b):
		p0 = self.cur[-1]
		for i in range(1, 13):
			t = i / 12
			m = 1 - t
			self.cur.append((m * m * p0[0] + 2 * m * t * a[0] + t * t * b[0], m * m * p0[1] + 2 * m * t * a[1] + t * t * b[1]))

	def _closePath(self):
		if len(self.cur) > 2:
			self.paths.append(self.cur)
		self.cur = []

	_endPath = _closePath


def outline_from_noto(skeleton, name, scale, nib):
	pen = Flatten(skeleton.getGlyphSet())
	skeleton.getGlyphSet()[name].draw(pen)
	merged = union([[(x * scale * 1.04, y * scale) for x, y in p] for p in pen.paths])
	if not merged:
		return []
	o = pyclipper.PyclipperOffset(arc_tolerance=0.4 * SCALE)
	o.AddPaths([[(round(x * SCALE), round(y * SCALE)) for x, y in p] for p in merged], pyclipper.JT_ROUND, pyclipper.ET_CLOSEDPOLYGON)
	grow = (nib - 27 * scale) / 2  # 27: Noto Thin's stem
	return [[(x / SCALE, y / SCALE) for x, y in s] for s in o.Execute(grow * SCALE)]


# --- Outlines to TrueType ---


def simplify(pts, tol):
	"""Douglas–Peucker on a closed polygon: drops the points a curve can do without."""

	def dp(seg):
		if len(seg) < 3:
			return seg
		(ax, ay), (bx, by) = seg[0], seg[-1]
		dx, dy = bx - ax, by - ay
		n = math.hypot(dx, dy) or 1
		far, idx = 0, 0
		for i in range(1, len(seg) - 1):
			d = abs((seg[i][0] - ax) * dy - (seg[i][1] - ay) * dx) / n
			if d > far:
				far, idx = d, i
		if far <= tol:
			return [seg[0], seg[-1]]
		return dp(seg[: idx + 1])[:-1] + dp(seg[idx:])

	half = len(pts) // 2
	out = dp(pts[: half + 1])[:-1] + dp(pts[half:] + [pts[0]])[:-1]
	out = [(round(x), round(y)) for x, y in out]
	return [p for i, p in enumerate(out) if p != out[i - 1]]


def draw_smooth(pen, pts):
	"""
	The polygon as a quadratic B-spline: points off-curve, so the outline runs smooth through their
	midpoints. Sharp turns stay on-curve, and long straight runs get an on-curve point near each end so
	they stay straight instead of bowing into their neighbours.
	"""
	n = len(pts)
	marked = []
	for i, p in enumerate(pts):
		a, b = pts[i - 1], pts[(i + 1) % n]
		v1 = (p[0] - a[0], p[1] - a[1])
		v2 = (b[0] - p[0], b[1] - p[1])
		cos = (v1[0] * v2[0] + v1[1] * v2[1]) / ((math.hypot(*v1) * math.hypot(*v2)) or 1)
		marked.append((p, cos < math.cos(math.radians(50))))
		seg = math.hypot(*v2)
		if seg > 30:
			for t in (6 / seg, 1 - 6 / seg):
				marked.append(((round(p[0] + v2[0] * t), round(p[1] + v2[1] * t)), True))
	if not any(on for _, on in marked):
		pen.qCurveTo(*[p for p, _ in marked], None)
		pen.closePath()
		return
	start = next(i for i, (_, on) in enumerate(marked) if on)
	marked = marked[start:] + marked[:start]
	pen.moveTo(marked[0][0])
	offs = []
	for p, on in marked[1:]:
		if not on:
			offs.append(p)
		elif offs:
			pen.qCurveTo(*offs, p)
			offs = []
		else:
			pen.lineTo(p)
	if offs:
		pen.qCurveTo(*offs, marked[0][0])
	pen.closePath()


def to_glyph(shapes, slant):
	"""Shapes placed on their sidebearing and slanted; returns the glyph and its advance."""
	k = math.tan(math.radians(slant))
	shapes = [[(x + y * k, y) for x, y in s] for s in shapes]
	xs = [x for s in shapes for x, _ in s]
	shift = SIDE - min(xs)
	advance = round(max(xs) - min(xs) + 2 * SIDE)
	tt = TTGlyphPen(None)
	for s in shapes:
		pts = simplify([(x + shift, y) for x, y in s], 1.0)
		if len(pts) < 3:
			continue
		pts.reverse()  # TrueType outer contours run clockwise
		draw_smooth(tt, pts)
	return tt.glyph(), advance


def georgian(cp):
	return 0x10A0 <= cp <= 0x10FF or 0x1C90 <= cp <= 0x1CBF or 0x2D00 <= cp <= 0x2D2F


def outline_for(cp, nib, skeleton, noto_cmap, scale):
	ch = chr(cp)
	if ch in LETTERS:
		return outline_from_drawing(LETTERS[ch], nib, cp)
	if 0x1C90 <= cp <= 0x1CBF:  # Mtavruli: the small letter, stretched to cap height
		small = chr(cp - 0x1C90 + 0x10D0)
		if small in LETTERS:
			return outline_from_drawing(LETTERS[small], nib, cp - 0x1C90 + 0x10D0, drawing_extent(LETTERS[small]))
	if cp in noto_cmap:
		return outline_from_noto(skeleton, noto_cmap[cp], scale, nib)
	return []


def main():
	noto, src, out = sys.argv[1], sys.argv[2], sys.argv[3]
	font = TTFont(src)
	if any(georgian(cp) for cp in font.getBestCmap()):
		sys.exit(f'{src} already has Georgian; run this on the upstream Shantell file')
	nib = NIB['ExtraBold' if 'ExtraBold' in src else 'SemiBold']
	slant = -font['post'].italicAngle
	skeleton = instantiateVariableFont(TTFont(noto), {'wght': 100, 'wdth': 100})
	scale = font['OS/2'].sxHeight / skeleton['OS/2'].sxHeight
	noto_cmap = skeleton.getBestCmap()
	order = font.getGlyphOrder()
	glyf, hmtx = font['glyf'], font['hmtx']
	added = {}
	for cp in sorted(c for c in noto_cmap if georgian(c)):
		shapes = outline_for(cp, nib, skeleton, noto_cmap, scale)
		if not shapes:
			continue
		name = f'uni{cp:04X}'
		glyph, advance = to_glyph(shapes, slant)
		order.append(name)
		glyf[name] = glyph
		glyph.recalcBounds(glyf)
		hmtx[name] = (advance, glyph.xMin)
		if 'vmtx' in font:
			font['vmtx'][name] = (font['vhea'].advanceHeightMax, 0)
		added[cp] = name
	font.setGlyphOrder(order)
	for table in font['cmap'].tables:
		if table.isUnicode():
			table.cmap.update(added)
	if 'GDEF' in font and font['GDEF'].table.GlyphClassDef:
		for name in added.values():
			font['GDEF'].table.GlyphClassDef.classDefs[name] = 1
	font['OS/2'].ulUnicodeRange1 |= 1 << 26  # Georgian
	font.save(out)
	print(out, len(added), 'Georgian glyphs')


if __name__ == '__main__':
	main()
