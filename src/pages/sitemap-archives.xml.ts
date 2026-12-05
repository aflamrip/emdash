import type { APIRoute } from "astro";
import { getEntriesByTerm, getTaxonomyTerms } from "emdash";
import { genreEntries, genreTerms } from "../lib/taxonomy";
import { urlset, type SitemapUrl } from "../lib/sitemap";

/**
 * Archive pages that no collection sitemap covers: home, listings, genre and category archives.
 * Only archives that really contain works are listed (an empty archive would be a thin page).
 */
export const GET: APIRoute = async ({ site, url }) => {
	const base = site ?? url.origin;
	const abs = (p: string) => new URL(p, base).href;
	const urls: SitemapUrl[] = ["/", "/movies", "/tv", "/people", "/genre", "/category"].map((p) => ({ loc: abs(p) }));

	const [movieGenres, tvGenres, categories] = await Promise.all([genreTerms("movie"), genreTerms("tv"), getTaxonomyTerms("category").catch(() => [])]);
	const checks: Array<Promise<string | null>> = [];
	for (const g of movieGenres) checks.push(genreEntries("movies", "movie", g.slug).then((e) => (e.length ? `/movies/genre/${g.slug}` : null)));
	for (const g of tvGenres) checks.push(genreEntries("tv", "tv", g.slug).then((e) => (e.length ? `/tv/genre/${g.slug}` : null)));
	for (const c of Array.isArray(categories) ? categories : []) {
		const collection = String(c.slug).startsWith("series") ? "tv" : "movies";
		checks.push(getEntriesByTerm(collection, "category", c.slug).then((e: unknown[]) => (Array.isArray(e) && e.length ? `/category/${c.slug}` : null), () => null));
	}
	for (const p of await Promise.all(checks)) if (p) urls.push({ loc: abs(p) });
	return urlset(urls);
};
