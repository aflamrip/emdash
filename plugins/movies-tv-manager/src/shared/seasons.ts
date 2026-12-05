/**
 * ElCinema models every season of a foreign series as its own work ("Dexter S2",
 * "Cobra Kai S2"). Importing such a work must create a SEASON under the existing series,
 * not a second series — so the importer needs to recognise the suffix.
 */

const ORDINALS: Record<string, number> = {
	الأول: 1, الاول: 1, الثاني: 2, الثالث: 3, الرابع: 4, الخامس: 5, السادس: 6, السابع: 7, الثامن: 8, التاسع: 9, العاشر: 10,
};

export interface SeasonSplit {
	base: string;
	season: number | null;
}

export function splitSeasonSuffix(raw: string): SeasonSplit {
	const text = raw.replace(/\s+/g, " ").trim();
	const patterns: Array<[RegExp, (m: RegExpMatchArray) => number | null]> = [
		[/^(.*\S)\s+S\s?0*(\d{1,2})$/i, (m) => Number(m[2])],
		[/^(.*\S)\s+(?:season|series)\s+0*(\d{1,2})$/i, (m) => Number(m[2])],
		[/^(.*\S)\s*[-–:]?\s*(?:الموسم|الجزء)\s+(?:ال)?(\d{1,2})$/u, (m) => Number(m[2])],
		[/^(.*\S)\s*[-–:]?\s*(?:الموسم|الجزء)\s+([\u0600-\u06ff]+)$/u, (m) => ORDINALS[m[2]] ?? null],
	];
	for (const [re, pick] of patterns) {
		const m = text.match(re);
		const n = m ? pick(m) : null;
		if (m && n && n > 0) return { base: m[1].replace(/[\s\-–:]+$/u, "").trim(), season: n };
	}
	return { base: text, season: null };
}
