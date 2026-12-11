import type { ResolvedOptions } from "../config.ts";
import { isoDuration } from "../shared/duration.ts";
import { fillPath, parseEpisodeSlug, parseSeasonSlug } from "../shared/slug.ts";
import { plainTitle } from "../shared/seo-titles.ts";
import { readRefPage, type Json, type RefEntry } from "../shared/refs.ts";

/**
 * JSON-LD for movies / series / seasons / episodes / people through the documented
 * `page:metadata` hook (plugins → site settings → template base; first contribution per
 * dedupe key wins, so ours replaces the generic BlogPosting/WebSite graph).
 *
 * Needs the page to pass `content: { collection, id, slug }` to createPublicPageContext().
 */

export interface PublicPage {
	url: string;
	path: string;
	kind: "content" | "custom";
	title: string | null;
	pageTitle?: string | null;
	description: string | null;
	canonical: string | null;
	image: string | null;
	content?: { collection: string; id: string; slug: string | null };
	seo?: { ogDescription?: string | null; ogImage?: string | null; robots?: string | null };
	siteUrl?: string;
	siteName?: string;
}

/** The slice of PluginContext this module needs — injectable for tests. */
export interface Ports {
	get(collection: string, id: string): Promise<Json | null>;
	publicUrl(collection: string, id: string): Promise<string | null>;
	terms(collection: string, id: string, taxonomy: string): Promise<string[]>;
}

export interface JsonLdContribution {
	kind: "jsonld";
	id: string;
	graph: Json | Json[];
}

/** Id of the core graph our contribution must replace. */
export const PRIMARY_GRAPH_ID = "primary";

const TYPES = new Set(["movies", "tv", "seasons", "episodes", "people"]);
const MAX_ITEMS = 50;

const text = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const data = (entry: Json | null): Json => (entry?.data && typeof entry.data === "object" ? entry.data : (entry ?? {}));
const isPublished = (entry: Json | null) => {
	const status = data(entry).status ?? entry?.status;
	return status === undefined || status === "published";
};
const compact = <T extends Json>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0))) as T;

export async function buildMetadata(page: PublicPage, ports: Ports, options: ResolvedOptions): Promise<JsonLdContribution | null> {
	if (!options.structuredData || page.kind !== "content" || !page.content || !TYPES.has(page.content.collection)) return null;

	// A noindex page should not advertise rich results: replace the core graph with nothing.
	if (/noindex/i.test(page.seo?.robots ?? "")) return { kind: "jsonld", id: PRIMARY_GRAPH_ID, graph: [] };

	const { collection, id } = page.content;
	const entry = await ports.get(collection, id);
	if (!entry || !isPublished(entry)) return null;

	const origin = page.siteUrl ?? new URL(page.url).origin;
	const abs = (path: string | null | undefined) => (path ? new URL(path, origin).href : undefined);
	const d = data(entry);
	const pageUrl = page.canonical ?? page.url;

	const imageOf = (value: unknown): string | undefined => {
		const src = typeof value === "string" ? value : text((value as Json | null)?.src);
		return src && /^(https?:\/\/|\/)/i.test(src) ? abs(src) : undefined;
	};
	const description = text(page.seo?.ogDescription) ?? text(page.description) ?? text(d.excerpt);
	const image = abs(page.seo?.ogImage ?? page.image) ?? imageOf(d.featured_image);

	// VideoObject (Google video rich results): needs name, thumbnailUrl, uploadDate and a contentUrl.
	// Emitted only when all four are real — never with invented dates or a missing thumbnail.
	const iso = (...vals: unknown[]): string | undefined => {
		for (const v of vals) {
			const t = v instanceof Date ? v.getTime() : typeof v === "string" ? Date.parse(v) : NaN;
			if (Number.isFinite(t)) return new Date(t).toISOString();
		}
		return undefined;
	};
	const uploadDate = iso(d.publishedAt, d.published_at, entry.publishedAt, entry.published_at, d.createdAt, d.created_at, entry.createdAt, entry.created_at);
	const contentUrl = typeof d.video === "string" && /^https?:\/\//i.test(d.video.trim()) ? d.video.trim() : undefined;
	const videoNode = (name: string | undefined): Json | undefined =>
		contentUrl && image && uploadDate && name
			? compact({ "@type": "VideoObject", name, description: description ?? name, thumbnailUrl: image, uploadDate, contentUrl, duration: isoDuration(d.duration), inLanguage: "ar" })
			: undefined;

	const refsOf = (e: Json, field: string): RefEntry[] => readRefPage(e, field).entries.slice(0, MAX_ITEMS);

	const personNodes = async (entries: RefEntry[]): Promise<Json[]> => {
		const out: Json[] = [];
		for (const p of entries) {
			const url = await ports.publicUrl("people", p.id); // null for drafts / unroutable
			if (url && p.title) out.push({ "@type": "Person", name: p.title, url: abs(url) });
		}
		return out;
	};

	const seasonUrl = async (ref: RefEntry): Promise<string | undefined> => {
		const parsed = ref.slug ? parseSeasonSlug(ref.slug) : null;
		if (options.seasonPath && parsed) return abs(fillPath(options.seasonPath, { series: parsed.series, season: parsed.season }));
		return abs(await ports.publicUrl("seasons", ref.id));
	};
	const episodeUrl = async (ref: RefEntry): Promise<string | undefined> => {
		const parsed = ref.slug ? parseEpisodeSlug(ref.slug) : null;
		if (options.episodePath && parsed) return abs(fillPath(options.episodePath, { series: parsed.series, season: parsed.season, episode: parsed.episode }));
		return abs(await ports.publicUrl("episodes", ref.id));
	};

	const s = options.schema;
	let graph: Json | null = null;

	if (collection === "movies") {
		const [director, cast, genre] = await Promise.all([
			personNodes(refsOf(entry, s.movies.director)),
			personNodes(refsOf(entry, s.movies.cast)),
			ports.terms("movies", id, "genre"),
		]);
		graph = compact({
			"@context": "https://schema.org",
			"@type": "Movie",
			name: text(plainTitle(d.title)),
			description,
			image,
			url: pageUrl,
			datePublished: text(d.release),
			duration: isoDuration(d.duration),
			genre,
			inLanguage: "ar",
			director: director[0],
			actor: cast,
			video: videoNode(text(plainTitle(d.title))),
		});
	} else if (collection === "tv") {
		const [director, cast, genre] = await Promise.all([
			personNodes(refsOf(entry, s.tv.director)),
			personNodes(refsOf(entry, s.tv.cast)),
			ports.terms("tv", id, "genre"),
		]);
		const seasons: Json[] = [];
		for (const ref of refsOf(entry, s.tv.seasons)) {
			const season = await ports.get("seasons", ref.id);
			if (!season || !isPublished(season)) continue;
			const url = await seasonUrl({ ...ref, slug: ref.slug ?? text(data(season).slug) });
			if (!url) continue;
			seasons.push(compact({ "@type": "TVSeason", name: text(data(season).title) ?? ref.title, seasonNumber: Number(data(season).season_number) || undefined, url }));
		}
		seasons.sort((a, b) => (a.seasonNumber ?? 0) - (b.seasonNumber ?? 0));
		graph = compact({
			"@context": "https://schema.org",
			"@type": "TVSeries",
			name: text(plainTitle(d.title)),
			description,
			image,
			url: pageUrl,
			datePublished: text(d.release),
			genre,
			inLanguage: "ar",
			numberOfSeasons: seasons.length || undefined,
			director: director[0],
			actor: cast,
			containsSeason: seasons,
		});
	} else if (collection === "seasons") {
		const series = refsOf(entry, s.seasons.tv)[0];
		const episodes: Json[] = [];
		for (const ref of refsOf(entry, s.seasons.episodes)) {
			const ep = await ports.get("episodes", ref.id);
			if (!ep || !isPublished(ep)) continue;
			const url = await episodeUrl({ ...ref, slug: ref.slug ?? text(data(ep).slug) });
			if (!url) continue;
			episodes.push(compact({ "@type": "TVEpisode", name: text(data(ep).title) ?? ref.title, episodeNumber: Number(data(ep).episode_number) || undefined, url }));
		}
		episodes.sort((a, b) => (a.episodeNumber ?? 0) - (b.episodeNumber ?? 0));
		const seriesUrl = series ? abs(await ports.publicUrl("tv", series.id)) : undefined;
		graph = compact({
			"@context": "https://schema.org",
			"@type": "TVSeason",
			name: text(plainTitle(d.title)),
			description,
			image,
			url: pageUrl,
			seasonNumber: Number(d.season_number) || undefined,
			numberOfEpisodes: episodes.length || undefined,
			partOfSeries: series && seriesUrl ? { "@type": "TVSeries", name: series.title, url: seriesUrl } : undefined,
			episode: episodes,
		});
	} else if (collection === "episodes") {
		const season = refsOf(entry, s.episodes.season)[0];
		let seasonNode: Json | undefined;
		let seriesNode: Json | undefined;
		if (season) {
			const seasonUrlValue = await seasonUrl(season);
			seasonNode = seasonUrlValue ? compact({ "@type": "TVSeason", name: season.title, url: seasonUrlValue }) : undefined;
			const seasonEntry = await ports.get("seasons", season.id);
			const series = seasonEntry ? refsOf(seasonEntry, s.seasons.tv)[0] : undefined;
			const seriesUrl = series ? abs(await ports.publicUrl("tv", series.id)) : undefined;
			seriesNode = series && seriesUrl ? { "@type": "TVSeries", name: series.title, url: seriesUrl } : undefined;
		}
		graph = compact({
			"@context": "https://schema.org",
			"@type": "TVEpisode",
			name: text(plainTitle(d.title)),
			description,
			image,
			url: pageUrl,
			episodeNumber: Number(d.episode_number) || undefined,
			duration: isoDuration(d.duration),
			inLanguage: "ar",
			partOfSeason: seasonNode,
			partOfSeries: seriesNode,
			video: videoNode(text(plainTitle(d.title))),
		});
	} else if (collection === "people") {
		graph = compact({ "@context": "https://schema.org", "@type": "Person", name: text(plainTitle(d.title)), description, image, url: pageUrl });
	}

	if (!graph) return null;
	// The graph replaces EmDash's generic one, so say what the page is part of.
	graph = compact({
		...graph,
		mainEntityOfPage: pageUrl,
		isPartOf: compact({ "@type": "WebSite", url: abs("/"), name: text(page.siteName) }),
	});
	return { kind: "jsonld", id: PRIMARY_GRAPH_ID, graph };
}

/** Adapt PluginContext to Ports. Everything optional: a missing capability degrades gracefully. */
export function portsFromContext(ctx: any): Ports {
	return {
		get: async (collection, id) => {
			try {
				return (await ctx.content?.get?.(collection, id)) ?? null;
			} catch {
				return null;
			}
		},
		publicUrl: async (collection, id) => {
			try {
				return (await ctx.content?.getPublicUrl?.(collection, id)) ?? null;
			} catch {
				return null;
			}
		},
		terms: async (collection, id, taxonomy) => {
			try {
				const terms = await ctx.taxonomies?.getEntryTerms?.(collection, id, taxonomy);
				return (Array.isArray(terms) ? terms : []).map((t: Json) => text(t?.label) ?? text(t?.name)).filter((x): x is string => !!x);
			} catch {
				return [];
			}
		},
	};
}
