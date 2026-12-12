"""Metre-based geometry in east/north/up coordinates. No rendering dependencies."""
import math
from .terrain import height_at


def add(a, b):
    return tuple(x + y for x, y in zip(a, b))


def sub(a, b):
    return tuple(x - y for x, y in zip(a, b))


def scale(a, s):
    return tuple(x * s for x in a)


def dot(a, b):
    return sum(x * y for x, y in zip(a, b))


def lerp(a, b, t):
    return add(a, scale(sub(b, a), t))


def length(points):
    return sum(math.dist(a, b) for a, b in zip(points, points[1:]))


def segment_distance(p1, q1, p2, q2):
    """Closest distance of two finite 3-D segments, including degenerate segments."""
    d1, d2, r = sub(q1, p1), sub(q2, p2), sub(p1, p2)
    a, e = dot(d1, d1), dot(d2, d2)
    clamp = lambda x: max(0., min(1., x))
    if a < 1e-12 and e < 1e-12:
        return math.dist(p1, p2)
    if a < 1e-12:
        s, t = 0., clamp(dot(d2, r) / e)
    else:
        c = dot(d1, r)
        if e < 1e-12:
            t, s = 0., clamp(-c / a)
        else:
            b, f = dot(d1, d2), dot(d2, r)
            den = a * e - b * b
            s = clamp((b * f - c * e) / den) if den > 1e-12 else 0.
            t = (b * s + f) / e
            if t < 0:
                t, s = 0., clamp(-c / a)
            elif t > 1:
                t, s = 1., clamp((b - c) / a)
    return math.dist(lerp(p1, q1, s), lerp(p2, q2, t))


def seabed(x, y, depth):
    return -depth + 0.55 * math.sin(x / 18) * math.cos(y / 16)


def collision(scene, a, b, radius=0.7, underwater=True):
    """Capsule sweep against capsule structures and a sampled analytic seabed.

    Structural sweeps are analytic. Seabed sampling at <=0.4 m is an explicit
    approximation for this smooth synthetic terrain, not arbitrary terrain CCD.
    """
    for p in (a, b):
        if abs(p[0]) + radius > 64 or abs(p[1]) + radius > 56:
            return 'boundary'
        if underwater and p[2] > -0.25:
            return 'surface'
    for obj in scene['obstacles']:
        margin=radius+obj['radius']
        if any(max(a[k],b[k])+margin < min(obj['a'][k],obj['b'][k]) or min(a[k],b[k])-margin > max(obj['a'][k],obj['b'][k]) for k in range(3)):
            continue
        if segment_distance(a, b, obj['a'], obj['b']) < radius + obj['radius']:
            return obj['id']
    n = max(1, math.ceil(math.dist(a, b) / .4))
    for i in range(n + 1):
        p = lerp(a, b, i / n)
        if p[2] - radius < (height_at(scene['terrain'],p[0],p[1]) if scene.get('terrain') else seabed(p[0],p[1],scene['depth'])):
            return 'seabed'
    return None
