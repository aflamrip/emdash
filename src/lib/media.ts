/**
 * Shared helpers for media entries (movies / tv / episodes / people).
 * Pure functions, no runtime JS shipped to the client.
 */

export const PLACEHOLDER_POSTER = "/placeholder-poster.svg";

type ImageField = string | { src?: string; alt?: string } | null | undefined;

/** Real image URL or undefined (use for JSON-LD / og:image — never a fake one). */
export function imageSrc(image: ImageField): string | undefined {
	if (!image) return undefined;
	const src = typeof image === "string" ? image : image.src;
	return src || undefined;
}

/** Image URL for visible UI: falls back to the local placeholder. */
export function posterOf(image: ImageField): string {
	return imageSrc(image) ?? PLACEHOLDER_POSTER;
}

export function imageAlt(image: ImageField, fallback: string): string {
	return typeof image === "object" && image?.alt ? image.alt : fallback;
}

/** Absolute URL on the site origin. */
export function absoluteUrl(path: string, site: URL | undefined, origin: string): string {
	return new URL(path, site ?? origin).href;
}

/** ISO-8601 duration for schema.org from minutes. */
export function isoDuration(minutes?: number | null): string | undefined {
	return minutes ? `PT${minutes}M` : undefined;
}

/** "فيلم X" without doubling the prefix when the title already starts with it. */
export function withPrefix(title: string | undefined, prefix: string): string {
	const t = (title ?? "").trim();
	return t.startsWith(`${prefix} `) ? t : `${prefix} ${t}`.trim();
}

/** "{series}-season-{n}-episode-{m}" → parts (null when the slug is off-convention). */
export function parseEpisodeSlug(slug: string): { series: string; season: number; episode: number } | null {
	const m = /^(.+)-season-(\d+)-episode-(\d+)$/.exec(slug);
	return m ? { series: m[1], season: Number(m[2]), episode: Number(m[3]) } : null;
}
