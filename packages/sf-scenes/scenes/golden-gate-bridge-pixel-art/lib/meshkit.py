"""Tiny mesh kit for Constructive3D geo:mesh nodes (positions / indices / colors / uvs)."""
import math

def sub(a, b): return (a[0]-b[0], a[1]-b[1], a[2]-b[2])
def add(a, b): return (a[0]+b[0], a[1]+b[1], a[2]+b[2])
def mul(a, s): return (a[0]*s, a[1]*s, a[2]*s)
def dot(a, b): return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
def cross(a, b): return (a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0])
def norm(a):
    l = math.sqrt(dot(a, a)) or 1.0
    return (a[0]/l, a[1]/l, a[2]/l)

def perp_frame(axis):
    axis = norm(axis)
    ref = (0, 1, 0) if abs(axis[1]) < 0.9 else (1, 0, 0)
    u = norm(cross(axis, ref)); w = cross(axis, u)
    return u, w


class Mesh:
    def __init__(self, name, smooth=True, uvs=False):
        self.name, self.smooth, self.use_uv = name, smooth, uvs
        self.p, self.c, self.uv, self.i = [], [], [], []

    def v(self, pt, col, uv=(0, 0)):
        self.p.append(pt); self.c.append(col); self.uv.append(uv)
        return len(self.p) - 1

    def tri(self, a, b, c, out=None):
        """Add a triangle; if `out` is given, orient it so its normal faces `out`."""
        if out is not None:
            n = cross(sub(self.p[b], self.p[a]), sub(self.p[c], self.p[a]))
            if dot(n, out) < 0: b, c = c, b
        self.i += [a, b, c]

    def quad(self, a, b, c, d, out=None):
        if out is not None:
            n = cross(sub(self.p[c], self.p[a]), sub(self.p[d], self.p[b]))
            if dot(n, out) < 0: a, b, c, d = a, d, c, b
        self.i += [a, b, c, a, c, d]

    # ---- primitives -------------------------------------------------------
    def box(self, x0, y0, z0, x1, y1, z1, col, faces='xXyYzZ'):
        x0, x1 = min(x0, x1), max(x0, x1); y0, y1 = min(y0, y1), max(y0, y1); z0, z1 = min(z0, z1), max(z0, z1)
        F = {
            'x': ([(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)], (-1, 0, 0)),
            'X': ([(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)], (1, 0, 0)),
            'y': ([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], (0, -1, 0)),
            'Y': ([(x0, y1, z0), (x0, y1, z1), (x1, y1, z1), (x1, y1, z0)], (0, 1, 0)),
            'z': ([(x0, y0, z0), (x0, y1, z0), (x1, y1, z0), (x1, y0, z0)], (0, 0, -1)),
            'Z': ([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], (0, 0, 1)),
        }
        for f in faces:
            pts, n = F[f]
            ids = [self.v(p, col) for p in pts]
            self.quad(*ids, out=n)

    def quadpts(self, pts, col, out):
        ids = [self.v(p, col) for p in pts]
        self.quad(*ids, out=out)

    def cyl(self, p0, p1, r, col, seg=16, caps=True, r1=None, inward=False):
        r1 = r if r1 is None else r1
        axis = sub(p1, p0); u, w = perp_frame(axis)
        ring0, ring1 = [], []
        for k in range(seg):
            t = 2*math.pi*k/seg; d = add(mul(u, math.cos(t)), mul(w, math.sin(t)))
            ring0.append((self.v(add(p0, mul(d, r)), col), d))
            ring1.append((self.v(add(p1, mul(d, r1)), col), d))
        for k in range(seg):
            a, da = ring0[k]; b, _ = ring0[(k+1) % seg]; c, _ = ring1[(k+1) % seg]; d, _ = ring1[k]
            self.quad(a, b, c, d, out=mul(da, -1) if inward else da)
        if caps:
            for P, R, sgn in ((p0, r, -1), (p1, r1, 1)):
                ctr = self.v(P, col)
                ids = [self.v(add(P, mul(add(mul(u, math.cos(2*math.pi*k/seg)), mul(w, math.sin(2*math.pi*k/seg))), R)), col) for k in range(seg)]
                for k in range(seg):
                    self.tri(ctr, ids[k], ids[(k+1) % seg], out=mul(axis, sgn))

    def pipe(self, pts, r, col, seg=14, joint=True):
        for a, b in zip(pts, pts[1:]):
            self.cyl(a, b, r, col, seg, caps=False)
        for p in pts[1:-1]:
            if joint: self.sphere(p, (r, r, r), col, 10, 6)
        for p, q in ((pts[0], pts[1]), (pts[-1], pts[-2])):
            ax = norm(sub(p, q)); self.cyl(p, add(p, mul(ax, 0.0005)), r, col, seg, caps=True)

    def sphere(self, c, rad, col, seg=16, rings=10):
        grid = []
        for j in range(rings+1):
            ph = math.pi*j/rings; row = []
            for k in range(seg+1):
                th = 2*math.pi*k/seg
                d = (math.sin(ph)*math.cos(th), math.cos(ph), math.sin(ph)*math.sin(th))
                row.append(self.v((c[0]+d[0]*rad[0], c[1]+d[1]*rad[1], c[2]+d[2]*rad[2]), col))
            grid.append(row)
        for j in range(rings):
            for k in range(seg):
                a, b, cc, d = grid[j][k], grid[j][k+1], grid[j+1][k+1], grid[j+1][k]
                mid = mul(add(self.p[a], self.p[cc]), 0.5)
                self.quad(a, b, cc, d, out=sub(mid, c))

    def torus(self, c, axis, R, r, col, seg=40, side=4):
        u, w = perp_frame(axis); axis = norm(axis); grid = []
        for k in range(seg+1):
            t = 2*math.pi*k/seg; d = add(mul(u, math.cos(t)), mul(w, math.sin(t)))
            cc = add(c, mul(d, R)); row = []
            for j in range(side+1):
                s = 2*math.pi*j/side; e = add(mul(d, math.cos(s)), mul(axis, math.sin(s)))
                row.append((self.v(add(cc, mul(e, r)), col), e))
            grid.append(row)
        for k in range(seg):
            for j in range(side):
                a, e = grid[k][j]; b, _ = grid[k+1][j]; cc, _ = grid[k+1][j+1]; d, _ = grid[k][j+1]
                self.quad(a, b, cc, d, out=e)

    def loft(self, rings, col, seg=24, caps=(True, True), uv_scale=None, colfn=None):
        """rings: list of (center, ex, ey, a, b). Elliptical rings joined into a tube."""
        grid = []; vacc = 0.0
        for j, (c, ex, ey, a, b) in enumerate(rings):
            if j: vacc += math.sqrt(dot(sub(c, rings[j-1][0]), sub(c, rings[j-1][0])))
            row = []
            for k in range(seg+1):
                t = 2*math.pi*k/seg
                p = add(c, add(mul(ex, a*math.sin(t)), mul(ey, b*math.cos(t))))
                uv = (k/seg*uv_scale[0], vacc*uv_scale[1]) if uv_scale else (0, 0)
                row.append(self.v(p, colfn(p) if colfn else col, uv))
            grid.append(row)
        for j in range(len(rings)-1):
            for k in range(seg):
                a, b, cc, d = grid[j][k], grid[j][k+1], grid[j+1][k+1], grid[j+1][k]
                ctr = mul(add(rings[j][0], rings[j+1][0]), 0.5)
                mid = mul(add(self.p[a], self.p[cc]), 0.5)
                self.quad(a, b, cc, d, out=sub(mid, ctr))
        for end, flag in ((0, caps[0]), (len(rings)-1, caps[1])):
            if not flag: continue
            c = rings[end][0]; other = rings[1 if end == 0 else -2][0]; out = sub(c, other)
            ctr = self.v(c, col)
            for k in range(seg):
                self.tri(ctr, grid[end][k], grid[end][k+1], out=out)

    def shell(self, rings, col, seg=28, thick=0.012):
        """Partial elliptical rings (center, a, b, opening) around +Y with thickness; opening
        is the half-angle left open at the front (+Z). Used for hair."""
        outer, inner = [], []
        for (c, a, b, op) in rings:
            ro, ri = [], []
            for k in range(seg+1):
                t = op + (2*math.pi-2*op)*k/seg
                d = (math.sin(t), 0, math.cos(t))
                ro.append(self.v((c[0]+a*d[0], c[1], c[2]+b*d[2]), col))
                ri.append(self.v((c[0]+(a-thick)*d[0], c[1], c[2]+(b-thick)*d[2]), col))
            outer.append(ro); inner.append(ri)
        n = len(rings)
        for j in range(n-1):
            cj = rings[j][0]; cn = rings[j+1][0]; ctr = mul(add(cj, cn), 0.5)
            for k in range(seg):
                a, b, cc, d = outer[j][k], outer[j][k+1], outer[j+1][k+1], outer[j+1][k]
                mid = mul(add(self.p[a], self.p[cc]), 0.5); self.quad(a, b, cc, d, out=sub(mid, ctr))
                a, b, cc, d = inner[j][k], inner[j][k+1], inner[j+1][k+1], inner[j+1][k]
                mid = mul(add(self.p[a], self.p[cc]), 0.5); self.quad(a, b, cc, d, out=sub(ctr, mid))
            for k, sgn in ((0, -1), (seg, 1)):  # side edges
                a, b, cc, d = outer[j][k], inner[j][k], inner[j+1][k], outer[j+1][k]
                kk = 1 if k == 0 else seg-1
                tang = sub(self.p[outer[j][k]], self.p[outer[j][kk]])
                self.quad(a, b, cc, d, out=tang)
        for j, out in ((0, (0, 1, 0)), (n-1, (0, -1, 0))):
            for k in range(seg):
                self.quad(outer[j][k], outer[j][k+1], inner[j][k+1], inner[j][k], out=out)

    def tri_count(self): return len(self.i)//3

    def emit(self, f, digits=4):
        fmt = lambda xs: ','.join(('%.*f' % (digits, x)).rstrip('0').rstrip('.') if isinstance(x, float) else str(x) for x in xs)
        flat = [x for p in self.p for x in p]
        f.write('add /geo/%s geo:mesh\n' % self.name)
        f.write('set positions [%s]\n' % fmt([float(x) for x in flat]))
        f.write('set indices [%s]\n' % ','.join(map(str, self.i)))
        f.write('set colors [%s]\n' % fmt([float(min(1, max(0, x))) for c in self.c for x in c]))
        if self.use_uv:
            f.write('set uvs [%s]\n' % fmt([float(x) for uv in self.uv for x in uv]))
        if self.smooth: f.write('set smooth true\n')
        f.write('\n')
