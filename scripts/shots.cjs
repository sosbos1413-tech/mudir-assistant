// اختبار المرحلة على شاشة جوال: لقطات لكل شاشة، وفحوص آلية.
// التشغيل: npm run build && npm run shots
// الفحوص: لا أخطاء في الصفحة ولا مخالفات CSP، لا تمرير أفقي، الأرقام المركبة
// (اليوم في اليمين و«هـ» في اليسار)، القفل بالرمز والبصمة، النسخ الاحتياطي، العمل دون إنترنت.

const { chromium, devices } = require('playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const PORT = 4173;
const URL = `http://localhost:${PORT}/mudir-assistant/`;
const OUT = path.join(root, 'screenshots', 'phase1');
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
  // انتظار اختفاء الرسالة القصيرة حتى لا تغطي اللقطة
  await page.locator('.toast').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(dir, name + '.png'), ...opts });
  const tag = `${path.basename(dir)}/${name}`;
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(`لا تمرير أفقي: ${tag}`, overflow <= 0, overflow > 0 ? `${overflow}px` : '');
  // شاشات القفل يجب أن تتسع كاملة دون تمرير
  const lockOverflow = await page.evaluate(() =>
    document.querySelector('main.lock') ? document.documentElement.scrollHeight - window.innerHeight : 0,
  );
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

async function mainFlow(browser) {
  const dir = path.join(OUT, 'iphone');
  const context = await browser.newContext({ ...devices['iPhone 13'], locale: 'ar-SA', timezoneId: 'Asia/Riyadh' });
  const page = await context.newPage();
  const errors = watchErrors(page, 'iphone');

  // بصمة افتراضية لاختبار WebAuthn
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });

  await onboard(page, dir, true);
  await page.getByRole('heading', { name: 'الفتح بالبصمة أو الوجه؟' }).waitFor();
  await shot(page, dir, '03-bio');
  await page.getByRole('button', { name: 'تفعيل' }).click();
  await page.getByText('برنامج اليوم', { exact: true }).waitFor();
  check('الإعداد الأول وتفعيل البصمة', true);
  await shot(page, dir, '04-today-empty');

  // ——— الإضافة السريعة ———
  await page.getByRole('button', { name: 'إضافة سريعة' }).click();
  await shot(page, dir, '05-quickadd');
  await page.getByRole('button', { name: 'مهمة', exact: true }).click();
  await page.getByPlaceholder('ماذا يجب أن يُعمل؟').fill('مراجعة خطاب مكتب السودان بشأن المنح الدراسية');
  await page.getByRole('radio', { name: 'تاريخ آخر' }).click();
  await page.getByRole('textbox', { name: 'اليوم' }).fill('26');
  await page.getByRole('textbox', { name: 'الشهر' }).fill('7');
  await page.getByRole('textbox', { name: 'السنة' }).fill('1448');
  await page.getByRole('radio', { name: 'عاجل', exact: true }).click();
  await page.getByText('يوافق').waitFor();
  const hint = await page.getByText('يوافق').textContent();
  check('إدخال تاريخ هجري ٢٦/٧/١٤٤٨ يُحوَّل إلى ميلادي', /يناير ٢٠٢٧/.test(hint), hint);
  await shot(page, dir, '06-task-form');
  await save(page, 'حُفظت المهمة');

  await quickAdd(page, 'مهمة');
  await page.getByPlaceholder('ماذا يجب أن يُعمل؟').fill('اعتماد محضر لجنة المشتريات');
  await page.getByRole('radio', { name: 'اليوم', exact: true }).click();
  await page.locator('input[type=time]').fill('13:30');
  await page.getByRole('radio', { name: 'عاجل جدًا' }).click();
  await save(page, 'حُفظت المهمة');

  await quickAdd(page, 'موعد');
  await page.getByPlaceholder('مثل: اجتماع لجنة المشاريع').fill('اجتماع لجنة المشاريع');
  await page.locator('input[type=time]').fill('10:00');
  await save(page, 'حُفظ الموعد');

  await quickAdd(page, 'موعد');
  await page.getByPlaceholder('مثل: اجتماع لجنة المشاريع').fill('زيارة وفد مكتب تشاد');
  await page.getByRole('radio', { name: 'تاريخ آخر' }).click();
  await page.getByRole('radio', { name: 'ميلادي' }).click();
  await page.getByRole('textbox', { name: 'اليوم' }).fill('5');
  await page.getByRole('textbox', { name: 'الشهر' }).fill('1');
  await page.getByRole('textbox', { name: 'السنة' }).fill('2027');
  await page.locator('input[type=time]').fill('09:00');
  await save(page, 'حُفظ الموعد');

  await quickAdd(page, 'ملاحظة');
  await page.locator('.sheet textarea').fill('الاتصال بسعادة الوكيل بخصوص ميزانية الربع القادم');
  await save(page, 'حُفظت الملاحظة');

  await quickAdd(page, 'توجيه لموظف');
  await page.locator('.sheet select').selectOption({ label: 'مثال: سالم الباحث' });
  await page.locator('.sheet textarea').fill('إعداد تقرير عن المعاملات المتأخرة لدى مكتب الصومال');
  await page.getByRole('radio', { name: 'غدًا' }).click();
  await shot(page, dir, '07-directive-form');
  await save(page, 'حُفظ التوجيه وأُسند إلى الموظف');

  await page.goto(URL + '#/today');
  await page.getByText('اعتماد محضر لجنة المشتريات').waitFor();
  check('شاشة اليوم تعرض الموعد والمهمة المستحقة اليوم', (await page.getByText('اجتماع لجنة المشاريع').count()) > 0);
  await shot(page, dir, '08-today');

  await nav(page, 'المهام');
  await page.getByText('مراجعة خطاب مكتب السودان').waitFor();
  await shot(page, dir, '09-tasks');
  await checkCompounds(page, 'المهام');

  await nav(page, 'المواعيد');
  await page.getByText('زيارة وفد مكتب تشاد').waitFor();
  await shot(page, dir, '10-events');
  await checkCompounds(page, 'المواعيد');

  await nav(page, 'الموظفون');
  await shot(page, dir, '11-staff');

  await nav(page, 'المزيد');
  await shot(page, dir, '12-more');
  await page.getByRole('button', { name: /^التوجيهات/ }).click();
  await shot(page, dir, '13-directives');
  await page.getByRole('button', { name: 'رجوع' }).click();
  await page.getByRole('button', { name: /^ملاحظات سريعة/ }).click();
  await shot(page, dir, '14-notes');
  await page.getByRole('button', { name: 'رجوع' }).click();
  await page.getByRole('button', { name: /^الإعدادات/ }).click();
  await shot(page, dir, '15-settings');

  // ——— الإعدادات ———
  await page.getByRole('button', { name: /^الجهات والمكاتب/ }).click();
  await page.getByText('جزر القمر').waitFor();
  check('الجهات التسع الافتراضية', (await page.locator('.list .row').count()) === 9);
  await page.getByRole('button', { name: 'رفع تشاد' }).click();
  await page.waitForTimeout(200);
  const first = await page.locator('.list .row-title').first().textContent();
  check('ترتيب الجهات بالأسهم', first === 'تشاد', first);
  await shot(page, dir, '16-offices');

  await openSettings(page, 'الموظفون');
  await page.getByRole('button', { name: 'إضافة موظف' }).click();
  await page.locator('.sheet input').first().fill('خالد العتيبي');
  await page.locator('.sheet input').nth(1).fill('مدير مكتب');
  await page.locator('.sheet input').nth(2).fill('٠٥٥١٢٣٤٥٦٧');
  await shot(page, dir, '17-staff-sheet');
  await page.locator('.sheet-foot').getByRole('button', { name: 'حفظ' }).click();
  await page.getByText('خالد العتيبي').waitFor();
  await shot(page, dir, '18-staff-settings');

  await openSettings(page, 'التذكيرات والإشعارات');
  await shot(page, dir, '19-reminders');

  await openSettings(page, 'القفل');
  await shot(page, dir, '20-lock-settings');

  await openSettings(page, 'المظهر والتقويم');
  await shot(page, dir, '21-appearance');
  await checkCompounds(page, 'المظهر');

  await openSettings(page, 'بيانات الأمثلة');
  await shot(page, dir, '22-demo');

  await openSettings(page, 'حول التطبيق');
  await shot(page, dir, '23-about');

  // ——— النسخ الاحتياطي: تصدير مشفّر ثم استيراد ———
  await openSettings(page, 'النسخ الاحتياطي');
  await shot(page, dir, '24-backup');
  await page.getByLabel('كلمة مرور النسخة').fill('Secret-2026');
  await page.getByLabel('تأكيد كلمة المرور').fill('Secret-2026');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'حفظ الملف' }).click(),
  ]);
  const backupPath = path.join(OUT, 'test-backup.json');
  await download.saveAs(backupPath);
  const backupText = fs.readFileSync(backupPath, 'utf8');
  const env = JSON.parse(backupText);
  check('النسخة الاحتياطية مشفّرة ولا تكشف المحتوى', env.encrypted === true && !backupText.includes('مكتب السودان'));
  check('اسم ملف النسخة', /^mudir-backup-\d{4}-\d{2}-\d{2}\.json$/.test(download.suggestedFilename()), download.suggestedFilename());
  await page.getByText('آخر نسخة').waitFor();
  await page.locator('#import-file').setInputFiles(backupPath);
  await page.getByLabel('كلمة مرور الملف').fill('wrong-pass');
  await page.getByRole('button', { name: 'فتح النسخة' }).click();
  await page.getByText('كلمة المرور غير صحيحة').waitFor();
  check('كلمة مرور خاطئة تُرفض', true);
  await page.getByLabel('كلمة مرور الملف').fill('Secret-2026');
  await page.getByRole('button', { name: 'فتح النسخة' }).click();
  await page.getByRole('button', { name: 'دمج' }).waitFor();
  await shot(page, dir, '25-import-preview', { fullPage: true });
  await page.getByRole('button', { name: 'دمج' }).click();
  await page.getByText('دُمجت النسخة مع بياناتك').waitFor();
  check('استيراد النسخة بالدمج', true);
  fs.rmSync(backupPath);

  // ——— البصمة: إعادة التحميل تفتح بالبصمة تلقائيًا ———
  await page.goto(URL + '#/more');
  await page.reload();
  await page.getByRole('heading', { name: 'المزيد' }).waitFor({ timeout: 8000 });
  check('الفتح بالبصمة (مصادقة افتراضية) بعد إعادة التحميل', true);

  // ——— الرمز: إيقاف البصمة ثم القفل اليدوي ———
  await openSettings(page, 'القفل');
  await page.getByRole('switch', { name: /الفتح بالبصمة/ }).click();
  await page.getByText('أُوقف الفتح بالبصمة').waitFor();
  await page.getByRole('button', { name: 'قفل التطبيق الآن' }).click();
  await page.getByText('أدخل رمز الدخول').waitFor();
  await typePin(page, '1111');
  await page.getByText('رمز غير صحيح').waitFor();
  check('رمز خاطئ يُرفض', true);
  await shot(page, dir, '26-lock-wrong');
  await typePin(page, PIN);
  await page.getByRole('heading', { name: 'القفل' }).waitFor();
  check('الرمز الصحيح يفتح', true);

  // ——— الوضع الليلي ———
  const dark = path.join(OUT, 'iphone-dark');
  await openSettings(page, 'المظهر والتقويم');
  await page.getByRole('radio', { name: 'ليلي' }).click();
  await shot(page, dark, '01-appearance');
  await page.goto(URL + '#/today');
  await page.getByText('برنامج اليوم', { exact: true }).waitFor();
  await shot(page, dark, '02-today');
  await page.getByRole('button', { name: 'إضافة سريعة' }).click();
  await page.getByRole('button', { name: 'مهمة', exact: true }).click();
  await shot(page, dark, '03-quickadd-task');
  await page.getByRole('button', { name: 'إغلاق' }).click();
  await nav(page, 'المهام');
  await shot(page, dark, '04-tasks');
  await page.goto(URL + '#/more');
  await page.getByRole('button', { name: 'قفل التطبيق الآن' }).click();
  await shot(page, dark, '05-lock');
  await typePin(page, PIN);
  await page.getByRole('heading', { name: 'المزيد' }).waitFor();

  // ——— دون إنترنت ———
  const controlled = await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    return !!navigator.serviceWorker.controller;
  });
  if (!controlled) await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 10000 });
  await context.setOffline(true);
  await page.reload();
  await page.getByText('أدخل رمز الدخول').waitFor({ timeout: 10000 });
  await typePin(page, PIN);
  await page.getByRole('heading', { name: 'المزيد' }).waitFor();
  const fontOk = await page.evaluate(() => document.fonts.check('16px Tajawal', 'مساعد'));
  check('يعمل دون إنترنت (مع الخط) بعد قطع الاتصال', fontOk);
  await context.setOffline(false);

  check('لا أخطاء في الصفحة ولا مخالفات CSP (آيفون)', errors.length === 0, errors.join(' | '));
  await context.close();
}

async function androidFlow(browser) {
  const dir = path.join(OUT, 'android');
  const context = await browser.newContext({ ...devices['Pixel 7'], locale: 'ar-SA', timezoneId: 'Asia/Riyadh' });
  const page = await context.newPage();
  const errors = watchErrors(page, 'android');
  await onboard(page, dir, false);
  await page.getByText('برنامج اليوم', { exact: true }).waitFor();
  check('أندرويد: الإعداد الأول دون بصمة متاحة', true);
  await shot(page, dir, '01-today');
  await page.getByRole('button', { name: 'إضافة سريعة' }).click();
  await shot(page, dir, '02-quickadd');
  await page.getByRole('button', { name: 'موعد', exact: true }).click();
  await shot(page, dir, '03-event-form');
  await page.getByRole('button', { name: 'إغلاق' }).click();
  await nav(page, 'المزيد');
  await shot(page, dir, '04-more');
  await openSettings(page, 'القفل');
  await shot(page, dir, '05-lock-settings');
  check('لا أخطاء في الصفحة ولا مخالفات CSP (أندرويد)', errors.length === 0, errors.join(' | '));
  await context.close();
}

/** إثبات بصري للأرقام المركبة: تاريخ هجري وميلادي ورقم معاملة بأحجام كبيرة. */
async function bidiProof(browser) {
  const page = await browser.newPage({ viewport: { width: 420, height: 300 }, deviceScaleFactor: 2 });
  await page.goto(URL);
  const RLM = '\u200f';
  await page.evaluate((RLM) => {
    document.body.innerHTML = `
      <div style="padding:20px;font-size:26px;display:grid;gap:14px;background:#fff;color:#16201b">
        <div>التاريخ: <bdi dir="rtl" class="cmp" data-first="٢٦" data-last="١٤٤٨">٢٦${RLM}/٦${RLM}/١٤٤٨هـ</bdi></div>
        <div>الموافق: <bdi dir="rtl" class="cmp" data-first="١٧" data-last="٢٠٢٦">١٧${RLM}/١٢${RLM}/٢٠٢٦م</bdi></div>
        <div>رقم المعاملة: <bdi dir="rtl" class="cmp" data-first="٣٠٨" data-last="٤٨">٣٠٨${RLM}/٤٥٥${RLM}/٤٨</bdi></div>
      </div>`;
  }, RLM);
  await page.evaluate(() => document.fonts.ready);
  await checkCompounds(page, 'إثبات بصري');
  await page.screenshot({ path: path.join(OUT, 'bidi-proof.png') });
  await page.close();
}

/** لوحة مجمّعة من اللقطات لإرسالها. */
async function contactSheet(browser, files, name, cols = 4) {
  const imgs = files.map((f) => `data:image/png;base64,${fs.readFileSync(path.join(OUT, f)).toString('base64')}`);
  const page = await browser.newPage({ viewport: { width: cols * 250 + (cols + 1) * 16, height: 600 }, deviceScaleFactor: 2 });
  await page.setContent(`<body style="margin:0;background:#dfe5e2;padding:16px;display:grid;grid-template-columns:repeat(${cols},250px);gap:16px">
    ${imgs.map((src) => `<img src="${src}" style="width:250px;border-radius:18px;box-shadow:0 4px 14px rgb(0 0 0/.18)">`).join('')}
  </body>`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, name), fullPage: true });
  await page.close();
}

(async () => {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const server = await startServer();
  const browser = await chromium.launch();
  try {
    await mainFlow(browser);
    await androidFlow(browser);
    await bidiProof(browser);
    await contactSheet(
      browser,
      ['iphone/01-welcome.png', 'iphone/02-pin.png', 'iphone/08-today.png', 'iphone/05-quickadd.png', 'iphone/06-task-form.png', 'iphone/09-tasks.png', 'iphone/10-events.png', 'iphone/26-lock-wrong.png'],
      'overview-1.png',
    );
    await contactSheet(
      browser,
      ['iphone/12-more.png', 'iphone/15-settings.png', 'iphone/16-offices.png', 'iphone/24-backup.png', 'iphone-dark/02-today.png', 'iphone-dark/03-quickadd-task.png', 'iphone-dark/04-tasks.png', 'android/02-quickadd.png'],
      'overview-2.png',
    );
    await contactSheet(
      browser,
      ['iphone/11-staff.png', 'iphone/13-directives.png', 'iphone/14-notes.png', 'iphone/17-staff-sheet.png', 'iphone/19-reminders.png', 'iphone/20-lock-settings.png', 'iphone/22-demo.png', 'iphone/23-about.png'],
      'overview-3.png',
    );
  } catch (e) {
    check('اكتمل السيناريو', false, e.message.split('\n')[0]);
  } finally {
    await browser.close();
    server.kill();
  }
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} فحصًا ناجحًا`);
  process.exit(failed.length ? 1 : 0);
})();
