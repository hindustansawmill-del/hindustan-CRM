import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        charcoal: 'var(--color-primary-dark)',
        walnut: 'var(--color-walnut)',
        sandstone: 'var(--color-sandstone)',
        ivory: 'var(--color-ivory)',
        surface: 'var(--color-surface)',
        moss: 'var(--color-success)',
        stoneMuted: 'var(--color-muted)',
        crimson: 'var(--color-error)',
      },
      fontFamily: {
        sans: ['Inter', 'Geist', 'system-ui', '-apple-system', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
