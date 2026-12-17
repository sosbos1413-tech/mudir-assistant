// يولّد أيقونات التطبيق بخط Tajawal عبر متصفح Playwright المثبت.
// التشغيل: npm run icons

const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'public', 'icons');
const font = fs
  .readFileSync(path.join(root, 'node_modules/@fontsource/tajawal/files/tajawal-arabic-800-normal.woff2'))
  .toString('base64');

// size: المقاس، pad: نسبة الهامش (الأيقونة القابلة للقص تحتاج منطقة آمنة)، radius: تدوير الحواف
const ICONS = [
  { name: 'icon-512.png', size: 512, pad: 0, radius: 0.22 },
  { name: 'icon-192.png', size: 192, pad: 0, radius: 0.22 },
  { name: 'icon-maskable-512.png', size: 512, pad: 0.1, radius: 0 },
  { name: 'apple-touch-icon.png', size: 180, pad: 0, radius: 0 },
  { name: 'favicon-32.png', size: 32, pad: 0, radius: 0.2 },
];

function html({ size, pad, radius }) {
  const glyph = size * (pad ? 0.5 : 0.62);
  return `<!doctype html><html><head><style>
    @font-face { font-family: T; src: url(data:font/woff2;base64,${font}) format('woff2'); }
    html, body { margin: 0; background: transparent; }
    .i { width: ${size}px; height: ${size}px; border-radius: ${radius * size}px; background: #0b5d3b;
         display: grid; place-items: center; overflow: hidden; position: relative; }
    .i::after { content: ''; position: absolute; inset: ${size * (pad ? 0.2 : 0.1)}px; border-radius: ${size * 0.16}px;
         border: ${Math.max(1, size * 0.012)}px solid rgb(255 255 255 / 18%); }
    .g { font-family: T; font-weight: 800; color: #fff; font-size: ${glyph}px; line-height: 1;
         transform: translate(${size * 0.02}px, ${size * -0.04}px); }
  </style></head><body><div class="i"><span class="g">م</span></div></body></html>`;
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const icon of ICONS) {
    await page.setViewportSize({ width: icon.size, height: icon.size });
    await page.setContent(html(icon));
    await page.evaluate(() => document.fonts.ready);
    await page.locator('.i').screenshot({ path: path.join(out, icon.name), omitBackground: icon.radius > 0 });
    console.log('✓', icon.name);
  }
  await browser.close();
})();
