/**
 * Title rules, applied by the plugin when it IMPORTS or CREATES content:
 *   - no parentheses in any title;
 *   - the release year follows the name, without brackets;
 *   - " مترجم اون لاين" only for FOREIGN movies / series.
 *
 * Two outputs:
 *   entryTitle()  → the stored `title` field ("أوبنهايمر Oppenheimer" for foreign works, "درويش" for Arabic).
 *   *PageTitle()  → the <title> text, written to the entry's SEO Title (the site reads it with getContentSeo()).
 */

export const TRANSLATED_SUFFIX = "مترجم اون لاين";

/** Remove round brackets (ASCII and full-width) and tidy the spaces they leave. */
export function plainTitle(value: unknown): string {
	return (typeof value === "string" ? value : "")
		.replace(/[()（）]/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

/** Append the year unless the title already carries it. */
export function withYear(title: string, year?: string | number | null): string {
	const y = String(year ?? "").match(/\d{4}/)?.[0];
	if (!y) return title;
	return new RegExp(`(^|\\s)${y}(\\s|$)`).test(title) ? title : `${title} ${y}`.trim();
}

export function withPrefix(title: string, prefix: string): string {
	const t = title.trim();
	return t === prefix || t.startsWith(`${prefix} `) ? t : `${prefix} ${t}`.trim();
}

/** Heuristic only for entries with no country data: a Latin-letter title is treated as foreign. */
export const looksForeign = (title: string) => /[A-Za-z]/.test(title);

/**
 * Stored title. Foreign works keep their original (Latin) name after the Arabic one — no brackets:
 * ("أوبنهايمر", "Oppenheimer") → "أوبنهايمر Oppenheimer". Arabic works keep the Arabic name only.
 */
export function entryTitle(opts: { title: string; originalTitle?: string | null; foreign: boolean }): string {
	const ar = plainTitle(opts.title);
	const orig = plainTitle(opts.originalTitle);
	if (!opts.foreign || !orig || !/[A-Za-z]/.test(orig)) return ar;
	if (ar.toLowerCase().includes(orig.toLowerCase())) return ar;
	return `${ar} ${orig}`;
}

const watch = (s: string) => `مشاهدة ${s}`;

export function workPageTitle(opts: { kind: "فيلم" | "مسلسل"; title: string; year?: string | number | null; foreign: boolean }): string {
	const base = watch(withYear(withPrefix(plainTitle(opts.title), opts.kind), opts.year));
	return opts.foreign ? `${base} ${TRANSLATED_SUFFIX}` : base;
}

/** "مشاهدة بريكنج باد Breaking Bad 2008 – الموسم 1، الحلقة 1" (no suffix for seasons / episodes). */
export function episodePageTitle(opts: { series: string; year?: string | number | null; season: number; episode?: number }): string {
	const name = withYear(plainTitle(opts.series), opts.year);
	return watch(`${name} – الموسم ${opts.season}${opts.episode ? `، الحلقة ${opts.episode}` : ""}`);
}

/** Series title as stored: used to build season/episode names ("بريكنج باد Breaking Bad الموسم 1"). */
export const seriesName = plainTitle;

/** Arab countries by ISO 3166-1 alpha-2 (the codes ElCinema uses in /index/work/country/{code}). */
export const ARAB_COUNTRIES = new Set(["dz", "bh", "km", "dj", "eg", "iq", "jo", "kw", "lb", "ly", "mr", "ma", "om", "ps", "qa", "sa", "so", "sd", "sy", "tn", "ae", "ye"]);

/**
 * Origin from ElCinema's country / language links. Arabic when any production country is Arab or
 * the language is Arabic; foreign when country/language data exists and neither is Arabic;
 * null when the page gave no origin at all (the importer then asks the editor).
 */
export function foreignFromOrigin(countries: string[], languages: string[]): boolean | null {
	const c = countries.map((x) => x.toLowerCase());
	const l = languages.map((x) => x.toLowerCase());
	if (c.some((x) => ARAB_COUNTRIES.has(x)) || l.includes("ar")) return false;
	return c.length > 0 || l.length > 0 ? true : null;
}

/** Category term slugs of the site seed. */
export const categorySlug = (collection: "movies" | "tv", foreign: boolean) =>
	`${collection === "movies" ? "movies" : "series"}-${foreign ? "foreign" : "arabic"}`;
