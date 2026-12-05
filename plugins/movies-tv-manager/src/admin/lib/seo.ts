import { createEntry, errorText, getEntry, idOf, updateEntry, type Json } from "./api.ts";
import { findSeoTitle } from "../../shared/seo-verify.ts";

/**
 * Writing the SEO Title through REST. EmDash validates request bodies and drops unknown keys,
 * so the first write of a session is verified by reading the entry back; if the title did not
 * stick, `seo` is not sent again and the editor is told once.
 */
let seoSupported: boolean | undefined;

export const SEO_NOT_SAVED_NOTE = "تعذر حفظ SEO Title عبر REST؛ الموقع سيستخدم العنوان الافتراضي. يمكنك إدخاله يدويًا في لوحة SEO أو من صفحة «عناوين الصفحات».";

export async function createEntryWithSeo(collection: string, body: Json, seoTitle?: string): Promise<{ entry: Json; seoSaved: boolean }> {
	if (!seoTitle || seoSupported === false) return { entry: await createEntry(collection, body), seoSaved: false };
	let entry: Json;
	try {
		entry = await createEntry(collection, { ...body, seo: { title: seoTitle } });
	} catch (e) {
		// Only a complaint about the body itself means "seo is not accepted"; anything else is a real error.
		if (seoSupported === undefined && /seo|unknown|unrecognized|invalid|validation/i.test(errorText(e))) {
			seoSupported = false;
			return { entry: await createEntry(collection, body), seoSaved: false };
		}
		throw e;
	}
	if (seoSupported === undefined) {
		const id = idOf(entry);
		seoSupported = id ? findSeoTitle(await getEntry(collection, id).catch(() => null)) === seoTitle : false;
	}
	return { entry, seoSaved: seoSupported !== false };
}

/** Update the SEO Title of an existing entry; true only when the read-back confirms it. */
export async function writeSeoTitle(collection: string, id: string, title: string): Promise<boolean> {
	await updateEntry(collection, id, { seo: { title } });
	const saved = findSeoTitle(await getEntry(collection, id).catch(() => null)) === title;
	if (saved) seoSupported = true;
	return saved;
}
