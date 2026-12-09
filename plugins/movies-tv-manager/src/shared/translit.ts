/**
 * Arabic name → English words, for person URLs (/people/mohammad-ramadan).
 * No lookup on ElCinema: a dictionary of common given names / surnames first, then a letter
 * mapping with vowel hints for the rest. Names are short, so the importer shows the result in an
 * editable field before anything is saved.
 */

const WORDS: Record<string, string> = {
	محمد: "Mohammad", محمود: "Mahmoud", احمد: "Ahmed", أحمد: "Ahmed", علي: "Ali", عمر: "Omar", حسن: "Hassan", حسين: "Hussein",
	خالد: "Khaled", كريم: "Karim", ياسر: "Yasser", مصطفى: "Mostafa", ابراهيم: "Ibrahim", إبراهيم: "Ibrahim", اسماعيل: "Ismail", إسماعيل: "Ismail",
	يوسف: "Youssef", طارق: "Tarek", هاني: "Hany", هشام: "Hesham", وائل: "Wael", ماجد: "Maged", سامي: "Sami", سمير: "Samir",
	سعيد: "Saeed", صلاح: "Salah", رمضان: "Ramadan", عز: "Ezz", زكي: "Zaki", عادل: "Adel", فريد: "Farid", صبري: "Sabry",
	منى: "Mona", مني: "Mona", ياسمين: "Yasmin", نور: "Nour", نورا: "Nora", دنيا: "Donia", هند: "Hend", رانيا: "Rania",
	سلمى: "Salma", ليلى: "Laila", نيللي: "Nelly", نيلي: "Nelly", ميرنا: "Mirna", زينة: "Zeina", منة: "Menna", مي: "Mai",
	أمير: "Amir", امير: "Amir", باسل: "Basel", رامي: "Rami", شريف: "Sherif", عمرو: "Amr", إياد: "Eyad", اياد: "Eyad",
	ماهر: "Maher", نبيل: "Nabil", جمال: "Gamal", فتحي: "Fathy", كمال: "Kamal", سيد: "Sayed", السيد: "El-Sayed", سيف: "Seif",
	إمام: "Emam", امام: "Emam", حلمي: "Helmy", سعد: "Saad", منير: "Mounir", مكي: "Makky", شاهين: "Shahin", فهمي: "Fahmy",
	الكدواني: "El-Kedwany", الشناوي: "El-Shenawy", السقا: "El-Sakka", الجندي: "El-Gendy", الباشا: "El-Basha", الفخراني: "El-Fakharany",
	عبد: "Abdel", عبدالله: "Abdullah", عبدالرحمن: "Abdelrahman", عبدالعزيز: "Abdelaziz", ابو: "Abou", أبو: "Abou",
	داش: "Dash", قاسم: "Kassem", هيفاء: "Haifa", غادة: "Ghada", حنان: "Hanan", ريم: "Reem",
};

const LETTERS: Record<string, string> = {
	ا: "a", أ: "a", إ: "e", آ: "a", ب: "b", ت: "t", ث: "th", ج: "g", ح: "h", خ: "kh", د: "d", ذ: "z", ر: "r", ز: "z", س: "s",
	ش: "sh", ص: "s", ض: "d", ط: "t", ظ: "z", ع: "a", غ: "gh", ف: "f", ق: "k", ك: "k", ل: "l", م: "m", ن: "n", ه: "h", ة: "a",
	ى: "a", ئ: "e", ؤ: "o", ء: "",
};
const isLetter = (c: string | undefined) => !!c && c in LETTERS;

function skeleton(word: string): string {
	let out = "";
	const chars = [...word];
	chars.forEach((c, i) => {
		const prev = chars[i - 1];
		const next = chars[i + 1];
		if (c === "و") out += isLetter(prev) && !isLetter(next) ? "o" : isLetter(prev) && isLetter(next) ? "o" : "w";
		else if (c === "ي") out += isLetter(prev) && !isLetter(next) ? "y" : isLetter(prev) && isLetter(next) ? "i" : "y";
		else if (c in LETTERS) {
			const l = LETTERS[c];
			// two consonants in a row get a vowel between them (Arabic leaves short vowels unwritten)
			const consonantPrev = isLetter(prev) && !"اأإآعىةء".includes(prev);
			const consonantHere = !"اأإآعىةء".includes(c);
			out += consonantPrev && consonantHere && out.length > 0 && !/[aeiou]$/.test(out) ? `e${l}` : l;
		}
	});
	return out;
}

const cap = (s: string) => s.replace(/(^|-)([a-z])/g, (_, a, b) => a + b.toUpperCase());

/** "محمد رمضان" → "Mohammad Ramadan" (best effort; review before saving). */
export function transliterateName(name: string): string {
	const words = name
		.normalize("NFKC")
		.replace(/[\u064b-\u065f\u0670\u0640]/g, "")
		.split(/\s+/)
		.filter(Boolean);
	return words
		.map((w) => {
			if (/^[A-Za-z0-9'.-]+$/.test(w)) return cap(w);
			if (WORDS[w]) return WORDS[w];
			if (w.startsWith("ال") && WORDS[w.slice(2)]) return `El-${WORDS[w.slice(2)]}`;
			if (w.startsWith("ال") && w.length > 3) return `El-${cap(skeleton(w.slice(2)))}`;
			return cap(skeleton(w));
		})
		.filter(Boolean)
		.join(" ");
}
