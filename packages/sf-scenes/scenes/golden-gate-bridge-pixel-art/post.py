"""Pixel-art post for the Golden Gate reel: decode Constructive3D ID + lit passes -> indexed slot map -> palette schemes.
Native canvas 216x384 (x5 = 1080x1920). ID pass rendered 4x, lit pass 2x."""
import os, sys, math
import numpy as np
from PIL import Image, ImageFilter
import gen
NW, NH, N = 216, 384, gen.N
NAMES = gen.IDS; I = {n: k for k, n in enumerate(NAMES)}
IDC = np.array([[{0: 0, .2: 124, 1: 255}[v] for v in gen.IDCOL[n]] for n in NAMES], np.float32)
BONUS = np.zeros(len(NAMES), np.float32)
for n, b in dict(light=6, glass=3, sail=3, hull=2.5, susp=3.5, cable=3, lane=4, median=2, rail=2.5, car_red=2, car_white=2, car_blue=2, car_yellow=2, car_black=2, car_silver=2).items(): BONUS[I[n]] = b
CARS = ['car_red', 'car_white', 'car_blue', 'car_yellow', 'car_black', 'car_silver']
# ---------------- palette slots ----------------
SLOTS = ['w_sh', 'w0', 'w1', 'w2', 'w3', 'foam', 'road_s', 'road', 'road_l', 'lane', 'walk_s', 'walk', 'walk_l', 'conc_s', 'conc', 'conc_l',
         'or_s', 'or', 'or_l', 'cab_s', 'cab', 'cab_l'] + [c + s for c in CARS for s in ('_s', '')] + ['glass', 'light', 'beam', 'fog1', 'fog2', 'lamp', 'hull_s', 'hull', 'sail_s', 'sail', 'rock', 'rock_l', 'land_s', 'land', 'land_l', 'grass_s', 'grass', 'grass_l']
S = {n: k for k, n in enumerate(SLOTS)}
def hx(h): h = h.lstrip('#'); return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))
LANDS = {  # rock, rock_l, land_s, land, land_l, grass_s, grass, grass_l
    'Day': ['#6e6250', '#a3947a', '#5d4a33', '#8a6e4b', '#a98a60', '#3f5a2a', '#5f7f38', '#86a64e'],
    'Karl the Fog': ['#6f6c64', '#97948a', '#67604f', '#847c68', '#9c9480', '#4f5f45', '#677a55', '#82946c'],
    'Golden Hour': ['#6e4438', '#b07050', '#6a3a2c', '#9c5a3a', '#c8804e', '#4a3a22', '#7a5a2a', '#b0803a'],
    'Night': ['#1c2033', '#333a55', '#1a1a26', '#2a2838', '#3c3a4c', '#0f1c1c', '#1a2e26', '#294236'],
}
BASE_CARS = dict(car_red=('#7a1f24', '#c8343a'), car_white=('#a9adb5', '#eef0ee'), car_blue=('#1e3b6e', '#3d6fb8'), car_yellow=('#a8781c', '#f2c23a'),
                 car_black=('#15161b', '#2c2e36'), car_silver=('#6d727c', '#a7adb6'))
def scheme(name, water, road, lane, walk, conc, orange, cable, glass, light, beam, fog, cars=None, fog_amt=0.25, lamp=None, night=False, hull=('#b9bec4', '#f2f3ef'), sail=('#d6cfbd', '#fffaf0'), land=None):
    p = dict(zip(['w_sh', 'w0', 'w1', 'w2', 'w3', 'foam'], water)); p.update(zip(['road_s', 'road', 'road_l'], road)); p['lane'] = lane
    p.update(zip(['walk_s', 'walk', 'walk_l'], walk)); p.update(zip(['conc_s', 'conc', 'conc_l'], conc)); p.update(zip(['or_s', 'or', 'or_l'], orange))
    p.update(zip(['cab_s', 'cab', 'cab_l'], cable)); p['glass'] = glass; p['light'] = light; p['beam'] = beam; p['fog1'], p['fog2'] = fog; p['lamp'] = lamp or walk[2]; L_ = land or LANDS[name]
    for k_, v_ in zip(['rock', 'rock_l', 'land_s', 'land', 'land_l', 'grass_s', 'grass', 'grass_l'], L_): p[k_] = v_
    p['hull_s'], p['hull'] = hull; p['sail_s'], p['sail'] = sail
    for c in CARS: p[c + '_s'], p[c] = (cars or BASE_CARS)[c]
    return dict(name=name, lut=np.array([hx(p[s]) for s in SLOTS], np.uint8), fog=fog_amt, night=night)
SCHEMES = [
    scheme('Day', ['#123651', '#1b4f73', '#26688f', '#3f8db0', '#8cc9d8', '#e9f6f4'], ['#34363e', '#4a4d56', '#5c606a'], '#e6e2cf',
           ['#8f8270', '#bfb29a', '#d9ceb6'], ['#9a8c74', '#cdbf9f', '#e7dcc0'], ['#7e2016', '#c0362c', '#ea6a42'], ['#8a2a1c', '#d24a33', '#f58a5c'],
           '#1b2430', '#fff4c8', '#5c606a', ('#dfe7ea', '#f4f7f7'), fog_amt=0.3),
    scheme('Karl the Fog', ['#4a5a60', '#5a6d74', '#6c8288', '#8399a0', '#adbfc2', '#d9e3e3'], ['#4f5257', '#606368', '#73777c'], '#d2d5d2',
           ['#8d8f8c', '#aeb0ab', '#c6c8c3'], ['#8f918d', '#b4b6b0', '#cfd1cb'], ['#8e3022', '#c0402c', '#e06a48'], ['#9a3a28', '#cc4d34', '#ea8060'],
           '#2c3238', '#f2f0dc', '#73777c', ('#cdd5d7', '#eef1f1'), fog_amt=0.86, hull=('#9ea6a8', '#e2e6e4'), sail=('#b8bdbd', '#eef0ee')),
    scheme('Golden Hour', ['#4a1f4f', '#6e2a5c', '#a6405a', '#d86a4f', '#f7a65a', '#ffe1a0'], ['#3a2a3c', '#544052', '#6c5464'], '#ffd9a0',
           ['#9c6650', '#d69a6c', '#f2c28a'], ['#a66a52', '#e0a473', '#f8cf95'], ['#7a1426', '#c92d2c', '#ff7a3c'], ['#8c1d2a', '#e0402f', '#ffa055'],
           '#2a1a2c', '#fff0b0', '#6c5464', ('#f6b9a0', '#ffd8c2'), fog_amt=0.3, hull=('#c98f78', '#ffe2c4'), sail=('#e0aa88', '#fff0da')),
    scheme('Night', ['#060b1e', '#0a1430', '#111f48', '#1c2f66', '#3e58a0', '#8aa2e0'], ['#1a1d2c', '#1a1d2c', '#262a3c'], '#59607a',
           ['#2d3450', '#2d3450', '#434b6c'], ['#2c3350', '#2c3350', '#424a6a'], ['#6e1d1a', '#b3382a', '#f06c3c'], ['#7a2220', '#c8462e', '#ff8c4c'],
           '#05060c', '#fff6a8', '#d6b24c', ('#26304e', '#36406a'), hull=('#4a5068', '#8a92aa'), sail=('#5a6080', '#9aa0bc'),
           cars=dict(car_red=('#5a1622', '#a8323a'), car_white=('#6c7288', '#b4b9c8'), car_blue=('#1c2e5a', '#3a5a9a'), car_yellow=('#7a6020', '#c9a23a'),
                     car_black=('#0c0d14', '#22242e'), car_silver=('#40465a', '#7a8096')), fog_amt=0.2, lamp='#ffe9a0', night=True),
]
BAYER = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]], np.float32)/16 + 1/32
BY = np.tile(BAYER, (NH//4, NW//4))
YY, XX = np.mgrid[0:NH, 0:NW].astype(np.float32)
def load(pas, F):
    return np.asarray(Image.open('%s/frames/%s/f_%04d.png' % (gen.OUT, pas, F)).convert('RGB'), np.float32)
def decode(F):
    im = load('id', F); H, Wd, _ = im.shape; f = H // NH
    d = ((im[:, :, None, :] - IDC[None, None])**2).sum(-1); k = d.argmin(-1); ok = d.min(-1) < 25**2
    oh = np.zeros((H, Wd, len(NAMES)), np.float32); np.put_along_axis(oh, k[..., None], ok[..., None].astype(np.float32), -1)
    votes = oh.reshape(NH, f, NW, f, -1).sum((1, 3)) / (f*f)
    votes = votes + (votes > 0)*BONUS[None, None]*0.25
    ids = votes.argmax(-1)
    ids[votes.max(-1) <= 0] = I['water']
    lit = load('lit', F).mean(-1); g = lit.shape[0] // NH
    L = lit.reshape(NH, g, NW, g).mean((1, 3)) / 240.0
    return ids, L
def tor_noise(h, w, scale, seed):
    """Tileable (toroidal) smooth noise via FFT filtering, range ~[-1,1]."""
    r = np.random.default_rng(seed).normal(0, 1, (h, w)); fy = np.fft.fftfreq(h)[:, None]; fx = np.fft.fftfreq(w)[None, :]
    k = np.exp(-((fx**2 + fy**2)*(scale**2))); n = np.real(np.fft.ifft2(np.fft.fft2(r)*k)); return n/np.abs(n).max()
def aniso_noise(h, w, sl, ss, ang, seed):
    r = np.random.default_rng(seed).normal(0, 1, (h, w)); fy = np.fft.fftfreq(h)[:, None]; fx = np.fft.fftfreq(w)[None, :]
    c, s_ = math.cos(ang), math.sin(ang); a = fx*c + fy*s_; b = -fx*s_ + fy*c
    n = np.real(np.fft.ifft2(np.fft.fft2(r)*np.exp(-(a*a*sl*sl + b*b*ss*ss)))); return n/n.std()
ANG = math.radians(32)   # streak direction: down-right, like wind chop
WA = aniso_noise(NH, NW, 46, 9, ANG, 21); WB = aniso_noise(NH, NW, 30, 6, ANG, 22); WC = aniso_noise(NH, NW, 30, 6, ANG, 23)
WD = aniso_noise(NH, NW, 10, 2.4, ANG, 24)
FOGN_ = None
FOGN = aniso_noise(NH*2, NW*2, 90, 45, 0.2, 3); FOGN2 = aniso_noise(NH*2, NW*2, 40, 18, 0.2, 4)
SCRUB = aniso_noise(NH, NW, 2.2, 2.2, 0, 31)
WPPM = NH/(2*gen.CAM_H*math.tan(math.radians(gen.FOVY/2)))   # native px per metre at the water
def water_field(F):
    t = 2*math.pi*F/N
    a = np.roll(WA, int(round(F*NW/N)), axis=1)                    # broad swell drifts one tile per loop
    sh = 0.8*(WB*math.cos(3*t) + WC*math.sin(3*t))                 # choppy shimmer, 3 cycles per loop
    d = np.roll(WD, (int(round(-F*NH/N)), int(round(-2*F*NW/N))), axis=(0, 1))
    return np.roll(0.75*a + sh + 0.35*d, int(round(-gen.cam_z(F)*WPPM)), axis=0)
def fog_field(F):
    sx = int(round(F/N*NW*2))      # one full (2x-wide) tile per loop -> seamless; fog rolls in from the Pacific (left)
    sy = -gen.pan_px(F)   # fog sits at deck height: scrolls exactly with the pixel-snapped pan
    a = np.roll(FOGN, (sy, sx), (0, 1))[:NH, :NW]; b = np.roll(FOGN2, (sy, 2*sx), (0, 1))[NH//2:NH//2+NH, :NW]
    return np.clip(0.5 + 0.22*(0.8*a + 0.45*b), 0, 1)
def wakes(F):
    m = np.zeros((NH, NW), np.float32); cz = gen.cam_z(F); ta = math.tan(math.radians(19))
    def put(x, z, v):
        px = int(round(NW/2 + x*WPPM)); py = int(round(NH/2 + (z - cz)*WPPM))
        if 0 <= px < NW and 0 <= py < NH: m[py, px] = max(m[py, px], v)
    for b in gen.BOATS:
        nm, kind, z, d, L, Wd, P, x0 = b; X = gen.boat_x(b, F); stern = X - d*L/2; bow = X + d*L/2
        Lw = min(2.2*L + 15, 75)
        for k in range(int(Lw/0.5)):
            s_ = k*0.5; v = (1 - s_/Lw)**1.3; xx = stern - d*s_
            half = Wd*0.35*(1 - s_/Lw)
            for o in np.arange(-half, half + 0.01, 0.6): put(xx, z + o, v*0.95)                  # churned centre strip
            arm = Wd/2 + s_*ta
            put(xx, z + arm, v*0.85); put(xx, z - arm, v*0.85)                                  # Kelvin arms
        for o in (-Wd/2 - .6, Wd/2 + .6, -Wd/2 - 1.2, Wd/2 + 1.2): put(bow - d*L*.18, z + o, .9)   # bow wave
    return m
def slots(F, ids=None, L=None):
    if ids is None: ids, L = decode(F)
    out = np.full((NH, NW), S['w1'], np.int16)
    lv = np.clip(L + (BY - 0.5)*0.12, 0, 1.2)
    def three(name, s, m, l, lo=.66, hi=1.02):
        msk = ids == I[name]; out[msk & (lv < lo)] = S[s]; out[msk & (lv >= lo) & (lv < hi)] = S[m]; out[msk & (lv >= hi)] = S[l]
    three('road', 'road_s', 'road', 'road_l', hi=1.3); three('median', 'road_s', 'lane', 'lane', hi=1.3)
    lm = ids == I['lane']; out[lm] = np.where(lv[lm] < .66, S['road_l'], S['lane'])
    three('walk', 'walk_s', 'walk', 'walk_l', hi=1.3); three('concrete', 'conc_s', 'conc', 'conc_l', hi=1.3)
    lm_ = ids == I['land']; out[lm_ & (lv < .66)] = S['land_s']; out[lm_ & (lv >= .66)] = S['land']
    rk = ids == I['rock']; out[rk] = S['rock']; out[rk & (lv >= .9)] = S['rock_l']
    gr = ids == I['grass']; out[gr & (lv < .66)] = S['grass_s']; out[gr & (lv >= .66) & (lv < 1.3)] = S['grass']; out[gr & (lv >= 1.3)] = S['grass_l']
    # scrub speckles on land/grass (static in world space, scroll with the pan)
    scr = np.roll(SCRUB, int(round(-gen.cam_z(F)*gen.DECK_PPM)), axis=0)
    out[lm_ & (scr > 0.75)] = S['land_l']; out[lm_ & (scr < -0.8)] = S['land_s']
    out[gr & (scr > 0.7)] = S['grass_l']; out[gr & (scr < -0.75)] = S['grass_s']
    three('rail', 'or_s', 'or', 'or_l', lo=.7, hi=1.12)
    tm = np.isin(ids, [I['tower'], I['strut']])
    tl = np.where(L < .62, 0, np.where(L < 1.12, 1, 2)).astype(np.uint8)
    tl = np.asarray(Image.fromarray(np.where(tm, tl, 1).astype(np.uint8)*80).filter(ImageFilter.ModeFilter(5)))//80   # clean shadow-map speckle
    for k_, sn in enumerate(('or_s', 'or', 'or_l')): out[tm & (tl == k_)] = S[sn]
    om = np.isin(ids, [I['tower'], I['strut']])
    edge = om & ((np.roll(ids, -1, 0) != ids) | (np.roll(ids, 1, 1) != ids) | (np.abs(np.roll(L, -1, 0) - L) > .12) | (np.abs(np.roll(L, 1, 1) - L) > .12))
    out[edge] = S['or_s']
    three('cable', 'cab_s', 'cab', 'cab_l', lo=.62, hi=1.03); three('susp', 'cab_s', 'cab', 'cab_l', lo=.62, hi=1.03)
    for c in CARS: three(c, c + '_s', c, c, hi=9)
    three('hull', 'hull_s', 'hull', 'hull', hi=9); three('sail', 'sail_s', 'sail', 'sail', lo=.5, hi=9)
    mov = np.isin(ids, [I[c] for c in CARS] + [I['glass'], I['light'], I['hull'], I['sail']])
    nb = np.zeros_like(mov)
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)): nb |= np.roll(mov, (dy, dx), (0, 1))
    out[nb & np.isin(ids, [I['road'], I['lane'], I['median']])] = S['road_s']
    out[nb & (ids == I['walk'])] = S['walk_s']
    out[ids == I['glass']] = S['glass']; out[ids == I['light']] = S['light']; out[ids == I['lamp']] = S['lamp']
    # water
    wm = ids == I['water']; v = water_field(F) + (BY - 0.5)*0.25
    wl = np.digitize(v, [-0.9, 0.0, 0.85, 1.65])          # 0..4 -> w0,w1,w2,w3,foam
    wl = np.where(L < 0.75, np.maximum(wl - 2, -1), wl)          # shadowed water: darker
    wslot = np.array([S['w_sh'], S['w0'], S['w1'], S['w2'], S['w3'], S['foam']])[wl + 1]
    # boat wakes (analytic, from the same motion the Constructive3D expressions use)
    wk = wakes(F); wsl = np.where(wk > BY*0.9 + 0.08, S['foam'], np.where(wk > BY*0.6, S['w3'], -1))
    wslot = np.where(wsl >= 0, np.where(L < 0.75, np.where(wk > BY*0.9 + 0.08, S['w2'], wslot), wsl), wslot)
    # foam ring where water meets the pier / fender
    hard = np.isin(ids, [I['concrete'], I['rock']])
    near = np.zeros_like(hard)
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (2, 0), (0, 2), (-2, 0), (0, -2)): near |= np.roll(hard, (dy, dx), (0, 1))
    ph = (np.sin(XX*0.7 + YY*0.5 + 2*math.pi*F/N*6) > -0.2)
    wslot = np.where(near & ph & (L >= 0.75), S['foam'], np.where(near & (L < 0.75), S['w2'], wslot))
    out[wm] = wslot[wm]
    return out, ids, L
def add_beams(out, ids):
    """Headlight pools on the road ahead of each car (used in the night palette)."""
    o = out.copy()
    lm = ids == I['lamp']; halo = np.zeros_like(lm)
    for dy in (-2, -1, 0, 1, 2):
        for dx in (-2, -1, 0, 1, 2):
            if dy*dy + dx*dx <= 5: halo |= np.roll(lm, (dy, dx), (0, 1))
    hm = halo & ~lm & np.isin(ids, [I['walk'], I['road'], I['rail'], I['lane'], I['water']]) & (BY < 0.7)
    o[hm] = S['beam']
    return o   # (headlight cones dropped: read as glitches at this pixel size)
    hl = ids == I['light']; ys, xs = np.nonzero(hl)
    for y, x in zip(ys, xs):
        d = -1 if x >= NW//2 else 1            # northbound (right side) heads up the screen
        for k in range(1, 7):
            yy = y + d*k; w = 0 if k < 3 else 1
            for xx in range(x - w, x + w + 1):
                if 0 <= yy < NH and 0 <= xx < NW and ids[yy, xx] in (I['road'], I['lane']) and BY[yy, xx] < 1.15 - k*0.12: o[yy, xx] = S['beam']
    return o
def fogify(out, ids, F, amt):
    f = fog_field(F) + (BY - 0.5)*0.14; thr = 1.0 - 0.6*amt
    tall = np.isin(ids, [I['tower'], I['strut'], I['cable']])
    f = np.where(tall, f - 0.3, f)
    f = np.where(np.isin(ids, [I['road'], I['lane'], I['median'], I['walk'], I['rail'], I['lamp'], I['glass'], I['light']] + [I[c] for c in CARS]), f - 0.1, f)                # tower tops poke out of the fog bank
    o = out.copy(); o[f > thr] = S['fog1']; o[f > thr + 0.13] = S['fog2']
    return o
def render(F, sc, sl=None):
    if sl is None: sl = slots(F)
    out, ids, L = sl; sch = SCHEMES[sc]
    o = add_beams(out, ids) if sch['night'] else out
    o = fogify(o, ids, F, sch['fog'])
    return sch['lut'][o]
def big(img, k=5): return Image.fromarray(img).resize((NW*k, NH*k), Image.NEAREST)
def save_stills(pairs):
    out = gen.OUT + '/stills'; os.makedirs(out, exist_ok=True)
    last, sl = None, None
    for F, k in pairs:
        if F != last: last, sl = F, slots(F)
        name = SCHEMES[k]['name'].lower().replace(' ', '-')
        path = '%s/%s-f%04d.png' % (out, name, F)
        big(render(F, k, sl)).save(path)
        print(path)
if __name__ == '__main__':
    arg = sys.argv[1] if len(sys.argv) > 1 else '0'
    frames = (50, 143, 237, 279) if arg == 'stills' else (int(arg),) * len(SCHEMES)
    save_stills((F, k) for k, F in enumerate(frames))
