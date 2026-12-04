import { defineConfig } from 'vite';

// In production builds, a strict Content-Security-Policy blocks every network
// request the page could make (fetch, XHR, WebSocket, beacons, remote images).
// That is the guarantee: files you open here physically cannot be uploaded.
const CSP = [
  "default-src 'self'",
  "connect-src 'none'",
  "img-src 'self' blob: data:",
  "media-src 'self' blob: data:",
  "font-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  // 'wasm-unsafe-eval' only lets bundled WebAssembly (the HEIC decoder) compile. It does not allow JS eval.
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

export default defineConfig({
  plugins: [
    {
      name: 'offline-csp',
      apply: 'build',
      transformIndexHtml: (html) =>
        html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
    },
  ],
  // Relative asset paths, so the build works at any URL (GitHub Pages project sites, a subfolder, or locally).
  base: './',
  // Big decoders (pdf.js worker, HEIC) are lazy-loaded only on the tools that need them.
  build: { target: 'es2022', chunkSizeWarningLimit: 3500 },
});
