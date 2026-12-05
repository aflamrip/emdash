import cloudflare from "@astrojs/cloudflare";
import { cacheCloudflare } from "@astrojs/cloudflare/cache";
import react from "@astrojs/react";
import { moviesTvManagerPlugin } from "@ma3ak/movies-tv-manager";
import tailwindcss from "@tailwindcss/vite";
import { d1, r2 } from "@emdash-cms/cloudflare";
import { defineConfig, fontProviders } from "astro/config";
import emdash from "emdash/astro";
import flyweb from "astro-flyweb";

export default defineConfig({
	output: "server",
	site: "https://emdash.aflamrip.workers.dev",
	adapter: cloudflare(),
	cache: {
		provider: cacheCloudflare(),
	},
	// HTML route caching (EmDash docs: "Route caching"). Tags are collection names, so
	// publishing/editing an entry invalidates exactly the pages that render it.
	// Pages also pass their query cacheHint to Astro.cache.set(). Routes without a rule
	// (/search, admin, API) are not cached. Signed-in users and 404s are never cached.
	routeRules: {
		"/": { maxAge: 300, swr: 3600, tags: ["movies", "tv", "episodes", "all"] },
		"/movies": { maxAge: 300, swr: 3600, tags: ["movies", "all"] },
		"/movies/[slug]": { maxAge: 300, swr: 3600, tags: ["movies", "people", "all"] },
		"/movies/genre/[genre]": { maxAge: 300, swr: 3600, tags: ["movies", "all"] },
		"/tv": { maxAge: 300, swr: 3600, tags: ["tv", "all"] },
		"/tv/[slug]": { maxAge: 300, swr: 3600, tags: ["tv", "seasons", "episodes", "people", "all"] },
		"/tv/[slug]/season-[season]": { maxAge: 300, swr: 3600, tags: ["tv", "seasons", "episodes", "all"] },
		"/tv/[slug]/season-[season]/episode-[episode]": { maxAge: 300, swr: 3600, tags: ["tv", "seasons", "episodes", "all"] },
		"/tv/genre/[genre]": { maxAge: 300, swr: 3600, tags: ["tv", "all"] },
		"/genre": { maxAge: 600, swr: 3600, tags: ["movies", "tv", "all"] },
		"/genre/[genre]": { maxAge: 300, swr: 3600, tags: ["movies", "tv", "all"] },
		"/category": { maxAge: 600, swr: 3600, tags: ["movies", "tv", "all"] },
		"/category/[category]": { maxAge: 300, swr: 3600, tags: ["movies", "tv", "all"] },
		"/people": { maxAge: 600, swr: 3600, tags: ["people", "all"] },
		"/people/[slug]": { maxAge: 600, swr: 3600, tags: ["people", "movies", "tv", "all"] },
		"/sitemap-episodes.xml": { maxAge: 3600, swr: 86400, tags: ["episodes", "all"] },
		"/sitemap-archives.xml": { maxAge: 3600, swr: 86400, tags: ["movies", "tv", "all"] },
		"/sitemap-seasons.xml": { maxAge: 3600, swr: 86400, tags: ["seasons", "all"] },
		"/sitemap-video.xml": { maxAge: 3600, swr: 86400, tags: ["movies", "tv", "episodes", "all"] },
	},
	i18n: {
		defaultLocale: "ar",
		locales: ["ar"],
	},
	image: {
		layout: "constrained",
		responsiveStyles: true,
	},
	integrations: [
		react(),
		emdash({
			database: d1({ binding: "DB", session: "auto", coalesce: true }),
			storage: r2({ binding: "MEDIA" }),
			siteUrl: "https://emdash.aflamrip.workers.dev",
			// Native plugin (plugins/movies-tv-manager): JSON-LD for movies/series/seasons/episodes/people,
			// ElCinema import, series/season/episode manager, catalog overview, hierarchy check,
			// and a pre-publish completeness check. Field names default to seed/seed.json.
			plugins: [moviesTvManagerPlugin()],
		}),
		flyweb({
			entity: "معاك سيما",
			type: "entertainment",
			description: "منصة مشاهدة أحدث الأفلام والمسلسلات العربية والأجنبية والحلقات بجودة فائقة Full HD",
			url: "https://emdash.aflamrip.workers.dev",
			resources: {
				movies: {
					path: "/api/flyweb/movies",
					format: "jsonl",
					fields: ["id", "title", "slug", "overview", "release", "duration", "quality", "genres", "image", "url", "created_at"],
					query: "?limit={limit}&genre={genre}",
					description: "قائمة الأفلام العربية والأجنبية مع البيانات الوصفية والجودة وروابط المشاهدة",
				},
				tv: {
					path: "/api/flyweb/tv",
					format: "jsonl",
					fields: ["id", "title", "slug", "overview", "release", "seasons_count", "genres", "image", "url", "created_at"],
					query: "?limit={limit}",
					description: "دليل المسلسلات مع المواسم والتصنيفات وتفاصيل العمل",
				},
				seasons: {
					path: "/api/flyweb/seasons",
					format: "jsonl",
					fields: ["id", "title", "slug", "series_slug", "series_title", "season_number", "episodes_count", "url"],
					query: "?series={slug}&limit={limit}",
					description: "مواسم المسلسلات المرتبطة بالمسلسل الأب وتعداد حلقاتها",
				},
				episodes: {
					path: "/api/flyweb/episodes",
					format: "jsonl",
					fields: ["id", "title", "slug", "series_slug", "series_title", "season_number", "episode_number", "duration", "url", "created_at"],
					query: "?series={slug}&season={season}&limit={limit}",
					description: "حلقات المسلسلات الفردية مع الترقيم الزمني وروابط المشاهدة المباشرة",
				},
			},
		}),
	],
	vite: {
		plugins: [tailwindcss()],
	},
	fonts: [
		{
			provider: fontProviders.google(),
			name: "Cairo",
			cssVariable: "--font-arabic",
			// Arabic glyphs live in the "arabic" subset; Astro's default is latin only.
			subsets: ["arabic", "latin"],
			// Static weights (the combination Astro resolves most reliably from Google).
			// Variable range alternative once everything works: weights: ["400 900"]
			weights: [400, 600, 700, 800],
			styles: ["normal"],
			fallbacks: ["system-ui", "sans-serif"],
		},
		{
			provider: fontProviders.google(),
			name: "JetBrains Mono",
			cssVariable: "--font-mono",
			weights: [400, 500],
			styles: ["normal"],
			subsets: ["latin"],
			fallbacks: ["monospace"],
		},
	],
	devToolbar: { enabled: false },
});
