// ============================================================
//  geometry.js — AP3 基础几何体生成器
//  统一约定：Y 轴向上，返回
//    { positions, normals, uvs, indices, count }
//  positions/normals/uvs 为 Float32Array，indices 为 Uint16Array
// ============================================================

function pack(positions, normals, uvs, indices) {
    return {
        positions: new Float32Array(positions),
        normals: new Float32Array(normals),
        uvs: new Float32Array(uvs),
        indices: new Uint16Array(indices),
        count: indices.length
    };
}

// ---- 平面（躺在 XZ 平面上，法线朝 +Y）----
export function makePlane(w = 1, h = 1) {
    const hw = w / 2, hh = h / 2;
    return pack(
        [-hw, 0, -hh, hw, 0, -hh, hw, 0, hh, -hw, 0, hh],
        [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
        [0, 0, 1, 0, 1, 1, 0, 1],
        [0, 1, 2, 0, 2, 3]
    );
}

// ---- 立方体（6 面 × 4 顶点，UV 每面独立 0..1）----
export function makeCube(s = 1) {
    const h = s / 2;
    const positions = [], normals = [], uvs = [], indices = [];
    // [法线, 由法线决定的 u 轴, v 轴, 面起点]
    const faces = [
        { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] },   // +Y
        { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },   // -Y
        { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },    // +Z
        { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },  // -Z
        { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] },   // +X
        { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] }    // -X
    ];
    faces.forEach((f) => {
        const base = positions.length / 3;
        const n = f.n, u = f.u, v = f.v;
        const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
        corners.forEach(([cu, cv]) => {
            const sx = n[0] * h + u[0] * cu * h + v[0] * cv * h;
            const sy = n[1] * h + u[1] * cu * h + v[1] * cv * h;
            const sz = n[2] * h + u[2] * cu * h + v[2] * cv * h;
            positions.push(sx, sy, sz);
            normals.push(n[0], n[1], n[2]);
            uvs.push((cu + 1) / 2, (cv + 1) / 2);
        });
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    });
    return pack(positions, normals, uvs, indices);
}

// ---- 球（经纬网格）----
export function makeSphere(r = 1, segU = 48, segV = 32) {
    const positions = [], normals = [], uvs = [], indices = [];
    for (let j = 0; j <= segV; j++) {
        const phi = (j / segV) * Math.PI;              // 0..π（上到下）
        const sinP = Math.sin(phi), cosP = Math.cos(phi);
        for (let i = 0; i <= segU; i++) {
            const theta = (i / segU) * Math.PI * 2;
            const x = sinP * Math.cos(theta), y = cosP, z = sinP * Math.sin(theta);
            positions.push(r * x, r * y, r * z);
            normals.push(x, y, z);
            uvs.push(i / segU, 1 - j / segV);
        }
    }
    const rowLen = segU + 1;
    for (let j = 0; j < segV; j++) {
        for (let i = 0; i < segU; i++) {
            const a = j * rowLen + i, b = a + 1, c = a + rowLen, d = c + 1;
            indices.push(a, c, b, b, c, d);
        }
    }
    return pack(positions, normals, uvs, indices);
}

// ---- 圆环（绕 Y 轴，管截面半径 r）----
export function makeTorus(R = 1, r = 0.3, segU = 64, segV = 32) {
    const positions = [], normals = [], uvs = [], indices = [];
    for (let i = 0; i <= segU; i++) {
        const u = (i / segU) * Math.PI * 2;
        const cu = Math.cos(u), su = Math.sin(u);
        for (let j = 0; j <= segV; j++) {
            const v = (j / segV) * Math.PI * 2;
            const cv = Math.cos(v), sv = Math.sin(v);
            positions.push((R + r * cv) * cu, r * sv, (R + r * cv) * su);
            normals.push(cv * cu, sv, cv * su);
            uvs.push(i / segU, j / segV);
        }
    }
    const rowLen = segV + 1;
    for (let i = 0; i < segU; i++) {
        for (let j = 0; j < segV; j++) {
            const a = i * rowLen + j, b = a + 1, c = a + rowLen, d = c + 1;
            indices.push(a, c, b, b, c, d);
        }
    }
    return pack(positions, normals, uvs, indices);
}

// ---- 法线矩阵：模型矩阵左上 3×3 的逆转置（保证非均匀缩放下法线仍正确）----
export function normalMatrixFromMat4(m) {
    // 取列主序左上 3×3
    const a00 = m[0], a01 = m[4], a02 = m[8];
    const a10 = m[1], a11 = m[5], a12 = m[9];
    const a20 = m[2], a21 = m[6], a22 = m[10];
    const b01 = a22 * a11 - a12 * a21;
    const b11 = -a22 * a10 + a12 * a20;
    const b21 = a21 * a10 - a11 * a20;
    let det = a00 * b01 + a01 * b11 + a02 * b21;
    if (Math.abs(det) < 1e-8) det = 1e-8;
    const id = 1.0 / det;
    // 逆矩阵
    const i00 = b01 * id, i01 = (-a22 * a01 + a02 * a21) * id, i02 = (a12 * a01 - a02 * a11) * id;
    const i10 = b11 * id, i11 = (a22 * a00 - a02 * a20) * id, i12 = (-a12 * a00 + a02 * a10) * id;
    const i20 = b21 * id, i21 = (-a21 * a00 + a01 * a20) * id, i22 = (a11 * a00 - a01 * a10) * id;
    // 逆转置，再按列主序写出
    return new Float32Array([
        i00, i01, i02,
        i10, i11, i12,
        i20, i21, i22
    ]);
}
