/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        obsidian: '#04070E',
        navy: '#080E1B',
        panel: '#0B1324',
        neonCyan: '#22D3EE',
        electricBlue: '#3B82F6',
        subtlePurple: '#8B5CF6',
      },
      boxShadow: {
        glow: '0 0 22px -8px rgba(34, 211, 238, 0.35)',
        purpleGlow: '0 0 22px -8px rgba(139, 92, 246, 0.32)',
        dangerGlow: '0 0 22px -8px rgba(244, 63, 94, 0.45)',
      },
    },
  },
  plugins: [],
}
