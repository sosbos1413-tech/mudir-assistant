// اختبار المرحلة الثانية (المهام) على شاشة جوال: لقطات وفحوص آلية.
// التشغيل: npm run build && npm run shots:tasks
// الفحوص: النموذج الكامل، رقم المعاملة، الخطوات ونسبة الإنجاز، المرفقات وتصغير الصور،
// التأجيل، السجل، البحث والفلترة، السحب باللمس وبالفأرة، التراجع، ربط التوجيهات، الحذف.

const { chromium, devices } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const {
  root,
  URL,
  check,
  startServer,
  watchErrors,
  shot,
  checkCompounds,
  nav,
  openSettings,
  quickAdd,
  save,
  onboard,
  contactSheet,
  summary,
} = require('./shots-lib.cjs');

const OUT = path.join(root, 'screenshots', 'phase2');

/** صورة كبيرة (٣٠٠٠×٢٠٠٠) وملف PDF صغير للإرفاق. */
async function makeFiles(browser) {
  const page = await browser.newPage();
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 3000;
    c.height = 2000;
    const x = c.getContext('2d');
    x.fillStyle = '#f7f4ea';
    x.fillRect(0, 0, 3000, 2000);
    x.fillStyle = '#16201b';
    x.font = 'bold 120px sans-serif';
    x.direction = 'rtl';
    x.textAlign = 'right';
    x.fillText('وكالة الشؤون الخارجية', 2800, 260);
    x.font = '90px sans-serif';
    for (let i = 0; i < 12; i++) x.fillText('سطر من نص الخطاب الرسمي للاختبار ' + (i + 1), 2800, 480 + i * 120);
    for (let i = 0; i < 6000; i++) {
      x.fillStyle = `rgba(0,0,0,${Math.random() * 0.06})`;
      x.fillRect(Math.random() * 3000, Math.random() * 2000, 3, 3);
    }
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.close();
  // تُمرَّر الملفات من الذاكرة: setInputFiles بمسار عربي لا يُطلق حدث change في Playwright
  const png = { name: 'خطاب-المعاملة.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') };
  const pdf = {
    name: 'العقود.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(
      '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
    ),
  };
  return { png, pdf, pngSize: png.buffer.length };
}

/** المرفقات كما حُفظت في قاعدة الجهاز. */
function readAttachments(page) {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('mudir-assistant');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const q = db.transaction('attachments').objectStore('attachments').getAll();
          q.onsuccess = async () => {
            const out = [];
            for (const a of q.result) {
              let dims = null;
              if (a.mime.startsWith('image/')) {
                const b = await createImageBitmap(a.blob);
                dims = [b.width, b.height];
              }
              out.push({ name: a.name, mime: a.mime, size: a.size, dims, owner: a.owner.id });
            }
            db.close();
            resolve(out);
          };
        };
      }),
  );
}

/** يُظهر الصف وسط الشاشة (بعيدًا عن القائمة السفلية) ويُرجع موضعه. */
async function boxOf(loc) {
  await loc.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await loc.page().waitForTimeout(150);
  return loc.boundingBox();
}

/** سحب حقيقي باللمس (أحداث لمس عبر CDP). يُرجع دالة الرفع إن طُلب الإبقاء. */
async function touchSwipe(cdp, box, dx, hold = false) {
  const y = box.y + box.height / 2;
  const x0 = box.x + box.width / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] });
  for (let i = 1; i <= 12; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (dx * i) / 12, y }] });
  }
  const up = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  if (hold) return up;
  await up();
  return null;
}

async function mouseSwipe(page, box, dx) {
  const y = box.y + box.height / 2;
  const x0 = box.x + box.width / 2;
  await page.mouse.move(x0, y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(x0 + (dx * i) / 12, y);
  await page.mouse.up();
}

let current = null; // الصفحة الجارية، للقطة عند الفشل
const rows = (page) => page.locator('.task-row');
const searchBox = (page) => page.getByLabel('بحث في المهام');
const tab = (page, name) => page.getByRole('tab', { name: new RegExp('^' + name) });

async function mainFlow(browser, files) {
  const dir = path.join(OUT, 'iphone');
  const context = await browser.newContext({ ...devices['iPhone 13'], locale: 'ar-SA', timezoneId: 'Asia/Riyadh' });
  const page = await context.newPage();
  const errors = watchErrors(page, 'iphone');
  current = page;
  const cdp = await context.newCDPSession(page);

  await onboard(page, dir, false);
  await page.getByText('برنامج اليوم', { exact: true }).waitFor();

  // ——— القائمة والأمثلة ———
  await nav(page, 'المهام');
  await page.getByText('لا مهام مستحقة اليوم').waitFor();
  check('تبويب «اليوم» هو الافتراضي', (await tab(page, 'اليوم').getAttribute('aria-selected')) === 'true');
  check('تبويب «المتأخر» يعدّ مثال المهمة المتأخرة', (await tab(page, 'المتأخر').textContent()).includes('١'));
  await shot(page, dir, '01-tasks-today');
  await tab(page, 'الكل').click();
  await page.getByText('مثال: اعتماد خطة زيارة مكتب تشاد').waitFor();
  check('مثالان في المهام', (await rows(page).count()) === 2);
  check('المهمة المتأخرة موسومة بالأحمر', (await page.locator('.task-row.overdue').count()) === 1);
  check('حلقة نسبة الإنجاز للمثال ٥٠٪', (await page.locator('.task-row', { hasText: 'ميزانية' }).locator('.ring').textContent()).includes('٥٠٪'));
  await shot(page, dir, '02-tasks-all');
  await checkCompounds(page, 'قائمة المهام');

  // ——— مهمة كاملة الحقول ———
  await page.getByRole('button', { name: 'مهمة جديدة' }).click();
  await page.locator('h1', { hasText: 'مهمة جديدة' }).waitFor();
  await shot(page, dir, '03-editor-empty');
  await page.getByPlaceholder('مثل: الرد على خطاب مكتب مصر').fill('الرد على مكتب جزر القمر بشأن تجديد عقود المعلمين');
  await page.getByPlaceholder('ماذا يجب أن يُعمل بالضبط؟').fill('مراجعة العقود المنتهية، وإعداد خطاب التجديد وعرضه للتوقيع.');
  await page.locator('.txn-input').fill('٤١٢/٧٧/٤٨');
  const preview = page.locator('.field-hint bdi.cmp').first();
  check('معاينة رقم المعاملة: ٤١٢ في اليمين', (await preview.getAttribute('data-first')) === '٤١٢');
  await page.getByRole('group', { name: 'تاريخ المعاملة' }).getByRole('radio', { name: 'اليوم' }).click();
  await page.getByLabel(/^الجهة/).selectOption({ label: 'جزر القمر' });
  await page.getByLabel(/^المسؤول/).selectOption({ label: 'مثال: نورة المنسقة' });
  await page.getByRole('group', { name: 'الموعد النهائي' }).getByRole('radio', { name: 'غدًا' }).click();
  await page.locator('input[type=time]').fill('11:00');
  await page.getByRole('radiogroup', { name: 'التذكير قبل الموعد' }).getByRole('radio', { name: 'يوم', exact: true }).click();
  await page.getByRole('radiogroup', { name: 'الأولوية' }).getByRole('radio', { name: 'عاجل', exact: true }).click();
  for (const s of ['حصر العقود المنتهية', 'إعداد خطاب التجديد', 'عرض الخطاب للتوقيع']) {
    await page.getByLabel('خطوة جديدة').fill(s);
    await page.getByRole('button', { name: 'إضافة الخطوة' }).click();
  }
  await page.locator('input[type=file][multiple]').setInputFiles([files.png, files.pdf]);
  await page.getByText('أُضيفت المرفقات').waitFor({ timeout: 15000 });
  check('المرفقان يظهران قبل الحفظ', (await page.locator('.att').count()) === 2);
  await shot(page, dir, '04-editor-filled', { fullPage: true });
  await page.getByRole('button', { name: 'حفظ المهمة' }).click();
  await page.locator('.task-head h2', { hasText: 'تجديد عقود المعلمين' }).waitFor();
  check('الحفظ ينقل إلى صفحة المهمة', true);

  const atts = await readAttachments(page);
  const img = atts.find((a) => a.mime.startsWith('image/'));
  check(
    'الصورة تُصغَّر على الجهاز (JPEG بأطول ضلع ١٨٠٠)',
    !!img && img.mime === 'image/jpeg' && Math.max(...img.dims) === 1800 && img.size < files.pngSize,
    img ? `${img.dims.join('×')} · ${Math.round(img.size / 1024)}KB من ${Math.round(files.pngSize / 1024)}KB` : 'لا صورة',
  );
  check('ملف PDF يُحفظ كما هو', atts.some((a) => a.mime === 'application/pdf' && a.name === 'العقود.pdf'));

  const kv = await page.locator('.kv-task').textContent();
  check('التفاصيل: الجهة والمسؤول والتذكير', kv.includes('جزر القمر') && kv.includes('مثال: نورة المنسقة') && kv.includes('قبلها بيوم'));
  check('النسبة تبدأ ٠٪ بثلاث خطوات', (await page.locator('.prog-text').textContent()).includes('٠٪'));
  await shot(page, dir, '05-detail');
  await shot(page, dir, '06-detail-full', { fullPage: true });
  await checkCompounds(page, 'صفحة المهمة');

  // ——— الخطوات والسجل ———
  await page.getByRole('checkbox', { name: 'حصر العقود المنتهية' }).click();
  await page.locator('.prog-text', { hasText: '٣٣٪' }).waitFor();
  check('تأشير خطوة: ٣٣٪ والحالة «قيد التنفيذ»', (await page.locator('.task-head .pills').textContent()).includes('قيد التنفيذ'));
  await page.getByLabel('تحديث جديد').fill('اتصلت بمكتب جزر القمر وأكدوا وصول الخطاب');
  await page.getByRole('button', { name: 'إضافة التحديث' }).click();
  await page.locator('.log', { hasText: 'اتصلت بمكتب جزر القمر' }).waitFor();
  check('التحديث اليدوي في السجل', true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, dir, '07-detail-progress');

  // ——— عرض المرفق ———
  await page.locator('.att').first().click();
  await page.locator('.viewer img').waitFor();
  await shot(page, dir, '08-viewer');
  await page.getByRole('button', { name: 'إغلاق', exact: true }).click();

  // ——— التأجيل ———
  await page.locator('.task-head').getByRole('button', { name: 'تأجيل' }).click();
  await page.getByRole('heading', { name: 'تأجيل المهمة' }).waitFor();
  await shot(page, dir, '09-postpone');
  await page.getByRole('button', { name: /^بعد غد/ }).click();
  await page.getByText('أُجّلت إلى بعد غد').waitFor();
  const kv2 = await page.locator('.kv-task').textContent();
  check('التأجيل يحافظ على الوقت ١١:٠٠', kv2.includes('بعد غد') && kv2.includes('١١:٠٠'), kv2.replace(/\s+/g, ' ').slice(0, 160));
  check('التأجيل يُسجَّل بتاريخه', (await page.locator('.log').textContent()).includes('أُجّلت إلى'));

  // ——— التعديل وتغيير الحالة ———
  await page.getByRole('button', { name: 'تعديل المهمة' }).click();
  await page.getByPlaceholder('مثل: الرد على خطاب مكتب مصر').fill('الرد على مكتب جزر القمر بشأن تجديد عقود المعلمين والإداريين');
  await page.getByRole('button', { name: 'حفظ', exact: true }).click();
  await page.getByText('حُفظت التعديلات').waitFor();
  check('التعديل يُسجَّل «عُدّل: العنوان»', (await page.locator('.log').textContent()).includes('عُدّل: العنوان'));
  await page.getByLabel(/^الحالة/).selectOption('waitingParty');
  await page.locator('.task-head .pills', { hasText: 'بانتظار رد جهة' }).waitFor();
  check('تغيير الحالة من صفحة المهمة', true);

  await page.getByRole('button', { name: 'رجوع' }).click();
  await tab(page, 'الكل').waitFor();
  check('الرجوع يعيد القائمة بتبويبها', (await tab(page, 'الكل').getAttribute('aria-selected')) === 'true');

  // ——— البحث ———
  await searchBox(page).fill('٤١٢/٧٧');
  await page.getByText('نتيجة واحدة في كل المهام').waitFor();
  await shot(page, dir, '10-search');
  check('البحث برقم المعاملة بالأرقام الهندية', (await rows(page).count()) === 1);
  await searchBox(page).fill('412-77-48');
  check('البحث برقم المعاملة بفاصل مختلف', (await rows(page).count()) === 1);
  await searchBox(page).fill('خطه زياره');
  await page.locator('.task-row', { hasText: 'خطة زيارة' }).waitFor();
  check('البحث يوحّد التاء المربوطة', (await rows(page).count()) === 1);
  await searchBox(page).fill('نورة');
  await page.locator('.task-row', { hasText: 'تجديد عقود' }).waitFor();
  await page.waitForTimeout(200);
  check('البحث باسم المسؤول', (await rows(page).count()) === 1, (await rows(page).allTextContents()).join(' | '));
  await searchBox(page).fill('عبارة غير موجودة');
  await page.getByText('لا نتائج').waitFor();
  check('لا نتائج لعبارة غير موجودة', true);
  await page.getByRole('button', { name: 'مسح البحث' }).click();

  // ——— الفلترة ———
  const applyFilter = async (index, label) => {
    await page.getByRole('button', { name: /^(فلترة|الفلاتر)/ }).click();
    await page.getByRole('heading', { name: 'فلترة المهام' }).waitFor();
    if (index === 'prio') await page.locator('.sheet').getByRole('radio', { name: label, exact: true }).click();
    else await page.locator('.sheet select').nth(index).selectOption({ label });
  };
  await applyFilter(0, 'جزر القمر');
  await shot(page, dir, '11-filter');
  await page.getByRole('button', { name: 'عرض النتائج' }).click();
  await page.locator('.filter-line').waitFor();
  check('الفلترة بالجهة', (await rows(page).count()) === 1);
  await shot(page, dir, '12-filtered');
  await page.locator('.filter-line').getByRole('button', { name: 'مسح' }).click();
  await applyFilter(1, 'أنا (المدير)');
  await page.getByRole('button', { name: 'عرض النتائج' }).click();
  await page.locator('.filter-line').waitFor();
  check('الفلترة بالمسؤول (أنا)', (await rows(page).count()) === 1 && (await rows(page).first().textContent()).includes('خطة زيارة'));
  await page.locator('.filter-line').getByRole('button', { name: 'مسح' }).click();
  await applyFilter('prio', 'عاجل');
  await page.getByRole('button', { name: 'عرض النتائج' }).click();
  await page.locator('.filter-line').waitFor();
  check('الفلترة بالأولوية (عاجل)', (await rows(page).count()) === 2);
  await page.locator('.filter-line').getByRole('button', { name: 'مسح' }).click();
  check('مسح الفلاتر', (await rows(page).count()) === 3);

  // ——— السحب ———
  const contracts = page.locator('.swipe', { hasText: 'تجديد عقود' });
  const upRight = await touchSwipe(cdp, await boxOf(contracts), 170, true);
  await shot(page, dir, '13-swipe-right');
  await upRight();
  await page.getByRole('heading', { name: 'تأجيل المهمة' }).waitFor();
  check('السحب باللمس لليمين يفتح التأجيل', true);
  check('السحب لا يفتح صفحة المهمة', (await page.locator('.task-head').count()) === 0);
  await page.getByRole('button', { name: 'إغلاق', exact: true }).click();

  // سحب رأسي: لا إنجاز ولا تأجيل
  const vbox = await boxOf(contracts);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: vbox.x + 200, y: vbox.y + 30 }] });
  for (let i = 1; i <= 8; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: vbox.x + 205, y: vbox.y + 30 - i * 20 }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(400);
  check(
    'السحب الرأسي لا يُنجز ولا يؤجل',
    (await page.locator('.sheet').count()) === 0 && (await rows(page).count()) === 3 && (await page.locator('.toast').count()) === 0,
  );

  await tab(page, 'المتأخر').click();
  const visit = page.locator('.swipe', { hasText: 'خطة زيارة' });
  const upLeft = await touchSwipe(cdp, await boxOf(visit), -200, true);
  await shot(page, dir, '14-swipe-left');
  await upLeft();
  await page.getByText('أُنجزت المهمة').waitFor();
  await page.getByText('لا مهام متأخرة').waitFor();
  check('السحب باللمس لليسار يُنجز المهمة', true);
  await shot(page, dir, '15-done-undo', { keepToast: true });
  await page.getByRole('button', { name: 'تراجع' }).click();
  await page.getByText('أُعيدت المهمة كما كانت').waitFor();
  await visit.waitFor();
  check('«تراجع» يعيد المهمة متأخرة كما كانت', (await rows(page).count()) === 1);
  await mouseSwipe(page, await boxOf(visit), -220);
  await page.getByText('لا مهام متأخرة').waitFor();
  check('السحب بالفأرة لليسار يُنجز المهمة أيضًا', true);

  await tab(page, 'الكل').click();
  await page.getByRole('button', { name: /^عرض المنجزة والملغاة/ }).click();
  await page.locator('.task-row.closed').first().waitFor();
  check('المنجزة تظهر عند طلبها بنسبة ١٠٠٪', (await page.locator('.task-row.closed .ring').first().textContent()).includes('١٠٠٪'));
  await page.getByRole('button', { name: 'إخفاء المنجزة والملغاة' }).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await shot(page, dir, '16-all-with-closed');

  // ——— من الإضافة السريعة إلى النموذج الكامل ———
  await quickAdd(page, 'مهمة');
  await page.getByPlaceholder('ماذا يجب أن يُعمل؟').fill('تجهيز عرض اجتماع مجلس الإدارة');
  await page.getByRole('radio', { name: 'عاجل جدًا' }).click();
  await shot(page, dir, '17-quickadd-task');
  await page.getByRole('button', { name: 'كل الحقول' }).click();
  await page.locator('h1', { hasText: 'مهمة جديدة' }).waitFor();
  const carried =
    (await page.getByPlaceholder('مثل: الرد على خطاب مكتب مصر').inputValue()) === 'تجهيز عرض اجتماع مجلس الإدارة' &&
    (await page.getByRole('radiogroup', { name: 'الأولوية' }).getByRole('radio', { name: 'عاجل جدًا' }).getAttribute('aria-checked')) === 'true';
  check('«كل الحقول» تنقل العنوان والأولوية إلى النموذج الكامل', carried);
  await page.getByPlaceholder('ماذا يجب أن يُعمل بالضبط؟').fill('ملخص الإنجازات والمتأخرات');
  await page.getByRole('button', { name: 'رجوع' }).click();
  await page.getByRole('heading', { name: 'تجاهل التعديلات؟' }).waitFor();
  check('الخروج بتعديلات غير محفوظة يسأل أولًا', true);
  await page.getByRole('button', { name: 'متابعة التعديل' }).click();
  await page.getByRole('button', { name: 'حفظ المهمة' }).click();
  await page.locator('.task-head h2', { hasText: 'تجهيز عرض اجتماع' }).waitFor();
  check('حفظ المهمة المنقولة من الإضافة السريعة', true);

  // ——— التوجيه ومهمته ———
  await page.getByRole('button', { name: 'إضافة سريعة' }).click();
  check('الإضافة السريعة تبدأ من اختيار النوع بعد «كل الحقول»', await page.getByRole('button', { name: 'توجيه لموظف', exact: true }).isVisible());
  await page.getByRole('button', { name: 'إغلاق', exact: true }).click();
  await quickAdd(page, 'توجيه لموظف');
  await page.locator('.sheet select').selectOption({ label: 'مثال: سالم الباحث' });
  await page.locator('.sheet textarea').fill('إعداد تقرير عن المعاملات المتأخرة لدى مكتب الصومال');
  await save(page, 'حُفظ التوجيه وأُسند إلى الموظف');
  await page.goto(URL + '#/directives');
  await page.getByRole('button', { name: /^إعداد تقرير عن المعاملات/ }).click();
  await page.getByText('توجيه من المدير').waitFor();
  await shot(page, dir, '18-directive-task');
  await page.locator('.task-head').getByRole('button', { name: 'تم الإنجاز' }).click();
  await page.locator('.toast', { hasText: 'أُنجزت المهمة' }).waitFor();
  await page.goto(URL + '#/directives');
  await page.locator('.pill', { hasText: 'نُفّذ' }).waitFor();
  check('إنجاز مهمة التوجيه يجعل التوجيه «نُفّذ»', true);

  // ——— شاشة اليوم تفتح المهمة ———
  await quickAdd(page, 'مهمة');
  await page.getByPlaceholder('ماذا يجب أن يُعمل؟').fill('توقيع خطابات البريد الصادر');
  await page.getByRole('radio', { name: 'اليوم', exact: true }).click();
  await page.locator('input[type=time]').fill('23:30');
  await save(page, 'حُفظت المهمة');
  await page.goto(URL + '#/today');
  await page.getByRole('button', { name: /توقيع خطابات البريد الصادر/ }).waitFor();
  await shot(page, dir, '19-today');
  await page.getByRole('button', { name: /توقيع خطابات البريد الصادر/ }).click();
  await page.locator('.task-head h2', { hasText: 'توقيع خطابات' }).waitFor();
  check('المهمة في برنامج اليوم تفتح صفحتها', true);

  // ——— الوضع الليلي ———
  const dark = path.join(OUT, 'iphone-dark');
  await openSettings(page, 'المظهر والتقويم');
  await page.getByRole('radio', { name: 'ليلي' }).click();
  await nav(page, 'المهام');
  await tab(page, 'الكل').click();
  await page.locator('.task-row').first().waitFor();
  await shot(page, dark, '01-tasks');
  await page.locator('.task-row', { hasText: 'تجديد عقود' }).click();
  await page.locator('.task-head').waitFor();
  await shot(page, dark, '02-detail');
  await page.getByRole('button', { name: 'تعديل المهمة' }).click();
  await page.locator('h1', { hasText: 'تعديل المهمة' }).waitFor();
  await shot(page, dark, '03-editor');
  await page.getByRole('button', { name: 'رجوع' }).click();
  await page.locator('.task-head').waitFor();
  await page.locator('.task-head').getByRole('button', { name: 'تأجيل' }).click();
  await shot(page, dark, '04-postpone');
  await page.getByRole('button', { name: 'إغلاق', exact: true }).click();
  await openSettings(page, 'المظهر والتقويم');
  await page.getByRole('radio', { name: 'نهاري' }).click();

  // ——— الحذف يحذف المرفقات ———
  await nav(page, 'المهام');
  await page.locator('.task-row', { hasText: 'تجديد عقود' }).click();
  await page.locator('.task-head').waitFor();
  await page.getByRole('button', { name: 'حذف', exact: true }).click();
  await page.getByRole('button', { name: 'حذف نهائيًا' }).click();
  await page.getByText('حُذفت المهمة').waitFor();
  await tab(page, 'الكل').waitFor();
  const left = await readAttachments(page);
  check('حذف المهمة يحذف مرفقاتها', left.length === 0, `${left.length}`);
  check('المهمة المحذوفة لم تعد في القائمة', (await page.locator('.task-row', { hasText: 'تجديد عقود' }).count()) === 0);

  check('لا أخطاء في الصفحة ولا مخالفات CSP (آيفون)', errors.length === 0, errors.join(' | '));
  await context.close();
}

async function androidFlow(browser) {
  const dir = path.join(OUT, 'android');
  const context = await browser.newContext({ ...devices['Pixel 7'], locale: 'ar-SA', timezoneId: 'Asia/Riyadh' });
  const page = await context.newPage();
  const errors = watchErrors(page, 'android');
  current = page;
  await onboard(page, dir, false);
  await page.getByText('برنامج اليوم', { exact: true }).waitFor();
  await nav(page, 'المهام');
  await tab(page, 'الكل').click();
  await page.locator('.task-row').first().waitFor();
  await shot(page, dir, '01-tasks');
  await page.locator('.task-row', { hasText: 'ميزانية' }).click();
  await page.locator('.task-head').waitFor();
  await shot(page, dir, '02-detail');
  await checkCompounds(page, 'أندرويد: صفحة المهمة');
  await page.getByRole('button', { name: 'تعديل المهمة' }).click();
  await page.locator('h1', { hasText: 'تعديل المهمة' }).waitFor();
  await shot(page, dir, '03-editor');
  check('لا أخطاء في الصفحة ولا مخالفات CSP (أندرويد)', errors.length === 0, errors.join(' | '));
  await context.close();
}

(async () => {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const server = await startServer();
  const browser = await chromium.launch();
  try {
    const files = await makeFiles(browser);
    await mainFlow(browser, files);
    await androidFlow(browser);
    await contactSheet(
      browser,
      OUT,
      ['iphone/02-tasks-all.png', 'iphone/14-swipe-left.png', 'iphone/13-swipe-right.png', 'iphone/15-done-undo.png', 'iphone/10-search.png', 'iphone/12-filtered.png', 'iphone/11-filter.png', 'iphone/09-postpone.png'],
      'overview-1.png',
    );
    await contactSheet(
      browser,
      OUT,
      ['iphone/03-editor-empty.png', 'iphone/05-detail.png', 'iphone/07-detail-progress.png', 'iphone/08-viewer.png', 'iphone/17-quickadd-task.png', 'iphone/18-directive-task.png', 'iphone/19-today.png', 'iphone/01-tasks-today.png'],
      'overview-2.png',
    );
    await contactSheet(
      browser,
      OUT,
      ['iphone-dark/01-tasks.png', 'iphone-dark/02-detail.png', 'iphone-dark/03-editor.png', 'iphone-dark/04-postpone.png', 'android/01-tasks.png', 'android/02-detail.png', 'android/03-editor.png', 'iphone/16-all-with-closed.png'],
      'overview-3.png',
    );
  } catch (e) {
    check('اكتمل السيناريو', false, e.message.split('\n')[0]);
    console.log(e.stack.split('\n').filter((l) => l.includes('shots-tasks')).join('\n'));
    await current?.screenshot({ path: path.join(OUT, '_fail.png'), fullPage: true }).catch(() => {});
  } finally {
    await browser.close();
    server.kill();
  }
  process.exit(summary() ? 1 : 0);
})();
