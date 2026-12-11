import cloudflare from "@astrojs/cloudflare";
import { cacheCloudflare } from "@astrojs/cloudflare/cache";
import react from "@astrojs/react";
import { moviesTvManagerPlugin } from "@ma3ak/movies-tv-manager";
import tailwindcss from "@tailwindcss/vite";
import { d1, r2 } from "@emdash-cms/cloudflare";
import { defineConfig, fontProviders } from "astro/config";
import emdash from "emdash/astro";
import flyweb from "astro-flyweb";

// Public R2 custom domain for media (Cloudflare dashboard → R2 → bucket → Settings → Custom domains).
// Files are then served straight from R2 and never invoke the Worker. Override with the MEDIA_PUBLIC_URL
// build variable; set it to an empty string to fall back to EmDash's own media route.
const MEDIA_PUBLIC_URL = process.env.MEDIA_PUBLIC_URL ?? "https://static.ma3ak.top";

export default defineConfig({
	output: "server",
	site: "https://emdash.aflamrip.workers.dev",
	adapter: cloudflare(),
	cache: {
		provider: cacheCloudflare(),
	},
	// HTML route caching (EmDash docs: "Route caching"). Workers Cache is in front of the Worker, so a
	// cached page costs NO Worker request and no D1 query. Tags are collection names: publishing or
	// editing an entry purges exactly the pages that render it, so lifetimes can be long.
	// EVERY public route has a rule: a route without one but with a hint (the layout sets one on every
	// page) would silently get the 2-hour default. Pages with comments use a shorter lifetime because
	// a new comment does not purge the page.
	routeRules: {
		"/": { maxAge: 3600, swr: 86400, tags: ["movies", "tv", "episodes", "all"] },
		"/movies": { maxAge: 3600, swr: 86400, tags: ["movies", "all"] },
		"/movies/[slug]": { maxAge: 1800, swr: 86400, tags: ["movies", "people", "all"] },
		"/movies/genre/[genre]": { maxAge: 3600, swr: 86400, tags: ["movies", "all"] },
		"/tv": { maxAge: 3600, swr: 86400, tags: ["tv", "all"] },
		"/tv/[slug]": { maxAge: 3600, swr: 86400, tags: ["tv", "seasons", "episodes", "people", "all"] },
		"/tv/[slug]/season-[season]": { maxAge: 3600, swr: 86400, tags: ["tv", "seasons", "episodes", "all"] },
		"/tv/[slug]/season-[season]/episode-[episode]": { maxAge: 1800, swr: 86400, tags: ["tv", "seasons", "episodes", "all"] },
		"/tv/genre/[genre]": { maxAge: 3600, swr: 86400, tags: ["tv", "all"] },
		"/genre": { maxAge: 3600, swr: 86400, tags: ["movies", "tv", "all"] },
		"/genre/[genre]": { maxAge: 3600, swr: 86400, tags: ["movies", "tv", "all"] },
		"/category": { maxAge: 3600, swr: 86400, tags: ["movies", "tv", "all"] },
		"/category/[category]": { maxAge: 3600, swr: 86400, tags: ["movies", "tv", "all"] },
		"/people": { maxAge: 3600, swr: 86400, tags: ["people", "all"] },
		"/people/[slug]": { maxAge: 3600, swr: 86400, tags: ["people", "movies", "tv", "all"] },
		"/search": { maxAge: 120, swr: 600, tags: ["movies", "tv", "people", "all"] },
		"/posts": { maxAge: 3600, swr: 86400, tags: ["posts", "all"] },
		"/posts/[slug]": { maxAge: 1800, swr: 86400, tags: ["posts", "all"] },
		"/pages/[slug]": { maxAge: 3600, swr: 86400, tags: ["pages", "all"] },
		"/tag/[slug]": { maxAge: 3600, swr: 86400, tags: ["posts", "all"] },
		"/rss.xml": { maxAge: 3600, swr: 86400, tags: ["movies", "tv", "episodes", "all"] },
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
		// media lives on the R2 custom domain: allow it as an optimisable remote source
		...(MEDIA_PUBLIC_URL ? { domains: [new URL(MEDIA_PUBLIC_URL).hostname] } : {}),
	},
	integrations: [
		react(),
		emdash({
			database: d1({ binding: "DB", session: "auto", coalesce: true }),
			// MEDIA_PUBLIC_URL (build variable): public R2 custom domain, e.g. https://media.example.com.
			// With it, media is served straight from R2 and never invokes the Worker (docs: R2 publicUrl).
			storage: r2({ binding: "MEDIA", ...(MEDIA_PUBLIC_URL ? { publicUrl: MEDIA_PUBLIC_URL } : {}) }),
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
