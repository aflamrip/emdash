# دمج إضافة movies-tv-manager (مُنفَّذ)

## ما تغيّر في المشروع
| الملف | التعديل |
|---|---|
| `plugins/movies-tv-manager/` | الإضافة (Native) داخل المستودع كي ينجح Cloudflare Builds |
| `pnpm-workspace.yaml` | `packages: [plugins/*]` (إعدادات الأمان كما هي) |
| `package.json` | تبعية `@ma3ak/movies-tv-manager: workspace:*` و`@cloudflare/kumo: 2.19.0` (مطابق لنسخة لوحة EmDash 1.6.0)، وسكربتات `predev/prebuild/predeploy` تبني الإضافة قبل الموقع، و`test:plugin` |
| `astro.config.mjs` | `plugins: [moviesTvManagerPlugin()]` داخل `emdash({...})` |
| صفحات الفيلم والمسلسل والموسم والحلقة | حُذف JSON-LD اليدوي (الإضافة تصدره عبر `page:metadata`)؛ أُضيف `content` لصفحة الموسم |

`Breadcrumbs.astro` يبقى يصدر BreadcrumbList (الإضافة لا تغطيه).

## قبل أول تشغيل (إلزامي)
```bash
pnpm install          # يولّد importer الإضافة في pnpm-lock.yaml — ارفع الملف المحدَّث
pnpm test:plugin      # اختبارات الإضافة (تشمل محلّل ElCinema بعد تثبيت node-html-parser)
pnpm typecheck
pnpm dev
```
> `pnpm-lock.yaml` لم يُحدَّث (لا شبكة هنا): الإضافة وتبعياتها (`node-html-parser`, `tsdown`…) تحتاج تحليلًا من السجل. بدون تحديثه سيفشل `--frozen-lockfile` في Cloudflare Builds.

## تحقق بعد التشغيل
1. `/_emdash/admin`: مجموعة «إدارة المحتوى» فيها 3 صفحات (الاستيراد أولًا)، ولوحة «المواسم والحلقات» في محرر أي مسلسل.
2. «عرض المصدر» لصفحة فيلم: **JSON-LD واحد** من نوع Movie. إن غاب المخرج/الممثلون فإن `ctx.content.get` في نسختك لا يُرجع المراجع (أبلغني).
3. جرّب الاستيراد بالأعمال الأربعة، ثم أنشئ موسمًا وحلقات، ثم شغّل `/integrity`.
4. جرّب نشر حلقة بلا فيديو: يجب أن يُرفض بالرسالة العربية.

## للتراجع
احذف `plugins: [...]` من `astro.config.mjs`، وأعد كتل JSON-LD اليدوية من الإصدار السابق (v9).
