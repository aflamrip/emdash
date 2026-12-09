# التثبيت في موقع EmDash (Cloudflare)

> الإضافة Native: تُحمَّل داخل عملية الموقع وتُعامل كشيفرة موثوقة. ضعها داخل المستودع (لا خارجه) كي ينجح Cloudflare Builds.

1. انسخ المجلد إلى `plugins/movies-tv-manager` في مستودع الموقع.
2. `pnpm-workspace.yaml`: أضف في أعلى الملف مع الإبقاء على الإعدادات الحالية:
   ```yaml
   packages:
     - plugins/*
   ```
3. `package.json` للموقع:
   ```json
   "dependencies": {
     "@ma3ak/movies-tv-manager": "workspace:*",
     "@cloudflare/kumo": "2.19.0"
   },
   "scripts": {
     "predev": "pnpm --filter @ma3ak/movies-tv-manager build",
     "prebuild": "pnpm --filter @ma3ak/movies-tv-manager build"
   }
   ```
   **Kumo يجب أن يطابق نسخة لوحة الإدارة تمامًا.** تحقق: `pnpm why @cloudflare/kumo` أو
   `npm view @emdash-cms/admin@<نسختك> dependencies.@cloudflare/kumo`. إن اختلف فعدّل الرقم في الإضافة وفي الموقع.
4. `astro.config.mjs`:
   ```js
   import { moviesTvManagerPlugin } from "@ma3ak/movies-tv-manager";
   // ...
   emdash({ /* ... */ plugins: [moviesTvManagerPlugin()] })
   ```
   (ضعها بجانب الإضافات الأخرى إن وُجدت؛ استخدم `schema: "legacy"` إن كانت قاعدة البيانات بالأسماء القديمة.)
5. `pnpm install` ثم **ارفع `pnpm-lock.yaml`** (Cloudflare يستخدم `--frozen-lockfile`).
6. `pnpm dev` ← افتح `/_emdash/admin`: ستجد مجموعة «إدارة المحتوى» بصفحتين، ولوحة «المواسم والحلقات» في محرر أي مسلسل.

## عند تفعيل JSON-LD من الإضافة (خطوة إلزامية لتجنب التكرار)
احذف كتلة JSON-LD اليدوية (`<script type="application/ld+json" set:html=...>` وثوابتها) من:
`src/pages/movies/[slug].astro`, `src/pages/tv/[slug]/index.astro`, `src/pages/tv/[slug]/season-[season]/index.astro`,
`src/pages/tv/[slug]/season-[season]/episode-[episode].astro`, `src/pages/people/[slug].astro` (أبقِ BreadcrumbList).
وأضف في صفحة الموسم لـ `<CimaLayout>` الخاصية `content={{ collection: "seasons", id: seasonEntry.data.id, slug: seasonEntry.id }}`
(الـ hook يعمل فقط للصفحات التي تمرّر `content`). **عدّل ثم اختبر على staging قبل الإنتاج.**

## قائمة تحقق بعد التشغيل
- [ ] «عرض المصدر» لصفحة فيلم: سكربت JSON-LD **واحد** من نوع Movie (لا BlogPosting ولا نسخة يدوية).
- [ ] المخرج والممثلون يظهرون في JSON-LD. إن غابوا فـ `ctx.content.get` في نسختك لا يُرجع `references`؛ أبلغني لأضيف مسار بديل.
- [ ] روابط المواسم/الحلقات في JSON-LD تطابق مسارات الموقع الفعلية.
- [ ] الاستيراد: عمل فيلم وعمل مسلسل؛ البوستر في مكتبة الوسائط؛ المخرج/الطاقم مرتبطون؛ التصنيفات مربوطة.
- [ ] إدارة المسلسلات: إضافة موسم، 3 حلقات CSV، تحديث رابط، نشر المسودات.

## الصفحات الجديدة بعد التثبيت (مجموعة «إدارة المحتوى»)
`استيراد من ElCinema` (الأول) · `المسلسلات والمواسم والحلقات` · `فحص هيكل المسلسلات`
ولوحة «المواسم والحلقات» داخل محرر أي مسلسل.

## إلغاء الفحص قبل النشر إن لم تحتجه
```js
moviesTvManagerPlugin({ validatePublish: false })   // أو { requireVideo: false } لإبقاء الفحص دون اشتراط الفيديو
```
