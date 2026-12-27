/**
 * Checks the classification: every id used exists, no number is used twice, passages are quoted only from free editions,
 * every source cited is in the list, and which sections still have no idea. Usage: node scripts/check-types.mjs
 */
import { readdirSync, readFileSync } from 'node:fs';
import { load } from 'js-yaml';

const read = (dir) => readdirSync(dir).filter((f) => f.endsWith('.yaml')).map((f) => [f.slice(0, -5), load(readFileSync(`${dir}/${f}`, 'utf8'))]);
const texts = new Map(read('src/content/texts'));
const types = read('src/content/types');
const books = JSON.parse(readFileSync('src/data/bibliography.json', 'utf8'));
const sources = JSON.parse(readFileSync('src/data/sources.json', 'utf8'));
const dates = JSON.parse(readFileSync('src/data/book-dates.json', 'utf8'));
const index = JSON.parse(readFileSync('public/bible-index.json', 'utf8'));
const greekOnly = JSON.parse(readFileSync('public/septuagint-index.json', 'utf8'));
const passages = JSON.parse(readFileSync('src/data/passages.json', 'utf8'));
const errors = [];
const numbers = new Set();
const verses = new Set();
const all = new Set(types.map(([, t]) => t.number));
/** Checks that a passage exists, and notes its verses. */
function passage(ref, need) {
	const [, book, rest] = ref.match(/^(.+?)\s+(\d+:.*)$/) ?? [];
	const sizes = [...index, ...greekOnly].find((b) => b.book === book)?.chapters;
	if (!sizes) return need(false, `no book for "${ref}"`);
	need(dates[greekOnly.some((b) => b.book === book) ? 'greek' : 'hebrew'][book], `no date for ${book}`);
	let c = 0;
	for (const part of rest.split(/[;,]/).map((x) => x.trim())) {
		const m = part.match(/^(?:(\d+):)?(\d+)(?:-(?:(\d+):)?(\d+))?$/);
		if (!m) { need(false, `cannot read "${part}" in "${ref}"`); continue; }
		if (m[1]) c = Number(m[1]);
		const end = Number(m[3] ?? c);
		for (let ch = c; ch <= end; ch++) {
			const last = ch === end ? Number(m[4] ?? m[2]) : sizes[ch - 1];
			need(last <= sizes[ch - 1], `${book} ${ch}:${last} does not exist`);
			for (let v = ch === c ? Number(m[2]) : 1; v <= last; v++) verses.add(`${book} ${ch}:${v}`);
		}
		c = end;
	}
}
for (const [id, t] of texts) if (!t.evidence || (t.evidence.source && !sources[t.evidence.source])) errors.push(`texts/${id}: no evidence, or its source is not in the list`);
for (const x of [...Object.values(dates.hebrew), ...Object.values(dates.greek), ...dates.passages]) if (!sources[x.source]) errors.push(`book-dates.json: no source "${x.source}"`);
for (const [file, t] of types) {
	const need = (ok, what) => ok || errors.push(`${file}: ${what}`);
	need(!numbers.has(t.number), `number ${t.number} is used twice`);
	need(file.split('-')[0].split('.').map(Number).join('.') === t.number, 'file name and number differ');
	need(!t.number.includes('.') || all.has(t.number.replace(/\.\d+$/, '')), 'the idea it is a part of does not exist');
	numbers.add(t.number);
	const variants = t.variants ?? [];
	const first = Object.entries(passages).flatMap(([book, p]) => Object.entries(p).map(([at, n]) => [n, `${book} ${at}`])).find(([n]) => n === t.number)?.[1];
	const main = t.ref ?? t.elsewhere?.[0].ref ?? first;
	need(main || [...all].some((n) => n.startsWith(`${t.number}.`)), 'has neither a passage nor a more detailed idea');
	need(main || !variants.length, 'has older texts but no passage');
	const here = new Set(variants.map((v) => v.text));
	for (const v of variants) {
		need(texts.has(v.text), `no text "${v.text}"`);
		need(!v.excerpt || (v.excerptFrom && sources[v.excerptFrom]) || texts.get(v.text)?.edition.reproduced, `quotes "${v.text}" without saying where the lines were read`);
	}
	for (const l of t.links ?? []) for (const id of [l.from, l.to]) need(here.has(id), `link to "${id}", which is not a variant here`);
	for (const id of t.literature ?? []) need(books[id], `no "${id}" in the bibliography`);
	const cited = [...(t.sources ?? []), ...variants.flatMap((v) => v.sources ?? [])];
	for (const x of cited) need(sources[x.id], `no source "${x.id}"`);
	if (t.ref && t.greek) need(greekOnly.some((b) => t.ref.startsWith(`${b.book} `)) === !t.hebrew, 'a Hebrew telling is needed for books of the Hebrew Bible, and only for them');
	for (const ref of [...(t.ref ? [t.ref] : []), ...(t.elsewhere ?? []).map((x) => x.ref)]) passage(ref, need);
}
// Motifs: src/data/motifs/<general idea>.json, number → [what it says, passage, further passages].
const motifs = readdirSync('src/data/motifs').flatMap((f) => Object.entries(JSON.parse(readFileSync(`src/data/motifs/${f}`, 'utf8'))).map(([n, m]) => [f, n, m]));
const known = new Set([...all, ...motifs.map(([, n]) => n)]);
const motifVerses = new Set();
for (const [file, n, [says, ...refs]] of motifs) {
	const need = (ok, what) => ok || errors.push(`motifs/${file}: ${n} ${what}`);
	need(Number(n.split('.')[0]) === Number(file.slice(0, 2)), 'is in the file of another general idea');
	need(!all.has(n), 'is also an idea');
	need(known.has(n.replace(/\.\d+$/, '')), 'has no number above it');
	need(says, 'says nothing');
	need(refs.length || motifs.some(([, x]) => x.startsWith(`${n}.`)), 'has no passage');
	const before = new Set(verses);
	verses.clear();
	for (const ref of refs) passage(ref, need);
	for (const v of verses) motifVerses.add(v);
	verses.clear();
	for (const v of before) verses.add(v);
}
// The older texts of single motifs: each names a known text, a tie, the place in it and the lines, with where they were read.
for (const [n, list] of Object.entries(JSON.parse(readFileSync('src/data/motif-texts.json', 'utf8')))) {
	const need = (ok, what) => ok || errors.push(`motif-texts.json: ${n} ${what}`);
	need(motifs.some(([, x]) => x === n), 'is not a motif');
	for (const v of list) {
		need(texts.has(v.text), `no text "${v.text}"`);
		need(v.where && ['borrowed', 'shared', 'similar'].includes(v.tie), `has no place or tie for "${v.text}"`);
		need(v.excerpt && (sources[v.excerptFrom] || (!v.excerptFrom && texts.get(v.text)?.edition.reproduced)), `has no lines, or no source for them, for "${v.text}"`);
	}
}
for (const [file, t] of types) for (const n of t.related ?? []) if (!numbers.has(n)) errors.push(`${file}: no type ${n}`);
// Every section has an idea: its own in passages.json, or one whose passages contain all its verses.
const uncovered = [];
for (const { book, chapters, sections } of [...index, ...greekOnly]) {
	const given = passages[book] ?? {};
	const starts = new Set(sections.map((x) => `${x.c}:${x.v}`));
	for (const [at, n] of Object.entries(given)) {
		if (!starts.has(at)) errors.push(`passages.json: no section starts at ${book} ${at}`);
		if (!numbers.has(n)) errors.push(`passages.json: no idea ${n} (${book} ${at})`);
	}
	const open = sections.filter((x, i) => {
		if (given[`${x.c}:${x.v}`]) return false;
		const next = sections[i + 1] ?? { c: chapters.length + 1, v: 1 };
		for (let c = x.c, v = x.v; c < next.c || (c === next.c && v < next.v); v < chapters[c - 1] ? v++ : (c++, (v = 1))) if (!verses.has(`${book} ${c}:${v}`)) return true;
		return false;
	});
	if (open.length) uncovered.push(`${book} ${open.length} of ${sections.length}`);
}
console.log(errors.length ? errors.join('\n') : `${types.length} ideas, ${motifs.length} motifs in ${motifVerses.size} verses, ${texts.size} texts, ${verses.size} verses in ${new Set([...verses].map((v) => v.replace(/ \d+:\d+$/, ''))).size} books: no errors`);
if (uncovered.length) console.log(`Sections without an idea: ${uncovered.join(', ')}`);
// The books whose verses do not all have a motif yet.
const thin = [...index, ...greekOnly].map(({ book, chapters }) => [book, chapters.reduce((a, b) => a + b, 0), [...motifVerses].filter((v) => v.replace(/ \d+:\d+$/, '') === book).length]).filter(([, whole, done]) => done && done < whole);
if (thin.length) console.log(`Verses with a motif: ${thin.map(([book, whole, done]) => `${book} ${done} of ${whole}`).join(', ')}`);
process.exit(errors.length ? 1 : 0);
