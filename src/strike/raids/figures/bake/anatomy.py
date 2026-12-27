"""Original anatomy: skeleton, heads, hands and the bare body that clothes are fitted over."""
from sdf import *

# ---------------------------------------------------------------- skeleton (right = +X)
D = unit((.70, -.714, 0)); D2 = unit((.69, -.70, -.16))
SH = V(.180, 1.408, .008); EL = SH + .282 * D; WR = EL + .252 * D2
HIP, KNEE, ANK, TOE = V(.094, .925, .004), V(.102, .505, -.006), V(.108, .092, .022), V(.118, .03, -.115)
EYE = V(.0315, 1.662, -.0845)
HR = frame(D2, (.70, .69, 0))  # rows: thumb-ward, back of hand, fingers
if HR[0][2] > 0: HR[0] *= -1
hand = lambda a, b, c: WR + a * HR[0] + b * HR[1] + c * HR[2]
FING = {  # knuckle, lengths, radii, splay
    'index': ((.027, .003, .091), (.043, .025, .022), (.0092, .0082, .0072), .07),
    'middle': ((.007, .005, .095), (.047, .029, .022), (.0094, .0084, .0073), .01),
    'ring': ((-.013, .003, .090), (.043, .027, .022), (.0089, .0079, .0070), -.05),
    'little': ((-.031, -.002, .080), (.034, .020, .019), (.0079, .0070, .0062), -.13),
}
def finger(n):
    k, l, r, s = FING[n]; p = [np.array(k)]; bend = .10
    for i, L in enumerate(l):
        p.append(p[-1] + L * np.array([np.sin(s), -np.sin(bend) * np.cos(s), np.cos(bend) * np.cos(s)])); bend += .13
    return p, r
THUMB = [np.array(q) for q in ((.020, -.010, .022), (.047, -.021, .056), (.061, -.028, .086), (.068, -.031, .112))]
BONES = [('hips', V(0, .965, 0), -1), ('spine', V(0, 1.075, .006), 0), ('chest', V(0, 1.235, .012), 1), ('neck', V(0, 1.475, .02), 2),
         ('head', V(0, 1.578, .004), 3), ('jaw', V(0, 1.632, -.002), 4), ('eyeR', EYE, 4), ('eyeL', EYE * V(-1, 1, 1), 4), ('lidR', EYE, 4), ('lidL', EYE * V(-1, 1, 1), 4)]
def side(n, s):
    m = V(s, 1, 1); i0 = len(BONES); add = lambda name, p, parent: (BONES.append((name + n, p * m, parent)), len(BONES) - 1)[1]
    c = add('clav', V(.022, 1.428, -.012), 2); u = add('arm', SH, c); e = add('elbow', EL, u); f = add('fore', EL, u); h = add('hand', WR, f)
    q = h
    for i in range(3): q = add('thumb%d' % i, hand(*THUMB[i]), q)
    for g in FING:
        q = h; p, _ = finger(g)
        for i in range(3): q = add('%s%d' % (g, i), hand(*p[i]), q)
    t = add('thigh', HIP, 0); k = add('knee', KNEE, t); s_ = add('shin', KNEE, t); a = add('foot', ANK, s_); add('toe', TOE, a)
side('R', 1); side('L', -1)
IX = {b[0]: i for i, b in enumerate(BONES)}

# ---------------------------------------------------------------- heads
ZC = -.012
H = lambda x, y, f: V(x / 100, 1.662 + y / 100, ZC - f / 100)
R3 = lambda *r: np.array(r) / 100
def head(h=.0014, eye=1., jaw=1., chin=1., nose=1., nlen=0., brow=1., cheek=1., lip=1., age=0., fem=0., full=0., ears=True):
    v = Vol(H(-9.2, -17.5, 13), H(9.2, 13, -12.5), h)
    # H flips z, so build low/high corners explicitly
    v = Vol(V(-.092, 1.425, ZC - .13), V(.092, 1.792, ZC + .122), h)
    A = lambda s, k=0, both=False: v.add(s, k / 100, both)
    S = lambda s, k=0, both=False: v.sub(s, k / 100, both)
    A(ball(H(0, 3.1, -1.0), R3(7.1, 8.4, 9.4)))
    A(ball(H(0, 3.6, 3.2), R3(6.3, 6.2, 5.75)), 2.5)                       # forehead
    A(ball(H(0, -3.4, 2.6), R3(5.7 + .3 * full, 7.0, 5.7)), 2.5)           # face block
    A(ball(H(5.0, -.6, 3.4), R3(1.7, 2.6, 2.6)), 2.2, True)                # temple to cheek arch
    jx = 4.7 * jaw + .3 * full
    A(cone(H(5.3, -3.6, .6), H(jx, -7.3, 1.2), .012, .0125), 2.2, True)    # jaw branch
    A(cone(H(jx, -7.3, 1.2), H(1.5 * chin, -10.1, 7.2), .0125, .0125), 2.2, True)
    A(ball(H(0, -9.7, 7.3), R3(2.0 * chin, 1.55, 1.75)), 1.8)               # chin
    A(ball(H(0, -6.9, 5.4), R3(3.7, 2.9, 3.6)), 2.0)                      # dental arch
    A(ball(H(4.35, -2.75, 5.0), R3(1.9, 1.35, 1.75) * (.92 + .08 * cheek)), 1.9, True)  # cheekbone
    A(ball(H(3.4, -5.0, 5.4), R3(2.2, 2.4, 1.9) * (.94 + .1 * full + .04 * fem)), 1.8, True)
    A(cone(H(1.2, 1.35, 8.15), H(4.6, 1.75, 6.6), .0062 * brow, .0058 * brow), 1.5, True)  # brow ridge
    A(ball(H(4.5, -5.4, 3.2), R3(1.55, 2.5, 2.4) * (.96 + .1 * full)), 2.2, True)       # fills the cheek
    A(ball(H(0, 1.1, 7.7), R3(1.5, 1.1, 1.0)), 1.3)
    # neck
    nr = .0565 - .0105 * fem
    A(cone(H(0, -6, -2.4), H(0, -26, -4.4), nr, nr + .001, ((0, 0, 1), .98)), 2.2)
    A(cone(H(6.0, -5.0, -1.8), H(1.9, -18.5, 1.2), .011 - .003 * fem, .006 - .002 * fem), 2.2, True)
    if not fem: A(ball(H(0, -13.6, 2.7), R3(.9, 1.2, .8)), 2.0)
    # sockets
    S(ball(H(3.25, -.15, 9.15), R3(2.25, 1.35, 1.75)), 1.5, True)
    S(ball(H(1.55, -.05, 8.9), R3(.8, 1.0, .9)), 1.0, True)
    # nose
    w = nose
    A(cone(H(0, .55, 8.15), H(0, -3.1 - nlen, 10.1), .0056 * w, .0072 * w, ((1, 0, 0), .92)), 1.3)
    A(ball(H(0, -3.9 - nlen, 10.35), R3(.92 * w, .80, .92)), .9)
    A(ball(H(1.10 * w, -4.35 - nlen, 9.25), R3(.80 * w, .74, 1.05)), .6, True)
    A(cone(H(0, -4.6 - nlen, 10.1), H(0, -5.3, 9.0), .0042, .0036), .5)
    S(ball(H(.60 * w, -5.12 - nlen, 9.55), R3(.36 * w, .42, .55)), .2, True)
    S(tube([H(1.75 * w, -3.5 - nlen, 8.9), H(1.95 * w, -4.3 - nlen, 8.75), H(1.7 * w, -4.9 - nlen, 8.6)], .0013), .7, True)
    # lids: a shell over the eyeball, opened below
    e = H(3.15, 0, 7.25)
    A(ball(e, .0138), .55, True)
    # mouth
    A(ball(H(0, -6.3, 7.75), R3(2.2, 1.1, 1.3)), 1.3)
    up = [H(2.6, -7.05, 7.75), H(1.5, -6.76, 8.85), H(.55, -6.52, 9.3), H(0, -6.62, 9.3)]
    lo = [H(2.5, -7.12, 7.75), H(1.3, -7.55, 8.9), H(0, -7.72, 9.2)]
    for i in range(3): A(cone(up[i], up[i + 1], *[(.0018, .0034, .0038, .0036)[j] * (.72 + .28 * lip) for j in (i, i + 1)]), .5, True)
    for i in range(2): A(cone(lo[i], lo[i + 1], *[(.0018, .0041, .0050)[j] * (.72 + .28 * lip) for j in (i, i + 1)]), .5, True)
    S(tube([H(.28, -5.45, 9.95), H(.33, -6.1, 10.0)], .0016), .5, True)
    S(tube([H(-1.6, -8.75, 9.0), H(0, -8.8, 9.75), H(1.6, -8.75, 9.0)], .0040), 1.1)
    slit = [H(2.42, -7.09, 7.95), H(1.4, -7.13, 9.0), H(.5, -7.1, 9.7), H(0, -7.15, 9.72)]
    # folds and age
    g = .0009 + .0016 * age
    S(tube([H(2.0, -4.6, 9.2), H(2.75, -5.6, 8.65), H(3.15, -6.9, 7.9)], g), 1.0, True)
    if age:
        S(tube([H(2.1, -1.65, 8.5), H(3.2, -2.0, 8.35), H(4.3, -1.6, 7.6)], .0009 * age), .6, True)
        S(tube([H(-.35, 1.0, 9.6), H(-.38, 2.0, 9.5)], .0008 * age), .4, True)
    v.soften(1)
    # the lips are cut a little apart (the jaw closes them at rest) in front of a hollow mouth
    for q in (-.3, 0, .25, .5, .75, 1.0, 1.25): S(tube([p + V(0, 0, q / 100) for p in slit], [.0004, .0013, .0016, .0016]), .05, True)
    S(ball(H(0, -7.1, 6.3), R3(2.15, 1.05, 2.1)), .1)
    # eye openings cut sharp, after softening
    def almond(s):
        cx = s * e[0]
        def f(x, y, z):
            a = (x - cx) * s / .0150; dy = y - e[1]
            t = a + .16                       # the high point sits toward the nose
            top = (.0056 * eye) * np.maximum(1 - t * t, 0) ** .62 + .0007 * a; bot = -(.0047 * eye) * np.maximum(1 - (a - .12) ** 2, 0) ** .7 + .0007 * a
            return np.maximum(np.maximum(dy - top, bot - dy) * .85, z - (e[2] - .001))
        return f, V(cx - .016, e[1] - .008, e[2] - .02), V(cx + .016, e[1] + .008, e[2])
    for s in (1, -1): v.sub(almond(s), .0008)
    # upper lid crease
    for s in (1, -1):
        c = [V(s * (e[0] + dx), e[1] + dy, e[2] - dz) for dx, dy, dz in ((-.0125, .0042, .0085), (-.005, .0092, .0112), (.005, .0090, .0112), (.0135, .0032, .0085))]
        v.sub(tube(c, .0008), .0035)
    if ears:
        er = frame((.95, 0, -.33), (0, 1, .14)); o = H(7.0, -2.0, -1.2)
        q = lambda a, b, c: o + er.T @ (np.array([a, b, c]) / 100)
        A(ball(q(0, 0, .25), R3(1.75, 3.0, .45), er), .5, True)
        S(ball(q(.05, .25, 1.0), R3(1.05, 1.9, .85), er), .35, True)
        rim = [q(1.1, -.6, .55), q(1.35, .9, .75), q(1.0, 2.2, .85), q(.1, 2.75, .8), q(-1., 2.35, .85), q(-1.55, 1.1, .95), q(-1.45, -.4, .9), q(-.9, -1.7, .7), q(-.1, -2.5, .5)]
        s_ = np.sign((er.T @ V(1, 0, 0))[2]); rim = [q(-s_ * a, b, c) for a, b, c in ((-1.1, -.6, .5), (-1.3, .9, .6), (-1.0, 2.2, .75), (-.1, 2.75, .8), (1., 2.35, .9), (1.55, 1.1, 1.0), (1.45, -.4, .95), (.9, -1.7, .7), (.1, -2.5, .5))]
        A(tube(rim, .0024), .22, True)
        A(tube([q(-s_ * a, b, c) for a, b, c in ((-.2, 1.9, .6), (.75, 1.1, .65), (.75, -.3, .6), (.1, -1.1, .6))], .0022), .3, True)
        A(ball(q(s_ * .95, -.35, .75), R3(.4, .55, .4), er), .3, True)
        A(ball(q(-s_ * .2, -2.5, .45), R3(.7, .75, .38), er), .4, True)
        S(ball(q(s_ * .25, -.4, .75), R3(.55, .7, .7), er), .3, True)
    return v

# ---------------------------------------------------------------- hands
def hands(h=.0011, thick=0., nails=True, arm=False):
    pts = [hand(a, b, c) for a in (-.055, .095) for b in (-.055, .035) for c in (-.075, .205)] + ([EL - .055, EL + .055] if arm else [])
    v = Vol(np.min(pts, 0), np.max(pts, 0), h); t = thick; w = lambda p: hand(*p)
    v.add(cone(w((0, 0, -.07)), w((0, 0, .008)), .0275 + t, .0265 + t, (HR[1], .72)))
    if arm: v.add(cone(EL - D * .03, EL, .041, .0415)); v.add(cone(EL, WR - D2 * .055, .0415, .0290, bulge=.005, at=.30), .02); v.add(ball(EL + V(0, 0, .020), .022), .02)
    for a, b, c, d, r0, r1 in ((.016, -.002, .012, 'index', .0135, .0115), (.004, 0, .012, 'middle', .0135, .0120), (-.009, -.001, .012, 'ring', .0130, .0115), (-.018, -.004, .014, 'little', .0125, .0105)):
        v.add(cone(w((a, b, c)), w(FING[d][0]), r0 + t, r1 + t), .010)
    v.add(ball(w((.024, -.014, .036)), (.0165 + t, .0135 + t, .029 + t), HR), .010)
    v.add(ball(w((-.021, -.012, .042)), (.0125 + t, .0105 + t, .033 + t), HR), .010)
    v.sub(ball(w((.002, -.027, .055)), (.017, .0105, .026), HR), .010)
    for n in FING:
        p, r = finger(n); g = FING[n][2]
        q = Vol(np.min(pts, 0), np.max(pts, 0), h) if False else v
        for i in range(3): q.add(cone(w(p[i]), w(p[i + 1] - (0 if i < 2 else 1) * (p[3] - p[2]) * .28), r[i] + t, (r[i + 1] if i < 2 else r[2] * .93) + t), .0035 if i == 0 else .002)
        for i in (0, 1, 2): q.add(ball(w(p[i] + V(0, .0014, 0)), g[i] * (1.0 if i else 1.04) + t), .004)
        q.add(ball(w((p[0] + p[1]) / 2 + V(0, -.003, 0)), (g[0] * .85 + t, g[0] * .7 + t, .013), HR), .004)
        if nails and not t:
            d = p[3] - p[2]; c = p[2] + d * .60 + V(0, r[2] * .80, 0); fr = frame(HR.T @ d, HR[1])
            q.sub(ball(w(c), (r[2] * .78, .0009, .0062), fr), .0006); q.add(ball(w(c + V(0, -.0004, .0006)), (r[2] * .66, .0010, .0058), fr))
    v.add(cone(w(THUMB[0]), w(THUMB[1]), .0145 + t, .0118 + t), .012)
    v.add(cone(w(THUMB[1]), w(THUMB[2]), .0112 + t, .0102 + t), .004)
    v.add(cone(w(THUMB[2]), w(THUMB[2] + (THUMB[3] - THUMB[2]) * .72), .0104 + t, .0086 + t), .003)
    v.add(ball(w(THUMB[2] + V(.001, .002, 0)), .0112 + t), .004)
    if nails and not t:
        d = THUMB[3] - THUMB[2]; up = unit(V(.55, .75, 0) - unit(d) * (V(.55, .75, 0) @ unit(d))); c = THUMB[2] + d * .62 + up * .0081; fr = frame(HR.T @ d, HR.T @ up)
        v.sub(ball(w(c), (.0082, .0012, .0078), fr), .0008); v.add(ball(w(c - up * .0004), (.0068, .0011, .0070), fr))
    # tendons, knuckle creases
    if not t:
        for n in ('index', 'middle', 'ring', 'little'):
            v.add(tube([w(np.array(FING[n][0]) * V(.45, 1, .3) + V(0, .0085, 0)), w(np.array(FING[n][0]) + V(0, .0085, -.012))], .0016), .005)
            p, r = finger(n)
            for i in (1, 2):
                for o in (-.0022, .0022): v.sub(tube([w(p[i] + V(a, r[i] * np.sqrt(max(0, 1 - (a / r[i]) ** 2)) + .0011, o)) for a in (-.005, 0, .005)], .0004), .0012)
    return v

# ---------------------------------------------------------------- the body under the clothes
def body(v, g=0., fem=0., arms=True, legs=True, torso=True, low=.0):
    """Adds a body grown outward by g metres."""
    k = .05
    if torso:
        v.add(ball((0, .955, .006), (.168 + .008 * fem + g, .125 + g, .112 + g)))
        v.add(ball((0, 1.09, .002), (.143 - .016 * fem + g, .15 + g, .100 - .008 * fem + g)), k)
        v.add(ball((0, 1.268, .012), (.160 - .016 * fem + g, .195 + g, .112 - .012 * fem + g)), k)
        v.add(cone((-.128, 1.376, .012), (.128, 1.376, .012), .062 - .009 * fem + g, .062 - .009 * fem + g), .06)
        v.add(cone((.02, 1.485, .022), (.150, 1.412, .014), .046 - .008 * fem + g, .036 - .006 * fem + g), .04, True)
        v.add(cone((0, 1.46, .018), (0, 1.52, .016), .060 - .008 * fem + g, .056 - .008 * fem + g), .03)
        if fem: v.add(ball((.068, 1.262, -.066), (.058 + g, .062 + g, .052 + g)), .05, True)
        else: v.add(ball((.082, 1.315, -.062), (.082 + g, .060 + g, .046 + g)), .05, True)
        v.add(ball((.07, .915, .062), (.082 + g, .09 + g, .078 + g)), .04, True)
    if arms:
        s = 1 - .16 * fem
        v.add(cone(SH, EL, .0565 * s + g, .042 * s + g, bulge=.004, at=.35), .045, True)
        v.add(ball(SH + V(.006, -.012, 0), .053 * s + g), .04, True)
        v.add(cone(EL, WR, .0425 * s + g, .0275 * s + g, bulge=.005, at=.25), .02, True)
    if legs:
        s = 1 - .03 * fem
        v.add(cone(HIP + V(.002, .005, 0), KNEE, .089 * s + g, .055 * s + g, bulge=.004, at=.3), .035, True)
        v.add(cone(KNEE, ANK, .054 * s + g, .040 * s + g), .02, True)
        v.add(ball(KNEE + V(.004, -.14, .026), (.048 * s + g, .12 + g, .046 * s + g)), .03, True)
    return v
