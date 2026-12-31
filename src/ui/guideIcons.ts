import type { GestureId } from '../vision/types';

// Clean minimal SVG hand-pose pictograms matching the Champagne Gold + Blossom aesthetic.
export const GESTURE_SVGS: Record<GestureId, string> = {
  open_palm: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
    <path d="M22 33V16a2.5 2.5 0 0 1 5 0v13M27 29V11a2.5 2.5 0 0 1 5 0v18M32 29V13a2.5 2.5 0 0 1 5 0v18M37 31V19a2.5 2.5 0 0 1 5 0v22c0 8.5-5.5 14-13 14-6 0-10-3.5-13-9l-5-9a2.6 2.6 0 0 1 4.5-2.6L22 40"/>
  </svg>`,
  peace: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
    <path d="M27 33L21 13a2.6 2.6 0 0 1 5-1.4L32 30M32 30l6-17a2.6 2.6 0 0 1 4.9 1.7L36 35"/>
    <path d="M22 35a3 3 0 0 1 6 0v4M36 35c0-2 5-2 5 1v6c0 7.5-5 13-12 13s-12-5-12-12v-5c0-2.5 4.5-2.5 5 0"/>
  </svg>`,
  index_point: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
    <path d="M29 33V12a2.8 2.8 0 0 1 5.6 0v21"/>
    <path d="M29 34h-5a3 3 0 0 0-3 3v7c0 6.5 4.5 11 11 11s11-4.5 11-11V34a3 3 0 0 0-5.6-1.5"/>
    <path d="M40 10l2-3M46 16l3-1M39 16l2 1" opacity="0.85"/>
  </svg>`,
  pinch_heart: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
    <path d="M22 44c0-5 2-9 6-12l8-6a2.8 2.8 0 0 1 3.4 4.4L33 36"/>
    <path d="M32 32l-4-8a2.8 2.8 0 0 1 5-2.4l5 10v14c0 6-4.5 10-10.5 10C22 56 18 51.5 18 46"/>
    <path d="M43 19c0-2.2 1.8-3.8 3.6-3.8 1.2 0 2.3.7 2.9 1.7.6-1 1.7-1.7 2.9-1.7 1.8 0 3.6 1.6 3.6 3.8 0 3.8-6.5 8-6.5 8S43 22.8 43 19z" fill="#FF6B8A" stroke="#FF6B8A" stroke-width="1"/>
  </svg>`,
  iloveyou: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
    <path d="M23 36V14a2.6 2.6 0 0 1 5.2 0v20"/>
    <path d="M41 37V17a2.6 2.6 0 0 1 5.2 0v24c0 8-5 14-12.2 14-6.2 0-10.8-3.8-13.5-9.5L13 36a2.8 2.8 0 0 1 4.8-2.9l5.2 6.4"/>
    <path d="M28.2 33c0-3 6.2-3 6.2 0v5M34.4 34c0-3 6.6-3 6.6 0v5"/>
  </svg>`,
  fist_charge: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
    <rect x="19" y="23" width="26" height="29" rx="10"/>
    <path d="M25 23v8M32 23v9M39 23v8M19 36c4-3 10-3 14 1"/>
    <path d="M12 18l3 2M52 18l-3 2M32 10v5M14 48l3-2M50 48l-3-2" opacity="0.8"/>
  </svg>`,
  two_hand_heart: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
    <path d="M32 50S13 37.8 13 25.6C13 19.8 17.5 15 23 15c3.5 0 6.8 1.9 9 5.2C34.2 16.9 37.5 15 41 15c5.5 0 10 4.8 10 10.6C51 37.8 32 50 32 50z" fill="#FF4F7933"/>
    <path d="M8 42l8-6M56 42l-8-6"/>
  </svg>`,
};
