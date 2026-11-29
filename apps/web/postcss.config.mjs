/**
 * Tailwind 4 runs as one PostCSS plugin. `autoprefixer` is gone: v4 prefixes
 * what needs prefixing itself.
 */
export default {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};
