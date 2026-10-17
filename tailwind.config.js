/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        serif: ['"Playfair Display"', 'Georgia', 'serif'],
        hand: ['"Caveat"', 'cursive'],
        sans: ['"Inter"', 'system-ui', 'sans-serif'],
      },
      colors: {
        ink: '#0b0f14',
        teal: {
          950: '#06221f',
          900: '#0a2e29',
          800: '#113f38',
          700: '#17534a',
          600: '#1d6a5e',
          400: '#3fa392',
        },
        marigold: {
          300: '#ffd98a',
          400: '#ffc657',
          500: '#f5a623',
          600: '#d4820f',
        },
      },
      boxShadow: {
        glow: '0 0 40px rgba(245, 166, 35, 0.25)',
      },
    },
  },
  plugins: [],
}

