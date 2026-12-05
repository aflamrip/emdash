import type { APIRoute } from "astro";
import { collectUrls, urlset } from "../lib/sitemap";

/** Seasons live at /tv/{series}/season-{n} (slug convention "{series}-season-{n}"). */
export const GET: APIRoute = async ({ site, url }) =>
	urlset(
		await collectUrls(
			"seasons",
			(slug) => {
				const m = /^(.+)-season-(\d+)$/.exec(slug);
				return m ? `/tv/${m[1]}/season-${m[2]}` : null;
			},
			site ?? url.origin,
		),
	);
