// ============================================================
//  ui.js — 参数面板绑定 + 拾取选中联动
//  面板控件与 state / OBJECTS[i].material 一一对应
// ============================================================
import { OBJECTS } from "./scene.js";

const $ = (id) => document.getElementById(id);

const rgbToHex = (c) => "#" + c.map((v) => {
    const n = Math.round(Math.max(0, Math.min(1, v)) * 255);
    return n.toString(16).padStart(2, "0");
}).join("");

const hexToRgb = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

export function createUI(state) {
    const api = {};

    // ---------- 滑块 + 数值显示 ----------
    function linkRange(rangeId, valueId, apply, fmt) {
        const r = $(rangeId), v = $(valueId);
        const sync = () => {
            const val = parseFloat(r.value);
            apply(val);
            v.textContent = fmt(val);
        };
        r.addEventListener("input", sync);
        sync();
    }

    linkRange("rAmbient", "vAmbient", (v) => state.ambientStrength = v, (v) => v.toFixed(2));
    linkRange("rSpecular", "vSpecular", (v) => state.specularStrength = v, (v) => v.toFixed(2));
    linkRange("rShininess", "vShininess", (v) => state.shininess = v, (v) => v.toFixed(0));
    linkRange("rDir", "vDir", (v) => state.dirIntensity = v, (v) => v.toFixed(2));
    linkRange("rPoint", "vPoint", (v) => state.pointIntensity = v, (v) => v.toFixed(2));
    linkRange("rExtent", "vExtent", (v) => state.shadowExtent = v, (v) => v.toFixed(1));
    linkRange("rBias", "vBias", (v) => state.shadowBias = v, (v) => v.toFixed(4));
    linkRange("rPCF", "vPCF", (v) => state.shadowRadius = Math.round(v), (v) => v.toFixed(0));

    // ---------- 复选框 ----------
    $("cbAmbient").addEventListener("change", (e) => state.useAmbient = e.target.checked);
    $("cbDiffuse").addEventListener("change", (e) => state.useDiffuse = e.target.checked);
    $("cbSpecular").addEventListener("change", (e) => state.useSpecular = e.target.checked);
    $("cbShadow").addEventListener("change", (e) => state.shadowEnabled = e.target.checked);

    // ---------- 着色模型 ----------
    $("selSpecModel").addEventListener("change", (e) => state.specModel = parseInt(e.target.value, 10));

    // ---------- 选中物体 ----------
    const selColor = $("selColor");
    const rReflect = $("rReflect");
    const vReflect = $("vReflect");
    const selName = $("selName");
    const btnClear = $("btnClear");

    const findObject = (id) => OBJECTS.find((o) => o.id === id) || null;

    api.selectObject = (id) => {
        const obj = findObject(id);
        state.selectedId = obj ? obj.id : -1;
        if (!obj) {
            selName.textContent = "未选中";
            selColor.disabled = true;
            rReflect.disabled = true;
            vReflect.textContent = "0.00";
            btnClear.disabled = true;
            return;
        }
        selName.textContent = obj.name;
        selColor.disabled = false;
        selColor.value = rgbToHex(obj.material.color);
        rReflect.disabled = false;
        rReflect.value = obj.material.reflectivity;
        vReflect.textContent = obj.material.reflectivity.toFixed(2);
        btnClear.disabled = false;
    };

    selColor.addEventListener("input", (e) => {
        const obj = findObject(state.selectedId);
        if (obj) obj.material.color = hexToRgb(e.target.value);
    });

    rReflect.addEventListener("input", (e) => {
        const obj = findObject(state.selectedId);
        const val = parseFloat(e.target.value);
        if (obj) obj.material.reflectivity = val;
        vReflect.textContent = val.toFixed(2);
    });

    btnClear.addEventListener("click", () => api.selectObject(-1));

    // ---------- 对比预设 ----------
    function applyPreset(name) {
        const cbA = $("cbAmbient"), cbD = $("cbDiffuse"), cbS = $("cbSpecular");
        const set = (a, d, s) => {
            state.useAmbient = a; state.useDiffuse = d; state.useSpecular = s;
            cbA.checked = a; cbD.checked = d; cbS.checked = s;
        };
        if (name === "ambient") set(true, false, false);
        else if (name === "diffuse") set(false, true, false);
        else if (name === "specular") set(false, false, true);
        else set(true, true, true);
    }
    document.querySelectorAll(".preset").forEach((btn) => {
        btn.addEventListener("click", () => applyPreset(btn.dataset.preset));
    });
    api.applyPreset = applyPreset;

    // ---------- URL 参数：?only=ambient / diffuse / specular / all（便于生成对比截图）---------
    //                ?sel=5 指定初始选中物体（便于截图演示高亮）
    const qs = new URLSearchParams(location.search);
    const only = qs.get("only");
    if (only) applyPreset(only);

    api.selectObject(-1);
    const sel = qs.get("sel");
    if (sel) api.selectObject(parseInt(sel, 10));
    if (qs.get("shadow") === "0") {
        state.shadowEnabled = false;
        $("cbShadow").checked = false;
    }
    return api;
}
