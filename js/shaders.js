// ============================================================
//  shaders.js — AP3 全部着色器源码
//  1) Phong 主着色器（手写，教材 Ch6 光照模型 + Ch7 环境贴图 + Ch8 阴影贴图）
//  2) 深度着色器（阴影第一遍：只写深度）
//  3) 拾取着色器（颜色编码拾取，教材 3.9 思想）
// ============================================================

// ------------------------ 1. Phong 主着色器 ------------------------
export const phongVertexShaderSource = `#version 300 es
in vec3 aPosition;
in vec3 aNormal;
in vec2 aTexCoord;

uniform mat4 uModel;
uniform mat4 uView;
uniform mat4 uProj;
uniform mat4 uLightMatrix;     // 世界空间 -> 光源裁剪空间
uniform mat3 uNormalMatrix;    // 模型矩阵左上 3x3 的逆转置
uniform vec2 uUVScale;         // UV 重复次数（平铺）

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vTexCoord;
out vec4 vLightSpacePos;

void main() {
    vec4 world = uModel * vec4(aPosition, 1.0);
    vWorldPos = world.xyz;
    vNormal = normalize(uNormalMatrix * aNormal);
    vTexCoord = aTexCoord * uUVScale;
    vLightSpacePos = uLightMatrix * world;
    gl_Position = uProj * uView * world;
}
`;

export const phongFragmentShaderSource = `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vTexCoord;
in vec4 vLightSpacePos;

uniform vec3 uCameraPos;

// ---------- 光源 ----------
uniform vec3 uLightPos;        // 方向光的"太阳位置"（远点，用方向近似）
uniform vec3 uLightColor;
uniform float uLightIntensity;

uniform vec3 uPointPos;
uniform vec3 uPointColor;
uniform float uPointIntensity;
uniform vec3 uAttenuation;     // a + b*d + c*d^2

// ---------- Phong 材质参数（全部以 uniform 暴露）----------
uniform float uAmbientStrength;
uniform vec3  uAmbientColor;
uniform vec3  uDiffuseColor;
uniform float uSpecularStrength;
uniform float uShininess;
uniform vec3  uSpecularColor;

// ---------- 三分量独立开关 ----------
uniform float uUseAmbient;
uniform float uUseDiffuse;
uniform float uUseSpecular;

// ---------- 其它材质 ----------
uniform vec3  uEmissive;
uniform float uSelected;        // 是否被拾取选中（1 = 选中）
uniform float uReflectivity;    // 环境贴图反射比例
uniform int   uSpecularModel;   // 0 = Phong, 1 = Blinn-Phong（选做 E3）

uniform sampler2D uTexture;
uniform bool uUseTexture;
uniform samplerCube uEnvMap;

// ---------- 阴影贴图（第二遍采样）----------
uniform sampler2D uShadowMap;
uniform bool uUseShadow;
uniform float uShadowBias;
uniform float uTexelSize;       // 1 / 阴影贴图边长
uniform int uShadowRadius;      // PCF 半径（0..2）

out vec4 fragColor;

// 阴影比较：把当前片元投影到光源空间，与第一遍写入的最近深度比较
float shadowFactor(vec3 N, vec3 L) {
    if (!uUseShadow) return 1.0;
    vec3 ndc = vLightSpacePos.xyz / vLightSpacePos.w;
    vec2 uv = ndc.xy * 0.5 + 0.5;
    float depth = ndc.z * 0.5 + 0.5;
    if (uv.x <= 0.0 || uv.x >= 1.0 || uv.y <= 0.0 || uv.y >= 1.0 || depth >= 1.0) return 1.0;

    // 斜率相关的深度偏移，缓解自阴影（shadow acne）
    float bias = uShadowBias * (1.0 - 0.7 * max(dot(N, L), 0.0));
    float sum = 0.0;
    float cnt = 0.0;
    for (int y = -2; y <= 2; y++) {
        for (int x = -2; x <= 2; x++) {
            if (abs(float(x)) > float(uShadowRadius) || abs(float(y)) > float(uShadowRadius)) continue;
            float s = texture(uShadowMap, uv + vec2(float(x), float(y)) * uTexelSize).r;
            sum += (depth - bias <= s) ? 1.0 : 0.0;
            cnt += 1.0;
        }
    }
    return sum / cnt;
}

// 单光源 Phong 累加：环境光在 main 中单独处理，这里只算漫反射 + 镜面
void addLight(vec3 N, vec3 V, vec3 L, vec3 lightColor, float intensity, float shadow,
              inout vec3 diffuse, inout vec3 specular) {
    float ndotl = max(dot(N, L), 0.0);
    diffuse += uUseDiffuse * lightColor * intensity * shadow * ndotl;

    // Phong：R = reflect(-L, N)；Blinn-Phong：H = normalize(L + V)
    vec3 H = (uSpecularModel == 1) ? normalize(L + V) : reflect(-L, N);
    float ndoth = max(dot(N, H), 0.0);
    float specTerm = (ndotl > 0.0) ? pow(ndoth, uShininess) : 0.0;
    specular += uUseSpecular * uSpecularColor * uSpecularStrength * lightColor * intensity * shadow * specTerm;
}

void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(uCameraPos - vWorldPos);

    vec3 albedo = uDiffuseColor;
    if (uUseTexture) albedo *= texture(uTexture, vTexCoord).rgb;

    // ---- 环境光分量 ----
    vec3 ambient = uUseAmbient * uAmbientStrength * uAmbientColor * albedo;

    vec3 diffuse = vec3(0.0);
    vec3 specular = vec3(0.0);

    // ---- 方向光（太阳，接收阴影）----
    vec3 Ld = normalize(uLightPos - vWorldPos);
    float sDir = shadowFactor(N, Ld);
    addLight(N, V, Ld, uLightColor, uLightIntensity, sDir, diffuse, specular);

    // ---- 点光源（灯泡，平方衰减）----
    if (uPointIntensity > 0.0) {
        vec3 Lp = uPointPos - vWorldPos;
        float dist = length(Lp);
        Lp = Lp / max(dist, 1e-4);
        float att = 1.0 / (uAttenuation.x + uAttenuation.y * dist + uAttenuation.z * dist * dist);
        addLight(N, V, Lp, uPointColor, uPointIntensity * att, 1.0, diffuse, specular);
    }

    vec3 color = ambient + diffuse * albedo + specular + uEmissive;

    // ---- 环境贴图反射（教材 7.6 reflection mapping）----
    if (uReflectivity > 0.001) {
        vec3 R = reflect(-V, N);
        vec3 env = texture(uEnvMap, R).rgb * 1.15;
        float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        float mixK = clamp(uReflectivity * (0.75 + 0.35 * fres), 0.0, 1.0);
        color = mix(color, env, mixK);
    }

    // ---- 拾取选中高亮：菲涅尔边缘光（描边效果）----
    float rim = pow(1.0 - max(dot(N, V), 0.0), 2.5);
    color += uSelected * rim * vec3(0.30, 0.85, 1.20);

    fragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;

// ------------------------ 2. 深度着色器（阴影第一遍）-----------------------
export const depthVertexShaderSource = `#version 300 es
in vec3 aPosition;
uniform mat4 uModel;
uniform mat4 uLightMatrix;
void main() {
    gl_Position = uLightMatrix * uModel * vec4(aPosition, 1.0);
}
`;

export const depthFragmentShaderSource = `#version 300 es
precision highp float;
out vec4 fragColor;
void main() {
    fragColor = vec4(1.0);
}
`;

// ------------------------ 3. 拾取着色器（颜色编码）-----------------------
export const pickVertexShaderSource = `#version 300 es
in vec3 aPosition;
uniform mat4 uModel;
uniform mat4 uViewProj;
void main() {
    gl_Position = uViewProj * uModel * vec4(aPosition, 1.0);
}
`;

export const pickFragmentShaderSource = `#version 300 es
precision highp float;
uniform vec3 uIDColor;
out vec4 fragColor;
void main() {
    fragColor = vec4(uIDColor, 1.0);
}
`;
