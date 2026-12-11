import { parse } from "node-html-parser";
import { minutesFrom } from "../shared/duration.ts";
import { clean } from "../shared/text.ts";
import { parseCredits, parseSynopsis, type Token } from "../shared/credits.ts";
import { splitSeasonSuffix } from "../shared/seasons.ts";
import { foreignFromOrigin } from "../shared/seo-titles.ts";
import { parsePersonEnglishName, personPageUrl } from "../shared/person.ts";

export interface ElCinemaPerson {
	name: string;
	/** Transient slug source only; never stored as a content field. */
	slugSource?: string;
	sourceId?: string;
	/** From the person's own ElCinema page; absent when the page could not be read. */
	englishName?: string;
}

export interface WorkPreview {
	collection: "movies" | "tv";
	sourceId: string;
	sourceUrl: string;
	title: string;
	/** Title without a trailing season marker ("Dexter S2" → "Dexter"). Equals `title` when none. */
	seriesTitle: string;
	/** Season number when ElCinema models this work as one season of a series ("S2", "الموسم الثاني"). */
	seasonHint: number | null;
	/** Original (Latin) title without a season marker. */
	seriesOriginalTitle: string | null;
	/** true = foreign, false = Arabic, null = the page gave no country/language. */
	foreign: boolean | null;
	countries: string[];
	languages: string[];
	originalTitle: string | null;
	release: string | null;
	duration: number | null;
	excerpt: string | null;
	posterUrl: string | null;
	genres: string[];
	director: ElCinemaPerson | null;
	people: ElCinemaPerson[];
}

export type HttpFetch = (url: string, init?: RequestInit) => Promise<Response>;
export interface Limits {
	maxHtmlBytes: number;
	maxPosterBytes: number;
}

const PAGE_HOSTS = new Set(["elcinema.com", "www.elcinema.com"]);
export const isImageHost = (host: string) =>
	host === "elcinema.com" || host === "www.elcinema.com" || host === "cdn.elcinema.com" || /^media\d*\.elcinema\.com$/.test(host);
const MAX_TITLE = 240;
const MAX_CAST = 5;
const MAX_HOPS = 3;
const UA = "Mozilla/5.0 (compatible; Ma3akCatalogImporter/0.5)";

/* ---------- input ---------- */

function assertHttps(url: URL, allowed: (host: string) => boolean, message: string) {
	if (url.protocol !== "https:" || (url.port !== "" && url.port !== "443") || url.username || url.password || !allowed(url.hostname.toLowerCase())) {
		throw new Error(message);
	}
}

export function normalizeWorkInput(raw: string): URL {
	const value = raw.trim();
	const id = value.match(/^\d{3,20}$/)?.[0];
	let url: URL;
	try {
		url = new URL(id ? `https://elcinema.com/work/${id}/` : value);
	} catch {
		throw new Error("أدخل رابط ElCinema صحيحًا أو رقم ID رقميًا.");
	}
	assertHttps(url, (h) => PAGE_HOSTS.has(h), "مسموح فقط بروابط HTTPS من elcinema.com.");
	if (!/^\/work\/\d+\/?$/.test(url.pathname)) throw new Error("الرابط يجب أن يكون لصفحة عمل بصيغة /work/{id}/.");
	url.search = "";
	url.hash = "";
	return url;
}

/* ---------- parsing ---------- */

type Root = ReturnType<typeof parse>;
type Obj = Record<string, unknown>;

const listify = <T>(v: T | T[] | null | undefined): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);
const str = (v: unknown) => clean(v);

function cleanTitle(value: string): string {
	return value
		.replace(/\s*[|–—-]\s*ElCinema.*$/i, "")
		.replace(/\s*[|–—-]\s*السينما\.كوم.*$/i, "")
		.replace(/\s*\((?:19|20|21)\d{2}\).*$/, "")
		.trim()
		.slice(0, MAX_TITLE);
}

/** Heading "أسد (2026) Asad" / "The Mist (2007) الضباب": the year sits between the two names. */
function splitHeading(value: string): { title: string; originalTitle: string | null; year: string | null } {
	const heading = str(value);
	const m = heading.match(/^(.*?)\s*\(((?:19|20|21)\d{2})\)\s*(.*?)$/);
	if (!m) return { title: heading, originalTitle: null, year: null };
	const left = str(m[1]);
	const right = str(m[3]);
	const leftAr = /[\u0600-\u06ff]/u.test(left);
	const rightAr = /[\u0600-\u06ff]/u.test(right);
	if (leftAr && right && !rightAr) return { title: left, originalTitle: right, year: m[2] };
	if (!leftAr && rightAr) return { title: right, originalTitle: left || null, year: m[2] };
	return { title: left || right, originalTitle: right || null, year: m[2] };
}

const yearFrom = (...values: string[]) => {
	for (const v of values) {
		const m = v.match(/(?:19|20|21)\d{2}/);
		if (m) return m[0];
	}
	return null;
};

function jsonLdNodes(root: Root): Obj[] {
	const out: Obj[] = [];
	const walk = (v: unknown) => {
		if (Array.isArray(v)) return v.forEach(walk);
		if (!v || typeof v !== "object") return;
		const o = v as Obj;
		out.push(o);
		for (const key of ["@graph", "mainEntity", "itemListElement"]) if (o[key]) walk(o[key]);
	};
	for (const node of root.querySelectorAll("script[type='application/ld+json']")) {
		const raw = node.textContent.trim();
		if (!raw) continue;
		try {
			walk(JSON.parse(raw));
		} catch {
			/* malformed structured data: fall back to the visible page */
		}
	}
	return out;
}

/** Flatten the page (document order) into text + person-link tokens for the pure parsers. */
function tokenize(root: Root): Token[] {
	const out: Token[] = [];
	const walk = (node: any) => {
		if (node.nodeType === 3) {
			const v = String(node.text ?? node.rawText ?? "").replace(/\s+/g, " ").trim();
			if (v) out.push({ t: "text", v });
			return;
		}
		if (node.nodeType !== 1) return;
		const tag = String(node.rawTagName ?? node.tagName ?? "").toLowerCase();
		if (tag === "script" || tag === "style" || tag === "noscript") return;
		if (tag === "a") {
			const href = String(node.getAttribute?.("href") ?? "");
			if (/\/(?:person|actor|artist)\/\d+/i.test(href)) {
				const name = str(node.text);
				if (name) out.push({ t: "person", name, href });
				return;
			}
		}
		for (const child of node.childNodes ?? []) walk(child);
	};
	walk(root);
	return out;
}

function firstText(root: Root, selectors: string[]): string {
	for (const selector of selectors) {
		const node = root.querySelector(selector);
		const v = str(node?.getAttribute("content") ?? node?.getAttribute("datetime") ?? node?.textContent ?? "");
		if (v) return v;
	}
	return "";
}

/** Category link (1 = film, 3 = series) is authoritative: og:type says "video.movie" for series too. */
function collectionOf(root: Root, work: Obj): "movies" | "tv" {
	for (const a of root.querySelectorAll('a[href*="/index/work/category/"]')) {
		const id = str(a.getAttribute("href")).match(/\/index\/work\/category\/(\d+)/)?.[1];
		const label = str(a.textContent).toLocaleLowerCase("ar");
		if (id === "1" || /^(فيلم|movie|film)$/i.test(label)) return "movies";
		if (id === "3" || /^(مسلسل|series|tv series)$/i.test(label)) return "tv";
	}
	const types = listify(work["@type"]).map((t) => String(t).toLowerCase());
	if (types.includes("movie")) return "movies";
	if (types.some((t) => ["tvseries", "tvseason", "tvepisode"].includes(t))) return "tv";
	const li = root.querySelectorAll("li").map((n: any) => str(n.textContent)).find((v: string) => /^(فيلم|مسلسل|movie|film|series)$/i.test(v));
	if (li && /^(فيلم|movie|film)$/i.test(li)) return "movies";
	if (li && /^(مسلسل|series)$/i.test(li)) return "tv";
	throw new Error("لم أستطع تحديد نوع العمل من بيانات ElCinema (فيلم أو مسلسل). لم يتم إنشاء أي محتوى.");
}

function runtime(root: Root, work: Obj): number | null {
	const candidates = [
		str(work.duration),
		str(root.querySelector("[data-duration]")?.getAttribute("data-duration")),
		firstText(root, ["meta[itemprop='duration']", "[itemprop='duration']", "meta[property='video:duration']", "[data-duration]", ".duration", ".runtime", ".running-time", ".work-duration"]),
	];
	// The header shows a bare list item: "120 دقيقة" / "45 دقيقة".
	for (const li of root.querySelectorAll("li")) {
		const v = str(li.textContent);
		if (/^\d{1,3}\s*(?:دقيقة|دقائق|minutes?)$/i.test(v)) candidates.unshift(v);
	}
	for (const node of root.querySelectorAll("tr, li, dt, dd, p")) {
		const m = str(node.textContent).match(/(?:مدة\s*(?:العرض|الفيلم|المسلسل)?|المدة|runtime|running\s*time|duration|length)\s*[:：-]?\s*(.+)$/i);
		if (m?.[1]) candidates.push(m[1]);
	}
	return candidates.map(minutesFrom).find((v) => v !== null && v > 0) ?? null;
}

export function parseWork(html: string, sourceUrl: URL, opts: { importSynopsis?: boolean } = {}): WorkPreview {
	const root = parse(html, { comment: false, blockTextElements: { script: true, style: true, noscript: true } });
	const nodes = jsonLdNodes(root);
	const work = nodes.find((n) => listify(n["@type"]).map((t) => String(t).toLowerCase()).some((t) => ["movie", "tvseries", "creativework", "videoobject"].includes(t))) ?? nodes[0] ?? {};

	const collection = collectionOf(root, work);
	const meta = (selector: string) => str(root.querySelector(selector)?.getAttribute("content"));
	const headingRaw = firstText(root, ["h1", "[itemprop='name']", ".work-title"]) || str(work.name) || meta("meta[property='og:title']");
	const heading = splitHeading(headingRaw);
	const title = cleanTitle(heading.title);
	if (!title) throw new Error("لم أستطع استخراج عنوان العمل من صفحة ElCinema.");

	const originalTitle =
		firstText(root, ["[itemprop='alternateName']", ".original-title", ".english-title"]) ||
		str(work.alternateName) ||
		heading.originalTitle ||
		(str(work.name) && str(work.name) !== title ? str(work.name) : null);

	// Season marker may be in either the Arabic or the original title ("Dexter S2").
	const split = collection === "tv" ? [splitSeasonSuffix(title), originalTitle ? splitSeasonSuffix(originalTitle) : null] : [];
	const seasonHint = split.map((x) => x?.season ?? null).find((n): n is number => !!n) ?? null;
	const seriesTitle = seasonHint ? (split[0]?.season ? split[0].base : title) : title;
	const seriesOriginalTitle = originalTitle ? (collection === "tv" ? splitSeasonSuffix(originalTitle).base : originalTitle) : null;

	// Origin: production countries / languages are links (…/index/work/country/us, …/language/en).
	const codes = (selector: string, re: RegExp): string[] => [...new Set<string>(root.querySelectorAll(selector).map((a: any) => String(a.getAttribute("href") ?? "").match(re)?.[1]?.toLowerCase() ?? "").filter(Boolean))];
	const countries = codes('a[href*="/index/work/country/"]', /\/index\/work\/country\/([a-z]{2})(?:[/?#]|$)/i);
	const languages = codes('a[href*="/index/work/language/"]', /\/index\/work\/language\/([a-z]{2,3})(?:[/?#]|$)/i);

	const release = yearFrom(
		heading.year ?? "",
		str(work.datePublished),
		root.querySelector("a[href*='/index/work/release_year/']")?.getAttribute("href") ?? "",
		firstText(root, ["[itemprop='datePublished']", ".release-year"]),
	);

	// og:image is the poster (320 px wide). The h1 thumbnail is the same file at 315×420.
	const poster = [
		...listify(work.image).map((i) => (typeof i === "string" ? i : i && typeof i === "object" ? str((i as Obj).url ?? (i as Obj).contentUrl) : "")),
		meta("meta[property='og:image']"),
		meta("meta[name='twitter:image']"),
		str(root.querySelector(".poster img, .work-poster img")?.getAttribute("src")),
	].find(Boolean);

	const tokens = tokenize(root);
	const credits = parseCredits(tokens);

	// Header shows the first genre only; the details block lists them all — take the union.
	const genres: string[] = [...new Set<string>(root.querySelectorAll('a[href*="/index/work/genre/"]').map((n: any) => str(n.textContent)).filter(Boolean))];

	// No boilerplate fallback: the page's meta description is just "فيلم - … مشاهدة اونلاين…".
	const excerpt = opts.importSynopsis === false ? null : parseSynopsis(tokens) ?? (str(work.description) || null);

	return {
		collection,
		sourceId: sourceUrl.pathname.match(/\/work\/(\d+)/)?.[1] ?? "",
		sourceUrl: sourceUrl.toString(),
		title,
		seriesTitle,
		seasonHint,
		seriesOriginalTitle,
		foreign: foreignFromOrigin(countries, languages),
		countries,
		languages,
		originalTitle,
		release,
		duration: runtime(root, work),
		excerpt,
		posterUrl: poster ? new URL(poster, sourceUrl).toString() : null,
		genres,
		director: credits.director,
		people: credits.cast,
	};
}

/* ---------- network (ctx.http.fetch: restricted to allowedHosts) ---------- */

const isRedirect = (s: number) => [301, 302, 303, 307, 308].includes(s);

async function boundedBytes(res: Response, max: number, label: string): Promise<Uint8Array> {
	const bytes = new Uint8Array(await res.arrayBuffer());
	if (bytes.byteLength === 0 || bytes.byteLength > max) throw new Error(`${label} فارغ أو أكبر من الحد المسموح.`);
	return bytes;
}

/** GET with manual redirects; every hop must satisfy the same host rules. */
async function getFollowing(start: URL, allowed: (host: string) => boolean, http: HttpFetch, headers: Record<string, string>, hopMessage: string): Promise<Response> {
	let current = new URL(start);
	for (let hop = 0; hop <= MAX_HOPS; hop += 1) {
		assertHttps(current, allowed, hopMessage);
		const res = await http(current.toString(), { method: "GET", redirect: "manual", headers });
		if (!isRedirect(res.status)) return res;
		const location = res.headers.get("location");
		if (!location || hop === MAX_HOPS) throw new Error("تجاوز المصدر عدد التحويلات المسموح.");
		current = new URL(location, current);
	}
	throw new Error("تعذر الوصول إلى المصدر.");
}

export async function previewWork(rawUrl: string, limits: Limits, http: HttpFetch, opts: { importSynopsis?: boolean } = {}): Promise<WorkPreview> {
	const url = normalizeWorkInput(rawUrl);
	const res = await getFollowing(url, (h) => PAGE_HOSTS.has(h), http, { "User-Agent": UA, Accept: "text/html,application/xhtml+xml", "Accept-Language": "ar,en;q=0.8" }, "إعادة توجيه صفحة العمل إلى مضيف غير مسموح.");
	if (!res.ok) throw new Error(`تعذر جلب صفحة ElCinema (HTTP ${res.status}).`);
	const html = new TextDecoder("utf-8").decode(await boundedBytes(res, limits.maxHtmlBytes, "صفحة ElCinema"));
	return parseWork(html, url, opts);
}

/** One GET of /person/{id}/ → the Latin name in its heading (null when the page has none). */
export async function fetchPersonEnglishName(id: string, limits: Limits, http: HttpFetch): Promise<string | null> {
	if (!/^\d{3,20}$/.test(id)) return null;
	const res = await getFollowing(new URL(personPageUrl(id)), (h) => PAGE_HOSTS.has(h), http, { "User-Agent": UA, Accept: "text/html", "Accept-Language": "ar,en;q=0.8" }, "إعادة توجيه صفحة الشخص إلى مضيف غير مسموح.");
	if (!res.ok) return null;
	return parsePersonEnglishName(new TextDecoder("utf-8").decode(await boundedBytes(res, limits.maxHtmlBytes, "صفحة الشخص")));
}

export function sniffImageMime(b: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
	if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
	if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "image/png";
	if (b.length >= 12 && String.fromCharCode(...b.subarray(0, 4)) === "RIFF" && String.fromCharCode(...b.subarray(8, 12)) === "WEBP") return "image/webp";
	return null;
}

export async function downloadPoster(posterUrl: string, limits: Limits, http: HttpFetch): Promise<{ bytes: Uint8Array; mime: "image/jpeg" | "image/png" | "image/webp" }> {
	let url: URL;
	try {
		url = new URL(posterUrl);
	} catch {
		throw new Error("رابط البوستر غير صالح.");
	}
	const res = await getFollowing(url, isImageHost, http, { "User-Agent": UA }, "مصدر البوستر أو إعادة توجيهه خارج نطاق ElCinema المسموح.");
	if (!res.ok) throw new Error(`تعذر تنزيل البوستر (HTTP ${res.status}).`);
	const bytes = await boundedBytes(res, limits.maxPosterBytes, "البوستر");
	const mime = sniffImageMime(bytes);
	if (!mime) throw new Error("صيغة البوستر ليست JPEG أو PNG أو WebP.");
	return { bytes, mime };
}
