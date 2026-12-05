/**
 * Hierarchy checks: series → seasons → episodes.
 * Pure functions over plain records; the admin feeds them with REST data.
 *
 * What EmDash guarantees: relations tv_seasons / seasons_episodes have maxParentsPerChild = 1,
 * so a season has at most one series and an episode at most one season. What it does NOT
 * guarantee: that a child HAS a parent, or that the slug/number/title agree with the link.
 */
import { parseEpisodeSlug, parseSeasonSlug } from "./slug.ts";

export interface SeasonRec {
	id: string;
	slug: string;
	number: number;
	status?: string;
	/** series id linked through the relation, if any */
	seriesId?: string | null;
}
export interface EpisodeRec {
	id: string;
	slug: string;
	number: number;
	status?: string;
	seasonId?: string | null;
}
export interface SeriesRec {
	id: string;
	slug: string;
}

export type IssueKind =
	| "season_orphan"
	| "episode_orphan"
	| "season_number_mismatch"
	| "season_series_mismatch"
	| "episode_number_mismatch"
	| "episode_season_mismatch"
	| "duplicate_season"
	| "duplicate_episode"
	| "empty_season"
	| "bad_slug";

export interface Issue {
	kind: IssueKind;
	collection: "seasons" | "episodes";
	id: string;
	message: string;
	/** Safe automatic fix, when one exists. */
	fix?: { collection: "seasons" | "episodes"; id: string; field: "tv" | "seasons"; targetId: string };
}

export function analyzeCatalog(input: { series: SeriesRec[]; seasons: SeasonRec[]; episodes: EpisodeRec[] }): Issue[] {
	const issues: Issue[] = [];
	const seriesBySlug = new Map(input.series.map((s) => [s.slug, s]));
	const seriesById = new Map(input.series.map((s) => [s.id, s]));
	const seasonsById = new Map(input.seasons.map((s) => [s.id, s]));
	const seasonsBySlug = new Map(input.seasons.map((s) => [s.slug, s]));

	// ---- seasons
	const seen = new Map<string, SeasonRec>();
	for (const s of input.seasons) {
		const parsed = parseSeasonSlug(s.slug);
		if (!parsed) {
			issues.push({ kind: "bad_slug", collection: "seasons", id: s.id, message: `slug الموسم «${s.slug}» لا يطابق الصيغة {series}-season-{n}.` });
			continue;
		}
		if (parsed.season !== s.number) issues.push({ kind: "season_number_mismatch", collection: "seasons", id: s.id, message: `رقم الموسم ${s.number} لا يطابق الـ slug «${s.slug}».` });
		const expected = seriesBySlug.get(parsed.series);
		if (!s.seriesId) {
			issues.push({
				kind: "season_orphan",
				collection: "seasons",
				id: s.id,
				message: expected ? `الموسم «${s.slug}» غير مرتبط بأي مسلسل، والمسلسل «${parsed.series}» موجود.` : `الموسم «${s.slug}» غير مرتبط بأي مسلسل ولا يوجد مسلسل بالـ slug «${parsed.series}».`,
				...(expected ? { fix: { collection: "seasons" as const, id: s.id, field: "tv" as const, targetId: expected.id } } : {}),
			});
		} else if (expected && s.seriesId !== expected.id) {
			const linked = seriesById.get(s.seriesId);
			issues.push({ kind: "season_series_mismatch", collection: "seasons", id: s.id, message: `الموسم «${s.slug}» مرتبط بالمسلسل «${linked?.slug ?? s.seriesId}» بينما الـ slug يشير إلى «${parsed.series}».` });
		}
		const key = `${s.seriesId ?? parsed.series}#${s.number}`;
		const prev = seen.get(key);
		if (prev) issues.push({ kind: "duplicate_season", collection: "seasons", id: s.id, message: `رقم الموسم ${s.number} مكرر (${prev.slug} و ${s.slug}).` });
		else seen.set(key, s);
	}

	// ---- episodes
	const perSeason = new Map<string, number>();
	const seenEp = new Map<string, EpisodeRec>();
	for (const e of input.episodes) {
		const parsed = parseEpisodeSlug(e.slug);
		if (!parsed) {
			issues.push({ kind: "bad_slug", collection: "episodes", id: e.id, message: `slug الحلقة «${e.slug}» لا يطابق الصيغة {series}-season-{n}-episode-{m}.` });
			continue;
		}
		if (parsed.episode !== e.number) issues.push({ kind: "episode_number_mismatch", collection: "episodes", id: e.id, message: `رقم الحلقة ${e.number} لا يطابق الـ slug «${e.slug}».` });
		const expected = seasonsBySlug.get(`${parsed.series}-season-${parsed.season}`);
		if (!e.seasonId) {
			issues.push({
				kind: "episode_orphan",
				collection: "episodes",
				id: e.id,
				message: expected ? `الحلقة «${e.slug}» غير مرتبطة بأي موسم، والموسم المتوقع موجود.` : `الحلقة «${e.slug}» غير مرتبطة بأي موسم ولا يوجد موسم بالـ slug المتوقع.`,
				...(expected ? { fix: { collection: "episodes" as const, id: e.id, field: "seasons" as const, targetId: expected.id } } : {}),
			});
		} else {
			perSeason.set(e.seasonId, (perSeason.get(e.seasonId) ?? 0) + 1);
			if (expected && e.seasonId !== expected.id) issues.push({ kind: "episode_season_mismatch", collection: "episodes", id: e.id, message: `الحلقة «${e.slug}» مرتبطة بموسم «${seasonsById.get(e.seasonId)?.slug ?? e.seasonId}» بينما الـ slug يشير إلى «${expected.slug}».` });
		}
		const key = `${e.seasonId ?? `${parsed.series}-${parsed.season}`}#${e.number}`;
		const prev = seenEp.get(key);
		if (prev) issues.push({ kind: "duplicate_episode", collection: "episodes", id: e.id, message: `رقم الحلقة ${e.number} مكرر (${prev.slug} و ${e.slug}).` });
		else seenEp.set(key, e);
	}
	for (const s of input.seasons) if (!perSeason.get(s.id)) issues.push({ kind: "empty_season", collection: "seasons", id: s.id, message: `الموسم «${s.slug}» بلا حلقات.` });

	return issues;
}
