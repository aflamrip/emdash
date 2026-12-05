import { isHttpUrl } from "../shared/text.ts";

export interface PolicyOptions {
	validatePublish: boolean;
	requireVideo: boolean;
}

type Data = Record<string, unknown>;
const hasText = (v: unknown) => typeof v === "string" && v.trim().length > 0;

/**
 * Publish checks for `content:beforePublish`. Returns a plain-text Arabic reason (1–500 chars,
 * no HTML) when publication must be refused, otherwise null.
 * The event exposes the EFFECTIVE DRAFT in `content.data`, which is what would go live.
 */
export function publishProblem(collection: string, data: Data, opts: PolicyOptions): string | null {
	if (!opts.validatePublish) return null;
	if (!["movies", "tv", "seasons", "episodes"].includes(collection)) return null;
	if (!hasText(data.title)) return "أضف عنوانًا قبل النشر.";
	if (collection === "seasons") {
		const n = Number(data.season_number);
		if (!Number.isSafeInteger(n) || n <= 0) return "أدخل رقم الموسم (عددًا صحيحًا موجبًا) قبل النشر.";
	}
	if (collection === "episodes") {
		const n = Number(data.episode_number);
		if (!Number.isSafeInteger(n) || n <= 0) return "أدخل رقم الحلقة (عددًا صحيحًا موجبًا) قبل النشر.";
	}
	if (opts.requireVideo && (collection === "movies" || collection === "episodes")) {
		if (!hasText(data.video)) return "لا يمكن نشر عمل بلا رابط فيديو. أضف الرابط ثم انشر.";
		if (!isHttpUrl(String(data.video))) return "رابط الفيديو غير صالح (يجب أن يبدأ بـ http أو https).";
	}
	if (hasText(data.subtitle) && !isHttpUrl(String(data.subtitle))) return "رابط الترجمة غير صالح (يجب أن يبدأ بـ http أو https).";
	return null;
}
