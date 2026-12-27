# traced

## stack

- https://github.com/ctzurcanu/referenced

## behavior

Trace the ideas from text to text.

- example: the Hebrew Bible: isolate every idea and trace its origin in earlier texts. include those text together with Septuagint in Greek in the project, link them with map and timeline for their writing
- something like the ATU classification for narratives: https://folkloredatabase.com/atu/330/

## what is here

A numbered classification of ideas in the Hebrew Bible and the Septuagint, like the ATU index of folktales. The Tanakh (Torah, Prophets, Writings) has its books in the order of Sefaria; the books that are only in the Septuagint follow. The numbers form a tree: 6 is a general idea, 6.4 a part of it, 6.4.1 a part of 6.4. Only texts that can be older than a passage are linked to it.

- `/`: the index of ideas. `/types/<number with hyphens>`, such as `/types/6-4-1`: one idea, the older texts that have it, a map and a timeline of the oldest proof of each text, and its passages in English, Hebrew and Greek.
- `/oldest`: the same ideas, sorted by the oldest text each is found in.
- `/texts`: every text used, with date, place and edition.
- `/h-bible/<book>`: the 39 books in English, Hebrew and Greek, with the ideas beside the verses.
- `/septuagint/<book>`: the 18 books and parts that are only in the Septuagint, in Greek and English. The Psalms of Solomon, the Odes and Enoch, which Swete prints as an appendix, are not included.
- `/guide`: how to add or correct an idea.

All entries are drafts until a person has checked them (`status: reviewed`).

## development

```sh
npm install
npm run dev                    # http://localhost:4321
npm run build                  # static site in dist/
node scripts/check-types.mjs   # checks the ideas and texts
```

- Ideas: `src/content/types/*.yaml`. Which section of a book belongs to which idea: `src/data/passages.json`; the check lists the sections that have none yet. Older texts of single motifs, with the matching lines: `src/data/motif-texts.json`. Texts: `src/content/texts/*.yaml`. Literature: `src/data/bibliography.json`.
- Online sources: `src/data/sources.json`. Only pages that were opened are cited. A citation says whether the page connects the two texts (`backs: tie`) or only confirms what the other text says (`backs: telling`).
- Dates: a text known to have been written before the Septuagint stands at the time it was written, and its page names the oldest copy or mention (`oldest`, `evidence`). The books of the Bible stand at the oldest proof that survives. For the Hebrew Bible that is the Septuagint (3rd–2nd century BC) and the Dead Sea Scrolls (from c. 250 BC); Numbers 6:24–26 alone is proven c. 600 BC. Books: `src/data/book-dates.json`. Estimated dates of the biblical books are kept under `estimate` and not used.
- Cross-references: the column beside a book shows only older texts, and passages of the Bible proven older than the passage beside them. The references between passages that came from referenced stay in `public/xref/` and are not shown.
- Single motifs and statements: `src/data/motifs/`.
- Septuagint: `src/data/septuagint/`, and `src/data/aligned/` for the books that are only in Greek, built by `scripts/build-septuagint.py`. The links between its words and the English ones, `src/data/septuagint-links/`, are computed by `scripts/link-septuagint.py`, not checked by hand.
- Idea pages are built in `src/lib/types.ts`, on the study surface of referenced (`src/components/StudySurface.astro`).
- GitHub Pages: every push to `main` runs `.github/workflows/deploy.yml`. Set Pages source to "GitHub Actions" in the repo settings.

Started from referenced at commit 6110325, without The New Testament, The Quran and the sample pages.

## data credits

- Code: from referenced, GPL-3.0.
- English, Hebrew, word alignments, lexicon and cross-references: as in referenced; listed with their licences at `/h-bible/references`.
- Septuagint: H. B. Swete's edition (public domain), digitized by P. Amicarelli and E. Wong, https://github.com/eliranwong/LXX-Swete-1930, GPL-3.0. Matched to the English verse numbers with https://github.com/chadmonahan/septuagint-swete, GPL-3.0. Genesis 1–11 compared word by word with https://github.com/nathans/lxx-swete.
- English of the books that are only in the Septuagint: L. C. L. Brenton (1851), updated by A. Boyd, https://github.com/curran-gehring/modern-brenton-septuagint, CC0. Greek and English are matched by length where their verses differ; about 50 verses have their Greek joined to the verse before.
- Quoted lines of the earlier texts: mostly public-domain translations from Project Gutenberg's files (they are old: names and some readings have changed since), and ORACC (CC BY-SA 3.0), Perseus (CC BY-SA 4.0) and Wikipedia (CC BY-SA 4.0). Translations in copyright are quoted only in short extracts, with the page named beside each. All of them are listed at `/h-bible/references`.
