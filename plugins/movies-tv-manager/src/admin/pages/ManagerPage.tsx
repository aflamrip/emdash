import * as React from "react";
import { Loader } from "@cloudflare/kumo";
import { errorText, listAll, type Json } from "../lib/api.ts";
import { Field, Notice, inputClass } from "../lib/ui.tsx";
import { SeasonsManager } from "../components/SeasonsManager.tsx";
import { nameKey } from "../../shared/text.ts";

export function ManagerPage() {
	const [series, setSeries] = React.useState<Json[] | null>(null);
	const [error, setError] = React.useState("");
	const [query, setQuery] = React.useState("");
	const [selected, setSelected] = React.useState("");

	React.useEffect(() => {
		listAll("tv").then(setSeries, (e) => setError(errorText(e)));
	}, []);

	const filtered = React.useMemo(() => {
		const q = nameKey(query);
		return (series ?? []).filter((s) => !q || nameKey(String(s.data?.title ?? s.title ?? "")).includes(q) || String(s.slug ?? "").includes(q));
	}, [series, query]);

	return (
		<main className="space-y-5 p-6" dir="rtl">
			<header className="space-y-1">
				<h1 className="text-2xl font-semibold">المسلسلات والمواسم والحلقات</h1>
				<p className="text-sm text-kumo-subtle">أنشئ المواسم والحلقات وحدّث روابط الفيديو والترجمة دفعة واحدة. تُنشأ السجلات كمسودات.</p>
			</header>
			{error && <Notice kind="error">{error}</Notice>}
			{!series && !error && <Loader />}
			{series && (
				<div className="grid gap-3 sm:grid-cols-2">
					<Field label="بحث عن مسلسل">
						<input className={inputClass} value={query} onChange={(e) => setQuery(e.target.value)} />
					</Field>
					<Field label="المسلسل">
						<select className={inputClass} value={selected} onChange={(e) => setSelected(e.target.value)}>
							<option value="">— اختر —</option>
							{filtered.map((s) => (
								<option key={s.id} value={s.id}>
									{String(s.data?.title ?? s.title ?? s.slug)}
								</option>
							))}
						</select>
					</Field>
				</div>
			)}
			{selected && <SeasonsManager key={selected} seriesId={selected} />}
		</main>
	);
}
