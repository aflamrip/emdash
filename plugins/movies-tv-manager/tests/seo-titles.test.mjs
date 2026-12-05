import test from "node:test";
import assert from "node:assert/strict";
import { entryTitle, workPageTitle, episodePageTitle, plainTitle, withYear, foreignFromOrigin, categorySlug, looksForeign } from "../src/shared/seo-titles.ts";

test("the five titles of the requested table", () => {
	assert.equal(workPageTitle({ kind: "فيلم", title: "درويش", year: "2025", foreign: false }), "مشاهدة فيلم درويش 2025");
	assert.equal(workPageTitle({ kind: "فيلم", title: "أوبنهايمر Oppenheimer", year: "2023", foreign: true }), "مشاهدة فيلم أوبنهايمر Oppenheimer 2023 مترجم اون لاين");
	assert.equal(episodePageTitle({ series: "بريكنج باد Breaking Bad", year: "2008", season: 1, episode: 1 }), "مشاهدة بريكنج باد Breaking Bad 2008 – الموسم 1، الحلقة 1");
	assert.equal(episodePageTitle({ series: "بريكنج باد Breaking Bad", year: "2008", season: 1 }), "مشاهدة بريكنج باد Breaking Bad 2008 – الموسم 1");
	assert.equal(workPageTitle({ kind: "مسلسل", title: "بريكنج باد Breaking Bad", year: "2008", foreign: true }), "مشاهدة مسلسل بريكنج باد Breaking Bad 2008 مترجم اون لاين");
	assert.equal(workPageTitle({ kind: "مسلسل", title: "الحشاشين", year: "2024", foreign: false }), "مشاهدة مسلسل الحشاشين 2024");
});

test("no brackets anywhere; the year is not repeated; prefix not doubled", () => {
	assert.equal(plainTitle("بريكنج باد (Breaking Bad)"), "بريكنج باد Breaking Bad");
	assert.equal(workPageTitle({ kind: "فيلم", title: "درويش (2025)", year: "2025", foreign: false }), "مشاهدة فيلم درويش 2025");
	assert.equal(workPageTitle({ kind: "فيلم", title: "فيلم أسد", year: "2026", foreign: false }), "مشاهدة فيلم أسد 2026");
	assert.equal(withYear("X", null), "X");
});

test("stored title: foreign keeps the original name (no brackets), Arabic does not", () => {
	assert.equal(entryTitle({ title: "الضباب", originalTitle: "The Mist", foreign: true }), "الضباب The Mist");
	assert.equal(entryTitle({ title: "أسد", originalTitle: "Asad", foreign: false }), "أسد");
	assert.equal(entryTitle({ title: "دكستر Dexter", originalTitle: "Dexter", foreign: true }), "دكستر Dexter");
	assert.equal(entryTitle({ title: "الضباب", originalTitle: null, foreign: true }), "الضباب");
	assert.equal(entryTitle({ title: "الضباب", originalTitle: "الضباب", foreign: true }), "الضباب");
	assert.equal(entryTitle({ title: "X (Y)", originalTitle: "Z", foreign: true }), "X Y Z");
});

test("origin from ElCinema country / language codes", () => {
	assert.equal(foreignFromOrigin(["eg"], ["ar"]), false);
	assert.equal(foreignFromOrigin(["us"], ["en"]), true);
	assert.equal(foreignFromOrigin(["us", "eg"], []), false); // co-production with an Arab country
	assert.equal(foreignFromOrigin([], ["ar"]), false);
	assert.equal(foreignFromOrigin([], []), null);
	assert.equal(foreignFromOrigin(["SA"], []), false);
});

test("category slugs follow the site seed; heuristic only as a fallback", () => {
	assert.equal(categorySlug("movies", true), "movies-foreign");
	assert.equal(categorySlug("movies", false), "movies-arabic");
	assert.equal(categorySlug("tv", true), "series-foreign");
	assert.equal(categorySlug("tv", false), "series-arabic");
	assert.equal(looksForeign("كثيب Dune"), true);
	assert.equal(looksForeign("درويش"), false);
});
