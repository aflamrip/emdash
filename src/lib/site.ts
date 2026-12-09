/** Site-wide constants used in on-page text (no D1 read: the name rarely changes). */
export const SITE_NAME = "معاك سيما";

export const DISCLAIMER = `إخلاء مسئولية: هذا المحتوى لم يتم انشائه او استضافته بواسطة موقع ${SITE_NAME} وأي مسئولية قانونية تقع على عاتق الطرف الثالث`;

/**
 * "Add as a preferred source on Google" deeplink (Google Search Central › Preferred sources).
 * The domain only — no path. A plain link: no Google script, so no extra JS and no third-party request.
 * Google has been renaming the feature ("Favorites"); if the label or path changes, edit it here only.
 */
export const googleSourceUrl = (host: string) => `https://www.google.com/preferences/source?q=${encodeURIComponent(host)}`;
