/**
 * English name of a person, read from the person's own ElCinema page (no transliteration):
 *   <div class="panel jumbo"><h1><span class="left">محمد رمضان</span><span class="right">Mohammad Ramadan</span></h1>
 * The Latin span is taken (the right one first); an Arabic-only heading yields null.
 */

const ENTITIES: Record<string, string> = { "&amp;": "&", "&quot;": '"', "&#39;": "'", "&apos;": "'", "&lt;": "<", "&gt;": ">", "&nbsp;": " " };
const decode = (s: string) => s.replace(/&(?:amp|quot|#39|apos|lt|gt|nbsp);/g, (m) => ENTITIES[m] ?? m);
const text = (s: string) => decode(s.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
const isLatinName = (s: string) => /[A-Za-z]/.test(s) && !/[\u0600-\u06ff]/u.test(s) && s.length >= 2 && s.length <= 80;

export const personPageUrl = (id: string) => `https://elcinema.com/person/${id}/`;

export function parsePersonEnglishName(html: string): string | null {
	const start = html.search(/class="[^"]*\bpanel\b[^"]*\bjumbo\b/i);
	const scope = start >= 0 ? html.slice(start, start + 6000) : html.slice(0, 200_000);
	const h1 = scope.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1];
	if (!h1) return null;
	const spans = [...h1.matchAll(/<span\b[^>]*class="([^"]*)"[^>]*>([\s\S]*?)<\/span>/gi)].map((m) => ({ cls: m[1], value: text(m[2]) }));
	const ordered = [...spans.filter((s) => /\bright\b/.test(s.cls)), ...spans.filter((s) => !/\bright\b/.test(s.cls))];
	const hit = ordered.map((s) => s.value.replace(/[()（）]/g, " ").replace(/\s+/g, " ").trim()).find(isLatinName);
	return hit ?? null;
}
