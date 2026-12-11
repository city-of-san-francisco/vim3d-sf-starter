"""Golden Gate Bridge, top-down, for Vim3D 2.0. build(pass) -> scene path. passes: id (flat material IDs), lit (white clay + real sun)."""
import math, os, random, sys
D = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, D + '/lib')
from meshkit import Mesh
OUT = os.path.abspath(D + '/../../dist/golden-gate-bridge-pixel-art')
W = OUT + '/work'
N = 288               # 12 s @ 24 fps: whole bridge, SF shore -> Marin shore: south tower -> main span -> north tower -> north side span
DECK = 67.0           # roadway height above water (m)
CABX = 14.5           # main cable / tower leg centre offset from bridge axis
TOP = 229.0           # saddle height
# material IDs -> flat colour used in the id pass (channels from {0, .2, 1} so they survive AA/tonemap)
IDS = ['land', 'rock', 'grass', 'water', 'road', 'lane', 'median', 'walk', 'rail', 'tower', 'cable', 'susp', 'concrete',
       'car_red', 'car_white', 'car_blue', 'car_yellow', 'car_black', 'car_silver', 'glass', 'strut', 'light', 'lamp', 'sail', 'hull']
LV = [0, .2, 1]
IDCOL = {}
_c = [(a, b, c) for a in LV for b in LV for c in LV if (a, b, c) != (0, 0, 0)]
random.Random(3).shuffle(_c)
for k, n in enumerate(IDS): IDCOL[n] = (0, 0, 0) if n == 'water' else _c[k]
CAR_LANES = [(-8.0, +1, 380), (-4.8, +1, 420), (-1.6, +1, 460), (1.6, -1, 440), (4.8, -1, 400), (8.0, -1, 380)]
TOWERS = (0.0, -324.1)   # south and north tower; real proportions 343 : 1280 : 343 scaled to fit 12 s at 3 px/frame
ZMAX, ZMIN = 300.0, -640.0
SOUTH_SHORE, NORTH_SHORE = 86.8, -410.9   # side spans 343/1280 of the main span
ANCH_S, ANCH_N = 105.0, -429.0            # cable anchorages on land  # x, dir(+1 = south/screen-down), wrap period P (m)
# slow camera pan north along the deck, snapped to whole native pixels at deck level
NWP, NHP = 216, 384
FOVY = 34.0; CAM_H = 430.0
DECK_PPM = NHP/(2*(CAM_H - DECK)*math.tan(math.radians(FOVY/2)))     # native px per metre at deck height
PAN_RATE = 3                                                         # native px per frame
PAN0 = 150                                                                # start offset (px), camera south of the tower
def pan_px(F): return PAN0 - PAN_RATE*F
VCAM = PAN_RATE*24/DECK_PPM   # camera ground speed north (m/s)
CZ = '(%d - %d*$F)/%.6f' % (PAN0, PAN_RATE, DECK_PPM)
def cam_z(F): return pan_px(F)/DECK_PPM
# boats: (name, kind, z, dir(+1 = east/right), length, width, wrap period P (m), x offset)
BOATS = [('ferry', 'ferry', 50, -1, 40, 11, 260, -40), ('sailA', 'sail', -40, +1, 12, 3.6, 260, 30), ('ship', 'ship', -110, -1, 70, 13, 300, 60),
         ('sailB', 'sail', -165, -1, 10, 3.2, 260, -50), ('sailC', 'sail', -215, +1, 11, 3.4, 260, 40), ('ferry2', 'ferry', -285, +1, 36, 10, 260, -30),
         ('sailD', 'sail', -375, -1, 9, 3.0, 260, 20)]
def boat_x(b, F): return (b[7] + b[3]*b[6]*F/N + b[6]/2) % b[6] - b[6]/2
def boat_expr(b): return 'modulo(%g + %d*%g*$F/%d + %g, %g) - %g' % (b[7], b[3], b[6], N, b[6]/2, b[6], b[6]/2)
# bikes ride between the tower (hidden under the top strut) and beyond the frame edge: (x, entry z, dir, span P, offset, jersey)
BIKES = []   # (x, z0, dir(+1 south), world speed, wrap P, jersey)
_rb = random.Random(5)
for _sx in (-1, 1):
    for _k in range(5):
        _d = 1 if (_k % 2) else -1
        BIKES.append((_sx*_rb.uniform(10.8, 12.0), _rb.uniform(0, 380), _d, _rb.uniform(6, 8.5), 380, _rb.choice(['car_red', 'car_yellow', 'car_blue', 'car_red', 'car_blue'])))
def rel_expr(z0, vrel, P): return '%s + modulo(%g + %g*$F/24 + %g, %g) - %g' % (CZ, z0, vrel, P/2, P, P/2)
SAG_Y = 74.0
def parabola_y(z):
    ts, tn = TOWERS
    if tn <= z <= ts:                                   # main span: parabola, lowest at mid-span
        u = abs(z - (ts + tn)/2)/((ts - tn)/2); return SAG_Y + (TOP - SAG_Y)*u*u
    if z > ts:                                          # south side span: nearly straight down to the anchorage
        t = min(1.0, (z - ts)/(ANCH_S - ts)); return TOP + (SAG_Y - TOP)*t**0.9
    t = min(1.0, (tn - z)/(tn - ANCH_N)); return TOP + (SAG_Y - TOP)*t**0.9

def objects():
    O = {}
    def ob(name, mat):
        m = Mesh(name, smooth=False); O[name] = (m, mat); return m
    # land: SF / Fort Point shore (south) and Marin headlands (north), closing the strait across the frame
    import math as _m
    land = ob('land', 'land'); rock = ob('rock', 'rock'); grass = ob('grass', 'grass')
    def coast_z(base, x, ph, sgn):
        jag = 7*_m.sin(x*0.09 + ph) + 4*_m.sin(x*0.23 + 2*ph) + 2*_m.sin(x*0.51 + 3*ph)
        head = 14*_m.exp(-((x + 55)/38.0)**2) + 8*_m.exp(-((x - 70)/30.0)**2)     # headlands jutting into the strait
        return base + sgn*(jag - head)
    for base, sgn, far, ph in ((SOUTH_SHORE, +1, ZMAX + 80, 0.7), (NORTH_SHORE, -1, ZMIN - 80, 2.1)):
        xs = [-300 + 4*k for k in range(151)]
        for x0, x1 in zip(xs, xs[1:]):
            c0, c1 = coast_z(base, x0, ph, sgn), coast_z(base, x1, ph, sgn)
            def band(m, d0, d1, y):
                m.quadpts([(x0, y, c0 + sgn*d0), (x1, y, c1 + sgn*d0), (x1, y, c1 + sgn*d1), (x0, y, c0 + sgn*d1)], (1, 1, 1), (0, 1, 0))
            rock.quadpts([(x0, 0, c0), (x1, 0, c1), (x1, 5, c1), (x0, 5, c0)], (1, 1, 1), (0, 0, sgn*-1))   # cliff face to the water
            band(rock, 0, 6, 5.0)
            band(land, 6, 22, 5.2)
            band(grass, 22, abs(far - base) + 40, 9.0)
            grass.quadpts([(x0, 5.2, c0 + sgn*22), (x1, 5.2, c1 + sgn*22), (x1, 9, c1 + sgn*22), (x0, 9, c0 + sgn*22)], (1, 1, 1), (0, 0, -sgn))
    w = ob('water', 'water'); [w.v(p, (1, 1, 1)) for p in [(-260, 0, ZMAX+60), (260, 0, ZMAX+60), (260, 0, ZMIN-60), (-260, 0, ZMIN-60)]]; w.quad(0, 1, 2, 3, out=(0, 1, 0))
    # pier + fender (pale concrete)
    # deck
    rd = ob('road', 'road'); rd.box(-9.8, DECK-3, ZMIN, 9.8, DECK, ZMAX, (1, 1, 1), faces='Yxy')
    ln = ob('lane', 'lane')
    for x in (-6.4, -3.2, 3.2, 6.4):
        for z in range(int(ZMIN), int(ZMAX), 12): ln.box(x-.13, DECK, z, x+.13, DECK+.03, z+4.5, (1, 1, 1), faces='Y')
    md = ob('median', 'median'); md.box(-.35, DECK, ZMIN, .35, DECK+.8, ZMAX, (1, 1, 1), faces='YxX')
    wk = ob('walk', 'walk')
    for s in (-1, 1):
        wk.box(s*9.8, DECK, ZMIN, s*13.0, DECK+.25, ZMAX, (1, 1, 1), faces='Y')
        [wk.box(s*13.0, DECK-.2, tz_-16, s*24, DECK+.25, tz_+16, (1, 1, 1), faces='Yxz') for tz_ in TOWERS]   # walkway flare round the tower leg
    rl = ob('rail', 'rail')
    for s in (-1, 1):
        for x0 in (9.8, 13.0): rl.box(s*x0-.22, DECK, ZMIN, s*x0+.22, DECK+1.2, ZMAX, (1, 1, 1), faces='YxX')
        # stiffening truss chord just outside the walkway
        rl.box(s*13.0, DECK-7, ZMIN, s*14.6, DECK-.4, ZMAX, (1, 1, 1), faces='YxX')
    # towers: Art Deco stepped legs
    tw = ob('tower', 'tower')
    tiers = [(0, DECK, 12, 22), (DECK, 125, 10.5, 18), (125, 170, 9.5, 16), (170, 205, 8.5, 14), (205, TOP-4, 7.5, 12)]
    for tz in TOWERS:
      for s in (-1, 1):
        for y0, y1, wx, wz in tiers:
            tw.box(s*CABX-wx/2, y0, tz-wz/2, s*CABX+wx/2, y1, tz+wz/2, (1, 1, 1))
            tw.box(s*CABX-wx/2-.6, y1-2.5, tz-wz/2-.6, s*CABX+wx/2+.6, y1, tz+wz/2+.6, (1, 1, 1))   # deco cornice at each setback
        tw.box(s*CABX-3, TOP-4, tz-6, s*CABX+3, TOP+2, tz+6, (1, 1, 1))                         # saddle housing
        tw.box(s*CABX-1.2, TOP-4, tz-12, s*CABX+1.2, TOP+.5, tz+12, (1, 1, 1), faces='Y')
    lp = ob('lamp', 'lamp')
    for s in (-1, 1):
        for z in range(int(ZMIN)+15, int(ZMAX), 30):
            if min(abs(z - t) for t in TOWERS) < 20: continue
            lp.box(s*13.0-.5, DECK+6.5, z-.7, s*13.0+.5, DECK+7.0, z+.7, (1, 1, 1), faces='Y')
    st = ob('strut', 'strut')
    for tz in TOWERS:
        for y in (98, 140, 182):
            st.box(-CABX+4, y-5, tz-3.5, CABX-4, y+3, tz+3.5, (1, 1, 1))
        st.box(-CABX+3, TOP-14, tz-5.5, CABX-3, TOP-4, tz+5.5, (1, 1, 1))           # top portal strut
        for x in (-6, 0, 6): st.box(x-1.2, TOP-4, tz-5.5, x+1.2, TOP-2.8, tz+5.5, (1, 1, 1), faces='Y')   # deco fins
    # main cables (parabolic) + vertical suspenders every 15.2 m
    cb = ob('cable', 'cable'); sp = ob('susp', 'susp')
    zs = [z for z in [ANCH_S - 3*k for k in range(int((ANCH_S - ANCH_N)/3) + 1)] if min(abs(z - t) for t in TOWERS) > 5.5]
    for s in (-1, 1):
        x = s*CABX
        for a, b in zip(zs, zs[1:]):
            if a - b > 4.5: continue      # gap through the saddle
            cb.cyl((x, parabola_y(a), a), (x, parabola_y(b), b), 0.75, (1, 1, 1), seg=6, caps=False)
        for t in TOWERS:
            for sgn in (-1, 1):
                k = 1
                while True:
                    z = t + sgn*15.2*k; y = parabola_y(z); k += 1
                    if y < DECK + 3.5 or not (ANCH_N < z < ANCH_S): break
                    if t == TOWERS[0] and sgn < 0 and z < (TOWERS[0] + TOWERS[1])/2: break
                    if t == TOWERS[1] and sgn > 0 and z > (TOWERS[0] + TOWERS[1])/2: break
                    sp.cyl((x, DECK-1, z), (x, y, z), 0.28, (1, 1, 1), seg=4, caps=False)
    # cars
    rnd = random.Random(11); cars = []
    colors = ['car_red', 'car_white', 'car_blue', 'car_yellow', 'car_black', 'car_silver', 'car_white', 'car_red', 'car_blue', 'car_yellow']
    for li, (x, d, P) in enumerate(CAR_LANES):
        n = int(P/48); slots = sorted(rnd.sample(range(int(P/15)), n))
        for k, sl in enumerate(slots):
            z0 = sl*15 + rnd.uniform(0, 4); col = rnd.choice(colors); big = rnd.random() < .15
            L, Wd = (9.0, 2.7) if big else (rnd.uniform(5.4, 6.2), 2.35)
            nm = 'c%d_%d' % (li, k)
            b = ob(nm, col); b.box(-Wd/2, DECK+.2, -L/2, Wd/2, DECK+1.0, L/2, (1, 1, 1))
            g = ob(nm + 'g', 'glass'); hl = ob(nm + 'h', 'light')
            if big:   # box truck / van: cab at the front
                f = -d   # front points along travel
                bz0, bz1 = (-L/2+1.9, L/2) if d < 0 else (-L/2, L/2-1.9)
                b.box(-Wd/2+.05, DECK+1.0, bz0, Wd/2-.05, DECK+3.0, bz1, (1, 1, 1))
                gz = (-L/2+.4, -L/2+1.8) if d < 0 else (L/2-1.8, L/2-.4)
                g.box(-Wd/2+.15, DECK+1.0, gz[0], Wd/2-.15, DECK+1.9, gz[1], (1, 1, 1))
            else:
                g.box(-Wd/2+.12, DECK+1.0, -L*.27, Wd/2-.12, DECK+1.5, L*.22, (1, 1, 1))
                b.box(-Wd/2+.2, DECK+1.5, -L*.17, Wd/2-.2, DECK+1.62, L*.13, (1, 1, 1))
            fz = -L/2 if d < 0 else L/2   # head lights at the front
            for sx in (-1, 1): hl.box(sx*Wd/2*.62-.25, DECK+.5, fz-.05 if d < 0 else fz-.25, sx*Wd/2*.62+.25, DECK+1.01, fz+.25 if d < 0 else fz+.05, (1, 1, 1), faces='Y')
            v = rnd.uniform(18.5, 23.5); e = rel_expr(z0 - P/2, d*v + VCAM, P)
            cars.append((nm, x, e)); cars.append((nm + 'g', x, e)); cars.append((nm + 'h', x, e))
    # ---- boats (geometry at the origin, moved along X by expressions) ----
    def prism(m, poly, y0, y1):
        top = [m.v((x, y1, z), (1, 1, 1)) for x, z in poly]
        for k in range(1, len(poly)-1): m.tri(top[0], top[k], top[k+1], out=(0, 1, 0))
        cx = sum(p[0] for p in poly)/len(poly); cz = sum(p[1] for p in poly)/len(poly)
        for (x0, z0), (x1, z1) in zip(poly, poly[1:] + poly[:1]):
            mx, mz = (x0+x1)/2 - cx, (z0+z1)/2 - cz
            m.quadpts([(x0, y0, z0), (x1, y0, z1), (x1, y1, z1), (x0, y1, z0)], (1, 1, 1), (mx, 0, mz))
    def hullpoly(L, Wd, d, bluff=False):
        b, a = d*L/2, -d*L/2
        if bluff: return [(a, -Wd/2), (b - d*L*.12, -Wd/2), (b, -Wd*.2), (b, Wd*.2), (b - d*L*.12, Wd/2), (a, Wd/2)]
        return [(a, -Wd*.38), (a + d*L*.55, -Wd/2), (b - d*L*.12, -Wd*.32), (b, 0), (b - d*L*.12, Wd*.32), (a + d*L*.55, Wd/2), (a, Wd*.38)]
    boats = []
    for bt in BOATS:
        nm, kind, z, d, L, Wd, P, x0 = bt
        def part(suffix, mat):
            m = ob('%s_%s' % (nm, suffix), mat); boats.append(('%s_%s' % (nm, suffix), z, boat_expr(bt))); return m
        if kind == 'sail':
            h = part('hull', 'hull'); prism(h, hullpoly(L, Wd, d), 0, 1.2)
            sl = part('sail', 'sail'); mx = d*L*.12; H = 1.25*L; hel = math.radians(55)
            head = (mx, 1.5 + H*math.cos(hel), H*math.sin(hel))
            for tri in ([(mx, 1.5, 0), (mx - d*L*.5, 1.8, 0), head], [(mx + d*.3, 1.5, 0), (d*L*.47, 1.3, 0), (mx + d*.3, 1.5 + .75*H*math.cos(hel), .75*H*math.sin(hel))]):
                for out in ((0, 1, 0), (0, -1, 0)):
                    ids = [sl.v(p, (1, 1, 1)) for p in tri]; sl.tri(*ids, out=out)
        elif kind == 'ferry':
            h = part('hull', 'hull'); prism(h, hullpoly(L, Wd, d, bluff=True), 0, 3.2)
            g = part('win', 'glass'); g.box(-L*.36, 3.2, -Wd*.4, L*.36, 5.8, Wd*.4, (1, 1, 1))
            r = part('roof', 'hull'); r.box(-L*.33, 5.8, -Wd*.36, L*.33, 6.2, Wd*.36, (1, 1, 1), faces='Y')
            w = part('wheel', 'car_blue'); w.box(-4, 6.2, -Wd*.3, 4, 8.6, Wd*.3, (1, 1, 1))
        else:
            h = part('hull', 'car_black'); prism(h, hullpoly(L, Wd, d, bluff=True), 0, 6)
            cmats = ['car_red', 'car_blue', 'car_yellow', 'car_silver', 'car_red', 'car_blue', 'hull']
            for k in range(5):
                c = part('cont%d' % k, cmats[k % len(cmats)]); xc = -d*L*.2 + d*k*9.5 - d*6
                c.box(xc - 4.2, 6, -Wd/2 + 1, xc + 4.2, 9.5 + (k % 2)*2.6, Wd/2 - 1, (1, 1, 1))
            sp = part('super', 'hull'); xs = -d*L*.42; sp.box(xs - 4, 6, -Wd/2 + .6, xs + 4, 18, Wd/2 - .6, (1, 1, 1))
            fn = part('funnel', 'car_red'); fn.box(xs - d*5.2 - 1.3, 6, -1.4, xs - d*5.2 + 1.3, 15, 1.4, (1, 1, 1))
    # ---- bicyclists on both walkways ----
    bikes = []
    for i, (x, z0, dz, v, P, jersey) in enumerate(BIKES):
        e = rel_expr(z0 - P/2, dz*v + VCAM, P)
        fr = ob('bk%d_f' % i, 'car_black'); fr.box(-.45, DECK+.25, -2.3, .45, DECK+1.0, 2.3, (1, 1, 1))
        rd = ob('bk%d_r' % i, jersey); rd.box(-1.05, DECK+1.0, -1.4, 1.05, DECK+1.6, 1.4, (1, 1, 1))
        hm = ob('bk%d_h' % i, 'hull'); hm.box(-.5, DECK+1.6, -.5 + .7*dz, .5, DECK+1.9, .5 + .7*dz, (1, 1, 1))
        for n_ in ('bk%d_f' % i, 'bk%d_r' % i, 'bk%d_h' % i): bikes.append((n_, x, e))
    return O, cars, boats, bikes

def build(pas, cam_h=430.0, fovy=34.0):
    os.makedirs(W, exist_ok=True)
    O, cars, boats, bikes = objects(); keep = []
    geo = open(W + '/gg_%s_geo.vim3d' % pas, 'w'); lines = []
    for name, (m, mat) in O.items():
        if not m.i: continue
        m.emit(geo)
        if pas == 'id':
            c = IDCOL[mat]; s = 'add geo\nname %s\ndiffuse 0 0 0 1\nroughness 1\nmetalness 0\nconnect /geo/%s/geometry /obj/%s/geometry\n' % (name, name, name)
            if any(c): s += 'emission %g %g %g 1\n' % c
        else:
            s = 'add geo\nname %s\ndiffuse 0.8 0.8 0.8 1\nroughness 1\nmetalness 0\nconnect /geo/%s/geometry /obj/%s/geometry\n' % (name, name, name)
        lines.append(s)
    geo.close()
    for nm, x, e in cars: lines.append('expr /obj/%s/tz "%s"\nexpr /obj/%s/tx "%g"' % (nm, e, nm, x))
    for nm, x, e in bikes: lines.append('expr /obj/%s/tz "%s"\nexpr /obj/%s/tx "%g"' % (nm, e, nm, x))
    for nm, z, e in boats: lines.append('position 0 0 %g' % z if False else 'expr /obj/%s/tz "%g"\nexpr /obj/%s/tx "%s"' % (nm, z, nm, e))
    hdr = 'vim3d 2\nview bgcolor 0 0 0\nview transform standard\n'
    if pas == 'lit':
        hdr += 'world origin 37.8107 -122.4776 0\nworld timezone America/Los_Angeles\nworld datetime 2026-10-15T14:30:00-07:00\nworld timescale 0.0001\nworld sky off\nworld sun on\nworld sun intensity 2.2\n'
        lines.append('add light\nname amb\nlight hemisphere\ndiffuse 1 1 1 1\nlight ground 0.3 0.3 0.3\nlight intensity 0.35\n')
    else:
        hdr += 'world sky off\nworld sun off\n'
    lines.append('add null\nname Cam_t\nposition 0 0 0\nadd camera\nname Cam\nposition 0 %g 0\nup 0 0 -1\nfovy %g\nznear 1\nzfar 2000\nlookat Cam Cam_t\n' % (cam_h, fovy))
    pz = '(%d - floor(%.6f*$F + 0.5))/%.6f' % (PAN0, PAN_RATE, DECK_PPM)
    lines.append('expr /obj/Cam/tz "%s"\nexpr /obj/Cam_t/tz "%s"' % (pz, pz))
    p = W + '/gg_%s.vim3d' % pas
    open(p, 'w').write(hdr + 'include gg_%s_geo.vim3d\n' % pas + '\n'.join(lines) + '\n')
    return p
if __name__ == '__main__':
    for a in sys.argv[1:]: print(build(a))
