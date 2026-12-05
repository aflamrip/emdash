import { defineMiddleware } from "astro:middleware";

/**
 * Security headers for Worker-rendered (SSR) responses.
 * NOTE: public/_headers only applies to static assets served by Cloudflare, never to
 * responses produced by the Worker, so HTML needs headers set here.
 * Cache-Control is deliberately NOT touched: EmDash route caching (routeRules in
 * astro.config.mjs) owns HTML caching and invalidation.
 */

// Flip to true while testing a stricter policy; violations are then only reported
// in the browser console instead of being blocked.
const CSP_REPORT_ONLY = false;

const CSP = [
	"default-src 'self'",
	// inline: theme bootstrap + EmDash/Astro inline scripts; Cloudflare Web Analytics beacon
	"script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com",
	"style-src 'self' 'unsafe-inline'",
	"img-src 'self' data: blob: https:",
	// video/subtitle files are hosted on arbitrary https origins (editor-provided URLs)
	"media-src 'self' blob: https:",
	"font-src 'self' data:",
	"connect-src 'self' https:",
	"frame-src 'self'",
	"object-src 'none'",
	"base-uri 'self'",
	"form-action 'self'",
	"frame-ancestors 'self'",
	"upgrade-insecure-requests",
].join("; ");

export const onRequest = defineMiddleware(async (context, next) => {
	const response = await next();
	const path = context.url.pathname;

	// Admin UI and API manage their own headers (they need eval/inline in places).
	if (path.startsWith("/_emdash/")) return response;

	const apply = (h: Headers) => {
		if (context.url.protocol === "https:") {
			h.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
		}
		h.set("X-Content-Type-Options", "nosniff");
		h.set("Referrer-Policy", "strict-origin-when-cross-origin");
		h.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
		h.set("Cross-Origin-Opener-Policy", "same-origin");
		if ((h.get("content-type") ?? "").includes("text/html")) {
			h.set(CSP_REPORT_ONLY ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy", CSP);
			h.set("X-Frame-Options", "SAMEORIGIN");
		}
	};

	// Mutate in place (keeps the response object Astro/EmDash caching already saw);
	// immutable headers (e.g. responses from fetch) fall back to a copy.
	try {
		apply(response.headers);
		return response;
	} catch {
		const out = new Response(response.body, response);
		apply(out.headers);
		return out;
	}
});
