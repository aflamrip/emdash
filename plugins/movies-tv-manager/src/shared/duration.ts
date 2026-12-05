import { normalizeDigits } from "./text.ts";

/**
 * Minutes from ISO-8601 (PT2H5M), clock (1:45), "1h 45m", "120 دقيقة", "ساعة و 20 دقيقة".
 * Returns null when nothing sensible is found.
 */
export function minutesFrom(value: unknown): number | null {
	const text = normalizeDigits(String(value ?? "").replace(/\s+/g, " ").trim()).replace(/٫/g, ".");
	if (!text) return null;

	const iso = text.match(/^PT(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:\d+(?:\.\d+)?S)?$/i);
	if (iso && (iso[1] || iso[2])) {
		const minutes = Math.round(Number(iso[1] ?? 0) * 60 + Number(iso[2] ?? 0));
		return minutes > 0 ? minutes : null;
	}

	const clock = text.match(/(?:^|\D)(\d{1,2}):(\d{2})(?:\D|$)/);
	if (clock && Number(clock[2]) < 60) return Number(clock[1]) * 60 + Number(clock[2]) || null;

	// "ساعة و 20 دقيقة" (an hour, no digit before the word)
	const oneHour = text.match(/(?:^|\s)ساعة\s*و\s*(\d{1,2})\s*(?:دقيقة|دقائق)/);
	if (oneHour) return 60 + Number(oneHour[1]);

	const hours = text.match(
		/(\d{1,2})\s*(?:ساعة|ساعات|hours?|hrs?|h)(?![a-z])\s*(?:و\s*)?(?:(\d{1,2})\s*(?:دقيقة|دقائق|minutes?|mins?|m)(?![a-z]))?/i,
	);
	if (hours) return Number(hours[1]) * 60 + Number(hours[2] ?? 0);

	const minutes = text.match(/(\d{1,3})\s*(?:دقيقة|دقائق|minutes?|mins?)/i);
	if (minutes) return Number(minutes[1]) || null;

	return null;
}

/** schema.org duration (ISO-8601) from minutes; undefined when unknown. */
export function isoDuration(minutes: unknown): string | undefined {
	const n = Number(minutes);
	if (!Number.isFinite(n) || n <= 0) return undefined;
	const total = Math.round(n);
	const h = Math.floor(total / 60);
	const m = total % 60;
	return `PT${h ? `${h}H` : ""}${m || !h ? `${m}M` : ""}`;
}
