"""Sculpts every piece and writes ../pieces.ts. Needs numpy and bpy.
Run: python bake.py            everything, about a minute
     python bake.py jacket hair only pieces whose name contains a word; the rest come from the last full bake."""
import sys, os, time, json, zlib, base64, pickle, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
from mathutils.bvhtree import BVHTree
T0 = time.time(); HERE = os.path.dirname(os.path.abspath(__file__))
NB = len(BONES) + 2; IX['gun'] = len(BONES); IX['band'] = len(BONES) + 1

def skin_source():
    """Blender's heat weights on a plain body; every garment borrows from it."""
    v = Vol(V(-.62, -.01, -.24), V(.62, 1.80, .22), .0065); body(v, .006); v.add(cone(WR - D2 * .02, hand(0, 0, .09), .030, .034), .01, True); v.add(cone(hand(0, 0, .09), hand(0, 0, .18), .034, .02), .01, True)
    v.add(cone((0, 1.50, .016), (0, 1.60, .0), .058, .06), .02); v.add(scalp(0)); v.add(ball(H(0, -4, 3), R3(5.6, 7, 6)), .02)
    v.add(cone(ANK, (.116, .035, -.12), .045, .035), .02, True); v.add(ball((.108, .05, .045), .042), .02, True)
    P, T = v.mesh(); P, T = reduce(P, T, 14000); ob = to_blender(P, T, 'body')
    arm = bpy.data.armatures.new('a'); ao = bpy.data.objects.new('a', arm); bpy.context.collection.objects.link(ao); bpy.context.view_layer.objects.active = ao; bpy.ops.object.mode_set(mode='EDIT')
    pos = {b[0]: b[1] for b in BONES}; seg = [('hips', pos['hips'], V(0, 1.06, .006)), ('spine', pos['spine'], pos['chest']), ('chest', pos['chest'], V(0, 1.46, .02)), ('neck', pos['neck'], pos['head']), ('head', pos['head'], V(0, 1.76, 0))]
    for n, s in (('R', 1), ('L', -1)):
        m = V(s, 1, 1); seg += [('clav' + n, pos['clav' + n], SH * m), ('arm' + n, SH * m, EL * m), ('fore' + n, EL * m, WR * m), ('hand' + n, WR * m, hand(0, 0, .17) * m), ('thigh' + n, HIP * m, KNEE * m), ('shin' + n, KNEE * m, ANK * m), ('foot' + n, ANK * m, TOE * m), ('toe' + n, TOE * m, V(.118, .03, -.16) * m)]
    for n, a, b in seg: e = arm.edit_bones.new(n); e.head = a; e.tail = b
    bpy.ops.object.mode_set(mode='OBJECT'); bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); ao.select_set(True); bpy.context.view_layer.objects.active = ao
    bpy.ops.object.parent_set(type='ARMATURE_AUTO'); W = np.zeros((len(P), NB)); g = [IX[x.name] for x in ob.vertex_groups]
    for i, vert in enumerate(ob.data.vertices):
        for q in vert.groups: W[i, g[q.group]] = q.weight
    print('unweighted', (W.sum(1) < .01).sum()); E = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
    for _ in range(3):  # a little extra softness
        S = W.copy(); c = np.ones(len(P)); np.add.at(S, E[:, 0], W[E[:, 1]]); np.add.at(c, E[:, 0], 1); W = S / c[:, None]
    for o in (ob, ao): bpy.data.objects.remove(o)
    return P, T, W / np.maximum(W.sum(1, keepdims=True), 1e-6), BVHTree.FromPolygons(P.tolist(), T.tolist())

def borrow(P, src):
    SP, ST, SW, tree = src; W = np.zeros((len(P), NB))
    for i, p in enumerate(P):
        c, n, f, d = tree.find_nearest(p); a, b, e = SP[ST[f]]; c = np.array(c)
        ab, ae, ac = b - a, e - a, c - a; d00, d01, d11, d20, d21 = ab @ ab, ab @ ae, ae @ ae, ac @ ab, ac @ ae; q = d00 * d11 - d01 * d01 or 1; v = (d11 * d20 - d01 * d21) / q; w = (d00 * d21 - d01 * d20) / q
        t = ST[f]; W[i] = SW[t[0]] * (1 - v - w) + SW[t[1]] * v + SW[t[2]] * w
    return np.maximum(W, 0)
def halves(W):
    """Give the crook of elbows and knees to a bone that turns half as far, so they keep their volume."""
    for a, b, h in (('arm', 'fore', 'elbow'), ('thigh', 'shin', 'knee')):
        for s in 'RL':
            i, j, k = IX[a + s], IX[b + s], IX[h + s]; m = 2 * np.minimum(W[:, i], W[:, j]); W[:, k] += m; W[:, i] -= m / 2; W[:, j] -= m / 2
    return W
def pair(P, a, b, w):
    W = np.zeros((len(P), NB)); W[:, IX[a]] = 1 - w; W[:, IX[b]] += w; return W
def seg_t(P, a, b): ab = b - a; return ((P - a) @ ab) / (ab @ ab)
def hand_weights(P):
    W = np.zeros((len(P), NB)); chains = [('thumb', [hand(*p) for p in THUMB], (.0155, .0125, .011))] + [(n, [hand(*p) for p in finger(n)[0]], finger(n)[1]) for n in FING]
    d = np.full((len(P), 5), 9.); 
    for c, (n, p, r) in enumerate(chains):
        for i in range(3): t = np.clip(seg_t(P, p[i], p[i + 1]), 0, 1); d[:, c] = np.minimum(d[:, c], np.linalg.norm(P - p[i] - t[:, None] * (p[i + 1] - p[i]), axis=1) - r[i])
    best = d.argmin(1)
    for c, (n, p, r) in enumerate(chains):
        m = best == c; x = P[m]; ax = [(x - p[i]) @ unit(p[min(i + 1, 3)] - p[max(i - 1, 0)]) for i in range(3)]
        w0 = ss(-.010, .008, ax[0]) if n != 'thumb' else ss(-.010, .022, ax[0]); w1 = ss(-.0055, .0055, ax[1]); w2 = ss(-.005, .005, ax[2])
        W[m, IX['handR']] = 1 - w0
        for i, w in enumerate((w0 * (1 - w1), w0 * w1 * (1 - w2), w0 * w1 * w2)): W[m, IX[n + str(i) + 'R']] = w
    t = (P - WR) @ D2; f = ss(-.004, -.045, t); W *= (1 - f)[:, None]; W[:, IX['foreR']] += f; e = ss(-.215, -.262, t); W[:, IX['foreR']] -= e * f; W[:, IX['elbowR']] += e * f; return W
def head_weights(P, lids=True):
    W = np.zeros((len(P), NB)); y = (P[:, 1] - 1.662) * 100; f = (ZC - P[:, 2]) * 100; ax = np.abs(P[:, 0]) * 100
    h = ss(1.500, 1.585, P[:, 1] - .35 * (P[:, 2] - .01) * (P[:, 2] < .01)); W[:, IX['neck']] = 1 - h
    line = -7.1 + 4.1 * ss(7.6, .5, f); wide = .05 + 2.0 * ss(0, 2.2, np.hypot(np.maximum(ax - 2.4, 0), np.maximum(7.4 - f, 0) * .8)); j = ss(-wide, wide, line - y) * ss(.5, 4.5, f) * ss(-13.6, -11.2, y - .25 * (f - 6)) * ss(7.4, 6.0, ax)
    W[:, IX['jaw']] = h * j; W[:, IX['head']] = h * (1 - j)
    if lids:
        for s, n in ((1, 'lidR'), (-1, 'lidL')):
            q = P - EYE * V(s, 1, 1); r = np.linalg.norm(q, axis=1); w = ss(.0250, .0175, r) * ss(.0010, .0032, q[:, 1]) * ss(.0118, .0068, q[:, 1]) * (q[:, 2] < 0) * ss(.0165, .0125, np.abs(q[:, 0])); W *= (1 - w)[:, None]; W[:, IX[n]] = w
    return W
def weigh(p, P, src):
    k, n, y = p['bone'], p['name'], P[:, 1]; one = lambda b: pair(P, b, b, np.zeros(len(P)))
    if n.startswith('head') and n != 'headset' or n in ('balaclava', 'eyeband'): return head_weights(P)
    if k == 'face': return head_weights(P, False)
    if k == 'jawmix': return pair(P, 'head', 'jaw', ss(1.60, 1.56, y) * .6)
    if k == 'teeth': return pair(P, 'head', 'jaw', (y < 1.5915) * 1.)
    if k == 'eye': return one('eyeR')
    if k == 'hairmix': return pair(P, 'chest', 'head', .30 + .70 * ss(1.44, 1.62, y))
    if k: return one(k)
    if n in ('gloves', 'hands'): return hand_weights(P)
    if n in ('boots', 'bootsSole', 'shoes', 'shoesSole'):
        W = pair(P, 'footR', 'shinR', ss(.085, .165, y)); t = ss(-.085, -.125, P[:, 2]) * ss(.12, .07, y); W *= (1 - t)[:, None]; W[:, IX['toeR']] += t; return W
    if n == 'kneepads': return one('kneeR')
    if n == 'belt': return pair(P, 'hips', 'spine', .15 * ss(.98, 1.02, y))
    if n == 'holster': return pair(P, 'thighR', 'hips', ss(.86, .97, y) * .8)
    if n in ('carrier', 'pouches', 'radio'):
        W = pair(P, 'spine', 'chest', ss(1.05, 1.22, y)); s = ss(1.40, 1.48, y) * .35
        for q, m in (('clavR', P[:, 0] > 0), ('clavL', P[:, 0] <= 0)): W[:, IX[q]] = s * m
        W[:, IX['chest']] -= s; return W
    if n == 'scarf': return pair(P, 'chest', 'neck', ss(1.45, 1.52, y) * .7)
    W = borrow(P, src)
    if 'legs' == p['mat']: W[:, [IX[b] for b in IX if b[:-1] in ('arm', 'fore', 'hand', 'clav')]] = 0
    else: W[:, [IX[b] for b in IX if b[:-1] in ('thigh', 'shin', 'foot', 'hand') or b == 'head']] *= .9 if p['mat'] in ('top', 'shirt') else 1
    if p['mat'] in ('top', 'shirt') : W[:, [IX['handR'], IX['handL'], IX['head']]] = 0
    return halves(W / np.maximum(W.sum(1, keepdims=True), 1e-6))

TAC = ['jacket', 'cargo', 'boots', 'bootsSole', 'gloves', 'carrier', 'pouches', 'radio', 'belt', 'holster', 'kneepads', 'scarf', 'helmet', 'headset', 'rails', 'goggles', 'lens']
OFF = ['coat', 'undershirt', 'slacks', 'boots']; CM = ['openshirt', 'tee', 'slacks', 'shoes']; CF = ['cardigan', 'ftee', 'fslacks', 'shoes']
NEAR = {**{n: TAC for n in TAC + ['chinstrap', 'balaclava', 'marks', 'marksBlue', 'cap']}, **{n: OFF for n in ('coat', 'undershirt')}, 'slacks': CM, 'openshirt': CM, 'tee': CM, 'shoes': CM, 'shoesSole': CM, 'hands': CM, 'cardigan': CF, 'ftee': CF, 'fslacks': CF, 'sweater': ['collarshirt', 'slacks'], 'collarshirt': ['sweater'], 'blouse': ['camisole', 'fslacks'], 'camisole': ['blouse'], 'headD': ['bob'], 'headE': ['curls'], 'headA': ['crop'], 'headB': ['crop'], 'headC': []}
HIDE = {'jacket': ['carrier', 'gloves', 'cargo'], 'cargo': ['boots', 'jacket'], 'undershirt': ['coat'], 'tee': ['openshirt', 'slacks'], 'ftee': ['cardigan', 'fslacks'], 'collarshirt': ['sweater'], 'camisole': ['blouse'], 'slacks': [], 'marks': [], 'pouches': ['carrier'], 'openshirt': [], 'boots': ['cargo']}

def finish(p, P, T, src):
    vols = [p['vol']] + [PIECES[n]['vol'] for n in NEAR.get(p['name'], []) if n != p['name'] and n in PIECES]
    if HIDE.get(p['name']):
        inside = np.zeros(len(P), bool)
        for n in HIDE[p['name']]:
            if n in PIECES: inside |= PIECES[n]['vol'].at(P) < (-.020 if n == 'carrier' else -.0035 if p['mat'] == 'shirt' else -.007)
        T = T[~inside[T].all(1)]; used = np.unique(T); re = np.full(len(P), -1); re[used] = np.arange(len(used)); P, T = P[used], re[T]
    N = p['vol'].slope(P, p['vol'].h * 1.0); N[np.linalg.norm(N, axis=1) < .5] = (0, -1, 0); occ = 0
    for d, w in ((.006, .22), (.014, .30), (.032, .30), (.07, .26)):
        q = P + N * d; F = np.min([v.at(q) for v in vols], 0); occ = occ + w * np.clip((d - F) / d, 0, 1)
    ao = np.clip(1 - occ, .12, 1); tone = p['tone'](P) if p['tone'] else np.ones(len(P))
    if p['name'].startswith('head') and p['mat'] == 'skin' or p['name'] == 'eyeband':  # no deep shade at the rims of lids and lips, where it would smear
        q = np.abs(P) * (1, 1, 1) - (.0315, 1.662, .0845); near = np.maximum(ss(.024, .017, np.linalg.norm(q, axis=1)), np.exp(-((P[:, 0] / .032) ** 4 + ((P[:, 1] - 1.591) / .014) ** 4)) * (P[:, 2] < -.07)); ao = ao + (np.maximum(ao, .8) - ao) * near
    if p['name'].startswith('head') and p['mat'] == 'skin':  # the inside of the mouth is dark
        lip = ss(.0135, .0115, np.abs(P[:, 1] - 1.591)) * (np.abs(P[:, 0]) < .0235) * ss(.0060, .0095, P[:, 2] - (ZC - .0935 + 22 * P[:, 0] ** 2)) * (P[:, 2] < -.05); tone = tone * (1 - .88 * lip)
    W = weigh(p, P, src); J = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, J, 1); w = w / w.sum(1, keepdims=True); q = np.round(w * 60).astype(int); q[:, 0] += 60 - q.sum(1); J[q == 0] = 0
    order = np.full(len(P), -1); n = 0  # number vertices in order of first use
    flat = T.ravel(); _, first = np.unique(flat, return_index=True); seq = flat[np.sort(first)]; order[seq] = np.arange(len(seq)); return P[seq], N[seq], ao[seq], tone[seq], J[seq], q[seq], order[T]

def octa(N):
    n = N / np.abs(N).sum(1, keepdims=True); u = n[:, :2].copy(); m = n[:, 2] < 0; s = np.where(n[:, :2] >= 0, 1, -1); u[m] = ((1 - np.abs(n[:, 1::-1])) * s)[m]; return np.round(np.clip(u, -1, 1) * 127).astype(np.int8).view(np.uint8)
def index_code(T):
    t = T.ravel(); high = np.maximum.accumulate(np.concatenate([[-1], t]))[:-1] + 1; return (high - t).astype(np.uint16)
split = lambda a: np.concatenate([(a & 255).astype(np.uint8).ravel(), (a >> 8).astype(np.uint8).ravel()])
def morton_sort(P, T):
    c = P[T].mean(1); q = ((c - c.min(0)) / (np.ptp(c, 0).max() + 1e-9) * 63).astype(int); k = sum(((q[:, a] >> b) & 1) << (3 * b + a) for a in range(3) for b in range(6)); return T[np.argsort(k, kind='stable')]

CACHE = os.path.join(tempfile.gettempdir(), 'strike-figures.pickle')
MAKERS = {**{f: n for n, f in GARMENTS.items()}, boots: 'boots bootsSole', shoes: 'shoes shoesSole', rig: 'carrier pouches radio belt holster scarf', kneepads: 'kneepads', gloves: 'gloves', barehands: 'hands', shoulder_marks: 'marks marksBlue', helmet: 'helmet rails chinstrap', headset: 'headset', goggles: 'goggles lens', cap: 'cap', balaclava: 'balaclava eyeband', hairs: 'crop part curls receding bob tail beard', guns: 'carbine carbineGlass sidearm', band: 'band', face_parts: 'eyes teeth', **{head_maker(n): n for n in HEADS}}
ORDER = ' '.join(MAKERS.values()).split()
def encode(name, p, src):
    P, T = p['vol'].mesh(); keep = p['keep'](P) if p['keep'] else None; raw = len(T); out = []; put = lambda a: out.append(np.asarray(a, np.uint8).tobytes())
    if raw > p['tris'] * 14 and keep is None: P, T = reduce(P, T, p['tris'] * 6)
    A = reduce(P, T, p['tris'], keep); B = reduce(*A, p['far']); row = dict(n=name, m=MI[p['mat']], r=int(p['mirrored']), l=[])
    lo, hi = A[0].min(0) - .002, A[0].max(0) + .002; row['o'] = [round(float(x), 5) for x in lo]; row['s'] = round(float((hi - lo).max()), 5)
    for P, T in (A, B):
        P, N, ao, tone, J, W, T = finish(p, P, morton_sort(P, T), src)
        row['l'].append([len(P), len(T)]); q = np.clip(np.round((P - row['o']) / row['s'] * 16383), 0, 16383).astype(int)
        d = np.diff(q, axis=0, prepend=0); z = ((d << 1) ^ (d >> 31)).astype(np.uint16)
        for a in range(3): put(split(z[:, a]))
        put(octa(N).T.ravel()); put(np.round(ao * 255)); put(np.round(np.clip(tone * 128, 0, 255))); put(J.T.ravel()); put(W.T.ravel()); put(split(index_code(T)))
    print(f"{name:12} {raw:7} -> {len(A[1]):5} {len(B[1]):5}  {time.time() - T0:5.1f}s", flush=True); return row, b''.join(out)
def main():
    words = sys.argv[1:]; done = pickle.load(open(CACHE, 'rb')) if words and os.path.exists(CACHE) else {}
    want = [n for n in ORDER if not done or n not in done or any(w in n for w in words)]
    need = {m for n in want for m in [n, *NEAR.get(n, []), *HIDE.get(n, [])]}
    for f, names in MAKERS.items():
        if need & set(names.split()): f()
    print('sculpted', round(time.time() - T0, 1)); src = skin_source()
    for n in want: done[n] = encode(n, PIECES[n], src)
    pickle.dump(done, open(CACHE, 'wb')); table = [done[n][0] for n in ORDER]; blob = b''.join(done[n][1] for n in ORDER)
    data = zlib.compress(blob, 9); names = [b[0] for b in BONES] + ['gun', 'band']; size = len(blob)
    bones = [[*(round(float(x), 5) for x in b[1]), b[2]] for b in BONES] + [[0, 0, 0, -1], [0, 0, 0, -1]]; J = lambda v: json.dumps(v, separators=(',', ':'))
    out = os.path.join(HERE, '..', 'pieces.ts'); raw = '\n// prettier-ignore\nexport const '
    open(out, 'w').write('// Written by bake/bake.py. Original sculpts; do not edit by hand.' + raw + 'materials = ' + J(MAT) + ' as const' + raw + 'boneNames = ' + J(names) + raw + 'bones = ' + J(bones) + raw + 'table: { n: string; m: number; r: number; o: number[]; s: number; l: number[][] }[] = ' + J(table) + raw + "data = '" + base64.b64encode(data).decode() + "'\n")
    print('triangles', [sum(r['l'][k][1] * (1 + r['r']) for r in table) for k in (0, 1)], 'raw', size, 'packed', len(data), 'file', os.path.getsize(out), round(time.time() - T0, 1), 's')
main()
