/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Cormorant Garamond"', 'serif'],
        body: ['"Hanken Grotesk Variable"', '"Hanken Grotesk"', 'system-ui', 'sans-serif'],
      },
      colors: {
        ink: {
          950: '#0a0908',
          900: '#12100e',
          800: '#1c1916',
          700: '#2a2621',
          600: '#3d3830',
          500: '#5a5248',
        },
        lagoon: {
          300: '#F3E2AE',
          400: '#D9B65A',
          500: '#A47C2B',
          600: '#8F6B22',
        },
        sage: {
          400: '#8aab8e',
          500: '#6b9070',
        },
        rust: {
          400: '#c47c5a',
          500: '#a85e3c',
        },
      },
    },
  },
  plugins: [],
}
