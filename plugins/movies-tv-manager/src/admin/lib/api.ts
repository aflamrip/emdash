import { apiFetch, parseApiResponse } from "emdash/plugin-utils";
import { SITE_SCHEMA, type SchemaMap } from "../../config.ts";
import { getItem, getRev, unwrap, type Json } from "../../shared/refs.ts";
import { extractFieldSlugs } from "../../shared/fields.ts";

export { getItem, getRev, unwrap };
export type { Json };

const REST = "/_emdash/api/content";
const PLUGIN = "/_emdash/api/plugins/movies-tv-manager";

/** Turn EmDash error codes into messages an editor can act on. */
export function friendlyError(e: unknown): string {
	const raw = e instanceof Error ? e.message : String(e);
	if (/ENTRY_LOCKED|locked/i.test(raw)) return "السجل مفتوح للتحرير عند مستخدم آخر. انتظر حتى يغلقه أو اطلب منه الحفظ، ثم أعد المحاولة.";
	if (/PUBLISH_REJECTED/i.test(raw)) return raw.replace(/^.*PUBLISH_REJECTED:?\s*/i, "تعذر النشر: ");
	if (/_rev|revision|stale|conflict/i.test(raw)) return "تغيّر السجل أثناء التعديل. أعد المحاولة.";
	return raw;
}

export async function requestJson<T = Json>(path: string, init: RequestInit = {}): Promise<T> {
	const headers = new Headers(init.headers);
	if (typeof init.body === "string" && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
	const response = await apiFetch(path, { ...init, headers });
	try {
		return await parseApiResponse<T>(response, "تعذر إكمال الطلب إلى EmDash.");
	} catch (e) {
		throw new Error(friendlyError(e));
	}
}

/* ---- plugin routes ---- */
export const pluginGet = <T = Json>(route: string) => requestJson<T>(`${PLUGIN}/${route}`);
export const pluginPost = <T = Json>(route: string, body: unknown) =>
	requestJson<T>(`${PLUGIN}/${route}`, { method: "POST", body: JSON.stringify(body) });

let configPromise: Promise<{ schema: SchemaMap; importer: boolean; importSynopsis: boolean }> | null = null;
/** Field map from astro.config.mjs (falls back to the site schema if the route is unreachable). */
export function loadConfig() {
	configPromise ??= pluginGet<Json>("config")
		.then((r) => {
			const c = unwrap<Json>(r);
			return { schema: (c.schema ?? SITE_SCHEMA) as SchemaMap, importer: c.importer !== false, importSynopsis: c.importSynopsis !== false };
		})
		.catch(() => ({ schema: SITE_SCHEMA, importer: true, importSynopsis: true }));
	return configPromise;
}

/** Default episode duration (minutes) saved for a series or a season; null when none. */
export async function getEpisodeDefault(collection: "tv" | "seasons", id: string): Promise<number | null> {
	try {
		const r = unwrap<Json>(await pluginPost("defaults/get", { collection, id }));
		return typeof r.minutes === "number" ? r.minutes : null;
	} catch {
		return null;
	}
}
export const setEpisodeDefault = (collection: "tv" | "seasons", id: string, minutes: number | null) => pluginPost("defaults/set", { collection, id, minutes });

/** Live field slugs of a collection (schema API); null when unavailable → caller uses the defaults. */
const fieldCache = new Map<string, Promise<Set<string> | null>>();
export function loadFieldSlugs(collection: string): Promise<Set<string> | null> {
	let p = fieldCache.get(collection);
	if (!p) {
		p = requestJson<Json>(`/_emdash/api/schema/collections/${collection}`).then(extractFieldSlugs, () => null);
		fieldCache.set(collection, p);
	}
	return p;
}

/* ---- EmDash REST content API ---- */
export const getEntry = (collection: string, id: string) => requestJson<Json>(`${REST}/${collection}/${encodeURIComponent(id)}`);

export const createEntry = (collection: string, body: Json) =>
	requestJson<Json>(`${REST}/${collection}`, { method: "POST", body: JSON.stringify(body) });

/** Read-modify-write with the entry's current `_rev` (REST rejects stale writes); one retry on a stale rev. */
export async function updateEntry(collection: string, id: string, patch: Json): Promise<Json> {
	const attempt = async () => {
		const current = await getEntry(collection, id);
		return requestJson<Json>(`${REST}/${collection}/${encodeURIComponent(id)}`, {
			method: "PUT",
			body: JSON.stringify({ ...patch, _rev: getRev(current) }),
		});
	};
	try {
		return await attempt();
	} catch (e) {
		if (/تغيّر السجل/.test(errorText(e))) return attempt();
		throw e;
	}
}

/** Moves the entry to the trash (restorable from the admin). */
export const deleteEntry = (collection: string, id: string) =>
	requestJson<Json>(`${REST}/${collection}/${encodeURIComponent(id)}`, { method: "DELETE" });

export const unpublishEntry = (collection: string, id: string) =>
	requestJson<Json>(`${REST}/${collection}/${encodeURIComponent(id)}/unpublish`, { method: "POST", body: "{}" });

export const publishEntry = (collection: string, id: string) =>
	requestJson<Json>(`${REST}/${collection}/${encodeURIComponent(id)}/publish`, { method: "POST", body: "{}" });

/** Every entry of a collection (page/limit pagination as returned by the list endpoint). */
export async function listAll(collection: string, max = 2000): Promise<Json[]> {
	const all: Json[] = [];
	for (let page = 1; all.length < max; page += 1) {
		const payload = unwrap<Json>(await requestJson<Json>(`${REST}/${collection}?page=${page}&limit=100`));
		const items: Json[] = Array.isArray(payload.items) ? payload.items : [];
		all.push(...items);
		const total = Number(payload.total ?? payload.pagination?.total);
		if (items.length < 100 || (Number.isFinite(total) && all.length >= total)) break;
	}
	return all;
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
export const idOf = (payload: Json) => (getItem(payload)?.id as string | undefined) ?? "";
