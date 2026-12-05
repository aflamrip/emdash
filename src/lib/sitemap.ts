import { getEmDashCollection } from "emdash";

export interface SitemapUrl {
	loc: string;
	lastmod?: string;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function urlset(urls: SitemapUrl[]): Response {
	const body = urls
		.map((u) => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}</url>`)
		.join("\n");
	return new Response(
		`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>`,
		{ headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } },
	);
}

/**
 * Collect published entries of a collection (up to `max`, default = one sitemap page of 2,000)
 * and map each to its REAL public URL. Entries `map` returns null for are skipped.
 */
export async function collectUrls(
	collection: string,
	map: (slug: string) => string | null,
	siteUrl: URL | string,
	max = 2000,
): Promise<SitemapUrl[]> {
	const out: SitemapUrl[] = [];
	let cursor: string | undefined;
	do {
		const res = await getEmDashCollection(collection, { limit: 100, orderBy: { created_at: "asc" }, cursor });
		for (const e of res.entries ?? []) {
			const path = map(e.id);
			if (!path) continue;
			const upd = e.data?.updatedAt;
			out.push({ loc: new URL(path, siteUrl).href, lastmod: upd instanceof Date ? upd.toISOString() : undefined });
		}
		cursor = res.nextCursor;
	} while (cursor && out.length < max);
	return out.slice(0, max);
}
