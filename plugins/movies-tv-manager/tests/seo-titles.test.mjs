import test from "node:test";
import assert from "node:assert/strict";
import { moviePageTitle, seriesPageTitle, seasonPageTitle, episodePageTitle, ordinalAr, latinName, workName, entryTitle, plainTitle, foreignFromOrigin, categorySlug, isForeignWork, looksForeign } from "../src/shared/seo-titles.ts";

test("the eight requested title patterns", () => {
	assert.equal(moviePageTitle({ title: "اسد", year: "2026", foreign: false }), "فيلم اسد 2026 كامل");
	assert.equal(moviePageTitle({ title: "Crawlers", year: "2026", foreign: true }), "فيلم Crawlers 2026 مترجم");
	assert.equal(seriesPageTitle({ title: "عنبر الموت", foreign: false }), "مسلسل عنبر الموت كامل");
	assert.equal(seasonPageTitle({ series: "عنبر الموت", season: 3, foreign: false }), "مسلسل عنبر الموت كامل العدد الموسم الثالث");
	assert.equal(episodePageTitle({ series: "عنبر الموت", season: 1, episode: 1, foreign: false }), "مسلسل عنبر الموت الحلقة 1 الاولى");
	assert.equal(seriesPageTitle({ title: "Nocturne", foreign: true }), "مسلسل Nocturne مترجم كامل");
	assert.equal(seasonPageTitle({ series: "Dexter: Resurrection", season: 2, foreign: true }), "مسلسل Dexter: Resurrection الموسم الثاني مترجم كامل");
	assert.equal(episodePageTitle({ series: "Dexter: Resurrection", season: 2, episode: 1, foreign: true }), "مسلسل Dexter: Resurrection الموسم الثاني الحلقة 1 الاولى مترجمة");
});

test("foreign works use the Latin name only; stored mixed titles and old bracket titles both work", () => {
	assert.equal(latinName("الضباب The Mist"), "The Mist");
	assert.equal(latinName("بريكنج باد (Breaking Bad)"), "Breaking Bad");
	assert.equal(latinName("ديكستر Dexter: Resurrection"), "Dexter: Resurrection");
	assert.equal(latinName("عنبر الموت"), "عنبر الموت");
	assert.equal(moviePageTitle({ title: "أوبنهايمر (Oppenheimer)", year: 2023, foreign: true }), "فيلم Oppenheimer 2023 مترجم");
	assert.equal(workName("فيلم أسد", false), "أسد");
	assert.equal(moviePageTitle({ title: "فيلم أسد (2026)", year: "2026", foreign: false }), "فيلم أسد 2026 كامل");
	assert.equal(moviePageTitle({ title: "درويش", foreign: false }), "فيلم درويش كامل");
});

test("episode titles: season named from season 2; multi-season episodes stay unique", () => {
	const t = (season, episode) => episodePageTitle({ series: "الحشاشين", season, episode, foreign: false });
	assert.equal(t(1, 5), "مسلسل الحشاشين الحلقة 5 الخامسة");
	assert.equal(t(2, 5), "مسلسل الحشاشين الموسم الثاني الحلقة 5 الخامسة");
	assert.notEqual(t(1, 1), t(2, 1));
});

test("Arabic ordinals 1..99 (masculine / feminine)", () => {
	const m = [1, 2, 3, 10, 11, 12, 19, 20, 21, 33, 99].map((n) => ordinalAr(n));
	assert.deepEqual(m, ["الاول", "الثاني", "الثالث", "العاشر", "الحادي عشر", "الثاني عشر", "التاسع عشر", "العشرون", "الحادي والعشرون", "الثالث والثلاثون", "التاسع والتسعون"]);
	const f = [1, 2, 3, 10, 11, 12, 21, 30].map((n) => ordinalAr(n, "f"));
	assert.deepEqual(f, ["الاولى", "الثانية", "الثالثة", "العاشرة", "الحادية عشرة", "الثانية عشرة", "الحادية والعشرون", "الثلاثون"]);
	assert.equal(ordinalAr(150), "150");
	assert.equal(ordinalAr(0), "0");
});

test("stored title keeps both names without brackets; origin and category helpers", () => {
	assert.equal(entryTitle({ title: "الضباب", originalTitle: "The Mist", foreign: true }), "الضباب The Mist");
	assert.equal(entryTitle({ title: "أسد", originalTitle: "Asad", foreign: false }), "أسد");
	assert.equal(plainTitle("a（b）  c"), "a b c");
	assert.equal(foreignFromOrigin(["eg"], ["ar"]), false);
	assert.equal(foreignFromOrigin(["us"], ["en"]), true);
	assert.equal(foreignFromOrigin(["us", "eg"], []), false);
	assert.equal(foreignFromOrigin([], []), null);
	assert.equal(categorySlug("movies", true), "movies-foreign");
	assert.equal(categorySlug("tv", false), "series-arabic");
	assert.equal(isForeignWork({ categories: [{ slug: "movies-arabic" }], title: "Dune" }), false);
	assert.equal(isForeignWork({ categories: [{ slug: "series-foreign" }], title: "درويش" }), true);
	assert.equal(isForeignWork({ title: "كثيب Dune" }), true);
	assert.equal(looksForeign("درويش"), false);
});

import { synopsisHeading, castHeading, movieReviewsHeading, episodeReviewsHeading, seasonEpisodesHeading, episodeSummary } from "../src/shared/seo-titles.ts";
test("on-page headings and the episode summary paragraph", () => {
	assert.equal(synopsisHeading("movie", "أسد"), "قصة فيلم أسد");
	assert.equal(castHeading("movie", "أسد"), "طاقم عمل فيلم أسد");
	assert.equal(movieReviewsHeading("أسد"), "آراء وتقييمات مشاهدي فيلم أسد");
	assert.equal(synopsisHeading("tv", "جعفر العمدة"), "قصة مسلسل جعفر العمدة");
	assert.equal(castHeading("tv", "جعفر العمدة"), "طاقم عمل مسلسل جعفر العمدة");
	assert.equal(seasonEpisodesHeading("جعفر العمدة", 1), "حلقات مسلسل جعفر العمدة الموسم 1");
	assert.equal(episodeReviewsHeading("جعفر العمدة", 1), "آراء وتقييمات مشاهدي مسلسل جعفر العمدة الحلقة 1");
	assert.equal(
		episodeSummary({ name: "جعفر العمدة", episode: 1, seriesSlug: "jaafar-el-omda", season: 1, categoryLabel: "مسلسلات عربية", year: "2026", siteName: "معاك سيما" }),
		"ملخص أحداث مسلسل جعفر العمدة الحلقة 1 مع اضافة مشاهدة وتحميل جميع حلقات مسلسل جعفر العمدة jaafar-el-omda الموسم الاول مسلسلات عربية 2026 على موقع معاك سيما.",
	);
	assert.equal(episodeSummary({ name: "X", episode: 2, seriesSlug: "x", season: 2, siteName: "S" }), "ملخص أحداث مسلسل X الحلقة 2 مع اضافة مشاهدة وتحميل جميع حلقات مسلسل X x الموسم الثاني على موقع S.");
});
