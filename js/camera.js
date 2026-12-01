// ============================================================
//  camera.js — 轨道相机（球坐标）+ 投影矩阵
//  鼠标拖拽改变 θ/φ，滚轮改变半径；不使用 lookAt 之外的假设
// ============================================================

export const camera = {
    theta: 0.72,        // 水平角
    phi: 1.12,          // 垂直角（0 = 正上方）
    radius: 11.5,
    target: [0, 1.5, 0],
    fov: 50 * Math.PI / 180,
    near: 0.1,
    far: 60
};

export function eyePosition() {
    const s = Math.sin(camera.phi);
    return [
        camera.target[0] + camera.radius * s * Math.cos(camera.theta),
        camera.target[1] + camera.radius * Math.cos(camera.phi),
        camera.target[2] + camera.radius * s * Math.sin(camera.theta)
    ];
}

export function getViewMatrix() {
    return lookAt(eyePosition(), camera.target, vec3(0, 1, 0));
}

export function getProjectionMatrix(aspect) {
    return perspective(camera.fov, aspect, camera.near, camera.far);
}

export function orbit(dx, dy) {
    camera.theta -= dx * 0.008;
    camera.phi = Math.max(0.12, Math.min(Math.PI / 2 + 0.35, camera.phi + dy * 0.008));
}

export function zoom(deltaY) {
    camera.radius *= (deltaY > 0 ? 1.06 : 1 / 1.06);
    camera.radius = Math.max(4.0, Math.min(22, camera.radius));
}
