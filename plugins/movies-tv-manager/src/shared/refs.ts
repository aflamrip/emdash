/**
 * Normalise EmDash REST envelopes and reference pages.
 * REST single-entry reads: { data: { item, _rev, references? } } where each reference
 * field holds { children|entries: [{ id, slug, collection, displayTitle }], nextCursor? }
 * (50 per page, per the REST reference). Site helpers use `entries`; the admin REST
 * uses `children` — both are accepted.
 */

export type Json = Record<string, any>;

export interface RefEntry {
	id: string;
	slug?: string;
	collection?: string;
	title?: string;
}
export interface RefPage {
	entries: RefEntry[];
	nextCursor?: string;
}

/** Peel `{success,data}` / `{data}` wrappers until the useful object appears. */
export function unwrap<T = Json>(value: any): T {
	let current = value;
	for (let i = 0; i < 4; i += 1) {
		if (!current || typeof current !== "object") break;
		if (current.item || current.items || current.entry || current.id || current.slug) break;
		if (current.data && typeof current.data === "object") current = current.data;
		else break;
	}
	return current as T;
}

export function getItem(payload: any): Json | null {
	const u = unwrap<Json>(payload);
	if (u?.item && typeof u.item === "object") return u.item;
	if (u?.entry && typeof u.entry === "object") return u.entry;
	return u && typeof u === "object" ? u : null;
}

export function getRev(payload: any): string | undefined {
	const queue = [payload];
	for (let i = 0; i < 6 && queue.length; i += 1) {
		const c = queue.shift();
		if (!c || typeof c !== "object") continue;
		if (typeof c._rev === "string") return c._rev;
		queue.push(c.data, c.item);
	}
	return undefined;
}

export function readTitle(entry: Json | null | undefined): string {
	const v = entry?.data?.title ?? entry?.title ?? entry?.displayTitle;
	return typeof v === "string" ? v.trim() : "";
}

function toEntry(value: unknown): RefEntry | null {
	if (typeof value === "string" && value.trim()) return { id: value.trim() };
	if (!value || typeof value !== "object") return null;
	const c = value as Json;
	const id = [c.id, c.entryId, c.entry_id].find((x) => typeof x === "string" && x) as string | undefined;
	if (!id) return null;
	const title = [c.displayTitle, c.title, c.data?.title].find((x) => typeof x === "string" && x) as string | undefined;
	return {
		id,
		...(typeof c.slug === "string" ? { slug: c.slug } : {}),
		...(typeof c.collection === "string" ? { collection: c.collection } : {}),
		...(title ? { title } : {}),
	};
}

function toPage(value: unknown): RefPage | null {
	if (Array.isArray(value)) return { entries: value.map(toEntry).filter((x): x is RefEntry => !!x) };
	if (!value || typeof value !== "object") return null;
	const c = value as Json;
	const rows = [c.children, c.entries, c.items, c.ids].find(Array.isArray) as unknown[] | undefined;
	if (!rows) return null;
	return {
		entries: rows.map(toEntry).filter((x): x is RefEntry => !!x),
		nextCursor: typeof c.nextCursor === "string" ? c.nextCursor : typeof c.next_cursor === "string" ? c.next_cursor : undefined,
	};
}

/** Read one reference field from any envelope layer. Returns an empty page when absent. */
export function readRefPage(payload: any, field: string): RefPage {
	const layers: any[] = [];
	const queue = [payload];
	for (let i = 0; i < 8 && queue.length; i += 1) {
		const c = queue.shift();
		if (!c || typeof c !== "object" || layers.includes(c)) continue;
		layers.push(c);
		queue.push(c.data, c.item, c.entry);
	}
	let best: RefPage = { entries: [] };
	for (const layer of layers) {
		const refs = layer.references ?? layer._references;
		if (!refs || typeof refs !== "object" || Array.isArray(refs)) continue;
		const page = toPage(refs[field]);
		if (page && (page.entries.length > best.entries.length || (!best.nextCursor && page.nextCursor))) {
			best = { entries: page.entries.length >= best.entries.length ? page.entries : best.entries, nextCursor: page.nextCursor ?? best.nextCursor };
		}
	}
	return best;
}
