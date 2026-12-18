// اختبار المرحلة الثالثة (المواعيد والتذكيرات) على شاشة جوال: لقطات وفحوص آلية.
// التشغيل: npm run build && npm run shots:events
// الوقت مثبّت على الخميس ١٧ ديسمبر ٢٠٢٦م (٨ رجب ١٤٤٨هـ) ٨:٥٠ ص بتوقيت الرياض، ثم يجري طبيعيًا
// ويُقدَّم عند الحاجة لاختبار التذكيرات.
// الفحوص: العرض اليومي والأسبوعي والشهري بالتقويمين، النموذج الكامل والحضور والرابط، التداخل،
// ملف ics، التذكير والتأجيل والإغلاق، الإشعار والتطبيق في الخلفية، بقاء النموذج تحت القفل،
// المحضر والقرارات وتحويلها إلى مهام، الحذف، الوضع الليلي، أندرويد.

const { chromium, devices } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const {
  root,
  URL,
  PIN,
  check,
  startServer,
  watchErrors,
  shot,
  checkCompounds,
  typePin,
  nav,
  openSettings,
  quickAdd,
  onboard,
  contactSheet,
  summary,
} = require('./shots-lib.cjs');

const OUT = path.join(root, 'screenshots', 'phase3');
const START = new Date('2026-12-17T08:50:00+03:00');
const MIN = 60_000;
let current = null;

async function newContext(browser, device) {
  const context = await browser.newContext({ ...devices[device], locale: 'ar-SA', timezoneId: 'Asia/Riyadh' });
  await context.clock.install({ time: START });
  await context.clock.resume();
  // Chromium دون واجهة يرفض إذن الإشعارات دائمًا، فيُحاكى الإذن ويُسجَّل كل إشعار يطلبه التطبيق
  // بعنوانه ونصه وصفحته. وصول الإشعار فعلًا يُجرَّب على الجوال.
  await context.addInitScript(() => {
    window.__notes = [];
    Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'granted' });
    Notification.requestPermission = async () => 'granted';
    ServiceWorkerRegistration.prototype.showNotification = async function (title, opts = {}) {
      window.__notes.push({ title, body: opts.body, tag: opts.tag, route: opts.data?.route });
    };
  });
  return context;
}

const tab = (page, name) => page.getByRole('tab', { name, exact: true });
const periodTitle = (page) => page.locator('.period-title strong');
const evRow = (page, text) => page.locator('.ev-row', { hasText: text });

/** يحاكي مغادرة التطبيق والعودة إليه. */
async function setHidden(page, hidden) {
  await page.evaluate((h) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

async function notifications(page) {
  return page.evaluate(() => window.__notes);
}

async function mainFlow(browser) {
  const dir = path.join(OUT, 'iphone');
  const context = await newContext(browser, 'iPhone 13');
  const page = await context.newPage();
  current = page;
  const errors = watchErrors(page, 'ios');

  await onboard(page, dir, false);
  await page.getByText('برنامج اليوم', { exact: true }).waitFor();
  await page.evaluate(() => navigator.serviceWorker.ready);
  check('لا تذكيرات بعد الإعداد الأول', (await page.locator('.rem-card').count()) === 0 && (await page.getByRole('dialog').count()) === 0);

  // ——— العرض الأسبوعي (الافتراضي) ———
  await nav(page, 'المواعيد');
  await periodTitle(page).waitFor();
  check('الأسبوع بالهجري: من ٤ إلى ١٠ رجب', (await periodTitle(page).textContent()) === 'من ٤ إلى ١٠ رجب ١٤٤٨هـ', await periodTitle(page).textContent());
  check('والميلادي تحته', (await page.locator('.period-title .muted').textContent()) === 'من ١٣ إلى ١٩ ديسمبر ٢٠٢٦م');
  await evRow(page, 'لقاء وفد مكتب جيبوتي').waitFor();
  check('مثالا المواعيد في أسبوعهما', (await evRow(page, 'لجنة متابعة المكاتب').count()) === 1);
  check('الاجتماع الماضي موسوم «انتهى»', (await evRow(page, 'جيبوتي').locator('.pill', { hasText: 'انتهى' }).count()) === 1);
  const heads = await page.locator('.wk-name').allTextContents();
  check('الأسبوع من الأحد إلى السبت، واليوم مميّز', heads[0] === 'الأحد' && heads[4] === 'اليوم' && heads[6] === 'السبت', heads.join('،'));
  await shot(page, dir, '01-week');
  await checkCompounds(page, 'عرض الأسبوع');

  // ——— العرض الشهري ———
  await tab(page, 'شهر').click();
  check('الشهر الهجري: رجب ١٤٤٨هـ', (await periodTitle(page).textContent()) === 'رجب ١٤٤٨هـ');
  check('ويقابله ديسمبر ويناير', (await page.locator('.period-title .muted').textContent()) === 'ديسمبر ٢٠٢٦م – يناير ٢٠٢٧م');
  const todayCell = page.locator('.md.today');
  check('اليوم: ٨ رجب يوافق ١٧ ديسمبر', (await todayCell.locator('.md-1').textContent()) === '٨' && (await todayCell.locator('.md-2').textContent()) === '١٧');
  const hd = page.locator('.month-head span');
  const [sun, sat] = [await hd.first().boundingBox(), await hd.last().boundingBox()];
  check('الأحد في أقصى اليمين والسبت في أقصى اليسار', sun.x > sat.x);
  check('نقطة تحت كل يوم فيه موعد', (await page.locator('.md[aria-label*="موعد واحد"]').count()) === 2);
  await shot(page, dir, '02-month-hijri');
  await page.getByRole('radio', { name: 'ميلادي' }).click();
  check('الشهر الميلادي: ديسمبر ٢٠٢٦م', (await periodTitle(page).textContent()) === 'ديسمبر ٢٠٢٦م');
  check('اليوم ١٧ ويوافق ٨ رجب', (await todayCell.locator('.md-1').textContent()) === '١٧' && (await todayCell.locator('.md-2').textContent()) === '٨');
  await shot(page, dir, '03-month-greg');
  await page.getByRole('button', { name: 'التالي' }).click();
  check('التالي: يناير ٢٠٢٧م', (await periodTitle(page).textContent()) === 'يناير ٢٠٢٧م');
  await page.getByRole('button', { name: 'العودة إلى اليوم' }).click();
  check('العودة إلى اليوم', (await periodTitle(page).textContent()) === 'ديسمبر ٢٠٢٦م');
  await page.getByRole('radio', { name: 'هجري' }).click();
  await page.locator('.md[aria-label^="الجمعة ٩ رجب"]').click();
  await evRow(page, 'لجنة متابعة المكاتب').waitFor();
  check('اختيار يوم في الشهر يعرض مواعيده', true);

  // ——— العرض اليومي ———
  await tab(page, 'يوم').click();
  check('اليوم المختار يبقى عند تبديل العرض', (await periodTitle(page).textContent()) === 'غدًا، الجمعة');
  await shot(page, dir, '04-day');
  await page.getByRole('button', { name: 'السابق' }).click();
  await page.getByText('لا مواعيد في هذا اليوم').waitFor();
  check('اليوم بلا مواعيد', (await periodTitle(page).textContent()) === 'اليوم، الخميس');

  // ——— موعد جديد بكل الحقول ———
  await page.locator('.empty').getByRole('button', { name: 'إضافة موعد' }).click();
  await page.locator('h1', { hasText: 'موعد جديد' }).waitFor();
  check('التاريخ يبدأ باليوم المعروض', (await page.getByRole('radio', { name: 'اليوم', exact: true }).getAttribute('aria-checked')) === 'true');
  check('التذكير الافتراضي نصف ساعة', (await page.getByRole('radio', { name: 'نصف ساعة' }).getAttribute('aria-checked')) === 'true');
  await page.locator('#ev-title').fill('اجتماع مجلس الإدارة');
  await page.locator('input[type=time]').fill('09:30');
  await page.getByPlaceholder('مثل: قاعة الاجتماعات').fill('قاعة المجلس');
  await page.locator('input[type=url]').fill('meet.example.com/board');
  await page.getByRole('button', { name: 'مثال: سالم الباحث' }).click();
  await page.getByLabel('إضافة حاضر').fill('مدير الشؤون المالية،');
  await page.getByLabel('إضافة حاضر').fill('المستشار القانوني');
  check('الفاصلة تضيف الحاضر', (await page.locator('.chips li').count()) === 2);
  await page.getByPlaceholder('بند في كل سطر').fill('اعتماد الميزانية\nخطة الربع الأول');
  await page.getByPlaceholder('مثل: تقرير الربع الثالث').fill('محضر الاجتماع السابق');
  await shot(page, dir, '05-editor', { fullPage: true });
  await page.locator('.hdr-btn', { hasText: 'حفظ' }).click();
  await page.locator('.ev-head h2', { hasText: 'اجتماع مجلس الإدارة' }).waitFor();
  const boardUrl = page.url();
  const chips = await page.locator('.chips li').allTextContents();
  check('الحضور ثلاثة (والمكتوب دون إضافة يُحفظ أيضًا)', chips.length === 3 && chips.includes('المستشار القانوني'), chips.join('، '));
  check('الرابط يُكمَّل بـ https', (await page.locator('a.ev-link').getAttribute('href')) === 'https://meet.example.com/board');
  check('الرابط يفتح خارج التطبيق بأمان', (await page.locator('a.ev-link').getAttribute('rel')) === 'noopener noreferrer');
  const kv = await page.locator('.kv').textContent();
  check('المدة والمكان والتذكير', kv.includes('ساعة') && kv.includes('قاعة المجلس') && kv.includes('قبلها بنصف ساعة'), kv);
  check('وسم «بعد … دقيقة»', /^بعد \S+ دقيقة$/.test(await page.locator('.ev-head .pill.info').textContent()));
  check('الوقت: ٩:٣٠ ص – ١٠:٣٠ ص', (await page.locator('.ev-time-range').textContent()).includes('٩:٣٠ ص – ١٠:٣٠ ص'));
  await shot(page, dir, '06-detail');

  // ——— ملف التقويم ———
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'إضافة إلى تقويم الجوال' }).click()]);
  const ics = fs.readFileSync(await dl.path(), 'utf8');
  check('اسم ملف التقويم بامتداد ics', dl.suggestedFilename() === 'mawid-20261217-0930.ics', dl.suggestedFilename());
  check('ics: العنوان العربي داخل الملف', ics.includes('SUMMARY:اجتماع مجلس الإدارة'));
  check('ics: الوقت بالتوقيت العالمي (٩:٣٠ الرياض = ٦:٣٠)', ics.includes('DTSTART:20261217T063000Z\r\n') && ics.includes('DTEND:20261217T073000Z\r\n'));
  check('ics: التنبيه قبل ٣٠ دقيقة', ics.includes('TRIGGER:-PT30M'));
  check('ics: المكان والرابط', ics.includes('LOCATION:قاعة المجلس') && ics.includes('URL:https://meet.example.com/board'));
  check('ics: لا حضور ولا جدول أعمال', !ics.includes('سالم') && !ics.includes('الميزانية'));

  // ——— التداخل، ومن الإضافة السريعة إلى النموذج الكامل ———
  await quickAdd(page, 'موعد');
  await page.getByPlaceholder('مثل: اجتماع لجنة المشاريع').fill('اتصال مع مكتب مصر');
  await page.locator('.sheet input[type=time]').fill('10:00');
  await page.getByRole('button', { name: 'كل الحقول' }).click();
  await page.locator('h1', { hasText: 'موعد جديد' }).waitFor();
  check('العنوان ينتقل من الإضافة السريعة', (await page.locator('#ev-title').inputValue()) === 'اتصال مع مكتب مصر');
  await page.getByText('يتداخل مع: اجتماع مجلس الإدارة').waitFor();
  check('تنبيه التداخل', true);
  await page.getByRole('radio', { name: '١٥ دقيقة' }).click();
  await shot(page, dir, '07-conflict');
  await page.getByRole('button', { name: 'حفظ الموعد' }).click();
  await page.locator('.ev-head h2', { hasText: 'مكتب مصر' }).waitFor();
  check('التداخل يظهر في صفحة الموعد أيضًا', (await page.locator('.ev-head .note').textContent()).includes('اجتماع مجلس الإدارة'));
  await nav(page, 'المواعيد');
  await evRow(page, 'مكتب مصر').waitFor();
  const dayRows = await page.locator('.ev-row .row-title').allTextContents();
  check('مواعيد اليوم مرتبة بالوقت', dayRows[0] === 'اجتماع مجلس الإدارة' && dayRows[1] === 'اتصال مع مكتب مصر', dayRows.join('، '));

  // ——— التذكير والتطبيق مفتوح ———
  await context.clock.fastForward(10 * MIN);
  await page.locator('.toast', { hasText: 'تذكير: اجتماع مجلس الإدارة' }).waitFor({ timeout: 10_000 });
  check('رسالة تذكير حين يحين وقته والتطبيق مفتوح', true);
  await page.locator('.toast').getByRole('button', { name: 'عرض' }).click();
  await page.getByRole('dialog', { name: 'التذكيرات' }).waitFor();
  const sub = await page.locator('.rem-sub').first().textContent();
  check('سطر التذكير: «يبدأ بعد … ٩:٣٠ ص»', sub.startsWith('يبدأ بعد') && sub.endsWith('٩:٣٠ ص'), sub);
  await shot(page, dir, '08-reminders');
  await page.getByRole('button', { name: 'بعد ١٠ دقائق' }).click();
  await page.locator('.toast', { hasText: 'سأذكّرك بعد ١٠ دقائق' }).waitFor();
  await page.getByRole('dialog', { name: 'التذكيرات' }).waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  check('«لاحقًا» يغلق النافذة ويخفي التذكير', (await page.getByRole('dialog', { name: 'التذكيرات' }).count()) === 0);
  await context.clock.fastForward(10 * MIN + 5000);
  await page.locator('.toast', { hasText: 'تذكير: اجتماع مجلس الإدارة' }).waitFor({ timeout: 10_000 });
  check('يعود التذكير بعد انتهاء «لاحقًا»', true);
  await nav(page, 'اليوم');
  await page.locator('.rem-card').waitFor();
  check('بطاقة «تذكيرات الآن» في شاشة اليوم', (await page.locator('.rem-card .row-title').first().textContent()) === 'اجتماع مجلس الإدارة');
  await page.locator('section[aria-label="برنامج اليوم"] .row', { hasText: 'اتصال مع مكتب مصر' }).waitFor();
  const program = await page.locator('section[aria-label="برنامج اليوم"] .row-title').allTextContents();
  check('برنامج اليوم يعرض المواعيد', program.includes('اجتماع مجلس الإدارة') && program.includes('اتصال مع مكتب مصر'));
  await shot(page, dir, '09-today');
  await page.locator('.rem-card').getByRole('button', { name: 'إغلاق أو تأجيل' }).click();
  await page.getByRole('dialog', { name: 'التذكيرات' }).getByRole('button', { name: 'تم', exact: true }).click();
  await page.locator('.toast', { hasText: 'أُغلق التذكير' }).waitFor();
  await page.locator('.rem-card').waitFor({ state: 'detached' });
  check('«تم» يغلق التذكير', true);
  await page.locator('section[aria-label="برنامج اليوم"] .row', { hasText: 'اجتماع مجلس الإدارة' }).click();
  check('موعد اليوم يفتح صفحته', page.url() === boardUrl);

  // ——— في الخلفية: إشعار، ثم قفل لا يضيّع النموذج، ثم نافذة التذكيرات ———
  await nav(page, 'المواعيد');
  await page.getByRole('button', { name: 'موعد جديد' }).click();
  await page.locator('#ev-title').fill('مسودة لم تُحفظ بعد');
  await setHidden(page, true);
  await context.clock.fastForward(35 * MIN);
  await page.waitForFunction(() => window.__notes.length > 0);
  const ns = await notifications(page);
  const egypt = ns.find((n) => n.body.includes('اتصال مع مكتب مصر'));
  check('إشعار الجوال والتطبيق في الخلفية', !!egypt && egypt.title === 'تذكير بموعد', JSON.stringify(ns));
  check('لمس الإشعار يفتح الموعد', /^events\/[\w-]+$/.test(egypt?.route ?? ''));
  await setHidden(page, false);
  await page.locator('main.lock').waitFor();
  check('القفل بعد الغياب طبقة فوق التطبيق', (await page.locator('.app-host[inert]').count()) === 1);
  await shot(page, dir, '10-locked');
  await typePin(page, PIN);
  await page.locator('main.lock').waitFor({ state: 'detached' });
  check('النموذج المفتوح لم يضع بالقفل', (await page.locator('#ev-title').inputValue()) === 'مسودة لم تُحفظ بعد');
  await page.getByRole('dialog', { name: 'التذكيرات' }).waitFor();
  check('نافذة التذكيرات عند فتح القفل', (await page.locator('.rem-title').first().textContent()) === 'اتصال مع مكتب مصر');
  await shot(page, dir, '11-unlock-reminders');
  await page.getByRole('dialog', { name: 'التذكيرات' }).getByRole('button', { name: 'تم', exact: true }).click();
  await page.getByRole('dialog', { name: 'التذكيرات' }).waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'رجوع' }).click();
  await page.getByRole('button', { name: 'تجاهل', exact: true }).click();
  await periodTitle(page).waitFor();

  // ——— إخفاء التفاصيل في الإشعار ———
  await openSettings(page, 'التذكيرات والإشعارات');
  await page.getByRole('switch', { name: /إخفاء التفاصيل في الإشعار/ }).click();
  await page.getByRole('button', { name: 'إرسال إشعار تجريبي' }).click();
  await page.waitForFunction(() => window.__notes.some((n) => n.tag === 'test'));
  const test = (await notifications(page)).find((n) => n.tag === 'test');
  check('الإشعار بلا تفاصيل عند اختيار ذلك', test.body === 'لديك تذكير. افتح التطبيق لعرضه.' && test.title === 'مساعد المدير العام');
  await shot(page, dir, '12-settings');

  // ——— المحضر والقرارات ———
  await page.goto(boardUrl);
  await page.locator('.ev-head').waitFor();
  await page.getByRole('button', { name: 'كتابة المحضر' }).click();
  await page.getByLabel('نص المحضر').fill('اعتُمدت ميزانية العام القادم بعد مناقشة بنودها.');
  await page.getByRole('button', { name: 'حفظ المحضر' }).click();
  await page.locator('.toast', { hasText: 'حُفظ المحضر' }).waitFor();
  check('المحضر يُحفظ ويُعرض', (await page.locator('.card', { hasText: 'المحضر' }).locator('p.pre').textContent()).includes('اعتُمدت ميزانية'));
  await page.getByLabel('قرار جديد').fill('تشكيل لجنة لمراجعة بنود الميزانية');
  await page.getByRole('button', { name: 'إضافة القرار' }).click();
  await page.locator('.decision', { hasText: 'تشكيل لجنة' }).waitFor();
  check('إضافة قرار', true);

  await nav(page, 'المواعيد');
  await tab(page, 'أسبوع').click();
  await evRow(page, 'جيبوتي').click();
  await page.locator('.ev-head').waitFor();
  await shot(page, dir, '13-past-meeting', { fullPage: true });
  const firstDecision = page.locator('.decision').first();
  await firstDecision.getByRole('button', { name: 'تحويل القرار إلى مهمة' }).click();
  const sheet = page.getByRole('dialog', { name: 'تحويل القرار إلى مهمة' });
  await sheet.waitFor();
  check('عنوان المهمة من نص القرار', (await sheet.locator('input.input').first().inputValue()) === 'إعداد دراسة باحتياجات مكتب جيبوتي من الكوادر');
  await sheet.locator('select').selectOption({ label: 'مثال: سالم الباحث' });
  await sheet.getByRole('radio', { name: 'غدًا' }).click();
  await sheet.getByRole('radio', { name: 'عاجل', exact: true }).click();
  await shot(page, dir, '14-decision-sheet');
  await page.getByRole('button', { name: 'إنشاء المهمة' }).click();
  await page.locator('.toast', { hasText: 'حُوّل القرار إلى مهمة' }).waitFor();
  await firstDecision.getByRole('button', { name: 'فتح المهمة' }).waitFor();
  const foot = await firstDecision.locator('.decision-foot').textContent();
  check('القرار المحوَّل يعرض حالة المهمة ومسؤولها', foot.includes('جديدة') && foot.includes('مثال: سالم الباحث'), foot);
  await shot(page, dir, '15-decisions');
  await firstDecision.getByRole('button', { name: 'فتح المهمة' }).click();
  await page.locator('.task-head:not(.ev-head)').waitFor();
  const taskKv = await page.locator('.kv').textContent();
  check('المهمة: الإجراء من القرار، والمسؤول والأولوية', taskKv.includes('إعداد دراسة باحتياجات') && taskKv.includes('مثال: سالم الباحث'));
  check('المهمة: المصدر قرار اجتماع', taskKv.includes('قرار اجتماع: مثال: لقاء وفد مكتب جيبوتي'));
  check('المهمة عاجلة', (await page.locator('.task-head:not(.ev-head) .pills').textContent()).includes('عاجل'));
  await shot(page, dir, '16-task-from-decision');
  await page.getByRole('button', { name: /^قرار اجتماع:/ }).click();
  await page.locator('.ev-head h2', { hasText: 'جيبوتي' }).waitFor();
  check('المصدر يفتح الاجتماع', true);
  await page.goBack();
  await page.locator('.task-head:not(.ev-head)').waitFor();
  await page.getByRole('button', { name: 'حذف', exact: true }).click();
  await page.getByRole('button', { name: 'حذف نهائيًا' }).click();
  await page.locator('.ev-head h2', { hasText: 'جيبوتي' }).waitFor();
  await page.locator('.decision').first().getByRole('button', { name: 'تحويل القرار إلى مهمة' }).waitFor();
  check('حذف المهمة يعيد القرار قابلًا للتحويل', true);

  // ——— الحذف ———
  await nav(page, 'المواعيد');
  await tab(page, 'يوم').click();
  await page.getByRole('button', { name: 'العودة إلى اليوم' }).click().catch(() => {});
  await evRow(page, 'مكتب مصر').click();
  await page.locator('.ev-head').waitFor();
  await page.getByRole('button', { name: 'حذف', exact: true }).click();
  await page.getByRole('button', { name: 'حذف نهائيًا' }).click();
  await page.locator('.toast', { hasText: 'حُذف الموعد' }).waitFor();
  await periodTitle(page).waitFor();
  check('حذف الموعد', (await evRow(page, 'مكتب مصر').count()) === 0);

  // ——— الوضع الليلي ———
  const dark = path.join(OUT, 'iphone-dark');
  await openSettings(page, 'المظهر والتقويم');
  await page.getByRole('radio', { name: 'ليلي' }).click();
  await nav(page, 'المواعيد');
  await tab(page, 'أسبوع').click();
  await shot(page, dark, '01-week');
  await tab(page, 'شهر').click();
  await shot(page, dark, '02-month');
  await page.goto(boardUrl);
  await page.locator('.ev-head').waitFor();
  await shot(page, dark, '03-detail');
  await page.getByRole('button', { name: 'تعديل الموعد' }).click();
  await page.locator('h1', { hasText: 'تعديل الموعد' }).waitFor();
  await shot(page, dark, '04-editor');
  await page.getByRole('button', { name: 'رجوع' }).click();
  await openSettings(page, 'المظهر والتقويم');
  await page.getByRole('radio', { name: 'نهاري' }).click();

  check('لا أخطاء في الصفحة ولا مخالفات CSP (آيفون)', errors.length === 0, errors.join(' | '));
  await context.close();
}

async function androidFlow(browser) {
  const dir = path.join(OUT, 'android');
  const context = await newContext(browser, 'Pixel 7');
  const page = await context.newPage();
  current = page;
  const errors = watchErrors(page, 'android');
  await onboard(page, dir, false);
  await page.getByText('برنامج اليوم', { exact: true }).waitFor();
  await nav(page, 'المواعيد');
  await evRow(page, 'جيبوتي').waitFor();
  await shot(page, dir, '01-week');
  await tab(page, 'شهر').click();
  await shot(page, dir, '02-month');
  await tab(page, 'أسبوع').click();
  await evRow(page, 'لجنة متابعة المكاتب').click();
  await page.locator('.ev-head').waitFor();
  await shot(page, dir, '03-detail');
  await page.getByRole('button', { name: 'تعديل الموعد' }).click();
  await page.locator('h1', { hasText: 'تعديل الموعد' }).waitFor();
  await shot(page, dir, '04-editor');
  check('لا أخطاء في الصفحة ولا مخالفات CSP (أندرويد)', errors.length === 0, errors.join(' | '));
  await context.close();
}

(async () => {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const server = await startServer();
  const browser = await chromium.launch();
  try {
    await mainFlow(browser);
    await androidFlow(browser);
    await contactSheet(
      browser,
      OUT,
      ['iphone/01-week.png', 'iphone/02-month-hijri.png', 'iphone/03-month-greg.png', 'iphone/04-day.png', 'iphone/06-detail.png', 'iphone/07-conflict.png', 'iphone/08-reminders.png', 'iphone/09-today.png'],
      'overview-1.png',
    );
    await contactSheet(
      browser,
      OUT,
      ['iphone/11-unlock-reminders.png', 'iphone/12-settings.png', 'iphone/14-decision-sheet.png', 'iphone/15-decisions.png', 'iphone/16-task-from-decision.png', 'iphone-dark/01-week.png', 'iphone-dark/02-month.png', 'iphone-dark/03-detail.png'],
      'overview-2.png',
    );
    await contactSheet(
      browser,
      OUT,
      ['android/01-week.png', 'android/02-month.png', 'android/03-detail.png', 'android/04-editor.png'],
      'overview-3.png',
    );
  } catch (e) {
    check('اكتمل السيناريو', false, e.message.split('\n')[0]);
    console.log(e.stack.split('\n').filter((l) => l.includes('shots-events')).join('\n'));
    await current?.screenshot({ path: path.join(OUT, '_fail.png'), fullPage: true }).catch(() => {});
  } finally {
    await browser.close();
    server.kill();
  }
  process.exit(summary() ? 1 : 0);
})();
