import * as React from "react";
import { Button, Loader } from "@cloudflare/kumo";
import { errorText, listAll, updateEntry, type Json } from "../lib/api.ts";
import { Notice, inputClass } from "../lib/ui.tsx";
import { personSlug, slugifyAscii } from "../../shared/slug.ts";
import { transliterateName } from "../../shared/translit.ts";

interface Row {
	id: string;
	name: string;
	slug: string;
	english: string;
}

const HASHED = /^person-[a-z0-9]+$/;

/**
 * Old imports gave people hashed URLs (/people/person-e55hcz). This lists them with a proposed English
 * name and renames the slug. The OLD URL stops working (no redirect is created), so run it before the
 * site is indexed or add redirects afterwards.
 */
export function PeopleSlugsPage() {
	const [rows, setRows] = React.useState<Row[] | null>(null);
	const [taken, setTaken] = React.useState<Set<string>>(new Set());
	const [error, setError] = React.useState("");
	const [message, setMessage] = React.useState("");
	const [busy, setBusy] = React.useState(false);
	const [picked, setPicked] = React.useState<Set<string>>(new Set());

	const load = React.useCallback(async () => {
		setError("");
		try {
			const people = await listAll("people");
			setTaken(new Set(people.map((p: Json) => String(p.slug ?? ""))));
			const hashed = people
				.filter((p: Json) => HASHED.test(String(p.slug ?? "")))
				.map((p: Json): Row => ({ id: String(p.id), name: String(p.data?.title ?? p.title ?? ""), slug: String(p.slug), english: transliterateName(String(p.data?.title ?? p.title ?? "")) }));
			setRows(hashed);
			setPicked(new Set(hashed.map((r: Row) => r.id)));
		} catch (e) {
			setError(errorText(e));
		}
	}, []);
	React.useEffect(() => void load(), [load]);

	const newSlug = (r: Row) => personSlug({ name: r.name, englishName: r.english });

	const apply = async () => {
		const targets = (rows ?? []).filter((r) => picked.has(r.id));
		if (!targets.length || !window.confirm(`تغيير رابط ${targets.length} شخص؟ الروابط القديمة ستتوقف عن العمل.`)) return;
		setBusy(true);
		setError("");
		const used = new Set(taken);
		let done = 0;
		const failed: string[] = [];
		for (const r of targets) {
			let slug = newSlug(r);
			if (used.has(slug) && slug !== r.slug) slug = `${slug}-${r.slug.replace(/^person-/, "")}`;
			try {
				await updateEntry("people", r.id, { slug });
				used.add(slug);
				done += 1;
			} catch (e) {
				failed.push(`${r.name}: ${errorText(e)}`);
			}
		}
		setBusy(false);
		setMessage(`غُيّر رابط ${done} من ${targets.length}.`);
		if (failed.length) setError(`تعذر ${failed.length}: ${failed.slice(0, 3).join(" — ")}`);
		await load();
	};

	return (
		<main className="space-y-5 p-6" dir="rtl">
			<header className="space-y-1">
				<h1 className="text-2xl font-semibold">روابط الأشخاص</h1>
				<p className="text-sm text-kumo-subtle">يحوّل الروابط المشفّرة القديمة (person-e55hcz) إلى اسم إنجليزي (mohammad-ramadan). عدّل الاسم المقترح عند الحاجة. الرابط القديم يتوقف عن العمل.</p>
			</header>
			{error && <Notice kind="error">{error}</Notice>}
			{message && <Notice kind="info">{message}</Notice>}
			{!rows && !error && <Loader />}
			{rows && rows.length === 0 && <Notice kind="info">لا توجد روابط مشفّرة. كل الأشخاص لديهم روابط بأسماء ✓</Notice>}
			{rows && rows.length > 0 && (
				<>
					<div className="flex items-center gap-2">
						<Button type="button" onClick={() => void apply()} disabled={busy || picked.size === 0}>تغيير الروابط المحددة ({picked.size})</Button>
						{busy && <Loader />}
					</div>
					<div className="overflow-x-auto rounded-lg border border-kumo-line">
						<table className="w-full text-sm">
							<thead>
								<tr className="text-start text-kumo-subtle">
									<th className="p-2" />
									<th className="p-2">الاسم</th>
									<th className="p-2">الاسم الإنجليزي</th>
									<th className="p-2">الرابط الجديد</th>
									<th className="p-2">القديم</th>
								</tr>
							</thead>
							<tbody>
								{rows.slice(0, 200).map((r) => (
									<tr key={r.id} className="border-t border-kumo-line">
										<td className="p-2"><input type="checkbox" checked={picked.has(r.id)} onChange={() => setPicked((c) => { const n = new Set(c); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; })} aria-label="تحديد" /></td>
										<td className="p-2">{r.name}</td>
										<td className="p-2"><input className={inputClass} dir="ltr" value={r.english} onChange={(e) => setRows((cur) => (cur ?? []).map((x) => (x.id === r.id ? { ...x, english: e.target.value } : x)))} /></td>
										<td className="p-2" dir="ltr">/people/{newSlug(r) || slugifyAscii(r.english)}</td>
										<td className="p-2 text-kumo-subtle" dir="ltr">{r.slug}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</>
			)}
		</main>
	);
}
