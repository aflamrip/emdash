import test from "node:test";
import assert from "node:assert/strict";
import { parseCredits, parseSynopsis } from "../src/shared/credits.ts";
import { splitSeasonSuffix } from "../src/shared/seasons.ts";

const T = (v) => ({ t: "text", v });
const P = (name, id) => ({ t: "person", name, href: `https://elcinema.com/person/${id}/` });

// Arabic movie 2083144: labels use Arabic presentation forms (ﺇﺧﺮاﺝ / ﺗﺄﻟﻴﻒ), crew carry "(role)" text.
const asad = [
	T("ﺇﺧﺮاﺝ:"), P("محمد دياب", 1045331), T("(مخرج)"), P("أحمد عيسى", 2016197), T("(مخرج منفذ)"), T("(المزيد)"),
	T("ﺗﺄﻟﻴﻒ:"), P("محمد دياب", 1045331), T("(مؤلف)"), P("شيرين دياب", 2070769), T("(مؤلف)"), T("(المزيد)"),
	T("طاقم العمل:"), P("محمد رمضان", 1101790), P("ماجد الكدواني", 1031917), P("رزان جمال", 2071397), P("علي قاسم", 2067036), P("أحمد داش", 2063012), P("كامل الباشا", 1110905), T("(المزيد)"),
	T("دليل المنصات:"),
	// later section: heading + names again (must NOT be re-read)
	T("طاقم العمل"), P("محمد رمضان", 1101790), T("(أسد)"), P("ماجد الكدواني", 1031917), T("(الخديوي)"),
];

test("credits: Arabic movie — director is exactly «مخرج», writers and assistants never leak into the cast", () => {
	const { director, cast } = parseCredits(asad);
	assert.equal(director.name, "محمد دياب");
	assert.equal(director.sourceId, "1045331");
	assert.deepEqual(cast.map((p) => p.name), ["محمد رمضان", "ماجد الكدواني", "رزان جمال", "علي قاسم", "أحمد داش"]);
	assert.ok(!cast.some((p) => ["أحمد عيسى", "شيرين دياب"].includes(p.name)));
});

test("credits: cast cap is configurable; director is excluded from the cast", () => {
	assert.equal(parseCredits(asad, 3).cast.length, 3);
	const dir = [T("إخراج:"), P("س", 1), T("(مخرج)"), T("(المزيد)"), T("طاقم العمل:"), P("س", 1), P("ص", 2), T("(المزيد)")];
	assert.deepEqual(parseCredits(dir).cast.map((p) => p.name), ["ص"]);
});

test("credits: always the director + exactly 5 cast — a director listed inside the cast block does not reduce the count", () => {
	const tokens = [T("إخراج:"), P("المخرج", 1), T("(مخرج)"), T("(المزيد)"), T("طاقم العمل:"), P("المخرج", 1), ...[2, 3, 4, 5, 6, 7, 8].map((i) => P(`ممثل ${i}`, i)), T("(المزيد)")];
	const { director, cast } = parseCredits(tokens);
	assert.equal(director.name, "المخرج");
	assert.deepEqual(cast.map((p) => p.name), ["ممثل 2", "ممثل 3", "ممثل 4", "ممثل 5", "ممثل 6"]);
	// fewer than 5 available → returns what exists, never invents
	assert.equal(parseCredits([T("طاقم العمل:"), P("أ", 1), P("ب", 2)]).cast.length, 2);
	assert.equal(parseCredits([T("طاقم العمل:"), P("أ", 1)]).director, null);
});

test("credits: Arabic series — «مساعد اول» is not the director", () => {
	const t = [T("ﺇﺧﺮاﺝ:"), P("محمد سامي", 1993430), T("(مخرج)"), P("محمد محيي", 1105797), T("(مساعد اول )"), T("(المزيد)"), T("ﺗﺄﻟﻴﻒ:"), P("محمد سامي", 1993430), T("(مؤلف)"), T("طاقم العمل:"), P("محمد رمضان", 1101790), P("زينة", 1003694), T("(المزيد)")];
	const { director, cast } = parseCredits(t);
	assert.equal(director.name, "محمد سامي");
	assert.deepEqual(cast.map((p) => p.name), ["محمد رمضان", "زينة"]);
});

test("credits: two «مخرج» entries (foreign series) → first one; a director with only a sub-role is not chosen", () => {
	const t = [T("ﺇﺧﺮاﺝ:"), P("ستيف شيل", 2015636), T("(مخرج)"), P("جون دال", 2004120), T("(مخرج)"), T("طاقم العمل:"), P("مايكل سي. هول", 2058688)];
	assert.equal(parseCredits(t).director.name, "ستيف شيل");
	const none = [T("إخراج:"), P("م", 1), T("(مخرج منفذ)"), T("طاقم العمل:"), P("ص", 2)];
	assert.equal(parseCredits(none).director, null);
});

test("credits: falls back to the cast section when the header block is missing", () => {
	const t = [T("طاقم العمل"), P("توماس جين", 1993258), T("(ديفيد درايتون)"), P("مارسيا جاي هاردن", 2010024), T("فيديوهات")];
	assert.deepEqual(parseCredits(t).cast.map((p) => p.name), ["توماس جين", "مارسيا جاي هاردن"]);
});

test("synopsis: prefers the full story, joins across the read-more toggle, drops the toggle text", () => {
	const t = [
		T("ملخص القصة:"), T("يتناول العمل قصة ديكستر ... على"), T("...اقرأ المزيد"), T("العدالة."), T("المزيد"),
		T("القصة الكاملة:"), T("دكستر مورغان، في الصباح يعمل كمحلل للدم في مختبر قسم شرطة ميامي مترو. لكن لا يقتل"), T("...اقرأ المزيد"), T("إلا الأشخاص الذين ينطبق عليهم القانون الأخلاقي."), T("المزيد"),
		T("نوع العمل:"), T("مسلسل"),
	];
	const s = parseSynopsis(t);
	assert.match(s, /^دكستر مورغان/);
	assert.match(s, /لا يقتل إلا الأشخاص/);
	assert.doesNotMatch(s, /اقرأ المزيد/);
	assert.doesNotMatch(s, /العدالة/);
});

test("synopsis: summary only; nothing found → null (no boilerplate fallback)", () => {
	const t = [T("ملخص القصة:"), T("تتعرض بلدة صغيرة لضباب كثيف ومخلوقات مروعة تهاجم البشر، ليجد رجل نفسه محاصرا."), T("المزيد"), T("نوع العمل:")];
	assert.match(parseSynopsis(t), /^تتعرض بلدة صغيرة/);
	assert.equal(parseSynopsis([T("نوع العمل:"), T("فيلم")]), null);
});

test("season suffix: S2 / Season 2 / الموسم الثاني / الجزء 3; plain titles untouched", () => {
	assert.deepEqual(splitSeasonSuffix("Dexter S2"), { base: "Dexter", season: 2 });
	assert.deepEqual(splitSeasonSuffix("Cobra Kai S 5"), { base: "Cobra Kai", season: 5 });
	assert.deepEqual(splitSeasonSuffix("Fargo Season 4"), { base: "Fargo", season: 4 });
	assert.deepEqual(splitSeasonSuffix("ديكستر الموسم الثاني"), { base: "ديكستر", season: 2 });
	assert.deepEqual(splitSeasonSuffix("جعفر العمدة - الجزء 3"), { base: "جعفر العمدة", season: 3 });
	assert.deepEqual(splitSeasonSuffix("Dexter"), { base: "Dexter", season: null });
	assert.deepEqual(splitSeasonSuffix("Dexter: New Blood"), { base: "Dexter: New Blood", season: null });
	assert.deepEqual(splitSeasonSuffix("Catch S"), { base: "Catch S", season: null });
});
