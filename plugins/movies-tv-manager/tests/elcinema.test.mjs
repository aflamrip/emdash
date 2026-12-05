import test from "node:test";
import assert from "node:assert/strict";

// node-html-parser is a runtime dependency; skip (not fail) where it is not installed yet.
let mod = null;
try {
	mod = await import("../src/server/elcinema.ts");
} catch (e) {
	if (!/node-html-parser/.test(String(e?.message))) throw e;
}
const t = mod ? test : test.skip;
const U = (id = "2083144") => new URL(`https://elcinema.com/work/${id}/`);

/** Layout reproduced from live pages (work/2083144, 2077046, 2011499, 2025473). */
const page = ({ h1, category, minutes, year = "2026", director = "", cast = [], genres = [], summary = "", full = "", extra = "", country = "eg", lang = "ar" }) => `<html><head>
<meta property="og:type" content="video.movie"><meta property="og:image" content="https://media0110.elcinema.com/uploads/_320x_abc.jpg">
<meta name="description" content="فيلم - x - ${year} مشاهدة اونلاين، فيديو، الإعلان، صور">
</head><body>
<h1>${h1}</h1>
<ul><li><a href="https://elcinema.com/index/work/category/${category}">${category === 1 ? "فيلم" : "مسلسل"}</a></li><li><a href="https://elcinema.com/index/work/country/${country}">بلد</a></li><li>${minutes} دقيقة</li><li>تم عرضه</li></ul>
<ul><li>تاريخ العرض: <a href="/index/work/release_day/05-12/">12 مايو</a> <a href="https://elcinema.com/index/work/release_year/${year}/">${year}</a></li>
<li>تصنيف العمل: <a href="https://elcinema.com/index/work/genre/18">${genres[0] ?? ""}</a> <a href="#jump-here-genre">(المزيد)</a></li></ul>
<ul><li>ﺇﺧﺮاﺝ:</li>${director}<li><a href="/work/1/cast">(المزيد)</a></li></ul>
<ul><li>ﺗﺄﻟﻴﻒ:</li><li><a href="https://elcinema.com/person/9/">كاتب</a> (مؤلف)</li></ul>
<ul><li>طاقم العمل:</li>${cast.map((c, i) => `<li><a href="https://elcinema.com/person/${100 + i}/">${c}</a></li>`).join("")}<li><a href="/work/1/cast">(المزيد)</a></li></ul>
<ul><li>دليل المنصات:</li></ul>
<h3>تفاصيل العمل</h3><p><strong>ملخص القصة:</strong></p><p>${summary}</p><a href="/work/1/content">المزيد</a>
${full ? `<p><strong>القصة الكاملة:</strong></p><p>${full}</p><a href="/work/1/content">المزيد</a>` : ""}
<ul><li>بلد الإنتاج:</li><li><a href="https://elcinema.com/index/work/country/${country}">بلد</a></li><li>اللغة:</li><li><a href="https://elcinema.com/index/work/language/${lang}">لغة</a></li></ul>
<ul><li>نوع العمل:</li><li>${category === 1 ? "فيلم" : "مسلسل"}</li></ul>
<ul><li>تصنيف العمل:</li>${genres.map((g, i) => `<li><a href="https://elcinema.com/index/work/genre/${i + 1}">${g}</a></li>`).join("")}</ul>
${extra}</body></html>`;

const crew = (name, id, role) => `<li><a href="https://elcinema.com/person/${id}/">${name}</a> (${role})</li>`;

t("accepts numeric IDs and official HTTPS work URLs only", () => {
	assert.equal(mod.normalizeWorkInput("2083144").toString(), "https://elcinema.com/work/2083144/");
	assert.equal(mod.normalizeWorkInput("https://www.elcinema.com/work/2083144/?x=1").search, "");
	assert.throws(() => mod.normalizeWorkInput("http://elcinema.com/work/1/"), /HTTPS/);
	assert.throws(() => mod.normalizeWorkInput("https://evil.example/work/2083144/"), /HTTPS/);
	assert.throws(() => mod.normalizeWorkInput("https://elcinema.com/person/123/"), /work/);
});

t("Arabic movie (2083144): Arabic-first heading, 120 min, director/cast exclude writers and assistants, all genres", () => {
	const w = mod.parseWork(
		page({
			h1: "أسد (2026) Asad", category: 1, minutes: 120, genres: ["تاريخي", "أكشن", "دراما"],
			director: crew("محمد دياب", 1045331, "مخرج") + crew("أحمد عيسى", 2016197, "مخرج منفذ"),
			cast: ["محمد رمضان", "ماجد الكدواني", "رزان جمال"], summary: "تدور أحداث الفيلم في مصر في القرن التاسع عشر.",
		}),
		U(),
	);
	assert.equal(w.collection, "movies");
	assert.deepEqual([w.title, w.originalTitle, w.release, w.duration], ["أسد", "Asad", "2026", 120]);
	assert.equal(w.seasonHint, null);
	assert.equal(w.foreign, false);
	assert.deepEqual([w.countries, w.languages], [["eg"], ["ar"]]);
	assert.equal(w.director.name, "محمد دياب");
	assert.deepEqual(w.people.map((p) => p.name), ["محمد رمضان", "ماجد الكدواني", "رزان جمال"]);
	assert.deepEqual(w.genres, ["تاريخي", "أكشن", "دراما"]);
	assert.match(w.excerpt, /^تدور أحداث الفيلم/);
	assert.equal(w.posterUrl, "https://media0110.elcinema.com/uploads/_320x_abc.jpg");
});

t("Arabic series (2077046): category 3 wins over og:type=video.movie", () => {
	const w = mod.parseWork(page({ h1: "جعفر العمدة (2023) Jaafar El Omda", category: 3, minutes: 45, year: "2023", genres: ["دراما"], director: crew("محمد سامي", 1993430, "مخرج"), cast: ["محمد رمضان"], summary: "تدور أحداث المسلسل حول جعفر العمدة صاحب الشركات." }), U("2077046"));
	assert.equal(w.collection, "tv");
	assert.deepEqual([w.title, w.originalTitle, w.release, w.duration], ["جعفر العمدة", "Jaafar El Omda", "2023", 45]);
	assert.equal(w.seasonHint, null);
});

t("Foreign movie (2011499): English-first heading → Arabic title, English original", () => {
	const w = mod.parseWork(page({ h1: "The Mist (2007) الضباب", category: 1, minutes: 126, year: "2007", country: "us", lang: "en", genres: ["رعب", "خيال علمي"], director: crew("فرانك دارابونت", 2016264, "مخرج"), cast: ["توماس جين"], summary: "تتعرض بلدة صغيرة لضباب كثيف ومخلوقات مروعة تهاجم البشر." }), U("2011499"));
	assert.deepEqual([w.title, w.originalTitle, w.release, w.duration], ["الضباب", "The Mist", "2007", 126]);
	assert.equal(w.director.name, "فرانك دارابونت");
	assert.equal(w.foreign, true);
	assert.equal(w.seriesOriginalTitle, "The Mist");
});

t("Foreign series (2025473): full story preferred; no season marker on the first season", () => {
	const w = mod.parseWork(page({ h1: "Dexter (2006) دكستر", category: 3, minutes: 60, year: "2006", country: "us", lang: "en", genres: ["غموض", "جريمة"], director: crew("ستيف شيل", 2015636, "مخرج") + crew("جون دال", 2004120, "مخرج"), cast: ["مايكل سي. هول"], summary: "ملخص قصير عن ديكستر في ميامي وما يخفيه من أسرار مظلمة.", full: "دكستر مورغان، في الصباح يعمل كمحلل للدم في مختبر قسم شرطة ميامي مترو، وفي الليل يتحول إلى شخصية أخرى." }), U("2025473"));
	assert.equal(w.collection, "tv");
	assert.match(w.excerpt, /^دكستر مورغان/);
	assert.equal(w.director.name, "ستيف شيل");
	assert.equal(w.seasonHint, null);
	assert.equal(w.seriesTitle, "دكستر");
	assert.equal(w.foreign, true);
});

t("A season-work ('Dexter S2') exposes the season and the base series title", () => {
	const w = mod.parseWork(page({ h1: "Dexter S2 (2007) دكستر الموسم الثاني", category: 3, minutes: 60, year: "2007", country: "us", lang: "en", genres: ["غموض"], cast: ["مايكل سي. هول"], summary: "يتناول الموسم الثاني قصة ديكستر بعد الأحداث السابقة." }), U("2067947"));
	assert.equal(w.seasonHint, 2);
	assert.equal(w.seriesTitle, "دكستر");
	assert.equal(w.seriesOriginalTitle, "Dexter");
});

t("no synopsis on the page → null, never the generic meta description", () => {
	const html = page({ h1: "أسد (2026) Asad", category: 1, minutes: 120, genres: ["دراما"] }).replace(/<h3>.*?<ul><li>نوع العمل/s, "<ul><li>نوع العمل");
	assert.equal(mod.parseWork(html, U()).excerpt, null);
});

t("importSynopsis=false drops the synopsis", () => {
	const html = page({ h1: "أسد (2026) Asad", category: 1, minutes: 120, genres: ["دراما"], summary: "قصة طويلة بما يكفي لتُعتبر ملخصًا صالحًا للاختبار." });
	assert.equal(mod.parseWork(html, U(), { importSynopsis: false }).excerpt, null);
});

t("poster download: allowed hosts only, redirects re-checked, magic-byte sniffing", async () => {
	const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
	const limits = { maxHtmlBytes: 1e6, maxPosterBytes: 1e6 };
	const ok = async () => new Response(png, { status: 200 });
	assert.equal((await mod.downloadPoster("https://media0110.elcinema.com/p.png", limits, ok)).mime, "image/png");
	await assert.rejects(mod.downloadPoster("https://evil.example/p.png", limits, ok), /نطاق/);
	const toEvil = async () => new Response(null, { status: 302, headers: { location: "https://evil.example/x" } });
	await assert.rejects(mod.downloadPoster("https://media0110.elcinema.com/p.png", limits, toEvil), /نطاق/);
	const html = async () => new Response(new Uint8Array([60, 104, 116, 109, 108]), { status: 200 });
	await assert.rejects(mod.downloadPoster("https://media0110.elcinema.com/p.png", limits, html), /صيغة/);
	const big = async () => new Response(new Uint8Array(2e6), { status: 200 });
	await assert.rejects(mod.downloadPoster("https://media0110.elcinema.com/p.png", limits, big), /أكبر/);
});
