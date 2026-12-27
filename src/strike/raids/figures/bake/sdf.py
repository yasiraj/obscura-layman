"""A small sculpting kit: distance fields on a grid, surface nets, decimation. Metres, Y up, forward -Z."""
import numpy as np, bpy
f32 = np.float32
V = lambda *a: np.array(a, dtype=np.float64)
unit = lambda v: np.asarray(v, float) / np.linalg.norm(v)

def frame(z, y):
    """Rotation whose rows are the local axes: z along the first vector, y close to the second."""
    z = unit(z); x = unit(np.cross(y, z)); return np.array([x, np.cross(z, x), z])

def noise(x, y, z, seed=0):
    """Smooth value noise in -1..1"""
    x, y, z = np.broadcast_arrays(x, y, z)
    i, j, k = (np.floor(a).astype(np.int64) for a in (x, y, z))
    u, v, w = x - i, y - j, z - k
    u, v, w = (t * t * t * (t * (t * 6 - 15) + 10) for t in (u, v, w))
    def h(a, b, c):
        n = (a * 73856093) ^ (b * 19349663) ^ (c * 83492791) ^ (seed * 2654435761 & 0x7FFFFFFF)
        n = (n ^ (n >> 13)) * 1274126177 & 0x7FFFFFFF
        n = (n ^ (n >> 15)) * 668265263 & 0x7FFFFFFF
        return ((n ^ (n >> 14)) & 0xFFFF) / 32767.5 - 1
    r = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                r = r + h(i + a, j + b, k + c) * (u if a else 1 - u) * (v if b else 1 - v) * (w if c else 1 - w)
    return r

ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def smin(a, b, k):
    if k <= 0: return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * .25
smax = lambda a, b, k: -smin(-a, -b, k)

# ---- shapes: each returns (function, low corner, high corner)
def ball(c, r, rot=None):
    c = np.asarray(c, float); r = np.broadcast_to(np.asarray(r, float), 3)
    def f(x, y, z):
        x, y, z = x - c[0], y - c[1], z - c[2]
        if rot is not None: x, y, z = (rot[i, 0] * x + rot[i, 1] * y + rot[i, 2] * z for i in range(3))
        a = np.sqrt((x / r[0]) ** 2 + (y / r[1]) ** 2 + (z / r[2]) ** 2)
        b = np.sqrt((x / r[0] ** 2) ** 2 + (y / r[1] ** 2) ** 2 + (z / r[2] ** 2) ** 2)
        return a * (a - 1) / np.maximum(b, 1e-6)
    R = r if rot is None else np.full(3, r.max())
    return f, c - R, c + R

def cone(a, b, ra, rb, flat=None, bulge=0, at=.4):
    """A limb from a to b. flat = (direction, factor): the cross-section is that much thinner that way."""
    a, b = np.asarray(a, float), np.asarray(b, float); ab = b - a; L = ab @ ab
    def f(x, y, z):
        x, y, z = x - a[0], y - a[1], z - a[2]
        t = np.clip((x * ab[0] + y * ab[1] + z * ab[2]) / L, 0, 1)
        x, y, z = x - t * ab[0], y - t * ab[1], z - t * ab[2]
        k = 1
        if flat is not None:
            d = unit(flat[0]); q = x * d[0] + y * d[1] + z * d[2]; k = flat[1]
            e = q / k - q; x, y, z = x + e * d[0], y + e * d[1], z + e * d[2]
        r = ra + (rb - ra) * t
        if bulge: r = r + bulge * np.exp(-((t - at) / .22) ** 2)
        d = np.sqrt(x * x + y * y + z * z) - r
        return d * (min(k, 1) if k != 1 else 1)
    m = max(ra, rb) + abs(bulge)
    return f, np.minimum(a, b) - m, np.maximum(a, b) + m

def box(c, half, r=.004, rot=None, bend=0):
    """Rounded box. bend curves the x-y sheet backwards (+z) with |x|, to follow a chest."""
    c = np.asarray(c, float); h = np.asarray(half, float)
    def f(x, y, z):
        x, y, z = x - c[0], y - c[1], z - c[2]
        if rot is not None: x, y, z = (rot[i, 0] * x + rot[i, 1] * y + rot[i, 2] * z for i in range(3))
        if bend: z = z - bend * x * x
        qx, qy, qz = np.abs(x) - h[0] + r, np.abs(y) - h[1] + r, np.abs(z) - h[2] + r
        return np.sqrt(np.maximum(qx, 0) ** 2 + np.maximum(qy, 0) ** 2 + np.maximum(qz, 0) ** 2) + np.minimum(np.maximum(qx, np.maximum(qy, qz)), 0) - r
    R = h.copy(); R[2] += abs(bend) * h[0] ** 2
    if rot is not None: R = np.abs(rot.T) @ R
    return f, c - R, c + R

def tube(pts, r, flat=None):
    """Capsules through points; r is one radius or one per point."""
    r = np.broadcast_to(r, len(pts))
    parts = [cone(pts[i], pts[i + 1], r[i], r[i + 1], flat) for i in range(len(pts) - 1)]
    def f(x, y, z):
        d = parts[0][0](x, y, z)
        for p in parts[1:]: d = np.minimum(d, p[0](x, y, z))
        return d
    return f, np.min([p[1] for p in parts], 0), np.max([p[2] for p in parts], 0)

def ring(c, axis, R, r):
    c = np.asarray(c, float); ax = unit(axis)
    def f(x, y, z):
        x, y, z = x - c[0], y - c[1], z - c[2]
        q = x * ax[0] + y * ax[1] + z * ax[2]; e = np.sqrt(np.maximum(x * x + y * y + z * z - q * q, 0))
        return np.sqrt((e - R) ** 2 + q * q) - r
    return f, c - R - r, c + R + r

mirror = lambda s: ((lambda x, y, z: s[0](-x, y, z)), V(-s[2][0], s[1][1], s[1][2]), V(-s[1][0], s[2][1], s[2][2]))

class Vol:
    def __init__(s, lo, hi, h):
        s.h = h; s.lo = np.asarray(lo, float)
        s.n = np.ceil((np.asarray(hi, float) - s.lo) / h).astype(int) + 1
        s.ax = [(s.lo[i] + h * np.arange(s.n[i])).astype(f32) for i in range(3)]
        s.F = np.full(s.n, .5, f32)
    def cut(s, lo, hi, pad):
        a = np.clip(np.floor((np.asarray(lo) - pad - s.lo) / s.h).astype(int), 0, s.n)
        b = np.clip(np.ceil((np.asarray(hi) + pad - s.lo) / s.h).astype(int) + 1, 0, s.n)
        sl = tuple(slice(a[i], b[i]) for i in range(3))
        return sl, (s.ax[0][sl[0]][:, None, None], s.ax[1][sl[1]][None, :, None], s.ax[2][sl[2]][None, None, :])
    def add(s, shape, k=0, both=False):
        f, lo, hi = shape; sl, p = s.cut(lo, hi, k + .02 + 3 * s.h)
        s.F[sl] = smin(s.F[sl], f(*p), k)
        return s.add(mirror(shape), k) if both else s
    def sub(s, shape, k=0, both=False):
        f, lo, hi = shape; sl, p = s.cut(lo, hi, k + 3 * s.h)
        s.F[sl] = smax(s.F[sl], -f(*p), k)
        return s.sub(mirror(shape), k) if both else s
    def keep(s, fn, k=0):
        """Intersect with a field given everywhere."""
        s.F = smax(s.F, fn(s.ax[0][:, None, None], s.ax[1][None, :, None], s.ax[2][None, None, :]), k).astype(f32); return s
    def push(s, fn, band=.03):
        """Raise the surface by fn(x, y, z) metres."""
        i = np.nonzero(np.abs(s.F) < band)
        s.F[i] -= fn(*(s.ax[a][i[a]].astype(np.float64) for a in range(3))).astype(f32); return s
    def soften(s, n=1):
        for _ in range(n):
            for a in range(3):
                F = s.F; G = F.copy(); q = [slice(None)] * 3; l = q.copy(); r = q.copy()
                q[a] = slice(1, -1); l[a] = slice(0, -2); r[a] = slice(2, None)
                G[tuple(q)] = .5 * F[tuple(q)] + .25 * (F[tuple(l)] + F[tuple(r)]); s.F = G
        return s
    def at(s, p, far=.5):
        q = (np.asarray(p) - s.lo) / s.h; ok = np.all((q >= 0) & (q < s.n - 1.001), 1)
        q = np.clip(q, 0, s.n - 1.001); i = q.astype(int); t = q - i; r = 0
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1):
                    r = r + s.F[i[:, 0] + a, i[:, 1] + b, i[:, 2] + c] * np.abs(1 - a - t[:, 0]) * np.abs(1 - b - t[:, 1]) * np.abs(1 - c - t[:, 2])
        return np.where(ok, r, far)
    def slope(s, p, e=None):
        e = e or s.h; g = np.stack([s.at(p + np.eye(3)[a] * e) - s.at(p - np.eye(3)[a] * e) for a in range(3)], 1)
        return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
    def mesh(s):
        F = s.F; I = F < 0; n = np.array(F.shape)
        for a in range(3):  # never leave a hole at the edge of the grid
            q = [slice(None)] * 3
            for e in (0, -1): q[a] = e; I[tuple(q)] = False
        c = sum(I[a:n[0] - 1 + a, b:n[1] - 1 + b, d:n[2] - 1 + d].astype(np.int8) for a in (0, 1) for b in (0, 1) for d in (0, 1))
        cells = np.stack(np.nonzero((c > 0) & (c < 8)), 1)
        ids = np.full(n, -1, np.int32); ids[tuple(cells.T)] = np.arange(len(cells))
        tot = np.zeros((len(cells), 3)); cnt = np.zeros(len(cells))
        for a in range(3):
            o = [x for x in range(3) if x != a]
            for u in (0, 1):
                for v in (0, 1):
                    e = np.zeros(3, int); e[o[0]] = u; e[o[1]] = v; p = cells + e; q = p.copy(); q[:, a] += 1
                    fa, fb = F[tuple(p.T)], F[tuple(q.T)]; m = I[tuple(p.T)] != I[tuple(q.T)]
                    t = np.where(m, fa / np.where(np.abs(fa - fb) < 1e-9, 1, fa - fb), 0); t = np.clip(t, 0, 1)
                    w = e.astype(float) + np.eye(3)[a] * t[:, None]; tot += w * m[:, None]; cnt += m
        pts = s.lo + (cells + tot / cnt[:, None]) * s.h
        faces = []
        for a in range(3):
            b, c = (a + 1) % 3, (a + 2) % 3
            q = [slice(None)] * 3; r = q.copy(); q[a] = slice(0, -1); r[a] = slice(1, None)
            A, B = I[tuple(q)], I[tuple(r)]; e = np.stack(np.nonzero(A != B), 1)
            e = e[(e[:, b] > 0) & (e[:, c] > 0)]
            eb, ec = np.eye(3, dtype=int)[b], np.eye(3, dtype=int)[c]
            g = [ids[tuple((e - eb - ec).T)], ids[tuple((e - ec).T)], ids[tuple(e.T)], ids[tuple((e - eb).T)]]
            quad = np.stack(g, 1); flip = B[tuple(e.T)]; quad[flip] = quad[flip][:, ::-1]; faces.append(quad)
        f = np.concatenate(faces); f = f[(f >= 0).all(1)]
        d0 = np.linalg.norm(pts[f[:, 0]] - pts[f[:, 2]], axis=1) < np.linalg.norm(pts[f[:, 1]] - pts[f[:, 3]], axis=1)
        tri = np.concatenate([f[d0][:, [0, 1, 2]], f[d0][:, [0, 2, 3]], f[~d0][:, [0, 1, 3]], f[~d0][:, [1, 2, 3]]])
        return pts, tri

def to_blender(P, T, name='m'):
    me = bpy.data.meshes.new(name); me.vertices.add(len(P)); me.vertices.foreach_set('co', np.asarray(P, f32).ravel())
    me.loops.add(len(T) * 3); me.loops.foreach_set('vertex_index', np.asarray(T, np.int32).ravel())
    me.polygons.add(len(T)); me.polygons.foreach_set('loop_start', np.arange(0, len(T) * 3, 3, dtype=np.int32))
    me.update(calc_edges=True); ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob); return ob

def reduce(P, T, target, keep=None):
    """Quadric decimation to about `target` triangles. keep: 0..1 per vertex, how much to protect."""
    if len(T) <= target: return P, T
    ob = to_blender(P, T); m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = target / len(T); m.use_collapse_triangulate = True
    if keep is not None:
        g = ob.vertex_groups.new(name='k'); q = np.round(1 + np.clip(1 - keep, 0, 1) * 19).astype(int)
        for v in range(21):
            i = np.nonzero(q == v)[0]
            if len(i): g.add(i.tolist(), v / 20, 'REPLACE')
        m.vertex_group = 'k'; m.vertex_group_factor = .0015  # additive, so it must stay far below the shape term
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); me = ev.to_mesh(); me.calc_loop_triangles()
    p = np.empty(len(me.vertices) * 3, f32); me.vertices.foreach_get('co', p)
    t = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', t)
    ev.to_mesh_clear(); d = ob.data; bpy.data.objects.remove(ob); bpy.data.meshes.remove(d)
    return p.reshape(-1, 3).astype(float), t.reshape(-1, 3)
