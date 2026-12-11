import { definePluginRoute } from "emdash";
import type { ResolvedOptions } from "../config.ts";
import { downloadPoster, fetchPersonEnglishName, previewWork } from "./elcinema.ts";
import { nameKey } from "../shared/text.ts";
import { defaultKey, normalizeMinutes } from "../shared/defaults.ts";

type Ctx = any;

const KV_KEY = (collection: string, sourceId: string) => `elcinema:work:${collection}:${sourceId}`;
const asCollection = (v: unknown): "movies" | "tv" | null => (v === "tv" ? "tv" : v === "movies" ? "movies" : null);
const fail = (code: string, message?: string) => ({ ok: false as const, code, ...(message ? { message } : {}) });
const errMsg = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/** Server routes. All are private: they need a signed-in user with content:create. */
export function createRoutes(options: ResolvedOptions) {
	const limits = { maxHtmlBytes: options.maxHtmlBytes, maxPosterBytes: options.maxPosterBytes };

	const routes: Record<string, unknown> = {
		/** The admin UI reads the field map from here so it always matches astro.config.mjs. */
		config: definePluginRoute({
			methods: ["GET"],
			permission: "content:create",
			handler: async () => ({
				ok: true,
				schema: options.schema,
				importer: options.importer,
				importSynopsis: options.importSynopsis,
			}),
		}),
	};

	const scope = (v: unknown): "tv" | "seasons" | null => (v === "tv" ? "tv" : v === "seasons" ? "seasons" : null);

	/** Default episode duration (minutes) for a series or a season. */
	routes["defaults/get"] = definePluginRoute({
		methods: ["POST"],
		permission: "content:create",
		request: { body: "json", maxBytes: 4 * 1024 },
		handler: async (ctx: Ctx) => {
			const input = ctx.input as { collection?: unknown; id?: unknown } | null;
			const collection = scope(input?.collection);
			const id = typeof input?.id === "string" ? input.id : "";
			if (!collection || !id) return fail("INVALID_DEFAULT_SCOPE");
			const stored = await ctx.kv.get(defaultKey(collection, id));
			return { ok: true, minutes: normalizeMinutes(stored?.minutes) };
		},
	});

	/** minutes = null clears the default. */
	routes["defaults/set"] = definePluginRoute({
		methods: ["POST"],
		permission: "content:create",
		request: { body: "json", maxBytes: 4 * 1024 },
		handler: async (ctx: Ctx) => {
			const input = ctx.input as { collection?: unknown; id?: unknown; minutes?: unknown } | null;
			const collection = scope(input?.collection);
			const id = typeof input?.id === "string" ? input.id : "";
			if (!collection || !id) return fail("INVALID_DEFAULT_SCOPE");
			const minutes = input?.minutes === null ? null : normalizeMinutes(input?.minutes);
			if (input?.minutes !== null && minutes === null) return fail("INVALID_MINUTES", "المدة يجب أن تكون عددًا صحيحًا بين 1 و1000 دقيقة.");
			const key = defaultKey(collection, id);
			if (minutes === null) await ctx.kv.delete(key);
			else await ctx.kv.set(key, { minutes, updatedAt: new Date().toISOString() });
			return { ok: true, minutes };
		},
	});

	if (!options.importer) return routes;

	routes["elcinema/preview"] = definePluginRoute({
		methods: ["POST"],
		permission: "content:create",
		request: { body: "json", maxBytes: 16 * 1024 },
		handler: async (ctx: Ctx) => {
			const input = ctx.input as { url?: unknown; id?: unknown } | null;
			const raw = typeof input?.url === "string" ? input.url : typeof input?.id === "string" ? input.id : "";
			const http = ctx.http?.fetch?.bind(ctx.http);
			if (!http) return fail("NETWORK_CAPABILITY_UNAVAILABLE", "واجهة الشبكة المصرّح بها غير متاحة لهذه الإضافة.");
			try {
				const work = await previewWork(raw, limits, http, { importSynopsis: options.importSynopsis });
				// English names for the director + cast (≤ 6 person pages, one GET each, sequential and polite).
				for (const person of [work.director, ...work.people]) {
					if (!person?.sourceId) continue;
					person.englishName = (await fetchPersonEnglishName(person.sourceId, limits, http).catch(() => null)) ?? undefined;
				}
				const previous = await ctx.kv.get(KV_KEY(work.collection, work.sourceId));
				return {
					ok: true,
					collection: work.collection,
					work,
					duplicate: previous ? { entryId: previous.entryId, entryCollection: previous.entryCollection ?? work.collection, slug: previous.slug ?? null } : null,
				};
			} catch (e) {
				return fail("ELCINEMA_PREVIEW_FAILED", errMsg(e, "تعذر جلب بيانات ElCinema."));
			}
		},
	});

	/** Downloads the poster on the server (host-checked, size-capped, sniffed) and stores it in the media library. */
	routes["elcinema/poster"] = definePluginRoute({
		methods: ["POST"],
		permission: "content:create",
		request: { body: "json", maxBytes: 8 * 1024 },
		handler: async (ctx: Ctx) => {
			const input = ctx.input as { posterUrl?: unknown; title?: unknown; sourceId?: unknown } | null;
			const posterUrl = typeof input?.posterUrl === "string" ? input.posterUrl : "";
			const title = typeof input?.title === "string" ? input.title.trim().slice(0, 240) : "";
			const sourceId = typeof input?.sourceId === "string" && /^\d{3,20}$/.test(input.sourceId) ? input.sourceId : "poster";
			if (!posterUrl || !title) return fail("INVALID_POSTER", "رابط البوستر أو العنوان غير صالح.");
			const http = ctx.http?.fetch?.bind(ctx.http);
			if (!http || !ctx.media?.upload) return fail("CAPABILITY_UNAVAILABLE", "واجهة الشبكة أو رفع الوسائط غير متاحة (network:request / media:write).");
			try {
				const { bytes, mime } = await downloadPoster(posterUrl, limits, http);
				const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
				const buffer = new ArrayBuffer(bytes.byteLength);
				new Uint8Array(buffer).set(bytes);
				const up = await ctx.media.upload(`${sourceId}.${ext}`, mime, buffer);
				if (!up?.mediaId || !up?.storageKey || !up?.url) return fail("MEDIA_UPLOAD_FAILED", "أعادت واجهة الوسائط مرجعًا ناقصًا.");
				// Documented EmDash image-field value
				return { ok: true, image: { id: up.mediaId, src: up.url, alt: title, provider: "local", meta: { storageKey: up.storageKey } } };
			} catch (e) {
				return fail("POSTER_FAILED", `${errMsg(e, "تعذر رفع البوستر.")} يمكنك رفعه يدويًا من مكتبة الوسائط.`);
			}
		},
	});

	/** Creates missing `genre` terms and assigns them to the entry (taxonomies:write). */
	routes["elcinema/genres"] = definePluginRoute({
		methods: ["POST"],
		permission: "content:create",
		request: { body: "json", maxBytes: 16 * 1024 },
		handler: async (ctx: Ctx) => {
			const input = ctx.input as { collection?: unknown; entryId?: unknown; genres?: unknown; categorySlug?: unknown } | null;
			const categorySlug = typeof input?.categorySlug === "string" && /^[a-z-]{3,40}$/.test(input.categorySlug) ? input.categorySlug : "";
			const collection = asCollection(input?.collection);
			const entryId = typeof input?.entryId === "string" ? input.entryId : "";
			const labels = (Array.isArray(input?.genres) ? input.genres : []).filter((g): g is string => typeof g === "string").map((g) => g.trim()).filter(Boolean).slice(0, 20);
			if (!collection || !entryId) return fail("INVALID_GENRE_ASSIGNMENT");
			const tax = ctx.taxonomies;
			if (!tax?.getTerms || !tax?.createTerm || !tax?.addEntryTerms) return fail("TAXONOMY_API_UNAVAILABLE", "واجهة Taxonomies غير متاحة؛ حُفظ العمل دون ربط التصنيفات.");
			try {
				const existing = await tax.getTerms("genre", { limit: 200 });
				const rows: any[] = Array.isArray(existing) ? existing : (existing?.items ?? existing?.terms ?? []);
				const byLabel = new Map<string, any>();
				for (const t of rows) if (t?.id) byLabel.set(nameKey(String(t.label ?? t.name ?? "")), t);
				const ids: string[] = [];
				for (const label of labels) {
					const key = nameKey(label);
					let term = byLabel.get(key);
					if (!term) {
						term = await tax.createTerm("genre", { label });
						byLabel.set(key, term);
					}
					if (term?.id && !ids.includes(term.id)) ids.push(term.id);
				}
				if (ids.length) await tax.addEntryTerms(collection, entryId, "genre", ids);
				// Arabic / foreign category (existing terms only; never created here)
				let category = false;
				if (categorySlug) {
					const cats = await tax.getTerms("category", { limit: 200 });
					const catRows: any[] = Array.isArray(cats) ? cats : (cats?.items ?? cats?.terms ?? []);
					const term = catRows.find((t) => t?.slug === categorySlug && t?.id);
					if (term) {
						await tax.addEntryTerms(collection, entryId, "category", [term.id]);
						category = true;
					}
				}
				return { ok: true, assigned: ids.length, category };
			} catch (e) {
				return fail("GENRE_ASSIGNMENT_FAILED", errMsg(e, "تعذر ربط التصنيفات."));
			}
		},
	});

	routes["elcinema/remember"] = definePluginRoute({
		methods: ["POST"],
		permission: "content:create",
		request: { body: "json", maxBytes: 8 * 1024 },
		handler: async (ctx: Ctx) => {
			const input = ctx.input as { sourceId?: unknown; collection?: unknown; entryId?: unknown; slug?: unknown; entryCollection?: unknown } | null;
			const sourceId = typeof input?.sourceId === "string" ? input.sourceId : "";
			const collection = asCollection(input?.collection);
			const entryId = typeof input?.entryId === "string" ? input.entryId : "";
			// A season-work imported into an existing series is stored as a `seasons` entry.
			const entryCollection = input?.entryCollection === "seasons" ? "seasons" : collection;
			if (!/^\d{3,20}$/.test(sourceId) || !collection || !entryId) return fail("INVALID_IMPORT_RECORD");
			await ctx.kv.set(KV_KEY(collection, sourceId), { entryId, entryCollection, slug: typeof input?.slug === "string" ? input.slug : undefined, importedAt: new Date().toISOString() });
			return { ok: true };
		},
	});

	return routes;
}
