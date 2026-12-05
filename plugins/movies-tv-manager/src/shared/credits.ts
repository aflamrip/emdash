/**
 * ElCinema credits / synopsis extraction over a flattened token stream.
 * The page is reduced (in document order) to `text` tokens and `person` tokens
 * (links to /person/{id}); these pure functions then work regardless of whether the
 * markup uses ul/li, dl or div. Verified against the layout of four live works
 * (Arabic movie, Arabic series, foreign movie, foreign series).
 *
 * Layout facts the rules rely on:
 *  - credit blocks start with a label token ending in ":"  — "إخراج:", "تأليف:", "طاقم العمل:".
 *    ElCinema writes some labels with Arabic presentation forms (ﺇﺧﺮاﺝ), so labels are NFKC-normalised.
 *  - a crew member is followed by a role in parentheses: "(مخرج)", "(مخرج منفذ)", "(مؤلف)".
 *  - the "طاقم العمل:" block lists actors only (no role text).
 *  - every block ends at the next ":" label or at the "(المزيد)" link.
 */

export interface TextToken {
	t: "text";
	v: string;
}
export interface PersonToken {
	t: "person";
	name: string;
	href: string;
}
export type Token = TextToken | PersonToken;

export interface CreditPerson {
	name: string;
	sourceId?: string;
	slugSource?: string;
}

const norm = (s: string) => s.normalize("NFKC").replace(/\s+/g, " ").trim();

const DIRECTION = /^(?:إخراج|اخراج)\s*:$/u;
const CAST = /^طاقم العمل\s*:$/u;

export function personFromHref(name: string, href: string): CreditPerson {
	return {
		name,
		sourceId: href.match(/\/(?:person|actor|artist)\/(\d+)/i)?.[1],
		slugSource: href.match(/\/(?:person|actor|artist)\/(?!\d+(?:[/?#]|$))([^/?#]+)/i)?.[1],
	};
}

/** Names read from the page before the director is removed and the final cap is applied. */
const SCAN_LIMIT = 40;

/** What the importer keeps: the director + this many people from «طاقم العمل». */
export const DEFAULT_MAX_CAST = 5;

export function parseCredits(tokens: Token[], maxCast = DEFAULT_MAX_CAST): { director: CreditPerson | null; cast: CreditPerson[] } {
	type Entry = { person: CreditPerson; role: string };
	const direction: Entry[] = [];
	const cast: CreditPerson[] = [];
	let group: "direction" | "cast" | null = null;
	let last: Entry | null = null;
	let castDone = false;

	for (const tok of tokens) {
		if (tok.t === "text") {
			const v = norm(tok.v);
			if (!v) continue;
			if (/:$/.test(v)) {
				// any label closes the previous block
				if (group === "cast") castDone = true;
				group = DIRECTION.test(v) ? "direction" : CAST.test(v) && !castDone ? "cast" : null;
				last = null;
				continue;
			}
			if (/^\(?\s*المزيد\s*\)?$/u.test(v)) {
				if (group === "cast") castDone = true;
				group = null;
				last = null;
				continue;
			}
			const role = v.match(/^\((.+)\)$/u)?.[1];
			if (role && last && group === "direction") last.role = norm(role);
			continue;
		}
		if (group === "direction") {
			last = { person: personFromHref(tok.name, tok.href), role: "" };
			direction.push(last);
		} else if (group === "cast" && cast.length < SCAN_LIMIT && !cast.some((p) => p.name === tok.name)) {
			cast.push(personFromHref(tok.name, tok.href));
		}
	}

	// Director = first person whose role is exactly "مخرج" (not "مخرج منفذ" / "مساعد مخرج").
	const exact = direction.find((e) => e.role === "مخرج");
	const loose = direction.find((e) => /^مخرج(?!\s*(?:منفذ|مساعد))/u.test(e.role));
	const director = (exact ?? loose)?.person ?? null;

	if (cast.length === 0) {
		// Fallback: the "طاقم العمل" section further down (heading without colon, then names).
		let inSection = false;
		for (const tok of tokens) {
			if (tok.t === "text") {
				const v = norm(tok.v);
				if (v === "طاقم العمل") inSection = true;
				else if (inSection && /^(?:فيديوهات|صور|تفاصيل العمل)/u.test(v)) break;
			} else if (inSection && cast.length < SCAN_LIMIT && tok.name && !cast.some((p) => p.name === tok.name)) {
				cast.push(personFromHref(tok.name, tok.href));
			}
		}
	}
	return { director, cast: cast.filter((p) => p.name !== director?.name).slice(0, maxCast) };
}

/** Labels (in priority order) whose following text is the synopsis. */
const SYNOPSIS_LABELS = [/^القصة الكاملة\s*:$/u, /^ملخص القصة\s*:$/u];
const READ_MORE = /اقرأ المزيد/u;

/**
 * Text after "القصة الكاملة:" (preferred) or "ملخص القصة:". The visible text is split by the
 * "…اقرأ المزيد" toggle; the hidden continuation is plain text in the DOM, so we join across it.
 * Stops at the "المزيد" link, the next label or the next "---" style break.
 */
export function parseSynopsis(tokens: Token[]): string | null {
	for (const label of SYNOPSIS_LABELS) {
		const start = tokens.findIndex((t) => t.t === "text" && label.test(norm(t.v)));
		if (start < 0) continue;
		const parts: string[] = [];
		for (let i = start + 1; i < tokens.length; i += 1) {
			const tok = tokens[i];
			if (tok.t !== "text") break;
			const v = norm(tok.v);
			if (!v) continue;
			if (/^\(?\s*المزيد\s*\)?$/u.test(v) || /:$/.test(v)) break;
			if (READ_MORE.test(v)) continue;
			parts.push(v.replace(/^\.{2,}/, "").replace(/^…/, "").trim());
		}
		const text = parts.join(" ").replace(/\s+([،.؛:!؟])/gu, "$1").replace(/\s+/g, " ").trim();
		if (text.length >= 20) return text.slice(0, 20000);
	}
	return null;
}
