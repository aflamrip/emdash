# ملخص التعديلات (الخطوات 1–5)

لم يُشغَّل `astro build` في بيئة التعديل (لا شبكة). بعد فك الضغط شغّل:
`pnpm install && pnpm build` وراجع الأخطاء إن وُجدت، ثم `pnpm dev` وافحص الصفحات.

## 1 — أساسيات
- الخط: `subsets: ["arabic","latin"]` + `<Font>` في CimaLayout/Base.
- 404 حقيقي بـ `Astro.rewrite("/404")`؛ مواسم/حلقات غير موجودة لم تعد تعرض محتوى موسم/حلقة أخرى.
- robots.txt الثابت نُقل إلى `docs/` (EmDash تخدم robots/sitemap)؛ النص المصحح في `docs/robots-settings.txt`.

## 2 — تنظيف
- حذف: partytown, @tanstack/*, drizzle-*, `src/db`, ومكونات Svelte المكررة (8 ملفات).
- أُبقي react/@astrojs/react/react-dom لأن حزم EmDash (admin) تعتمد عليها كـ peer.
- حذف كل البيانات الوهمية: صور Unsplash، فيديو BigBuckBunny، ترجمة تجريبية، seed.json في الصفحات، جلب 100 شخص/فيلم.
- `atoms/Poster.astro`: يستخدم EmDash `<Image>` للصور الحقيقية، وصورة محلية بديلة عند الغياب.
- `lib/media.ts`: دوال مشتركة.
- الصفحة الرئيسية: أول 6 تصنيفات فقط، وحلقات بدون مسلسل مطابق تُتجاهل.
- `sitemap-video.xml`: فيديوهات حقيقية فقط، بدون مدد مخترعة، بتوازي في الاستعلامات.

## 3 — Minimal JS
- تبويبات المواسم: CSS فقط (`organisms/SeasonsList.astro`) بدل جزيرة Svelte `client:load`.
- المشغّل: facade — صورة + زر، وVideo.js يُحمَّل عند الضغط فقط (`client:visible`).
- بطاقة واحدة = رابط واحد (stretched link).
- QuickSearch مرة واحدة بدل مرتين؛ إزالة backdrop-blur و transition-all.

## 4 — التصميم
- Tailwind v4: رموز الألوان في `@theme static` → `bg-brand`, `text-muted`, `border-border`… (432 استبدالاً لـ `bg-[var(--color-…)]`).
- ألوان المنصة: brand الفاتح `#0369a1` (تباين AA).
- MD3: surface-container، elevation (`shadow-md3-1..3`)، shape scale، state layers (`.state-layer`).
- Full-width: `--frame-width: 100%` وإخفاء الخطوط الجانبية.
- Skeleton: shimmer بـ `transform` فقط ويحترم `prefers-reduced-motion`.
- RTL: خصائص منطقية (`ps/pe/end`).
- Atomic: PostCard/Byline/Pagination → molecules، وطبقة `templates/MediaListingTemplate`.
- Base.astro أصبح غلافًا حول CimaLayout: shell واحد (RTL + Cairo + SEO واحد).

## 5 — SEO
- CimaLayout: لا وسوم مكررة؛ canonical/robots/og:image تمر عبر `createPublicPageContext`.
- الأفلام/المسلسلات: `getSeoMeta()` (وصف/صورة/canonical/noindex من لوحة EmDash).
- JSON-LD: `datePublished`، بدون `embedUrl`، و`VideoObject` فقط مع فيديو وصورة حقيقيين.
- H1 = اسم العمل؛ عنوان `<title>` طويل منفصل.
- `Astro.cache` في صفحات القوائم والتفاصيل.

## 6 — المتبقي (الآن منفَّذ)
- ترقيم الصفحات: `/movies` و`/tv` بـ cursor (48 عملاً/صفحة، روابط `?cursor=`، canonical لكل صفحة)؛ صفحات genre/category بـ `?page=N` (`lib/paginate.ts`)؛ 404 للصفحات خارج النطاق وللتصنيف غير الموجود.
- `Pagination.astro` أُعيد بناؤه: عربي، RTL، Tailwind، روابط عادية.
- `MediaListingTemplate` يخدم الآن: /movies, /tv, movies/genre, tv/genre, genre/[genre], category/[category], search (robots=noindex عبره).
- البحث: كانت الحلقات والأشخاص تُربط خطأً كـ `/tv/<slug>`؛ الآن الأعمال فقط بطاقات، والفنانون روابط `/people/…`.
- cron: `*/5 * * * *` في wrangler.jsonc و`generalCron` في worker.ts (يجب أن يتطابقا).
- كاش HTML: `routeRules` في astro.config.mjs (cacheCloudflare) بوسوم = أسماء المجموعات، فيُبطَل تلقائيًا عند النشر.
- `src/middleware.ts`: CSP وHSTS وCOOP وغيرها للاستجابات المُولَّدة من الـ Worker (ملف `_headers` لا يُطبَّق عليها).

## 7 — الصفحة الرئيسية
- أقسام التصنيفات حُذفت؛ تبقى: أحدث الأفلام، أحدث المسلسلات، أحدث الحلقات (3 استعلامات فقط).
- الحلقات تُربط بمسلسلها عبر اصطلاح الـ slug `{series}-season-{n}-episode-{m}` (`parseEpisodeSlug`)، والحلقة بلا مسلسل مطابق تُتجاهل (لا ملصق/رابط خاطئ). نفس الإصلاح في `rss.xml`.

## 8 — seed/seed.json (وفق وثائق EmDash: Seed Files + Relations)
- `version` أصبحت `"1"` (نص) كما تشترط الوثائق.
- حقول reference تربط بالعلاقة عبر `validation.relation` فقط (حُذف `targetCollection`/`relationSide` المكرران).
- الروابط تُعلن من الطرف **الأب** فقط: حُذف `seasons.tv` و`episodes.seasons` من البيانات.
- ترتيب `content`: people ← episodes ← seasons ← tv ← movies (الأبناء قبل الآباء لأن `$ref` يُحلّ فقط لما أُنشئ قبله) — يزيل تحذيرات "did not resolve".
- تصنيف `genre` واحد مشترك (أفلام + مسلسلات) بدل `genre` + `movie_genre` + `tv_genre` المكررة؛ أُضيف `sci-fi`. الكود يرجع للتصنيفات القديمة تلقائيًا (`lib/taxonomy.ts`) فتعمل قواعد البيانات القائمة.
- تسميات العلاقات وحدودها مراجعة؛ حُذفت قيم null الافتراضية؛ ترتيب collections/relations منطقي.
- تحقق آلي: لا `$ref` أمامي أو غير محلول، لا id/slug مكرر، كل مصطلحات التصنيف موجودة، لكل علاقة حقل في الطرف الأب.
- لتجربته: `npx emdash seed seed/seed.json --validate` (الوثائق توصي به).

## 9 — القوالب (Atomic: templates)
`HomeTemplate`, `MediaListingTemplate`, `HubTemplate` (genre/category/people), `NotFoundTemplate`, `ArticleTemplate` (pages), `PostListTemplate` (posts, tag), `PostTemplate` (posts/[slug]). الصفحات الآن: جلب بيانات + قالب. نصوص الواجهة عُرّبت.

## 10 — السيو
- sitemap: seasons/episodes كانت تُعرض بـ urlPattern غير موجود (`/seasons/…`, `/episodes/…`) فتُدخل روابط 404 في sitemap.xml؛ أُضيف `sitemap-seasons.xml` و`sitemap-episodes.xml` بالروابط الحقيقية.
- og:image وصور JSON-LD أصبحت مطلقة (كانت قد تكون نسبية).
- people: لم تعد `article` (كانت تُنتج BlogPosting JSON-LD لشخص).
- عناوين بطاقات الأعمال `<p>` بدل `<h3>` (يزيل قفز H1→H3).
- حذف قوائم تصنيفات/أقسام افتراضية مختلقة؛ تصنيف/قسم غير موجود = 404.
- 404 للصفحة المرقّمة خارج النطاق؛ canonical للصفحات المرقّمة.

## 11 — المشغّل (Responsive + Minimal JS)
- `VideoPlayer.astro` بدل مكوّن Svelte: facade بـ HTML ثابت (poster + زر) وسكربت ~1KB؛ Video.js v10 (`@videojs/html/video/player` و`/skin`) يُستورد ديناميكيًا عند النية (hover/touch/focus يسخّن الملف، والنقر يشغّل). لا hydration ولا runtime إطار.
- الوسوم وفق وثائق Video.js: `<video-player poster>` ← `<video-skin>` ← `<video playsinline preload><track/></video>` (الـ poster على `video-player` وليس على الـ skin، وبلا `controls` لأن الـ skin يوفّرها).
- حُذفت `crossorigin="anonymous"` (كانت تكسر التشغيل من مضيفات بلا CORS).
- حُذفت شارة "FHD 1080p" الثابتة (كانت ادعاءً غير حقيقي).
- CSS: نسبة 16:9 محجوزة (بلا CLS)، وأقصى عرض بحيث لا يتجاوز الارتفاع نافذة العرض (dvh) — يعالج الهواتف الأفقية والشاشات العريضة؛ زوايا متدرجة، وزر تشغيل `clamp()`، وحركة تحترم `prefers-reduced-motion`.
- إزالة تكامل Svelte و`svelte` و`@astrojs/svelte` (لم يبقَ أي ملف `.svelte`).
