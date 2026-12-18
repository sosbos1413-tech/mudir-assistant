// أدوات مشتركة لاختبارات المراحل على شاشة جوال (Playwright).

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const PORT = 4173;
const URL = `http://localhost:${PORT}/mudir-assistant/`;
const PIN = '2468';
const AR = (s) => s.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`);
}

async function startServer() {
  const proc = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'pipe' });
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(URL);
      if (r.ok) return proc;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  proc.kill();
  throw new Error('preview server did not start');
}

function watchErrors(page, tag) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(`${tag} pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`${tag} console: ${m.text()}`);
  });
  return errors;
}

async function shot(page, dir, name, opts = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const { keepToast, ...shotOpts } = opts;
  // انتظار اختفاء الرسالة القصيرة حتى لا تغطي اللقطة (إلا إذا كانت هي المقصودة)
  if (!keepToast) await page.locator('.toast').waitFor({ state: 'detached', timeout: 7000 }).catch(() => {});
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(dir, name + '.png'), ...shotOpts });
  const tag = `${path.basename(dir)}/${name}`;
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(`لا تمرير أفقي: ${tag}`, overflow <= 0, overflow > 0 ? `${overflow}px` : '');
  // شاشات القفل يجب أن تتسع كاملة دون تمرير
  // القفل طبقة ثابتة فوق التطبيق: يُقاس تمريرها هي (والتطبيق تحتها قد يكون طويلًا)
  const lockOverflow = await page.evaluate(() => {
    if (!document.querySelector('main.lock')) return 0;
    const layer = document.querySelector('.lock-layer');
    return layer ? layer.scrollHeight - layer.clientHeight : document.documentElement.scrollHeight - window.innerHeight;
  });
  if (await page.locator('main.lock').count()) {
    check(`شاشة القفل تتسع دون تمرير: ${tag}`, lockOverflow <= 0, lockOverflow > 0 ? `${lockOverflow}px` : '');
  }
}

/** يفحص أن الجزء الأول من كل رقم مركب يظهر يمين الأخير، وأن اللاحقة (هـ/م) يسار الأخير. */
async function checkCompounds(page, label) {
  const items = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('bdi.cmp[data-first]')) {
      const first = el.dataset.first;
      const last = el.dataset.last;
      const tn = el.firstChild;
      if (!first || !last || first === last || !tn || tn.nodeType !== 3) continue;
      const text = tn.textContent;
      const i = text.indexOf(first);
      const j = text.lastIndexOf(last);
      const rect = (a, b) => {
        const r = document.createRange();
        r.setStart(tn, a);
        r.setEnd(tn, b);
        return r.getBoundingClientRect();
      };
      const f = rect(i, i + first.length);
      const l = rect(j, j + last.length);
      const sfxLen = text.length - (j + last.length);
      const s = sfxLen > 0 ? rect(j + last.length, text.length) : null;
      out.push({
        text,
        firstRight: f.left > l.left,
        suffixLeft: s ? s.right <= l.left + 1 : true,
      });
    }
    return out;
  });
  check(`${label}: توجد أرقام مركبة للفحص`, items.length > 0, `${items.length}`);
  for (const it of items) {
    check(`${label}: «${it.text.replace(/\u200f/g, '')}» الأول يمينًا واللاحقة يسارًا`, it.firstRight && it.suffixLeft);
  }
}

async function typePin(page, pin) {
  for (const d of pin) await page.getByRole('button', { name: AR(d), exact: true }).click();
}

async function nav(page, label) {
  await page.locator('.bnav').getByRole('link', { name: label }).click();
}

async function openSettings(page, title) {
  await page.goto(URL + '#/settings');
  await page.getByRole('button', { name: new RegExp('^' + title) }).click();
}

async function quickAdd(page, kind) {
  await page.getByRole('button', { name: 'إضافة سريعة' }).click();
  await page.getByRole('button', { name: kind, exact: true }).click();
}

async function save(page, toastText) {
  await page.locator('.sheet-foot').getByRole('button', { name: 'حفظ' }).click();
  await page.getByText(toastText).waitFor();
}

async function onboard(page, dir, withShots) {
  await page.goto(URL);
  await page.getByRole('button', { name: 'ابدأ' }).waitFor();
  if (withShots) await shot(page, dir, '01-welcome');
  await page.getByRole('button', { name: 'ابدأ' }).click();
  await typePin(page, PIN);
  if (withShots) await shot(page, dir, '02-pin');
  await page.getByRole('button', { name: 'التالي' }).click();
  await typePin(page, PIN);
}

/** لوحة مجمّعة من اللقطات لإرسالها. */
async function contactSheet(browser, OUT, files, name, cols = 4) {
  const imgs = files.map((f) => `data:image/png;base64,${fs.readFileSync(path.join(OUT, f)).toString('base64')}`);
  const page = await browser.newPage({ viewport: { width: cols * 250 + (cols + 1) * 16, height: 600 }, deviceScaleFactor: 2 });
  await page.setContent(`<body style="margin:0;background:#dfe5e2;padding:16px;display:grid;grid-template-columns:repeat(${cols},250px);gap:16px">
    ${imgs.map((src) => `<img src="${src}" style="width:250px;border-radius:18px;box-shadow:0 4px 14px rgb(0 0 0/.18)">`).join('')}
  </body>`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, name), fullPage: true });
  await page.close();
}

function summary() {
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} فحصًا ناجحًا`);
  return failed.length;
}

module.exports = {
  root,
  PORT,
  URL,
  PIN,
  AR,
  results,
  check,
  startServer,
  watchErrors,
  shot,
  checkCompounds,
  typePin,
  nav,
  openSettings,
  quickAdd,
  save,
  onboard,
  contactSheet,
  summary,
};
