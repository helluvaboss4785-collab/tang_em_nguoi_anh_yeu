"""Chúc Mừng Năm Mới 2027 - Bản Desktop Python (OpenCV + MediaPipe + Pillow).

Phím tắt:
  G : Bật / tắt bảng hướng dẫn 7 cử chỉ
  L : Bật / tắt tăng sáng CLAHE cho phòng tối
  H : Mở / đóng bức thư tình 2027
  Q / ESC : Thoát
"""

from __future__ import annotations

import argparse
import math
import os
import random
import sys
import time
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

import cv2
import mediapipe as mp
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from gesture_detector import (
    GESTURE_MAP,
    GESTURES,
    GestureTemporalTracker,
    Point3D,
    detect_finger_states,
)

# Palette (RGB for Pillow, converted to BGR when drawing OpenCV primitives)
COL_GOLD = (245, 208, 138)
COL_GOLD_BRIGHT = (255, 231, 163)
COL_CRIMSON = (200, 29, 58)
COL_ROSE = (255, 107, 138)
COL_BLOSSOM = (255, 183, 197)
COL_IVORY = (255, 247, 236)
COL_BG_DARK = (14, 10, 24)

HAND_CONNECTIONS = [
    (0, 1), (1, 2), (2, 3), (3, 4),
    (0, 5), (5, 6), (6, 7), (7, 8),
    (0, 9), (9, 10), (10, 11), (11, 12),
    (0, 13), (13, 14), (14, 15), (15, 16),
    (0, 17), (17, 18), (18, 19), (19, 20),
    (5, 9), (9, 13), (13, 17),
]

WISHES = [
    "Chúc em năm 2027 bình an và rạng rỡ mỗi ngày!",
    "Mong mọi dự định của em đều nở hoa thật đẹp.",
    "Cảm ơn em đã luôn ở đây cùng anh.",
]


def load_vn_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = (
        [
            "C:/Windows/Fonts/segoeuib.ttf",
            "C:/Windows/Fonts/arialbd.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        ]
        if bold
        else [
            "C:/Windows/Fonts/segoeui.ttf",
            "C:/Windows/Fonts/arial.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        ]
    )
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size)
            except Exception:
                pass
    return ImageFont.load_default()


@dataclass
class Particle:
    kind: str
    x: float
    y: float
    vx: float
    vy: float
    life: float
    max_life: float
    size: float
    color_bgr: Tuple[int, int, int]
    gravity: float
    prev_x: float = 0.0
    prev_y: float = 0.0
    splits: int = 0


def rgb_to_bgr(c: Tuple[int, int, int]) -> Tuple[int, int, int]:
    return (c[2], c[1], c[0])


class EffectsState:
    def __init__(self) -> None:
        self.particles: List[Particle] = []
        self.trail: List[Tuple[float, float, float]] = []
        self.banner_text = ""
        self.banner_sub = ""
        self.banner_life = 0.0
        self.wish_idx = 0
        self.unlocked: set[str] = set()
        self.show_guide = True
        self.show_letter = False
        self.clahe_enabled = False

    def spawn_firework(self, cx: float, cy: float, count: int = 64, heart: bool = False) -> None:
        colors = [
            rgb_to_bgr(COL_GOLD),
            rgb_to_bgr(COL_GOLD_BRIGHT),
            rgb_to_bgr(COL_ROSE),
            rgb_to_bgr(COL_IVORY),
            rgb_to_bgr(COL_BLOSSOM),
        ]
        if heart:
            for i in range(count):
                t = (math.tau * i) / count
                hx = 16 * math.sin(t) ** 3
                hy = -(13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t))
                spd = random.uniform(9.0, 11.2)
                self.particles.append(
                    Particle(
                        kind="spark",
                        x=cx,
                        y=cy,
                        vx=hx * spd,
                        vy=hy * spd,
                        life=0.0,
                        max_life=random.uniform(1.15, 1.65),
                        size=random.uniform(3.2, 5.2),
                        color_bgr=rgb_to_bgr(COL_ROSE if i % 2 == 0 else COL_BLOSSOM),
                        gravity=42.0,
                        prev_x=cx,
                        prev_y=cy,
                    )
                )
            return

        # Double-ring chrysanthemum with glowing trailing streaks
        for i in range(count):
            ang = (math.tau * i) / count + random.uniform(-0.08, 0.08)
            spd = random.uniform(150, 275) if i % 3 != 0 else random.uniform(75, 130)
            self.particles.append(
                Particle(
                    kind="spark",
                    x=cx,
                    y=cy,
                    vx=math.cos(ang) * spd,
                    vy=math.sin(ang) * spd,
                    life=0.0,
                    max_life=random.uniform(0.95, 1.55),
                    size=random.uniform(3, 5.5),
                    color_bgr=colors[i % len(colors)],
                    gravity=148.0,
                    prev_x=cx,
                    prev_y=cy,
                    splits=1 if i % 10 == 0 else 0,
                )
            )

    def spawn_hearts(self, cx: float, cy: float, count: int = 20) -> None:
        colors = [rgb_to_bgr(COL_ROSE), rgb_to_bgr(COL_BLOSSOM), rgb_to_bgr(COL_CRIMSON)]
        for i in range(count):
            self.particles.append(
                Particle(
                    kind="heart",
                    x=cx + random.uniform(-25, 25),
                    y=cy + random.uniform(-15, 15),
                    vx=random.uniform(-90, 90),
                    vy=random.uniform(-190, -80),
                    life=0.0,
                    max_life=random.uniform(1.4, 2.2),
                    size=random.uniform(10, 18),
                    color_bgr=colors[i % len(colors)],
                    gravity=-30.0,
                )
            )

    def spawn_lucky_rain(self, width: int) -> None:
        for _ in range(14):
            self.particles.append(
                Particle(
                    kind="envelope",
                    x=random.uniform(40, width - 40),
                    y=random.uniform(-120, -10),
                    vx=random.uniform(-35, 35),
                    vy=random.uniform(95, 175),
                    life=0.0,
                    max_life=4.2,
                    size=18.0,
                    color_bgr=rgb_to_bgr(COL_CRIMSON),
                    gravity=22.0,
                )
            )
        for _ in range(28):
            self.particles.append(
                Particle(
                    kind="petal",
                    x=random.uniform(0, width),
                    y=random.uniform(-100, -10),
                    vx=random.uniform(-45, 45),
                    vy=random.uniform(60, 130),
                    life=0.0,
                    max_life=4.0,
                    size=random.uniform(5, 9),
                    color_bgr=rgb_to_bgr(COL_BLOSSOM),
                    gravity=16.0,
                )
            )

    def trigger(self, gesture_id: str, cx: float, cy: float, width: int, to_name: str) -> None:
        self.unlocked.add(gesture_id)
        if gesture_id == "open_palm":
            self.spawn_firework(cx, max(120, cy - 40), 72, heart=False)
            self.spawn_firework(cx + 120, max(110, cy - 80), 36, heart=True)
            self.set_banner("Chúc Mừng Năm Mới 2027", f"Gửi riêng {to_name}")
        elif gesture_id == "peace":
            self.spawn_lucky_rain(width)
            self.set_banner("Lì Xì May Mắn 2027", WISHES[self.wish_idx % len(WISHES)])
            self.wish_idx += 1
        elif gesture_id == "index_point":
            self.trail.append((cx, cy, 1.0))
        elif gesture_id == "pinch_heart":
            self.spawn_hearts(cx, cy, 24)
            self.set_banner("Thương em nhiều lắm", "2027 thật hạnh phúc nhé")
        elif gesture_id == "iloveyou":
            self.spawn_hearts(cx, cy, 30)
            self.spawn_firework(width * 0.3, 190, 38)
            self.spawn_firework(width * 0.7, 190, 38)
            self.set_banner(f"Anh yêu {to_name}", "Cảm ơn em đã đến bên anh")
        elif gesture_id == "fist_charge":
            self.spawn_firework(width * 0.5, 190, 80)
            self.spawn_firework(width * 0.25, 230, 48)
            self.spawn_firework(width * 0.75, 230, 48)
            self.set_banner("Chúc Mừng Năm Mới 2027!", "Đếm ngược 3 - 2 - 1 bùng nổ!")
        elif gesture_id == "two_hand_heart":
            self.spawn_hearts(width * 0.5, 260, 34)
            self.show_letter = True
            self.set_banner("Bức Thư Tình 2027", f"Dành riêng cho {to_name}")

    def set_banner(self, text: str, sub: str = "", duration: float = 2.6) -> None:
        self.banner_text = text
        self.banner_sub = sub
        self.banner_life = duration

    def update(self, dt: float) -> None:
        self.trail = [(x, y, life - dt * 1.4) for (x, y, life) in self.trail if life - dt * 1.4 > 0]
        if len(self.trail) > 48:
            self.trail = self.trail[-48:]

        alive: List[Particle] = []
        sub_bursts: List[Particle] = []
        for p in self.particles:
            p.life += dt
            if p.life >= p.max_life:
                if p.splits > 0:
                    for k in range(5):
                        a = (math.tau * k) / 5 + random.uniform(-0.3, 0.3)
                        s = random.uniform(45, 95)
                        sub_bursts.append(
                            Particle(
                                kind="spark",
                                x=p.x,
                                y=p.y,
                                vx=math.cos(a) * s,
                                vy=math.sin(a) * s,
                                life=0.0,
                                max_life=0.45,
                                size=2.6,
                                color_bgr=rgb_to_bgr(COL_IVORY),
                                gravity=150.0,
                                prev_x=p.x,
                                prev_y=p.y,
                            )
                        )
                continue
            p.prev_x = p.x
            p.prev_y = p.y
            p.vx *= 0.955
            p.vy = p.vy * 0.955 + p.gravity * dt
            p.x += p.vx * dt
            p.y += p.vy * dt
            alive.append(p)
        alive.extend(sub_bursts)
        self.particles = alive[-460:]
        if self.banner_life > 0:
            self.banner_life = max(0.0, self.banner_life - dt)


def draw_heart_cv(canvas: np.ndarray, cx: int, cy: int, size: int, color_bgr: Tuple[int, int, int]) -> None:
    pts = []
    for i in range(18):
        t = (math.tau * i) / 18.0
        x = 16 * math.sin(t) ** 3
        y = -(13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t))
        pts.append([int(cx + x * size / 18), int(cy + y * size / 18)])
    arr = np.array(pts, dtype=np.int32)
    cv2.fillPoly(canvas, [arr], color_bgr)


def render_frame(
    frame_bgr: np.ndarray,
    hands_px: List[List[Tuple[int, int]]],
    fingers_state: Optional[Dict[str, bool]],
    state: EffectsState,
    fps: float,
    brightness: float,
    motion_energy: float,
    to_name: str,
    from_name: str,
    fonts: Dict[str, ImageFont.FreeTypeFont | ImageFont.ImageFont],
    hold_progress: float = 0.0,
    active_candidate: Optional[str] = None,
) -> np.ndarray:
    h, w = frame_bgr.shape[:2]
    out = frame_bgr.copy()

    # Sparkler trail
    for i in range(1, len(state.trail)):
        x0, y0, _ = state.trail[i - 1]
        x1, y1, life = state.trail[i]
        thickness = max(2, int(life * 8))
        cv2.line(out, (int(x0), int(y0)), (int(x1), int(y1)), rgb_to_bgr(COL_GOLD_BRIGHT), thickness, cv2.LINE_AA)

    # Particles with glowing velocity streak tails
    for p in state.particles:
        if p.kind == "spark":
            ratio = max(0.0, 1.0 - p.life / p.max_life)
            r = max(2, int(p.size * (0.65 + 0.55 * ratio)))
            cv2.line(out, (int(p.prev_x), int(p.prev_y)), (int(p.x), int(p.y)), p.color_bgr, max(1, r - 1), cv2.LINE_AA)
            cv2.circle(out, (int(p.x), int(p.y)), r, rgb_to_bgr(COL_IVORY) if p.life < 0.2 else p.color_bgr, -1, cv2.LINE_AA)
        elif p.kind == "heart":
            draw_heart_cv(out, int(p.x), int(p.y), int(p.size), p.color_bgr)
        elif p.kind == "petal":
            cv2.ellipse(out, (int(p.x), int(p.y)), (int(p.size), int(p.size * 0.6)), p.life * 120, 0, 360, p.color_bgr, -1, cv2.LINE_AA)
        elif p.kind == "envelope":
            ew, eh = int(p.size * 0.72), int(p.size * 1.1)
            cv2.rectangle(out, (int(p.x - ew), int(p.y - eh)), (int(p.x + ew), int(p.y + eh)), p.color_bgr, -1)
            cv2.rectangle(out, (int(p.x - ew), int(p.y - eh)), (int(p.x + ew), int(p.y + eh)), rgb_to_bgr(COL_GOLD), 2)

    # Upgraded Celestial AR hand HUD
    t_now = time.monotonic()
    for hand in hands_px:
        if len(hand) >= 21:
            palm_pts = np.array([hand[0], hand[1], hand[5], hand[9], hand[13], hand[17]], dtype=np.int32)
            lens = out.copy()
            cv2.fillPoly(lens, [palm_pts], rgb_to_bgr((115, 78, 32)))
            cv2.addWeighted(lens, 0.24, out, 0.76, 0, out)

            pc_x = int((hand[0][0] + hand[5][0] + hand[9][0] + hand[13][0] + hand[17][0]) / 5)
            pc_y = int((hand[0][1] + hand[5][1] + hand[9][1] + hand[13][1] + hand[17][1]) / 5)
            pr = max(24, int(math.hypot(hand[9][0] - hand[0][0], hand[9][1] - hand[0][1]) * 0.42))

            # Spokes from palm core to knuckles
            for k in (1, 5, 9, 13, 17):
                cv2.line(out, (pc_x, pc_y), hand[k], rgb_to_bgr((150, 125, 75)), 1, cv2.LINE_AA)

            # Dual counter-rotating celestial arcs
            rot1 = int((t_now * 45) % 360)
            rot2 = int((-t_now * 85) % 360)
            for seg in range(0, 360, 60):
                cv2.ellipse(out, (pc_x, pc_y), (pr, pr), 0, rot1 + seg, rot1 + seg + 36, rgb_to_bgr(COL_GOLD_BRIGHT), 2, cv2.LINE_AA)
            for seg in range(0, 360, 45):
                cv2.ellipse(out, (pc_x, pc_y), (int(pr * 0.65), int(pr * 0.65)), 0, rot2 + seg, rot2 + seg + 18, rgb_to_bgr(COL_IVORY), 1, cv2.LINE_AA)

        # Layered luminous bone conduits
        for a, b in HAND_CONNECTIONS:
            cv2.line(out, hand[a], hand[b], rgb_to_bgr((140, 100, 45)), 5, cv2.LINE_AA)
            cv2.line(out, hand[a], hand[b], rgb_to_bgr(COL_GOLD_BRIGHT), 2, cv2.LINE_AA)

        # Precision double-ring joints & 4-point star fingertip reticles
        for idx, pt in enumerate(hand):
            if idx in (4, 8, 12, 16, 20):
                cv2.circle(out, pt, 10, rgb_to_bgr(COL_GOLD), 1, cv2.LINE_AA)
                cv2.line(out, (pt[0] - 11, pt[1]), (pt[0] + 11, pt[1]), rgb_to_bgr(COL_IVORY), 1, cv2.LINE_AA)
                cv2.line(out, (pt[0], pt[1] - 11), (pt[0], pt[1] + 11), rgb_to_bgr(COL_IVORY), 1, cv2.LINE_AA)
                cv2.circle(out, pt, 4, rgb_to_bgr(COL_IVORY), -1, cv2.LINE_AA)
            else:
                cv2.circle(out, pt, 4, rgb_to_bgr(COL_BG_DARK), -1, cv2.LINE_AA)
                cv2.circle(out, pt, 4, rgb_to_bgr(COL_GOLD), 1, cv2.LINE_AA)

    # Translucent panels drawn via OpenCV overlay
    overlay = out.copy()
    cv2.rectangle(overlay, (0, 0), (w, 56), rgb_to_bgr(COL_BG_DARK), -1)
    if state.show_guide:
        cv2.rectangle(overlay, (w - 308, 66), (w - 14, min(h - 76, 405)), rgb_to_bgr(COL_BG_DARK), -1)
    cv2.rectangle(overlay, (14, h - 62), (w - 14, h - 12), rgb_to_bgr(COL_BG_DARK), -1)
    if state.show_letter:
        cv2.rectangle(overlay, (w // 2 - 260, h // 2 - 150), (w // 2 + 260, h // 2 + 150), (242, 239, 250), -1)
    cv2.addWeighted(overlay, 0.72, out, 0.28, 0, out)

    # Switch to Pillow for crisp Vietnamese text rendering
    pil_img = Image.fromarray(cv2.cvtColor(out, cv2.COLOR_BGR2RGB))
    draw = ImageDraw.Draw(pil_img)

    draw.text((20, 14), f"Năm Mới 2027 • Gửi riêng {to_name}", font=fonts["title"], fill=COL_GOLD_BRIGHT)
    stats = f"{fps:.0f} FPS | {len(state.unlocked)}/7 | Sáng {brightness:.0f} | Động {motion_energy * 100:.0f}%"
    draw.text((w - 20, 26), stats, font=fonts["small"], fill=COL_BLOSSOM, anchor="rm")

    if state.show_guide:
        gx, gy = w - 294, 78
        draw.text((gx, gy), "HƯỚNG DẪN 7 CỬ CHỈ (Phím G)", font=fonts["bold"], fill=COL_GOLD_BRIGHT)
        gy += 26
        for g in GESTURES:
            done = g.gesture_id in state.unlocked
            mark = "[OK] " if done else f"{g.order}. "
            color = COL_BLOSSOM if done else COL_IVORY
            draw.text((gx, gy), f"{mark}{g.name}", font=fonts["small_bold"], fill=color)
            draw.text((gx + 14, gy + 16), g.effect_title, font=fonts["tiny"], fill=COL_GOLD)
            gy += 40

    # Bottom finger-tracking bar
    labels = [("thumb", "Cái"), ("index", "Trỏ"), ("middle", "Giữa"), ("ring", "Áp út"), ("pinky", "Út")]
    bx = 28
    by = h - 49
    draw.text((bx, by + 3), "Ngón tay:", font=fonts["small_bold"], fill=COL_GOLD)
    bx += 82
    for key, label in labels:
        up = bool(fingers_state and fingers_state.get(key))
        bg = (92, 68, 28) if up else (38, 30, 48)
        border = COL_GOLD_BRIGHT if up else (120, 100, 128)
        draw.rounded_rectangle([bx, by, bx + 58, by + 26], radius=8, fill=bg, outline=border, width=1)
        draw.text((bx + 10, by + 4), label, font=fonts["small"], fill=COL_GOLD_BRIGHT if up else COL_IVORY)
        bx += 66

    hint = "Phím: [G] Hướng dẫn  [L] Tăng sáng CLAHE  [H] Mở thư  [Q] Thoát"
    draw.text((w - 418, h - 46), hint, font=fonts["tiny"], fill=COL_BLOSSOM)

    # Floating banner (centered in the clear playfield area when guide panel is open)
    if state.banner_life > 0 and state.banner_text:
        cx_banner = (w - 315) // 2 if state.show_guide else w // 2
        cy_banner = int(h * 0.24)
        draw.text(
            (cx_banner, cy_banner),
            state.banner_text,
            font=fonts["banner"],
            fill=COL_GOLD_BRIGHT,
            anchor="mm",
            stroke_width=3,
            stroke_fill=COL_BG_DARK,
        )
        if state.banner_sub:
            draw.text(
                (cx_banner, cy_banner + 36),
                state.banner_sub,
                font=fonts["bold"],
                fill=COL_IVORY,
                anchor="mm",
                stroke_width=2,
                stroke_fill=COL_BG_DARK,
            )

    # Hold progress indicator
    if active_candidate and 0.08 < hold_progress < 1.0:
        cx_hold = (w - 315) // 2 if state.show_guide else w // 2
        g_name = GESTURE_MAP[active_candidate].name
        draw.text((cx_hold, 82), f"Đang giữ: {g_name} ({int(hold_progress * 100)}%)", font=fonts["bold"], fill=COL_GOLD_BRIGHT, anchor="mm")

    # Love Letter modal
    if state.show_letter:
        lx, ly = w // 2 - 240, h // 2 - 130
        draw.rectangle([w // 2 - 260, h // 2 - 150, w // 2 + 260, h // 2 + 150], outline=COL_GOLD, width=3)
        draw.text((w // 2, ly + 10), "BỨC THƯ NĂM MỚI 2027", font=fonts["title"], fill=COL_CRIMSON, anchor="mm")
        body = [
            f"Gửi {to_name},",
            "Cảm ơn em đã luôn dịu dàng đồng hành cùng anh.",
            "Chúc em năm 2027 thật bình an, mạnh khỏe",
            "và luôn giữ được nụ cười rạng rỡ nhất.",
            "",
            f"Thương em, {from_name}",
        ]
        yy = ly + 52
        for line in body:
            draw.text((lx + 18, yy), line, font=fonts["bold"], fill=(68, 22, 34))
            yy += 30
        draw.text((w // 2, h // 2 + 128), "Nhấn [H] để đóng thư và tiếp tục chơi pháo hoa", font=fonts["tiny"], fill=COL_CRIMSON, anchor="mm")

    return cv2.cvtColor(np.array(pil_img), cv2.COLOR_RGB2BGR)


def make_synthetic_hand_px(cx: int, cy: int, scale: float = 120.0) -> Tuple[List[Point3D], List[Tuple[int, int]]]:
    # Open palm normalized landmarks (21 points)
    norm: List[Point3D] = [
        (0.0, 0.55, 0.0),
        (-0.22, 0.42, 0.0), (-0.36, 0.25, 0.0), (-0.48, 0.12, 0.0), (-0.58, 0.0, 0.0),
        (-0.18, 0.05, 0.0), (-0.22, -0.22, 0.0), (-0.24, -0.44, 0.0), (-0.25, -0.62, 0.0),
        (0.0, 0.0, 0.0), (0.0, -0.30, 0.0), (0.0, -0.54, 0.0), (0.0, -0.74, 0.0),
        (0.18, 0.05, 0.0), (0.20, -0.24, 0.0), (0.21, -0.45, 0.0), (0.22, -0.62, 0.0),
        (0.34, 0.14, 0.0), (0.39, -0.10, 0.0), (0.43, -0.28, 0.0), (0.46, -0.44, 0.0),
    ]
    px = [(int(cx + x * scale), int(cy + y * scale)) for x, y, _ in norm]
    return norm, px


def run_self_test(to_name: str, from_name: str, output_path: str) -> None:
    print(f"[self-test] OpenCV {cv2.__version__}, MediaPipe {mp.__version__}")
    # Verify MediaPipe Hands initializes cleanly
    with mp.solutions.hands.Hands(
        static_image_mode=True,
        max_num_hands=2,
        model_complexity=0,
        min_detection_confidence=0.5,
    ) as hands_model:
        canvas = np.zeros((540, 960, 3), dtype=np.uint8)
        canvas[:] = rgb_to_bgr((26, 12, 32))
        _ = hands_model.process(cv2.cvtColor(canvas, cv2.COLOR_BGR2RGB))

    # Build rich synthetic scene verifying Vietnamese font rendering + OpenCV effects
    fonts = {
        "title": load_vn_font(22, bold=True),
        "banner": load_vn_font(34, bold=True),
        "bold": load_vn_font(16, bold=True),
        "small": load_vn_font(14, bold=False),
        "small_bold": load_vn_font(14, bold=True),
        "tiny": load_vn_font(12, bold=False),
    }
    state = EffectsState()
    state.trigger("open_palm", 340, 220, 960, to_name)
    state.trigger("pinch_heart", 260, 320, 960, to_name)
    state.trigger("peace", 420, 120, 960, to_name)
    state.update(0.18)

    norm_lm, hand_px = make_synthetic_hand_px(330, 330, 115.0)
    fingers = detect_finger_states(norm_lm)
    out = render_frame(
        canvas,
        [hand_px],
        fingers,
        state,
        fps=60.0,
        brightness=118.0,
        motion_energy=0.35,
        to_name=to_name,
        from_name=from_name,
        fonts=fonts,
        hold_progress=0.65,
        active_candidate="open_palm",
    )
    cv2.imwrite(output_path, out)
    print(f"[self-test] OK! Fingers detected={fingers}, saved {output_path}")


def run_webcam(to_name: str, from_name: str) -> None:
    cap = cv2.VideoCapture(0)
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
    if not cap.isOpened():
        print("Không mở được camera. Hãy kiểm tra webcam hoặc chạy thử: python new_year_hand_magic.py --self-test")
        sys.exit(1)

    fonts = {
        "title": load_vn_font(22, bold=True),
        "banner": load_vn_font(34, bold=True),
        "bold": load_vn_font(16, bold=True),
        "small": load_vn_font(14, bold=False),
        "small_bold": load_vn_font(14, bold=True),
        "tiny": load_vn_font(12, bold=False),
    }

    clahe = cv2.createCLAHE(clipLimit=2.2, tileGridSize=(8, 8))
    tracker = GestureTemporalTracker()
    state = EffectsState()
    prev_gray: Optional[np.ndarray] = None
    last_t = time.monotonic()

    with mp.solutions.hands.Hands(
        max_num_hands=2,
        model_complexity=0,
        min_detection_confidence=0.55,
        min_tracking_confidence=0.5,
    ) as hands_model:
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            frame = cv2.flip(frame, 1)
            h, w = frame.shape[:2]

            now = time.monotonic()
            dt = max(0.001, min(0.05, now - last_t))
            last_t = now
            fps = 1.0 / dt

            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            brightness = float(np.mean(gray))
            motion_energy = 0.0
            if prev_gray is not None:
                diff = cv2.absdiff(gray, prev_gray)
                _, thresh = cv2.threshold(diff, 24, 255, cv2.THRESH_BINARY)
                motion_energy = min(1.0, float(cv2.countNonZero(thresh)) / (w * h * 0.25))
            prev_gray = gray

            if state.clahe_enabled or brightness < 60:
                lab = cv2.cvtColor(frame, cv2.COLOR_BGR2LAB)
                l_chan, a_chan, b_chan = cv2.split(lab)
                l_chan = clahe.apply(l_chan)
                frame = cv2.cvtColor(cv2.merge((l_chan, a_chan, b_chan)), cv2.COLOR_LAB2BGR)

            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            result = hands_model.process(rgb)

            hands_norm: List[List[Point3D]] = []
            hands_px: List[List[Tuple[int, int]]] = []
            first_fingers: Optional[Dict[str, bool]] = None

            if result.multi_hand_landmarks:
                for hand_lm in result.multi_hand_landmarks:
                    norm = [(lm.x, lm.y, lm.z) for lm in hand_lm.landmark]
                    px = [(int(lm.x * w), int(lm.y * h)) for lm in hand_lm.landmark]
                    hands_norm.append(norm)
                    hands_px.append(px)
                first_fingers = detect_finger_states(hands_norm[0])

            candidate, triggered, hold_progress = tracker.update(hands_norm, now)
            if triggered:
                cx = hands_px[0][9][0] if hands_px else w // 2
                cy = hands_px[0][9][1] if hands_px else h // 2
                state.trigger(triggered, float(cx), float(cy), w, to_name)
            elif candidate == "index_point" and hands_px:
                tip = hands_px[0][8]
                state.trail.append((float(tip[0]), float(tip[1]), 1.0))

            state.update(dt)
            rendered = render_frame(
                frame,
                hands_px,
                first_fingers,
                state,
                fps=fps,
                brightness=brightness,
                motion_energy=motion_energy,
                to_name=to_name,
                from_name=from_name,
                fonts=fonts,
                hold_progress=hold_progress,
                active_candidate=candidate,
            )

            cv2.imshow("Chuc Mung Nam Moi 2027 - Hand Magic", rendered)
            key = cv2.waitKey(1) & 0xFF
            if key in (ord("q"), 27):
                break
            elif key == ord("g"):
                state.show_guide = not state.show_guide
            elif key == ord("l"):
                state.clahe_enabled = not state.clahe_enabled
            elif key == ord("h"):
                state.show_letter = not state.show_letter

    cap.release()
    cv2.destroyAllWindows()


def main() -> None:
    parser = argparse.ArgumentParser(description="Chúc Mừng Năm Mới 2027 - MediaPipe + OpenCV")
    parser.add_argument("--to", dest="to_name", default="Ngô Khánh Quỳnh", help="Tên người thương")
    parser.add_argument("--from", dest="from_name", default="Anh", help="Tên của bạn")
    parser.add_argument("--self-test", action="store_true", help="Chạy kiểm thử không cần webcam")
    parser.add_argument("--output", default="self_test_output.png", help="Đường dẫn ảnh kiểm thử")
    args = parser.parse_args()

    if args.self_test:
        run_self_test(args.to_name, args.from_name, args.output)
    else:
        run_webcam(args.to_name, args.from_name)


if __name__ == "__main__":
    main()
