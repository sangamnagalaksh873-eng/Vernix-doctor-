/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        vinexa: {
          navy: '#0B2545',
          blue: '#0EA5E9',
          teal: '#14B8A6',
          success: '#16A34A',
          warning: '#F59E0B',
          emergency: '#DC2626',
        },
      },
    },
  },
  plugins: [],
};
