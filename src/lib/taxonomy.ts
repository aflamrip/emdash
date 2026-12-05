import { getEntriesByTerm, getTaxonomyTerms, getTerm } from "emdash";

/**
 * Genres live in ONE shared taxonomy (`genre`, attached to movies + tv — see seed.json).
 * Sites created from older seeds also have `movie_genre` / `tv_genre`; those are used
 * only as a fallback so existing databases keep working.
 */
export type GenreKind = "movie" | "tv";

const legacy = (kind: GenreKind) => `${kind}_genre`;
const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);

export async function genreTerms(kind: GenreKind): Promise<any[]> {
	const shared = list(await getTaxonomyTerms("genre").catch(() => []));
	if (shared.length) return shared;
	return list(await getTaxonomyTerms(legacy(kind)).catch(() => []));
}

export async function genreTerm(kind: GenreKind, slug: string): Promise<any | null> {
	return (
		(await getTerm("genre", slug).catch(() => null)) ??
		(await getTerm(legacy(kind), slug).catch(() => null))
	);
}

export async function genreEntries(collection: string, kind: GenreKind, slug: string): Promise<any[]> {
	const shared = list(await getEntriesByTerm(collection, "genre", slug).catch(() => []));
	if (shared.length) return shared;
	return list(await getEntriesByTerm(collection, legacy(kind), slug).catch(() => []));
}
