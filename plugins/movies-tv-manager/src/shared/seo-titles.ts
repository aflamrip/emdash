/**
 * Page-title rules — ONE source of truth, imported by the plugin (importer preview) and by the
 * site (src/lib/titles.ts), so what you preview at import is exactly what the page shows.
 *
 *  Arabic movie    فيلم اسد 2026 كامل
 *  Foreign movie   فيلم Crawlers 2026 مترجم
 *  Arabic series   مسلسل عنبر الموت كامل
 *  Arabic season   مسلسل عنبر الموت كامل العدد الموسم الثالث
 *  Arabic episode  مسلسل عنبر الموت الحلقة 1 الاولى            (+ "الموسم الثاني" from season 2 on)
 *  Foreign series  مسلسل Nocturne مترجم كامل
 *  Foreign season  مسلسل Dexter: Resurrection الموسم الثاني مترجم كامل
 *  Foreign episode مسلسل Dexter: Resurrection الموسم الثاني الحلقة 1 الاولى مترجمة
 *
 * Foreign works are named by their ORIGINAL (Latin) name; Arabic works by their Arabic name.
 * No parentheses anywhere. Movies carry the year; series, seasons and episodes do not.
 */

/** Remove round brackets (ASCII and full-width) and tidy the spaces they leave. */
export function plainTitle(value: unknown): string {
	return (typeof value === "string" ? value : "")
		.replace(/[()（）]/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

const hasLatin = (s: string) => /[A-Za-z]/.test(s);
const hasArabic = (s: string) => /[\u0600-\u06ff]/u.test(s);

/** Heuristic for entries without category/country data: a Latin-letter title is treated as foreign. */
export const looksForeign = (title: string) => hasLatin(title);

/** "الضباب The Mist" → "The Mist"; "Dexter: Resurrection" stays; no Latin letters → unchanged. */
export function latinName(value: unknown): string {
	const tokens = plainTitle(value).split(" ").filter(Boolean);
	const first = tokens.findIndex(hasLatin);
	if (first < 0) return tokens.join(" ");
	let last = tokens.length - 1;
	while (last > first && !hasLatin(tokens[last]) && hasArabic(tokens[last])) last -= 1;
	return tokens.slice(first, last + 1).join(" ");
}

/** The name used in page titles, without a leading "فيلم" / "مسلسل". */
export function workName(title: unknown, foreign: boolean): string {
	let name = foreign ? latinName(title) : plainTitle(title);
	name = name.replace(/^(?:فيلم|مسلسل)\s+/u, "");
	return name.trim();
}

/** Append the year unless the name already carries it. */
export function withYear(name: string, year?: string | number | null): string {
	const y = String(year ?? "").match(/\d{4}/)?.[0];
	if (!y) return name;
	return new RegExp(`(^|\\s)${y}(\\s|$)`).test(name) ? name : `${name} ${y}`.trim();
}

/* ---------------- Arabic ordinals (spelled without hamza, as the site titles are) ---------------- */

const UNITS_M = ["", "الاول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن", "التاسع", "العاشر"];
const UNITS_F = ["", "الاولى", "الثانية", "الثالثة", "الرابعة", "الخامسة", "السادسة", "السابعة", "الثامنة", "التاسعة", "العاشرة"];
const BASE_M = ["", "الحادي", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن", "التاسع"];
const BASE_F = ["", "الحادية", "الثانية", "الثالثة", "الرابعة", "الخامسة", "السادسة", "السابعة", "الثامنة", "التاسعة"];
const TENS = ["", "", "العشرون", "الثلاثون", "الاربعون", "الخمسون", "الستون", "السبعون", "الثمانون", "التسعون"];

/** 1..99 as an Arabic ordinal word; beyond that the plain number. */
export function ordinalAr(n: number, gender: "m" | "f" = "m"): string {
	if (!Number.isInteger(n) || n < 1) return String(n);
	const f = gender === "f";
	if (n <= 10) return (f ? UNITS_F : UNITS_M)[n];
	if (n < 20) return `${(f ? BASE_F : BASE_M)[n - 10]} ${f ? "عشرة" : "عشر"}`;
	if (n < 100) {
		const unit = n % 10;
		const tens = TENS[Math.floor(n / 10)];
		return unit === 0 ? tens : `${(f ? BASE_F : BASE_M)[unit]} و${tens}`;
	}
	return String(n);
}

/* ---------------- titles ---------------- */

const TRANSLATED = "مترجم";

export function moviePageTitle(o: { title: unknown; year?: string | number | null; foreign: boolean }): string {
	return `فيلم ${withYear(workName(o.title, o.foreign), o.year)} ${o.foreign ? TRANSLATED : "كامل"}`.replace(/\s+/g, " ").trim();
}

export function seriesPageTitle(o: { title: unknown; foreign: boolean }): string {
	return `مسلسل ${workName(o.title, o.foreign)} ${o.foreign ? `${TRANSLATED} كامل` : "كامل"}`.replace(/\s+/g, " ").trim();
}

export function seasonPageTitle(o: { series: unknown; season: number; foreign: boolean }): string {
	const name = workName(o.series, o.foreign);
	const season = `الموسم ${ordinalAr(o.season)}`;
	return o.foreign ? `مسلسل ${name} ${season} ${TRANSLATED} كامل` : `مسلسل ${name} كامل العدد ${season}`;
}

/** Season 1 is not named (a one-season series reads naturally); from season 2 on it is, so titles stay unique. */
export function episodePageTitle(o: { series: unknown; season: number; episode: number; foreign: boolean }): string {
	const name = workName(o.series, o.foreign);
	const season = o.season > 1 ? ` الموسم ${ordinalAr(o.season)}` : "";
	return `مسلسل ${name}${season} الحلقة ${o.episode} ${ordinalAr(o.episode, "f")}${o.foreign ? ` ${TRANSLATED}ة` : ""}`.replace(/\s+/g, " ").trim();
}

/* ---------------- stored title + origin (importer) ---------------- */

/**
 * Stored `title` field. Foreign works keep the Arabic name AND the original name, without brackets
 * ("الضباب The Mist") so admin lists stay readable; page titles then use only the Latin part.
 */
export function entryTitle(opts: { title: string; originalTitle?: string | null; foreign: boolean }): string {
	const ar = plainTitle(opts.title);
	const orig = plainTitle(opts.originalTitle);
	if (!opts.foreign || !orig || !hasLatin(orig)) return ar;
	if (ar.toLowerCase().includes(orig.toLowerCase())) return ar;
	return `${ar} ${orig}`;
}

/** Arab countries by ISO 3166-1 alpha-2 (the codes ElCinema uses in /index/work/country/{code}). */
export const ARAB_COUNTRIES = new Set(["dz", "bh", "km", "dj", "eg", "iq", "jo", "kw", "lb", "ly", "mr", "ma", "om", "ps", "qa", "sa", "so", "sd", "sy", "tn", "ae", "ye"]);

/**
 * Origin from ElCinema's country / language links. Arabic when any production country is Arab or
 * the language is Arabic; foreign when origin data exists and neither is Arabic; null when the page
 * gave no origin at all (the importer then asks the editor).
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

/** Foreign when a category term says so (slug or label); title script only when there is no category. */
export function isForeignWork(input: { categories?: Array<{ slug?: string; label?: string }>; title?: string }): boolean {
	for (const c of input.categories ?? []) {
		const key = `${c.slug ?? ""} ${c.label ?? ""}`.toLowerCase();
		if (/foreign|أجنب|مترجم/.test(key)) return true;
		if (/arabic|عرب/.test(key)) return false;
	}
	return looksForeign(input.title ?? "");
}

/* ---------------- on-page headings and text (same rules, same name) ---------------- */

const kindWord = (kind: "movie" | "tv") => (kind === "movie" ? "فيلم" : "مسلسل");

/** "قصة فيلم أسد" / "قصة مسلسل جعفر العمدة" */
export const synopsisHeading = (kind: "movie" | "tv", name: string) => `قصة ${kindWord(kind)} ${name}`;
/** "طاقم عمل فيلم أسد" / "طاقم عمل مسلسل جعفر العمدة" */
export const castHeading = (kind: "movie" | "tv", name: string) => `طاقم عمل ${kindWord(kind)} ${name}`;
/** "آراء وتقييمات مشاهدي فيلم أسد" */
export const movieReviewsHeading = (name: string) => `آراء وتقييمات مشاهدي فيلم ${name}`;
/** "آراء وتقييمات مشاهدي مسلسل جعفر العمدة الحلقة 1" */
export const episodeReviewsHeading = (name: string, episode: number) => `آراء وتقييمات مشاهدي مسلسل ${name} الحلقة ${episode}`;
/** "حلقات مسلسل جعفر العمدة الموسم 1" */
export const seasonEpisodesHeading = (name: string, season: number) => `حلقات مسلسل ${name} الموسم ${season}`;

/**
 * Paragraph under the episode player:
 * "ملخص أحداث مسلسل جعفر العمدة الحلقة 1 مع اضافة مشاهدة وتحميل جميع حلقات مسلسل جعفر العمدة
 *  jaafar-el-omda الموسم الاول مسلسلات عربية 2026 على موقع معاك سيما."
 */
export function episodeSummary(o: { name: string; episode: number; seriesSlug: string; season: number; categoryLabel?: string; year?: string | number | null; siteName: string }): string {
	const year = String(o.year ?? "").match(/\d{4}/)?.[0] ?? "";
	return [
		`ملخص أحداث مسلسل ${o.name} الحلقة ${o.episode} مع اضافة مشاهدة وتحميل جميع حلقات مسلسل ${o.name} ${o.seriesSlug} الموسم ${ordinalAr(o.season)}`,
		o.categoryLabel?.trim() ?? "",
		year,
		`على موقع ${o.siteName}.`,
	]
		.filter(Boolean)
		.join(" ")
		.replace(/\s+/g, " ");
}
