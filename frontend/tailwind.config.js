/** @type {import('tailwindcss').Config} */
// Design system v2 "ParkSmart Neutral" — theo taste-skill (design-taste-frontend):
// UI 90–95% trung tính (stone, mực ấm), đúng một màu nhấn (blue), viền 1px thay bóng,
// Manrope + JetBrains Mono, không chữ < 13px. Xem design-system/parksmart/MASTER.md
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    // Thang chữ của skill: label 13 · small 14 · body 16 · card 18 · h2 22 · h1 28
    fontSize: {
      xs: ['13px', { lineHeight: '18px' }],
      sm: ['14px', { lineHeight: '20px' }],
      base: ['16px', { lineHeight: '24px' }],
      lg: ['18px', { lineHeight: '26px' }],
      xl: ['22px', { lineHeight: '28px', letterSpacing: '-0.01em' }],
      '2xl': ['28px', { lineHeight: '34px', letterSpacing: '-0.02em' }],
      '3xl': ['34px', { lineHeight: '40px', letterSpacing: '-0.03em' }],
    },
    extend: {
      colors: {
        ink: '#1C1917',
        ground: { DEFAULT: '#FAFAF9', alt: '#F5F5F4' },
        line: 'rgba(28, 25, 23, 0.12)',
        action: { DEFAULT: '#2563EB', hover: '#2459CD', soft: '#EFF4FE' },
      },
      fontFamily: {
        sans: ['Manrope', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'Consolas', 'monospace'],
      },
      borderRadius: {
        // soft: control 8 · panel 12
        DEFAULT: '8px',
      },
      transitionTimingFunction: {
        DEFAULT: 'cubic-bezier(.2,.8,.2,1)',
      },
      transitionDuration: {
        DEFAULT: '150ms',
      },
    },
  },
  plugins: [],
};
