// ============================================================
//  scene.js — AP3 场景描述：网格、物体（模型矩阵 + 材质）、光源
//  坐标为 Y 轴向上；所有物体集中在这里定义，便于调整
// ============================================================
import { makePlane, makeCube, makeSphere, makeTorus } from "./geometry.js";

const DEG = Math.PI / 180;

// ---- 网格工厂：每个物体一个网格（也可以用同一个网格多次实例化）----
export const MESH_BUILDERS = {
    floor: () => makePlane(20, 20),
    wall: () => makePlane(16, 5),
    cube: () => makeCube(1.6),
    chromeSphere: () => makeSphere(1.0, 64, 40),
    torus: () => makeTorus(0.95, 0.34, 72, 40),
    bulb: () => makeSphere(0.26, 24, 16)
};

// ---- 光源配置（方向光 = 太阳，点光 = 灯泡）----
export const LIGHTS = {
    sun: {
        position: [-5.4, 8.6, 4.2],       // 远处"太阳"位置，着色与阴影都用它
        color: [1.0, 0.97, 0.90],
        intensity: 1.0
    },
    bulb: {
        position: [-3.6, 2.6, -2.2],
        color: [1.0, 0.80, 0.55],
        intensity: 1.6,
        attenuation: [0.25, 0.11, 0.030]   // a + b*d + c*d^2
    }
};

// ---- 场景物体（≥5 个，材质参数全部作为 uniform 参与光照）----
export const OBJECTS = [
    {
        id: 1,
        name: "石砖地面",
        mesh: "floor",
        castShadow: false,
        receiveShadow: true,
        material: {
            color: [0.95, 0.94, 0.92],
            texture: "floor",
            uvScale: [5, 5],
            reflectivity: 0.0,
            emissive: [0, 0, 0]
        },
        model: mat4()
    },
    {
        id: 2,
        name: "红砖墙（后墙）",
        mesh: "wall",
        // 平面网格躺在 XZ 面（法线 +Y），绕 X 轴 +90° 后变竖直、法线朝 +Z
        model: mult(translate(0, 2.5, -5.0), rotateX(90 * DEG)),
        castShadow: false,
        receiveShadow: true,
        material: {
            color: [0.95, 0.95, 0.95],
            texture: "brick",
            uvScale: [6.5, 1],
            reflectivity: 0.0,
            emissive: [0, 0, 0]
        }
    },
    {
        id: 7,
        name: "红砖墙（左墙）",
        mesh: "wall",
        // 先 rotateY(90°) 把宽度转到 Z 方向，再 rotateZ(-90°) 把法线转到 +X
        model: mult(translate(-8.0, 2.5, 0), mult(rotateZ(-90 * DEG), rotateY(90 * DEG))),
        castShadow: false,
        receiveShadow: true,
        material: {
            color: [0.95, 0.95, 0.95],
            texture: "brick",
            uvScale: [6.5, 1],
            reflectivity: 0.0,
            emissive: [0, 0, 0]
        }
    },
    {
        id: 3,
        name: "木箱",
        mesh: "cube",
        model: mult(translate(-2.2, 0.8, -1.3), rotateY(24 * DEG)),
        castShadow: true,
        receiveShadow: true,
        material: {
            color: [1.0, 1.0, 1.0],
            texture: "wood",
            uvScale: [1, 1],
            reflectivity: 0.0,
            emissive: [0, 0, 0]
        }
    },
    {
        id: 4,
        name: "高反射铬球",
        mesh: "chromeSphere",
        model: translate(1.7, 1.0, -0.6),
        castShadow: true,
        receiveShadow: false,
        material: {
            color: [0.04, 0.045, 0.05],
            texture: null,
            uvScale: [1, 1],
            reflectivity: 0.95,
            emissive: [0, 0, 0]
        }
    },
    {
        id: 5,
        name: "金色圆环",
        mesh: "torus",
        model: mult(translate(3.4, 1.15, 0.9), mult(rotateY(-18 * DEG), rotateX(62 * DEG))),
        castShadow: true,
        receiveShadow: false,
        material: {
            color: [0.88, 0.70, 0.26],
            texture: null,
            uvScale: [1, 1],
            reflectivity: 0.12,
            emissive: [0, 0, 0]
        }
    },
    {
        id: 6,
        name: "点光源灯泡",
        mesh: "bulb",
        model: translate(...LIGHTS.bulb.position),
        castShadow: false,
        receiveShadow: false,
        material: {
            color: [1.0, 0.85, 0.62],
            texture: null,
            uvScale: [1, 1],
            reflectivity: 0.0,
            emissive: [0.95, 0.72, 0.42]
        }
    }
];

// 拾取用 ID 颜色（编码到 RGB，n 最大 255）
export function idColor(id) {
    return [(id % 256) / 255, Math.floor(id / 256) / 255, 0];
}
