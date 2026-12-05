import test from "node:test";
import assert from "node:assert/strict";
import { analyzeCatalog } from "../src/shared/integrity.ts";
import { detectEpisodeNumber, fromTemplate } from "../src/shared/episodes.ts";
import { parseEpisodeCreate, assignEpisodeNumbers } from "../src/shared/csv.ts";
import { publishProblem } from "../src/server/policy.ts";

const series = [{ id: "t1", slug: "bb" }, { id: "t2", slug: "dx" }];
const kinds = (issues) => issues.map((i) => i.kind).sort();

test("clean hierarchy → no issues", () => {
	const out = analyzeCatalog({
		series,
		seasons: [{ id: "s1", slug: "bb-season-1", number: 1, seriesId: "t1" }],
		episodes: [{ id: "e1", slug: "bb-season-1-episode-1", number: 1, seasonId: "s1" }, { id: "e2", slug: "bb-season-1-episode-2", number: 2, seasonId: "s1" }],
	});
	assert.deepEqual(out, []);
});

test("orphan season / episode get a safe automatic fix when the parent exists by slug", () => {
	const out = analyzeCatalog({
		series,
		seasons: [{ id: "s1", slug: "bb-season-1", number: 1, seriesId: null }, { id: "s9", slug: "zz-season-1", number: 1, seriesId: null }],
		episodes: [{ id: "e1", slug: "bb-season-1-episode-1", number: 1, seasonId: null }, { id: "e2", slug: "qq-season-1-episode-1", number: 1, seasonId: null }],
	});
	const fixes = out.filter((i) => i.fix).map((i) => [i.fix.collection, i.fix.id, i.fix.field, i.fix.targetId]);
	assert.deepEqual(fixes, [["seasons", "s1", "tv", "t1"], ["episodes", "e1", "seasons", "s1"]]);
	assert.equal(out.filter((i) => i.kind === "season_orphan").length, 2);
	assert.ok(!out.find((i) => i.id === "s9").fix);
	assert.ok(!out.find((i) => i.id === "e2").fix);
});

test("mismatches are reported but never auto-fixed", () => {
	const out = analyzeCatalog({
		series,
		seasons: [{ id: "s1", slug: "bb-season-1", number: 2, seriesId: "t2" }],
		episodes: [{ id: "e1", slug: "bb-season-1-episode-3", number: 4, seasonId: "s1" }],
	});
	assert.deepEqual(kinds(out), ["episode_number_mismatch", "season_number_mismatch", "season_series_mismatch"]);
	assert.ok(out.every((i) => !i.fix));
});

test("duplicates, empty seasons and off-convention slugs", () => {
	const out = analyzeCatalog({
		series,
		seasons: [{ id: "s1", slug: "bb-season-1", number: 1, seriesId: "t1" }, { id: "s1b", slug: "bb-season-01", number: 1, seriesId: "t1" }, { id: "sx", slug: "weird", number: 1, seriesId: "t1" }],
		episodes: [{ id: "e1", slug: "bb-season-1-episode-1", number: 1, seasonId: "s1" }, { id: "e1b", slug: "bb-season-1-episode-01", number: 1, seasonId: "s1" }, { id: "ex", slug: "nope", number: 1, seasonId: "s1" }],
	});
	assert.deepEqual(kinds(out), ["bad_slug", "bad_slug", "duplicate_episode", "duplicate_season", "empty_season", "empty_season"]);
});

test("episode number detection from URLs", () => {
	assert.equal(detectEpisodeNumber("https://c.example/show/S02E05.mp4"), 5);
	assert.equal(detectEpisodeNumber("https://c.example/ep-12/index.m3u8"), 12);
	assert.equal(detectEpisodeNumber("https://c.example/x/Episode_7.mp4"), 7);
	assert.equal(detectEpisodeNumber("https://c.example/x/E05.mkv"), 5);
	assert.equal(detectEpisodeNumber("https://c.example/%D8%A7%D9%84%D8%AD%D9%84%D9%82%D8%A9-9.mp4"), 9);
	assert.equal(detectEpisodeNumber("https://c.example/season2/13.mp4"), 13);
	assert.equal(detectEpisodeNumber("https://c.example/watch?v=abc"), null);
	assert.equal(detectEpisodeNumber("https://c.example/1080p.mp4"), null);
});

test("URL template → rows, padded and plain placeholders, validation", () => {
	const rows = fromTemplate({ template: "https://cdn.example/x/{nn}.mp4", from: 1, to: 3, subtitleTemplate: "https://cdn.example/x/{n}.vtt" });
	assert.deepEqual(rows.map((r) => [r.episodeNumber, r.video, r.subtitle]), [[1, "https://cdn.example/x/01.mp4", "https://cdn.example/x/1.vtt"], [2, "https://cdn.example/x/02.mp4", "https://cdn.example/x/2.vtt"], [3, "https://cdn.example/x/03.mp4", "https://cdn.example/x/3.vtt"]]);
	assert.throws(() => fromTemplate({ template: "https://x/y.mp4", from: 1, to: 2 }), /\{n\}/);
	assert.throws(() => fromTemplate({ template: "https://x/{n}.mp4", from: 5, to: 2 }), /النطاق/);
	assert.throws(() => fromTemplate({ template: "https://x/{n}.mp4", from: 1, to: 200 }), /100/);
	assert.match(fromTemplate({ template: "ftp://x/{n}", from: 1, to: 1 })[0].error, /غير صالح/);
});

test("plain URL list: numbers detected, the rest assigned after the season maximum", () => {
	const rows = parseEpisodeCreate("https://c.example/a/S01E04.mp4\nhttps://c.example/a/E05.mp4\nhttps://c.example/a/unknown-name.mp4");
	assert.deepEqual(rows.map((r) => r.episodeNumber), [4, 5, undefined]);
	const out = assignEpisodeNumbers(rows, [1, 2, 3]);
	assert.deepEqual(out.map((r) => r.episodeNumber), [4, 5, 6]);
	assert.ok(out.every((r) => !r.error));
});

test("publish policy: title, numbers, video (movies/episodes), valid URLs; disabled → allowed", () => {
	const on = { validatePublish: true, requireVideo: true };
	assert.match(publishProblem("movies", { title: "x" }, on), /فيديو/);
	assert.equal(publishProblem("movies", { title: "x", video: "https://c/x.mp4" }, on), null);
	assert.match(publishProblem("movies", { title: " ", video: "https://c/x.mp4" }, on), /عنوان/);
	assert.match(publishProblem("episodes", { title: "ح", video: "https://c/x.mp4" }, on), /رقم الحلقة/);
	assert.equal(publishProblem("episodes", { title: "ح", episode_number: 3, video: "https://c/x.mp4" }, on), null);
	assert.match(publishProblem("seasons", { title: "م" }, on), /رقم الموسم/);
	assert.equal(publishProblem("tv", { title: "م" }, on), null);
	assert.match(publishProblem("movies", { title: "x", video: "ftp://c/x" }, on), /غير صالح/);
	assert.match(publishProblem("movies", { title: "x", video: "https://c/x.mp4", subtitle: "nope" }, on), /الترجمة/);
	assert.equal(publishProblem("movies", { title: "x" }, { validatePublish: true, requireVideo: false }), null);
	assert.equal(publishProblem("movies", {}, { validatePublish: false, requireVideo: true }), null);
	assert.equal(publishProblem("posts", {}, on), null);
});
