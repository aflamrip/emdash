/**
 * REST silently drops body keys it does not know (schema validation strips them), so a `seo`
 * write must be VERIFIED by reading the entry back. The location of the SEO object in the
 * response is not documented, so we search for a `seo` object holding a string `title`.
 */
export function findSeoTitle(payload: unknown): string | undefined {
	const seen = new Set<unknown>();
	const visit = (node: unknown, depth: number): string | undefined => {
		if (!node || typeof node !== "object" || depth > 7 || seen.has(node)) return undefined;
		seen.add(node);
		const rec = node as Record<string, unknown>;
		const seo = rec.seo;
		if (seo && typeof seo === "object" && typeof (seo as Record<string, unknown>).title === "string") return (seo as Record<string, string>).title;
		for (const v of Object.values(rec)) {
			const hit = visit(v, depth + 1);
			if (hit !== undefined) return hit;
		}
		return undefined;
	};
	return visit(payload, 0);
}
