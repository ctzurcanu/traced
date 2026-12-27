/** Book list, chapter sizes and section headings (headings from the public-domain Berean Standard Bible). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export type BookIndex = { book: string; chapters: number[]; sections: { c: number; v: number; title: string }[] };

export { bookSlug } from './scripture';

const cache = new Map<string, BookIndex[]>();
function read(file: string): BookIndex[] {
	if (!cache.has(file)) cache.set(file, JSON.parse(readFileSync(join(process.cwd(), 'public', file), 'utf8')));
	return cache.get(file)!;
}
/** The Hebrew Bible, in the order of Sefaria. */
export const bibleIndex = () => read('bible-index.json');
/** The books that are only in the Septuagint (built, with their text, by scripts/build-septuagint.py). */
export const septuagintIndex = () => read('septuagint-index.json');
export const allBooks = () => [...bibleIndex(), ...septuagintIndex()];
