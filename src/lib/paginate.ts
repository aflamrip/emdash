/** Numeric (?page=N) pagination over an in-memory list, for term-based archives
 * (getEntriesByTerm has no cursor API). */
export const PAGE_SIZE = 48;

export function paginate<T>(items: T[], pageParam: string | null, perPage = PAGE_SIZE) {
	const raw = pageParam === null ? 1 : Number.parseInt(pageParam, 10);
	const totalPages = Math.max(1, Math.ceil(items.length / perPage));
	const page = Number.isFinite(raw) ? raw : 0;
	return {
		page,
		totalPages,
		valid: page >= 1 && page <= totalPages,
		items: items.slice((page - 1) * perPage, page * perPage),
	};
}

export function pageHref(base: string, page: number): string {
	return page <= 1 ? base : `${base}?page=${page}`;
}

/** prev/next hrefs for the Pagination molecule. */
export function pageLinks(base: string, page: number, totalPages: number) {
	return {
		page,
		totalPages,
		prevHref: page > 1 ? pageHref(base, page - 1) : undefined,
		nextHref: page < totalPages ? pageHref(base, page + 1) : undefined,
	};
}
