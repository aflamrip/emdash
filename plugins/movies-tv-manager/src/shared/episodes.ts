import { normalizeDigits } from "./text.ts";
import type { EpisodeCreateRow } from "./csv.ts";
import { isHttpUrl } from "./text.ts";

/** Episode number guessed from a video URL / file name; null when nothing reliable is found. */
export function detectEpisodeNumber(url: string): number | null {
	let path = url;
	try {
		path = decodeURIComponent(new URL(url).pathname);
	} catch {
		/* keep the raw string */
	}
	const text = normalizeDigits(path).toLowerCase();
	const patterns = [
		/(?:^|[^a-z0-9])s\d{1,2}[ ._-]?e(\d{1,3})(?![0-9])/, // S02E05
		/(?:episode|ep)[ ._-]?0*(\d{1,3})(?![0-9])/, // ep-12, episode_7
		/(?:^|[^a-z0-9])e0*(\d{1,3})(?![0-9])/, // E05
		/(?:الحلقة|حلقة)[ ._-]?0*(\d{1,3})(?![0-9])/u, // الحلقة 5
		/[-_ /]0*(\d{1,3})\.(?:mp4|m3u8|mkv|webm)(?:$|\?)/, // .../12.mp4
	];
	for (const re of patterns) {
		const m = text.match(re);
		if (m) {
			const n = Number(m[1]);
			if (Number.isSafeInteger(n) && n > 0 && n < 1000) return n;
		}
	}
	return null;
}

export interface TemplateOptions {
	template: string;
	from: number;
	to: number;
	/** Zero-pad width for {nn}; default 2. */
	pad?: number;
	subtitleTemplate?: string;
}

/**
 * "https://cdn.example/x/{nn}.mp4" with 1..30 → 30 rows.
 * Placeholders: {n} (plain), {nn} (zero-padded), {s} not supported on purpose (one season at a time).
 */
export function fromTemplate(o: TemplateOptions, maxRows = 100): EpisodeCreateRow[] {
	if (!Number.isSafeInteger(o.from) || !Number.isSafeInteger(o.to) || o.from < 1 || o.to < o.from) throw new Error("النطاق غير صالح: ابدأ من 1 أو أكثر، وانتهِ بعد البداية.");
	if (o.to - o.from + 1 > maxRows) throw new Error(`الحد الأقصى ${maxRows} حلقة في المرة الواحدة.`);
	if (!/\{nn?\}/.test(o.template)) throw new Error("القالب يجب أن يحتوي {n} أو {nn} لرقم الحلقة.");
	const pad = Math.min(Math.max(o.pad ?? 2, 1), 4);
	const fill = (tpl: string, n: number) => tpl.replace(/\{nn\}/g, String(n).padStart(pad, "0")).replace(/\{n\}/g, String(n));
	const rows: EpisodeCreateRow[] = [];
	for (let n = o.from; n <= o.to; n += 1) {
		const video = fill(o.template, n);
		const subtitle = o.subtitleTemplate ? fill(o.subtitleTemplate, n) : "";
		const row: EpisodeCreateRow = { line: n - o.from + 1, episodeNumber: n, video, subtitle };
		if (!isHttpUrl(video)) row.error = "الرابط الناتج غير صالح.";
		else if (subtitle && !isHttpUrl(subtitle)) row.error = "رابط الترجمة الناتج غير صالح.";
		rows.push(row);
	}
	return rows;
}
