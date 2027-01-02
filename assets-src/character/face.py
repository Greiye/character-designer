"""The face as one atlas: cells for each eye, each brow and the mouth. Neutral is the source's own paint, seen from the front.

Everything here counts in tenths of a thousandth of her height: column X = (x + 0.06) * 10000, row Y = (0.915 - y) * 10000.
Cells of her right side are laid out mirrored on her head, so an eye and its twin share every number below.
"""
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

WIDE, HIGH, TOP, SIZE = 1200, 850, 0.915, 1024
MIRROR = 1184  # X of a point and of its twin add up to this on the painted face
# slot: cell (columns, rows) in the atlas, first row in it, cells in a row, window on the face X0, X1, Y0, Y1
CELLS = {'eye': ((256, 160), 0, 4, (650, 1150, 180, 492.5)), 'brow': ((192, 96), 640, 5, (670, 1045, 45, 232.5)), 'mouth': ((160, 96), 832, 6, (427, 739.5, 645, 832.5))}
EYES = ('open', 'closed', 'happy', 'half', 'wide', 'angry', 'sad')
BROWS = ('flat', 'up', 'low', 'angry', 'sad')
MOUTHS = ('neutral', 'smile', 'frown', 'smirk', 'grin', 'laugh', 'oh', 'shout', 'grit', 'talk_a', 'talk_e', 'talk_u')
# her left eye, right eye, left brow, right brow, mouth
EXPRESSIONS = {
    'neutral': ('open', 'open', 'flat', 'flat', 'neutral'), 'happy': ('open', 'open', 'up', 'up', 'smile'), 'laugh': ('happy', 'happy', 'up', 'up', 'laugh'),
    'angry': ('angry', 'angry', 'angry', 'angry', 'grit'), 'sad': ('sad', 'sad', 'sad', 'sad', 'frown'), 'surprised': ('wide', 'wide', 'up', 'up', 'oh'),
    'smug': ('half', 'half', 'up', 'low', 'smirk'), 'wink': ('open', 'happy', 'up', 'flat', 'grin'), 'shout': ('angry', 'angry', 'angry', 'angry', 'shout'),
    'sleepy': ('closed', 'closed', 'flat', 'flat', 'neutral')}
SLOTS = ('Eye_L', 'Eye_R', 'Brow_L', 'Brow_R', 'Mouth')

ACROSS, DOWN = np.meshgrid(np.arange(WIDE) + 0.5, np.arange(HIGH) + 0.5)


def curve(points, x):
    """A smooth line through a few points."""
    from scipy.interpolate import PchipInterpolator
    p = np.array(points, float)
    return PchipInterpolator(p[:, 0], p[:, 1], extrapolate=False)(np.clip(x, p[0, 0], p[-1, 0]))


def polygon(points, scale=4):
    im = Image.new('L', (WIDE * scale, HIGH * scale))
    ImageDraw.Draw(im).polygon([(x * scale, y * scale) for x, y in points], fill=255)
    return np.asarray(im.resize((WIDE, HIGH), Image.BOX)) / 255


def look(image, x, y):
    at = [np.clip(y, 0, HIGH) - 0.5, np.clip(x, 0, WIDE) - 0.5]
    if image.ndim == 2:
        return ndimage.map_coordinates(image, at, order=1, mode='nearest')
    return np.stack([ndimage.map_coordinates(image[..., c], at, order=1, mode='nearest') for c in range(image.shape[2])], -1)


def flipped(image):
    return look(image, MIRROR - ACROSS, DOWN)


def spread(color, on):
    """The color of the nearest painted pixel, so that edges do not mix with the skin."""
    near = ndimage.distance_transform_edt(~on, return_distances=False, return_indices=True)
    return color[tuple(near)]


def cut(color, inside, test, soft=1.2):
    on = ndimage.binary_opening(ndimage.binary_closing(inside & test, iterations=3), iterations=1)
    part, n = ndimage.label(on)
    on = part == 1 + np.argmax(ndimage.sum(on, part, range(1, n + 1)))
    on = ndimage.binary_fill_holes(on)
    return spread(color, ndimage.binary_erosion(on, iterations=2)), ndimage.gaussian_filter(on.astype(float), soft)


# Her left eye, as painted: upper edge and lower edge of the lashes, and the lower lid.
UPPER = [(716, 338), (752, 300), (765, 283), (800, 267), (850, 257), (920, 254), (980, 259), (1020, 269), (1045, 281), (1074, 299)]
LASH = [(716, 338), (748, 319), (780, 308), (850, 303), (930, 305), (1008, 311), (1074, 299)]
LID = [(716, 338), (760, 365), (785, 391), (830, 396), (920, 396), (955, 390), (990, 360), (1030, 330), (1074, 299)]
WING = [(1006, 308), (1076, 296), (1024, 336), (990, 364), (966, 388), (946, 391), (976, 352)]


def base(front):
    """Her left eye and brow, and the right ones with what the locks hide taken from the left."""
    bright, warm = front.sum(-1), front[..., 0] - front[..., 2]
    x, y = ACROSS, DOWN
    eye_box = polygon([(706, 340), (745, 285), (790, 255), (850, 245), (930, 243), (1000, 252), (1050, 272), (1078, 298), (1030, 340), (985, 382), (955, 402), (780, 402), (752, 372), (738, 335)]) > 0.5
    left = cut(front, eye_box, (warm < 36) | (bright < 400))
    brow_box = polygon([(688, 158), (700, 130), (760, 90), (900, 90), (985, 108), (1000, 128), (1000, 152)]) > 0.5
    brow = cut(front, brow_box, bright < 430)
    fade = np.clip((1000 - x) / 60, 0, 1)
    thin = 100 + 40 * (1 - fade) ** 1.6  # the end under the lock, drawn to a point
    brow = brow[0], brow[1] * np.where(x > 940, np.clip((y - thin) / 2, 0, 1), 1)
    both = []
    for (color, alpha), box, test, edge in ((left, eye_box, (warm < 36) | (bright < 400), 262), (brow, brow_box, bright < 430, 318)):
        mine = cut(front, (flipped(box.astype(float)) > 0.5) & (x > edge - 30), test)
        side = np.clip((x - edge) / 24, 0, 1)
        both.append((mine[0] * side[..., None] + flipped(color) * (1 - side[..., None]), mine[1] * side + flipped(alpha) * (1 - side)))
    return {'Eye_L': left, 'Eye_R': tuple(flipped(a) for a in both[0]), 'Brow_L': brow, 'Brow_R': tuple(flipped(a) for a in both[1])}


def over(below, above):
    (c0, a0), (c1, a1) = below, above
    a = a1 + a0 * (1 - a1)
    return (c1 * a1[..., None] + c0 * (a0 * (1 - a1))[..., None]) / np.maximum(a, 1e-6)[..., None], a


def stroke(top, bottom, color):
    """Closed lashes: a band between two lines, in the color of her lashes."""
    on = np.clip(DOWN - curve(top, ACROSS) + 0.5, 0, 1) * np.clip(curve(bottom, ACROSS) - DOWN + 0.5, 0, 1)
    on[(ACROSS < top[0][0]) | (ACROSS > top[-1][0])] = 0
    return np.broadcast_to(color, on.shape + (3,)).copy(), on


def eye(paint, kind):
    color, alpha = paint
    if kind == 'open':
        return paint
    lash_color = np.median(color[(DOWN > 265) & (DOWN < 295) & (ACROSS > 800) & (ACROSS < 980)], 0)
    if kind == 'closed':
        return stroke([(722, 340), (760, 360), (820, 377), (890, 380), (960, 364), (1020, 334), (1074, 306)], [(722, 348), (760, 381), (820, 403), (890, 407), (960, 394), (1020, 364), (1074, 315)], lash_color)
    if kind == 'happy':
        return stroke([(726, 378), (752, 340), (800, 308), (870, 292), (940, 301), (1000, 328), (1066, 372)], [(726, 386), (752, 364), (800, 336), (870, 322), (940, 331), (1000, 359), (1066, 382)], lash_color)
    t = np.clip((ACROSS - 716) / (1074 - 716), 0, 1)
    arch = np.sin(np.pi * np.clip((ACROSS - 716) / 330, 0, 1)) ** 0.8
    move, grow = {'half': (38 * np.clip(t * 5, 0, 1) ** 0.7, 1), 'wide': (-14 - 16 * arch, 1.27), 'angry': (34 * (1 - t) ** 1.2 * np.clip(t * 6, 0.45, 1) - 2, 1), 'sad': (-16 * (1 - t) ** 1.5 + 30 * np.clip(t, 0, 0.8) ** 1.5, 1)}[kind]
    k = np.clip((1060 - ACROSS) / 190, 0, 1)
    move = move * k * k * (3 - 2 * k)  # the outer corner stays
    upper, lash, lid = (curve(p, ACROSS) for p in (UPPER, LASH, LID))
    wing = polygon(WING)
    # The ball keeps its paint; the lashes slide over it. A wider eye shows it taller.
    low = 396
    src = np.maximum(low - (low - DOWN) / grow, lash + 5)
    src = np.where(DOWN > low, DOWN, src)
    ball = ndimage.gaussian_filter((((alpha > 0.5) & (DOWN > lash + 2)) & ~(wing > 0.5)).astype(float), 1)
    ball_color = spread(color, (ball > 0.6) & (DOWN > lash + 4) & (DOWN < 384) | ((DOWN >= 384) & (alpha > 0.5)))
    edge = lash + move
    shape = look(ball, ACROSS, src) * np.clip(DOWN - edge + 3, 0, 1)
    hidden = look(alpha, ACROSS, DOWN - move)
    lashes = ((alpha > 0.5) & ((DOWN <= lash + 1) | (wing > 0.5))).astype(float)
    lashes = ndimage.gaussian_filter(lashes, 1)
    lash_paint = spread(color, (lashes > 0.8) & (color.sum(-1) < 200))
    return over((look(ball_color, ACROSS, src), shape), (look(lash_paint, ACROSS, DOWN - move), np.minimum(look(lashes, ACROSS, DOWN - move), hidden) * np.clip(lid + 3 - DOWN, 0, 1)))


def brow(paint, kind):
    color, alpha = paint
    t = np.clip((ACROSS - 697) / 303, 0, 1)
    move = {'flat': 0 * t, 'up': -18 - 12 * np.sin(np.pi * t), 'low': 16 + 0 * t, 'angry': 38 * (1 - t) ** 1.1 - 8, 'sad': -32 * (1 - t) ** 1.2 + 12 * t}[kind]
    return look(color, ACROSS, DOWN - move), look(alpha, ACROSS, DOWN - move)


def mouth(front, kind):
    """The mouth as painted, or a new one in the colors of her skin and lips."""
    skin = np.median(front[690:700, 540:620].reshape(-1, 3), 0)
    line = front[700:714, 550:610].reshape(-1, 3)
    line = line[np.argsort(line.sum(1))[:60]].mean(0)
    if kind == 'neutral':
        on = polygon([(518, 699), (645, 699), (645, 716), (518, 716)])
        rest = skin + (front[[696, 719]].mean(0) - skin)[None]
        gone = np.clip((rest.sum(-1) - front.sum(-1)) / max((skin - line).sum(), 1), 0, 1) * on
        return np.broadcast_to(line, front.shape).copy(), gone
    dark = line * [0.80, 0.62, 0.62]
    cx, n = 582, 4
    im = Image.new('RGBA', (WIDE * n, HIGH * n), tuple(int(v) for v in line) + (0,))
    d = ImageDraw.Draw(im)
    rgb = lambda c: tuple(int(v) for v in np.clip(c, 0, 255)) + (255,)
    xs = np.linspace(-1, 1, 61)

    def drawn(points, wide=6.0, color=dark):
        """A line that runs out thin at both ends."""
        p = np.array(points, float)
        s = np.linspace(0, 1, len(p))
        r = wide / 2 * (0.35 + 0.65 * np.sin(np.pi * s) ** 0.5)
        for (x, y), q in zip(p, r):
            d.ellipse([(x - q) * n, (y - q) * n, (x + q) * n, (y + q) * n], fill=rgb(color))

    dense = np.linspace(-1, 1, 500)
    if kind in ('smile', 'frown', 'smirk'):
        bend = {'smile': lambda u: 11 - 17 * np.abs(u) ** 2, 'frown': lambda u: -5 + 14 * np.abs(u) ** 2, 'smirk': lambda u: 5 - 5 * u - 19 * np.clip(u, 0, 1) ** 2 + 2 * np.clip(-u, 0, 1) ** 2}[kind]
        half = {'smile': 62, 'frown': 46, 'smirk': 54}[kind]
        drawn([(cx + half * u, 707 + bend(u)) for u in dense], 5.5)
    else:
        # half width, upper edge, lower edge (rows from the line), and how much teeth and tongue show
        half, up, down, teeth, tongue = {
            'grin': (62, lambda u: -4 - 8 * u ** 2, lambda u: -12 + 36 * (1 - u ** 2) ** 0.8, 0.62, 0), 'laugh': (62, lambda u: -10 - 6 * u ** 2, lambda u: -16 + 74 * (1 - np.abs(u) ** 2.2) ** 0.75, 0.20, 0.36),
            'oh': (23, lambda u: 8 - 31 * (1 - u ** 2) ** 0.5, lambda u: 8 + 31 * (1 - u ** 2) ** 0.5, 0, 0.25), 'shout': (50, lambda u: 8 - 32 * (1 - np.abs(u) ** 3) ** 0.5, lambda u: 8 + 68 * (1 - np.abs(u) ** 3) ** 0.5, 0.14, 0.36),
            'grit': (48, lambda u: 6 - 15 * (1 - np.abs(u) ** 5) ** 0.5 + 3 * u ** 2, lambda u: 6 + 14 * (1 - np.abs(u) ** 5) ** 0.5 + 5 * u ** 2, 1, 0), 'talk_a': (36, lambda u: 6 - 17 * (1 - u ** 2) ** 0.6, lambda u: 6 + 36 * (1 - u ** 2) ** 0.6, 0.20, 0.32),
            'talk_e': (46, lambda u: 2 - 8 * (1 - u ** 2) ** 0.6, lambda u: 2 + 19 * (1 - u ** 2) ** 0.7, 0.55, 0), 'talk_u': (17, lambda u: 6 - 18 * (1 - u ** 2) ** 0.5, lambda u: 6 + 18 * (1 - u ** 2) ** 0.5, 0, 0)}[kind]
        X, a, b = cx + half * xs, 707 + up(xs), 707 + down(xs)
        ring = [*zip(X, a), *zip(X[::-1], b[::-1])]
        inside = Image.new('L', im.size)
        ImageDraw.Draw(inside).polygon([(x * n, y * n) for x, y in ring], fill=255)
        fill = Image.new('RGBA', im.size, rgb([116, 46, 50]))
        f = ImageDraw.Draw(fill)
        deep = b.max() - a.min()
        if tongue:
            r = half * 0.72
            f.ellipse([(cx - r) * n, (b.max() - deep * tongue) * n, (cx + r) * n, (b.max() + deep * 0.5) * n], fill=rgb([212, 112, 106]))
        if teeth:
            edge = a + np.minimum(deep * teeth, b - a)
            f.polygon([(x * n, y * n) for x, y in [*zip(X, a - 4), *zip(X[::-1], edge[::-1])]], fill=rgb([248, 240, 234]))
        if kind == 'grit':
            f.line([(x * n, y * n) for x, y in zip(X, (a + b) / 2)], fill=rgb([196, 168, 162]), width=2 * n)
        im.paste(fill, (0, 0), inside)
        d = ImageDraw.Draw(im)
        loop = [*zip(cx + half * dense, 707 + up(dense)), *zip(cx + half * dense[::-1], 707 + down(dense[::-1]))]
        for x, y in loop:
            d.ellipse([(x - 2) * n, (y - 2) * n, (x + 2) * n, (y + 2) * n], fill=rgb(dark * 0.82))
    small = np.asarray(im.convert('RGBa').resize((WIDE, HIGH), Image.BOX).convert('RGBA')).astype(float)
    alpha = small[..., 3] / 255
    return spread(small[..., :3], alpha > 0.9), alpha


def cell(paint, slot):
    (wide, high), _, _, (x0, x1, y0, y1) = CELLS[slot]
    color, alpha = paint
    n = 3
    x, y = np.meshgrid(x0 + (np.arange(wide * n) + 0.5) / (wide * n) * (x1 - x0), y0 + (np.arange(high * n) + 0.5) / (high * n) * (y1 - y0))
    mean = lambda a: a.reshape(high, n, wide, n, -1).mean((1, 3))
    return np.dstack([mean(look(color, x, y)), mean(look(alpha, x, y)) * 255]).clip(0, 255).astype(np.uint8)


def atlas(front):
    """The picture, and where each slot's cells are."""
    paints = base(front)
    picture = np.zeros((SIZE, SIZE, 4), np.uint8)
    places = {}

    def put(slot, kind, name, number, paint):
        (wide, high), first, across, _ = CELLS[kind]
        x, y = number % across * wide, first + number // across * high
        c = cell(paint, kind)
        c[[0, -1], :, 3] = 0
        c[:, [0, -1], 3] = 0
        picture[y:y + high, x:x + wide] = c
        places.setdefault(slot, {})[name] = [x, y]

    for i, side in enumerate('LR'):
        for k, name in enumerate(EYES):
            put('Eye_' + side, 'eye', name, 8 * i + k, eye(paints['Eye_' + side], name))
        for k, name in enumerate(BROWS):
            put('Brow_' + side, 'brow', name, 5 * i + k, brow(paints['Brow_' + side], name))
    for k, name in enumerate(MOUTHS):
        put('Mouth', 'mouth', name, k, mouth(front, name))
    return picture, places


def sheet(places):
    """What a game needs: how far to move each slot's texture, for every cell and every expression."""
    shift = {s: {n: [(x - next(iter(c.values()))[0]) / SIZE, (y - next(iter(c.values()))[1]) / SIZE] for n, (x, y) in c.items()} for s, c in places.items()}
    return {'size': SIZE, 'slots': shift, 'expressions': {k: dict(zip(SLOTS, v)) for k, v in EXPRESSIONS.items()}, 'blink': {'Eye_L': 'closed', 'Eye_R': 'closed'}, 'talk': ['talk_a', 'talk_e', 'talk_u']}


def grid():
    return ACROSS / 1e4 - 0.06, TOP - DOWN / 1e4


def under(front, at):
    """Which points of the head lie under the painted eyes, brows and mouth, and the locks' shadow beside them."""
    on = sum(a for _, a in base(front).values())
    on = np.maximum(on, flipped(on))
    on = np.maximum(on, polygon([(515, 694), (648, 694), (648, 720), (515, 720)]))
    for x in ((915, 1075), (MIRROR - 1075, MIRROR - 915)):
        on = np.maximum(on, polygon([(x[0], 20), (x[1], 20), (x[1], 200), (x[0], 200)]))
    on = ndimage.binary_dilation(on > 0.1, iterations=7)
    return (look(on.astype(float), (at[:, 0] + 0.06) * 1e4, (TOP - at[:, 1]) * 1e4) > 0.5) & (at[:, 2] > 0.02)


def cell_of(slot):
    return CELLS[slot.split('_')[0].lower()][0]


def painted(picture, places, slot):
    """Where on the head any cell of a slot has paint."""
    (w, h), (x0, x1, y0, y1) = cell_of(slot), box(slot)
    on = np.max([picture[y:y + h, x:x + w, 3] for x, y in places[slot].values()], 0) > 5
    row, col = np.nonzero(on)
    u = (col + 0.5) / w
    return x0 + (1 - u if slot.endswith('_R') else u) * (x1 - x0), y1 - (row + 0.5) / h * (y1 - y0)


def uv(slot, places, p):
    (w, h), (x0, x1, y0, y1), (x, y) = cell_of(slot), box(slot), next(iter(places[slot].values()))
    u = (p[..., 0] - x0) / (x1 - x0)
    return np.stack([(x + (1 - u if slot.endswith('_R') else u) * w) / SIZE, (y + (y1 - p[..., 1]) / (y1 - y0) * h) / SIZE], -1)


def box(slot):
    """The window of a slot on the head: x0, x1, y0, y1 in her units. Right ones are mirrored."""
    kind = slot.split('_')[0].lower()
    x0, x1, y0, y1 = CELLS[kind][3]
    if slot.endswith('_R'):
        x0, x1 = MIRROR - x1, MIRROR - x0
    return x0 / 1e4 - 0.06, x1 / 1e4 - 0.06, TOP - y1 / 1e4, TOP - y0 / 1e4


if __name__ == '__main__':
    import sys
    front = np.load(sys.argv[1])['color'][50:]
    picture, places = atlas(front)
    im = Image.fromarray(picture)
    im.save(sys.argv[2])
    back = Image.new('RGB', im.size, (238, 194, 170))
    back.paste(im, (0, 0), im)
    back.save(sys.argv[2].replace('.png', '-skin.png'))
