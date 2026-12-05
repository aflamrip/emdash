import type { APIRoute } from "astro";
import { getEmDashCollection, getEmDashEntry } from "emdash";
import { imageSrc } from "../lib/media";

/**
 * Google video sitemap. Only pages with a REAL video file and thumbnail are
 * listed (content_loc/player_loc is required by Google); durations are emitted
 * only when known — nothing is invented.
 */
export const GET: APIRoute = async ({ site, url }) => {
	const siteUrl = site ?? new URL(url.origin);
	const abs = (p: string) => new URL(p, siteUrl).href;

	const [moviesRes, tvRes] = await Promise.all([
		getEmDashCollection("movies", { limit: 500, orderBy: { created_at: "desc" } }).catch(() => ({ entries: [] as any[] })),
		getEmDashCollection("tv", { limit: 100, orderBy: { created_at: "desc" } }).catch(() => ({ entries: [] as any[] })),
	]);

	const strip = (t: string | undefined, prefix: string) =>
		t && t.startsWith(`${prefix} `) ? t.slice(prefix.length + 1) : (t ?? "");

	const entry = (o: { loc: string; thumb?: string; title: string; description: string; video?: string; minutes?: number }) => {
		if (!o.video || !o.thumb) return "";
		return `  <url>
    <loc>${esc(o.loc)}</loc>
    <video:video>
      <video:thumbnail_loc>${esc(abs(o.thumb))}</video:thumbnail_loc>
      <video:title>${esc(o.title)}</video:title>
      <video:description>${esc(o.description)}</video:description>
      <video:content_loc>${esc(o.video)}</video:content_loc>${o.minutes ? `\n      <video:duration>${Math.round(o.minutes * 60)}</video:duration>` : ""}
    </video:video>
  </url>`;
	};

	const items: string[] = [];

	for (const movie of moviesRes.entries ?? []) {
		const m = movie.data;
		items.push(
			entry({
				loc: abs(`/movies/${movie.id}`),
				thumb: imageSrc(m.featured_image),
				title: `مشاهدة فيلم ${strip(m.title, "فيلم")} كامل ومترجم`,
				description: m.excerpt ?? `مشاهدة فيلم ${m.title} بجودة Full HD`,
				video: m.video || undefined,
				minutes: m.duration,
			}),
		);
	}

	// Series → seasons → episodes, fetched in parallel per series
	const perSeries = await Promise.all(
		(tvRes.entries ?? []).map(async (tvEntry: any) => {
			const out: string[] = [];
			const tv = (await getEmDashEntry("tv", tvEntry.id, { references: { seasons: { limit: 20 } } }).catch(() => null))?.entry;
			if (!tv) return out;
			const seasons: any[] = tv.references?.seasons?.entries ?? [];
			const seasonEntries = await Promise.all(
				seasons.map((s) => getEmDashEntry("seasons", s.id, { references: { episodes: { limit: 100 } } }).catch(() => null)),
			);
			for (const sr of seasonEntries) {
				const season = sr?.entry;
				if (!season) continue;
				const seasonNum = season.data?.season_number ?? 1;
				for (const ep of season.references?.episodes?.entries ?? []) {
					const d = ep.data;
					const epNum = d?.episode_number ?? 1;
					const extra = d?.title && d.title !== `الحلقة ${epNum}` ? ` - ${d.title}` : "";
					out.push(
						entry({
							loc: abs(`/tv/${tv.id}/season-${seasonNum}/episode-${epNum}`),
							thumb: imageSrc(tv.data?.featured_image),
							title: `مشاهدة مسلسل ${strip(tv.data?.title, "مسلسل")} الموسم ${seasonNum} الحلقة ${epNum}${extra} كاملة ومترجمة`,
							description: `الحلقة ${epNum} من الموسم ${seasonNum} لمسلسل ${tv.data?.title ?? ""}`,
							video: d?.video || undefined,
							minutes: d?.duration,
						}),
					);
				}
			}
			return out;
		}),
	);
	for (const list of perSeries) items.push(...list);

	const body = items.filter(Boolean).join("\n");
	const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
${body}
</urlset>`;

	return new Response(xml, {
		headers: {
			"Content-Type": "application/xml; charset=utf-8",
			"Cache-Control": "public, max-age=3600, s-maxage=3600",
		},
	});
};

function esc(str: string): string {
	return str
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");
}
