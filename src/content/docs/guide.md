---
title: How to add or correct an idea
description: The files behind the index, and how to change them.
tableOfContents: false
---

Every idea is one file in `src/content/types/`, named by its number with two digits for each step, for example `06.04.01-birds-sent-out-to-test-the-flood.yaml`. Every text is one file in `src/content/texts/`. Change a file and the index, the pages, the map and the timeline follow.

## An idea

- `number`: its place in the tree, such as `6.4.1`: a part of 6.4, which is a part of 6. New ideas go at the end of their branch, so that the other numbers stay.
- `title`, `ref`: its name, and its main passage in the Bible, such as `Genesis 8:6-12`. The name and the summary describe the idea in any of its texts, not the biblical version. The pages list all texts, the oldest proven one first; the main passage only says where the older texts are compared. Without `ref`, the first section given to it (see below) is the main passage. A general idea may have no passage.
- `status`: `draft` until a person has checked the entry, then `reviewed`.
- `summary`, `parts`: the idea in a sentence, and its building blocks.
- `elsewhere`: the same idea in other passages of the Bible, each with `ref` and `says`.
- `hebrew`, `greek`: how the Hebrew text and the Septuagint tell it. Leave out `hebrew` for books that are only in the Septuagint.
- `variants`: the older texts that have it. Whether it is linked follows from the dates: a text that is later than the passage is only named on the page, as not linked. `passage` names the passage it is linked to, when that is not the main one. `text` is the name of a file in `src/content/texts/`.
- `tie`: `borrowed`, `shared` or `similar`. `sure`: `high`, `medium` or `low`.
- `sources`, inside a variant: online pages that were opened and read. `id` is a name in `src/data/sources.json`, `says` is what the page states. `backs: tie` means that the page connects the two texts; `backs: telling` means that it only confirms what the other text says.
- `sources`, for the whole idea: pages about the idea in general.
- `links`: ties between those other texts.
- `origin`: what is thought about where it comes from.
- `literature`: names in `src/data/bibliography.json`.
- `related`, `motifs`: ideas in other branches, and numbers in Thompson's motif index.

## Which passage has which idea

`src/data/passages.json` gives each section of a book the number of its idea, by the verse at which the section starts: `"12:10": "8.6"`. `node scripts/check-types.mjs` lists the sections without an idea.

## Single motifs and statements

`src/data/motifs/<general idea>.json` holds the tips of the tree: `"6.4.1.1": ["statement", "Genesis 8:7"]`, with further passages after the first. They are shown on the page of the idea above them.

`src/data/motif-texts.json` holds the older texts of each motif: `text` (a file in `src/content/texts/`), `where`, `tie`, the matching lines in `excerpt`, and `excerptFrom` (an id in `src/data/sources.json`). A motif without an entry says that no older text has been found yet.

## A text

- `start`, `end`: when it is known to have been written, or, if that is not known, the date of its oldest proof, in years, negative before our era. `when` is that date in words. `oldest`: the oldest surviving copy, where the text is older than that.
- `evidence`: `kind: copy` for the oldest surviving copy, or `kind: mention` when someone else's text mentions this very text. `source` is a name in `src/data/sources.json`, a page that was opened and gives the date; leave it out if there is none yet. `note` says what is known. `unsure: true`: it could be older than the passage for the reason in the note, and is linked with a question mark. `lost: true`: nothing of the text survives, so it is named on the pages of its ideas and not linked.
- `estimate`: a date of composition that is too uncertain to use. It is shown only on the page of texts.
- `disputed: true` marks a debated date.
- `place`: name, latitude, longitude, and a note on whether it is where the text was written or found.
- `edition`: set `reproduced: true` only when the translation is free to reuse. An idea may quote an `excerpt` only from such a text.
