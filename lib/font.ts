import localFont from 'next/font/local';

// Figtree (variable, latin subset; SIL OFL — see brand/figtree-OFL.txt). Bundled
// with the repo instead of fetched from Google Fonts, so a build needs no
// network access and always ships the same font file.
export const figtree = localFont({
  src: '../brand/figtree-latin-wght-normal.woff2',
  weight: '300 900',
  style: 'normal',
  display: 'swap',
  variable: '--font-figtree',
});
