import test from "node:test";
import assert from "node:assert/strict";
import { minutesFrom, isoDuration } from "../src/shared/duration.ts";
import { seasonSlug, episodeSlug, parseSeasonSlug, parseEpisodeSlug, fillPath, personSlug, slugifyAscii } from "../src/shared/slug.ts";
import { seasonTitle, episodeTitle, normalizeSeriesTitle } from "../src/shared/titles.ts";
import { readRefPage, getItem, getRev, unwrap } from "../src/shared/refs.ts";
import { parseEpisodeCreate, assignEpisodeNumbers, parseLinkUpdate } from "../src/shared/csv.ts";
import { resolveOptions, SITE_SCHEMA, LEGACY_SCHEMA } from "../src/config.ts";

test("duration: ISO, clock, Arabic and English labels, Arabic digits", () => {
	assert.equal(minutesFrom("PT2H5M"), 125);
	assert.equal(minutesFrom("PT45M"), 45);
	assert.equal(minutesFrom("1:45"), 105);
	assert.equal(minutesFrom("120 دقيقة"), 120);
	assert.equal(minutesFrom("١٢٠ دقيقة"), 120);
	assert.equal(minutesFrom("1h 45m"), 105);
	assert.equal(minutesFrom("ساعة و 20 دقيقة"), 80);
	assert.equal(minutesFrom("1 ساعة و 20 دقيقة"), 80);
	assert.equal(minutesFrom("غير معروف"), null);
	assert.equal(minutesFrom("PT0M"), null);
});

test("duration: ISO output for schema.org", () => {
	assert.equal(isoDuration(125), "PT2H5M");
	assert.equal(isoDuration(120), "PT2H");
	assert.equal(isoDuration(45), "PT45M");
	assert.equal(isoDuration(0), undefined);
	assert.equal(isoDuration("x"), undefined);
});

test("slug conventions round-trip and match the site routes", () => {
	assert.equal(seasonSlug("breaking-bad", 2), "breaking-bad-season-2");
	assert.equal(episodeSlug("breaking-bad", 2, 13), "breaking-bad-season-2-episode-13");
	assert.deepEqual(parseSeasonSlug("breaking-bad-season-2"), { series: "breaking-bad", season: 2 });
	assert.deepEqual(parseEpisodeSlug("a-season-1-season-3-episode-4"), { series: "a-season-1", season: 3, episode: 4 });
	assert.equal(parseEpisodeSlug("breaking-bad-season-2"), null);
	assert.equal(parseSeasonSlug("breaking-bad-season-2-episode-1"), null);
	assert.equal(fillPath("/tv/{series}/season-{season}/episode-{episode}", { series: "x", season: 2, episode: 5 }), "/tv/x/season-2/episode-5");
});

test("person slug: English name first, then ElCinema slug, then stable hash (no transliteration)", () => {
	assert.equal(personSlug({ name: "محمد رمضان", englishName: "Mohammad Ramadan" }), "mohammad-ramadan");
	assert.equal(personSlug({ name: "Bryan Cranston", slugSource: "Bryan-Cranston" }), "bryan-cranston");
	assert.equal(personSlug({ name: "محمد رمضان", slugSource: "some-person" }), "some-person");
	const h = personSlug({ name: "محمد رمضان", sourceId: "1101790" });
	assert.match(h, /^person-[a-z0-9]+$/);
	assert.equal(h, personSlug({ name: "محمد رمضان", sourceId: "1101790" }));
	assert.notEqual(h, personSlug({ name: "محمد رمضان", sourceId: "2" }));
	assert.equal(slugifyAscii("Tom & Jerry's"), "tom-and-jerrys");
});

import { parsePersonEnglishName, personPageUrl } from "../src/shared/person.ts";
test("English name comes from the person page heading", () => {
	const page = (h1) => `<html><body><div class="panel jumbo">\n  ${h1}\n</div></body></html>`;
	assert.equal(parsePersonEnglishName(page('<h1>\n    <span class="left">محمد رمضان</span>\n    <span class="right">Mohammad Ramadan</span>\n  </h1>')), "Mohammad Ramadan");
	assert.equal(parsePersonEnglishName(page('<h1><span class="left">Bryan Cranston</span><span class="right">براين كرانستون</span></h1>')), "Bryan Cranston");
	assert.equal(parsePersonEnglishName(page('<h1><span class="left">فلان</span><span class="right">Tom &amp; Jerry (Jr)</span></h1>')), "Tom & Jerry Jr");
	assert.equal(parsePersonEnglishName(page('<h1><span class="left">محمد رمضان</span></h1>')), null);
	assert.equal(parsePersonEnglishName("<html><body>no heading</body></html>"), null);
	assert.equal(personPageUrl("1101790"), "https://elcinema.com/person/1101790/");
});

test("titles never double the season suffix", () => {
	assert.equal(normalizeSeriesTitle("مسلسل  X الموسم 1 الموسم 2"), "مسلسل X");
	assert.equal(seasonTitle("X", 2), "X الموسم 2");
	assert.equal(episodeTitle("X الموسم 1", 7), "X الحلقة 7");
	assert.throws(() => episodeTitle("X", 0));
});

test("references: children / entries / array shapes across envelopes", () => {
	const env = { success: true, data: { item: { id: "t1" }, _rev: "r1", references: { seasons: { children: [{ id: "s1", slug: "x-season-1", displayTitle: "S1" }], nextCursor: "c" } } } };
	const page = readRefPage(env, "seasons");
	assert.deepEqual(page.entries, [{ id: "s1", slug: "x-season-1", title: "S1" }]);
	assert.equal(page.nextCursor, "c");
	assert.equal(getRev(env), "r1");
	assert.equal(getItem(env).id, "t1");
	assert.deepEqual(readRefPage({ references: { e: { entries: [{ id: "a" }] } } }, "e").entries, [{ id: "a" }]);
	assert.deepEqual(readRefPage({ references: { e: ["a", "b"] } }, "e").entries, [{ id: "a" }, { id: "b" }]);
	assert.deepEqual(readRefPage({}, "x"), { entries: [] });
	assert.equal(unwrap({ data: { id: "z" } }).id, "z");
});

test("bulk create: parses, auto-numbers after the season maximum, flags duplicates", () => {
	const rows = parseEpisodeCreate("video,subtitle,episode_number\nhttps://c/1.mp4,,\nhttps://c/2.mp4,NULL,\nhttps://c/9.mp4,https://c/9.vtt,9");
	assert.equal(rows.length, 3);
	const out = assignEpisodeNumbers(rows, [1, 2, 3]);
	assert.deepEqual(out.map((r) => r.episodeNumber), [4, 5, 9]);
	assert.ok(out.every((r) => !r.error));
	const dup = assignEpisodeNumbers(parseEpisodeCreate("video,episode_number\nhttps://c/a.mp4,2\nhttps://c/b.mp4,7\nhttps://c/c.mp4,7"), [1, 2]);
	assert.match(dup[0].error, /موجودة/);
	assert.equal(dup[1].error, undefined);
	assert.match(dup[2].error, /مكرر/);
});

test("bulk create: validation of urls, columns, limits", () => {
	assert.match(parseEpisodeCreate("video\nnot-a-url")[0].error, /video/);
	assert.throws(() => parseEpisodeCreate("subtitle\nhttps://c/x.vtt"), /video/);
	assert.throws(() => parseEpisodeCreate("video,foo\nhttps://c/x.mp4,1"), /أعمدة/);
	assert.throws(() => parseEpisodeCreate("video"), /صف/);
	const big = "video\n" + Array.from({ length: 101 }, (_, i) => `https://c/${i}.mp4`).join("\n");
	assert.throws(() => parseEpisodeCreate(big), /100/);
	assert.match(parseEpisodeCreate("video,episode_number\nhttps://c/x.mp4,abc")[0].error, /رقم/);
	assert.equal(parseEpisodeCreate('video,subtitle\n"https://c/x.mp4",https://c/x.vtt')[0].subtitle, "https://c/x.vtt");
});

test("bulk update: blank keeps, CLEAR removes, duplicates flagged", () => {
	const rows = parseLinkUpdate("episode_number,video,subtitle\n1,https://c/1.mp4,\n2,,CLEAR\n2,https://c/x.mp4,\n3,,");
	assert.equal(rows[0].video, "https://c/1.mp4");
	assert.equal(rows[0].subtitle, undefined);
	assert.equal(rows[1].subtitle, "");
	assert.match(rows[2].error, /مكررة/);
	assert.match(rows[3].error, /video أو subtitle/);
});

test("options: site schema default, legacy preset, templates and clamps", () => {
	const d = resolveOptions();
	assert.deepEqual(d.schema, SITE_SCHEMA);
	assert.equal(d.seasonPath, "/tv/{series}/season-{season}");
	assert.equal(d.structuredData, true);
	assert.deepEqual(resolveOptions({ schema: "legacy" }).schema, LEGACY_SCHEMA);
	assert.equal(resolveOptions({ seasonPath: null }).seasonPath, null);
	assert.equal(resolveOptions({ maxPosterBytes: 99_999_999 }).maxPosterBytes, 2 * 1024 * 1024);
	assert.equal(resolveOptions({ structuredData: false }).structuredData, false);
});

import { pickFields, extractFieldSlugs, FIELD_DEFAULTS } from "../src/shared/fields.ts";

test("fields: tv has no duration — it is dropped (and reported), movies keep it", () => {
	const data = { title: "م", duration: 45, release: "2023", excerpt: "ق", featured_image: { id: "i" } };
	const tv = pickFields("tv", data);
	assert.equal("duration" in tv.data, false);
	assert.deepEqual(tv.dropped, ["duration"]);
	assert.deepEqual(Object.keys(tv.data).sort(), ["excerpt", "featured_image", "release", "title"]);
	assert.equal(pickFields("movies", data).data.duration, 45);
	assert.deepEqual(pickFields("movies", data).dropped, []);
});

test("fields: empty values are skipped, live field list wins over defaults", () => {
	const r = pickFields("tv", { title: "م", duration: 45, excerpt: "", release: undefined }, new Set(["title", "duration"]));
	assert.deepEqual(r.data, { title: "م", duration: 45 });
	assert.deepEqual(r.dropped, []);
	assert.deepEqual(Object.keys(FIELD_DEFAULTS.people), ["0"]);
});

test("fields: extraction from several schema-API envelopes", () => {
	const fields = [{ slug: "title", type: "string" }, { slug: "release", type: "string" }];
	assert.deepEqual([...extractFieldSlugs({ data: { item: { slug: "tv", fields } } })], ["title", "release"]);
	assert.deepEqual([...extractFieldSlugs({ collection: { fields } })], ["title", "release"]);
	assert.deepEqual([...extractFieldSlugs(fields)], ["title", "release"]);
	assert.equal(extractFieldSlugs({ data: { items: [{ slug: "tv" }] } }), null);
	assert.equal(extractFieldSlugs({ fields: [{ slug: "release", type: "string" }] }), null);
});

import { normalizeMinutes, effectiveMinutes, withDefaultDuration, defaultKey } from "../src/shared/defaults.ts";

test("default episode duration: validation, season over series, rows keep explicit values", () => {
	assert.equal(normalizeMinutes(45), 45);
	assert.equal(normalizeMinutes("60"), 60);
	assert.equal(normalizeMinutes(0), null);
	assert.equal(normalizeMinutes(1001), null);
	assert.equal(normalizeMinutes("4.5"), null);
	assert.equal(normalizeMinutes(""), null);
	assert.equal(normalizeMinutes(null), null);
	assert.equal(effectiveMinutes(50, 45), 50);
	assert.equal(effectiveMinutes(null, 45), 45);
	assert.equal(effectiveMinutes(undefined, undefined), null);
	assert.equal(defaultKey("seasons", "s1"), "epdur:seasons:s1");
	const rows = [{ line: 1, video: "https://c/1.mp4", subtitle: "", episodeNumber: 1 }, { line: 2, video: "https://c/2.mp4", subtitle: "", episodeNumber: 2, duration: 52 }, { line: 3, video: "bad", subtitle: "", error: "x" }];
	const out = withDefaultDuration(rows, 45);
	assert.deepEqual(out.map((r) => r.duration), [45, 52, undefined]);
	assert.deepEqual(withDefaultDuration(rows, null), rows);
});

test("titles: brackets never reach stored series/season/episode names", () => {
	assert.equal(seasonTitle("بريكنج باد (Breaking Bad)", 2), "بريكنج باد Breaking Bad الموسم 2");
	assert.equal(episodeTitle("بريكنج باد (Breaking Bad)", 5), "بريكنج باد Breaking Bad الحلقة 5");
});
