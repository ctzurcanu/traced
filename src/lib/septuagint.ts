/** The Septuagint by English verse number (scripts/build-septuagint.py), its words linked to the English (scripts/link-septuagint.py). */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bookData, type SrcToken } from './bible';
import { bookSlug, SIGN, signOf } from './scripture';

const cache = new Map<string, Record<string, any>>();
function read<T>(folder: string, name: string): Record<string, T> {
	const file = join(process.cwd(), 'src/data', folder, `${bookSlug(name)}.json`);
	if (!cache.has(file)) cache.set(file, existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {});
	return cache.get(file)!;
}
/** The words of a verse in Greek, each with the group of English words it stands for. The books that are only in the Septuagint keep them with their English, in src/data/aligned/. */
export function septuagint(name: string, chapter: number, verse: number): SrcToken[] {
	const at = `${chapter}:${verse}`;
	if (signOf(name) === SIGN.greek) return bookData(name).verses[at]?.src ?? [];
	const groups = read<number[]>('septuagint-links', name)[at];
	return (read<string>('septuagint', name)[at] ?? '').split(/\s+/).filter(Boolean).map((w, i) => [w, groups?.[i] ?? -1, 1]);
}
/** Whether a book of the Hebrew Bible has a Greek translation to show beside it. */
export const hasSeptuagint = (name: string) => signOf(name) !== SIGN.greek && Object.keys(read('septuagint', name)).length > 0;
