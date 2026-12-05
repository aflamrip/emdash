import { isHttpUrl, normalizeDigits } from "./text.ts";
import { detectEpisodeNumber } from "./episodes.ts";

export const MAX_BULK_ROWS = 100;
/** Cell keyword that clears a stored value in update mode. */
export const CLEAR = "CLEAR";

export interface EpisodeCreateRow {
	line: number;
	episodeNumber?: number;
	video: string;
	subtitle: string;
	duration?: number;
	error?: string;
}
export interface LinkUpdateRow {
	line: number;
	episodeNumber: number;
	/** undefined = leave unchanged, "" = clear */
	video?: string;
	subtitle?: string;
	error?: string;
}

function splitLine(line: string, delimiter: string): string[] {
	const cells: string[] = [];
	let cell = "";
	let quoted = false;
	for (let i = 0; i < line.length; i += 1) {
		const ch = line[i];
		if (ch === '"' && quoted && line[i + 1] === '"') {
			cell += '"';
			i += 1;
		} else if (ch === '"') quoted = !quoted;
		else if (ch === delimiter && !quoted) {
			cells.push(cell.trim());
			cell = "";
		} else cell += ch;
	}
	cells.push(cell.trim());
	return cells;
}

function table(input: string, supported: string[], required: string[]) {
	const lines = input.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
	if (lines.length < 2) throw new Error("أدخل صف العناوين وصفًا واحدًا على الأقل.");
	const delimiter = lines[0].includes("\t") ? "\t" : ",";
	const headers = splitLine(lines[0], delimiter).map((h) => h.toLowerCase());
	for (const r of required) if (!headers.includes(r)) throw new Error(`العمود ${r} مطلوب.`);
	const unknown = headers.filter((h) => !supported.includes(h));
	if (unknown.length) throw new Error(`أعمدة غير مدعومة: ${unknown.join(", ")}`);
	if (new Set(headers).size !== headers.length) throw new Error("يوجد اسم عمود مكرر في صف العناوين.");
	if (lines.length - 1 > MAX_BULK_ROWS) throw new Error(`الحد الأقصى ${MAX_BULK_ROWS} صفًا في الدفعة الواحدة.`);
	return lines.slice(1).map((line, i) => {
		const cells = splitLine(line, delimiter);
		const rec: Record<string, string> = {};
		headers.forEach((h, c) => {
			rec[h] = cells[c] ?? "";
		});
		return { line: i + 2, rec };
	});
}

function positiveInt(raw: string): number | undefined {
	const v = normalizeDigits(raw.trim());
	if (!/^\d+$/.test(v)) return undefined;
	const n = Number(v);
	return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

/**
 * Create mode. Either CSV/TSV with columns video (required), subtitle, episode_number, duration (minutes),
 * or a plain list of URLs — one per line, no header — where the episode number is detected from each
 * URL (S02E05, ep-12, الحلقة 5, 12.mp4) and otherwise assigned in order.
 */
export function parseEpisodeCreate(input: string): EpisodeCreateRow[] {
	const lines = input.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
	if (lines.length > 0 && lines.every((l) => /^https?:\/\/\S+$/i.test(l))) {
		if (lines.length > MAX_BULK_ROWS) throw new Error(`الحد الأقصى ${MAX_BULK_ROWS} صفًا في الدفعة الواحدة.`);
		return lines.map((video, i) => {
			const row: EpisodeCreateRow = { line: i + 1, video, subtitle: "" };
			const n = detectEpisodeNumber(video);
			if (n) row.episodeNumber = n;
			if (!isHttpUrl(video)) row.error = "رابط video غير صالح.";
			return row;
		});
	}
	return table(input, ["video", "subtitle", "episode_number", "duration"], ["video"]).map(({ line, rec }) => {
		const row: EpisodeCreateRow = { line, video: rec.video ?? "", subtitle: (rec.subtitle ?? "").toUpperCase() === "NULL" ? "" : rec.subtitle ?? "" };
		if (rec.episode_number) {
			row.episodeNumber = positiveInt(rec.episode_number);
			if (!row.episodeNumber) row.error = "رقم الحلقة يجب أن يكون عددًا صحيحًا موجبًا.";
		}
		if (!row.error && rec.duration) {
			row.duration = positiveInt(rec.duration);
			if (!row.duration) row.error = "مدة الحلقة يجب أن تكون عددًا صحيحًا من الدقائق.";
		}
		if (!row.error && !isHttpUrl(row.video)) row.error = "رابط video غير صالح.";
		if (!row.error && row.subtitle && !isHttpUrl(row.subtitle)) row.error = "رابط subtitle غير صالح.";
		return row;
	});
}

/**
 * Give numberless rows the next free numbers after `existing`, and flag duplicates
 * (inside the batch or against `existing`). Pure: returns new rows.
 */
export function assignEpisodeNumbers(rows: EpisodeCreateRow[], existing: Iterable<number>): EpisodeCreateRow[] {
	const taken = new Set(existing);
	const batch = new Set<number>();
	let next = Math.max(0, ...taken);
	return rows.map((r) => {
		if (r.error) return r;
		const n = r.episodeNumber ?? ++next;
		if (taken.has(n)) return { ...r, episodeNumber: n, error: `الحلقة ${n} موجودة بالفعل في هذا الموسم.` };
		if (batch.has(n)) return { ...r, episodeNumber: n, error: `رقم الحلقة ${n} مكرر داخل الدفعة.` };
		batch.add(n);
		next = Math.max(next, n);
		return { ...r, episodeNumber: n };
	});
}

/** Update mode. Columns: episode_number (required), video, subtitle. Blank = unchanged, CLEAR = remove. */
export function parseLinkUpdate(input: string): LinkUpdateRow[] {
	const rows = table(input, ["episode_number", "video", "subtitle"], ["episode_number"]).map(({ line, rec }): LinkUpdateRow => {
		const n = positiveInt(rec.episode_number ?? "");
		const row: LinkUpdateRow = { line, episodeNumber: n ?? 0 };
		if (!n) return { ...row, error: "رقم الحلقة مطلوب وصحيح." };
		for (const key of ["video", "subtitle"] as const) {
			const v = rec[key];
			if (v === undefined || v === "") continue;
			if (v.toUpperCase() === CLEAR) row[key] = "";
			else if (!isHttpUrl(v)) return { ...row, error: `رابط ${key} غير صالح.` };
			else row[key] = v;
		}
		if (row.video === undefined && row.subtitle === undefined) return { ...row, error: "لا يوجد video أو subtitle للتحديث." };
		return row;
	});
	const seen = new Set<number>();
	return rows.map((r) => {
		if (r.error) return r;
		if (seen.has(r.episodeNumber)) return { ...r, error: `الحلقة ${r.episodeNumber} مكررة داخل الدفعة.` };
		seen.add(r.episodeNumber);
		return r;
	});
}
