/**
 * The classification of ideas (src/content/types/) and the texts they are found in (src/content/texts/),
 * turned into study surfaces: one for each type, and a column of ideas beside a Bible book.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CollectionEntry } from 'astro:content';
import bibliography from '../data/bibliography.json';
import bookDates from '../data/book-dates.json';
import motifTexts from '../data/motif-texts.json';
import passages from '../data/passages.json';
import sources from '../data/sources.json';
import { allBooks } from './bible-index';
import { bookSlug, parseRef } from './bible';
import { bookPath, SIGN, signOf, verseHash } from './scripture';
import { hasSeptuagint } from './septuagint';

export type Type = CollectionEntry<'types'>['data'];
export type Text = CollectionEntry<'texts'>['data'];
type Entry = { data: Type };

export const TIE = { borrowed: 'taken over directly', shared: 'shared tradition', similar: 'similar only' } as const;
/** The numbers form a tree: 6 is a general idea, 6.4 a part of it, 6.4.1 a part of 6.4. The address has hyphens: types/6-4-1. */
export const typeSlug = (n: string) => n.replace(/\./g, '-');
export const typePath = (n: string) => `types/${typeSlug(n)}`;
const steps = (n: string) => n.split('.').map(Number);
export const compareNumbers = (a: string, b: string) => {
	const [x, y] = [steps(a), steps(b)];
	for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
	return 0;
};
export const byNumber = <T extends Entry>(list: T[]) => [...list].sort((a, b) => compareNumbers(a.data.number, b.data.number));
export const parentOf = (n: string) => (n.includes('.') ? n.slice(0, n.lastIndexOf('.')) : undefined);
export const childrenOf = <T extends Entry>(n: string | undefined, list: T[]) => byNumber(list.filter((x) => parentOf(x.data.number) === n));

/**
 * The single motifs and statements at the tips of the tree, one file per general idea (src/data/motifs/): number → [what it says, passage, further passages].
 * A motif has no page of its own: it stands on the page of the idea it belongs to. Its older texts, with the matching lines, are in src/data/motif-texts.json.
 */
export type Motif = { number: string; says: string; refs: string[] };
const MOTIFS: Motif[] = Object.values(import.meta.glob<Record<string, string[]>>('../data/motifs/*.json', { eager: true, import: 'default' }))
	.flatMap((file) => Object.entries(file).map(([number, [says, ...refs]]) => ({ number, says, refs })))
	.sort((a, b) => compareNumbers(a.number, b.number));
export const motifCount = MOTIFS.length;
const motifsUnder = new Map<string, Motif[]>();
for (const m of MOTIFS) motifsUnder.set(parentOf(m.number)!, [...(motifsUnder.get(parentOf(m.number)!) ?? []), m]);
export const motifsOf = (n: string): Motif[] => motifsUnder.get(n) ?? [];
/** How many motifs stand below a number, at any depth, without those of its more detailed ideas. */
export const countMotifs = (n: string): number => motifsOf(n).reduce((sum, m) => sum + 1 + countMotifs(m.number), 0);
export const motifId = (n: string) => `m${typeSlug(n)}`;

const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** "Genesis 6:18-7:16" → "Genesis 6:18-22; 7:1-16", the form src/lib/bible.ts reads. */
export function plainRef(ref: string) {
	const [, book, rest] = ref.match(/^(.+?)\s+(\d+:.*)$/)!;
	const sizes = allBooks().find((b) => b.book === book)!.chapters;
	return `${book} ${rest.replace(/(\d+):(\d+)-(\d+):(\d+)/g, (_, c1, v1, c2, v2) => {
		const parts = [];
		for (let c = Number(c1); c <= Number(c2); c++) parts.push(`${c}:${c === Number(c1) ? v1 : 1}-${c === Number(c2) ? v2 : sizes[c - 1]}`);
		return parts.join('; ');
	})}`;
}
export const nice = (ref: string) => ref.replace(/-/g, '–');
export const bookOf = (ref: string) => ref.match(/^(.+?)\s+\d+:/)![1];

/** The sections of every book with the number of their idea (src/data/passages.json: book → "chapter:verse" at which the section starts → number). */
const SECTIONS = passages as Record<string, Record<string, string>>;
type Section = { book: string; ref: string; title: string; number?: string };
export function sectionsOf(book: string): Section[] {
	const { chapters, sections } = allBooks().find((b) => b.book === book)!;
	return sections.map((s: { c: number; v: number; title: string }, i: number) => {
		const next = sections[i + 1];
		const [c, v] = !next ? [chapters.length, chapters.at(-1)!] : next.v > 1 ? [next.c, next.v - 1] : [next.c - 1, chapters[next.c - 2]];
		return { book, ref: `${book} ${s.c}:${s.v}${c === s.c ? (v === s.v ? '' : `-${v}`) : `-${c}:${v}`}`, title: s.title, number: SECTIONS[book]?.[`${s.c}:${s.v}`] };
	});
}
let assigned: Map<string, Section[]> | undefined;
/** The sections given to an idea, in the order of the books. */
export function passagesOf(n: string): Section[] {
	if (!assigned) {
		assigned = new Map();
		for (const { book } of allBooks()) for (const x of sectionsOf(book)) if (x.number) assigned.set(x.number, [...(assigned.get(x.number) ?? []), x]);
	}
	return assigned.get(n) ?? [];
}
/** Every passage of a type: the main one, then the others that are described, then the sections given to it. */
export const refsOf = (t: Type) => [...(t.ref ? [t.ref] : []), ...t.elsewhere.map((x) => x.ref), ...passagesOf(t.number).map((x) => x.ref)];
/** The passage an idea is dated by, and beside which its older texts are set. */
export const mainRef = (t: Type) => t.ref ?? t.elsewhere[0]?.ref ?? passagesOf(t.number)[0]?.ref;
/** The address of a passage in its book. */
export const refPath = (ref: string) => {
	const [, book, c, v] = ref.match(/^(.+?)\s+(\d+):(\d+)/)!;
	return `${bookPath(book, Number(c))}#${verseHash(book, Number(c), Number(v))}`;
};
const chaptersOf = (ref: string) => { const p = parseRef(plainRef(ref))!; return p.ranges.map((x) => [x.chapter * 1000 + x.from, x.chapter * 1000 + x.to]); };
/** Whether two passages share a verse. */
export const overlaps = (a: string, b: string) => bookOf(a) === bookOf(b) && chaptersOf(a).some(([f, t]) => chaptersOf(b).some(([g, u]) => f <= u && g <= t));

/** An older text of a motif: where in the text, how it is related, and the matching lines. */
type MotifText = Pick<Type['variants'][number], 'text' | 'where' | 'tie' | 'excerpt' | 'excerptBy' | 'excerptFrom'>;
const MOTIF_TEXTS = motifTexts as Record<string, MotifText[]>;
const isMotif = new Set(MOTIFS.map((m) => m.number));
/** The idea on whose page a motif stands: the nearest number above it that is not a motif. */
const pageOf = (n: string): string => (isMotif.has(n) ? pageOf(parentOf(n)!) : n);
/** The older texts of a motif that predate its passage, the oldest first. */
export const textsOfMotif = (n: string, texts: Map<string, Text>) =>
	(MOTIF_TEXTS[n] ?? [])
		.map((v) => ({ ...v, data: texts.get(v.text)!, age: ageOf(texts.get(v.text)!, MOTIFS.find((m) => m.number === n)?.refs[0] ?? 'Genesis 1:1') }))
		.filter((v) => !v.data.evidence.lost && v.age !== 'later')
		.sort((a, b) => a.data.start + a.data.end - b.data.start - b.data.end);
export const tracedMotifs = Object.keys(MOTIF_TEXTS).length;
const UNSURE = ' <span class="tie" title="Not certain which is older">?</span>';
/** A link to the matching lines of an older text; pointing at it shows them. */
const toLines = (href: string, title: string, excerpt?: string) => `<a href="${href}"${excerpt ? ` title="${esc(excerpt.length > 420 ? `${excerpt.slice(0, 420)}…` : excerpt)}"` : ''}>${esc(title)}</a>`;

/** The motifs below a number as nested lists, each with every text it is found in, the oldest first. at: only those in this passage. lines: with the matching lines themselves. */
export function motifList(n: string, texts: Map<string, Text>, base: string, at?: string, lines = false): string {
	const items = motifsOf(n).flatMap((m) => {
		const inner = motifList(m.number, texts, base, at, lines);
		const here = at ? m.refs.filter((r) => overlaps(r, at)) : m.refs;
		if (at && !here.length && !inner) return [];
		const older = textsOfMotif(m.number, texts);
		const page = `${base}${typePath(pageOf(m.number))}`;
		const found = [
			...older.map((v) => ({
				age: v.data.start + v.data.end,
				html: lines
					? `<li id="${motifId(m.number)}-${v.text}"><b>${esc(v.data.title)}</b>, ${esc(v.where)} <span class="at">${years(v.data.start, v.data.end)}</span>${v.age === 'debated' ? UNSURE : ''}${v.tie === 'similar' ? ' <span class="tie">similar only</span>' : ''}${linesOf(v, v.data)}</li>`
					: `<li>${toLines(`${page}#${motifId(m.number)}-${v.text}`, v.data.title, v.excerpt)} <span class="at">${years(v.data.start, v.data.end)}</span>${v.age === 'debated' ? UNSURE : ''}</li>`,
			})),
			...here.map((r) => ({ age: datesOf(r).start + datesOf(r).end, html: `<li><a href="${base}${refPath(r)}">${esc(nice(r))}</a> <span class="at">${years(datesOf(r).start, datesOf(r).end)}</span></li>` })),
		].sort((a, b) => a.age - b.age);
		return [`<li${lines ? ` id="${motifId(m.number)}"` : ''}><span class="no">${m.number}</span> ${esc(m.says)}${found.length ? `<ul class="found">${found.map((x) => x.html).join('')}</ul>` : ''}${m.refs.length && !older.length ? '<div class="untraced">No older text found yet</div>' : ''}${inner}</li>`];
	});
	return items.length ? `<ul class="motifs">${items.join('')}</ul>` : '';
}

type Place = { name: string; lat: number; lon: number; note: string };
type Dates = { start: number; end: number; when: string; source: string; kind?: 'copy' | 'mention'; place?: Place };
const BOOKS = bookDates as unknown as { proven: { start: number; end: number }; passages: (Dates & { ref: string; title: string; place: Place })[]; hebrew: Record<string, Dates>; greek: Record<string, Dates>; places: Record<string, Place> };
const sourceLink = (id: string) => (sources as Record<string, Source>)[id];
const origin = (d: Dates & { place: Place }, title: string, language: string, tradition: string): Text => ({
	title,
	tradition,
	language,
	start: d.start,
	end: d.end,
	when: d.when,
	evidence: { kind: d.kind ?? 'copy', source: d.source, unsure: false, lost: false },
	disputed: false,
	place: d.place,
	about: '',
	edition: { ...sourceLink(d.source), reproduced: false },
});
/** A biblical book as a text of its own, with the oldest proof of it (src/data/book-dates.json). */
export function bookOrigin(book: string, language: 'hebrew' | 'greek'): Text {
	const d = BOOKS[language][book];
	if (!d) throw new Error(`No ${language} date for "${book}" in src/data/book-dates.json`);
	const only = signOf(book) === SIGN.greek;
	return origin({ ...d, place: d.place ?? BOOKS.places[language] }, only ? book : `${book}, ${language === 'hebrew' ? 'Hebrew' : 'Septuagint'}`, language === 'hebrew' ? 'Hebrew' : 'Greek', language === 'hebrew' ? 'Hebrew' : 'Greek Jewish');
}
/** Passages with a proof of their own, older than that of their book. */
const provenIn = (ref: string) => BOOKS.passages.filter((x) => overlaps(x.ref, ref));
const passageOrigin = (x: (typeof BOOKS.passages)[number]) => origin(x, `${x.title} (${nice(x.ref)})`, 'Hebrew', 'Hebrew');
/** Passages whose text stands on the page of an idea; the others are links. */
const SHOWN = 8;
/** Older passages of the same idea that a card names at once; the others open with its button. */
const REFS = 6;
type Source = { label: string; url: string };

/** The oldest proof of a passage: its own, that of the Septuagint for the Hebrew Bible, or that of its book. */
export const datesOf = (ref: string) => provenIn(ref)[0] ?? (signOf(bookOf(ref)) === SIGN.greek ? BOOKS.greek[bookOf(ref)] : BOOKS.proven);
/** How the proven age of a text stands to a passage: older; perhaps older, because the two spans overlap or there is other evidence for it; or later. */
export const ageOf = (text: Pick<Text, 'start' | 'end' | 'evidence'>, ref: string) => {
	const d = datesOf(ref);
	return text.evidence.unsure ? 'debated' : text.end <= d.start ? 'older' : text.start < d.end ? 'debated' : 'later';
};
/** The older texts of an idea that are linked to it: those whose oldest proof is not later than that of the passage. */
export const linkedTexts = (t: Type, texts: Map<string, Text>) => t.variants.filter((v) => !texts.get(v.text)!.evidence.lost && ageOf(texts.get(v.text)!, v.passage ?? mainRef(t)!) !== 'later');
const placeId = ({ place }: Pick<Text, 'place'>) => `p-${place.name.toLowerCase().replace(/[^a-z]+/g, '-')}`;
/** Where an idea is found: a text, or the passages of the Bible that share one proof of their age. */
export type Witness = { id?: string; at?: string; lines?: string; title: string; where: string; says: string; when: string; place: string; start: number; end: number; refs: { ref: string; says: string }[]; unsure: boolean; similar: boolean };
const years = (a: number, b: number) => {
	const era = (n: number) => `${Math.abs(n)} ${n < 0 ? 'BC' : 'AD'}`;
	return a === b ? era(a) : a < 0 && b < 0 ? `${-a}–${era(b)}` : a > 0 ? `AD ${a}–${b}` : `${era(a)}–${era(b)}`;
};
/** Every text an idea is found in, the oldest proven one first: older texts, and the passages of the Hebrew Bible and the Septuagint. */
export function witnesses(t: Type, texts: Map<string, Text>): Witness[] {
	const out: Witness[] = (t.variants.length ? linkedTexts(t, texts) : []).map((v) => {
		const x = texts.get(v.text)!;
		return { id: v.text, at: `#v-${v.text}`, lines: v.excerpt, title: x.title, where: v.where, says: v.says, when: years(x.start, x.end), place: x.place.name, start: x.start, end: x.end, refs: [], unsure: ageOf(x, v.passage ?? mainRef(t)!) === 'debated', similar: v.tie === 'similar' };
	});
	// An idea without older texts of its own has those of its motifs.
	const below = (n: string): Motif[] => motifsOf(n).flatMap((m) => [m, ...below(m.number)]);
	if (!out.length)
		for (const m of below(t.number)) for (const v of textsOfMotif(m.number, texts))
			if (!out.some((x) => x.id === v.text)) out.push({ id: v.text, at: `#${motifId(m.number)}-${v.text}`, lines: v.excerpt, title: v.data.title, where: v.where, says: m.says, when: years(v.data.start, v.data.end), place: v.data.place.name, start: v.data.start, end: v.data.end, refs: [], unsure: v.age === 'debated', similar: v.tie === 'similar' });
	const all: { ref: string; says: string }[] = [...(t.ref ? [{ ref: t.ref, says: '' }] : []), ...t.elsewhere];
	const add = (ref: string, says: string) => !all.some((x) => overlaps(x.ref, ref)) && all.push({ ref, says });
	for (const x of passagesOf(t.number)) add(x.ref, x.title);
	for (const m of below(t.number)) for (const ref of m.refs) add(ref, m.says);
	const order = allBooks().map((b) => b.book);
	const groups = new Map<string, Witness>();
	for (const x of all.sort((a, b) => order.indexOf(bookOf(a.ref)) - order.indexOf(bookOf(b.ref)))) {
		for (const p of provenIn(x.ref)) groups.set(p.ref, { title: p.title, where: nice(p.ref), says: '', when: years(p.start, p.end), place: p.place.name, start: p.start, end: p.end, refs: [{ ref: p.ref, says: '' }], unsure: false, similar: false });
		const book = bookOf(x.ref);
		const only = signOf(book) === SIGN.greek;
		const d = only ? BOOKS.greek[book] : BOOKS.proven;
		const key = only ? book : 'Hebrew Bible';
		if (!groups.has(key)) groups.set(key, { title: key, where: '', says: '', when: years(d.start, d.end), place: only ? (BOOKS.greek[book].place ?? BOOKS.places.greek).name : `${BOOKS.places.greek.name}, ${BOOKS.places.hebrew.name}`, start: d.start, end: d.end, refs: [], unsure: false, similar: false });
		groups.get(key)!.refs.push(x);
	}
	return [...out, ...groups.values()].sort((a, b) => a.start + a.end - b.start - b.end);
}
/** The oldest text of an idea in one line: its name, date and place. */
export const oldestLine = (t: Type, texts: Map<string, Text>) => {
	const [x] = witnesses(t, texts);
	return x && `Oldest: ${x.title}${x.where && x.refs.length === 0 ? `, ${x.where}` : ''}, ${x.when}, ${x.place}${x.unsure ? ' (?)' : ''}`;
};
/** The texts of an idea as a list, the oldest first. short: names, dates and places only. */
export function witnessList(t: Type, texts: Map<string, Text>, base: string, short = false): string {
	const mark = (x: Witness) => `${x.unsure ? ' <span class="tie" title="Not certain which is older">?</span>' : ''}${x.similar ? ' <span class="tie">similar only</span>' : ''}`;
	const link = (r: { ref: string; says: string }) => `<a href="${base}${refPath(r.ref)}">${esc(nice(r.ref))}</a>${short || !r.says ? '' : ` ${esc(r.says)}`}`;
	const some = short ? 3 : 8;
	const passages = (x: Witness) => {
		const all = x.refs.map(link);
		const join = (l: string[]) => (short ? l.join(' · ') : `<ul>${l.map((r) => `<li>${r}</li>`).join('')}</ul>`);
		return `${join(all.slice(0, some))}${all.length > some ? ` <details><summary>${all.length - some} more</summary>${join(all.slice(some))}</details>` : ''}`;
	};
	return `<ol class="found">${witnesses(t, texts).map((x) => `<li><b>${x.id ? toLines(`${base}${typePath(t.number)}${x.at}`, x.title, x.lines) : esc(x.title)}</b> <span class="at">${x.when}, ${esc(x.place)}</span>${mark(x)}${x.refs.length ? `${short ? ': ' : ''}${passages(x)}` : short ? '' : `<br>${esc(x.where)}: ${esc(x.says)}`}</li>`).join('')}</ol>`;
}

/** A page that was read, by its id in src/data/sources.json. */
const sourceOf = (id: string) => {
	const x = (sources as Record<string, Source>)[id];
	if (!x) throw new Error(`No source "${id}" in src/data/sources.json`);
	return x;
};
/** The lines of an older text that match the passage, with their translator; without them, a note that only a summary is given. */
const linesOf = (v: Pick<Type['variants'][number], 'excerpt' | 'excerptBy' | 'excerptFrom'>, text: Text) => {
	if (!v.excerpt && /not a text|^objects/.test(text.language)) return '<p class="lines none">An object, not a text: there are no lines to quote.</p>';
	if (!v.excerpt) return '<p class="lines none">Summary only: the lines themselves are not quoted yet.</p>';
	const from = v.excerptFrom ? sourceOf(v.excerptFrom) : text.edition;
	const by = v.excerptBy === 'the page names none' ? 'Translator not named on the page. ' : v.excerptBy ? `Translation: ${esc(v.excerptBy)}. ` : '';
	return `<blockquote class="lines">${esc(v.excerpt).replace(/\n/g, '<br>')}<cite>${by}<a href="${esc(from.url)}" target="_blank" rel="noopener">${esc(from.label)}</a></cite></blockquote>`;
};

/** Texts on the timeline: when each was written. */
const timeItems = (list: [string, Text][]) => list.map(([id, x]) => ({ id: `t-${id}`, label: `${x.title}`, start: String(x.start), end: String(x.end), when: x.when }));

/** The page of one type: its description, the older texts that have it, its passages in English, Hebrew and Greek, a map and a timeline of the texts. */
export function typeSurface(type: Type, all: Entry[], texts: Map<string, Text>, base: string) {
	const ref = mainRef(type)!;
	const book = bookOf(ref);
	const hebrew = signOf(book) !== SIGN.greek;
	const textOf = (id: string) => {
		const x = texts.get(id);
		if (!x) throw new Error(`Type ${type.number}: no text "${id}" in src/content/texts/`);
		return x;
	};
	const titleOf = (n: string) => {
		const x = all.find((y) => y.data.number === n);
		if (!x) throw new Error(`Type ${type.number} refers to type ${n}, which does not exist`);
		return x.data.title;
	};
	const typeLink = (n: string) => `<a href="${base}${typePath(n)}">${n} ${esc(titleOf(n))}</a>`;
	const list = (items: string[]) => `<ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul>`;
	const books = type.literature.map((id) => {
		const x = (bibliography as Record<string, string>)[id];
		if (!x) throw new Error(`Type ${type.number}: no "${id}" in src/data/bibliography.json`);
		return esc(x);
	});

	const up = parentOf(type.number);
	const parts = childrenOf(type.number, all);
	const about = [
		`<p class="idea-lead">${esc(type.summary)}</p>`,
		type.parts.length ? `<h4>Building blocks</h4>${list(type.parts.map(esc))}` : '',
		witnesses(type, texts)[0]?.id ? '' : '<p class="cited none">No text older than the Bible has been traced for this idea yet.</p>',
		`<h4>Where it is found, oldest first</h4>${witnessList(type, texts, base)}`,
		type.origin ? `<h4>Where it comes from</h4><p>${esc(type.origin)}</p>` : '',
		up ? `<h4>Part of</h4><p>${typeLink(up)}</p>` : '',
		parts.length ? `<h4>More detailed ideas</h4>${list(parts.map((x) => typeLink(x.data.number)))}` : '',
		motifsOf(type.number).length ? `<h4>Single motifs, each with its texts, oldest first</h4>${motifList(type.number, texts, base, undefined, true)}` : '',
	].join('');
	const titleAt = (ref: string) => sectionsOf(bookOf(ref)).find((x) => overlaps(x.ref, ref))?.title ?? '';
	// A section that is described above is not listed a second time.
	const described = [ref, ...type.elsewhere.map((x) => x.ref)];
	const listed = [...type.elsewhere, ...passagesOf(type.number).filter((x) => !described.some((r) => overlaps(r, x.ref))).map((x) => ({ ref: x.ref, says: x.title }))];
	const proof = ({ evidence: e, oldest }: Text) => `${e.note && !e.lost ? `${esc(e.note)} ` : ''}${oldest ? `Oldest copy: ${esc(oldest.when)}${oldest.place ? `, ${esc(oldest.place)}` : ''}. ` : ''}Date: ${e.source ? `<a href="${esc(sourceOf(e.source).url)}" target="_blank" rel="noopener">${esc(sourceOf(e.source).label)}</a>` : 'source still to be read'}. `;
	const unlinked = type.variants.filter((v) => !linkedTexts(type, texts).includes(v)).map((v) => ({ ...v, data: textOf(v.text) }));
	const lost = unlinked.filter((v) => v.data.evidence.lost);
	const left = unlinked.filter((v) => !v.data.evidence.lost);
	const more = [
		lost.length ? `<h4>Known only from later authors</h4>${list(lost.map((v) => `<b>${esc(v.data.title)}</b>, ${esc(v.where)}: ${esc(v.says)}${v.excerpt ? ` <q>${esc(v.excerpt)}</q>` : ''} ${esc(v.data.evidence.note ?? '')} ${proof(v.data)}`))}` : '',
		left.length ? `<h4>Not linked: not known to be older</h4>${list(left.map((v) => `${esc(v.data.title)}, ${esc(v.where)}: ${esc(v.says)} <span class="at">${esc(v.data.when)}</span>`))}` : '',
		type.related.length ? `<h4>Related</h4>${list(type.related.map(typeLink))}` : '',
		type.motifs.length ? `<h4>Thompson’s motif index</h4>${list(type.motifs.map((m) => `${esc(m.id)} ${esc(m.name)}`))}` : '',
		type.sources.length ? `<h4>Read online</h4><ul class="cited">${type.sources.map((x) => `<li>${esc(x.says)} <a href="${esc(sourceOf(x.id).url)}" target="_blank" rel="noopener">${esc(sourceOf(x.id).label)}</a></li>`).join('')}</ul>` : '',
		books.length ? `<h4>Literature</h4>${list(books)}` : '',
	].join('');

	const linked = linkedTexts(type, texts);
	const own = provenIn(ref);
	const cards = [
		...own.map((x, i) => ({ text: `proof${i || ''}`, where: nice(x.ref), says: 'The oldest words of the Hebrew Bible that survive.', data: passageOrigin(x) })),
		...linked.map((v) => ({ ...v, data: textOf(v.text), age: ageOf(textOf(v.text), v.passage ?? ref) })),
		...(hebrew ? [{ text: 'main', where: nice(ref), says: type.hebrew ?? titleAt(ref), data: bookOrigin(book, 'hebrew') }] : []),
		{ text: hebrew ? 'main-greek' : 'main', where: nice(ref), says: type.greek ?? titleAt(ref), data: bookOrigin(book, 'greek') },
	].sort((a, b) => a.data.start + a.data.end - (b.data.start + b.data.end));
	const card = (v: (typeof cards)[number]) => {
		const tie = 'tie' in v ? `<span class="tie tie-${v.tie}">${TIE[v.tie]}, ${v.sure} confidence</span>${v.passage ? ` <span class="tie">linked to ${esc(nice(v.passage))}</span>` : ''}${v.age === 'debated' ? ' <span class="tie">not certain which is older</span>' : ''}` : '';
		const quote = 'tie' in v ? linesOf(v, v.data) : '';
		const read = 'sources' in v ? v.sources : [];
		const cited =
			'tie' in v
				? read.length
					? `<ul class="cited">${read.map((x) => `<li><b>${x.backs === 'tie' ? 'On the tie' : 'On this text'}:</b> ${esc(x.says)} <a href="${esc(sourceOf(x.id).url)}" target="_blank" rel="noopener">${esc(sourceOf(x.id).label)}</a></li>`).join('')}</ul>`
					: '<p class="cited none">No published source found yet for this link.</p>'
				: '';
		return {
			id: `v-${v.text}`,
			title: v.data.title,
			html: `<p class="ref">${esc(v.data.when)} · ${esc(v.data.place.name)} · ${esc(v.where)}</p><p>${esc(v.says)} ${tie}</p>${quote}${cited}<p class="edition">${proof(v.data)}${'tie' in v ? `Text: <a href="${esc(v.data.edition.url)}" target="_blank" rel="noopener">${esc(v.data.edition.label)}</a>` : ''}</p>`,
		};
	};

	// Several texts can come from one place: one point on the map.
	const places = new Map<string, { id: string; label: string; path: [number, number][] }>();
	for (const { data } of cards) {
		const { name, lat, lon } = data.place;
		places.set(name, { id: placeId(data), label: name, path: [[lat, lon]] });
	}
	const main = 'v-main';
	const links = [
		...own.map((_, i) => ({ from: `v-proof${i || ''}`, to: main, type: 'same-tradition', note: 'the same words' })),
		...linked.map((v) => ({ from: `v-${v.text}`, to: main, type: v.tie, note: `${TIE[v.tie]}, ${v.sure} confidence` })),
		...type.links.filter((l) => [l.from, l.to].every((x) => linked.some((v) => v.text === x))).map((l) => ({ from: `v-${l.from}`, to: `v-${l.to}`, type: l.tie, note: `${TIE[l.tie]}, ${l.sure} confidence: ${l.note}` })),
		...(hebrew ? [{ from: main, to: 'v-main-greek', type: 'translates', note: '' }] : []),
		...cards.flatMap((v) => [
			{ from: `v-${v.text}`, to: places.get(v.data.place.name)!.id, type: 'written-at', note: v.data.place.note },
			{ from: `v-${v.text}`, to: `t-${v.text}`, type: 'written-in', note: v.data.when },
		]),
	];
	return {
		title: `${type.number} ${type.title}`,
		columns: [
			{
				kind: 'text',
				id: 'idea',
				title: 'Idea and its texts, oldest first',
				wide: 1.8,
				items: [
					{ id: 'about', title: `${type.number}. ${type.title}`, html: `<p class="ref">${esc(oldestLine(type, texts)!)}${type.status === 'draft' ? ' · <span class="draft">draft, not yet reviewed</span>' : ''}</p>${about}` },
					...cards.map(card),
					...(more ? [{ id: 'more', title: 'More on this idea', html: more }] : []),
				],
			},
			{ kind: 'map', id: 'map', title: 'Where written', wide: 1.4, style: 'real', mythicChapters: [], items: [...places.values()] },
			{
				kind: 'time',
				id: 'time',
				title: 'When written',
				scale: 'calendar',
				wide: 1,
				// The whole span of time in view, without scrolling.
				fit: 44,
				items: timeItems(cards.map((v) => [v.text, v.data])),
			},
			{ kind: 'text', id: 'en', title: 'In the Bible', items: [ref, ...listed.map((x) => x.ref)].slice(0, SHOWN).map((x, i) => ({ id: `g${i}`, ref: plainRef(x), title: nice(x) })) },
			...(hebrew ? [{ kind: 'original', id: 'orig', title: 'Hebrew (WLC)', source: 'en', items: [] }] : []),
			{ kind: 'original', id: 'lxx', title: 'Septuagint (Swete)', source: 'en', edition: 'septuagint', items: [] },
		],
		marks: [],
		links,
	};
}

/** The older texts of an idea that a passage is linked to. A text that is only thought to be older (unsure) stays with the book it is compared with. */
const olderThan = (t: Type, ref: string, texts: Map<string, Text>) => t.variants.filter((v) => {
	const { evidence, ...text } = texts.get(v.text)!;
	return !evidence.lost && !(evidence.unsure && bookOf(v.passage ?? mainRef(t)!) !== bookOf(ref)) && ageOf({ ...text, evidence }, ref) !== 'later';
});

/** Lines between passages of the Bible that the collected cross-references give (public/xref), where one passage is proven older than the other: the older one, by verse of the younger. */
const olderPassages = new Map<string, Map<string, string>>();
for (const x of BOOKS.passages) {
	const read = (dir: string, book: string): Record<string, any[]> => JSON.parse(readFileSync(join(process.cwd(), 'public', dir, `${bookSlug(book)}.json`), 'utf8'));
	const add = (verse: string) => !overlaps(verse, x.ref) && olderPassages.set(verse, (olderPassages.get(verse) ?? new Map()).set(x.ref, `${x.title}, ${x.when}`));
	const [own, back] = [read('xref', bookOf(x.ref)), read('xref-back', bookOf(x.ref))];
	for (const [from, to] of chaptersOf(x.ref)) for (let n = from; n <= to; n++) {
		const key = `${Math.floor(n / 1000)}:${n % 1000}`;
		for (const [book, c, v, zc, zv] of own[key] ?? []) for (let i = v; i <= (zc === c ? zv : v); i++) add(`${book} ${c}:${i}`);
		for (const [book, c, v] of back[key] ?? []) add(`${book} ${c}:${v}`);
	}
}
export const olderPassageCount = [...olderPassages.values()].reduce((n, x) => n + x.size, 0);

/** Adds the Septuagint, the ideas, the older texts, and a map and timeline of the oldest proof of the texts to the surface of a book. An idea stands beside the first section it belongs to, and again when others came between. */
export function withIdeas(book: string, surface: any, all: Entry[], texts: Map<string, Text>, base: string) {
	const columns = [...surface.columns];
	const links = [...surface.links];
	const at = columns.findIndex((c: any) => c.kind === 'original') + 1;
	if (hasSeptuagint(book)) columns.splice(at, 0, { kind: 'original', id: 'lxx', title: 'Septuagint (Swete)', source: 'en', edition: 'septuagint', items: [] });
	const byN = new Map(all.map(({ data }) => [data.number, data]));
	const described = byNumber(all).flatMap(({ data }) => [...(data.ref ? [data.ref] : []), ...data.elsewhere.map((x) => x.ref)].filter((ref) => bookOf(ref) === book).map((ref) => ({ data, ref })));
	const sections = columns[0].items.map((i: any) => ({ id: i.id, ref: i.ref as string }));
	const given = sectionsOf(book);
	// The idea of each motif in this book: the nearest number above it that has a page.
	const ideaOf = (n: string): string => (byN.has(n) ? n : ideaOf(parentOf(n)!));
	const motifsIn = MOTIFS.flatMap((m) => m.refs.filter((r) => bookOf(r) === book).map((r) => [ideaOf(m.number), r] as const));
	const items: any[] = [];
	let before = new Map<string, string>();
	for (const s of sections) {
		const here = new Map<string, { data: Type; ref: string }>();
		for (const x of described) if (overlaps(x.ref, s.ref)) here.set(x.data.number, x);
		const g = given.find((x) => x.number && overlaps(x.ref, s.ref));
		if (g && !here.has(g.number!)) here.set(g.number!, { data: byN.get(g.number!)!, ref: g.ref });
		for (const [n, ref] of motifsIn.filter(([, r]) => overlaps(r, s.ref))) if (!here.has(n)) here.set(n, { data: byN.get(n)!, ref });
		const now = new Map<string, string>();
		for (const [n, { data, ref }] of [...here].sort(([a], [b]) => compareNumbers(a, b))) {
			let id = before.get(n);
			if (!id) {
				id = `idea-${typeSlug(n)}${items.some((x) => x.number === n) ? `-${items.length}` : ''}`;
				items.push({ id, number: n, title: `${n} ${data.title}`, href: `${base}${typePath(n)}`, html: `<p>${esc(data.summary)}</p>${witnessList(data, texts, base, true)}${motifList(n, texts, base, s.ref)}` });
			} else {
				// The idea goes on in this section: its motifs here join those above.
				const item = items.find((x) => x.id === id);
				item.html += motifList(n, texts, base, s.ref);
			}
			now.set(n, id);
			links.push({ from: s.id, to: id, type: 'idea', note: nice(ref) });
		}
		before = now;
	}
	// Cross-references: only what predates the passage. The older texts of an idea, beside its sections, and passages of the Bible that are proven older than those they are compared with.
	const older: { id: string; title: string; href?: string; html: string; at: number }[] = [];
	const order = new Map<string, number>(sections.map((s: { id: string }, i: number) => [s.id, i]));
	for (const item of items) {
		const data = byN.get(item.number)!;
		const from = links.filter((l) => l.to === item.id).map((l) => l.from as string);
		const here = sections[order.get(from[0])!].ref;
		const linked = olderThan(data, here, texts)
			.map((v) => ({ ...v, data: texts.get(v.text)! }))
			.sort((a, b) => a.data.start + a.data.end - b.data.start - b.data.end);
		// Passages of the same idea in other books that are proven older than this book.
		const passages = [...(data.ref ? [data.ref] : []), ...data.elsewhere.map((x) => x.ref), ...passagesOf(item.number).map((x) => x.ref)].filter((r) => bookOf(r) !== book && datesOf(r).end <= datesOf(here).start).map((r) => provenIn(r)[0]?.ref ?? r);
		// The older texts of its single motifs in this book, with their lines.
		const single = (n: string): Motif[] => motifsOf(n).flatMap((m) => [m, ...single(m.number)]);
		const fine = single(item.number).filter((m) => m.refs.some((r) => bookOf(r) === book)).flatMap((m) => textsOfMotif(m.number, texts).filter((v) => !linked.some((x) => x.text === v.text && x.excerpt === v.excerpt)).map((v) => ({ m, v })));
		const own = passages.filter((r, i) => !passages.slice(0, i).some((q) => overlaps(q, r)));
		if (!linked.length && !fine.length && !own.length) continue;
		const id = `older-${item.id}`;
		const says = linked.map((v) => `<li><b>${esc(v.data.title)}</b>, ${esc(v.where)}: ${esc(v.says)} <span class="at">(${esc(v.data.when)})</span>${ageOf(v.data, here) === 'debated' ? ' <span class="tie" title="Not certain which is older">?</span>' : ''}${linesOf(v, v.data)}</li>`);
		for (const { m, v } of fine) says.push(`<li><span class="no">${m.number}</span> ${esc(m.says)}: <b>${esc(v.data.title)}</b>, ${esc(v.where)} <span class="at">(${esc(v.data.when)})</span>${v.age === 'debated' ? UNSURE : ''}${linesOf(v, v.data)}</li>`);
		const refs = own.map((r) => `<a href="${base}${refPath(r)}">${esc(nice(r))}</a>`);
		older.push({ id, at: order.get(from[0])!, title: `${item.number} ${data.title}`, href: item.href, html: `${says.length ? `<ul>${says.join('')}</ul>` : ''}${refs.length ? `<p>Older passages: ${refs.slice(0, REFS).join(' · ')}</p>${refs.length > REFS ? `<details><summary>${refs.length - REFS} more</summary><p>${refs.slice(REFS).join(' · ')}</p></details>` : ''}` : ''}` });
		for (const s of from) links.push({ from: s, to: id, type: linked[0]?.tie ?? 'cross-reference', note: `${item.number} ${data.title}` });
	}
	for (const s of sections) for (const x of BOOKS.passages) {
		const at = [...olderPassages].filter(([v, to]) => to.has(x.ref) && overlaps(v, s.ref)).map(([v]) => v);
		if (!at.length || older.some((o) => o.at === order.get(s.id)! && o.html.includes(refPath(x.ref)))) continue;
		const id = `older-${s.id}-${x.ref.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
		older.push({ id, at: order.get(s.id)!, title: nice(x.ref), href: `${base}${refPath(x.ref)}`, html: `<p>${esc(x.title)} <span class="at">${esc(x.when)}</span>. Compared with ${at.map(nice).join(', ')}.</p>` });
		links.push({ from: s.id, to: id, type: 'cross-reference', note: nice(x.ref) });
	}
	if (older.length) columns.push({ kind: 'text', id: 'older', title: 'Cross-References: older texts', items: older.sort((a, b) => a.at - b.at).map(({ at, ...x }) => x) });
	// Where and when the book and the older texts of its ideas were written; never what the book tells of.
	const written = new Map<string, Text>();
	if (signOf(book) !== SIGN.greek) written.set('hebrew', bookOrigin(book, 'hebrew'));
	written.set('greek', bookOrigin(book, 'greek'));
	BOOKS.passages.filter((x) => bookOf(x.ref) === book).forEach((x, i) => {
		const text = passageOrigin(x);
		written.set(`proof${i}`, text);
		const at = sections.find((s: { ref: string }) => overlaps(s.ref, x.ref))!.id;
		links.push({ from: at, to: placeId(text), type: 'written-at', note: text.title }, { from: at, to: `t-proof${i}`, type: 'written-in', note: text.when });
	});
	const places = new Map<string, { id: string; label: string; path: [number, number][] }>();
	for (const item of items) for (const v of olderThan(byN.get(item.number)!, sections[order.get(links.find((l) => l.to === item.id)!.from)!].ref, texts)) {
		written.set(v.text, texts.get(v.text)!);
		links.push({ from: item.id, to: placeId(texts.get(v.text)!), type: 'written-at', note: texts.get(v.text)!.title }, { from: item.id, to: `t-${v.text}`, type: 'written-in', note: texts.get(v.text)!.when });
	}
	// The older texts of the single motifs in this book.
	for (const item of items) for (const m of MOTIFS.filter((x) => pageOf(x.number) === item.number && x.refs.some((r) => bookOf(r) === book))) for (const v of textsOfMotif(m.number, texts)) {
		if (links.some((l) => l.from === item.id && l.to === `t-${v.text}`)) continue;
		written.set(v.text, v.data);
		links.push({ from: item.id, to: placeId(v.data), type: 'written-at', note: v.data.title }, { from: item.id, to: `t-${v.text}`, type: 'written-in', note: v.data.when });
	}
	for (const { place } of written.values()) places.set(place.name, { id: placeId({ place }), label: place.name, path: [[place.lat, place.lon]] });
	columns.push(
		{ kind: 'map', id: 'map', title: 'Where written', style: 'real', mythicChapters: [], items: [...places.values()] },
		{ kind: 'time', id: 'time', title: 'When written', scale: 'calendar', wide: Math.min(2.4, 0.6 + written.size * 0.05), fit: 44, items: timeItems([...written].sort(([, a], [, b]) => a.start + a.end - b.start - b.end)) },
	);
	if (items.length) columns.splice(1, 0, { kind: 'text', id: 'ideas', title: 'Ideas', items: items.map(({ number, ...x }) => x) });
	return { ...surface, columns, links };
}
