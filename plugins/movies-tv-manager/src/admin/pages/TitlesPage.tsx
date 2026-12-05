import * as React from "react";
import { Button, Loader } from "@cloudflare/kumo";
import { errorText, listAll, publishEntry, updateEntry, type Json } from "../lib/api.ts";
import { SEO_NOT_SAVED_NOTE, writeSeoTitle } from "../lib/seo.ts";
import { Notice, statusLabel } from "../lib/ui.tsx";
import { parseEpisodeSlug, parseSeasonSlug } from "../../shared/slug.ts";
import { episodePageTitle, looksForeign, plainTitle, workPageTitle } from "../../shared/seo-titles.ts";

type Collection = "movies" | "tv" | "seasons" | "episodes";
const LABEL: Record<Collection, string> = { movies: "الأفلام", tv: "المسلسلات", seasons: "المواسم", episodes: "الحلقات" };

interface Row {
	id: string;
	collection: Collection;
	status: string;
	title: string;
	newTitle: string;
	seoTitle: string;
	foreign?: boolean;
}

/**
 * Bulk tool for EXISTING content: writes the page title (SEO Title) by the site's rules and,
 * optionally, removes brackets from the stored title. New imports already do this automatically.
 */
export function TitlesPage() {
	const [data, setData] = React.useState<Record<Collection, Json[]> | null>(null);
	const [collection, setCollection] = React.useState<Collection>("movies");
	const [foreignOverride, setForeignOverride] = React.useState<Map<string, boolean>>(new Map());
	const [picked, setPicked] = React.useState<Set<string>>(new Set());
	const [clean, setClean] = React.useState(true);
	const [publishAfter, setPublishAfter] = React.useState(true);
	const [busy, setBusy] = React.useState("");
	const [error, setError] = React.useState("");
	const [message, setMessage] = React.useState("");

	const load = React.useCallback(async () => {
		setError("");
		setData(null);
		setPicked(new Set());
		try {
			const [movies, tv, seasons, episodes] = await Promise.all([listAll("movies"), listAll("tv"), listAll("seasons"), listAll("episodes")]);
			setData({ movies, tv, seasons, episodes });
		} catch (e) {
			setError(errorText(e));
		}
	}, []);
	React.useEffect(() => void load(), [load]);

	const rows = React.useMemo<Row[]>(() => {
		if (!data) return [];
		const series = new Map<string, { title: string; year: string }>();
		for (const t of data.tv) series.set(String(t.slug ?? ""), { title: plainTitle(t.data?.title), year: String(t.data?.release ?? "") });
		return data[collection].map((e): Row => {
			const id = String(e.id);
			const slug = String(e.slug ?? "");
			const title = String(e.data?.title ?? slug);
			const base = { id, collection, status: String(e.status ?? ""), title, newTitle: plainTitle(title) };
			if (collection === "movies" || collection === "tv") {
				const foreign = foreignOverride.get(id) ?? looksForeign(base.newTitle);
				return { ...base, foreign, seoTitle: workPageTitle({ kind: collection === "movies" ? "فيلم" : "مسلسل", title: base.newTitle, year: e.data?.release, foreign }) };
			}
			const parsed = collection === "seasons" ? parseSeasonSlug(slug) : parseEpisodeSlug(slug);
			const parent = parsed ? series.get(parsed.series) : undefined;
			const seasonNo = Number(e.data?.season_number) || (parsed?.season ?? 0);
			const episodeNo = collection === "episodes" ? Number(e.data?.episode_number) || (parsed as { episode?: number } | null)?.episode : undefined;
			return { ...base, seoTitle: parent && seasonNo ? episodePageTitle({ series: parent.title, year: parent.year, season: seasonNo, episode: episodeNo }) : "" };
		});
	}, [data, collection, foreignOverride]);

	const shown = rows.slice(0, 150);
	const toggle = (id: string) =>
		setPicked((cur) => {
			const next = new Set(cur);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});

	const apply = async () => {
		const targets = rows.filter((r) => picked.has(r.id) && r.seoTitle);
		if (!targets.length) return;
		if (!window.confirm(`كتابة عنوان الصفحة (SEO Title) لـ ${targets.length} سجل${clean ? " وتنظيف عناوينها من الأقواس" : ""}؟`)) return;
		setBusy("apply");
		setError("");
		setMessage("");
		let done = 0;
		const failed: string[] = [];
		let seoLost = false;
		for (const r of targets) {
			try {
				if (clean && r.newTitle !== r.title) await updateEntry(r.collection, r.id, { data: { title: r.newTitle } });
				if (!(await writeSeoTitle(r.collection, r.id, r.seoTitle))) seoLost = true;
				if (publishAfter && r.status === "published") await publishEntry(r.collection, r.id);
				done += 1;
			} catch (e) {
				failed.push(`${r.title}: ${errorText(e)}`);
			}
		}
		setBusy("");
		setMessage(`عُدّل ${done} من ${targets.length}.${seoLost ? ` ${SEO_NOT_SAVED_NOTE}` : ""}`);
		if (failed.length) setError(`تعذر ${failed.length}: ${failed.slice(0, 3).join(" — ")}`);
		await load();
	};

	return (
		<main className="space-y-5 p-6" dir="rtl">
			<header className="space-y-1">
				<h1 className="text-2xl font-semibold">عناوين الصفحات</h1>
				<p className="text-sm text-kumo-subtle">
					يكتب عنوان الصفحة (SEO Title) للمحتوى الموجود بالقواعد: بلا أقواس، السنة بعد الاسم، و«مترجم اون لاين» للأعمال الأجنبية فقط. السجلات الجديدة تُضبط تلقائيًا عند الاستيراد والإنشاء.
				</p>
			</header>

			<div className="flex flex-wrap gap-2">
				{(Object.keys(LABEL) as Collection[]).map((c) => (
					<Button key={c} type="button" onClick={() => { setCollection(c); setPicked(new Set()); }} disabled={collection === c}>
						{LABEL[c]} {data ? `(${data[c].length})` : ""}
					</Button>
				))}
			</div>

			{error && <Notice kind="error">{error}</Notice>}
			{message && <Notice kind="info">{message}</Notice>}
			{!data && !error && <Loader />}

			{data && (
				<>
					<div className="flex flex-wrap items-center gap-4">
						<label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={clean} onChange={(e) => setClean(e.target.checked)} /> تنظيف العنوان المخزّن من الأقواس</label>
						<label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={publishAfter} onChange={(e) => setPublishAfter(e.target.checked)} /> نشر التعديل للسجلات المنشورة</label>
						<Button type="button" onClick={() => setPicked(new Set(shown.filter((r) => r.seoTitle).map((r) => r.id)))} disabled={!!busy}>تحديد الظاهر</Button>
						<Button type="button" onClick={() => void apply()} disabled={!!busy || picked.size === 0}>تطبيق على المحدد ({picked.size})</Button>
						{busy && <Loader />}
					</div>
					<div className="overflow-x-auto rounded-lg border border-kumo-line">
						<table className="w-full text-sm">
							<thead>
								<tr className="text-start text-kumo-subtle">
									<th className="p-2" />
									<th className="p-2">العنوان الحالي</th>
									{(collection === "movies" || collection === "tv") && <th className="p-2">الأصل</th>}
									<th className="p-2">عنوان الصفحة الجديد</th>
									<th className="p-2">الحالة</th>
								</tr>
							</thead>
							<tbody>
								{shown.length === 0 && (
									<tr>
										<td className="p-3 text-kumo-subtle" colSpan={5}>لا توجد سجلات.</td>
									</tr>
								)}
								{shown.map((r) => (
									<tr key={r.id} className="border-t border-kumo-line">
										<td className="p-2"><input type="checkbox" disabled={!r.seoTitle} checked={picked.has(r.id)} onChange={() => toggle(r.id)} aria-label="تحديد" /></td>
										<td className="p-2">{r.title}{clean && r.newTitle !== r.title ? <span className="block text-xs text-kumo-subtle">← {r.newTitle}</span> : null}</td>
										{(collection === "movies" || collection === "tv") && (
											<td className="p-2">
												<select className="rounded-md border border-kumo-line bg-kumo-base p-1" value={r.foreign ? "foreign" : "arabic"} onChange={(e) => setForeignOverride((m) => new Map(m).set(r.id, e.target.value === "foreign"))}>
													<option value="arabic">عربي</option>
													<option value="foreign">أجنبي</option>
												</select>
											</td>
										)}
										<td className="p-2">{r.seoTitle || <span className="text-kumo-danger">تعذر تحديد المسلسل من الـ slug</span>}</td>
										<td className="p-2">{statusLabel(r.status)}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
					{rows.length > shown.length && <p className="text-xs text-kumo-subtle">يظهر أول {shown.length} من {rows.length}. طبّق ثم أعد التحميل للباقي.</p>}
				</>
			)}
		</main>
	);
}
