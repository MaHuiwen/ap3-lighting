// ============================================================
//  renderer.js — AP3 渲染器：三遍渲染
//    第 1 遍  阴影：场景（投射体）写入深度纹理（FBO）
//    第 2 遍  主画面：Phong + 纹理 + 立方体环境贴图 + 阴影比较
//    第 3 遍  拾取：每个物体一种纯色 ID，读像素反查物体
// ============================================================
import {
    phongVertexShaderSource, phongFragmentShaderSource,
    depthVertexShaderSource, depthFragmentShaderSource,
    pickVertexShaderSource, pickFragmentShaderSource
} from "./shaders.js";
import { normalMatrixFromMat4 } from "./geometry.js";
import { OBJECTS, LIGHTS, idColor, MESH_BUILDERS } from "./scene.js";
import { camera, getViewMatrix, getProjectionMatrix, eyePosition } from "./camera.js";
import { state } from "./state.js";

const SHADOW_SIZE = 2048;

function locs(gl, program, names) {
    const out = {};
    for (const n of names) out[n] = gl.getUniformLocation(program, n);
    return out;
}

export class Renderer {
    constructor(gl, canvas) {
        this.gl = gl;
        this.canvas = canvas;
        this.textures = {};
        this.whiteTex = null;
        this.envMap = null;
        this.meshes = {};
        this.pickBuf = new Uint8Array(4);
    }

    // ---------- 资源准备 ----------
    async init() {
        const gl = this.gl;

        this.programPhong = initShaders(gl, phongVertexShaderSource, phongFragmentShaderSource);
        this.programDepth = initShaders(gl, depthVertexShaderSource, depthFragmentShaderSource);
        this.programPick = initShaders(gl, pickVertexShaderSource, pickFragmentShaderSource);

        this.locPhong = locs(gl, this.programPhong, [
            "uModel", "uView", "uProj", "uLightMatrix", "uNormalMatrix", "uUVScale",
            "uCameraPos", "uLightPos", "uLightColor", "uLightIntensity",
            "uPointPos", "uPointColor", "uPointIntensity", "uAttenuation",
            "uAmbientStrength", "uAmbientColor", "uDiffuseColor",
            "uSpecularStrength", "uShininess", "uSpecularColor",
            "uUseAmbient", "uUseDiffuse", "uUseSpecular",
            "uEmissive", "uSelected", "uReflectivity", "uSpecularModel",
            "uTexture", "uUseTexture", "uEnvMap",
            "uShadowMap", "uUseShadow", "uShadowBias", "uTexelSize", "uShadowRadius"
        ]);
        this.attribPhong = {
            aPosition: gl.getAttribLocation(this.programPhong, "aPosition"),
            aNormal: gl.getAttribLocation(this.programPhong, "aNormal"),
            aTexCoord: gl.getAttribLocation(this.programPhong, "aTexCoord")
        };

        this.locDepth = locs(gl, this.programDepth, ["uModel", "uLightMatrix"]);
        this.attribDepth = { aPosition: gl.getAttribLocation(this.programDepth, "aPosition") };

        this.locPick = locs(gl, this.programPick, ["uModel", "uViewProj", "uIDColor"]);
        this.attribPick = { aPosition: gl.getAttribLocation(this.programPick, "aPosition") };

        // 网格上传
        for (const name of Object.keys(MESH_BUILDERS)) {
            const m = MESH_BUILDERS[name]();
            const vao = { count: m.count };
            vao.pos = this.makeBuffer(gl.ARRAY_BUFFER, m.positions);
            vao.norm = this.makeBuffer(gl.ARRAY_BUFFER, m.normals);
            vao.uv = this.makeBuffer(gl.ARRAY_BUFFER, m.uvs);
            vao.idx = this.makeBuffer(gl.ELEMENT_ARRAY_BUFFER, m.indices);
            this.meshes[name] = vao;
        }

        // 纹理
        const base = "textures/";
        this.textures.floor = await this.loadTexture2D(base + "floor.png");
        this.textures.wood = await this.loadTexture2D(base + "wood.png");
        this.textures.brick = await this.loadTexture2D(base + "brick.png");
        this.envMap = await this.loadCubemap(base + "env/");
        this.whiteTex = this.makeWhiteTexture();

        this.createShadowResources();
        this.createPickResources();
        this.resize();

        gl.enable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);
        gl.clearColor(0.05, 0.06, 0.08, 1);
    }

    makeBuffer(target, data) {
        const gl = this.gl;
        const b = gl.createBuffer();
        gl.bindBuffer(target, b);
        gl.bufferData(target, data, gl.STATIC_DRAW);
        return b;
    }

    makeWhiteTexture() {
        const gl = this.gl;
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
            new Uint8Array([255, 255, 255, 255]));
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        return t;
    }

    loadTexture2D(url) {
        const gl = this.gl;
        return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
                const tex = gl.createTexture();
                gl.bindTexture(gl.TEXTURE_2D, tex);
                gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);   // 图片首行对应 v=0
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                gl.generateMipmap(gl.TEXTURE_2D);
                gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
                resolve(tex);
            };
            img.onerror = () => {
                console.warn("纹理加载失败：", url);
                resolve(this.makeWhiteTexture());
            };
            img.src = url;
        });
    }

    loadCubemap(folder) {
        const gl = this.gl;
        return new Promise((resolve) => {
            const names = ["px.png", "nx.png", "py.png", "ny.png", "pz.png", "nz.png"];
            const faces = [];
            let loaded = 0;
            names.forEach((name, i) => {
                const img = new Image();
                img.onload = () => {
                    faces[i] = img;
                    if (++loaded === 6) {
                        const tex = gl.createTexture();
                        gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
                        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
                        for (let f = 0; f < 6; f++) {
                            gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, 0, gl.RGBA,
                                gl.RGBA, gl.UNSIGNED_BYTE, faces[f]);
                        }
                        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
                        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                        gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
                        resolve(tex);
                    }
                };
                img.onerror = () => { faces[i] = null; if (++loaded === 6) resolve(null); };
                img.src = folder + name;
            });
        });
    }

    // ---------- FBO ----------
    createShadowResources() {
        const gl = this.gl;
        this.shadowFBO = gl.createFramebuffer();
        this.shadowTex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE, 0,
            gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

        gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
        gl.drawBuffers([gl.NONE]);   // 只有深度附件，不写颜色
        const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
        if (!ok) console.warn("阴影 FBO 不完整");
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);

        this.lightMatrix = null;
        this.lastExtent = -1;
    }

    createPickResources() {
        const gl = this.gl;
        this.pickFBO = gl.createFramebuffer();
        this.pickTex = gl.createTexture();
        this.pickDepth = gl.createRenderbuffer();
        this.pickW = 0;
        this.pickH = 0;
    }

    resizePick(w, h) {
        if (this.pickW === w && this.pickH === h) return;
        const gl = this.gl;
        this.pickW = w;
        this.pickH = h;
        gl.bindTexture(gl.TEXTURE_2D, this.pickTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

        gl.bindRenderbuffer(gl.RENDERBUFFER, this.pickDepth);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);

        gl.bindFramebuffer(gl.FRAMEBUFFER, this.pickFBO);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.pickTex, 0);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.pickDepth);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    // ---------- 尺寸 ----------
    resize() {
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        const w = Math.round(this.canvas.clientWidth * dpr);
        const h = Math.round(this.canvas.clientHeight * dpr);
        if (this.canvas.width !== w || this.canvas.height !== h) {
            this.canvas.width = w;
            this.canvas.height = h;
        }
        this.resizePick(this.canvas.width, this.canvas.height);
    }

    // ---------- 光源矩阵（阴影相机）：正交投影 + 光源视角 ----------
    getLightMatrix() {
        if (this.lightMatrix && this.lastExtent === state.shadowExtent) return this.lightMatrix;
        const e = state.shadowExtent;
        const view = lookAt(LIGHTS.sun.position, vec3(0, 1.0, 0), vec3(0, 1, 0));
        const proj = ortho(-e, e, -e, e, 0.5, 40.0);
        this.lightMatrix = mult(proj, view);
        this.lastExtent = state.shadowExtent;
        return this.lightMatrix;
    }

    bindMesh(mesh, attrib) {
        const gl = this.gl;
        if (attrib.aPosition >= 0) {
            gl.bindBuffer(gl.ARRAY_BUFFER, mesh.pos);
            gl.enableVertexAttribArray(attrib.aPosition);
            gl.vertexAttribPointer(attrib.aPosition, 3, gl.FLOAT, false, 0, 0);
        }
        if (attrib.aNormal !== undefined && attrib.aNormal >= 0) {
            gl.bindBuffer(gl.ARRAY_BUFFER, mesh.norm);
            gl.enableVertexAttribArray(attrib.aNormal);
            gl.vertexAttribPointer(attrib.aNormal, 3, gl.FLOAT, false, 0, 0);
        }
        if (attrib.aTexCoord !== undefined && attrib.aTexCoord >= 0) {
            gl.bindBuffer(gl.ARRAY_BUFFER, mesh.uv);
            gl.enableVertexAttribArray(attrib.aTexCoord);
            gl.vertexAttribPointer(attrib.aTexCoord, 2, gl.FLOAT, false, 0, 0);
        }
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idx);
    }

    // ---------- 第 1 遍：阴影深度 ----------
    shadowPass() {
        const gl = this.gl;
        const L = this.locDepth;
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
        gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.colorMask(false, false, false, false);

        gl.useProgram(this.programDepth);
        gl.uniformMatrix4fv(L.uLightMatrix, false, flatten(this.getLightMatrix()));

        for (const obj of OBJECTS) {
            if (!obj.castShadow) continue;
            gl.uniformMatrix4fv(L.uModel, false, flatten(obj.model));
            const mesh = this.meshes[obj.mesh];
            this.bindMesh(mesh, this.attribDepth);
            gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
        }

        gl.colorMask(true, true, true, true);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    // ---------- 第 2 遍：主画面 ----------
    mainPass() {
        const gl = this.gl;
        const P = this.locPhong;
        const A = this.attribPhong;

        gl.clearColor(0.05, 0.06, 0.08, 1);
        gl.viewport(0, 0, this.canvas.width, this.canvas.height);   // 必须恢复视口：阴影遍用的是 2048×2048
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        const aspect = this.canvas.width / this.canvas.height;
        const view = getViewMatrix();
        const proj = getProjectionMatrix(aspect);

        gl.useProgram(this.programPhong);
        gl.uniformMatrix4fv(P.uView, false, flatten(view));
        gl.uniformMatrix4fv(P.uProj, false, flatten(proj));
        gl.uniformMatrix4fv(P.uLightMatrix, false, flatten(this.getLightMatrix()));
        gl.uniform3fv(P.uCameraPos, eyePosition());

        // 光源
        gl.uniform3fv(P.uLightPos, LIGHTS.sun.position);
        gl.uniform3fv(P.uLightColor, LIGHTS.sun.color);
        gl.uniform1f(P.uLightIntensity, state.dirIntensity);
        gl.uniform3fv(P.uPointPos, LIGHTS.bulb.position);
        gl.uniform3fv(P.uPointColor, LIGHTS.bulb.color);
        gl.uniform1f(P.uPointIntensity, state.pointIntensity);
        gl.uniform3fv(P.uAttenuation, LIGHTS.bulb.attenuation);

        // Phong 参数
        gl.uniform1f(P.uAmbientStrength, state.ambientStrength);
        gl.uniform3fv(P.uAmbientColor, state.ambientColor);
        gl.uniform1f(P.uSpecularStrength, state.specularStrength);
        gl.uniform1f(P.uShininess, state.shininess);
        gl.uniform3fv(P.uSpecularColor, [1, 1, 1]);
        gl.uniform1f(P.uUseAmbient, state.useAmbient ? 1 : 0);
        gl.uniform1f(P.uUseDiffuse, state.useDiffuse ? 1 : 0);
        gl.uniform1f(P.uUseSpecular, state.useSpecular ? 1 : 0);
        gl.uniform1i(P.uSpecularModel, state.specModel);

        // 阴影
        gl.uniform1i(P.uUseShadow, state.shadowEnabled ? 1 : 0);
        gl.uniform1f(P.uShadowBias, state.shadowBias);
        gl.uniform1f(P.uTexelSize, 1 / SHADOW_SIZE);
        gl.uniform1i(P.uShadowRadius, state.shadowRadius);
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
        gl.uniform1i(P.uShadowMap, 4);

        // 环境贴图
        gl.activeTexture(gl.TEXTURE5);
        gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.envMap);
        gl.uniform1i(P.uEnvMap, 5);

        for (const obj of OBJECTS) {
            const mat = obj.material;
            gl.uniformMatrix4fv(P.uModel, false, flatten(obj.model));
            gl.uniformMatrix3fv(P.uNormalMatrix, false, normalMatrixFromMat4(obj.model));
            gl.uniform2fv(P.uUVScale, mat.uvScale);
            gl.uniform3fv(P.uDiffuseColor, mat.color);
            gl.uniform3fv(P.uEmissive, mat.emissive);
            gl.uniform1f(P.uReflectivity, mat.reflectivity);
            gl.uniform1f(P.uSelected, obj.id === state.selectedId ? 1.0 : 0.0);

            const tex = mat.texture ? this.textures[mat.texture] : null;
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, tex || this.whiteTex);
            gl.uniform1i(P.uTexture, 0);
            gl.uniform1i(P.uUseTexture, tex ? 1 : 0);

            const mesh = this.meshes[obj.mesh];
            this.bindMesh(mesh, A);
            gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
        }
    }

    // ---------- 第 3 遍：拾取（每个物体一个 ID 颜色）---------
    pickPass() {
        const gl = this.gl;
        const P = this.locPick;
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.pickFBO);
        gl.viewport(0, 0, this.pickW, this.pickH);
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        const aspect = this.canvas.width / this.canvas.height;
        const vp = mult(getProjectionMatrix(aspect), getViewMatrix());

        gl.useProgram(this.programPick);
        gl.uniformMatrix4fv(P.uViewProj, false, flatten(vp));

        for (const obj of OBJECTS) {
            gl.uniformMatrix4fv(P.uModel, false, flatten(obj.model));
            gl.uniform3fv(P.uIDColor, idColor(obj.id));
            const mesh = this.meshes[obj.mesh];
            this.bindMesh(mesh, this.attribPick);
            gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
        }

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    // 读像素 -> 物体 id（-1 表示没选中）
    pickAt(cssX, cssY) {
        const gl = this.gl;
        this.pickPass();
        const rect = this.canvas.getBoundingClientRect();
        const dpr = this.canvas.width / rect.width;
        const px = Math.floor((cssX - rect.left) * dpr);
        const py = Math.floor(this.canvas.height - (cssY - rect.top) * dpr - 1);
        if (px < 0 || py < 0 || px >= this.canvas.width || py >= this.canvas.height) return -1;

        gl.bindFramebuffer(gl.FRAMEBUFFER, this.pickFBO);
        gl.readPixels(px, py, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.pickBuf);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);

        const id = this.pickBuf[0] + this.pickBuf[1] * 256;
        return id === 0 ? -1 : id;
    }

    // ---------- 一帧 ----------
    render() {
        const gl = this.gl;
        this.resize();
        gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        if (state.shadowEnabled) this.shadowPass();
        this.mainPass();
    }
}
