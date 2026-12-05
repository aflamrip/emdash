import type { APIRoute } from "astro";
import { collectUrls, urlset } from "../lib/sitemap";
import { parseEpisodeSlug } from "../lib/media";

/**
 * Episodes live at /tv/{series}/season-{n}/episode-{m}, which EmDash's urlPattern
 * ("/episodes/{slug}") cannot express — so its generated sitemap would list 404 URLs.
 * This route replaces /sitemap-episodes.xml with the real URLs (slug convention
 * "{series}-season-{n}-episode-{m}").
 */
export const GET: APIRoute = async ({ site, url }) =>
	urlset(
		await collectUrls(
			"episodes",
			(slug) => {
				const p = parseEpisodeSlug(slug);
				return p ? `/tv/${p.series}/season-${p.season}/episode-${p.episode}` : null;
			},
			site ?? url.origin,
		),
	);
