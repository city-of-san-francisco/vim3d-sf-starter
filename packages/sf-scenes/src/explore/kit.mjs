/**
 * A building kit. Structures are assembled from ordinary solids, each given a colour
 * and a finish, and merged into one mesh that wears the same material as the sculpts.
 */
import * as THREE from 'three';
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), n3 = new THREE.Matrix3(), v = new THREE.Vector3(), col = new THREE.Color();
const unitBox = new THREE.BoxGeometry(1, 1, 1);
const cylinders = new Map();
const cylinder = (sides, top, open = false) => {
    const key = `${sides}|${top}|${open}`;
    let g = cylinders.get(key);
    if (!g) {
        g = new THREE.CylinderGeometry(top, 1, 1, sides, 1, open);
        cylinders.set(key, g);
    }
    return g;
};
export class Kit {
    pos = [];
    nor = [];
    col = [];
    mat = [];
    uv = [];
    extra = [];
    /** A value carried on every vertex added from now on, for a shader that wants one. */
    tag = 0;
    /**
     * Where on a texture sheet plain solids should sample. Without it a box carries its own
     * 0-to-1 coordinates and wears the whole sheet on every face.
     */
    plainUv = null;
    /** Adds any geometry, transformed by `matrix`. */
    add(g, matrix, f, textured = false) {
        const src = g.index ? g.toNonIndexed() : g, P = src.attributes.position, N = src.attributes.normal, U = textured || !this.plainUv ? src.attributes.uv : null, flat = this.plainUv ?? [0, 0];
        n3.getNormalMatrix(matrix);
        col.set(f.color);
        for (let i = 0; i < P.count; i++) {
            v.fromBufferAttribute(P, i).applyMatrix4(matrix);
            this.pos.push(v.x, v.y, v.z);
            v.fromBufferAttribute(N, i).applyMatrix3(n3).normalize();
            this.nor.push(v.x, v.y, v.z);
            this.col.push(col.r, col.g, col.b);
            this.mat.push(f.rough ?? 0.8, f.metal ?? 0, f.emit ?? 0);
            this.uv.push(U ? U.getX(i) : flat[0], U ? U.getY(i) : flat[1]);
            this.extra.push(this.tag);
        }
        return this;
    }
    place(x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
        return m4.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), s.set(sx, sy, sz));
    }
    /** A box by its centre and full size, turned about y by `ry`. */
    box(x, y, z, w, h, d, f, ry = 0, rx = 0, rz = 0) { return this.add(unitBox, this.place(x, y, z, w, h, d, rx, ry, rz), f); }
    /** A box standing on y = `y0`. */
    block(x, y0, z, w, h, d, f, ry = 0) { return this.box(x, y0 + h / 2, z, w, h, d, f, ry); }
    /** An upright cylinder or cone standing on `y0`. `top` is the top radius as a fraction of the bottom. */
    post(x, y0, z, radius, h, f, sides = 12, top = 1) { return this.add(cylinder(sides, top), this.place(x, y0 + h / 2, z, radius, h, radius), f); }
    /** A round bar between two points. */
    bar(a, b, radius, f, sides = 6) {
        const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len = Math.hypot(dx, dy, dz);
        q.setFromUnitVectors(v.set(0, 1, 0), p.set(dx / len, dy / len, dz / len).clone());
        m4.compose(p.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), q, s.set(radius, len, radius));
        return this.add(cylinder(sides, 1), m4, f);
    }
    /** A ball, or a dome if `squash` is given. */
    ball(x, y, z, radius, f, squashY = 1, detail = 12) { return this.add(new THREE.SphereGeometry(1, detail, Math.max(6, detail / 2 | 0)), this.place(x, y, z, radius, radius * squashY, radius), f); }
    /** A roof with a ridge along its length: a prism on a `w` by `d` base rising `h`. */
    gable(x, y0, z, w, h, d, f, ry = 0) {
        const g = new THREE.BufferGeometry(), a = w / 2, b = d / 2;
        // Ridge runs along z. Two slopes and two triangular ends.
        const P = [-a, 0, b, a, 0, b, 0, h, b, a, 0, -b, -a, 0, -b, 0, h, -b, -a, 0, -b, -a, 0, b, 0, h, b, -a, 0, -b, 0, h, b, 0, h, -b, a, 0, b, a, 0, -b, 0, h, -b, a, 0, b, 0, h, -b, 0, h, b];
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
        g.computeVertexNormals();
        g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((P.length / 3) * 2).fill(0), 2));
        return this.add(g, this.place(x, y0, z, 1, 1, 1, 0, ry), f);
    }
    /** A flat panel facing +z before turning, textured from a rectangle of an atlas. */
    panel(x, y, z, w, h, ry, uv, f) {
        const g = new THREE.PlaneGeometry(1, 1), U = g.attributes.uv;
        for (let i = 0; i < U.count; i++)
            U.setXY(i, uv[0] + U.getX(i) * (uv[2] - uv[0]), uv[1] + U.getY(i) * (uv[3] - uv[1]));
        return this.add(g, this.place(x, y, z, w, h, 1, 0, ry), f, true);
    }
    get empty() { return this.pos.length === 0; }
    /** How many vertices have been added so far. */
    get size() { return this.pos.length / 3; }
    build(withUv = false, tagName) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
        g.setAttribute('matl', new THREE.Float32BufferAttribute(this.mat, 3));
        if (withUv)
            g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
        if (tagName)
            g.setAttribute(tagName, new THREE.Float32BufferAttribute(this.extra, 1));
        g.computeBoundingSphere();
        g.computeBoundingBox();
        return g;
    }
}
