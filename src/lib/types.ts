/**
 * The classification of ideas (src/content/types/) and the texts they are found in (src/content/texts/),
 * turned into study surfaces: one for each type, and a column of ideas beside a Bible book.
 */
import type { CollectionEntry } from 'astro:content';
import bibliography from '../data/bibliography.json';
import bookDates from '../data/book-dates.json';
import passages from '../data/passages.json';
import sources from '../data/sources.json';
import { allBooks } from './bible-index';
import { parseRef } from './bible';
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
 * A motif has no page of its own: it stands on the page of the idea it belongs to. To trace one to an older text, make it an idea in src/content/types/.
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

/** The motifs below a number as nested lists, with links to their passages. at: only those in this passage. */
export function motifList(n: string, base: string, at?: string): string {
	const items = motifsOf(n).flatMap((m) => {
		const inner = motifList(m.number, base, at);
		const here = at ? m.refs.filter((r) => overlaps(r, at)) : m.refs;
		if (at && !here.length && !inner) return [];
		const places = here.map((r) => `<a href="${base}${refPath(r)}">${esc(nice(r))}</a>`).join(', ');
		return [`<li${at ? '' : ` id="${motifId(m.number)}"`}><span class="no">${m.number}</span> ${esc(m.says)} <span class="at">${places}</span>${inner}</li>`];
	});
	return items.length ? `<ul class="motifs">${items.join('')}</ul>` : '';
}

type Dates = { start: number; end: number; when: string; place?: { name: string; lat: number; lon: number; note: string } };
const BOOKS = bookDates as unknown as { source: string; greekSource: string; hebrew: Record<string, Dates>; greek: Record<string, Dates>; places: Record<string, Dates['place']> };
/** A biblical book as a text of its own, with its date and place (src/data/book-dates.json). Genesis has its own files in src/content/texts/. */
export function bookText(book: string, language: 'hebrew' | 'greek'): Text {
	const only = signOf(book) === SIGN.greek;
	const d = BOOKS[language][book];
	if (!d) throw new Error(`No ${language} date for "${book}" in src/data/book-dates.json`);
	const from = language === 'greek' ? BOOKS.greekSource : BOOKS.source;
	return {
		title: only ? book : `${book}, ${language === 'hebrew' ? 'Hebrew' : 'Septuagint'}`,
		tradition: language === 'hebrew' ? 'Hebrew' : 'Greek Jewish',
		language: language === 'hebrew' ? 'Hebrew' : 'Greek',
		start: d.start,
		end: d.end,
		when: d.when,
		disputed: true,
		place: d.place ?? BOOKS.places[language]!,
		about: '',
		edition: { label: `Date: ${(sources as Record<string, Source>)[from].label}`, url: (sources as Record<string, Source>)[from].url, reproduced: false },
	};
}
/** The Hebrew or the Greek text of a book, with its date and place. */
export const bookOrigin = (book: string, language: 'hebrew' | 'greek', texts: Map<string, Text>) => (book === 'Genesis' ? texts.get(language === 'hebrew' ? 'genesis-hebrew' : 'septuagint')! : bookText(book, language));
const placeId = ({ place }: Pick<Text, 'place'>) => `p-${place.name.toLowerCase().replace(/[^a-z]+/g, '-')}`;
/** Texts on the timeline: when each was written. */
const timeItems = (list: [string, Text][]) => list.map(([id, x]) => ({ id: `t-${id}`, label: `${x.title}${x.disputed ? ' (date debated)' : ''}`, start: String(x.start), end: String(x.end), when: x.when }));
/** Passages whose text stands on the page of an idea; the others are links. */
const SHOWN = 8;
type Source = { label: string; url: string };

/** The dates of a passage. Only texts that can be older than it are linked to it. */
export const datesOf = (ref: string, texts: Map<string, Text>) => (bookOf(ref) === 'Genesis' ? texts.get('genesis-hebrew')! : bookText(bookOf(ref), signOf(bookOf(ref)) === SIGN.greek ? 'greek' : 'hebrew'));
/** How the age of a text stands to a passage: older by every dating, or older only if the passage is dated late. */
export const ageOf = (text: Text, ref: string, texts: Map<string, Text>) => {
	const d = datesOf(ref, texts);
	return text.end <= d.start ? 'older' : text.start < d.end ? 'debated' : 'later';
};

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
	const sourceOf = (id: string) => {
		const x = (sources as Record<string, Source>)[id];
		if (!x) throw new Error(`Type ${type.number}: no source "${id}" in src/data/sources.json`);
		return x;
	};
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
		type.origin ? `<h4>Where it comes from</h4><p>${esc(type.origin)}</p>` : type.variants.length ? '' : '<p>No older text has been traced for this idea yet.</p>',
		up ? `<h4>Part of</h4><p>${typeLink(up)}</p>` : '',
		parts.length ? `<h4>More detailed ideas</h4>${list(parts.map((x) => typeLink(x.data.number)))}` : '',
		motifsOf(type.number).length ? `<h4>Single motifs and statements</h4>${motifList(type.number, base)}` : '',
	].join('');
	const titleAt = (ref: string) => sectionsOf(bookOf(ref)).find((x) => overlaps(x.ref, ref))?.title ?? '';
	const place = (ref: string, says: string) => `<a href="${base}${refPath(ref)}">${esc(nice(ref))}</a> ${esc(says)}`;
	// A section that is described above is not listed a second time.
	const described = [ref, ...type.elsewhere.map((x) => x.ref)];
	const listed = [...type.elsewhere, ...passagesOf(type.number).filter((x) => !described.some((r) => overlaps(r, x.ref))).map((x) => ({ ref: x.ref, says: x.title }))];
	const more = [
		type.related.length ? `<h4>Related</h4>${list(type.related.map(typeLink))}` : '',
		type.motifs.length ? `<h4>Thompson’s motif index</h4>${list(type.motifs.map((m) => `${esc(m.id)} ${esc(m.name)}`))}` : '',
		type.sources.length ? `<h4>Read online</h4><ul class="cited">${type.sources.map((x) => `<li>${esc(x.says)} <a href="${esc(sourceOf(x.id).url)}" target="_blank" rel="noopener">${esc(sourceOf(x.id).label)}</a></li>`).join('')}</ul>` : '',
		books.length ? `<h4>Literature</h4>${list(books)}` : '',
	].join('');

	const cards = [
		...type.variants.map((v) => ({ ...v, data: textOf(v.text), age: ageOf(textOf(v.text), v.passage ?? ref, texts) })),
		...(hebrew ? [{ text: 'main', where: nice(ref), says: type.hebrew ?? titleAt(ref), data: bookOrigin(book, 'hebrew', texts) }] : []),
		{ text: hebrew ? 'main-greek' : 'main', where: nice(ref), says: type.greek ?? titleAt(ref), data: bookOrigin(book, 'greek', texts) },
	].sort((a, b) => a.data.start + a.data.end - (b.data.start + b.data.end));
	const card = (v: (typeof cards)[number]) => {
		const tie = 'tie' in v ? `<span class="tie tie-${v.tie}">${TIE[v.tie]}, ${v.sure} confidence</span>${v.passage ? ` <span class="tie">linked to ${esc(nice(v.passage))}</span>` : ''}${v.age === 'debated' ? ' <span class="tie">which is older is debated</span>' : ''}` : '';
		const quote = 'excerpt' in v && v.excerpt ? `<blockquote>${esc(v.excerpt).replace(/\n/g, '<br>')}</blockquote>` : '';
		const read = 'sources' in v ? v.sources : [];
		const cited =
			'tie' in v
				? read.length
					? `<ul class="cited">${read.map((x) => `<li><b>${x.backs === 'tie' ? 'On the tie' : 'On this text'}:</b> ${esc(x.says)} <a href="${esc(sourceOf(x.id).url)}" target="_blank" rel="noopener">${esc(sourceOf(x.id).label)}</a></li>`).join('')}</ul>`
					: '<p class="cited none">No online source checked yet.</p>'
				: '';
		return {
			id: `v-${v.text}`,
			title: v.data.title,
			html: `<p class="ref">${esc(v.data.when)} · ${esc(v.data.place.name)} · ${esc(v.where)}</p><p>${esc(v.says)} ${tie}</p>${quote}${cited}<p class="edition"><a href="${esc(v.data.edition.url)}" target="_blank" rel="noopener">${esc(v.data.edition.label)}</a></p>`,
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
		...type.variants.map((v) => ({ from: `v-${v.text}`, to: main, type: v.tie, note: `${TIE[v.tie]}, ${v.sure} confidence` })),
		...type.links.map((l) => ({ from: `v-${l.from}`, to: `v-${l.to}`, type: l.tie, note: `${TIE[l.tie]}, ${l.sure} confidence: ${l.note}` })),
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
				title: 'Idea and its older texts',
				wide: 1.8,
				items: [
					{ id: 'about', title: `${type.number}. ${type.title}`, html: `<p class="ref">${esc(nice(ref))}${type.status === 'draft' ? ' · <span class="draft">draft, not yet reviewed</span>' : ''}</p>${about}` },
					...cards.map(card),
					...(listed.length ? [{ id: 'places', title: 'Other passages with this idea', html: list(listed.map((x) => place(x.ref, x.says))) }] : []),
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
			{ kind: 'text', id: 'en', title: 'English', items: [ref, ...listed.map((x) => x.ref)].slice(0, SHOWN).map((x, i) => ({ id: `g${i}`, ref: plainRef(x), title: nice(x) })) },
			...(hebrew ? [{ kind: 'original', id: 'orig', title: 'Hebrew (WLC)', source: 'en', items: [] }] : []),
			{ kind: 'original', id: 'lxx', title: 'Septuagint (Swete)', source: 'en', edition: 'septuagint', items: [] },
		],
		marks: [],
		links,
	};
}

/** Adds the Septuagint, the ideas, and a map and timeline of where and when the texts were written to the surface of a book. An idea stands beside the first section it belongs to, and again when others came between. */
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
				items.push({ id, number: n, title: `${n} ${data.title}`, href: `${base}${typePath(n)}`, html: `<p class="ref">${esc(nice(ref))}</p><p>${esc(data.summary)}</p>${motifList(n, base, s.ref)}` });
			} else {
				// The idea goes on in this section: its motifs here join those above.
				const item = items.find((x) => x.id === id);
				item.html += motifList(n, base, s.ref);
			}
			now.set(n, id);
			links.push({ from: s.id, to: id, type: 'idea', note: nice(ref) });
		}
		before = now;
	}
	// Where and when the book and the older texts of its ideas were written; never what the book tells of.
	const written = new Map<string, Text>();
	if (signOf(book) !== SIGN.greek) written.set('hebrew', bookOrigin(book, 'hebrew', texts));
	written.set('greek', bookOrigin(book, 'greek', texts));
	const places = new Map<string, { id: string; label: string; path: [number, number][] }>();
	for (const item of items) for (const v of byN.get(item.number)!.variants) {
		written.set(v.text, texts.get(v.text)!);
		links.push({ from: item.id, to: placeId(texts.get(v.text)!), type: 'written-at', note: texts.get(v.text)!.title }, { from: item.id, to: `t-${v.text}`, type: 'written-in', note: texts.get(v.text)!.when });
	}
	for (const { place } of written.values()) places.set(place.name, { id: placeId({ place }), label: place.name, path: [[place.lat, place.lon]] });
	columns.push(
		{ kind: 'map', id: 'map', title: 'Where written', style: 'real', mythicChapters: [], items: [...places.values()] },
		{ kind: 'time', id: 'time', title: 'When written', scale: 'calendar', wide: Math.min(2.4, 0.6 + written.size * 0.05), fit: 44, items: timeItems([...written].sort(([, a], [, b]) => a.start + a.end - b.start - b.end)) },
	);
	if (items.length) columns.splice(1, 0, { kind: 'text', id: 'ideas', title: 'Ideas', items: items.map(({ number, ...x }) => x) });
	return { ...surface, columns, links };
}
