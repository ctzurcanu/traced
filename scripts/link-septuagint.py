"""
Link the words of the Septuagint to the English words beside them.

Usage: python3 scripts/link-septuagint.py <LXX-Swete-1930 folder> <modern-brenton-septuagint folder>

1. The books of the Hebrew Bible: src/data/septuagint-links/<book>.json, { "chapter:verse": [group, …] }: for each Greek word (the text split at spaces)
   the group of English and Hebrew words it stands for, as numbered in src/data/aligned/<book>.json, or -1.
2. The books that are only in the Septuagint: the groups are written into src/data/aligned/<book>.json.

The links are computed, not made by hand. Word pairs are learned from the whole Septuagint beside the Hebrew, the BSB and Brenton's English (IBM model 1,
in both directions); within a verse the words are then matched in order (a hidden Markov model). Where the evidence is weak, as when the Greek says
something else than the English, a word stays without a link.
"""
import csv, glob, json, os, re, sys, unicodedata
from collections import defaultdict
import numpy as np

SWETE, BRENTON = sys.argv[1:3]
load = lambda p: json.load(open(p, encoding='utf-8'))


def greek(word):
    w = unicodedata.normalize('NFD', word.lower())
    return re.sub(r'[^α-ω]', '', ''.join(c for c in w if not unicodedata.combining(c)).replace('ς', 'σ'))


ENDINGS = sorted('ομενουσ ομενοισ ομενων ομενοι ομενησ ομενοσ ομενη ησονται ουσιν οντεσ οντοσ οντασ οντων ησαν ονται σεται σονται ησεισ ησει ησω εσθαι ασθαι ουσι ουσ οισ αισ ασ εσ οσ ησ ων ου ον οι αι αν ην ιν εν ει εισ ω α η ο ι υ ν'.split(), key=len, reverse=True)


def gstem(w):
    for e in ENDINGS:
        if w.endswith(e) and len(w) - len(e) >= 3:
            return w[:-len(e)]
    return w


def estem(word):
    w = re.sub(r"[^a-z]", '', re.sub(r"[’']s?$", '', word.lower().strip('“”‘’".,;:!?()[]—-')))
    for e in ('ings', 'ing', 'edly', 'ed', 'eth', 'ies', 'es', 's', 'ly', 'e'):
        if w.endswith(e) and len(w) - len(e) >= 3:
            return w[:-len(e)]
    return w


# ---- What is learned from: pairs of verses (words of the other language, Greek words) ----
class Vocabulary(dict):
    def __missing__(self, k):
        self[k] = len(self)
        return self[k]


def model(pairs, rounds=6):
    """IBM model 1. pairs: [(sources, targets)] of ids; returns {(source, target): p(target | source)}. Source 0 is "nothing"."""
    ns = 1 + max(max(s, default=0) for s, _ in pairs)
    nt = 1 + max(max(t, default=0) for _, t in pairs)
    S, T, J, j = [], [], [], 0
    for s, t in pairs:
        if not s or not t or len(s) > 90 or len(t) > 90:
            continue
        s = np.array([0, *s])
        S.append(np.tile(s, len(t))), T.append(np.repeat(t, len(s))), J.append(np.repeat(np.arange(j, j + len(t)), len(s)))
        j += len(t)
    S, T, J = (np.concatenate(x) for x in (S, T, J))
    key, pos = np.unique(S.astype(np.int64) * nt + T, return_inverse=True)
    src = key // nt
    p = np.ones(len(key)) / nt
    for _ in range(rounds):
        w = p[pos]
        w /= np.bincount(J, w, j)[J]
        c = np.bincount(pos, w, len(key)) + 1e-3 * (src > 0)
        p = c / np.bincount(src, c, ns)[src]
    return {(int(k // nt), int(k % nt)): float(v) for k, v in zip(key, p) if v > 1e-4}


def both(pairs):
    """How well two words fit: the geometric mean of both directions."""
    a, b = model(pairs), model([(t, s) for s, t in pairs])
    return {(s, t): (v * b.get((t, s), 0)) ** 0.5 for (s, t), v in a.items() if s and b.get((t, s))}


form, stem, eng, heb = (Vocabulary({'': 0}) for _ in range(4))
index = load('public/bible-index.json')
slug = lambda b: b.lower().replace(' ', '-')
texts, verses, onHebrew, onEnglish = {}, [], [[], []], [[], []]
for b in index:
    f = f"src/data/septuagint/{slug(b['book'])}.json"
    if not os.path.exists(f):
        continue
    aligned, lex = load(f"src/data/aligned/{slug(b['book'])}.json")['verses'], load(f"public/lex/{slug(b['book'])}.json")
    for ref, text in load(f).items():
        g = [greek(w) for w in text.split()]
        G = [[form[w] for w in g], [stem[gstem(w)] for w in g]]
        v = aligned.get(ref)
        if not v:
            continue
        H = [heb[re.sub(r'(?<=\d)[A-Z]$', '', lex['k'][i][0])] if i >= 0 else 0 for i in lex['t'].get(ref, [])]
        E = [eng[estem(w[0])] for w in v['en']]
        texts[b['book'], ref] = text.split()
        verses.append((b['book'], ref, g, G, H, E, v))
        for k in (0, 1):
            keep = [x for x in G[k] if x]
            onHebrew[k].append(([x for x in H if x], keep))
            onEnglish[k].append(([x for x in E if x], keep))
rows = lambda name: (l.rstrip('\n').split('\t') for l in open(os.path.join(SWETE, name), encoding='utf-8') if '\t' in l)
words = {int(n): w for n, w in rows('01-Swete_word_with_punctuations.csv')}
starts = [(int(n), ref) for n, ref in rows('00-Swete_versification.csv')]
swete = {}
for i, (n, ref) in enumerate(starts):
    end = starts[i + 1][0] if i + 1 < len(starts) else max(words) + 1
    swete[ref.upper().replace('.', ' ')] = [greek(words[k]) for k in range(n, end) if k in words]
CODES = {'EZK': 'EZE', 'JOL': 'JOE', 'NAM': 'NAH', 'LJE': 'EPJ', 'ESG': 'EST', 'DAG': 'DAN', 'SNG': 'SOL'}
for line in open(os.path.join(BRENTON, 'data/output/verses.tsv'), encoding='utf-8'):
    ref, text = line.rstrip('\n').split('\t')
    g = swete.get(CODES.get(ref[:3], ref[:3]) + ref[3:])
    if not g or not 0.5 < len(text.split()) / (len(g) + 1) < 2.5:
        continue
    E = [x for x in (eng[estem(w)] for w in re.split(r'[\s—-]+', text)) if x]
    for k, voc, st in ((0, form, lambda w: w), (1, stem, gstem)):
        onEnglish[k].append((E, [x for x in (voc[st(w)] for w in g) if x]))
FH, SH, FE, SE = both(onHebrew[0]), both(onHebrew[1]), both(onEnglish[0]), both(onEnglish[1])
print(len(verses), 'verses;', [len(x) for x in (FH, SH, FE, SE)], 'word pairs')

ARTICLES = {greek(w) for w in 'ὁ ἡ τό τοῦ τῆς τῷ τῇ τόν τήν οἱ αἱ τά τῶν τοῖς ταῖς τούς τάς'.split()}
LOOSE = {greek(w) for w in 'δέ γάρ τε οὖν μέν ἄν δή καί'.split()}


def fits(table, stems, s, G, k):
    return max(table.get((s, G[0][k]), 0), 0.9 * stems.get((s, G[1][k]), 0))


LATIN = dict(zip('αβγδεζηθικλμνξοπρστυφχψω', 'a b g d e z e t i k l m n x o p r s t u p k ps o'.split()))
skeleton = lambda w: re.sub(r'(.)\1+', r'\1', re.sub('[aeiouyhw]', '', w.lower().replace('sh', 's').replace('ch', 'k').replace('c', 'k').replace('j', '').replace('ph', 'p').replace('th', 't').replace('f', 'p').replace('v', 'b').replace('q', 'k')))


def names(gr, en):
    """Names are often too rare to be learned: [(Greek word, English word)] that are written alike."""
    G = [(k, skeleton(''.join(LATIN.get(c, '') for c in greek(w)))) for k, w in enumerate(gr) if w[:1].isupper()]
    E = [(i, skeleton(re.sub('[^A-Za-z]', '', re.sub("[’']s.*", '', w)))) for i, w in enumerate(en) if w[:1].isupper()]
    return [(k, i) for k, a in G for i, b in E if len(a) > 1 and len(b) > 1 and a[0] == b[0] and (a == b or min(len(a), len(b)) > 2 and (a.startswith(b) or b.startswith(a)))]


def walk(fit, spread=0.02):
    """Posterior p(state | word) of the words over the states 0…n-1 and "nothing" (n), for the fit of every word (rows) with every state."""
    J, n = fit.shape
    d = np.arange(n)[None, :] - np.arange(n)[:, None]
    step = np.where(d >= 0, 0.5 ** np.abs(d - 1), 0.6 * 0.5 ** (-d)) + spread
    step = 0.85 * step / step.sum(1, keepdims=True)
    # "Nothing" remembers the place: state n + i is "nothing after i".
    A = np.zeros((2 * n, 2 * n))
    A[:n, :n] = A[n:, :n] = step
    A[:n, n:] = A[n:, n:] = 0.15 * np.eye(n)
    emit = np.concatenate([fit + 1e-5, np.full((J, n), 0.02)], 1)
    a, b = np.zeros((J, 2 * n)), np.ones((J, 2 * n))
    start = np.concatenate([0.6 ** np.arange(n) + spread, np.r_[0.3, np.zeros(n - 1)]])
    for j in range(J):
        a[j] = (start if j == 0 else a[j - 1] @ A) * emit[j]
        a[j] /= a[j].sum()
    for j in range(J - 2, -1, -1):
        b[j] = A @ (emit[j + 1] * b[j + 1])
        b[j] /= b[j].sum()
    p = a * b
    return (p / p.sum(1, keepdims=True))[:, :n]


# ---- 1. The books of the Hebrew Bible ----
os.makedirs('src/data/septuagint-links', exist_ok=True)
out, linked, total = defaultdict(dict), 0, 0
for book, ref, g, G, H, E, v in verses:
    n = len(v['src'])
    groups = [t[1] for t in v['src']]
    english = defaultdict(list)
    for t, e in zip(v['en'], E):
        if t[2] >= 0 and e:
            english[t[2]].append(e)
    if not n or not g:
        continue
    if len(H) != n:
        H = [0] * n
    fit = np.zeros((len(g), n))
    for i in range(n):
        for k in range(len(g)):
            h = fits(FH, SH, H[i], G, k) if H[i] else 0
            e = max((fits(FE, SE, x, G, k) for x in english[groups[i]]), default=0) if groups[i] >= 0 else 0
            fit[k, i] = 0.6 * h + 0.4 * e
    for k, i in names(texts[book, ref], [t[0] for t in v['en']]):
        for x in range(n):
            if groups[x] == v['en'][i][2] >= 0:
                fit[k, x] = max(fit[k, x], 0.5)
    p = walk(fit)
    row = []
    for k, w in enumerate(g):
        score = defaultdict(float)
        for i in range(n):
            score[groups[i]] += p[k, i]
        best = max(score, key=score.get)
        strong = max((fit[k, i] for i in range(n) if groups[i] == best), default=0)
        row.append(best if best >= 0 and w and (score[best] > 0.5 and strong > 0.03 or score[best] > 0.9 and strong > 0.008) else -1)
    # An article goes with the word it stands before.
    for k in range(len(g) - 1, -1, -1):
        if g[k] in ARTICLES:
            near = next((x for x in range(k + 1, min(k + 4, len(g))) if g[x] not in ARTICLES | LOOSE), None)
            row[k] = row[near] if near else -1
    linked += sum(x >= 0 for x in row)
    total += len(row)
    out[book][ref] = row
for book, rows_ in out.items():
    json.dump(rows_, open(f'src/data/septuagint-links/{slug(book)}.json', 'w'), separators=(',', ':'))
print(f'Books of the Hebrew Bible: {linked} of {total} Greek words linked')

# ---- 2. The books that are only in the Septuagint ----
linked = total = 0
for b in load('public/septuagint-index.json'):
    path = f"src/data/aligned/{slug(b['book'])}.json"
    data = load(path)
    for v in data['verses'].values():
        g = [greek(t[0]) for t in v['src']]
        G = [[form.get(w, -1) for w in g], [stem.get(gstem(w), -1) for w in g]]
        E = [eng.get(estem(t[0]), -1) for t in v['en']]
        group = {}
        if g and E:
            fit = np.array([[fits(FE, SE, e, G, k) for e in E] for k in range(len(g))])
            for k, i in names([t[0] for t in v['src']], [t[0] for t in v['en']]):
                fit[k, i] = max(fit[k, i], 0.5)
            p = (walk(fit) * walk(fit.T).T) ** 0.5
            pairs = [(k, i) for k in range(len(g)) for i in range(len(E)) if g[k] and g[k] not in ARTICLES and (p[k, i] > 0.35 and fit[k, i] > 0.03)]
            home = {}
            for k, i in sorted(pairs, key=lambda x: -p[x]):
                a, c = home.get(('g', k)), home.get(('e', i))
                if a is None and c is None:
                    home['g', k] = home['e', i] = [('g', k), ('e', i)]
                elif a is None or c is None:
                    x = a or c
                    new = ('g', k) if a is None else ('e', i)
                    if len(x) < 5:
                        x.append(new)
                        home[new] = x
            seen = {}
            for key in sorted(home, key=lambda x: (x[0] != 'g', x[1])):
                group[key] = seen.setdefault(id(home[key]), len(seen))
        en = [group.get(('e', i), -1) for i in range(len(E))]
        # Small English words go with the next linked word ("the house", "of men"), as in the hand-made alignments.
        SMALL = {'the', 'a', 'an', 'of'}
        for i in range(len(en) - 2, -1, -1):
            if en[i] < 0 and v['en'][i][0].lower() in SMALL and v['en'][i][1]:
                en[i] = en[i + 1]
        gr = [group.get(('g', k), -1) for k in range(len(g))]
        for k in range(len(g) - 1, -1, -1):
            if g[k] in ARTICLES:
                near = next((x for x in range(k + 1, min(k + 4, len(g))) if g[x] not in ARTICLES | LOOSE), None)
                gr[k] = gr[near] if near else -1
        for t, x in zip(v['en'], en):
            t[2] = x
        v['src'] = [[t[0], x, 1] for t, x in zip(v['src'], gr)]
        linked += sum(x >= 0 for x in gr)
        total += len(gr)
    json.dump(data, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(f'Books only in the Septuagint: {linked} of {total} Greek words linked')
