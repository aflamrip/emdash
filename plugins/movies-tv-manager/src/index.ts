import { definePlugin } from "emdash";
import type { PluginDescriptor } from "emdash";
import { resolveOptions, type MoviesTvManagerOptions, type ResolvedOptions } from "./config.ts";
import { createRoutes } from "./server/routes.ts";
import { buildMetadata, portsFromContext } from "./server/structured-data.ts";
import { publishProblem } from "./server/policy.ts";

export { LEGACY_SCHEMA, SITE_SCHEMA } from "./config.ts";
export type { MoviesTvManagerOptions, SchemaMap } from "./config.ts";

const PLUGIN_ID = "movies-tv-manager";
const VERSION = "0.10.0";
const PACKAGE_NAME = "@ma3ak/movies-tv-manager";
const ADMIN_ENTRY = `${PACKAGE_NAME}/admin`;
const ELCINEMA_HOSTS = ["elcinema.com", "www.elcinema.com", "*.elcinema.com"];

/**
 * Least privilege: declare only what the enabled features use.
 *  content:read        → JSON-LD (ctx.content.get / getPublicUrl)
 *  network:request     → ElCinema fetch (restricted to allowedHosts)
 *  media:write         → poster upload
 *  taxonomies:write    → create + assign `genre` terms
 *  hooks.content-policy:register → content:beforePublish (refuse incomplete entries)
 * Content CREATION for series/seasons/episodes goes through the REST API with the signed-in
 * user's own permissions, so it needs no plugin capability.
 */
function capabilitiesFor(o: ResolvedOptions): string[] {
	const caps = new Set<string>();
	if (o.structuredData) caps.add("content:read");
	if (o.validatePublish) caps.add("hooks.content-policy:register");
	if (o.importer) for (const c of ["network:request", "media:write", "taxonomies:write"]) caps.add(c);
	return [...caps];
}

/** Build-time descriptor imported by astro.config.mjs. */
export function moviesTvManagerPlugin(options: MoviesTvManagerOptions = {}): PluginDescriptor<MoviesTvManagerOptions> {
	const resolved = resolveOptions(options);
	return {
		id: PLUGIN_ID,
		version: VERSION,
		format: "native",
		entrypoint: PACKAGE_NAME,
		adminEntry: ADMIN_ENTRY,
		capabilities: capabilitiesFor(resolved) as any,
		...(resolved.importer ? { allowedHosts: ELCINEMA_HOSTS } : {}),
		options,
	};
}

/** Runtime entry: EmDash imports this by name and passes the serialised options. */
export function createPlugin(options: MoviesTvManagerOptions = {}) {
	const resolved = resolveOptions(options);
	return definePlugin({
		id: PLUGIN_ID,
		version: VERSION,
		capabilities: capabilitiesFor(resolved) as any,
		...(resolved.importer ? { allowedHosts: ELCINEMA_HOSTS } : {}),
		admin: {
			entry: ADMIN_ENTRY,
			pages: [
				// ElCinema import is the default way to add a movie or series, so it comes first.
				...(resolved.importer ? [{ path: "/import", label: "استيراد من ElCinema", icon: "download-simple", group: "إدارة المحتوى" }] : []),
				{ path: "/manager", label: "المسلسلات والمواسم والحلقات", icon: "television", group: "إدارة المحتوى" },
				{ path: "/integrity", label: "فحص هيكل المسلسلات", icon: "tree-structure", group: "إدارة المحتوى" },
				{ path: "/people-slugs", label: "روابط الأشخاص", icon: "link", group: "إدارة المحتوى" },
			],
		},
		...(resolved.structuredData || resolved.validatePublish
			? {
					hooks: {
						...(resolved.structuredData
							? {
									"page:metadata": {
										errorPolicy: "continue",
										handler: async (event: any, ctx: any) => buildMetadata(event.page, portsFromContext(ctx), resolved),
									},
								}
							: {}),
						// The event carries the effective draft in event.content.data; returning
						// { cancel: true, reason } refuses the publish and shows `reason` to the editor.
						...(resolved.validatePublish
							? {
									"content:beforePublish": async (event: any) => {
										const reason = publishProblem(String(event.collection ?? event.content?.collection ?? ""), event.content?.data ?? {}, resolved);
										return reason ? { cancel: true, reason } : undefined;
									},
								}
							: {}),
					},
				}
			: {}),
		routes: createRoutes(resolved) as any,
	});
}

export default createPlugin;
