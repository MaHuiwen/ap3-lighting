"""
make_textures.py —— 生成 AP3 全部位图素材（程序化绘制，可复现）
输出：
    textures/floor.png   石砖地面
    textures/wood.png    木箱木板
    textures/brick.png   红砖墙
    textures/env/px,nx,py,ny,pz,nz.png  天空立方体环境贴图 6 面
运行：python make_textures.py
"""
import os
import numpy as np
from PIL import Image

W = 512
rng = np.random.default_rng(20261201)


def fbm(size=W, octaves=4, base=4, persist=0.5):
    """值噪声式 fbm：低分辨率随机图多层双三次放大叠加，返回 [0,1] 浮点图"""
    out = np.zeros((size, size), dtype=np.float32)
    amp, total = 1.0, 0.0
    for o in range(octaves):
        res = max(2, base * (2 ** o))
        n = rng.random((res, res)).astype(np.float32)
        img = Image.fromarray((n * 255).astype(np.uint8)).resize((size, size), Image.BICUBIC)
        out += amp * (np.asarray(img, dtype=np.float32) / 255.0)
        total += amp
        amp *= persist
    out /= total
    return out


def save(arr, path):
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).save(path, optimize=True)
    print("写入", path)


# ---------------- 1. 石砖地面 ----------------
def make_floor():
    xx, yy = np.meshgrid(np.arange(W), np.arange(W))
    u = (xx / W) * 2.0          # 2x2 大砖
    v = (yy / W) * 2.0
    fu, fv = u % 1.0, v % 1.0
    # 灰缝
    gw = 0.018
    mortar = ((fu < gw) | (fu > 1 - gw) | (fv < gw) | (fv > 1 - gw)).astype(np.float32)

    grain = fbm(octaves=5, base=4)
    fine = rng.random((W, W)).astype(np.float32)

    base = np.zeros((W, W, 3), dtype=np.float32)
    base[..., 0] = 156 + 30 * grain + 10 * (fine - 0.5)
    base[..., 1] = 148 + 28 * grain + 10 * (fine - 0.5)
    base[..., 2] = 138 + 26 * grain + 10 * (fine - 0.5)

    # 每块砖轻微色差
    tile_id = (np.floor(u).astype(int) * 2 + np.floor(v).astype(int)) % 4
    tint = np.array([[0.0, 2.0, 6.0], [-6.0, 0.0, 4.0], [5.0, 2.0, -2.0], [-3.0, -5.0, 2.0]])
    for i in range(4):
        m = (tile_id == i)[..., None]
        base += m * tint[i]

    mortar_col = np.array([96, 92, 88], dtype=np.float32)
    base = base * (1 - mortar[..., None]) + mortar_col * mortar[..., None]
    save(base, os.path.join("textures", "floor.png"))


# ---------------- 2. 木箱木板 ----------------
def make_wood():
    yy, xx = np.mgrid[0:W, 0:W]
    grain = fbm(octaves=4, base=3)
    warp = fbm(octaves=3, base=2)
    rings = 0.5 + 0.5 * np.sin((yy / W) * 34.0 + warp * 9.0)
    fine = rng.random((W, W)).astype(np.float32) - 0.5

    val = 0.55 * rings + 0.45 * grain
    base = np.zeros((W, W, 3), dtype=np.float32)
    base[..., 0] = 110 + 70 * val + 8 * fine
    base[..., 1] = 70 + 55 * val + 6 * fine
    base[..., 2] = 38 + 35 * val + 5 * fine

    # 4 条横板 + 板缝
    plank = (yy / W * 4.0)
    gap = ((plank % 1.0) < 0.025).astype(np.float32)
    base = base * (1 - gap[..., None] * 0.65) + np.array([30, 18, 10]) * gap[..., None] * 0.65

    # 钉子
    for k in range(4):
        yc = int((k + 0.5) / 4 * W)
        for xc in (int(0.08 * W), int(0.92 * W)):
            d = np.sqrt((xx - xc) ** 2 + (yy - yc) ** 2)
            nail = np.clip(1.0 - d / 4.0, 0, 1)[..., None]
            base = base * (1 - nail) + np.array([70, 68, 66]) * nail
    save(base, os.path.join("textures", "wood.png"))


# ---------------- 3. 红砖墙 ----------------
def make_brick():
    xx, yy = np.meshgrid(np.arange(W), np.arange(W))
    rows = 8.0
    r = yy / W * rows
    row_i = np.floor(r).astype(int)
    fu = (xx / W * 4.0 + (row_i % 2) * 0.5) % 1.0
    fv = r % 1.0
    mortar_w = 0.055
    mortar = ((fv < mortar_w) | (fv > 1 - mortar_w) | (fu < 0.035) | (fu > 1 - 0.035)).astype(np.float32)

    grain = fbm(octaves=5, base=4)
    fine = rng.random((W, W)).astype(np.float32)

    base = np.zeros((W, W, 3), dtype=np.float32)
    base[..., 0] = 132 + 55 * grain + 12 * (fine - 0.5)
    base[..., 1] = 58 + 30 * grain + 8 * (fine - 0.5)
    base[..., 2] = 46 + 24 * grain + 8 * (fine - 0.5)

    brick_id = (row_i * 3 + np.floor(xx / W * 4.0).astype(int)) % 5
    tints = np.array([[8, 4, 2], [-10, -4, -2], [4, 8, 10], [-6, -8, -4], [10, -2, -6]], dtype=np.float32)
    for i in range(5):
        m = (brick_id == i)[..., None]
        base += m * tints[i]

    mortar_col = np.array([186, 180, 172], dtype=np.float32)
    base = base * (1 - mortar[..., None]) + mortar_col * mortar[..., None]
    save(base, os.path.join("textures", "brick.png"))


# ---------------- 4. 天空立方体环境贴图 ----------------
def make_envmap():
    size = 512
    s = np.linspace(-1, 1, size)  # 左->右
    t = np.linspace(-1, 1, size)  # 上->下
    S, T = np.meshgrid(s, t)

    sun = np.array([0.42, 0.62, -0.36], dtype=np.float32)
    sun /= np.linalg.norm(sun)

    faces = {
        "px": lambda: np.stack([np.ones_like(S), -T, -S], axis=-1),
        "nx": lambda: np.stack([-np.ones_like(S), -T, S], axis=-1),
        "py": lambda: np.stack([S, np.ones_like(S), T], axis=-1),
        "ny": lambda: np.stack([S, -np.ones_like(S), -T], axis=-1),
        "pz": lambda: np.stack([S, -T, np.ones_like(S)], axis=-1),
        "nz": lambda: np.stack([-S, -T, -np.ones_like(S)], axis=-1),
    }

    horizon = np.array([226, 238, 250], dtype=np.float32)
    zenith = np.array([30, 88, 190], dtype=np.float32)
    ground = np.array([58, 54, 48], dtype=np.float32)
    sun_col = np.array([255, 250, 228], dtype=np.float32)

    for name, fn in faces.items():
        d = fn()
        d /= np.linalg.norm(d, axis=-1, keepdims=True)

        up = np.clip(d[..., 1], 0.0, 1.0)[..., None]
        row = np.zeros((size, size, 3), dtype=np.float32)
        col = horizon * (1 - up) + zenith * up
        # 地面
        down = np.clip(-d[..., 1], 0.0, 1.0)[..., None]
        col = col * (1 - down) + ground * down

        cosang = np.clip(np.sum(d * sun, axis=-1), -1.0, 1.0)
        glow = np.exp(-((np.arccos(cosang) / 0.11) ** 2))[..., None] * 1.7
        halo = np.exp(-((np.arccos(cosang) / 0.60) ** 2))[..., None] * 0.55
        col = col + sun_col * glow + np.array([255, 240, 210], dtype=np.float32) * halo

        # 轻微云层（fbm 放大到贴图）
        cloud = fbm(size=size, octaves=3, base=6) * 0.28 + 0.92
        col = col * cloud[..., None]
        save(col, os.path.join("textures", "env", name + ".png"))


if __name__ == "__main__":
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    make_floor()
    make_wood()
    make_brick()
    make_envmap()
    print("全部纹理生成完毕")
