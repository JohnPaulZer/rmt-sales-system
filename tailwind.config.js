// Tailwind browser configuration: brand colors, font sizes, and font family.
// Loaded after the Tailwind CDN script in sales.html.
tailwind.config = {
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#fff1f1', 100: '#ffe1e3', 200: '#ffc7cb',
          300: '#fda4ab', 400: '#f77582', 500: '#e74453',
          600: '#c91f30', 700: '#a61626', 800: '#8d1625',
          900: '#751722', 950: '#43070f',
        },
        accent: {
          50: '#fff8ed', 100: '#ffecd1', 200: '#ffd3a2',
          300: '#ffb66b', 400: '#f99632', 500: '#ed7c19',
          600: '#cb5b0b', 700: '#a4430d', 800: '#843613',
          900: '#6d2e13', 950: '#3e1407',
        },
      },
      fontSize: {
        xs: ['0.875rem', { lineHeight: '1.4rem' }],
        sm: ['1rem', { lineHeight: '1.5rem' }],
        base: ['1.125rem', { lineHeight: '1.65rem' }],
        lg: ['1.25rem', { lineHeight: '1.75rem' }],
        xl: ['1.5rem', { lineHeight: '2rem' }],
        '2xl': ['1.875rem', { lineHeight: '2.25rem' }],
      },
      fontFamily: {
        sans: ['Segoe UI', 'system-ui', '-apple-system', 'sans-serif'],
      },
    },
  },
};
