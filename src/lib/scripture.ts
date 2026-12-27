/** The sign written before a reference, as plain text so that it is copied with it: "✡ 1 Kings 8:50". */
/** Οʹ (seventy) is the old sign of the Septuagint. */
export const SIGN = { hebrew: '✡', new: '✝', quran: '☪', greek: 'Οʹ' } as const;

const NEW = new Set(
	'Matthew|Mark|Luke|John|Acts|Romans|1 Corinthians|2 Corinthians|Galatians|Ephesians|Philippians|Colossians|1 Thessalonians|2 Thessalonians|1 Timothy|2 Timothy|Titus|Philemon|Hebrews|James|1 Peter|2 Peter|1 John|2 John|3 John|Jude|Revelation'.split('|'),
);
const HEBREW = new Set(
	'Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Joshua|Judges|Ruth|1 Samuel|2 Samuel|1 Kings|2 Kings|1 Chronicles|2 Chronicles|Ezra|Nehemiah|Esther|Job|Psalm|Psalms|Proverbs|Ecclesiastes|Song of Songs|Isaiah|Jeremiah|Lamentations|Ezekiel|Daniel|Hosea|Joel|Amos|Obadiah|Jonah|Micah|Nahum|Habakkuk|Zephaniah|Haggai|Zechariah|Malachi'.split('|'),
);

/** The books that are only in the Septuagint. */
const GREEK = new Set(
	'Tobit|Judith|Additions to Esther|1 Esdras|Wisdom|Prologue to Sirach|Sirach|Psalm 151|Prayer of Manasseh|Baruch|Letter of Jeremiah|Prayer of Azariah|Susanna|Bel and the Dragon|1 Maccabees|2 Maccabees|3 Maccabees|4 Maccabees'.split('|'),
);

/** Any other book is a surah. */
const partOf = (book: string) => (NEW.has(book) ? 'new' : HEBREW.has(book) ? 'hebrew' : GREEK.has(book) ? 'greek' : 'quran');
export const signOf = (book: string) => SIGN[partOf(book)];

// ---- Addresses: /h-bible/genesis#1:13, /septuagint/tobit#4:5, /new-testament/acts#7:9, /quran/12#4 (surah number, then verse) ----
export const FOLDER = { hebrew: 'h-bible', new: 'new-testament', quran: 'quran', greek: 'septuagint' } as const;
export const bookSlug = (book: string) => book.toLowerCase().replace(/\s+/g, '-');
/** A book's page, after the site's base. A surah's chapter is its number. */
export const bookPath = (book: string, chapter: number) => {
	const part = partOf(book);
	return `${FOLDER[part]}/${part === 'quran' ? chapter : bookSlug(book)}`;
};
/** A verse's place in its page, after the #. */
export const verseHash = (book: string, chapter: number, verse: number) => (partOf(book) === 'quran' ? `${verse}` : `${chapter}:${verse}`);

// ---- Page titles: "The Hebrew Bible - Genesis 1:13", "The Quran - Yusuf 12:4" (Starlight adds " | referenced") ----
export const PART_NAME = { hebrew: 'The Hebrew Bible', new: 'The New Testament', quran: 'The Quran', greek: 'The Septuagint' } as const;
export const bookTitle = (book: string, rest = '') => `${PART_NAME[partOf(book)]} - ${book}${rest}`;
