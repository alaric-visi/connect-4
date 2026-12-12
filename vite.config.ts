import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';

/**
 * The production page's Content Security Policy: only its own files. Style
 * attributes are allowed because the layout sets some inline. Added at build
 * time only, since the dev server injects inline scripts of its own.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "worker-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

function contentSecurityPolicy(): Plugin {
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY },
        injectTo: 'head-prepend',
      },
    ],
  };
}

export default defineConfig({
  // Relative paths: the built folder works at a domain's root or in any subfolder.
  base: './',
  plugins: [contentSecurityPolicy()],
  build: {
    target: 'es2022',
    sourcemap: true,
    // Three.js is most of the 3D machine's chunk, which loads after the page
    // paints: about 590 KB minified, 150 KB gzipped.
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      // The game, and the Phase 2 design review page.
      input: { main: 'index.html', design: 'design.html' },
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    restoreMocks: true,
    // Vitest blanks CSS imports by default; the tokens test reads tokens.css.
    css: { include: [/tokens\.css/] },
  },
});
