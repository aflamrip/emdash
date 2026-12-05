import * as React from "react";
import { Button, Loader } from "@cloudflare/kumo";
import { errorText, getEntry, getItem, listAll, loadConfig, updateEntry, type Json } from "../lib/api.ts";
import { Notice } from "../lib/ui.tsx";
import { readRefPage } from "../../shared/refs.ts";
import { analyzeCatalog, type EpisodeRec, type Issue, type SeasonRec, type SeriesRec } from "../../shared/integrity.ts";
import type { SchemaMap } from "../../config.ts";

const BATCH = 8;
async function inBatches<T, R>(items: T[], fn: (item: T) => Promise<R>, onProgress?: (done: number) => void): Promise<R[]> {
	const out: R[] = [];
	for (let i = 0; i < items.length; i += BATCH) {
		out.push(...(await Promise.all(items.slice(i, i + BATCH).map(fn))));
		onProgress?.(Math.min(i + BATCH, items.length));
	}
	return out;
}

const KIND_LABEL: Record<string, string> = {
	season_orphan: "مواسم بلا مسلسل",
	episode_orphan: "حلقات بلا موسم",
	season_series_mismatch: "موسم مرتبط بمسلسل مختلف عن الـ slug",
	episode_season_mismatch: "حلقة مرتبطة بموسم مختلف عن الـ slug",
	season_number_mismatch: "رقم الموسم لا يطابق الـ slug",
	episode_number_mismatch: "رقم الحلقة لا يطابق الـ slug",
	duplicate_season: "مواسم بنفس الرقم",
	duplicate_episode: "حلقات بنفس الرقم",
	empty_season: "مواسم بلا حلقات",
	bad_slug: "slug خارج الصيغة المعتمدة",
};

export function IntegrityPage() {
	const [phase, setPhase] = React.useState("");
	const [error, setError] = React.useState("");
	const [message, setMessage] = React.useState("");
	const [issues, setIssues] = React.useState<Issue[] | null>(null);
	const [partial, setPartial] = React.useState(false);
	const [schema, setSchema] = React.useState<SchemaMap | null>(null);
	const [stats, setStats] = React.useState("");

	const scan = async () => {
		setError("");
		setMessage("");
		setIssues(null);
		try {
			const cfg = await loadConfig();
			setSchema(cfg.schema);
			setPhase("جارٍ قراءة المسلسلات والمواسم والحلقات…");
			const [tv, seasonList, episodeList] = await Promise.all([listAll("tv"), listAll("seasons"), listAll("episodes")]);

			// Links live in the relation, so read them from the parent end (series → seasons → episodes).
			const seasonToSeries = new Map<string, string>();
			setPhase(`جارٍ قراءة روابط ${tv.length} مسلسل…`);
			await inBatches(tv, async (t) => {
				for (const ref of readRefPage(await getEntry("tv", String(t.id)), cfg.schema.tv.seasons).entries) seasonToSeries.set(ref.id, String(t.id));
			});

			const episodeToSeason = new Map<string, string>();
			let truncated = false;
			setPhase(`جارٍ قراءة روابط ${seasonList.length} موسم…`);
			await inBatches(seasonList, async (s) => {
				const page = readRefPage(await getEntry("seasons", String(s.id)), cfg.schema.seasons.episodes);
				if (page.nextCursor) truncated = true;
				for (const ref of page.entries) episodeToSeason.set(ref.id, String(s.id));
			});

			const series: SeriesRec[] = tv.map((t) => ({ id: String(t.id), slug: String(t.slug ?? "") }));
			const seasons: SeasonRec[] = seasonList.map((s) => ({ id: String(s.id), slug: String(s.slug ?? ""), number: Number(s.data?.season_number) || 0, status: s.status, seriesId: seasonToSeries.get(String(s.id)) ?? null }));
			const episodes: EpisodeRec[] = episodeList.map((e) => ({ id: String(e.id), slug: String(e.slug ?? ""), number: Number(e.data?.episode_number) || 0, status: e.status, seasonId: episodeToSeason.get(String(e.id)) ?? null }));

			let found = analyzeCatalog({ series, seasons, episodes });
			// A season with more than 50 episodes is only partly visible through references:
			// "orphan episode" / "empty season" results would be false alarms, so they are dropped.
			if (truncated) found = found.filter((i) => i.kind !== "episode_orphan" && i.kind !== "empty_season");
			setPartial(truncated);
			setIssues(found);
			setStats(`${series.length} مسلسل · ${seasons.length} موسم · ${episodes.length} حلقة`);
		} catch (e) {
			setError(errorText(e));
		} finally {
			setPhase("");
		}
	};

	const applyFix = async (i: Issue) => {
		if (!i.fix || !schema) return;
		const field = i.fix.field === "tv" ? schema.seasons.tv : schema.episodes.season;
		// Child-end write: selects the PARENT of this entry (max 1 by relation definition).
		await updateEntry(i.fix.collection, i.fix.id, { references: { [field]: [i.fix.targetId] } });
	};

	const fixOne = async (i: Issue) => {
		setPhase("جارٍ الإصلاح…");
		setError("");
		try {
			await applyFix(i);
			setMessage("تم الربط. أعد الفحص للتأكد.");
			setIssues((cur) => (cur ?? []).filter((x) => x !== i));
		} catch (e) {
			setError(errorText(e));
		} finally {
			setPhase("");
		}
	};

	const fixAll = async () => {
		const fixable = (issues ?? []).filter((i) => i.fix);
		if (!fixable.length || !window.confirm(`ربط ${fixable.length} سجل بالأب المتوقع من الـ slug؟`)) return;
		setError("");
		setPhase("جارٍ الإصلاح…");
		let done = 0;
		try {
			for (const i of fixable) {
				await applyFix(i);
				done += 1;
			}
			setMessage(`رُبط ${done} سجل. أعد الفحص للتأكد.`);
		} catch (e) {
			setError(`توقف الإصلاح بعد ${done} من ${fixable.length}: ${errorText(e)}`);
		} finally {
			setPhase("");
			setIssues((cur) => (cur ?? []).filter((x) => !fixable.slice(0, done).includes(x)));
		}
	};

	const grouped = React.useMemo(() => {
		const map = new Map<string, Issue[]>();
		for (const i of issues ?? []) map.set(i.kind, [...(map.get(i.kind) ?? []), i]);
		return [...map.entries()];
	}, [issues]);
	const fixable = (issues ?? []).filter((i) => i.fix).length;

	return (
		<main className="space-y-5 p-6" dir="rtl">
			<header className="space-y-1">
				<h1 className="text-2xl font-semibold">فحص هيكل المسلسلات</h1>
				<p className="text-sm text-kumo-subtle">يتحقق أن كل حلقة تتبع موسمًا وكل موسم يتبع مسلسلًا، وأن الأرقام والـ slug متسقة. الإصلاح التلقائي يقتصر على ربط اليتيم بأبيه المتوقع من الـ slug.</p>
			</header>
			<div className="flex gap-2">
				<Button type="button" onClick={() => void scan()} disabled={!!phase}>بدء الفحص</Button>
				{fixable > 0 && <Button type="button" onClick={() => void fixAll()} disabled={!!phase}>إصلاح كل ما يمكن ({fixable})</Button>}
			</div>
			{phase && (
				<p className="flex items-center gap-2 text-sm">
					<Loader /> {phase}
				</p>
			)}
			{error && <Notice kind="error">{error}</Notice>}
			{message && <Notice kind="info">{message}</Notice>}
			{partial && <Notice kind="warn">بعض المواسم فيها أكثر من 50 حلقة؛ لم تُفحَص الحلقات اليتيمة والمواسم الفارغة حتى لا تظهر نتائج خاطئة.</Notice>}
			{issues && (
				<section className="space-y-4">
					<p className="text-sm text-kumo-subtle">{stats}</p>
					{issues.length === 0 && <Notice kind="info">لا توجد مشكلات. الهيكل متسق ✓</Notice>}
					{grouped.map(([kind, list]) => (
						<div key={kind} className="space-y-2 rounded-xl border border-kumo-line p-4">
							<h2 className="text-base font-semibold">{KIND_LABEL[kind] ?? kind} ({list.length})</h2>
							<ul className="space-y-2 text-sm">
								{list.slice(0, 100).map((i) => (
									<li key={`${i.collection}-${i.id}-${i.kind}`} className="flex flex-wrap items-center justify-between gap-2">
										<span>{i.message}</span>
										<span className="space-x-2 space-x-reverse whitespace-nowrap">
											<a className="underline" href={`/_emdash/admin/content/${i.collection}/${i.id}`}>فتح</a>
											{i.fix && <Button type="button" onClick={() => void fixOne(i)} disabled={!!phase}>ربط</Button>}
										</span>
									</li>
								))}
							</ul>
							{list.length > 100 && <p className="text-xs text-kumo-subtle">يظهر أول 100 فقط.</p>}
						</div>
					))}
				</section>
			)}
		</main>
	);
}
