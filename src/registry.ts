export type Category = 'Images' | 'PDF' | 'Developer' | 'Text' | 'Security' | 'Utilities';

/** A tool module renders into `root`. It may receive files dropped on the home page. */
export type ToolModule = { default: (root: HTMLElement, files?: File[]) => void | (() => void) };

export interface Tool {
  id: string;
  name: string;
  desc: string;
  cat: Category;
  icon: string;
  keywords: string;
  /** File types this tool can open directly (used to route files dropped on the home page). */
  accepts?: string;
  load: () => Promise<ToolModule>;
}

export const CATEGORIES: Category[] = ['Images', 'PDF', 'Developer', 'Text', 'Security', 'Utilities'];

export const TOOLS: Tool[] = [
  {
    id: 'compress-image', name: 'Compress image', cat: 'Images', icon: 'image',
    desc: 'Shrink JPG, PNG and WebP files in bulk. Convert format and cap the size as you go.',
    keywords: 'compress optimize reduce convert png jpg jpeg webp avif batch shrink',
    accepts: 'image/*', load: () => import('./tools/compress-image'),
  },
  {
    id: 'resize-image', name: 'Resize image', cat: 'Images', icon: 'resize',
    desc: 'Set exact pixel dimensions or a percentage, with the aspect ratio locked.',
    keywords: 'resize scale dimensions width height pixels crop',
    accepts: 'image/*', load: () => import('./tools/resize-image'),
  },
  {
    id: 'remove-metadata', name: 'Remove photo metadata', cat: 'Images', icon: 'eraser',
    desc: 'See and strip EXIF data like GPS location, camera and date before you share.',
    keywords: 'exif gps location metadata privacy strip remove clean photo',
    accepts: 'image/jpeg,image/png,image/webp', load: () => import('./tools/remove-metadata'),
  },
  {
    id: 'crop-image', name: 'Crop image', cat: 'Images', icon: 'crop',
    desc: 'Drag to crop, or snap to 1:1, 4:5, 16:9 and other common ratios.',
    keywords: 'crop trim cut image photo aspect ratio square',
    accepts: 'image/*', load: () => import('./tools/crop-image'),
  },
  {
    id: 'heic-to-jpg', name: 'HEIC to JPG', cat: 'Images', icon: 'photo',
    desc: 'Turn iPhone HEIC photos into JPG or PNG that open anywhere.',
    keywords: 'heic heif iphone apple photo convert jpg jpeg png',
    accepts: '.heic,.heif,image/heic,image/heif', load: () => import('./tools/heic-to-jpg'),
  },
  {
    id: 'merge-pdf', name: 'Merge PDF', cat: 'PDF', icon: 'merge',
    desc: 'Combine several PDFs into one. Drag to set the order.',
    keywords: 'merge combine join pdf documents',
    accepts: 'application/pdf,.pdf', load: () => import('./tools/merge-pdf'),
  },
  {
    id: 'split-pdf', name: 'Split PDF', cat: 'PDF', icon: 'scissors',
    desc: 'Pull out page ranges, or split every page into its own file.',
    keywords: 'split extract pages pdf separate range delete',
    accepts: 'application/pdf,.pdf', load: () => import('./tools/split-pdf'),
  },
  {
    id: 'images-to-pdf', name: 'Images to PDF', cat: 'PDF', icon: 'filepdf',
    desc: 'Turn photos and scans into a single PDF, one image per page.',
    keywords: 'jpg png image photo scan to pdf convert',
    accepts: 'image/jpeg,image/png,image/webp', load: () => import('./tools/images-to-pdf'),
  },
  {
    id: 'pdf-to-images', name: 'PDF to images', cat: 'PDF', icon: 'pdfimg',
    desc: 'Save every page, or just the ones you pick, as JPG or PNG.',
    keywords: 'pdf to jpg png image convert pages export',
    accepts: 'application/pdf,.pdf', load: () => import('./tools/pdf-to-images'),
  },
  {
    id: 'compress-pdf', name: 'Compress PDF', cat: 'PDF', icon: 'shrink',
    desc: 'Make large, scanned or image-heavy PDFs much smaller.',
    keywords: 'compress pdf reduce size shrink smaller email scan',
    accepts: 'application/pdf,.pdf', load: () => import('./tools/compress-pdf'),
  },
  {
    id: 'organize-pdf', name: 'Organize PDF', cat: 'PDF', icon: 'pages',
    desc: 'Rotate, reorder and delete pages, with a preview of each one.',
    keywords: 'organize rotate reorder delete remove pages pdf arrange sort',
    accepts: 'application/pdf,.pdf', load: () => import('./tools/organize-pdf'),
  },
  {
    id: 'sign-pdf', name: 'Sign PDF', cat: 'PDF', icon: 'pen',
    desc: 'Draw or type your signature and place it anywhere on the page.',
    keywords: 'sign signature pdf esign fill initials',
    accepts: 'application/pdf,.pdf', load: () => import('./tools/sign-pdf'),
  },
  {
    id: 'json', name: 'JSON formatter', cat: 'Developer', icon: 'braces',
    desc: 'Validate, pretty-print, minify and sort keys, with exact error positions.',
    keywords: 'json format beautify pretty validate minify lint sort',
    accepts: 'application/json,.json', load: () => import('./tools/json'),
  },
  {
    id: 'encode', name: 'Encode / decode', cat: 'Developer', icon: 'code',
    desc: 'Base64, URL and HTML entity encoding in both directions.',
    keywords: 'base64 url html encode decode escape unescape entities percent',
    load: () => import('./tools/encode'),
  },
  {
    id: 'hash', name: 'Hash generator', cat: 'Developer', icon: 'hash',
    desc: 'SHA-1, SHA-256, SHA-384 and SHA-512 for text or files. Verify checksums.',
    keywords: 'hash sha sha256 sha1 sha512 checksum digest file verify',
    accepts: '*', load: () => import('./tools/hash'),
  },
  {
    id: 'jwt', name: 'JWT decoder', cat: 'Developer', icon: 'key',
    desc: 'Read the header and claims of a JSON Web Token and check its expiry.',
    keywords: 'jwt token decode inspect claims bearer auth',
    load: () => import('./tools/jwt'),
  },
  {
    id: 'uuid', name: 'UUID generator', cat: 'Developer', icon: 'fingerprint',
    desc: 'Random v4 or time-ordered v7 UUIDs, one or a thousand at a time.',
    keywords: 'uuid guid v4 v7 id generate random',
    load: () => import('./tools/uuid'),
  },
  {
    id: 'timestamp', name: 'Timestamp converter', cat: 'Developer', icon: 'clock',
    desc: 'Convert Unix seconds or milliseconds to dates and back, in any timezone.',
    keywords: 'unix epoch timestamp date time convert iso utc',
    load: () => import('./tools/timestamp'),
  },
  {
    id: 'diff', name: 'Diff checker', cat: 'Developer', icon: 'diff',
    desc: 'Compare two blocks of text and see every added and removed line.',
    keywords: 'diff compare text difference changes',
    load: () => import('./tools/diff'),
  },
  {
    id: 'csv-json', name: 'CSV ↔ JSON', cat: 'Developer', icon: 'table',
    desc: 'Convert spreadsheets to JSON and back, with a table preview.',
    keywords: 'csv json convert spreadsheet excel table tsv',
    accepts: 'text/csv,.csv,.tsv,application/json,.json', load: () => import('./tools/csv-json'),
  },
  {
    id: 'regex', name: 'Regex tester', cat: 'Developer', icon: 'regex',
    desc: 'Live matches, capture groups and replace, with a pattern cheat sheet.',
    keywords: 'regex regexp regular expression test match replace pattern',
    load: () => import('./tools/regex'),
  },
  {
    id: 'word-counter', name: 'Word counter', cat: 'Text', icon: 'text',
    desc: 'Words, characters, sentences, paragraphs and reading time as you type.',
    keywords: 'word count character counter letters reading time',
    accepts: 'text/plain,.txt,.md', load: () => import('./tools/word-counter'),
  },
  {
    id: 'case', name: 'Case converter', cat: 'Text', icon: 'case',
    desc: 'camelCase, snake_case, kebab-case, Title Case, slugs and more.',
    keywords: 'case camel snake kebab pascal title upper lower slug convert',
    load: () => import('./tools/case'),
  },
  {
    id: 'markdown', name: 'Markdown preview', cat: 'Text', icon: 'markdown',
    desc: 'Write Markdown and see it rendered as you type. Export to HTML.',
    keywords: 'markdown md preview render html editor readme',
    accepts: '.md,.markdown,text/markdown', load: () => import('./tools/markdown'),
  },
  {
    id: 'password', name: 'Password generator', cat: 'Security', icon: 'lock',
    desc: 'Strong random passwords and passphrases with a strength estimate.',
    keywords: 'password passphrase generate random secure strong',
    load: () => import('./tools/password'),
  },
  {
    id: 'qr', name: 'QR code generator', cat: 'Utilities', icon: 'qr',
    desc: 'Links, text, Wi-Fi logins and contacts as a QR code. PNG or SVG.',
    keywords: 'qr code generate wifi link barcode svg png',
    load: () => import('./tools/qr'),
  },
  {
    id: 'color', name: 'Color converter', cat: 'Utilities', icon: 'palette',
    desc: 'HEX, RGB, HSL and OKLCH, plus a WCAG contrast check.',
    keywords: 'color colour hex rgb hsl oklch contrast wcag picker convert',
    load: () => import('./tools/color'),
  },
];

export const byId = (id: string) => TOOLS.find((t) => t.id === id);
