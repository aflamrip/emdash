import * as React from "react";
import { Button, Loader } from "@cloudflare/kumo";
import { createEntry, errorText, getEntry, idOf, listAll, loadConfig, loadFieldSlugs, pluginPost, publishEntry, setEpisodeDefault, unwrap, getItem, updateEntry, type Json } from "../lib/api.ts";
import { Field, Notice, inputClass } from "../lib/ui.tsx";
import { nameKey } from "../../shared/text.ts";
import { personSlug, seasonSlug, slugifyAscii } from "../../shared/slug.ts";
import { normalizeSeriesTitle, seasonTitle } from "../../shared/titles.ts";
import { pickFields } from "../../shared/fields.ts";
import { categorySlug, entryTitle, looksForeign, moviePageTitle, plainTitle, seriesPageTitle } from "../../shared/seo-titles.ts";

interface Person {
	name: string;
	slugSource?: string;
	sourceId?: string;
	englishName?: string;
}
interface Work {
	collection: "movies" | "tv";
	sourceId: string;
	title: string;
	seriesTitle: string;
	seriesOriginalTitle: string | null;
	seasonHint: number | null;
	foreign: boolean | null;
	originalTitle: string | null;
	release: string | null;
	duration: number | null;
	excerpt: string | null;
	posterUrl: string | null;
	genres: string[];
	director: Person | null;
	people: Person[];
}
interface SeriesRow {
	id: string;
	slug: string;
	title: string;
	release: string;
}
interface Preview {
	collection: "movies" | "tv";
	work: Work;
	duplicate: { entryId: string; entryCollection: string; slug: string | null } | null;
	/** Existing series (season-works only). */
	series: SeriesRow[];
	matchId: string;
}

/**
 * Find an existing person (by slug, then by name) or create one. Cast & crew are always left
 * PUBLISHED: new people are published right after creation, and an existing person that is
 * still a draft is published too.
 */
async function ensurePeople(people: Person[], englishNames: Record<string, string>): Promise<{ ids: Map<string, string>; notes: string[] }> {
	const existing = await listAll("people");
	const bySlug = new Map<string, Json>();
	const byName = new Map<string, Json>();
	for (const e of existing) {
		if (!e.id) continue;
		if (e.slug) bySlug.set(String(e.slug), e);
		const title = e.data?.title ?? e.title;
		if (typeof title === "string") byName.set(nameKey(title), e);
	}
	const ids = new Map<string, string>();
	const notes: string[] = [];
	for (const p of people) {
		const key = nameKey(p.name);
		if (ids.has(key)) continue;
		// URL = the English name (editable in the preview): /people/mohammad-ramadan
		let slug = personSlug({ name: p.name, englishName: englishNames[key], slugSource: p.slugSource, sourceId: p.sourceId });
		const sameSlug = bySlug.get(slug);
		const sameSlugName = sameSlug ? nameKey(String(sameSlug.data?.title ?? sameSlug.title ?? "")) : "";
		// the same slug on a DIFFERENT person is not a match: keep both, disambiguate the new URL
		const found = (sameSlug && sameSlugName === key ? sameSlug : undefined) ?? byName.get(key);
		if (!found && sameSlug) slug = `${slug}-${p.sourceId ?? "2"}`;
		let id: string;
		let status: string;
		if (found) {
			id = String(found.id);
			status = String(found.status ?? "");
		} else {
			const created = await createEntry("people", { data: { title: p.name }, slug, draft: false });
			id = idOf(created);
			status = String(getItem(created)?.status ?? "");
		}
		if (!id) throw new Error(`تعذر إنشاء الشخص «${p.name}».`);
		// An older import left a hashed URL (person-e55hcz): give it the English-name URL now that we have one.
		const oldSlug = String(found?.slug ?? "");
		if (found && /^person-[a-z0-9]+$/.test(oldSlug) && englishNames[key]?.trim() && !bySlug.has(slug)) {
			try {
				await updateEntry("people", id, { slug });
				bySlug.set(slug, found);
				notes.push(`رابط «${p.name}» صار /people/${slug}.`);
			} catch (e) {
				notes.push(`تعذر تغيير رابط «${p.name}»: ${errorText(e)}`);
			}
		}
		if (status !== "published") {
			try {
				await publishEntry("people", id);
			} catch (e) {
				notes.push(`«${p.name}» بقي مسودة: ${errorText(e)}`);
			}
		}
		ids.set(key, id);
	}
	return { ids, notes };
}

async function createWithSlugFallback(collection: string, body: Json, candidates: string[]): Promise<Json> {
	let last: unknown;
	for (const slug of candidates) {
		try {
			return await createEntry(collection, { ...body, slug });
		} catch (e) {
			last = e;
			if (!/slug|exist|conflict|duplicate|409|مستخدم|موجود/i.test(errorText(e))) throw e;
		}
	}
	throw last instanceof Error ? last : new Error("تعذر إيجاد slug متاح.");
}

/** An existing series matches a season-work when its title contains the Arabic or the original series name. */
function matchesSeries(existingTitle: string, work: Work): boolean {
	const have = nameKey(normalizeSeriesTitle(existingTitle));
	return [work.seriesTitle, work.seriesOriginalTitle]
		.filter((x): x is string => !!x && x.trim().length > 1)
		.some((name) => {
			const want = nameKey(plainTitle(name));
			return have === want || have.includes(want);
		});
}

export function ImportPage() {
	const [url, setUrl] = React.useState("");
	const [loading, setLoading] = React.useState(false);
	const [saving, setSaving] = React.useState(false);
	const [preview, setPreview] = React.useState<Preview | null>(null);
	const [error, setError] = React.useState("");
	const [message, setMessage] = React.useState("");
	const [created, setCreated] = React.useState<{ collection: string; id: string } | null>(null);
	const [withSynopsis, setWithSynopsis] = React.useState(true);
	/** "" = create a new series; otherwise add this work as a season of that series. */
	const [seasonTarget, setSeasonTarget] = React.useState("");
	/** Arabic / foreign: decides the title wording, the category and the "مترجم اون لاين" suffix. */
	const [foreign, setForeign] = React.useState(false);
	/** English name per person (nameKey → text): becomes the /people/{slug} URL. */
	const [englishNames, setEnglishNames] = React.useState<Record<string, string>>({});

	const runPreview = async () => {
		setLoading(true);
		setError("");
		setMessage("");
		setCreated(null);
		setPreview(null);
		try {
			const r = unwrap<Json>(await pluginPost("elcinema/preview", { url }));
			if (!r.ok) throw new Error(r.message ?? "تعذر جلب البيانات.");
			// A remembered import whose entry was deleted must not block re-import.
			let duplicate = r.duplicate as Preview["duplicate"];
			if (duplicate) duplicate = await getEntry(duplicate.entryCollection ?? r.collection, duplicate.entryId).then(() => duplicate, () => null);

			// ElCinema publishes each season of a foreign series as its own work ("Dexter S2").
			let series: SeriesRow[] = [];
			let matchId = "";
			if (r.collection === "tv" && r.work.seasonHint) {
				series = (await listAll("tv")).map((e) => ({ id: String(e.id), slug: String(e.slug ?? ""), title: String(e.data?.title ?? e.title ?? ""), release: String(e.data?.release ?? "") }));
				matchId = series.find((s) => matchesSeries(s.title, r.work))?.id ?? "";
			}
			setPreview({ collection: r.collection, work: r.work, duplicate, series, matchId });
			setSeasonTarget(matchId);
			setForeign(r.work.foreign ?? looksForeign(r.work.originalTitle ?? ""));
			const names: Record<string, string> = {};
			for (const p of [...(r.work.director ? [r.work.director] : []), ...r.work.people] as Person[]) names[nameKey(p.name)] = p.englishName ?? "";
			setEnglishNames(names);
		} catch (e) {
			setError(errorText(e));
		} finally {
			setLoading(false);
		}
	};

	const save = async () => {
		if (!preview || preview.duplicate) return;
		const { work, collection } = preview;
		setSaving(true);
		setError("");
		setMessage("");
		const notes: string[] = [];
		try {
			const { schema } = await loadConfig();
			const fields = schema[collection];

			// 0) a season-work of an existing series → create only the season (no image / synopsis fields on seasons)
			if (collection === "tv" && work.seasonHint && seasonTarget) {
				const parent = preview.series.find((s) => s.id === seasonTarget);
				if (!parent?.slug) throw new Error("المسلسل المختار بلا slug.");
				const n = work.seasonHint;
				const sPicked = pickFields("seasons", { title: seasonTitle(parent.title, n), season_number: n, release: work.release }, await loadFieldSlugs("seasons"));
				const created = await createEntry("seasons", { data: sPicked.data, slug: seasonSlug(parent.slug, n), draft: true, references: { [schema.seasons.tv]: [parent.id] } });
				const sid = idOf(created);
				if (!sid) throw new Error("لم يُرجع EmDash معرّف الموسم الجديد.");
				if (work.duration) await setEpisodeDefault("seasons", sid, work.duration).catch(() => notes.push("تعذر حفظ مدة الحلقة الافتراضية للموسم."));
				await pluginPost("elcinema/remember", { sourceId: work.sourceId, collection, entryId: sid, entryCollection: "seasons" }).catch(() => notes.push("تعذر حفظ علامة المصدر."));
				setCreated({ collection: "seasons", id: sid });
				setMessage(`أُنشئ الموسم ${n} كمسودة تحت «${plainTitle(parent.title)}»${work.duration ? ` (مدة الحلقة الافتراضية ${work.duration} دقيقة)` : ""}. أضف حلقاته من «المسلسلات والمواسم والحلقات».${notes.length ? ` — ${notes.join(" — ")}` : ""}`);
				return;
			}

			// 1) people (director + up to 5 cast), always published
			const everyone = [...(work.director ? [work.director] : []), ...work.people];
			const { ids, notes: peopleNotes } = everyone.length ? await ensurePeople(everyone, englishNames) : { ids: new Map<string, string>(), notes: [] as string[] };
			notes.push(...peopleNotes);
			const directorIds = work.director ? [ids.get(nameKey(work.director.name))!].filter(Boolean) : [];
			const castIds = work.people.map((p) => ids.get(nameKey(p.name))!).filter(Boolean);

			// 2) poster (server-side download → media library); failure never blocks the import
			let image: Json | undefined;
			if (work.posterUrl) {
				const r = unwrap<Json>(await pluginPost("elcinema/poster", { posterUrl: work.posterUrl, title: work.title, sourceId: work.sourceId }).catch((e) => ({ ok: false, message: errorText(e) })));
				if (r.ok) image = r.image;
				else notes.push(`البوستر: ${r.message ?? "تعذر الرفع"}`);
			}

			// 3) the work, always as a draft. Title rules: no brackets; foreign works keep the original name.
			const finalTitle = entryTitle({
				title: collection === "tv" ? work.seriesTitle : work.title,
				originalTitle: collection === "tv" ? work.seriesOriginalTitle : work.originalTitle,
				foreign,
			});
			const live = await loadFieldSlugs(collection);
			const picked = pickFields(collection, { title: finalTitle, excerpt: withSynopsis ? work.excerpt : null, release: work.release, duration: work.duration, featured_image: image }, live);
			// `duration` belongs to episodes: for a series the runtime becomes the default episode duration.
			const seriesMinutes = collection === "tv" ? work.duration : null;
			const base = slugifyAscii(work.originalTitle || work.title) || `${collection}-${work.sourceId}`;
			const candidates = [base, ...(work.release ? [`${base}-${work.release}`] : []), `${base}-${work.sourceId}`];
			const pageTitle = collection === "movies" ? moviePageTitle({ title: finalTitle, year: work.release, foreign }) : seriesPageTitle({ title: finalTitle, foreign });
			const entry = await createWithSlugFallback(
				collection,
				{ data: picked.data, draft: true, references: { [fields.director]: directorIds, [fields.cast]: castIds } },
				candidates,
			);
			const id = idOf(entry);
			if (!id) throw new Error("لم يُرجع EmDash معرّف السجل الجديد.");
			if (seriesMinutes) await setEpisodeDefault("tv", id, seriesMinutes).catch(() => notes.push("تعذر حفظ مدة الحلقة الافتراضية."));

			// 4) genres + Arabic/foreign category + source marker (best effort; reported, not fatal)
			const g = unwrap<Json>(await pluginPost("elcinema/genres", { collection, entryId: id, genres: work.genres, categorySlug: categorySlug(collection, foreign) }).catch((e) => ({ ok: false, message: errorText(e) })));
			if (!g.ok) notes.push(`التصنيفات: ${g.message ?? "لم تُربط"}`);
			else if (g.category === false) notes.push(`لم يوجد تصنيف «${categorySlug(collection, foreign)}» في الموقع؛ أضفه من التصنيفات.`);
			await pluginPost("elcinema/remember", { sourceId: work.sourceId, collection, entryId: id }).catch(() => notes.push("تعذر حفظ علامة المصدر؛ راجع السجل قبل إعادة الاستيراد."));

			setCreated({ collection, id });
			setMessage(`تم إنشاء «${finalTitle}» كمسودة (${collection === "movies" ? "فيلم" : "مسلسل"}، ${foreign ? "أجنبي" : "عربي"}).${seriesMinutes ? ` مدة الحلقة الافتراضية ${seriesMinutes} دقيقة.` : ""} عنوان الصفحة: «${pageTitle}». راجع البيانات ثم انشره.${notes.length ? ` — ${notes.join(" — ")}` : ""}`);
		} catch (e) {
			setError(`${errorText(e)}${notes.length ? ` (${notes.join(" — ")})` : ""}`);
		} finally {
			setSaving(false);
		}
	};

	const work = preview?.work;
	const shownTitle = work && preview ? entryTitle({ title: preview.collection === "tv" ? work.seriesTitle : work.title, originalTitle: preview.collection === "tv" ? work.seriesOriginalTitle : work.originalTitle, foreign }) : "";
	return (
		<main className="space-y-5 p-6" dir="rtl">
			<header className="space-y-1">
				<h1 className="text-2xl font-semibold">استيراد عمل من ElCinema</h1>
				<p className="text-sm text-kumo-subtle">يُجلب العمل ويُعرض للمعاينة، ثم يُحفظ كمسودة. لا يُنشر شيء تلقائيًا.</p>
			</header>

			<section className="space-y-3 rounded-xl border border-kumo-line p-4">
				<Field label="رابط العمل أو رقم ID">
					<input className={inputClass} dir="ltr" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://elcinema.com/work/2083144/ أو 2083144" />
				</Field>
				<Button type="button" onClick={() => void runPreview()} disabled={loading || !url.trim()}>
					{loading ? "جارٍ الجلب…" : "جلب ومعاينة"}
				</Button>
				{loading && <Loader />}
			</section>

			{error && <Notice kind="error">{error}</Notice>}
			{message && <Notice kind="info">{message}</Notice>}
			{created && (
				<a className="text-sm underline" href={`/_emdash/admin/content/${created.collection}/${created.id}`}>
					فتح السجل في المحرر
				</a>
			)}

			{work && preview && (
				<section className="space-y-4 rounded-xl border border-kumo-line p-4">
					<div className="flex flex-wrap gap-4">
						{work.posterUrl && <img src={work.posterUrl} alt={work.title} referrerPolicy="no-referrer" className="h-48 w-32 rounded-lg object-cover" />}
						<div className="min-w-0 flex-1 space-y-1 text-sm">
							<h2 className="text-xl font-semibold">{shownTitle}{work.seasonHint ? ` — الموسم ${work.seasonHint}` : ""}</h2>
							<p className="text-kumo-subtle">النوع المكتشف: {preview.collection === "movies" ? "فيلم (movies)" : "مسلسل (tv)"}</p>
							<p>السنة: {work.release ?? "—"} · المدة: {work.duration ? `${work.duration} دقيقة` : "—"}</p>
							{work.director && <p>المخرج: {work.director.name}</p>}
							<p>الطاقم: {work.people.map((p) => p.name).join("، ") || "—"}</p>
							{work.genres.length > 0 && <p>الأنواع: {work.genres.join("، ")}</p>}
							<p className="text-kumo-subtle">
								البلد: {work.countries.length ? work.countries.join("، ").toUpperCase() : "—"} · اللغة: {work.languages.length ? work.languages.join("، ") : "—"}
							</p>
						</div>
					</div>

					{!preview.duplicate && !(preview.collection === "tv" && work.seasonHint && seasonTarget) && (work.director || work.people.length > 0) && (
						<div className="space-y-2 rounded-lg border border-kumo-line p-3">
							<h3 className="text-sm font-semibold">روابط المخرج والطاقم (بالاسم الإنجليزي)</h3>
							<p className="text-xs text-kumo-subtle">الاسم مأخوذ من صفحة الشخص في ElCinema ويمكنك تصحيحه قبل الحفظ؛ منه يتكوّن رابط الصفحة. إن لم يوجد يُستخدم رابط مشفّر.</p>
							{[...(work.director ? [work.director] : []), ...work.people].map((p) => (
								<div key={nameKey(p.name)} className="grid items-center gap-2 sm:grid-cols-[10rem_1fr_1fr]">
									<span className="text-sm">{p.name}</span>
									<input className={inputClass} dir="ltr" value={englishNames[nameKey(p.name)] ?? ""} onChange={(e) => setEnglishNames((m) => ({ ...m, [nameKey(p.name)]: e.target.value }))} />
									<span className="truncate text-xs text-kumo-subtle" dir="ltr">/people/{personSlug({ name: p.name, englishName: englishNames[nameKey(p.name)], slugSource: p.slugSource, sourceId: p.sourceId })}</span>
								</div>
							))}
						</div>
					)}

					{!preview.duplicate && !(preview.collection === "tv" && work.seasonHint && seasonTarget) && (
						<div className="space-y-2 rounded-lg border border-kumo-line p-3">
							<Field label="أصل العمل (يحدد العنوان والتصنيف وعبارة «مترجم اون لاين»)">
								<select className={inputClass} value={foreign ? "foreign" : "arabic"} onChange={(e) => setForeign(e.target.value === "foreign")}>
									<option value="arabic">عربي</option>
									<option value="foreign">أجنبي (يُضاف الاسم الأصلي وعبارة «مترجم اون لاين»)</option>
								</select>
							</Field>
							{work.foreign === null && <Notice kind="warn">لم يُعثر على بلد الإنتاج أو اللغة في الصفحة؛ اختر الأصل بنفسك.</Notice>}
							<p className="text-xs text-kumo-subtle">
								عنوان السجل: «{shownTitle}» · عنوان الصفحة: «{preview.collection === "movies" ? moviePageTitle({ title: shownTitle, year: work.release, foreign }) : seriesPageTitle({ title: shownTitle, foreign })}»
							</p>
						</div>
					)}

					{preview.collection === "tv" && work.seasonHint && !preview.duplicate && (
						<div className="space-y-2 rounded-lg border border-kumo-line p-3">
							<p className="text-sm font-medium">هذا العمل هو الموسم {work.seasonHint} من «{work.seriesTitle}» في ElCinema.</p>
							<Field label="الوجهة">
								<select className={inputClass} value={seasonTarget} onChange={(e) => setSeasonTarget(e.target.value)}>
									<option value="">إنشاء مسلسل جديد باسم «{work.seriesTitle}»</option>
									{preview.series.map((s) => (
										<option key={s.id} value={s.id}>
											إضافة كموسم {work.seasonHint} إلى: {plainTitle(s.title)}
										</option>
									))}
								</select>
							</Field>
							{!seasonTarget && work.seasonHint > 1 && <Notice kind="warn">هذا ليس الموسم الأول: الأفضل اختيار المسلسل الموجود حتى يبقى الهيكل (مسلسل ← موسم ← حلقات) صحيحًا.</Notice>}
						</div>
					)}

					{work.excerpt && !(preview.collection === "tv" && work.seasonHint && seasonTarget) && (
						<div className="space-y-2">
							<label className="flex items-center gap-2 text-sm">
								<input type="checkbox" checked={withSynopsis} onChange={(e) => setWithSynopsis(e.target.checked)} />
								استيراد القصة
							</label>
							<p className="whitespace-pre-wrap text-sm leading-7">{work.excerpt}</p>
						</div>
					)}

					{preview.duplicate ? (
						<Notice kind="warn">
							هذا العمل مستورد سابقًا (السجل {preview.duplicate.entryId}). افتحه من قائمة المحتوى وعدّله هناك بدل إعادة الاستيراد.
						</Notice>
					) : (
						<div className="flex gap-2">
							<Button type="button" onClick={() => void save()} disabled={saving}>
								{saving ? "جارٍ الإنشاء…" : seasonTarget ? "إنشاء الموسم كمسودة" : "إنشاء كمسودة"}
							</Button>
							<Button type="button" onClick={() => setPreview(null)} disabled={saving}>
								إلغاء
							</Button>
						</div>
					)}
					{saving && <Loader />}
				</section>
			)}
		</main>
	);
}
