/** @type {import('tailwindcss').Config} */
// ParkSmart v3 — Modern Resort Fintech & SmartPOS Design System
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    fontSize: {
      xs: ['12.5px', { lineHeight: '18px' }],
      sm: ['14px', { lineHeight: '20px' }],
      base: ['15.5px', { lineHeight: '24px' }],
      lg: ['18px', { lineHeight: '26px' }],
      xl: ['21px', { lineHeight: '28px', letterSpacing: '-0.015em' }],
      '2xl': ['26px', { lineHeight: '32px', letterSpacing: '-0.02em' }],
      '3xl': ['32px', { lineHeight: '38px', letterSpacing: '-0.025em' }],
    },
    extend: {
      colors: {
        ink: '#0F172A',
        ground: { DEFAULT: '#F1F5F9', alt: '#E2E8F0' },
        line: 'rgba(15, 23, 42, 0.09)',
        action: { DEFAULT: '#4F46E5', hover: '#4338CA', soft: '#EEF2FF' },
      },
      fontFamily: {
        sans: ['Manrope', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'Consolas', 'monospace'],
      },
      borderRadius: {
        DEFAULT: '10px',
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
