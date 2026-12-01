// ============================================================
//  state.js — 全局可调状态（面板 <-> 渲染器 的唯一数据通道）
// ============================================================
export const state = {
    // Phong 三个分量参数（全部以 uniform 传入着色器）
    ambientStrength: 0.35,
    ambientColor: [0.82, 0.88, 1.0],
    specularStrength: 0.55,
    shininess: 48,

    // 三分量独立开关
    useAmbient: true,
    useDiffuse: true,
    useSpecular: true,

    // 光源强度
    dirIntensity: 1.0,
    pointIntensity: 1.6,

    // 着色模型：0 = Phong，1 = Blinn-Phong（选做 E3）
    specModel: 0,

    // 阴影贴图参数（阴影相机可调）
    shadowEnabled: true,
    shadowExtent: 9.0,
    shadowBias: 0.0035,
    shadowRadius: 1,

    // 拾取
    selectedId: -1
};
