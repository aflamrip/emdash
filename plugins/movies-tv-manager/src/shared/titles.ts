/** Series titles never carry a generated "الموسم N" suffix, and never brackets. */
export function normalizeSeriesTitle(value: unknown): string {
	let title = typeof value === "string" ? value.replace(/[()（）]/g, " ").trim().replace(/\s+/g, " ") : "";
	while (/\s+الموسم\s+\d+$/u.test(title)) title = title.replace(/\s+الموسم\s+\d+$/u, "").trim();
	return title;
}

export function seasonTitle(seriesTitle: unknown, season: number): string {
	const base = normalizeSeriesTitle(seriesTitle);
	return base ? `${base} الموسم ${season}` : `الموسم ${season}`;
}

export function episodeTitle(seriesTitle: unknown, episode: number): string {
	if (!Number.isSafeInteger(episode) || episode <= 0) throw new Error("رقم الحلقة يجب أن يكون عددًا صحيحًا موجبًا.");
	const base = normalizeSeriesTitle(seriesTitle);
	return base ? `${base} الحلقة ${episode}` : `الحلقة ${episode}`;
}
