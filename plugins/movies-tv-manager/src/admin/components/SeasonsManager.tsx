import * as React from "react";
import { Button, Loader } from "@cloudflare/kumo";
import { deleteEntry, errorText, getEntry, getEpisodeDefault, getItem, idOf, loadConfig, publishEntry, setEpisodeDefault, unpublishEntry, updateEntry, type Json } from "../lib/api.ts";
import { SEO_NOT_SAVED_NOTE, createEntryWithSeo } from "../lib/seo.ts";
import { Field, Notice, inputClass, statusLabel } from "../lib/ui.tsx";
import { episodePageTitle } from "../../shared/seo-titles.ts";
import { readRefPage } from "../../shared/refs.ts";
import { assignEpisodeNumbers, parseEpisodeCreate, parseLinkUpdate, type EpisodeCreateRow, type LinkUpdateRow } from "../../shared/csv.ts";
import { fromTemplate } from "../../shared/episodes.ts";
import { episodeSlug, parseSeasonSlug, seasonSlug } from "../../shared/slug.ts";
import { episodeTitle, seasonTitle } from "../../shared/titles.ts";
import { isHttpUrl } from "../../shared/text.ts";
import { effectiveMinutes, normalizeMinutes } from "../../shared/defaults.ts";
import type { SchemaMap } from "../../config.ts";

interface Series {
	id: string;
	title: string;
	slug: string;
	status: string;
	/** release year, used in the page titles */
	year: string;
}
interface Season {
	id: string;
	slug: string;
	number: number;
	title: string;
	status: string;
}
interface Episode {
	id: string;
	slug: string;
	number: number;
	title: string;
	status: string;
	video: string;
	subtitle: string;
	duration?: number;
}
type Mode = "list" | "template" | "update";

const BATCH = 8;
async function inBatches<T, R>(items: T[], fn: (item: T) => Promise<R>): Promise<R[]> {
	const out: R[] = [];
	for (let i = 0; i < items.length; i += BATCH) out.push(...(await Promise.all(items.slice(i, i + BATCH).map(fn))));
	return out;
}

export function SeasonsManager({ seriesId, compact = false }: { seriesId: string; compact?: boolean }) {
	const [schema, setSchema] = React.useState<SchemaMap | null>(null);
	const [series, setSeries] = React.useState<Series | null>(null);
	const [seasons, setSeasons] = React.useState<Season[]>([]);
	const [seasonId, setSeasonId] = React.useState("");
	const [episodes, setEpisodes] = React.useState<Episode[]>([]);
	const [truncated, setTruncated] = React.useState(false);
	const [loading, setLoading] = React.useState(true);
	const [busy, setBusy] = React.useState("");
	const [error, setError] = React.useState("");
	const [message, setMessage] = React.useState("");
	const [newSeason, setNewSeason] = React.useState("");

	// manual single episode
	const [one, setOne] = React.useState({ number: "", video: "", subtitle: "", duration: "" });
	// inline edit
	const [editId, setEditId] = React.useState("");
	const [edit, setEdit] = React.useState({ video: "", subtitle: "", duration: "" });
	// bulk
	const [mode, setMode] = React.useState<Mode>("list");
	const [csv, setCsv] = React.useState("");
	const [tpl, setTpl] = React.useState({ template: "", subtitle: "", from: "1", to: "10", pad: "2" });
	const [publishAfter, setPublishAfter] = React.useState(true);
	// default episode duration: season-level overrides series-level (kept by the plugin; `duration` lives on episodes)
	const [seriesDefault, setSeriesDefault] = React.useState<number | null>(null);
	const [seasonDefault, setSeasonDefault] = React.useState<number | null>(null);
	const [defInput, setDefInput] = React.useState("");
	const defMinutes = effectiveMinutes(seasonDefault, seriesDefault);

	const season = seasons.find((s) => s.id === seasonId) ?? null;
	const nextNumber = (episodes.reduce((m, e) => Math.max(m, e.number), 0) || 0) + 1;

	const loadSeasons = React.useCallback(async (keep?: string) => {
		setLoading(true);
		setError("");
		try {
			const cfg = await loadConfig();
			setSchema(cfg.schema);
			const payload = await getEntry("tv", seriesId);
			const item = getItem(payload) ?? {};
			setSeries({ id: seriesId, title: String(item.data?.title ?? ""), slug: String(item.slug ?? ""), status: String(item.status ?? ""), year: String(item.data?.release ?? "") });
			const page = readRefPage(payload, cfg.schema.tv.seasons);
			const rows = await inBatches(page.entries.slice(0, 50), async (ref): Promise<Season> => {
				const it = getItem(await getEntry("seasons", ref.id)) ?? {};
				const slug = String(it.slug ?? ref.slug ?? "");
				return { id: ref.id, slug, title: String(it.data?.title ?? ref.title ?? ""), status: String(it.status ?? ""), number: Number(it.data?.season_number) || parseSeasonSlug(slug)?.season || 0 };
			});
			rows.sort((a, b) => a.number - b.number);
			setSeasons(rows);
			setSeasonId((cur) => keep ?? (rows.some((r) => r.id === cur) ? cur : (rows[0]?.id ?? "")));
			setNewSeason(String((rows.at(-1)?.number ?? 0) + 1));
		} catch (e) {
			setError(errorText(e));
		} finally {
			setLoading(false);
		}
	}, [seriesId]);

	const loadEpisodes = React.useCallback(async () => {
		if (!seasonId || !schema) {
			setEpisodes([]);
			return;
		}
		try {
			const payload = await getEntry("seasons", seasonId);
			const page = readRefPage(payload, schema.seasons.episodes);
			setTruncated(Boolean(page.nextCursor));
			const rows = await inBatches(page.entries, async (ref): Promise<Episode> => {
				const it = getItem(await getEntry("episodes", ref.id)) ?? {};
				const d = it.data ?? {};
				return { id: ref.id, slug: String(it.slug ?? ref.slug ?? ""), number: Number(d.episode_number) || 0, title: String(d.title ?? ref.title ?? ""), status: String(it.status ?? ""), video: String(d.video ?? ""), subtitle: String(d.subtitle ?? ""), duration: Number(d.duration) || undefined };
			});
			rows.sort((a, b) => a.number - b.number);
			setEpisodes(rows);
		} catch (e) {
			setError(errorText(e));
		}
	}, [seasonId, schema]);

	React.useEffect(() => void loadSeasons(), [loadSeasons]);
	React.useEffect(() => void loadEpisodes(), [loadEpisodes]);
	React.useEffect(() => setOne((o) => ({ ...o, number: String(nextNumber) })), [nextNumber, seasonId]);
	React.useEffect(() => {
		void getEpisodeDefault("tv", seriesId).then(setSeriesDefault);
	}, [seriesId]);
	React.useEffect(() => {
		if (!seasonId) return setSeasonDefault(null);
		void getEpisodeDefault("seasons", seasonId).then(setSeasonDefault);
	}, [seasonId]);
	React.useEffect(() => setDefInput(defMinutes ? String(defMinutes) : ""), [defMinutes]);

	// New seasons / episodes also get their page title written to the SEO Title (verified on the first write).
	const seoMiss = React.useRef(false);
	const seoNote = () => (seoMiss.current ? ` — ${SEO_NOT_SAVED_NOTE}` : "");
	const makeSeason = async (n: number, body: Json) => {
		const r = await createEntryWithSeo("seasons", body, episodePageTitle({ series: series?.title ?? "", year: series?.year, season: n }));
		if (!r.seoSaved) seoMiss.current = true;
		return r.entry;
	};
	const makeEpisode = async (n: number, body: Json) => {
		const r = await createEntryWithSeo("episodes", body, episodePageTitle({ series: series?.title ?? "", year: series?.year, season: season?.number ?? 1, episode: n }));
		if (!r.seoSaved) seoMiss.current = true;
		return r.entry;
	};

	const run = async (label: string, fn: () => Promise<string>) => {
		seoMiss.current = false;
		setBusy(label);
		setError("");
		setMessage("");
		try {
			setMessage(await fn());
		} catch (e) {
			setError(errorText(e));
		} finally {
			setBusy("");
		}
	};

	/* ---------- manual: seasons ---------- */
	const addSeason = () =>
		run("season", async () => {
			if (!series || !schema) throw new Error("لم يُحمَّل المسلسل بعد.");
			if (!series.slug) throw new Error("المسلسل بلا slug.");
			const n = Number(newSeason);
			if (!Number.isSafeInteger(n) || n <= 0) throw new Error("رقم الموسم يجب أن يكون عددًا صحيحًا موجبًا.");
			if (seasons.some((s) => s.number === n)) throw new Error(`الموسم ${n} موجود بالفعل.`);
			const created = await makeSeason(n, {
				data: { title: seasonTitle(series.title, n), season_number: n },
				slug: seasonSlug(series.slug, n),
				draft: true,
				references: { [schema.seasons.tv]: [series.id] },
			});
			await loadSeasons(idOf(created));
			return `أُنشئ الموسم ${n} كمسودة.${seoNote()}`;
		});

	const removeSeason = () =>
		run("del-season", async () => {
			if (!season) throw new Error("اختر موسمًا.");
			const note = episodes.length ? `\nالموسم يحوي ${episodes.length} حلقة؛ ستبقى الحلقات في النظام لكن بلا موسم.` : "";
			if (!window.confirm(`نقل الموسم ${season.number} إلى سلة المحذوفات؟${note}`)) return "أُلغي الحذف.";
			await deleteEntry("seasons", season.id);
			await loadSeasons();
			return `نُقل الموسم ${season.number} إلى سلة المحذوفات.`;
		});

	/* ---------- manual: one episode ---------- */
	const addOne = () =>
		run("one", async () => {
			if (!series || !season || !schema) throw new Error("اختر مسلسلًا وموسمًا أولًا.");
			const n = Number(one.number);
			if (!Number.isSafeInteger(n) || n <= 0) throw new Error("رقم الحلقة يجب أن يكون عددًا صحيحًا موجبًا.");
			if (episodes.some((e) => e.number === n)) throw new Error(`الحلقة ${n} موجودة بالفعل في هذا الموسم.`);
			if (one.video && !isHttpUrl(one.video)) throw new Error("رابط الفيديو غير صالح.");
			if (one.subtitle && !isHttpUrl(one.subtitle)) throw new Error("رابط الترجمة غير صالح.");
			const typed = one.duration ? Number(one.duration) : undefined;
			if (one.duration && (!Number.isSafeInteger(typed) || (typed as number) <= 0)) throw new Error("المدة بالدقائق عدد صحيح موجب.");
			const duration = typed ?? defMinutes ?? undefined;
			await makeEpisode(n, {
				data: { title: episodeTitle(series.title, n), episode_number: n, ...(one.video ? { video: one.video } : {}), ...(one.subtitle ? { subtitle: one.subtitle } : {}), ...(duration ? { duration } : {}) },
				slug: episodeSlug(series.slug, season.number, n),
				draft: true,
				references: { [schema.episodes.season]: [season.id] },
			});
			setOne({ number: String(n + 1), video: "", subtitle: "", duration: "" });
			await loadEpisodes();
			return `أُنشئت الحلقة ${n} كمسودة${one.video ? "" : " (بلا فيديو — لن تُنشر قبل إضافته)"}.${seoNote()}`;
		});

	/* ---------- manual: edit / publish / delete a row ---------- */
	const startEdit = (e: Episode) => {
		setEditId(e.id);
		setEdit({ video: e.video, subtitle: e.subtitle, duration: e.duration ? String(e.duration) : "" });
	};
	const saveEdit = (e: Episode) =>
		run("edit", async () => {
			if (edit.video && !isHttpUrl(edit.video)) throw new Error("رابط الفيديو غير صالح.");
			if (edit.subtitle && !isHttpUrl(edit.subtitle)) throw new Error("رابط الترجمة غير صالح.");
			const duration = edit.duration ? Number(edit.duration) : undefined;
			if (edit.duration && (!Number.isSafeInteger(duration) || (duration as number) <= 0)) throw new Error("المدة بالدقائق عدد صحيح موجب.");
			await updateEntry("episodes", e.id, { data: { video: edit.video, subtitle: edit.subtitle, ...(duration ? { duration } : {}) } });
			if (e.status === "published") await publishEntry("episodes", e.id);
			setEditId("");
			await loadEpisodes();
			return `حُفظت الحلقة ${e.number}${e.status === "published" ? " ونُشر التعديل" : ""}.`;
		});
	const toggleStatus = (e: Episode) =>
		run("status", async () => {
			if (e.status === "published") await unpublishEntry("episodes", e.id);
			else await publishEntry("episodes", e.id);
			await loadEpisodes();
			return e.status === "published" ? `أُلغي نشر الحلقة ${e.number}.` : `نُشرت الحلقة ${e.number}.`;
		});
	const removeEpisode = (e: Episode) =>
		run("del", async () => {
			if (!window.confirm(`نقل الحلقة ${e.number} إلى سلة المحذوفات؟`)) return "أُلغي الحذف.";
			await deleteEntry("episodes", e.id);
			await loadEpisodes();
			return `نُقلت الحلقة ${e.number} إلى سلة المحذوفات.`;
		});

	/* ---------- bulk ---------- */
	const createRows = React.useMemo<{ rows: EpisodeCreateRow[]; problem: string }>(() => {
		const existing = episodes.map((e) => e.number);
		try {
			if (mode === "list") return csv.trim() ? { rows: assignEpisodeNumbers(parseEpisodeCreate(csv), existing), problem: "" } : { rows: [], problem: "" };
			if (mode === "template") {
				if (!tpl.template.trim()) return { rows: [], problem: "" };
				return { rows: assignEpisodeNumbers(fromTemplate({ template: tpl.template.trim(), from: Number(tpl.from), to: Number(tpl.to), pad: Number(tpl.pad), subtitleTemplate: tpl.subtitle.trim() || undefined }), existing), problem: "" };
			}
		} catch (e) {
			return { rows: [], problem: errorText(e) };
		}
		return { rows: [], problem: "" };
	}, [csv, tpl, mode, episodes]);

	const updateRows = React.useMemo<{ rows: LinkUpdateRow[]; problem: string }>(() => {
		if (mode !== "update" || !csv.trim()) return { rows: [], problem: "" };
		try {
			const known = new Set(episodes.map((e) => e.number));
			return { rows: parseLinkUpdate(csv).map((r) => (!r.error && !known.has(r.episodeNumber) ? { ...r, error: `الحلقة ${r.episodeNumber} غير موجودة في هذا الموسم.` } : r)), problem: "" };
		} catch (e) {
			return { rows: [], problem: errorText(e) };
		}
	}, [csv, mode, episodes]);

	const rows = mode === "update" ? updateRows.rows : createRows.rows;
	const problem = mode === "update" ? updateRows.problem : createRows.problem;
	const hasErrors = rows.some((r) => r.error);

	const applyBulk = () =>
		run("bulk", async () => {
			if (!series || !season || !schema) throw new Error("اختر مسلسلًا وموسمًا أولًا.");
			if (hasErrors || rows.length === 0) throw new Error("صحّح الأخطاء أولًا.");
			let done = 0;
			try {
				if (mode !== "update") {
					for (const r of createRows.rows) {
						const n = r.episodeNumber as number;
						await makeEpisode(n, {
							data: { title: episodeTitle(series.title, n), episode_number: n, video: r.video, ...(r.subtitle ? { subtitle: r.subtitle } : {}), ...((r.duration ?? defMinutes) ? { duration: r.duration ?? defMinutes } : {}) },
							slug: episodeSlug(series.slug, season.number, n),
							draft: true,
							references: { [schema.episodes.season]: [season.id] },
						});
						done += 1;
					}
				} else {
					const byNumber = new Map(episodes.map((e) => [e.number, e]));
					for (const r of updateRows.rows) {
						const ep = byNumber.get(r.episodeNumber)!;
						const data: Json = {};
						if (r.video !== undefined) data.video = r.video;
						if (r.subtitle !== undefined) data.subtitle = r.subtitle;
						await updateEntry("episodes", ep.id, { data });
						if (publishAfter && ep.status === "published") await publishEntry("episodes", ep.id);
						done += 1;
					}
				}
			} catch (e) {
				await loadEpisodes();
				throw new Error(`توقفت العملية بعد ${done} من ${rows.length}: ${errorText(e)}`);
			}
			setCsv("");
			await loadEpisodes();
			return mode !== "update" ? `أُنشئت ${done} حلقة كمسودات. راجعها ثم انشرها.${seoNote()}` : `حُدّثت ${done} حلقة${publishAfter ? " (المنشورة منها نُشر تعديلها)" : ""}.`;
		});

	/* ---------- default episode duration ---------- */
	const saveDefault = (scope: "seasons" | "tv") =>
		run("default", async () => {
			const minutes = defInput.trim() === "" ? null : normalizeMinutes(defInput);
			if (defInput.trim() !== "" && minutes === null) throw new Error("المدة عدد صحيح بين 1 و1000 دقيقة.");
			const id = scope === "seasons" ? seasonId : seriesId;
			if (!id) throw new Error("اختر موسمًا أولًا.");
			await setEpisodeDefault(scope, id, minutes);
			if (scope === "seasons") setSeasonDefault(minutes);
			else setSeriesDefault(minutes);
			return minutes ? `حُفظت مدة الحلقة الافتراضية ${minutes} دقيقة ${scope === "seasons" ? "لهذا الموسم" : "للمسلسل كله"}.` : "مُسحت المدة الافتراضية.";
		});

	const missingDuration = episodes.filter((e) => !e.duration);
	const applyDefaultToExisting = () =>
		run("apply-default", async () => {
			if (!defMinutes) throw new Error("لا توجد مدة افتراضية.");
			let done = 0;
			try {
				for (const e of missingDuration) {
					await updateEntry("episodes", e.id, { data: { duration: defMinutes } });
					if (e.status === "published") await publishEntry("episodes", e.id);
					done += 1;
				}
			} catch (err) {
				await loadEpisodes();
				throw new Error(`توقفت العملية بعد ${done} من ${missingDuration.length}: ${errorText(err)}`);
			}
			await loadEpisodes();
			return `طُبّقت مدة ${defMinutes} دقيقة على ${done} حلقة.`;
		});

	const publishDrafts = () =>
		run("publish", async () => {
			if (!season) throw new Error("اختر موسمًا.");
			const problems: string[] = [];
			let n = 0;
			if (season.status !== "published") {
				try {
					await publishEntry("seasons", season.id);
					n += 1;
				} catch (e) {
					problems.push(`الموسم: ${errorText(e)}`);
				}
			}
			for (const ep of episodes.filter((e) => e.status !== "published")) {
				try {
					await publishEntry("episodes", ep.id);
					n += 1;
				} catch (e) {
					problems.push(`الحلقة ${ep.number}: ${errorText(e)}`);
				}
			}
			await loadSeasons(season.id);
			await loadEpisodes();
			if (problems.length) throw new Error(`نُشر ${n} وتعذر ${problems.length}: ${problems.slice(0, 3).join(" — ")}`);
			return n ? `نُشر ${n} سجل.` : "لا توجد مسودات للنشر.";
		});

	const publishSeries = () =>
		run("publish-series", async () => {
			await publishEntry("tv", seriesId);
			await loadSeasons(seasonId);
			return "نُشر المسلسل.";
		});

	if (loading && !series) return <Loader />;
	const drafts = episodes.filter((e) => e.status !== "published").length + (season && season.status !== "published" ? 1 : 0);
	const linkClass = "max-w-[14rem] truncate";

	return (
		<section className="space-y-4" dir="rtl">
			{!compact && series && <h2 className="text-xl font-semibold">{series.title}</h2>}
			{error && <Notice kind="error">{error}</Notice>}
			{message && <Notice kind="info">{message}</Notice>}
			{busy && <Loader />}

			{series && series.status !== "published" && (
				<Notice kind="warn">
					المسلسل ما زال مسودة، فلن تظهر مواسمه وحلقاته للزوار قبل نشره.{" "}
					<Button type="button" onClick={() => void publishSeries()} disabled={!!busy}>نشر المسلسل</Button>
				</Notice>
			)}

			{/* ---- seasons ---- */}
			<div className="flex flex-wrap items-end gap-3">
				<Field label="الموسم">
					<select className={inputClass} value={seasonId} onChange={(e) => setSeasonId(e.target.value)} disabled={seasons.length === 0}>
						{seasons.length === 0 && <option value="">لا توجد مواسم</option>}
						{seasons.map((s) => (
							<option key={s.id} value={s.id}>
								الموسم {s.number} — {statusLabel(s.status)}
							</option>
						))}
					</select>
				</Field>
				<Field label="رقم موسم جديد">
					<input className={inputClass} dir="ltr" inputMode="numeric" value={newSeason} onChange={(e) => setNewSeason(e.target.value)} />
				</Field>
				<Button type="button" onClick={() => void addSeason()} disabled={!!busy}>إضافة موسم</Button>
				{season && <Button type="button" onClick={() => void removeSeason()} disabled={!!busy}>حذف الموسم</Button>}
			</div>

			{season && (
				<>
					{/* ---- default episode duration ---- */}
					<div className="space-y-2 rounded-xl border border-kumo-line p-4">
						<h3 className="text-base font-semibold">مدة الحلقة الافتراضية</h3>
						<p className="text-xs text-kumo-subtle">
							{defMinutes ? `المطبّقة الآن: ${defMinutes} دقيقة (${seasonDefault ? "من هذا الموسم" : "من المسلسل"}). تُضاف تلقائيًا للحلقات الجديدة التي لا تحمل مدة.` : "لا توجد مدة افتراضية. تُسجَّل تلقائيًا عند الاستيراد من ElCinema، أو أدخلها هنا."}
						</p>
						<div className="flex flex-wrap items-end gap-3">
							<Field label="الدقائق"><input className={inputClass} dir="ltr" inputMode="numeric" value={defInput} onChange={(e) => setDefInput(e.target.value)} /></Field>
							<Button type="button" onClick={() => void saveDefault("seasons")} disabled={!!busy}>حفظ لهذا الموسم</Button>
							<Button type="button" onClick={() => void saveDefault("tv")} disabled={!!busy}>حفظ للمسلسل كله</Button>
							{defMinutes && missingDuration.length > 0 && (
								<Button type="button" onClick={() => void applyDefaultToExisting()} disabled={!!busy}>تطبيق على الحلقات بلا مدة ({missingDuration.length})</Button>
							)}
						</div>
					</div>

					{/* ---- episodes table with row actions ---- */}
					<div className="overflow-x-auto rounded-lg border border-kumo-line">
						<table className="w-full text-sm">
							<thead>
								<tr className="text-start text-kumo-subtle">
									<th className="p-2">#</th>
									<th className="p-2">الحالة</th>
									<th className="p-2">الفيديو</th>
									<th className="p-2">الترجمة</th>
									<th className="p-2">المدة</th>
									<th className="p-2">إجراءات</th>
								</tr>
							</thead>
							<tbody>
								{episodes.length === 0 && (
									<tr>
										<td className="p-3 text-kumo-subtle" colSpan={6}>لا توجد حلقات في هذا الموسم.</td>
									</tr>
								)}
								{episodes.map((e) =>
									editId === e.id ? (
										<tr key={e.id} className="border-t border-kumo-line align-top">
											<td className="p-2">{e.number}</td>
											<td className="p-2">{statusLabel(e.status)}</td>
											<td className="p-2"><input className={inputClass} dir="ltr" value={edit.video} onChange={(x) => setEdit({ ...edit, video: x.target.value })} /></td>
											<td className="p-2"><input className={inputClass} dir="ltr" value={edit.subtitle} onChange={(x) => setEdit({ ...edit, subtitle: x.target.value })} /></td>
											<td className="p-2"><input className={inputClass} dir="ltr" inputMode="numeric" value={edit.duration} onChange={(x) => setEdit({ ...edit, duration: x.target.value })} /></td>
											<td className="space-x-2 space-x-reverse whitespace-nowrap p-2">
												<Button type="button" onClick={() => void saveEdit(e)} disabled={!!busy}>حفظ</Button>
												<Button type="button" onClick={() => setEditId("")} disabled={!!busy}>إلغاء</Button>
											</td>
										</tr>
									) : (
										<tr key={e.id} className="border-t border-kumo-line">
											<td className="p-2">{e.number}</td>
											<td className="p-2">{statusLabel(e.status)}{!e.video && <span className="ms-1 text-kumo-danger">· بلا فيديو</span>}</td>
											<td className={`${linkClass} p-2`} dir="ltr" title={e.video}>{e.video || "—"}</td>
											<td className={`${linkClass} p-2`} dir="ltr" title={e.subtitle}>{e.subtitle || "—"}</td>
											<td className="p-2">{e.duration ? `${e.duration} د` : "—"}</td>
											<td className="space-x-2 space-x-reverse whitespace-nowrap p-2">
												<Button type="button" onClick={() => startEdit(e)} disabled={!!busy}>تعديل</Button>
												<Button type="button" onClick={() => void toggleStatus(e)} disabled={!!busy}>{e.status === "published" ? "إلغاء النشر" : "نشر"}</Button>
												<Button type="button" onClick={() => void removeEpisode(e)} disabled={!!busy}>حذف</Button>
											</td>
										</tr>
									),
								)}
							</tbody>
						</table>
					</div>
					{truncated && <Notice kind="warn">يعرض EmDash أول 50 مرجعًا فقط؛ الحلقات التالية لا تظهر هنا ولا تُحتسب في الترقيم التلقائي.</Notice>}

					{/* ---- manual: one episode ---- */}
					<div className="space-y-3 rounded-xl border border-kumo-line p-4">
						<h3 className="text-base font-semibold">إضافة حلقة يدويًا</h3>
						<div className="grid gap-3 sm:grid-cols-4">
							<Field label="رقم الحلقة"><input className={inputClass} dir="ltr" inputMode="numeric" value={one.number} onChange={(e) => setOne({ ...one, number: e.target.value })} /></Field>
							<Field label="رابط الفيديو"><input className={inputClass} dir="ltr" value={one.video} onChange={(e) => setOne({ ...one, video: e.target.value })} placeholder="https://…" /></Field>
							<Field label="رابط الترجمة (اختياري)"><input className={inputClass} dir="ltr" value={one.subtitle} onChange={(e) => setOne({ ...one, subtitle: e.target.value })} /></Field>
							<Field label="المدة بالدقائق (اختياري)"><input className={inputClass} dir="ltr" inputMode="numeric" value={one.duration} onChange={(e) => setOne({ ...one, duration: e.target.value })} placeholder={defMinutes ? `${defMinutes} (الافتراضية)` : ""} /></Field>
						</div>
						<Button type="button" onClick={() => void addOne()} disabled={!!busy}>إضافة الحلقة</Button>
					</div>

					{/* ---- bulk ---- */}
					<div className="space-y-3 rounded-xl border border-kumo-line p-4">
						<h3 className="text-base font-semibold">إضافة أو تحديث دفعة</h3>
						<div className="flex flex-wrap gap-2">
							<Button type="button" onClick={() => setMode("list")} disabled={mode === "list"}>قائمة روابط / CSV</Button>
							<Button type="button" onClick={() => setMode("template")} disabled={mode === "template"}>قالب رابط</Button>
							<Button type="button" onClick={() => setMode("update")} disabled={mode === "update"}>تحديث الروابط</Button>
							<Button type="button" onClick={() => void publishDrafts()} disabled={!!busy || drafts === 0}>نشر المسودات ({drafts})</Button>
						</div>

						{mode === "template" ? (
							<div className="grid gap-3 sm:grid-cols-2">
								<Field label="قالب الفيديو — استخدم {n} أو {nn} (برقم مُصفَّر)"><input className={inputClass} dir="ltr" value={tpl.template} onChange={(e) => setTpl({ ...tpl, template: e.target.value })} placeholder="https://cdn.example/show/{nn}.mp4" /></Field>
								<Field label="قالب الترجمة (اختياري)"><input className={inputClass} dir="ltr" value={tpl.subtitle} onChange={(e) => setTpl({ ...tpl, subtitle: e.target.value })} placeholder="https://cdn.example/show/{nn}.vtt" /></Field>
								<Field label="من حلقة"><input className={inputClass} dir="ltr" inputMode="numeric" value={tpl.from} onChange={(e) => setTpl({ ...tpl, from: e.target.value })} /></Field>
								<Field label="إلى حلقة"><input className={inputClass} dir="ltr" inputMode="numeric" value={tpl.to} onChange={(e) => setTpl({ ...tpl, to: e.target.value })} /></Field>
							</div>
						) : (
							<>
								<p className="text-xs text-kumo-subtle" dir="ltr">
									{mode === "list"
										? "رابط في كل سطر (يُكتشف رقم الحلقة من الرابط: S02E05 / ep-12 / الحلقة 5 / 12.mp4) — أو CSV: video,subtitle,episode_number,duration"
										: "episode_number,video,subtitle  (فارغ = بلا تغيير، CLEAR = حذف)"}
								</p>
								<textarea className={`${inputClass} font-mono`} dir="ltr" rows={compact ? 5 : 8} value={csv} onChange={(e) => setCsv(e.target.value)} placeholder={mode === "list" ? "https://cdn.example/show/S01E01.mp4\nhttps://cdn.example/show/S01E02.mp4" : "episode_number,video\n3,https://cdn.example/3-new.mp4"} />
							</>
						)}

						{mode === "update" && (
							<label className="flex items-center gap-2 text-sm">
								<input type="checkbox" checked={publishAfter} onChange={(e) => setPublishAfter(e.target.checked)} />
								نشر تعديل الحلقات المنشورة فورًا (تعديل سجل منشور يُنشئ مسودة حتى يُنشر)
							</label>
						)}
						{problem && <Notice kind="error">{problem}</Notice>}
						{rows.length > 0 && (
							<ul className="max-h-60 space-y-1 overflow-y-auto text-sm">
								{rows.map((r, i) => (
									<li key={`${r.line}-${i}`} className={r.error ? "text-kumo-danger" : ""}>
										سطر {r.line}: {r.episodeNumber ? `الحلقة ${r.episodeNumber}` : "—"} {r.error ? `— ${r.error}` : "✓"}
									</li>
								))}
							</ul>
						)}
						<Button type="button" onClick={() => void applyBulk()} disabled={!!busy || rows.length === 0 || hasErrors}>
							{mode === "update" ? `تحديث ${rows.length || ""} حلقة` : `إنشاء ${rows.length || ""} حلقة كمسودات`}
						</Button>
					</div>
				</>
			)}
		</section>
	);
}
