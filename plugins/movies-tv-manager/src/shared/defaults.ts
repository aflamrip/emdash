/**
 * Default episode duration. ElCinema shows ONE runtime for a series (the length of an episode),
 * but `duration` is a field of `episodes`, not of `tv`/`seasons`. The runtime is therefore kept
 * as a plugin-side default (KV) at series level and optionally overridden per season, then
 * applied to new episodes.
 */
import type { EpisodeCreateRow } from "./csv.ts";

export const MAX_EPISODE_MINUTES = 1000;

/** A usable minutes value (integer 1–1000) or null. */
export function normalizeMinutes(value: unknown): number | null {
	const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
	return typeof n === "number" && Number.isSafeInteger(n) && n > 0 && n <= MAX_EPISODE_MINUTES ? n : null;
}

export const defaultKey = (collection: "tv" | "seasons", id: string) => `epdur:${collection}:${id}`;

/** Season default wins over the series default. */
export function effectiveMinutes(season: number | null | undefined, series: number | null | undefined): number | null {
	return normalizeMinutes(season) ?? normalizeMinutes(series);
}

/** Fill `duration` on create rows that have none (an explicit duration column always wins). */
export function withDefaultDuration(rows: EpisodeCreateRow[], minutes: number | null): EpisodeCreateRow[] {
	if (!minutes) return rows;
	return rows.map((r) => (r.error || r.duration ? r : { ...r, duration: minutes }));
}
