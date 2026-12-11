import test from "node:test";
import assert from "node:assert/strict";
import { buildMetadata, PRIMARY_GRAPH_ID } from "../src/server/structured-data.ts";
import { resolveOptions } from "../src/config.ts";

const SITE = "https://example.com";
const opts = resolveOptions();

function ports(db, { urls = {}, terms = {} } = {}) {
	return {
		get: async (c, id) => db[`${c}:${id}`] ?? null,
		publicUrl: async (c, id) => urls[`${c}:${id}`] ?? null,
		terms: async (c, id) => terms[`${c}:${id}`] ?? [],
	};
}
const page = (collection, id, extra = {}) => ({
	url: `${SITE}/x`, path: "/x", kind: "content", title: "T", description: null, canonical: `${SITE}/x`, image: null, siteUrl: SITE,
	content: { collection, id, slug: id }, ...extra,
});
const ref = (id, slug, title) => ({ id, slug, collection: "x", displayTitle: title });

test("movie: director, cast, genre, ISO duration; drafts and unroutable people omitted", async () => {
	const db = {
		"movies:m1": { data: { id: "m1", status: "published", title: "فيلم", excerpt: "قصة", release: "2026", duration: 125, featured_image: { src: "/_emdash/api/media/file/abc" } },
			references: { director: { children: [ref("p1", "d", "مخرج")] }, peoples: { children: [ref("p2", "a", "ممثل"), ref("p3", "draft", "مسودة")] } } },
	};
	const out = await buildMetadata(page("movies", "m1"), ports(db, { urls: { "people:p1": "/people/d", "people:p2": "/people/a" }, terms: { "movies:m1": ["دراما"] } }), opts);
	assert.equal(out.id, PRIMARY_GRAPH_ID);
	const g = out.graph;
	assert.equal(g["@type"], "Movie");
	assert.equal(g.name, "فيلم");
	assert.equal(g.duration, "PT2H5M");
	assert.equal(g.datePublished, "2026");
	assert.deepEqual(g.genre, ["دراما"]);
	assert.deepEqual(g.director, { "@type": "Person", name: "مخرج", url: `${SITE}/people/d` });
	assert.deepEqual(g.actor.map((p) => p.name), ["ممثل"]);
	assert.equal(g.image, `${SITE}/_emdash/api/media/file/abc`);
});

test("draft or missing entries produce nothing; non-content pages are ignored", async () => {
	const db = { "movies:m1": { data: { id: "m1", status: "draft", title: "x" } } };
	assert.equal(await buildMetadata(page("movies", "m1"), ports(db), opts), null);
	assert.equal(await buildMetadata(page("movies", "zz"), ports(db), opts), null);
	assert.equal(await buildMetadata(page("posts", "m1"), ports(db), opts), null);
	assert.equal(await buildMetadata({ ...page("movies", "m1"), kind: "custom" }, ports(db), opts), null);
	assert.equal(await buildMetadata(page("movies", "m1"), ports(db), resolveOptions({ structuredData: false })), null);
});

test("noindex pages replace the core graph with an empty one", async () => {
	const out = await buildMetadata(page("movies", "m1", { seo: { robots: "noindex, follow" } }), ports({}), opts);
	assert.deepEqual(out, { kind: "jsonld", id: PRIMARY_GRAPH_ID, graph: [] });
});

test("series lists only published seasons, with URLs from the site route template, sorted", async () => {
	const db = {
		"tv:t1": { data: { id: "t1", status: "published", title: "مسلسل", release: "2023" }, references: { seasons: { children: [ref("s2", "bb-season-2", "م2"), ref("s1", "bb-season-1", "م1"), ref("s3", "bb-season-3", "م3")] } } },
		"seasons:s1": { data: { status: "published", title: "م1", season_number: 1 } },
		"seasons:s2": { data: { status: "published", title: "م2", season_number: 2 } },
		"seasons:s3": { data: { status: "draft", title: "م3", season_number: 3 } },
	};
	const g = (await buildMetadata(page("tv", "t1"), ports(db), opts)).graph;
	assert.equal(g["@type"], "TVSeries");
	assert.equal(g.numberOfSeasons, 2);
	assert.deepEqual(g.containsSeason.map((s) => [s.seasonNumber, s.url]), [[1, `${SITE}/tv/bb/season-1`], [2, `${SITE}/tv/bb/season-2`]]);
});

test("season: parent series + published episodes with real episode URLs", async () => {
	const db = {
		"seasons:s1": { data: { status: "published", title: "م1", season_number: 1 }, references: { tv: { children: [ref("t1", "bb", "مسلسل")] }, episodes: { children: [ref("e2", "bb-season-1-episode-2", "ح2"), ref("e1", "bb-season-1-episode-1", "ح1")] } } },
		"episodes:e1": { data: { status: "published", title: "ح1", episode_number: 1 } },
		"episodes:e2": { data: { status: "published", title: "ح2", episode_number: 2 } },
	};
	const g = (await buildMetadata(page("seasons", "s1"), ports(db, { urls: { "tv:t1": "/tv/bb" } }), opts)).graph;
	assert.equal(g["@type"], "TVSeason");
	assert.equal(g.numberOfEpisodes, 2);
	assert.equal(g.episode[0].url, `${SITE}/tv/bb/season-1/episode-1`);
	assert.deepEqual(g.partOfSeries, { "@type": "TVSeries", name: "مسلسل", url: `${SITE}/tv/bb` });
});

test("episode: season and series resolved through references", async () => {
	const db = {
		"episodes:e1": { data: { status: "published", title: "ح1", episode_number: 1, duration: 45 }, references: { seasons: { children: [ref("s1", "bb-season-1", "م1")] } } },
		"seasons:s1": { data: { status: "published" }, references: { tv: { children: [ref("t1", "bb", "مسلسل")] } } },
	};
	const g = (await buildMetadata(page("episodes", "e1"), ports(db, { urls: { "tv:t1": "/tv/bb" } }), opts)).graph;
	assert.equal(g["@type"], "TVEpisode");
	assert.equal(g.duration, "PT45M");
	assert.equal(g.partOfSeason.url, `${SITE}/tv/bb/season-1`);
	assert.equal(g.partOfSeries.url, `${SITE}/tv/bb`);
});

test("legacy schema reads the old reference field names", async () => {
	const db = { "tv:t1": { data: { status: "published", title: "x" }, references: { seasons_tv: { children: [ref("s1", "x-season-1", "م1")] } } }, "seasons:s1": { data: { status: "published", season_number: 1 } } };
	const g = (await buildMetadata(page("tv", "t1"), ports(db), resolveOptions({ schema: "legacy" }))).graph;
	assert.equal(g.numberOfSeasons, 1);
});

test("seasonPath = null falls back to getPublicUrl", async () => {
	const db = { "tv:t1": { data: { status: "published", title: "x" }, references: { seasons: { children: [ref("s1", "x-season-1", "م1")] } } }, "seasons:s1": { data: { status: "published", season_number: 1 } } };
	const g = (await buildMetadata(page("tv", "t1"), ports(db, { urls: { "seasons:s1": "/seasons/x-season-1" } }), resolveOptions({ seasonPath: null }))).graph;
	assert.equal(g.containsSeason[0].url, `${SITE}/seasons/x-season-1`);
});

test("graph says what it is part of: the page itself and the site", async () => {
	const db = { "movies:m1": { data: { id: "m1", status: "published", title: "فيلم (X)" } } };
	const g = (await buildMetadata(page("movies", "m1", { siteName: "معاك سيما" }), ports(db), opts)).graph;
	assert.equal(g.name, "فيلم X");
	assert.equal(g.mainEntityOfPage, `${SITE}/x`);
	assert.deepEqual(g.isPartOf, { "@type": "WebSite", url: `${SITE}/`, name: "معاك سيما" });
});

test("VideoObject with contentUrl: only when thumbnail, upload date and an http(s) URL all exist", async () => {
	const base = { id: "m1", status: "published", title: "فيلم", excerpt: "قصة", duration: 120, publishedAt: "2026-03-01T10:00:00Z" };
	const withVideo = (extra) => ({ "movies:m1": { data: { ...base, video: "https://cdn.example/a.mp4", featured_image: { src: "/p.jpg" }, ...extra } } });
	const g = (await buildMetadata(page("movies", "m1"), ports(withVideo({})), opts)).graph;
	assert.deepEqual(g.video, { "@type": "VideoObject", name: "فيلم", description: "قصة", thumbnailUrl: `${SITE}/p.jpg`, uploadDate: "2026-03-01T10:00:00.000Z", contentUrl: "https://cdn.example/a.mp4", duration: "PT2H", inLanguage: "ar" });
	assert.equal((await buildMetadata(page("movies", "m1"), ports(withVideo({ video: "" })), opts)).graph.video, undefined);
	assert.equal((await buildMetadata(page("movies", "m1"), ports(withVideo({ video: "ftp://x/a.mp4" })), opts)).graph.video, undefined);
	assert.equal((await buildMetadata(page("movies", "m1"), ports(withVideo({ publishedAt: undefined })), opts)).graph.video, undefined);
	assert.equal((await buildMetadata(page("movies", "m1"), ports(withVideo({ featured_image: undefined })), opts)).graph.video, undefined);
});

test("episode VideoObject uses the page image and falls back to the title for the description", async () => {
	const db = { "episodes:e1": { data: { status: "published", title: "ح1", episode_number: 1, video: "https://cdn.example/e.m3u8", createdAt: new Date("2026-04-02T00:00:00Z") }, references: {} } };
	const g = (await buildMetadata(page("episodes", "e1", { image: `${SITE}/series.jpg` }), ports(db), opts)).graph;
	assert.equal(g.video.contentUrl, "https://cdn.example/e.m3u8");
	assert.equal(g.video.thumbnailUrl, `${SITE}/series.jpg`);
	assert.equal(g.video.description, "ح1");
	assert.equal(g.video.uploadDate, "2026-04-02T00:00:00.000Z");
});
