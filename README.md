# AP3 · 光照与纹理场景（WebGL 2.0）

> Angel & Shreiner, *Interactive Computer Graphics* 8th ed. — Ch6 光照 / Ch7 纹理 / Ch8 阴影
> 技术栈：原生 WebGL 2.0 + JavaScript（ES Module）+ 教材 `Common/` 工具库，无构建步骤。

一个"庭院角落"场景：两面红砖墙、石砖地面、木箱、铬球、金色圆环与一个作为点光源的灯泡。手写 Phong 着色器、位图纹理、立方体环境贴图、阴影贴图，以及颜色编码拾取。

![全部光照分量](screenshots/all.png)

---

## 一、运行方式

必须通过静态服务器打开（页面用了 ES Module 和纹理，`file://` 会因跨域被拦截）：

```bash
# 在项目根目录（index.html 所在目录）
python -m http.server 8000
# 然后浏览器访问 http://127.0.0.1:8000/index.html
```

也可以直接用 VS Code 的 **Live Server** 插件：右键 `index.html` → "Open with Live Server"。

浏览器要求：Chrome / Edge / Firefox 最新版（需支持 WebGL 2.0）。无需 `npm install`，无编译步骤。

---

## 二、场景与交互

**物体（7 个，均参与光照）**

| 物体 | 网格 | 材质 / 纹理 | 说明 |
|---|---|---|---|
| 石砖地面 | 平面 20×20 | `floor.png`，UV 平铺 5×5 | 接收阴影 |
| 后墙 | 平面 16×5 | `brick.png`，UV 平铺 6.5×1 | 接收阴影 |
| 左墙 | 平面 16×5 | `brick.png`（由两次旋转摆到侧面） | 接收阴影 |
| 木箱 | 立方体 1.6 | `wood.png`，每面独立 0..1 UV | 投射 + 接收阴影 |
| 铬球 | 球 r=1 | 立方体环境贴图，反射率 0.95 | 投射阴影 |
| 金色圆环 | 圆环 R=0.95 r=0.34 | 高光材质 + 弱反射 | 投射阴影 |
| 灯泡 | 球 r=0.26 | 自发光 + 点光源所在位置 | 点光源可视化 |

**光源（2 类）**
- 方向光（太阳）：`[-5.4, 8.6, 4.2]`，白色偏暖，投射阴影。
- 点光源（灯泡）：`[-3.6, 2.6, -2.2]`，暖黄色，按 `1/(a + b·d + c·d²)` 衰减。

**鼠标**
- 左键拖拽：绕场景旋转视角（球坐标轨道相机）
- 滚轮：拉近 / 拉远
- 单击（位移 < 5px 视为点击）：拾取物体，被选中物体出现青色菲涅尔边缘光，面板切换为该物体的材质参数

**键盘**
- `Esc`：取消选中

**面板**
- Phong 三分量：环境 / 漫反射 / 镜面三个独立勾选框，环境光强度、镜面强度、高光指数滑条
- 着色模型：Phong ⇄ Blinn-Phong（选做 E3）
- 光源：方向光强度、点光源强度
- 阴影：开关、正交范围（阴影相机）、深度偏移 bias、PCF 半径
- 选中物体：漫反射颜色 Kd、环境贴图反射率
- 对比预设按钮：全部 / 仅环境 / 仅漫反射 / 仅镜面

**URL 参数（便于复现截图与演示）**
`?only=all|ambient|diffuse|specular`、`?sel=3`（启动即选中 3 号物体）、`?shadow=0`（关闭阴影）。

---

## 三、实现要点

### 1. 手写 Phong 着色器（`js/shaders.js`）

片元着色器按教材 Ch6 的模型逐分量计算，所有参数以 uniform 暴露，面板可实时调节：

```
color = Ka·Ia·albedo                       // 环境光
      + Σ_lights [ Kd·I·(N·L)·shadow       // 漫反射
                 + Ks·I·(N·H)^n·shadow ]   // 镜面
      + emissive                           // 自发光（灯泡）
```

其中 `albedo = Kd`，若开启纹理则 `albedo = Kd·texel`；`N` 为归一化法线（用模型矩阵左上 3×3 的**逆转置**做变换，保证非均匀缩放下法线正确），`V` 为指向相机的视线，`L` 为指向光源的方向，`H` 在 Phong 模式下取 `reflect(-L, N)`，Blinn-Phong 模式下取 `normalize(L + V)`。

三个分量由 `uUseAmbient / uUseDiffuse / uUseSpecular`（0/1）独立开关，四个组合（只开环境、只开漫反射、只开镜面、全开）对比截图如下：

| 只开环境光（Kd 均匀铺满，无明暗） | 只开漫反射（有明暗过渡 + 阴影，无高光点） | 只开镜面（只剩高光斑，其余全黑） |
|---|---|---|
| ![](screenshots/ambient-only.png) | ![](screenshots/diffuse-only.png) | ![](screenshots/specular-only.png) |

全部打开时见文档开头的总览图 `screenshots/all.png`。

> 观察要点：环境光只决定整体底色，没有立体感；漫反射产生亮度随法线变化和阴影；镜面只在反射方向附近出现高光斑，所以把 Kd 关掉后画面几乎全黑，只剩两块灯的光晕和圆环边缘的镜面条带。

### 2. 位图纹理与 UV 数据流（`js/geometry.js` + 片元着色器）

木箱每个面单独 0..1 的 UV（立方体用 24 个顶点，而不是 8 个共享顶点，避免相邻面 UV 互相「串味」）。顶点着色器里 `vTexCoord = aTexCoord * uUVScale` 控制平铺次数，片元着色器 `texture(uTexture, vTexCoord)` 采样，纹素颜色再乘到漫反射颜色上：

![UV 展开与纹理采样数据流](doc/uv-unwrap.png)

上传纹理时按 `gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)` 翻转 Y，使图片第一行对应 `v = 0`（WebGL 纹理原点在左下角，图片原点在左上角，不翻转会上下颠倒）。UV 的 wrap 设为 `REPEAT` 并生成 mipmap，所以地面、墙面可以按 `uUVScale` 平铺。

### 3. 立方体环境贴图（教材 7.6 reflection mapping）

`textures/env/` 下 6 张 512×512 天空图（`px/nx/py/ny/pz/nz`，程序化生成：天顶深蓝 → 地平线浅灰 → 地面土黄，叠加太阳光晕与云层噪声），用 `gl.TEXTURE_CUBE_MAP_POSITIVE_X + i` 依次上传成一张 cubemap。片元着色器：

```glsl
vec3 R = reflect(-V, N);
vec3 env = texture(uEnvMap, R).rgb;
float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
color = mix(color, env, reflectivity * (0.75 + 0.35 * fres));
```

反射向量扫过整张 cubemap，铬球上能看到"上方蓝天空、下沿亮地平线"的环境变化；`fres` 让掠射角更接近全反射，符合菲涅尔规律。

### 4. 阴影贴图（教材 Ch8.8，两遍渲染）

**第一遍（深度）**：把光源当成一台相机——用 `lookAt(太阳位置, 场景中心)` + `ortho(-e, e, -e, e, 0.5, 40)` 得到光源裁剪矩阵 `uLightMatrix`，把场景中**会挡住光的物体**（木箱、铬球、圆环）渲染到一个 2048×2048 的深度纹理（FBO 只挂 `DEPTH_COMPONENT24` 深度附件，`drawBuffers([NONE])`、`colorMask(false)`，只写深度）。

**第二遍（比较）**：主画面渲染时，顶点着色器把世界坐标再乘一次 `uLightMatrix` 得到 `vLightSpacePos`；片元里做 `ndc = pos/w → uv = ndc.xy*0.5+0.5`，把当前片元深度与深度纹理里的"最近遮挡物深度"比较：

```glsl
sum += (depth - bias <= s) ? 1.0 : 0.0;   // 在阴影里就返回 0
```

`bias` 用于抑制自阴影条纹（按 `1 - N·L` 做斜率相关缩放），`uShadowRadius` 控制 3×3 / 5×5 的 PCF 采样范围，柔化锯齿。面板上的"正交范围 / bias / PCF 半径"三个滑条直接改的是这三个参数，可以现场观察：范围调小 → 阴影变清晰但出现截断；bias 调太小 → 出现条纹（shadow acne）；PCF 半径调大 → 边缘变柔和但更糊。

关掉阴影的对比：

| 阴影开 | 阴影关 |
|---|---|
| ![](screenshots/all.png) | ![](screenshots/shadow-off.png) |

关掉后地面上的物体投影完全消失，物体看起来"浮"在砖面上。

### 5. 颜色编码拾取（教材 3.9 拾取思想）

第三遍渲染把每个物体用唯一的纯色 `idColor(id) = (id/255, id/256/255, 0)` 画到一张离屏 FBO（关闭抗锯齿，纯色不被混合污染），鼠标点击时：

```js
gl.readPixels(px, py, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf);
const id = buf[0] + buf[1] * 256;   // 反查物体
```

命中后 `state.selectedId` 改变，主着色器里 `uSelected = 1` 给该物体叠加一层菲涅尔边缘光作为高亮，同时面板切换成该物体的漫反射颜色与反射率（可实时改，松手即生效）。截图见 `screenshots/picking.png`（铬球被选中，面板显示"高反射铬球 / 反射率 0.95"）。

---

## 四、文件结构

```
ap3-lighting/
├── index.html              # 页面 + 参数面板（HTML 控件）
├── js/
│   ├── main.js             # 入口：初始化、鼠标/键盘交互、渲染循环
│   ├── renderer.js         # 三遍渲染（阴影 / 主画面 / 拾取）、FBO、纹理加载
│   ├── shaders.js          # Phong / 深度 / 拾取 三套着色器源码
│   ├── scene.js            # 场景：7 个物体（模型矩阵 + 材质）、2 个光源
│   ├── geometry.js         # 平面 / 立方体 / 球 / 圆环 生成器 + 法线矩阵
│   ├── camera.js           # 轨道相机、透视投影
│   ├── state.js            # 全局可调状态（面板 ↔ 渲染器）
│   └── ui.js               # 面板绑定、拾取联动、对比预设
├── Common/                 # 教材工具库：initShaders.js / MV.js / webgl-utils.js
├── textures/               # floor.png / wood.png / brick.png / env/ 六面天空
├── doc/uv-unwrap.png       # UV 展开 + 数据流示意图
├── screenshots/            # 文档用截图
├── make_textures.py        # 纹理与环境贴图的程序化生成脚本（numpy + Pillow）
└── make_uv_diagram.py      # UV 示意图生成脚本
```

纹理与示意图都由脚本生成，可重跑（`python make_textures.py` / `python make_uv_diagram.py`），保证素材可复现。

---

## 五、对应验收点

| 要求 | 实现位置 |
|---|---|
| ≥5 个物体、≥2 种光源、地面接收阴影 | `js/scene.js`：7 个物体 + 方向光 + 点光源 |
| 手写 Phong，参数 uniform 可调 | `js/shaders.js` + `js/renderer.js` 的 `mainPass` |
| 三分量独立开关 + 4 张对比截图 | 面板 `cbAmbient/cbDiffuse/cbSpecular`，`screenshots/*-only.png` |
| 普通位图纹理 + UV 解释 | 木箱/地面/墙面，`doc/uv-unwrap.png` |
| 立方体环境贴图反射 | 铬球，`loadCubemap` + 片元 `texture(uEnvMap, R)` |
| 阴影贴图 + 参数可调 + 原理说明 | 本文 §3.4，面板阴影区 |
| 点击拾取 + 高亮 + 参数联动 | 本文 §3.5，`pickPass` / `pickAt` |
| 模块化（场景 / 着色器 / UI 分文件） | §四 文件结构 |

**选做（已完成一项）**：E3 的 Blinn-Phong 变体——面板"着色模型"下拉切换，片元里用半角向量 `H = normalize(L + V)` 替代反射向量，可在同一场景下对比高光形状的差异。

---

## 六、已知限制

- 环境贴图是静态天空 cubemap，不是每帧重画的动态反射，所以铬球里反射不到墙和物体（若需要可扩展为 six-face 动态渲染）。
- 阴影只有方向光一份（点光源未做六面阴影，成本较高）。
- 场景是静态的，渲染循环常驻只为响应面板与视角变化。
