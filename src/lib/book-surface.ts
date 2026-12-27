/**
 * Builds a study surface for one Bible book: English (BSB) by section, the original and the cross-references.
 * The ideas, and the map and timeline of where and when the texts were written, are added by withIdeas (types.ts).
 */
import { bookData } from './bible';
import { SIGN, signOf } from './scripture';

type Section = { c: number; v: number; title: string };

/**
 * A study surface for a whole book: chapters follow each other in every column.
 * `first`: the number of its first chapter (a surah of The Quran is a book whose one chapter has the surah's number).
 */
export function bookSurface(book: string, chapterSizes: number[], sections: Section[], first = 1) {
	const lang = bookData(book).lang;
	const items: { id: string; c: number; from: number; to: number; ref: string; title: string }[] = [];
	chapterSizes.forEach((count, ci) => {
		const c = ci + first;
		const own = sections.filter((s) => s.c === c);
		const starts = own.length && own[0].v === 1 ? own : [{ c, v: 1, title: `${book} ${c}` }, ...own];
		starts.forEach((s, i) => {
			const to = i + 1 < starts.length ? starts[i + 1].v - 1 : count;
			items.push({ id: `c${c}s${s.v}`, c, from: s.v, to, ref: `${book} ${c}:${s.v}${to > s.v ? `-${to}` : ''}`, title: s.title });
		});
	});
	const columns: unknown[] = [
		{ kind: 'text', id: 'en', title: book, items: items.map(({ id, ref, title }) => ({ id, ref, title })) },
		{
			kind: 'original',
			id: 'orig',
			title: lang === 'ar' ? { en: 'Arabic (Tanzil)', ro: 'Arabă (Tanzil)' } : lang === 'hbo' ? { en: 'Hebrew (WLC)', ro: 'Ebraică (WLC)' } : signOf(book) === SIGN.greek ? 'Greek (Swete)' : { en: 'Greek (SBLGNT)', ro: 'Greacă (SBLGNT)' },
			source: 'en',
			items: [],
		},
	];
	// No cross-references are collected for the books that are only in the Septuagint.
	if (signOf(book) !== SIGN.greek) columns.push({ kind: 'xref', id: 'xref', title: { en: 'Cross-References', ro: 'Trimiteri' }, source: 'en', items: [] });
	return { title: book, columns, marks: [], links: [] };
}
