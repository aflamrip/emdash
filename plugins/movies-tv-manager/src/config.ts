/**
 * Plugin options. Everything here must be JSON-serialisable (Astro serialises descriptor
 * options at build time), so URL rules are templates, not functions.
 */

/** Reference-field slugs used by each collection (the SITE schema is the default). */
export interface SchemaMap {
	movies: { director: string; cast: string };
	tv: { director: string; cast: string; seasons: string };
	/** `tv` = child-end field that selects the parent series. */
	seasons: { tv: string; episodes: string };
	/** `season` = child-end field that selects the parent season. */
	episodes: { season: string };
}

/** Matches seed/seed.json of the site (relations: movies_*, tv_*, tv_seasons, seasons_episodes). */
export const SITE_SCHEMA: SchemaMap = {
	movies: { director: "director", cast: "peoples" },
	tv: { director: "director", cast: "peoples", seasons: "seasons" },
	seasons: { tv: "tv", episodes: "episodes" },
	episodes: { season: "seasons" },
};

/** Field names of the older production schema (ma3ak.top before unification). */
export const LEGACY_SCHEMA: SchemaMap = {
	movies: { director: "director_movies", cast: "people_movies" },
	tv: { director: "director_tv", cast: "people_tv", seasons: "seasons_tv" },
	seasons: { tv: "seasons_tv", episodes: "episodes" },
	episodes: { season: "seasons" },
};

export interface MoviesTvManagerOptions {
	/** "site" (default) | "legacy" | explicit map. */
	schema?: "site" | "legacy" | SchemaMap;
	/** Emit Movie/TVSeries/TVSeason/TVEpisode/Person JSON-LD via the page:metadata hook. */
	structuredData?: boolean;
	/** Public path templates. Use null to fall back to ctx.content.getPublicUrl (urlPattern). */
	seasonPath?: string | null;
	episodePath?: string | null;
	/** ElCinema importer on/off, and whether the synopsis is imported. */
	importer?: boolean;
	importSynopsis?: boolean;
	maxHtmlBytes?: number;
	maxPosterBytes?: number;
	/** Refuse to publish incomplete entries (content:beforePublish). Default true. */
	validatePublish?: boolean;
	/** …and require a video URL for movies and episodes. Default true. */
	requireVideo?: boolean;
}

export interface ResolvedOptions {
	schema: SchemaMap;
	structuredData: boolean;
	seasonPath: string | null;
	episodePath: string | null;
	importer: boolean;
	importSynopsis: boolean;
	maxHtmlBytes: number;
	maxPosterBytes: number;
	validatePublish: boolean;
	requireVideo: boolean;
}

const clamp = (v: number | undefined, min: number, max: number, fallback: number) =>
	Math.min(Math.max(Number.isFinite(v) ? (v as number) : fallback, min), max);

export function resolveOptions(o: MoviesTvManagerOptions = {}): ResolvedOptions {
	const schema = o.schema === "legacy" ? LEGACY_SCHEMA : typeof o.schema === "object" && o.schema ? o.schema : SITE_SCHEMA;
	return {
		schema,
		structuredData: o.structuredData !== false,
		seasonPath: o.seasonPath === undefined ? "/tv/{series}/season-{season}" : o.seasonPath,
		episodePath: o.episodePath === undefined ? "/tv/{series}/season-{season}/episode-{episode}" : o.episodePath,
		importer: o.importer !== false,
		importSynopsis: o.importSynopsis !== false,
		maxHtmlBytes: clamp(o.maxHtmlBytes, 256 * 1024, 8 * 1024 * 1024, 5 * 1024 * 1024),
		maxPosterBytes: clamp(o.maxPosterBytes, 64 * 1024, 2 * 1024 * 1024, 2 * 1024 * 1024),
		validatePublish: o.validatePublish !== false,
		requireVideo: o.requireVideo !== false,
	};
}
