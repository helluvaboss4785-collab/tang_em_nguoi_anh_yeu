import type { GestureDefinition, GestureId } from '../vision/types';

export const GESTURES: GestureDefinition[] = [
  {
    id: 'open_palm',
    order: 1,
    name: 'Xòe 5 ngón tay',
    shortName: 'Xòe bàn tay',
    effectTitle: 'Pháo hoa đón 2027',
    instruction: 'Đưa tay trước camera, xòe cả 5 ngón và giữ khoảng 0.5 giây.',
    tip: 'Để lòng bàn tay hướng thẳng vào camera, cách ống kính khoảng 30–60 cm.',
    holdMs: 420,
    cooldownMs: 1600,
    accent: '#F5D08A',
    emoji: '✋',
    demoButtonLabel: '1. Xòe 5 ngón',
  },
  {
    id: 'peace',
    order: 2,
    name: 'Giơ chữ V (2 ngón)',
    shortName: 'Chữ V',
    effectTitle: 'Mưa lì xì & hoa đào',
    instruction: 'Giơ thẳng ngón trỏ và ngón giữa, gập 3 ngón còn lại.',
    tip: 'Tách nhẹ hai ngón trỏ và giữa để máy nhận nhanh hơn.',
    holdMs: 400,
    cooldownMs: 1600,
    accent: '#FFB7C5',
    emoji: '✌️',
    demoButtonLabel: '2. Chữ V',
  },
  {
    id: 'index_point',
    order: 3,
    name: 'Vẽ trái tim & chạm giữa',
    shortName: 'Vẽ trái tim',
    effectTitle: 'Vẽ trái tim rồi chạm giữa',
    instruction: 'Dùng 1 ngón trỏ vẽ theo viền trái tim, sau đó đưa tay vào vòng tròn ở giữa để mở bước bắn tim.',
    tip: 'Giơ ngón trỏ vẽ theo các chấm sáng quanh viền trái tim.',
    holdMs: 180,
    cooldownMs: 400,
    accent: '#FF8FA8',
    emoji: '☝️',
    demoButtonLabel: '3. Vẽ trái tim',
  },
  {
    id: 'pinch_heart',
    order: 4,
    name: 'Chụm ngón cái & trỏ',
    shortName: 'Bắn tim',
    effectTitle: 'Bắn tim',
    instruction: 'Chạm đầu ngón cái và ngón trỏ vào nhau (bắn tim nhỏ hoặc dấu OK).',
    tip: 'Cả kiểu bắn tim Hàn Quốc lẫn dấu OK đều nhận được.',
    holdMs: 420,
    cooldownMs: 1500,
    accent: '#FF6B8A',
    emoji: '🫶',
    demoButtonLabel: '4. Bắn tim',
  },
  {
    id: 'iloveyou',
    order: 5,
    name: 'Ký hiệu I Love You',
    shortName: 'I Love You',
    effectTitle: 'Cực quang & chùm tim',
    instruction: 'Mở ngón cái, ngón trỏ và ngón út; gập ngón giữa và ngón áp út.',
    tip: 'Giữ tay thẳng trước camera để hiện dải cực quang.',
    holdMs: 420,
    cooldownMs: 1700,
    accent: '#F896B5',
    emoji: '🤟',
    demoButtonLabel: '5. I Love You',
  },
  {
    id: 'fist_charge',
    order: 6,
    name: 'Nắm chặt bàn tay',
    shortName: 'Nắm tay',
    effectTitle: 'Đếm ngược 3-2-1',
    instruction: 'Nắm chặt cả 5 ngón và giữ khoảng 1 giây để bung loạt pháo hoa cuối.',
    tip: 'Giữ yên tới khi vòng sáng chạy hết 3–2–1.',
    holdMs: 900,
    cooldownMs: 2200,
    accent: '#FFC857',
    emoji: '✊',
    demoButtonLabel: '6. Nắm tay',
  },
  {
    id: 'two_hand_heart',
    order: 7,
    name: 'Ghép tim hai tay',
    shortName: 'Tim hai tay',
    effectTitle: 'Mở thư năm mới 2027',
    instruction: 'Đưa hai tay lên khung hình, chạm hai ngón cái ở dưới và hai ngón trỏ ở trên.',
    tip: 'Đây là bước cuối để mở lá thư chúc mừng năm mới 2027.',
    holdMs: 550,
    cooldownMs: 2200,
    requiresTwoHands: true,
    accent: '#FF4F79',
    emoji: '💝',
    demoButtonLabel: '7. Mở thư',
  },
];

export const GESTURE_MAP: Record<GestureId, GestureDefinition> = GESTURES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<GestureId, GestureDefinition>,
);

export const FINGER_LABELS: Record<'thumb' | 'index' | 'middle' | 'ring' | 'pinky', string> = {
  thumb: 'Cái',
  index: 'Trỏ',
  middle: 'Giữa',
  ring: 'Áp út',
  pinky: 'Út',
};

export const LOVE_PHRASES = [
  'Thương em nhiều',
  'Năm mới thật vui nhé',
  '2027 nhiều kỉ niệm đẹp',
  'Cảm ơn em nhé',
  'Luôn khỏe và cười tươi nhé',
  'Mong em lúc nào cũng ổn',
];

export const SINGLE_HAND_GESTURES: GestureId[] = [
  'open_palm',
  'peace',
  'index_point',
  'pinch_heart',
  'iloveyou',
  'fist_charge',
];

export const LETTER_UNLOCK_THRESHOLD = 6;
