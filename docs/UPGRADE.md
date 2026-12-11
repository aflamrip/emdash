# ترقية المشروع والتبعيات (وفق الوثائق الرسمية)

> لا شبكة npm في بيئة التعديل، لذلك لم تُغيَّر النسخ في `package.json` ولا `pnpm-lock.yaml`
> (تعديل أحدهما دون الآخر يكسر `pnpm install --frozen-lockfile` في Cloudflare Builds).
> الأوامر أدناه تُنفَّذ عندك وتُحدّث الاثنين معًا.

## ما تقوله الوثائق الرسمية عن العلاقة بين emdash و astro
- EmDash **لا** تسحب Astro ولا تثبّته: تعلنه كـ peer (`astro >= 6`)، وتقول وثائق "Update EmDash":
  «An error names an Astro API or an @astrojs/* package: EmDash requires Astro 6 or later.
  Astro's upgrade guide explains how to update astro and its official integrations together.»
  لذلك الترقيتان خطوتان منفصلتان تُنفَّذان معًا بيد صاحب الموقع.
- `emdash` و`@emdash-cms/cloudflare` يُصدَران معًا بالرقم نفسه، و`@emdash-cms/cloudflare` يشترط نفس نسخة
  `emdash` تمامًا (وإلا ERESOLVE في npm وتحذير peer في pnpm).

## الوضع الحالي (من pnpm-lock.yaml)
| الحزمة | المثبّت | الأحدث المعروف |
|---|---|---|
| emdash / @emdash-cms/cloudflare | 1.5.0 / 1.5.0 | 1.5.0 (npm منذ 11 نوفمبر 2026) — **محدّث** |
| astro | 7.4.9 | **7.4.13** (18 نوفمبر 2026) |
| @astrojs/cloudflare, @astrojs/react | 14.4.6 / 7.1.8 | تُرقّى بأداة Astro |
| tailwindcss, @tailwindcss/vite, @videojs/html, react, zod, wrangler, workers-types, @astrojs/check | انظر الملف | لم يُتحقق منها (تحقق بـ `pnpm outdated`) |

## الخطوات
```bash
node -v                                   # Astro 7.4 يتطلب Node 22.22+ (أضفتُ engines و .node-version)

# 1) EmDash — الأداة الرسمية (تعدّل كل حزم emdash و @emdash-cms/* معًا وتنشئ .emdash/UPGRADE.md)
npx upgrade-emdash@latest --dry-run       # عاين الخطة أولًا
npx upgrade-emdash@latest

# 2) Astro وتكاملاتها الرسمية معًا (الأداة الرسمية من Astro)
npx @astrojs/upgrade

# 3) بقية التبعيات
pnpm outdated
pnpm up --latest tailwindcss @tailwindcss/vite @videojs/html zod astro-flyweb \
  wrangler @cloudflare/workers-types @astrojs/check
pnpm up --latest react react-dom          # معًا (مثبّتان بالنسخة نفسها)

# 4) تحقق
pnpm install
pnpm typecheck && pnpm build
npx emdash seed seed/seed.json --validate
pnpm dev                                   # افتح /_emdash/admin ثم الموقع
```
ثم راجع `.emdash/UPGRADE.md` ونفّذ ما فيه (وجود migrations جديدة يستلزم نسخة احتياطية قبل النشر)،
وارفع `package.json` و`pnpm-lock.yaml` معًا.

## ملاحظات
- **فترة التبريد:** `pnpm-workspace.yaml` يضع `minimumReleaseAge: 1440` (24 ساعة) ويستثني emdash و@emdash-cms/*
  و@astrojs/* لكن لا يستثني `astro` نفسه؛ إن رُفض إصدار عمره أقل من يوم أعد المحاولة لاحقًا.
- **الأداة لا تعدّل ملفات موقعك** (القوالب، `astro.config.mjs`...). بحسب الوثائق: تُنجز ذلك من قائمة `.emdash/UPGRADE.md`.
- **EmDash 1.5** أضافت التحرير التعاوني (اختياري: يحتاج `coEditing: true` وربط Durable Object في wrangler)؛ غير مفعّل عندك.
- **Astro 7.4:** `--timings` وخدمتا صور منفصلتان وتحذيرات استشارية للخطوط. `notFound()` يخص entrypoint مخصصًا فقط
  (مشروعك يستخدم معالج EmDash الجاهز في `src/worker.ts`).
- لا ترفع `compatibility_date` في `wrangler.jsonc` مع الترقية؛ افعلها منفصلة بعد الاختبار.
