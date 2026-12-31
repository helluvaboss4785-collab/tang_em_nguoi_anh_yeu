"""Geometric & temporal 7-gesture detector for MediaPipe 21-point hand landmarks."""

from __future__ import annotations

import math
import time
from dataclasses import dataclass
from typing import Dict, List, Optional, Sequence, Tuple

Point3D = Tuple[float, float, float]


@dataclass(frozen=True)
class GestureMeta:
    gesture_id: str
    order: int
    name: str
    effect_title: str
    instruction: str
    hold_sec: float
    cooldown_sec: float


GESTURES: List[GestureMeta] = [
    GestureMeta(
        "open_palm",
        1,
        "Xòe 5 ngón tay",
        "Khai pháo hoa 2027",
        "Xòe rộng cả 5 ngón tay trước camera khoảng 0.5 giây.",
        0.42,
        1.6,
    ),
    GestureMeta(
        "peace",
        2,
        "Giơ chữ V (2 ngón)",
        "Mưa Lì Xì & Hoa Đào",
        "Giơ thẳng ngón trỏ và ngón giữa, gập 3 ngón còn lại.",
        0.40,
        1.6,
    ),
    GestureMeta(
        "index_point",
        3,
        "Chỉ 1 ngón trỏ",
        "Bút phép ánh sáng",
        "Chỉ giơ 1 ngón trỏ và di chuyển nhẹ để vẽ vệt sao sáng.",
        0.18,
        0.35,
    ),
    GestureMeta(
        "pinch_heart",
        4,
        "Chụm cái & trỏ (Bắn tim)",
        "Bắn tim yêu thương",
        "Chạm đầu ngón cái và ngón trỏ vào nhau (bắn tim / OK).",
        0.42,
        1.5,
    ),
    GestureMeta(
        "iloveyou",
        5,
        "Ký hiệu I Love You",
        "Lời tỏ tình năm mới",
        "Mở ngón cái, trỏ và út; gập ngón giữa và áp út.",
        0.42,
        1.7,
    ),
    GestureMeta(
        "fist_charge",
        6,
        "Nắm chặt bàn tay",
        "Đếm ngược 3-2-1",
        "Nắm chặt 5 ngón giữ 1 giây để bung pháo hoa đại tiệc.",
        0.90,
        2.2,
    ),
    GestureMeta(
        "two_hand_heart",
        7,
        "Ghép tim hai tay",
        "Mở bức thư tình 2027",
        "Đưa hai tay lên, chạm hai ngón cái ở dưới và hai ngón trỏ ở trên.",
        0.55,
        2.2,
    ),
]

GESTURE_MAP: Dict[str, GestureMeta] = {g.gesture_id: g for g in GESTURES}


def _dist2d(a: Point3D, b: Point3D) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1])


def _angle_deg(a: Point3D, b: Point3D, c: Point3D) -> float:
    abx, aby = a[0] - b[0], a[1] - b[1]
    cbx, cby = c[0] - b[0], c[1] - b[1]
    denom = math.hypot(abx, aby) * math.hypot(cbx, cby)
    if denom < 1e-6:
        return 0.0
    cos_val = max(-1.0, min(1.0, (abx * cbx + aby * cby) / denom))
    return math.degrees(math.acos(cos_val))


def palm_size(landmarks: Sequence[Point3D]) -> float:
    if len(landmarks) < 21:
        return 0.1
    wrist_to_mid = _dist2d(landmarks[0], landmarks[9])
    palm_w = _dist2d(landmarks[5], landmarks[17])
    return max(0.02, max(wrist_to_mid, palm_w * 1.15))


def detect_finger_states(landmarks: Sequence[Point3D]) -> Dict[str, bool]:
    wrist = landmarks[0]
    p_size = palm_size(landmarks)

    def is_extended(mcp: int, pip: int, dip: int, tip: int) -> bool:
        tip_w = _dist2d(landmarks[tip], wrist)
        pip_w = _dist2d(landmarks[pip], wrist)
        dip_w = _dist2d(landmarks[dip], wrist)
        pip_ang = _angle_deg(landmarks[mcp], landmarks[pip], landmarks[dip])
        dip_ang = _angle_deg(landmarks[pip], landmarks[dip], landmarks[tip])
        ratio_ok = tip_w > pip_w * 1.14 and tip_w > dip_w * 1.03
        angle_ok = pip_ang > 138 and dip_ang > 130
        strong_ratio = tip_w > pip_w * 1.26 and (tip_w - pip_w) > p_size * 0.2
        return (ratio_ok and angle_ok) or strong_ratio

    tip_to_pinky = _dist2d(landmarks[4], landmarks[17]) / p_size
    ip_to_pinky = _dist2d(landmarks[3], landmarks[17]) / p_size
    tip_to_index_mcp = _dist2d(landmarks[4], landmarks[5]) / p_size
    thumb_ang = _angle_deg(landmarks[1], landmarks[2], landmarks[4])
    ip_ang = _angle_deg(landmarks[2], landmarks[3], landmarks[4])

    thumb = (
        tip_to_pinky > ip_to_pinky + 0.08 and tip_to_pinky > 1.02 and thumb_ang > 135
    ) or (tip_to_index_mcp > 0.62 and tip_to_pinky > 1.18 and ip_ang > 142)

    return {
        "thumb": thumb,
        "index": is_extended(5, 6, 7, 8),
        "middle": is_extended(9, 10, 11, 12),
        "ring": is_extended(13, 14, 15, 16),
        "pinky": is_extended(17, 18, 19, 20),
    }


def classify_single_hand(
    landmarks: Sequence[Point3D], fingers: Optional[Dict[str, bool]] = None
) -> Optional[str]:
    if len(landmarks) < 21:
        return None
    f = fingers if fingers is not None else detect_finger_states(landmarks)
    p_size = palm_size(landmarks)
    pinch_norm = _dist2d(landmarks[4], landmarks[8]) / p_size
    index_pip_thumb = _dist2d(landmarks[4], landmarks[6]) / p_size

    thumb, index, middle, ring, pinky = (
        f["thumb"],
        f["index"],
        f["middle"],
        f["ring"],
        f["pinky"],
    )

    if thumb and index and pinky and not middle and not ring:
        return "iloveyou"

    is_ok = pinch_norm < 0.38 and middle and ring and pinky
    is_korean_heart = (
        (pinch_norm < 0.34 or (pinch_norm < 0.44 and index_pip_thumb < 0.42))
        and not middle
        and not ring
        and not pinky
        and _dist2d(landmarks[8], landmarks[0]) / p_size > 0.86
    )
    if is_ok or is_korean_heart:
        return "pinch_heart"

    if not index and not middle and not ring and not pinky:
        thumb_tucked = _dist2d(landmarks[4], landmarks[9]) / p_size < 0.72 or not thumb
        if thumb_tucked:
            return "fist_charge"

    if index and not middle and not ring and not pinky:
        return "index_point"

    if index and middle and not ring and not pinky:
        if _dist2d(landmarks[8], landmarks[12]) / p_size > 0.24:
            return "peace"

    if index and middle and ring and pinky:
        if thumb or _dist2d(landmarks[8], landmarks[20]) / p_size > 0.92:
            return "open_palm"

    return None


def is_two_hand_heart(hand_a: Sequence[Point3D], hand_b: Sequence[Point3D]) -> bool:
    if len(hand_a) < 21 or len(hand_b) < 21:
        return False
    avg_palm = (palm_size(hand_a) + palm_size(hand_b)) * 0.5
    if avg_palm < 0.02:
        return False

    index_dist = _dist2d(hand_a[8], hand_b[8]) / avg_palm
    thumb_dist = _dist2d(hand_a[4], hand_b[4]) / avg_palm
    wrist_dist = _dist2d(hand_a[0], hand_b[0]) / avg_palm
    vertical_span = ((hand_a[4][1] + hand_b[4][1]) - (hand_a[8][1] + hand_b[8][1])) * 0.5 / avg_palm
    return (
        index_dist < 0.62
        and thumb_dist < 0.62
        and 0.12 < vertical_span < 1.9
        and 0.45 < wrist_dist < 4.2
    )


class GestureTemporalTracker:
    def __init__(self) -> None:
        self.candidate: Optional[str] = None
        self.candidate_since = 0.0
        self.last_seen = 0.0
        self.active: Optional[str] = None
        self.last_triggered: Dict[str, float] = {}

    def update(
        self, hands_landmarks: Sequence[Sequence[Point3D]], now: Optional[float] = None
    ) -> Tuple[Optional[str], Optional[str], float]:
        t = time.monotonic() if now is None else now
        gesture: Optional[str] = None

        if len(hands_landmarks) >= 2 and is_two_hand_heart(hands_landmarks[0], hands_landmarks[1]):
            gesture = "two_hand_heart"
        else:
            priority = ["iloveyou", "pinch_heart", "fist_charge", "index_point", "peace", "open_palm"]
            best_rank = len(priority) + 1
            for lm in hands_landmarks:
                g = classify_single_hand(lm)
                if g and g in priority:
                    rank = priority.index(g)
                    if rank < best_rank:
                        best_rank = rank
                        gesture = g

        if not gesture:
            if self.candidate and (t - self.last_seen > 0.12):
                self.candidate = None
                self.active = None
            return None, None, 0.0

        self.last_seen = t
        if gesture != self.candidate:
            self.candidate = gesture
            self.candidate_since = t
            self.active = None

        meta = GESTURE_MAP[gesture]
        progress = min(1.0, max(0.0, (t - self.candidate_since) / meta.hold_sec))
        triggered: Optional[str] = None
        last_trig = self.last_triggered.get(gesture, -9999.0)
        if progress >= 1.0:
            self.active = gesture
            if t - last_trig >= meta.cooldown_sec:
                self.last_triggered[gesture] = t
                triggered = gesture

        return self.candidate, triggered, progress
