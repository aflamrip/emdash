import { transliterateName } from "./translit.ts";

/**
 * Slug conventions. The SITE routes depend on them:
 *   season  → "{series}-season-{n}"            → /tv/{series}/season-{n}
 *   episode → "{series}-season-{n}-episode-{m}" → /tv/{series}/season-{n}/episode-{m}
 */

export function slugifyAscii(value: string): string {
	return value
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/&/g, " and ")
		.replace(/[’']/g, "")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
}

export const seasonSlug = (series: string, season: number) => `${series}-season-${season}`;
export const episodeSlug = (series: string, season: number, episode: number) =>
	`${series}-season-${season}-episode-${episode}`;

export function parseSeasonSlug(slug: string): { series: string; season: number } | null {
	const m = /^(.+)-season-(\d+)$/.exec(slug);
	return m ? { series: m[1], season: Number(m[2]) } : null;
}

export function parseEpisodeSlug(slug: string): { series: string; season: number; episode: number } | null {
	const m = /^(.+)-season-(\d+)-episode-(\d+)$/.exec(slug);
	return m ? { series: m[1], season: Number(m[2]), episode: Number(m[3]) } : null;
}

/** Fill "{series}", "{season}", "{episode}" placeholders. */
export function fillPath(template: string, parts: { series: string; season?: number; episode?: number }): string {
	return template
		.replace("{series}", parts.series)
		.replace("{season}", String(parts.season ?? ""))
		.replace("{episode}", String(parts.episode ?? ""));
}

/**
 * Slug for a person, in this order: an English name (typed or transliterated) → the ASCII slug
 * ElCinema uses in the person URL → a stable hash (last resort, so the URL is never empty).
 */
export function personSlug(person: { name: string; englishName?: string; slugSource?: string; sourceId?: string }): string {
	const fromEnglish = slugifyAscii(person.englishName?.trim() || transliterateName(person.name));
	if (fromEnglish.length >= 3) return fromEnglish;
	const source = person.slugSource?.trim();
	const fromSource = source && !/^\d+$/.test(source) ? slugifyAscii(source) : "";
	if (fromSource) return fromSource;
	let hash = 2166136261;
	for (const ch of `${person.sourceId ?? ""}:${person.name}`) {
		hash ^= ch.codePointAt(0) ?? 0;
		hash = Math.imul(hash, 16777619);
	}
	return `person-${(hash >>> 0).toString(36)}`;
}
