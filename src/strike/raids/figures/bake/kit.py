"""Clothes, equipment, hair and weapons. Every piece is original and carries no marks or brands."""
from anatomy import *
MAT = ['skin', 'eye', 'hair', 'top', 'shirt', 'legs', 'boot', 'sole', 'glove', 'pad', 'rig', 'pouch', 'strap', 'metal', 'helmet', 'trim', 'mark', 'markb', 'gun', 'gunb', 'glass', 'mouth', 'lash', 'teeth', 'band']
MI = {m: i for i, m in enumerate(MAT)}
PIECES = {}
def piece(name, mat, vol, tris, far, bone=None, tone=None, keep=None, mirrored=False, inside=None):
    PIECES[name] = dict(name=name, mat=mat, vol=vol, tris=tris, far=far, bone=bone, tone=tone, keep=keep, mirrored=mirrored, inside=inside)
full = lambda h, y0=.0, y1=1.62, x=.62, z=.30: Vol(V(-x, y0, -z), V(x, y1, z), h)

# ---------------------------------------------------------------- cloth
def folds(seed, amp=.004):
    """Creases that gather at elbows, knees, waist and ankles and run across the limb."""
    joints = [(EL, .10, 1.0, D), (WR - D2 * .03, .07, .9, D2), (SH + V(-.05, -.09, 0), .08, .8, unit((1, -.2, 0))), (KNEE + V(0, -.02, 0), .13, .85, V(0, 1, 0)), (ANK + V(0, .07, 0), .09, 1.25, V(0, 1, 0)), (V(.06, .90, -.03), .10, .8, unit((.5, 1, 0)))]
    def f(x, y, z):
        s = np.sign(x); ax = np.abs(x); out = 0; w1 = noise(x * 9 + seed, y * 9, z * 9, seed); w2 = noise(x * 6, y * 6 + seed, z * 6, seed + 1)
        for c, r, a, d in joints:
            g = a * np.exp(-((ax - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2) / (r * r))
            t = (ax - c[0]) * d[0] + (y - c[1]) * d[1] + (z - c[2]) * d[2]
            n = noise(t * 25 + w1 * 1.1, s * 3 + w2 * .7 + ax * 4 * (1 - abs(d[0])), z * 7 + seed, seed + 2)
            out = out + g * ((1 - np.abs(n)) ** 2.2 - .35)
        broad = noise(x * 13 + w1, y * 5 + w2, z * 13, seed + 3)
        return amp * 1.9 * out + amp * .6 * ((1 - np.abs(broad)) ** 2 - .4)
    return f
def seams(*curves, depth=.0012, width=.0022):
    """Stitched grooves on planes: ('x', value) and so on, limited by a test."""
    def f(x, y, z):
        d = 0
        for axis, value, test in curves:
            q = {'x': x, 'y': y, 'z': z}[axis] - value; d = d - depth * np.exp(-(q / width) ** 2) * test(x, y, z)
        return d
    return f

def trousers(name, mat, g=.012, seed=3, cargo=True, taper=1., fem=0., hem=.075, tris=4200, far=900):
    v = full(.0042, .05, 1.08, .26, .24)
    v.add(ball((0, .955, .006), (.170 + .008 * fem + g, .13 + g, .114 + g))); v.add(ball((.07, .915, .058), (.084 + g, .092 + g, .078 + g)), .04, True)
    v.add(cone(HIP + V(.002, .005, 0), KNEE, .091 + g, (.060 + g) * taper, bulge=.004, at=.3), .035, True)
    v.add(cone(KNEE, V(.107, hem, .018), (.060 + g) * taper, (.050 + g) * taper), .03, True)
    v.add(ball(KNEE + V(.004, -.13, .022), (.050 + g, .13, .050 + g)), .03, True)
    if cargo:
        for s in (1, -1):
            v.add(box((s * (.186 + g), .70, .012), (.014, .088, .062), .010), .006); v.add(box((s * (.193 + g), .775, .012), (.013, .024, .066), .006), .002)
    v.push(folds(seed))
    if not cargo: v.push(seams(('z', .0, lambda x, y, z: np.abs(x) > .13), ('x', 0., lambda x, y, z: (z < 0) & (y > .86)), depth=.0014))
    v.keep(lambda x, y, z: np.maximum(y - 1.035, hem - y), .014).soften(1)
    piece(name, mat, v, tris, far)

def jacket(name, mat, g=.012, seed=1, fem=0., hem=.93, cuff=0., collar=.0, sleeve=1., openv=0., tris=6400, far=1100, amp=.004, loose=0., arm=0.):
    """hem: height of the lower edge. openv: depth of the neck opening. sleeve: 1 to the wrist."""
    v = full(.0040, .84, 1.60, .60, .22)
    body(v, g, fem, arms=False, legs=False); k = .045; s = 1 - .14 * fem
    if loose: v.add(cone((0, 1.18, .004), (0, hem, .004), .158 + g, .172 + g + loose, ((0, 0, 1), .70)), .05)
    v.add(cone(SH, EL, .056 * s + g - arm, .045 * s + g - arm, bulge=.004, at=.35), k, True); v.add(ball(SH + V(.006, -.012, 0), .054 * s + g - arm), .04, True)
    end = EL + (WR - EL) * (sleeve if sleeve > 0 else 0)
    if sleeve > 0: v.add(cone(EL, end + D2 * .02, .046 * s + g - arm, .034 * s + g * .8, bulge=.004, at=.25), .02, True)
    if collar: v.add(cone((0, 1.455, .022), (0, 1.455 + collar, .008), .071 - .008 * fem, .066 - .008 * fem), .02)
    if hem < .92: v.add(ball((0, .945, .006), (.193 + .006 * fem + g * .4, .16, .140 + g * .4)), .03); v.add(ball((.072, .905, .062), (.099 + g * .4, .10, .094 + g * .4)), .04, True)
    v.push(folds(seed, amp))
    if cuff: v.add(cone(end - D2 * .030, end + D2 * .004, .037 * s + g * .7, .036 * s + g * .7), .003, True)
    # neck hole and cut edges, rounded so that they stay clean
    top = 1.488 + collar * .55 - (.014 if sleeve == 0 and not collar else 0); v.keep(lambda x, y, z: y - top - .30 * (z - .01) - .10 * np.abs(x), .012)
    v.sub(cone((0, 1.43, .020), (0, 1.53, .006), .050 - .007 * fem, (.061 if collar else .072) - .007 * fem))
    if openv:
        low = 1.49 - openv; v.keep(lambda x, y, z: np.where(z < -.015, -(np.abs(x) - .058 * np.clip((y - low) / openv, 0, 1.3) ** .75) * .8 - .06 * (y < low), -.05), .008)
    c = end + D2 * .004
    def edge(x, y, z):
        q = (np.abs(x) - c[0]) * D2[0] + (y - c[1]) * D2[1] + (z - c[2]) * D2[2]
        near = np.abs(x) > .25
        return np.maximum(hem - y, np.where(near, q, -.05))
    v.keep(edge, .014).soften(1)
    if sleeve <= 0:
        e = EL - D * .03; v.keep(lambda x, y, z: np.where(np.abs(x) > .25, (np.abs(x) - e[0]) * D[0] + (y - e[1]) * D[1], -.05), .004)
    return piece(name, mat, v, tris, far) or v

def boots(name='boots', mat='boot'):
    v = Vol(V(.02, -.004, -.21), V(.20, .27, .14), .0026); m = V(.112, 0, 0)
    v.add(cone((.107, .24, .016), (.108, .10, .022), .056, .050)); v.add(ball((.109, .055, .040), (.040, .052, .050)), .03)
    v.add(cone((.110, .075, .0), (.116, .040, -.105), .045, .034, ((1, 0, 0), 1.05)), .04); v.add(ball((.117, .036, -.120), (.047, .038, .055)), .03)
    v.push(lambda x, y, z: .0022 * np.clip(noise(x * 22, y * 55, z * 40, 5), 0, 1) * ss(.055, .10, y) * ss(.27, .2, y))
    for i in range(6):   # laces
        y = .085 + i * .026; z = -.062 + i * .0115 if i < 4 else -.034 - (i - 4) * .001
        v.add(tube([(.080, y, z + .010), (.108, y + .004, z - .006), (.136, y, z + .010)], .0030), .002)
    v.add(ball((.117, .030, -.150), (.043, .027, .030)), .008)       # toe cap
    v.add(ring((.107, .236, .016), (0, 1, 0), .056, .0055), .006)
    v.keep(lambda x, y, z: np.maximum(.017 - y, y - .247), .004); piece(name, mat, v, 1500, 260, mirrored=True)
    s = Vol(V(.02, -.006, -.22), V(.20, .06, .15), .0024)
    s.add(cone((.109, .015, .050), (.117, .015, -.120), .044, .050)); s.keep(lambda x, y, z: np.maximum(.001 - y, y - .030 - .010 * ss(0, .06, z)), .004)
    s.push(lambda x, y, z: -.0045 * (np.sin(z * 330) > .3) * (y < .012), .02); piece(name + 'Sole', 'sole', s, 460, 90, mirrored=True)
def shoes():
    v = Vol(V(.03, -.004, -.20), V(.19, .15, .13), .0024)
    v.add(cone((.108, .125, .020), (.108, .075, .026), .043, .045)); v.add(ball((.109, .050, .045), (.038, .046, .048)), .03)
    v.add(cone((.110, .062, 0), (.116, .038, -.10), .043, .032, ((1, 0, 0), 1.05)), .04); v.add(ball((.117, .034, -.112), (.043, .034, .048)), .03)
    for i in range(4): v.add(tube([(.085, .070 + i * .014, -.060 + i * .016 + .008), (.110, .078 + i * .014, -.066 + i * .016), (.134, .070 + i * .014, -.060 + i * .016 + .008)], .0026), .002)
    v.sub(cone((.108, .11, .020), (.108, .17, .018), .036, .040), .004); v.keep(lambda x, y, z: np.maximum(.017 - y, y - .118 - .14 * z), .004)
    piece('shoes', 'boot', v, 1100, 220, mirrored=True)
    s = Vol(V(.03, -.006, -.20), V(.19, .05, .14), .0024); s.add(cone((.109, .014, .050), (.117, .014, -.112), .041, .046)); s.keep(lambda x, y, z: np.maximum(.001 - y, y - .029), .005)
    piece('shoesSole', 'sole', s, 360, 80, mirrored=True)

def rig():
    """Plate carrier, belt and pouches"""
    F = -.158; h = .0028
    def shell(z, bend, w0, w1, y0, y1, d):
        def f(x, y, q):
            w = w0 + (w1 - w0) * ss(y1 - .13, y1, y); q = q - z - bend * x * x + .10 * np.maximum(y - 1.30, 0) * np.sign(z) * .8
            a, b, c = np.abs(x) - w + .014, np.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2 + .014, np.abs(q) - d + .010
            return np.sqrt(np.maximum(a, 0) ** 2 + np.maximum(b, 0) ** 2 + np.maximum(c, 0) ** 2) + np.minimum(np.maximum(a, np.maximum(b, c)), 0) - .012
        return f, V(-w0, y0, z - d - .03), V(w0, y1, z + d + abs(bend) * w0 ** 2 + .03)
    v = Vol(V(-.24, 1.0, -.215), V(.24, 1.52, .215), h)
    v.add(shell(F + .012, 1.7, .148, .098, 1.055, 1.392, .019)); v.add(shell(.150, -1.5, .150, .104, 1.055, 1.418, .018))
    # cummerbund
    v.add(((lambda x, y, z: np.maximum(np.abs(np.sqrt((x / .183) ** 2 + ((z - .004) / .136) ** 2) - 1) * .15 - .006, np.abs(y - 1.135) - .062)), V(-.21, 1.06, -.16), V(.21, 1.21, .17)), .004)
    v.push(lambda x, y, z: -.0017 * (np.abs(((y - 1.06) / .0255) % 1 - .5) > .36) * ((np.abs(z) > .1) | (np.abs(x) > .13)) * (y < 1.36))
    for s in (1, -1):
        way = [((s * .083, 1.345, -.152), (0, .25, -1)), ((s * .088, 1.420, -.116), (0, .75, -.75)), ((s * .092, 1.466, -.052), (0, 1, -.35)), ((s * .092, 1.480, .018), (0, 1, .3)), ((s * .090, 1.452, .090), (0, .7, .7)), ((s * .085, 1.375, .142), None)]
        for (a, n), (b, _) in zip(way, way[1:]): v.add(cone(a, b, .0245, .0245, (n, .36)), .006)
        v.add(box((s * .085, 1.372, -.150), (.026, .010, .006), .003, frame((0, .45, -1), (0, 1, 0))), .001)
    piece('carrier', 'rig', v, 3400, 520, tone=lambda P: np.where(np.abs(((P[:, 1] - 1.06) / .0255) % 1 - .5) > .36, .8, 1.03))
    m = Vol(V(-.16, 1.0, -.262), V(.16, 1.40, -.12), .0025)
    for i, x in enumerate((-.088, 0, .088)):
        z = F - .030 + 1.7 * x * x; r = frame((-3.0 * x, 0, 1), (0, 1, 0))
        m.add(box((x, 1.135, z), (.0385, .066, .017), .007, r)); m.add(box((x, 1.182, z - .003), (.0405, .026, .0185), .006, r)); m.add(box((x, 1.150, z - .020), (.009, .012, .003), .002, r), .002)
    m.add(box((-.012, 1.318, F - .014), (.066, .040, .013), .007)); m.add(box((-.012, 1.345, F - .018), (.069, .012, .012), .005))
    m.push(lambda x, y, z: .0010 * noise(x * 60, y * 60, z * 60, 9)); piece('pouches', 'pouch', m, 2000, 300)
    # radio and hose on the wearer's left
    q = Vol(V(-.21, 1.02, -.215), V(-.08, 1.55, .02), .0025)
    q.add(box((-.142, 1.225, -.130), (.027, .066, .017), .007, frame((.45, 0, 1), (0, 1, 0)))); q.add(tube([(-.158, 1.29, -.122), (-.150, 1.335, -.122)], .0050)); q.add(cone((-.140, 1.29, -.128), (-.140, 1.306, -.128), .008, .008))
    piece('radio', 'gunb', q, 520, 90)
    b = Vol(V(-.25, .84, -.22), V(.27, 1.06, .22), .0028)
    b.add(((lambda x, y, z: np.maximum(np.abs(np.sqrt((x / (.194 - .1 * (y - .98))) ** 2 + ((z - .006) / .142) ** 2) - 1) * .15 - .007, np.abs(y - .990) - .023)), V(-.21, .96, -.17), V(.21, 1.02, .17)))
    b.add(box((0, .990, -.143), (.027, .019, .008), .004))
    b.add(box((-.150, .955, -.095), (.036, .047, .021), .009, frame((1.1, 0, 1), (0, 1, 0)))); b.add(box((-.196, .955, .03), (.021, .055, .044), .010)); b.add(box((.07, .955, .165), (.05, .05, .022), .010)); b.add(box((-.07, .96, .165), (.038, .045, .020), .010))
    piece('belt', 'pouch', b, 1500, 260)
    # sidearm holster on the right thigh
    o = Vol(V(.12, .66, -.12), V(.27, 1.0, .12), .0025); o.add(box((.212, .865, .0), (.016, .070, .036), .009)); o.add(box((.212, .80, -.012), (.0145, .045, .024), .009), .01); o.add(box((.200, .955, 0), (.007, .05, .022), .004), .004)
    o.add(box((.214, .940, .030), (.012, .035, .017), .006, frame((0, .28, 1), (0, 1, 0))))
    o.add(((lambda x, y, z: np.maximum(np.abs(np.sqrt(((x - .098) / .110) ** 2 + ((z - .004) / .112) ** 2) - 1) * .10 - .0045, np.abs(y - .815) - .014)), V(-.02, .79, -.13), V(.22, .84, .13)))
    piece('holster', 'gunb', o, 800, 120)
    # neck: rolled scarf
    n = Vol(V(-.12, 1.40, -.13), V(.12, 1.58, .14), .003)
    for y, R, r, ph in ((1.462, .072, .021, 0), (1.490, .066, .019, 1.4), (1.516, .062, .015, 3)):
        def f(x, yy, z, y=y, R=R, r=r, ph=ph):
            a = np.arctan2(x, -z); c = y + .010 * np.sin(a * 2 + ph) - .012 * (z < 0) * np.abs(z) / .07; e = np.sqrt(x * x + ((z - .006) * .96) ** 2) - R; return (np.sqrt(e * e + (yy - c) ** 2) - r) * .9
        n.add((f, V(-.1, y - .04, -.1), V(.1, y + .04, .11)), .006)
    n.push(lambda x, y, z: .0045 * ((1 - np.abs(noise(np.arctan2(x, -z) * 5 + y * 40, y * 95, 1, 4))) ** 2 - .3)); piece('scarf', 'strap', n, 1300, 200)
def kneepads():
    v = Vol(V(.02, .36, -.14), V(.20, .64, .09), .0026)
    v.add(box((.103, .505, -.074), (.047, .070, .016), .015, None, 7)); v.add(ball((.103, .515, -.078), (.040, .050, .020)), .012)
    v.push(lambda x, y, z: -.003 * (np.abs(np.abs(y - .505) - .035) < .003) * (z < -.06))
    for y, w in ((.462, .078), (.548, .083)): v.add(((lambda x, yy, z, y=y, w=w: np.maximum(np.abs(np.sqrt((x - .103) ** 2 + (z + .001) ** 2) - w) - .003, np.abs(yy - y) - .011)), V(.02, y - .02, -.09), V(.19, y + .02, .09)), .002)
    piece('kneepads', 'pad', v, 900, 150, mirrored=True)
def gloves():
    v = hands(.0014, .0019)
    v.push(lambda x, y, z: .0011 * ((1 - np.abs(noise(x * 75, y * 60, z * 75, 3))) ** 2 - .4))
    for n in ('index', 'middle', 'ring', 'little'):
        k = np.array(FING[n][0]); v.add(ball(hand(*(k + V(0, .0125, -.002))), (.0088, .0045, .0125), HR), .003)
        p, r = finger(n); v.add(ball(hand(*((p[0] + p[1]) / 2 + V(0, .0105, 0))), (.0062, .0028, .0125), HR), .002)
    v.add(cone(hand(0, 0, -.030), hand(0, 0, -.012), .0345, .0335, (HR[1], .76)), .002); v.add(box(hand(.004, .024, -.021), (.017, .003, .0085), .002, HR), .001)
    q = WR - D2 * .055; v.keep(lambda x, y, z: -((x - q[0]) * D2[0] + (y - q[1]) * D2[1] + (z - q[2]) * D2[2]), .003)
    piece('gloves', 'glove', v, 3000, 420, mirrored=True)
def barehands(): piece('hands', 'skin', hands(.0013, arm=True), 3900, 520, mirrored=True)

def shoulder_marks():
    """Broad white and blue bands and a chevron: the friendly sign, readable from any side."""
    def cuff(t0, t1, g):
        a, b = SH + D * t0, SH + D * t1
        v = Vol(V(.17, 1.22, -.12), V(.37, 1.50, .12), .0024); L = np.linalg.norm(b - a)
        f, lo, hi = cone(SH, EL, .056 + g, .045 + g, bulge=.004, at=.35)
        v.add((f, lo, hi)); v.keep(lambda x, y, z: np.maximum(t0 - ((x - SH[0]) * D[0] + (y - SH[1]) * D[1]), ((x - SH[0]) * D[0] + (y - SH[1]) * D[1]) - t1), .002)
        v.F = np.maximum(v.F, -cone(SH, EL, .056 + g - .009, .045 + g - .009, bulge=.004, at=.35)[0](v.ax[0][:, None, None], v.ax[1][None, :, None], v.ax[2][None, None, :])); return v
    piece('marks', 'mark', cuff(.045, .150, .0215), 700, 160, mirrored=True); piece('marksBlue', 'markb', cuff(.076, .119, .0252), 900, 160, mirrored=True)

# ---------------------------------------------------------------- headgear
def shellf(grow, low=0.):
    """Helmet form: a skull shell with a brow line and raised ears."""
    f0 = ball(H(0, 3.4, -.7), R3(8.6, 9.5, 11.1) + grow)[0]
    def f(x, y, z):
        f_ = (ZC - z); ax = np.abs(x); yy = (y - 1.662)
        line = .034 - .062 * ss(.030, -.020, f_) + .034 * ss(-.03, -.075, f_) * 0 + .006 * ss(.05, 0, ax) - low
        return smax(f0(x, y, z), line - yy, .006)
    return f, V(-.10, 1.60, -.14), V(.10, 1.80, .12)
def helmet():
    v = Vol(V(-.115, 1.60, -.15), V(.115, 1.80, .13), .0024); v.add(shellf(0)); v.F = np.maximum(v.F, -ball(H(0, 3.2, -.7), R3(7.9, 8.8, 10.3))[0](v.ax[0][:, None, None], v.ax[1][None, :, None], v.ax[2][None, None, :]))
    v.push(lambda x, y, z: -.0011 * ((np.abs(np.abs(x) - .034) < .0014) & (y > 1.70)) + .0014 * ((np.abs(x) < .022) & (y > 1.735)))
    piece('helmet', 'helmet', v, 1700, 300, 'head')
    r = Vol(V(-.12, 1.58, -.165), V(.12, 1.80, .14), .0022)
    for s in (1, -1):
        r.add(box((s * .0905, 1.695, -.002), (.0055, .0095, .047), .002, frame((-s * .06, .02, 1), (0, 1, 0))), .002)
        for i in range(5): r.add(box((s * .0965, 1.695 + .0008 * i, -.034 + i * .016), (.0022, .011, .0035), .001))
    r.add(box((0, 1.715, ZC - .114), (.019, .021, .006), .003, frame((0, -.30, 1), (0, 1, 0)))); r.add(box((0, 1.717, ZC - .121), (.009, .013, .005), .002, frame((0, -.30, 1), (0, 1, 0))))
    f0 = shellf(.0010)[0]; g0 = shellf(.0010, -.0075)[0]; r.add((lambda x, y, z: np.maximum(f0(x, y, z), -g0(x, y, z)), V(-.10, 1.60, -.15), V(.10, 1.72, .12)))
    r.F = np.maximum(r.F, -ball(H(0, 3.2, -.7), R3(7.9, 8.8, 10.3))[0](r.ax[0][:, None, None], r.ax[1][None, :, None], r.ax[2][None, None, :]))
    piece('rails', 'trim', r, 1500, 200, 'head')
    s_ = Vol(V(-.10, 1.52, -.12), V(.10, 1.70, .09), .0022)
    for s in (1, -1):
        s_.add(tube([(s * .079, 1.675, -.045), (s * .0745, 1.62, -.030), (s * .060, 1.572, -.040), (s * .034, 1.545, -.072), (0, 1.540, -.088)], .0042, (V(s, 0, -.2), .6))); s_.add(tube([(s * .079, 1.672, .055), (s * .074, 1.62, -.022)], .0040, (V(1, 0, 0), .6)))
    piece('chinstrap', 'strap', s_, 620, 90, 'jawmix')
def headset():
    v = Vol(V(-.12, 1.56, -.14), V(.12, 1.70, .07), .0022)
    for s in (1, -1):
        v.add(ball((s * .083, 1.644, .002), (.019, .036, .029))); v.add(ball((s * .097, 1.644, .002), (.009, .027, .021)), .003); v.push(lambda x, y, z: .0006 * np.sin(y * 900) * (np.abs(x) > .099))
    v.add(tube([(-.090, 1.622, -.014), (-.078, 1.590, -.062), (-.050, 1.578, -.094), (-.026, 1.584, -.112)], .0024)); v.add(ball((-.022, 1.586, -.113), (.009, .006, .006)), .003)
    piece('headset', 'gunb', v, 1000, 160, 'head')
def goggles():
    v = Vol(V(-.10, 1.61, -.145), V(.10, 1.74, .11), .002)
    prof = lambda x: ZC - .098 + 7.5 * x * x
    f = lambda gx, gy, d0, d1: (lambda x, y, z: np.maximum(np.sqrt(np.maximum(np.abs(x) - .068 + .022 - gx, 0) ** 2 + np.maximum(np.abs(y - 1.668) - .031 + .022 - gy, 0) ** 2) - .022, np.maximum(prof(x) - d0 - z, z - prof(x) - d1)) , V(-.085, 1.62, -.13), V(.085, 1.71, -.02))
    v.add(f(0, 0, .008, .022)); lens = f(-.0055, -.0055, .02, .05); v.sub(lens); 
    v.sub((lambda x, y, z: np.sqrt((x / .017) ** 2 + ((y - 1.637) / .022) ** 2) * .017 - .017, V(-.02, 1.60, -.13), V(.02, 1.66, -.03)), .004)
    piece('goggles', 'trim', v, 900, 140, 'head')
    g = Vol(V(-.10, 1.61, -.14), V(.10, 1.72, 0), .002); g.add(f(-.004, -.004, .0045, 0)); g.sub((lambda x, y, z: np.sqrt((x / .019) ** 2 + ((y - 1.637) / .024) ** 2) * .019 - .019, V(-.02, 1.60, -.13), V(.02, 1.66, -.03)))
    piece('lens', 'glass', g, 420, 90, 'head')
def cap():
    v = Vol(V(-.10, 1.66, -.215), V(.10, 1.80, .12), .0024)
    f0 = ball(H(0, 3.6, -.8), R3(8.05, 8.95, 10.35))[0]; v.add((lambda x, y, z: smax(f0(x, y, z), 1.694 + .10 * np.clip(z + .02, 0, 1) * 0 - y, .003), V(-.09, 1.68, -.13), V(.09, 1.79, .11)))
    v.push(lambda x, y, z: -.0009 * (np.abs(np.sin(np.arctan2(x, -(z - .0)) * 3)) < .045) + .0016 * (y < 1.712))
    def brim(x, y, z):
        f_ = ZC - z; e = np.sqrt((x / .078) ** 2 + (np.maximum(f_ - .060, 0) / .115) ** 2); c = 1.700 - 5.2 * x * x - .16 * np.maximum(f_ - .08, 0); return np.maximum(np.maximum((e - 1) * .075, np.abs(y - c) - .0024), .055 - f_)
    v.add((brim, V(-.08, 1.65, -.20), V(.08, 1.71, -.06)), .003); v.add(ball((0, 1.784, -.008), .006), .003); piece('cap', 'helmet', v, 1500, 220, 'head')
def balaclava():
    """Knitted cover over the whole head with an eye opening."""
    v = head(.0018, ears=False, lip=.5, nose=1.02); v.soften(6); v.F -= .0032
    v.push(lambda x, y, z: .0014 * ((1 - np.abs(noise(x * 28, y * 48 + noise(x * 12, y * 12, z * 12, 2), z * 28, 7))) ** 2 - .4) * (y < 1.64))
    def hole(x, y, z):
        return np.maximum(np.sqrt(np.maximum(np.abs(x) - .036, 0) ** 2 + (y - 1.6645) ** 2) - .0165 - .003 * np.cos(x * 40), z + .055)
    v.sub((hole, V(-.056, 1.645, -.14), V(.056, 1.685, -.05)), .002); piece('balaclava', 'strap', v, 2600, 420)
    e = head(); e.keep(lambda x, y, z: np.maximum(np.maximum(np.abs(x) - .056, np.abs(y - 1.6645) - .025), z + .035)); piece('eyeband', 'skin', e, 2600, 300)

# ---------------------------------------------------------------- hair
def hair(name, base, flow, freq=150, depth=.0035, clump=.006, tris=2600, far=420, h=.0018, seed=1, line=None):
    v = Vol(V(-.125, 1.36, -.15), V(.125, 1.82, .16), h); base(v)
    if line is not None: v.keep(line, .003)
    def groove(x, y, z):
        a, b, c = flow(x, y, z); w = noise(x * 18, y * 18, z * 18, seed)
        big = noise(a * freq * .22 + w * 1.4, b * 9, c * 4, seed + 1); mid = noise(a * freq * .55 + w * 1.7, b * 13 + big, c * 6, seed + 2); fine = noise(a * freq * 1.6, b * 16, c * 9, seed + 3)
        return clump * (big * .5) + depth * ((1 - np.abs(mid)) * .9 - .5) + depth * .35 * fine
    v.push(groove, .02); piece(name, 'hair', v, tris, far, 'head' if name not in ('bob', 'tail') else 'hairmix')
scalp0 = lambda g, y=0: ball(H(0, 3.1 + y, -1.0), R3(7.1, 8.4, 9.4) + g)
def scalp(g, y=0):
    a, b = scalp0(g, y), ball(H(0, 3.6 + y, 3.2), R3(6.3, 6.2, 5.75) + g)
    return (lambda x, y_, z: smin(a[0](x, y_, z), b[0](x, y_, z), .025)), a[1] - V(0, 0, .012), a[2]
def hairline(front=.062, side=.012, back=-.055, wide=.052):
    """Hair only above this line: high at the forehead, round the ears, low at the nape."""
    def f(x, y, z):
        f_ = ZC - z; ax = np.abs(x); yy = y - 1.662
        t = ss(.030, .062, f_); q = front - .010 * (ax / .05) ** 2 * (1 - 2 * ss(.045, .06, ax)); s_ = side + .030 * ss(.015, .035, f_) * 0
        low = s_ + (back - s_) * ss(-.012, -.045, f_); temple = side - .018 * np.exp(-((f_ - .022) / .010) ** 2)
        low = np.where(f_ > .005, temple + (q - temple) * t, low); return low - yy
    return f
def hairs():
    radial = lambda x, y, z: (np.arctan2(x, y - 1.70) * .09, z, 0 * x)
    hair('crop', lambda v: v.add(scalp(.0048)), lambda x, y, z: (x + z * .25, y * 1.5, z), 170, .0022, .003, line=hairline(), tris=1700, far=300)
    def part(v):
        v.add(scalp(.0065)); v.add(ball(H(-1.0, 8.6, 3.2), R3(6.0, 3.0, 6.0)), .02); v.add(ball(H(3.6, 8.2, 2.5), R3(3.2, 2.2, 5.5)), .015); v.sub(tube([H(3.0, 9.2, 8.2), H(3.4, 11.6, 3), H(3.0, 12, -2)], .0016), .006)
    hair('part', part, lambda x, y, z: (z * .9 + x * .15, x, y), 130, .0042, .007, line=hairline(.066, .004, -.060), seed=5)
    def curls(v): v.add(scalp(.013, .5)); v.add(ball(H(0, 9.0, 2.5), R3(6.4, 4.2, 6.6)), .02)
    v = Vol(V(-.115, 1.56, -.15), V(.115, 1.82, .13), .0018); curls(v); v.keep(hairline(.060, .006, -.058), .004)
    v.push(lambda x, y, z: .0075 * ((1 - np.abs(noise(x * 75 + noise(x * 30, y * 30, z * 30, 3), y * 75, z * 75, 8))) ** 1.5 - .5) + .003 * noise(x * 190, y * 190, z * 190, 2), .02); piece('curls', 'hair', v, 2800, 460, 'head')
    v = Vol(V(-.10, 1.58, -.13), V(.10, 1.79, .12), .0018); v.add(scalp(.0034)); v.keep(lambda x, y, z: smax(hairline(.05, .010, -.055)(x, y, z), (1 - np.sqrt((x / .066) ** 2 + ((z + .012) / .080) ** 2)) * .06 - np.where(z > .045, .05, 0), .004), .003); v.keep(lambda x, y, z: np.minimum((ZC - z) - .022, .05) + 0 * x, .003)
    v.push(lambda x, y, z: .0018 * noise(x * 40 + z * 30, y * 50, z * 160, 4)); piece('receding', 'hair', v, 1300, 240, 'head')
    def bob(v):
        v.add(scalp(.010)); v.add(ball(H(0, 7.8, 1), R3(7.3, 4.6, 8.2)), .02)
        for s in (1, -1):
            v.add(tube([H(s * 6.6, 3.5, 4.2), H(s * 8.1, -2.5, 3.0), H(s * 7.9, -8.5, 2.6), H(s * 6.4, -13.2, 3.6)], [.018, .022, .024, .012]), .025); v.add(tube([H(s * 7.2, 1, -2), H(s * 8.2, -5, -3.0), H(s * 7.2, -12.6, -3.4)], [.026, .032, .020]), .035)
        v.add(tube([H(0, 2, -8.4), H(0, -5, -8.8), H(0, -13.2, -7.4)], [.050, .050, .028]), .04); v.sub(tube([H(1.8, 9.6, 7.4), H(2.2, 12, 2.5), H(1.6, 12, -3)], .0018), .006)
    def fringe(x, y, z):
        f_ = ZC - z; ax = np.abs(x - .018); yy = y - 1.662; open_ = .072 - 1.05 * np.maximum(ax - .020, 0) - 14 * np.maximum(ax - .030, 0) ** 2
        return np.where(f_ > .035, np.minimum(open_ - yy, (.0665 - np.abs(x)) * 1.0) * ss(.035, .05, f_) - .03 * (1 - ss(.035, .05, f_)), -.03)
    hair('bob', bob, lambda x, y, z: (np.arctan2(x - .015, -(z + .0)) * .085, y, 0 * x), 125, .0040, .008, line=fringe, tris=3800, far=560, seed=11)
    def tail(v):
        v.add(scalp(.0058)); v.add(tube([H(0, 6.5, -9.8), H(0, 6.8, -12.0), H(.6, 3, -13.6), H(1.2, -4, -13.2), H(1.4, -10, -11.6), H(1.2, -13.5, -10.6)], [.016, .020, .024, .021, .014, .004]), .010); v.sub(ring(H(0, 6.6, -10.4), (0, .1, 1), .019, .003), .004)
    hair('tail', tail, lambda x, y, z: (np.where(z < .10, np.arctan2(x, y - 1.70 - .06) * .085, x), np.where(z < .10, z, y), 0 * x), 135, .0030, .004, line=lambda x, y, z: np.where(z > .080, -.05, hairline(.058, .004, -.050)(x, y, z)), tris=3000, far=480, seed=17)
    b = Vol(V(-.08, 1.52, -.125), V(.08, 1.66, .02), .0016); hv = head(.0016); b.F = hv.F[:1] * 0 + .5 if False else b.F
    X, Y, Z = np.meshgrid(*b.ax, indexing='ij'); d = hv.at(np.stack([X.ravel(), Y.ravel(), Z.ravel()], 1)).reshape(X.shape); f_ = ZC - Z; ax = np.abs(X)
    top = -.040 - .020 * ss(.045, .025, ax) + .045 * ss(.055, .068, ax); q = np.sqrt((X / .031) ** 2 + ((Y - 1.5915) / .0115) ** 2); must = np.sqrt((X / .036) ** 2 + ((Y - 1.6035 + .10 * ax) / .0062) ** 2)
    zone = np.minimum(np.maximum((Y - 1.662) - top, (1 - q) * .02), (must - 1) * .006); b.F = smax(d - .0042, zone, .006).astype(f32); b.F = np.maximum(b.F, -.02 - f_ * 0 - (f_ + .0))
    b.push(lambda x, y, z: .0022 * noise(x * 130, y * 60, z * 130, 6) + .0012 * noise(x * 260, y * 120, z * 260, 7)); piece('beard', 'hair', b, 1700, 200, 'face')

# ---------------------------------------------------------------- weapons: origin at the grip, muzzle toward -Z
def guns():
    v = Vol(V(-.045, -.16, -.60), V(.045, .135, .30), .0021); B = lambda c, h, r=.003, rot=None, k=0: v.add(box(c, h, r, rot), k)
    B((0, .052, -.075), (.0165, .026, .125), .005); B((0, .022, -.055), (.0145, .022, .085), .005); B((0, .055, -.305), (.0215, .0235, .115), .008)
    tilt = frame((0, .30, 1), (0, 1, -.3)); B((0, -.045, .012), (.0135, .052, .0195), .009, tilt, .006)
    mag = frame((0, .13, 1), (0, 1, 0)); B((0, -.062, -.098), (.0115, .078, .028), .005, mag); B((0, -.140, -.108), (.0135, .008, .031), .004, mag)
    v.add(tube([(0, -.004, -.055), (0, -.030, -.050), (0, -.034, -.022), (0, -.012, -.005)], .0032)); B((0, -.014, -.030), (.0028, .012, .0035), .002, tilt)
    v.add(cone((0, .055, -.40), (0, .055, -.525), .0085, .0085)); v.add(cone((0, .055, -.525), (0, .055, -.578), .0135, .0125)); v.sub(cone((0, .055, -.55), (0, .055, -.60), .006, .006))
    for i in range(3): v.sub(box((0, .055, -.538 - i * .012), (.02, .0035, .0030), .001))
    v.add(cone((0, .050, .045), (0, .050, .150), .0145, .0145)); B((0, .040, .195), (.0165, .036, .062), .008); B((0, .000, .225), (.0135, .022, .030), .008, None, .01); B((0, .030, .262), (.0185, .058, .010), .006)
    B((0, .0835, -.18), (.0105, .0052, .225), .002); v.push(lambda x, y, z: -.0030 * (np.abs((z / .0105) % 1 - .5) > .30) * (y > .0835) * (z > -.41) * (z < .045), .012)
    for s in (1, -1):
        for i in range(6): v.sub(box((s * .0225, .055, -.225 - i * .031), (.0045, .0065, .0110), .002))
        v.sub(box((s * .0168, .055, -.085), (.0022, .0095, .030), .001))
    B((0, .110, -.075), (.0155, .0155, .034), .005); B((0, .096, -.075), (.0135, .010, .028), .003); v.sub(cone((0, .111, -.13), (0, .111, 0), .0115, .0115)); B((0, .105, -.36), (.0045, .017, .0045), .002)
    B((.0235, .058, -.375), (.0085, .010, .030), .004); B((0, .016, -.300), (.0125, .012, .036), .006, None, .004); piece('carbine', 'gun', v, 3800, 420, 'gun', tone=lambda P: 1 + .25 * (P[:, 1] < -.01) * (P[:, 2] < -.05))
    g = Vol(V(-.02, .09, -.12), V(.02, .13, -.03), .0016); g.add(cone((0, .111, -.092), (0, .111, -.089), .0120, .0120)); piece('carbineGlass', 'glass', g, 90, 30, 'gun')
    p = Vol(V(-.03, -.13, -.19), V(.03, .06, .06), .0016); B = lambda c, h, r=.002, rot=None, k=0: p.add(box(c, h, r, rot), k)
    B((0, .030, -.070), (.0125, .0135, .096), .003); B((0, .010, -.075), (.0115, .010, .080), .003); tilt = frame((0, .26, 1), (0, 1, -.26)); B((0, -.040, .004), (.0135, .056, .0215), .007, tilt, .006); B((0, -.096, .019), (.0145, .005, .024), .003, tilt)
    p.add(tube([(0, .002, -.050), (0, -.024, -.050), (0, -.028, -.026), (0, -.012, -.012)], .0030)); B((0, -.010, -.028), (.0028, .011, .003), .001); B((0, .046, -.155), (.002, .004, .004), .001); B((0, .046, .016), (.007, .004, .004), .001); p.sub(box((0, .046, .016), (.0018, .003, .01), .0005)); p.sub(cone((0, .030, -.15), (0, .030, -.18), .0048, .0048)); p.sub(box((.012, .034, -.058), (.003, .006, .020), .001))
    p.push(lambda x, y, z: -.0014 * (np.abs((z / .0062) % 1 - .5) > .3) * (z > -.012) * (z < .024) * (y > .02), .01); piece('sidearm', 'gunb', p, 1500, 220, 'gun')

def band():
    """Restraint band, worn round both wrists. Lies in its own frame, placed when used."""
    v = Vol(V(-.075, -.045, -.02), V(.075, .045, .02), .0022)
    for s in (1, -1): v.add((lambda x, y, z, s=s: np.maximum(np.abs(np.sqrt(((x - s * .033) / .034) ** 2 + (y / .029) ** 2) - 1) * .030 - .0026, np.abs(z) - .0085), V(s * .033 - .04, -.035, -.01), V(s * .033 + .04, .035, .01)), .002)
    v.add(box((0, .0, 0), (.008, .012, .011), .003)); piece('band', 'band', v, 420, 90, 'band')

def face_parts():
    e = Vol(EYE - .0145, EYE + .0145, .0011); e.add(ball(EYE, .0120)); e.add(ball(EYE + V(0, 0, -.0052), .0076), .0015); piece('eyes', 'eye', e, 620, 90, 'eye', mirrored=True)
    t = Vol(V(-.03, 1.565, -.10), V(.03, 1.612, -.04), .0014)
    for u, y, r in ((0, 1.5965, .0), (1, 1.5865, -.0015)):
        t.add((lambda x, yy, z, y=y, r=r: np.maximum(np.abs(yy - y) - .0044, np.abs(np.sqrt(x * x + ((z + .058) * .92) ** 2) - .0245 - r) - .003 + .0012 * (np.abs(((np.arctan2(x, -(z + .058)) * 3.4) % 1) - .5) > .42)), V(-.03, y - .005, -.09), V(.03, y + .005, -.04)))
    piece('teeth', 'teeth', t, 420, 60, 'teeth')

GARMENTS = {}
def garment(f): GARMENTS[f.__name__[1:]] = f; return f
@garment
def _jacket():
    jacket('jacket', 'top', .013, 1, hem=.93, cuff=1, collar=.045)
@garment
def _cargo():
    trousers('cargo', 'legs')
@garment
def _coat():
    v = jacket('coat', 'top', .0145, 5, arm=.003, hem=.845, cuff=1, collar=0, openv=.17, loose=.012, amp=.0045)
    v = PIECES['coat']['vol']
    for s in (1, -1):
        v.add(tube([(s * .012, 1.335, -.155), (s * .046, 1.415, -.125), (s * .066, 1.472, -.066), (s * .074, 1.494, .010), (s * .050, 1.500, .070), (0, 1.502, .088)], [.004, .014, .015, .014, .013, .013], (V(s * .5, .35, -.8), .5)), .004)
        v.add(box((s * .090, 1.265, -.148), (.044, .050, .010), .005, frame((-s * .32, -.05, 1), (0, 1, 0))), .003); v.add(box((s * .090, 1.306, -.150), (.047, .015, .011), .004, frame((-s * .32, -.05, 1), (0, 1, 0))), .001); v.add(ball((s * .090, 1.300, -.163), .0045), .001)
        v.add(box((s * .110, .955, -.143), (.052, .055, .010), .006, frame((-s * .35, .05, 1), (0, 1, 0))), .004); v.add(box((s * .110, 1.004, -.142), (.056, .015, .012), .004, frame((-s * .35, .05, 1), (0, 1, 0))), .001)
        v.add(box((s * .140, 1.487, .012), (.052, .004, .019), .003, frame((0, 0, 1), (s * .32, 1, 0))), .002)
    v.push(seams(('x', .016, lambda x, y, z: (z < -.05) & (y < 1.33)), ('x', 0, lambda x, y, z: z > .05), depth=.0022))
@garment
def _undershirt():
    jacket('undershirt', 'shirt', .004, 7, arm=.012, hem=1.20, collar=.028, sleeve=0, tris=900, far=200, amp=.001)
@garment
def _slacks():
    trousers('slacks', 'legs', .011, 13, cargo=False, taper=.95)
@garment
def _sweater():
    jacket('sweater', 'top', .0085, 21, arm=.004, hem=.90, cuff=1, sleeve=1, loose=.006, amp=.0052)
@garment
def _collarshirt():
    jacket('collarshirt', 'shirt', .002, 22, arm=.02, hem=1.38, collar=.034, sleeve=0, tris=1500, far=260, amp=.0004)
@garment
def _openshirt():
    v = jacket('openshirt', 'top', .0125, 31, arm=.004, hem=.85, cuff=1, sleeve=.45, openv=.0, loose=.014, amp=.0055)
    v = PIECES['openshirt']['vol']; X, Y, Z = np.meshgrid(*v.ax, indexing='ij'); gap = .020 + .020 * ss(1.30, 1.48, Y) + .030 * ss(1.05, .86, Y)
    v.F = np.where(Z < .0, smax(v.F, (gap - np.abs(X)).astype(f32), .004), v.F)
    for s in (1, -1): v.add(tube([(s * .040, 1.375, -.135), (s * .058, 1.445, -.100), (s * .070, 1.488, -.030), (s * .064, 1.500, .040), (0, 1.505, .086)], [.006, .013, .013, .012, .012], (V(s * .5, .35, -.8), .5)), .004)
    v.add(box((-.092, 1.275, -.146), (.036, .042, .006), .004, frame((.30, -.05, 1), (0, 1, 0))), .002)
    del X, Y, Z, gap
@garment
def _tee():
    jacket('tee', 'shirt', .0035, 33, arm=.007, hem=.905, sleeve=0, tris=2000, far=300, amp=.003)
@garment
def _blouse():
    jacket('blouse', 'top', .008, 41, arm=.003, fem=1, hem=.90, cuff=1, collar=.0, openv=.085, loose=.0, amp=.0045)
@garment
def _camisole():
    jacket('camisole', 'shirt', .001, 43, arm=.012, fem=1, hem=1.18, sleeve=0, tris=800, far=200, amp=.001)
@garment
def _cardigan():
    jacket('cardigan', 'top', .0115, 47, arm=.003, fem=1, hem=.80, cuff=1, sleeve=1, loose=.018, amp=.0055)
    v = PIECES['cardigan']['vol']; X, Y, Z = np.meshgrid(*v.ax, indexing='ij'); gap = .030 + .030 * ss(1.25, 1.42, Y); v.F = np.where(Z < .0, smax(v.F, (gap - np.abs(X)).astype(f32), .005), v.F); del X, Y, Z
@garment
def _ftee():
    jacket('ftee', 'shirt', .003, 48, arm=.007, fem=1, hem=.905, sleeve=0, tris=2000, far=300, amp=.003)
@garment
def _fslacks():
    trousers('fslacks', 'legs', .007, 51, cargo=False, taper=.88, fem=1, hem=.085)

HEADS = {'headA': {}, 'headB': dict(jaw=1.07, chin=1.1, nose=1.14, nlen=-.1, brow=1.12, lip=1.1, full=.6), 'headC': dict(age=1., jaw=1.0, nose=1.08, nlen=.25, brow=1.05, lip=.7, chin=1.05),
         'headD': dict(fem=1, jaw=.88, chin=.85, nose=.84, nlen=-.15, brow=.72, lip=1.35, cheek=1.05, eye=1.1), 'headE': dict(fem=1, jaw=.93, chin=.9, nose=.98, brow=.78, lip=1.6, cheek=1.08, full=.5, eye=1.08, nlen=-.05)}
def care(P):
    """Where a head keeps its triangles: eyes and lips first, then the rest of the face, then ears."""
    face = ss(-.02, .045, ZC - P[:, 2]) * ss(1.54, 1.57, P[:, 1]) * ss(1.735, 1.70, P[:, 1]) * .55
    eye = np.exp(-(((np.abs(P[:, 0]) - .0315) / .019) ** 4 + ((P[:, 1] - 1.664) / .013) ** 4)) * (P[:, 2] < -.06); lips = np.exp(-((P[:, 0] / .029) ** 4 + ((P[:, 1] - 1.591) / .013) ** 4)) * (P[:, 2] < -.075)
    return np.clip(np.maximum(np.maximum(face, .55 * np.exp(-((np.abs(P[:, 0]) - .078) / .012) ** 2)), np.maximum(eye, .95 * lips)), 0, 1)
def head_maker(n): return lambda: piece(n, 'skin', head(**HEADS[n]), 11000, 1200, keep=care)
