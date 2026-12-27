"""
Build the Septuagint from Swete's edition (H. B. Swete, The Old Testament in Greek, public domain).

Usage: python3 scripts/build-septuagint.py <septuagint-swete folder> <LXX-Swete-1930 folder> <modern-brenton-septuagint folder>

1. The books of the Hebrew Bible: src/data/septuagint/<book>.json, { "chapter:verse": Greek } in the numbering of the English Bible.
   Source: https://github.com/chadmonahan/septuagint-swete (GPL-3.0), which matched Swete's text to the English verses.
2. The books that are only in the Septuagint: src/data/aligned/<book>.json (Greek and English) and public/septuagint-index.json.
   Greek: https://github.com/eliranwong/LXX-Swete-1930 (digitization by P. Amicarelli and E. Wong, GPL-3.0).
   English: Brenton 1851, updated by A. Boyd (CC0), with modern pronouns by https://github.com/curran-gehring/modern-brenton-septuagint (CC0).
   Swete and Brenton sometimes divide the verses differently: they are matched by length, and the English number is kept.
Section headings: scripts/septuagint-headings.txt.
"""
import csv, json, os, re, sys, unicodedata

GRID, SWETE, BRENTON = sys.argv[1:4]
slug = lambda b: b.lower().replace(' ', '-')
order = lambda k: tuple(map(int, k.split(':')))


def clean(text):
    """Without editorial signs (⸂⸆⸃, square brackets around letters lost in the manuscript)."""
    return re.sub(r'\s+', ' ', re.sub(r'[⸂⸆⸃\[\]]', '', unicodedata.normalize('NFC', text))).strip()


def write(path, data, **kw):
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, **kw)


# ---- 1. The books of the Hebrew Bible ----
# Verses of Genesis 1-11 compared with a second digitization (https://github.com/nathans/lxx-swete): misprints, and verses divided in another place.
FIXES = {'3:5': [('ἡμὲρᾳ', 'ἡμέρᾳ')], '10:11': [('την ', 'τὴν ')], '11:13': [('ἑκατον ', 'ἑκατὸν ')]}
SPLITS = {'3:1': ('2:25', 'Ὁ δὲ ὄφις'), '6:1': ('5:32', 'Καὶ ἐγένετο ἡνίκα')}
names = [b['book'] for b in json.load(open('public/bible-index.json', encoding='utf-8'))]
# The grid numbers the books 1-39 in the order of the English Bible.
ENGLISH = 'Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Joshua|Judges|Ruth|1 Samuel|2 Samuel|1 Kings|2 Kings|1 Chronicles|2 Chronicles|Ezra|Nehemiah|Esther|Job|Psalms|Proverbs|Ecclesiastes|Song of Songs|Isaiah|Jeremiah|Lamentations|Ezekiel|Daniel|Hosea|Joel|Amos|Obadiah|Jonah|Micah|Nahum|Habakkuk|Zephaniah|Haggai|Zechariah|Malachi'.split('|')
assert sorted(ENGLISH) == sorted(names)
books = {b: {} for b in ENGLISH}
with open(os.path.join(GRID, 'swete-greek-english-grid.tsv'), encoding='utf-8') as f:
    for row in csv.DictReader(f, delimiter='\t', quoting=csv.QUOTE_NONE):
        text = clean(row['greek'])
        if text:
            books[ENGLISH[int(row['book_id']) - 1]][f"{row['chapter']}:{row['verse']}"] = text
genesis = books['Genesis']
nfc = lambda x: unicodedata.normalize('NFC', x)
for key, pairs in FIXES.items():
    for a, b in pairs:
        assert nfc(a) in genesis[key], (key, a)
        genesis[key] = genesis[key].replace(nfc(a), nfc(b))
for key, (before, at) in SPLITS.items():
    cut = genesis[key].find(nfc(at))
    if cut > 0:
        genesis[before], genesis[key] = (genesis.get(before, '') + ' ' + genesis[key][:cut]).strip(), genesis[key][cut:]
os.makedirs('src/data/septuagint', exist_ok=True)
for b, verses in books.items():
    write(f'src/data/septuagint/{slug(b)}.json', dict(sorted(verses.items(), key=lambda x: order(x[0]))), indent=0)
print(len(books), 'books of the Hebrew Bible,', sum(map(len, books.values())), 'verses')

# ---- 2. The books outside the Hebrew Bible ----
rows = lambda name: (l.rstrip('\n').split('\t') for l in open(os.path.join(SWETE, name), encoding='utf-8') if '\t' in l)
words = {int(n): w for n, w in rows('01-Swete_word_with_punctuations.csv')}
starts = [(int(n), ref) for n, ref in rows('00-Swete_versification.csv')]
raw = {}
for i, (n, ref) in enumerate(starts):
    end = starts[i + 1][0] if i + 1 < len(starts) else max(words) + 1
    raw[ref] = ' '.join(words[k] for k in range(n, end) if k in words)
english = {}
with open(os.path.join(BRENTON, 'data/output/verses.tsv'), encoding='utf-8') as f:
    for line in f:
        ref, text = line.rstrip('\n').split('\t')
        english[ref] = text


def chapters(source, code, chapter=None):
    """{chapter: [(verse, text)]}, the lettered verses (30:13a) joined to their verse."""
    out = {}
    for ref, text in source.items():
        m = re.fullmatch(re.escape(code) + r'[ .](\d+):(\d+)([a-z]?)', ref)
        if m and (chapter is None or int(m[1]) == chapter):
            rows = out.setdefault(int(m[1]), {})
            rows[int(m[2])] = (rows.get(int(m[2]), '') + ' ' + text).strip()
    return {c: sorted(v.items()) for c, v in out.items()}


def match(en, gr):
    """[(verse, English, Greek)]: verses matched by length, joining neighbours where one side divides them and the other does not."""
    ratio = sum(len(t) for _, t in en) / max(1, sum(len(t) for _, t in gr))
    INF = float('inf')
    best = {(0, 0): (0, None)}
    for i in range(len(en) + 1):
        for j in range(len(gr) + 1):
            if (i, j) not in best:
                continue
            for di, dj in ((1, 1), (1, 2), (2, 1), (1, 0), (0, 1), (1, 3), (2, 2)):
                a, b = i + di, j + dj
                if a > len(en) or b > len(gr):
                    continue
                le = sum(len(t) for _, t in en[i:a])
                lg = sum(len(t) for _, t in gr[j:b]) * ratio
                cost = abs(le - lg) / (le + lg + 20) * 10 + {(1, 1): 0, (1, 0): 9, (0, 1): 9}.get((di, dj), 2)
                if (di, dj) == (1, 1) and en[i][0] == gr[j][0]:
                    cost -= 1
                total = best[i, j][0] + cost
                if total < best.get((a, b), (INF,))[0]:
                    best[a, b] = (total, (i, j))
    at, steps = (len(en), len(gr)), []
    while at != (0, 0):
        prev = best[at][1]
        steps.append((en[prev[0]:at[0]], gr[prev[1]:at[1]]))
        at = prev
    out = []
    for e, g in reversed(steps):
        greek = ' '.join(clean(t) for _, t in g)
        if not e:
            out[-1][2] = f'{out[-1][2]} {greek}'.strip()
        for k, (v, t) in enumerate(e):
            out.append([v, t, greek if k == 0 else ''])
    return out


def tokens(text):
    """The Greek and the English stand verse beside verse: no word is aligned (-1)."""
    parts = text.split(' ')
    return [[w, int(i < len(parts) - 1), -1] for i, w in enumerate(parts)] if text else []


# Name, English book, Greek book. Daniel's additions follow Theodotion, as Brenton does.
WHOLE = [('Tobit', 'TOB', 'Tob'), ('Judith', 'JDT', 'Jdt'), ('Additions to Esther', None, None), ('1 Esdras', '1ES', '1Es'), ('Wisdom', 'WIS', 'Wis'),
         ('Prologue to Sirach', None, None), ('Sirach', 'SIR', 'Sir'), ('Psalm 151', None, None), ('Prayer of Manasseh', None, None), ('Baruch', 'BAR', 'Bar'),
         ('Letter of Jeremiah', 'LJE', 'Epj'), ('Prayer of Azariah', None, None), ('Susanna', 'SUS', 'Sut'), ('Bel and the Dragon', 'BEL', 'Bet'),
         ('1 Maccabees', '1MA', '1Ma'), ('2 Maccabees', '2MA', '2Ma'), ('3 Maccabees', '3MA', '3Ma'), ('4 Maccabees', '4MA', '4Ma')]
number = lambda texts: [(i + 1, t) for i, t in enumerate(texts)]
segments = lambda ref: [t.strip() for t in re.split(r'\[\d+\]', raw[ref])[1:]]
letters = lambda ref, first: [t for r, t in english.items() if re.fullmatch(re.escape(ref) + '[a-z]?', r) and (first or r[-1].isalpha())]


def parts(name, en, gr):
    if en:
        e, g = chapters(english, en), chapters(raw, gr)
        if name == 'Sirach':  # 1:1-1g is the prologue, a book of its own here
            e[1] = [(v, english['SIR 1:1h'] if v == 1 else t) for v, t in e[1]]
        return {c: (e[c], g[c]) for c in e}
    if name == 'Additions to Esther':  # A-F, before 1:1, after 3:13, 4:17 and 4:17, after 8:12 and 10:3
        return {
            1: (number(letters('ESG 1:1', True)), number(segments('Est.1:1'))),
            2: (number(letters('ESG 3:13', False)), number(segments('Est.3:13'))),
            3: (number(letters('ESG 4:17', False)), number(segments('Est.4:17'))),
            4: (number(letters('ESG 5:1', True) + letters('ESG 5:2', True)), number(segments('Est.5:1') + segments('Est.5:2'))),
            5: (number(letters('ESG 8:12', False)), number(segments('Est.8:12'))),
            6: (number(letters('ESG 10:3', False)), number(segments('Est.10:3'))),
        }
    if name == 'Prologue to Sirach':
        return {1: (number([t.replace('The Prologue to the Wisdom of Jesus the son of Sirach ', '') for t in letters('SIR 1:1', True)[:-1]]), chapters(raw, 'Sip')[1])}
    if name == 'Psalm 151':
        return {1: (chapters(english, 'PSA')[151], chapters(raw, 'Psa')[151])}
    if name == 'Prayer of Manasseh':
        return {1: (chapters(english, 'MAN')[1], [(v, t.replace('Προσευχὴ Μαννασσή.', '')) for v, t in chapters(raw, 'Ode')[8]])}
    if name == 'Prayer of Azariah':  # Daniel 3:24-90 in Greek
        return {1: tuple([(v - 23, t) for v, t in x if 24 <= v <= 90] for x in (chapters(english, 'DAG')[3], chapters(raw, 'Dat')[3]))}


headings = {}
for line in open('scripts/septuagint-headings.txt', encoding='utf-8'):
    line = line.strip()
    if line.startswith('# '):
        now = headings.setdefault(line[2:], [])
    elif line:
        ref, title = line.split(' ', 1)
        c, v = map(int, ref.split(':'))
        now.append({'c': c, 'v': v, 'title': title})
index = []
for name, en, gr in WHOLE:
    verses, sizes = {}, []
    for c, (e, g) in sorted(parts(name, en, gr).items()):
        e = [(v, re.sub(r'\s+', ' ', t).strip()) for v, t in e]
        for v, t, greek in match(e, g):
            verses[f'{c}:{v}'] = {'en': tokens(t), 'src': tokens(greek)}
        sizes.append(max(v for v, _ in e))
    for h in headings.get(name, []):
        assert f"{h['c']}:{h['v']}" in verses, (name, h)
    assert set(range(1, len(sizes) + 1)) == {h['c'] for h in headings.get(name, []) if h['v'] == 1} or not headings, (name, 'a chapter without a heading at verse 1', len(sizes))
    write(f'src/data/aligned/{slug(name)}.json', {'lang': 'grc', 'verses': verses}, separators=(',', ':'))
    index.append({'book': name, 'chapters': sizes, 'sections': headings.get(name, [])})
    print(f"{name}: {len(sizes)} chapters, {len(verses)} verses, {sum(not v['src'] for v in verses.values())} joined to the Greek of the verse before")
write('public/septuagint-index.json', index, separators=(',', ':'))
