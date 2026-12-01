// ============================================================
//  main.js — AP3 入口：初始化、交互（拖拽/缩放/拾取）、渲染循环
// ============================================================
import { Renderer } from "./renderer.js";
import { createUI } from "./ui.js";
import { orbit, zoom } from "./camera.js";
import { state } from "./state.js";

const canvas = document.getElementById("glcanvas");

let renderer = null;
let ui = null;

window.addEventListener("load", main);

async function main() {
    const gl = canvas.getContext("webgl2", { antialias: true, depth: true });
    if (!gl) {
        alert("当前浏览器不支持 WebGL 2.0，请使用最新版 Chrome / Edge / Firefox");
        return;
    }

    renderer = new Renderer(gl, canvas);
    await renderer.init();

    ui = createUI(state);
    setupInteractions();

    const loop = () => {
        renderer.render();
        requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
}

function setupInteractions() {
    let dragging = false;
    let moved = 0;
    let lastX = 0, lastY = 0;
    let downX = 0, downY = 0;

    canvas.addEventListener("mousedown", (e) => {
        if (e.button !== 0) return;
        dragging = true;
        moved = 0;
        lastX = downX = e.clientX;
        lastY = downY = e.clientY;
    });

    window.addEventListener("mousemove", (e) => {
        if (!dragging) return;
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        moved += Math.abs(dx) + Math.abs(dy);
        orbit(dx, dy);
        lastX = e.clientX;
        lastY = e.clientY;
    });

    window.addEventListener("mouseup", (e) => {
        if (!dragging) return;
        dragging = false;
        // 位移很小 => 视为单击，执行拾取
        if (moved < 5 && e.target === canvas) {
            const id = renderer.pickAt(e.clientX, e.clientY);
            ui.selectObject(id);
        }
    });

    canvas.addEventListener("wheel", (e) => {
        e.preventDefault();
        zoom(e.deltaY);
    }, { passive: false });

    window.addEventListener("keydown", (e) => {
        if (e.key === "Escape") ui.selectObject(-1);
    });
}
