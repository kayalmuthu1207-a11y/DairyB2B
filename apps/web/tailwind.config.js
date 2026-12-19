/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        forest: {
          DEFAULT: '#092B20',
          deep: '#061E16',
          muted: '#144333',
        },
        ivory: {
          DEFAULT: '#F5F2E9',
          soft: '#FAF8F2',
          border: '#E6E0D0',
        },
        sage: {
          DEFAULT: '#B9D9C4',
          soft: '#EAF4EE',
          border: '#9AC2A8',
        },
        brand: {
          50: '#EAF4EE',
          200: '#B9D9C4',
          500: '#144333',
          700: '#092B20',
          900: '#061E16',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', '"Segoe UI"', 'Arial', 'sans-serif'],
        display: ['Fraunces', 'Georgia', 'serif'],
      },
      borderRadius: {
        card: '14px',
        control: '10px',
      },
      boxShadow: {
        card: '0 1px 2px rgba(9, 43, 32, 0.04), 0 8px 24px -6px rgba(9, 43, 32, 0.06)',
        'card-hover': '0 4px 10px rgba(9, 43, 32, 0.06), 0 14px 32px -8px rgba(9, 43, 32, 0.10)',
        elevated: '0 16px 40px -12px rgba(6, 30, 22, 0.16)',
      },
    },
  },
  plugins: [],
};
