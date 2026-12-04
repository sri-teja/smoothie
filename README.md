# Smoothie

Everyday file, PDF and developer tools that run entirely in your browser. Nothing is uploaded, there are no accounts, and it works offline.

**Live:** https://sri-teja.github.io/smoothie/

## Tools

| Category | Tools |
| --- | --- |
| Images | Compress image (batch, convert, cap width), Resize image, Crop image, HEIC to JPG, Remove photo metadata |
| PDF | Merge PDF, Split PDF, Compress PDF, Organize PDF (rotate, reorder, delete), Sign PDF, PDF to images, Images to PDF |
| Developer | JSON formatter, CSV ↔ JSON, Regex tester, Encode / decode (Base64, URL, HTML), Hash generator, JWT decoder, UUID generator, Timestamp converter, Diff checker |
| Text | Markdown preview, Word counter, Case converter |
| Security | Password generator |
| Utilities | QR code generator, Color converter |

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
```

Production build (static files in `dist/`, host anywhere or serve locally):

```bash
npm run build
npm run preview
```

## How privacy is enforced

- Every tool uses browser APIs only (Canvas, Web Crypto, File API) plus bundled open-source libraries (`pdf-lib`, `pdfjs-dist`, `heic2any`, `marked`, `dompurify`, `papaparse`, `qrcode`, `diff`). No CDN, no fonts from Google, no analytics.
- Deploys to GitHub Pages on every push to `main` (`.github/workflows/pages.yml`).
- The production build injects a Content-Security-Policy with `connect-src 'none'`, so the page cannot make any network request even by accident.
- A service worker caches the app after first load, so it keeps working offline and can be installed as an app.

## Adding a tool

1. Create `src/tools/<id>.ts` exporting `default (root: HTMLElement, files?: File[]) => void | cleanup`.
2. Add an entry to `TOOLS` in `src/registry.ts`. Set `accepts` if it opens files, so files dropped on the home page get routed to it.

## License

MIT
