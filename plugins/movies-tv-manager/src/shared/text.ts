/** Browser- and Worker-safe text helpers (no imports). */

export function normalizeDigits(value: string): string {
	return value
		.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
		.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
}

/** Collapse whitespace and trim. Non-strings become "". */
export function clean(value: unknown): string {
	return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

/** Stable comparison key for names / labels (Arabic-aware, NFKC). */
export function nameKey(value: string): string {
	return value.normalize("NFKC").replace(/\s+/g, " ").trim().toLocaleLowerCase("ar");
}

export function isHttpUrl(value: string): boolean {
	try {
		const url = new URL(value);
		return (url.protocol === "https:" || url.protocol === "http:") && Boolean(url.hostname);
	} catch {
		return false;
	}
}
