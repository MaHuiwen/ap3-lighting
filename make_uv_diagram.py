"""
make_uv_diagram.py —— 生成 README 用的 UV 展开 + 纹理采样数据流示意图
输出：doc/uv-unwrap.png
"""
import os
from PIL import Image, ImageDraw, ImageFont

W, H = 1280, 760
BG = (250, 250, 252)
INK = (32, 36, 46)
SUB = (110, 118, 135)
ACC = (36, 110, 220)
ACC2 = (214, 96, 40)

FONT = "C:/Windows/Fonts/msyh.ttc"
def f(size, bold=False):
    path = "C:/Windows/Fonts/msyhbd.ttc" if bold else FONT
    return ImageFont.truetype(path, size)

img = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(img)

d.text((40, 30), "木箱（cube）UV 展开与纹理采样数据流", font=f(34, True), fill=INK)
d.text((40, 80), "一张贴图铺满六个面：每个面独立使用 0..1 的 UV 区间，贴图按 uUVScale 平铺", font=f(19), fill=SUB)

# ---------------- 左侧：立方体 UV 展开（六面） ----------------
left_x, top_y = 40, 140
cell = 128
gap = 14
labels = ["+Y 顶面", "-Y 底面", "+Z 前面", "-Z 后面", "+X 右面", "-X 左面"]
for i, lab in enumerate(labels):
    r, c = divmod(i, 3)
    x = left_x + c * (cell + gap)
    y = top_y + r * (cell + gap)
    d.rounded_rectangle([x, y, x + cell, y + cell], radius=10, fill=(255, 255, 255), outline=(196, 202, 214), width=2)
    # UV 角点
    d.text((x + 6, y + 4), "(0,0)", font=f(12), fill=SUB)
    d.text((x + cell - 44, y + cell - 22), "(1,1)", font=f(12), fill=SUB)
    # 面标签
    tw = d.textlength(lab, font=f(17, True))
    d.text((x + (cell - tw) / 2, y + cell / 2 - 12), lab, font=f(17, True), fill=ACC2)
    # 边框箭头：说明 UV 方向
    d.line([x + 16, y + cell - 12, x + cell - 44, y + cell - 12], fill=(200, 205, 215), width=2)

d.text((left_x, top_y + 2 * (cell + gap) + 8),
       "24 个顶点（6 面 × 4 顶点），面与面之间不共享顶点：\n"
       "避免相邻面共用 UV 时色块互相「串味」（纹理渗色）。",
       font=f(17), fill=SUB, spacing=8)

# ---------------- 中部：纹理原图 ----------------
tex = Image.open("textures/wood.png").resize((220, 220))
tx = 520
d.rounded_rectangle([tx - 6, top_y - 6, tx + 226, top_y + 226], radius=8, outline=(196, 202, 214), width=2)
img.paste(tex, (tx, top_y))
d.text((tx, top_y + 236), "textures/wood.png", font=f(15), fill=SUB)
d.text((tx + 2, top_y + 258), "gl.texImage2D 上传后\n成为 GL_TEXTURE_2D", font=f(15), fill=SUB, spacing=6)

# ---------------- 右侧：数据流 ----------------
steps = [
    ("① 顶点属性 aTexCoord (u, v)", "由 JS 数组 Float32Array 写入 VBO，\n每顶点一个 UV 坐标"),
    ("② 顶点着色器：vTexCoord = aTexCoord * uUVScale", "uUVScale 控制平铺次数，\n例如地面 [5,5] 表示重复 5 次"),
    ("③ 片元着色器：texture(uTexture, vTexCoord)", "双线性 + mipmap 采样，\n得到该像素的纹素颜色 texel"),
    ("④ 片元颜色：albedo = Kd * texel", "再进入 Phong 公式：\nambient + Σ(Kd·L·(N·L) + Ks·L·(N·H)ⁿ)"),
]
sx = 790
sy = top_y
box_w = 450
for i, (title, desc) in enumerate(steps):
    bh = 104
    d.rounded_rectangle([sx, sy, sx + box_w, sy + bh], radius=10, fill=(255, 255, 255), outline=ACC, width=2)
    d.text((sx + 14, sy + 10), title, font=f(16, True), fill=INK)
    d.text((sx + 14, sy + 38), desc, font=f(14), fill=SUB, spacing=6)
    if i < len(steps) - 1:
        d.line([sx + box_w / 2, sy + bh + 2, sx + box_w / 2, sy + bh + 26], fill=ACC, width=3)
        d.polygon([(sx + box_w / 2 - 6, sy + bh + 24), (sx + box_w / 2 + 6, sy + bh + 24), (sx + box_w / 2, sy + bh + 32)], fill=ACC)
    sy += bh + 34

d.text((40, H - 46), "图上：UV 展开（每个面 0..1）；图右上：贴图本身；图右：顶点 UV → 纹理采样 → 片元颜色的完整数据流",
       font=f(15), fill=SUB)

os.makedirs("doc", exist_ok=True)
img.save("doc/uv-unwrap.png")
print("写入 doc/uv-unwrap.png")
