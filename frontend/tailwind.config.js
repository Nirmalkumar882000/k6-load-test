// Theme colours: the old indigo / purple / violet accent classes are mapped to one blue scale, so every
// existing class (bg-indigo-600, text-purple-500, ...) renders blue in both light and dark mode.
const blue = {
  50: '#eff6ff',
  100: '#dbeafe',
  200: '#bfdbfe',
  300: '#93c5fd',
  400: '#60a5fa',
  500: '#3b82f6',
  600: '#2563eb',
  700: '#1d4ed8',
  800: '#1e40af',
  900: '#1e3a8a',
  950: '#172554',
};

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        indigo: blue,
        purple: blue,
        violet: blue,
        fuchsia: blue,
      },
    },
  },
  plugins: [],
};
