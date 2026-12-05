/**
 * Which fields each collection really has. The importer must never send a field the collection
 * lacks (EmDash rejects it: "unknown field 'duration' on collection 'tv'").
 *
 * Defaults = seed/seed.json of the site. At runtime the admin asks EmDash for the live field list
 * (schema API) and prefers it, so renamed/removed fields on a customised database are respected.
 */

export const FIELD_DEFAULTS: Record<string, readonly string[]> = {
	movies: ["title", "featured_image", "release", "duration", "excerpt", "video", "subtitle"],
	tv: ["title", "featured_image", "release", "excerpt"],
	seasons: ["title", "season_number", "release"],
	episodes: ["title", "episode_number", "duration", "video", "subtitle"],
	people: ["title"],
};

/** Field slugs from a schema-API payload of unknown envelope: the first array of {slug,type} objects. */
export function extractFieldSlugs(payload: unknown): Set<string> | null {
	const seen = new Set<unknown>();
	const visit = (node: unknown, depth: number): string[] | null => {
		if (!node || typeof node !== "object" || depth > 6 || seen.has(node)) return null;
		seen.add(node);
		if (Array.isArray(node)) {
			const slugs = node.filter((x) => x && typeof x === "object" && typeof (x as any).slug === "string" && "type" in (x as any)).map((x: any) => x.slug as string);
			if (slugs.length > 0 && slugs.length >= node.length / 2) return slugs;
			for (const item of node) {
				const hit = visit(item, depth + 1);
				if (hit) return hit;
			}
			return null;
		}
		for (const v of Object.values(node as Record<string, unknown>)) {
			const hit = visit(v, depth + 1);
			if (hit) return hit;
		}
		return null;
	};
	const slugs = visit(payload, 0);
	return slugs && slugs.includes("title") ? new Set(slugs) : null;
}

/** Keep only fields the collection has. `dropped` lists non-empty values that were removed. */
export function pickFields(collection: string, data: Record<string, unknown>, live?: Set<string> | null): { data: Record<string, unknown>; dropped: string[] } {
	const allowed = live ?? new Set(FIELD_DEFAULTS[collection] ?? Object.keys(data));
	const out: Record<string, unknown> = {};
	const dropped: string[] = [];
	for (const [key, value] of Object.entries(data)) {
		if (value === undefined || value === null || value === "") continue;
		if (allowed.has(key)) out[key] = value;
		else dropped.push(key);
	}
	return { data: out, dropped };
}
