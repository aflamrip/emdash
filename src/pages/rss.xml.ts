import type { APIRoute } from "astro";
import { getEmDashCollection, getSiteSettings } from "emdash";

import { parseEpisodeSlug } from "../lib/media";
import { episodePageTitle, looksForeign, moviePageTitle } from "../lib/titles";
import { getSiteLocale } from "../utils/locale";
import { resolveBlogSiteIdentity } from "../utils/site-identity";

interface FeedItem {
	title: string;
	link: string;
	date: Date;
	description: string;
	category: string;
	image?: string;
}

export const GET: APIRoute = async ({ site, url }) => {
	const siteUrl = site ?? new URL(url.origin);
	const settings = await getSiteSettings().catch(() => null);
	const { siteTitle, siteTagline } = resolveBlogSiteIdentity(settings ?? undefined);

	// 1. جلب أحدث الأفلام وأحدث الحلقات والمسلسلات
	const [moviesRes, epRes, tvRes] = await Promise.all([
		getEmDashCollection("movies", { limit: 30, orderBy: { created_at: "desc" } }).catch(() => ({ entries: [] })),
		getEmDashCollection("episodes", { limit: 30, orderBy: { created_at: "desc" } }).catch(() => ({ entries: [] })),
		getEmDashCollection("tv", { limit: 50 }).catch(() => ({ entries: [] })),
	]);

	const movies: any[] = (moviesRes as any).entries || [];
	const rawEpisodes: any[] = (epRes as any).entries || [];
	const tvSeries: any[] = (tvRes as any).entries || [];

	const feedItems: FeedItem[] = [];

	const stripPrefix = (t: string, prefix: string) =>
		t && t.startsWith(prefix + " ") ? t.slice(prefix.length + 1) : (t ?? "");

	// 2. إضافة الأفلام
	for (const movie of movies) {
		const m = movie.data;
		const cleanTitle = stripPrefix(m.title || movie.id, "فيلم");
		const imgUrl = typeof m.featured_image === "string" ? m.featured_image : m.featured_image?.src;
		feedItems.push({
			title: moviePageTitle({ title: m.title || movie.id, year: m.release, foreign: looksForeign(String(m.title ?? "")) }),
			link: new URL(`/movies/${movie.id}`, siteUrl).href,
			date: m.publishedAt ? new Date(m.publishedAt) : (m.created_at ? new Date(m.created_at) : new Date()),
			description: m.excerpt || m.overview || `مشاهدة وتحميل فيلم ${cleanTitle} بجودة عالية Full HD أونلاين على ${siteTitle}`,
			category: "أفلام",
			image: imgUrl || undefined,
		});
	}

	// 3. إضافة الحلقات مع ربطها التلقائي بمسلسلاتها ومواسمها
	for (const ep of rawEpisodes) {
		const e = ep.data;
		// Slug convention "{series}-season-{n}-episode-{m}"; unknown series are skipped
		// (never fall back to another series — that produced wrong links in the feed).
		const parsed = parseEpisodeSlug(ep.id);
		const matchedSeries = parsed ? tvSeries.find((t: any) => t.id === parsed.series) : undefined;
		if (!parsed || !matchedSeries) continue;
		const seriesSlug = matchedSeries.id;
		const seriesTitle = stripPrefix(matchedSeries.data?.title ?? "مسلسل", "مسلسل");
		const seasonNumber = parsed.season;
		const episodeNumber = e.episode_number ?? 1;
		const fullEpTitle = episodePageTitle({ series: matchedSeries.data?.title ?? seriesTitle, season: seasonNumber, episode: episodeNumber, foreign: looksForeign(String(matchedSeries.data?.title ?? "")) });
		const epLink = new URL(`/tv/${seriesSlug}/season-${seasonNumber}/episode-${episodeNumber}`, siteUrl).href;

		const epImage = (typeof matchedSeries?.data?.featured_image === "string" ? matchedSeries.data.featured_image : matchedSeries?.data?.featured_image?.src);

		feedItems.push({
			title: fullEpTitle,
			link: epLink,
			date: e.publishedAt ? new Date(e.publishedAt) : (e.created_at ? new Date(e.created_at) : new Date()),
			description: `مشاهدة الحلقة ${episodeNumber} من الموسم ${seasonNumber} لمسلسل ${seriesTitle} بجودة فائقة Full HD`,
			category: "حلقات المسلسلات",
			image: epImage || undefined,
		});
	}

	// 4. ترتيب العناصر معاً زمنياً من الأحدث إلى الأقدم
	feedItems.sort((a, b) => b.date.getTime() - a.date.getTime());

	const lastBuild = feedItems[0]?.date ?? new Date(0);

	const itemsXml = feedItems
		.map((item) => {
			const pubDate = item.date.toUTCString();
			const title = escapeXml(item.title);
			const description = escapeXml(item.description);
			const imgUrl = item.image ? escapeXml(item.image) : "";

			const mediaThumbnail = imgUrl
				? `\n      <media:thumbnail url="${imgUrl}" />`
				: "";
			const mediaContent = imgUrl
				? `\n      <media:content url="${imgUrl}" medium="image" />`
				: "";

			return `    <item>
      <title>${title}</title>
      <link>${escapeXml(item.link)}</link>
      <guid isPermaLink="true">${escapeXml(item.link)}</guid>
      <pubDate>${pubDate}</pubDate>
      <category>${escapeXml(item.category)}</category>
      <description>${description}</description>${mediaThumbnail}${mediaContent}
    </item>`;
		})
		.join("\n");

	const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"
  xmlns:atom="http://www.w3.org/2005/Atom"
  xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>${escapeXml(siteTitle)} – آخر الأفلام والحلقات المضافة</title>
    <description>${escapeXml(siteTagline)}</description>
    <link>${siteUrl.href}</link>
    <atom:link href="${new URL("/rss.xml", siteUrl).href}" rel="self" type="application/rss+xml"/>
    <language>${getSiteLocale() ?? "ar"}</language>
    <lastBuildDate>${lastBuild.toUTCString()}</lastBuildDate>
    <ttl>60</ttl>
    <generator>EmDash CMS</generator>
${itemsXml}
  </channel>
</rss>`;

	return new Response(rss, {
		headers: {
			"Content-Type": "application/rss+xml; charset=utf-8",
			"Cache-Control": "public, max-age=3600, s-maxage=86400",
		},
	});
};

const XML_ESCAPE_PATTERNS = [
	[/&/g, "&amp;"],
	[/</g, "&lt;"],
	[/>/g, "&gt;"],
	[/"/g, "&quot;"],
	[/'/g, "&apos;"],
] as const;

function escapeXml(str: string): string {
	let result = str ?? "";
	for (const [pattern, replacement] of XML_ESCAPE_PATTERNS) {
		result = result.replace(pattern, replacement);
	}
	return result;
}
