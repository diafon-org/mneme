#!/usr/bin/env python3
"""
Converts old lyric sheets (plain text exported from .doc/.docx/.rtf) to the
Mneme song format described in PLAN.md.

    python3 tools/legacy-convert.py <input dir with .txt> <output dir>

Mechanical and conservative: it drops chord lines, turns "Refr:", "Solo:" and
similar marks into sections, names repeated stanzas as the chorus and writes
later repeats as a bare header. Anything it does not understand stays in the
song as text, so nothing the singer had is lost. It never invents a duration.
The report (report.tsv in the output dir) lists what needs a human look.
"""
import difflib
import os
import re
import sys
import unicodedata

BREAKS = re.compile(r'[\n\r  \x0b\x0c]')

NOTE = r'[A-H](?:isz|esz|sz|is|es|#|b|♯|♭)?'
CHORD = re.compile(
    r'^\(?' + NOTE + r'(?:maj|min|mi|m|M|dim|aug|sus|add|o|\+|°)?\d{0,2}(?:(?:sus|add|maj|b|#|\+|-)\d{1,2})*'
    r'(?:/' + NOTE + r')?\)?$'
)
CHORD_FILLER = re.compile(r'^(?:[-–—/|\\.,:;()x×*]+|N\.?C\.?|\d+x|x\d+|\(\d+x\))$', re.I)

# label -> (kind, Hungarian name, English name)
LABELS = {
    'refr': ('chorus', 'Refrén', 'Chorus'), 'ref': ('chorus', 'Refrén', 'Chorus'), 'refrén': ('chorus', 'Refrén', 'Chorus'),
    'refren': ('chorus', 'Refrén', 'Chorus'), 'refrein': ('chorus', 'Refrén', 'Chorus'), 'refrain': ('chorus', 'Refrén', 'Chorus'),
    'chorus': ('chorus', 'Refrén', 'Chorus'), 'r': ('chorus', 'Refrén', 'Chorus'),
    'verse': ('verse', 'Versszak', 'Verse'), 'vers': ('verse', 'Versszak', 'Verse'), 'versszak': ('verse', 'Versszak', 'Verse'),
    'bridge': ('part', 'Híd', 'Bridge'), 'híd': ('part', 'Híd', 'Bridge'), 'hid': ('part', 'Híd', 'Bridge'),
    'pre-chorus': ('part', 'Előrefrén', 'Pre-Chorus'), 'prechorus': ('part', 'Előrefrén', 'Pre-Chorus'),
    'intro': ('inst', 'Intro', 'Intro'), 'outro': ('inst', 'Outro', 'Outro'),
    'wamp': ('inst', 'Wamp', 'Wamp'), 'vamp': ('inst', 'Wamp', 'Wamp'),
    'solo': ('inst', 'Szóló', 'Solo'), 'szóló': ('inst', 'Szóló', 'Solo'), 'szolo': ('inst', 'Szóló', 'Solo'),
    'instr': ('inst', 'Instrumentális', 'Instrumental'), 'instrumental': ('inst', 'Instrumentális', 'Instrumental'),
    'szinti': ('inst', 'Szinti', 'Synth'), 'közjáték': ('inst', 'Közjáték', 'Interlude'), 'interlude': ('inst', 'Közjáték', 'Interlude'),
}
LABEL_LINE = re.compile(r'^\[?\s*([A-Za-zÁÉÍÓÖŐÚÜŰáéíóöőúüű-]{1,13})\.?\s*(\d{0,2})\.?\s*\]?\s*(?:[:.]\s*(.*))?$')
REPEAT = re.compile(r'^[\[(]?\s*(?:(\d)\s*[xX×]|[xX×]\s*(\d))\s*[\])]?$')
ELLIPSIS = re.compile(r'(?:…|\.{2,})\s*$')


def fold(text):
    text = unicodedata.normalize('NFD', text.lower())
    text = ''.join(ch for ch in text if not unicodedata.combining(ch))
    return re.sub(r'[^a-z0-9]+', ' ', text).strip()


def clean_line(line):
    line = line.replace(' ', ' ').replace('\t', ' ').replace('﻿', '').replace('­', '')
    line = re.sub(r'^\s*[•·▪]\s*', '', line)
    return re.sub(r' {2,}', ' ', line).strip()


def is_chord_line(raw):
    tokens = raw.replace(' ', ' ').split()
    chords = 0
    for token in tokens:
        if CHORD.match(token):
            chords += 1
        elif not CHORD_FILLER.match(token):
            return False
    if chords == 0:
        return False
    # "A" or "E" alone could be a word, but as a whole line it is a chord in these sheets.
    return True


def title_from_filename(name):
    name = unicodedata.normalize('NFC', name)
    name = re.sub(r'\.txt$', '', name)
    name = re.sub(r'\(\d+\)', '', name)
    for _ in range(3):
        name = re.sub(r'\.(docx?|rtf|txt)$', '', name.strip(), flags=re.I)
        name = re.sub(r'\s*[–-]?\s*m[aá]solat[a]?$', '', name.strip(), flags=re.I)
    number = re.match(r'^\s*(\d{1,3})\s*\.\s*(?=\D)', name)
    name = name[number.end():] if number else name
    good = bool(re.search(r'\s(j[oó])$', name.strip(), flags=re.I))
    name = re.sub(r'\s(j[oó])$', '', name.strip(), flags=re.I)
    name = re.sub(r'[\s_-]*sz[oö]veg$', '', name, flags=re.I)
    name = name.replace('_', "'").strip(' .-"“”„')
    artist = None
    parts = re.split(r'\s+[-–]\s+|(?<=\w)-(?=[A-Z])', name, maxsplit=1)
    if len(parts) == 2 and all(len(p.strip()) > 1 for p in parts):
        artist, name = parts[0].strip(), parts[1].strip()
    if name.isupper() or name.islower():
        name = name[:1].upper() + name[1:].lower()
    return name, artist, good


def detect_lang(lines):
    text = ' '.join(lines).lower()
    letters = sum(ch.isalpha() for ch in text) or 1
    accents = sum(ch in 'áéíóöőúüű' for ch in text)
    if accents / letters > 0.02:
        return 'hu'
    words = set(re.findall(r"[a-z']+", text))
    english = len(words & {'the', 'and', 'you', 'my', 'me', 'is', 'of', 'to', 'in', 'love', "i'm", "don't", 'it', 'your'})
    hungarian = len(words & {'az', 'egy', 'nem', 'hogy', 'meg', 'csak', 'vagy', 'mint', 'ha', 'te', 'en'})
    return 'en' if english >= 4 and english > hungarian else 'hu'


class Block:
    def __init__(self):
        self.kind = None      # 'chorus' | 'verse' | 'part' | 'inst' | None (plain stanza)
        self.label = None     # (hu, en) names when a label line gave one
        self.number = ''
        self.repeat = 1
        self.lines = []
        self.reference = None  # index of the block this one repeats
        self.name = None


def convert(text, filename):
    notes = []
    raw_lines = BREAKS.split(text)
    title, artist, good = title_from_filename(filename)

    # Title line inside the document: "Title/Artist", or the file's title repeated.
    first = next((i for i, l in enumerate(raw_lines) if clean_line(l)), None)
    if first is not None:
        head = clean_line(raw_lines[first])
        slash = re.match(r'^(.{2,60}?)\s*/\s*([^/]{2,40})$', head)
        similar = difflib.SequenceMatcher(None, fold(head), fold(title)).ratio()
        nxt = clean_line(raw_lines[first + 1]) if first + 1 < len(raw_lines) else ''
        if slash and not is_chord_line(head) and fold(slash.group(1))[:6] == fold(title)[:6]:
            title, artist = slash.group(1).strip(), slash.group(2).strip()
            raw_lines[first] = ''
        elif similar > 0.8 and (nxt == '' or is_chord_line(nxt)):
            if len(head) >= len(title) and not head.isupper():
                title = head
            raw_lines[first] = ''
        elif ' - ' in head and fold(head.split(' - ', 1)[1])[:8] == fold(title)[:8] and nxt == '':
            artist = artist or head.split(' - ', 1)[0].strip()
            raw_lines[first] = ''

    # Pass 1: drop chords, split into blocks at blank lines and at label lines.
    blocks = []
    current = None
    dropped_chords = 0

    def start(kind=None, label=None, number=''):
        nonlocal current
        current = Block()
        current.kind, current.label, current.number = kind, label, number
        blocks.append(current)
        return current

    # Some sheets have an empty paragraph after every line and two or more between stanzas.
    # There a single blank line is not a stanza break.
    runs = []
    blanks = 0
    for raw in raw_lines:
        if raw.strip() == '':
            blanks += 1
        else:
            if not is_chord_line(raw):
                runs.append(blanks)
            blanks = 0
    inner = runs[1:]
    double_spaced = len(inner) >= 8 and sum(1 for r in inner if r >= 1) / len(inner) > 0.85
    if double_spaced:
        notes.append('double spaced')
    need = 2 if double_spaced else 1

    blanks = 0
    for raw in raw_lines:
        if raw.strip() == '':
            blanks += 1
            if blanks >= need:
                current = None
            continue
        blanks = 0
        if is_chord_line(raw):
            dropped_chords += 1
            continue
        line = clean_line(raw)
        if line == '':
            continue
        repeat = REPEAT.match(line)
        if repeat:
            count = int(repeat.group(1) or repeat.group(2))
            target = current or (blocks[-1] if blocks else None)
            if target and 1 < count <= 9:
                target.repeat = count
                continue
        label = LABEL_LINE.match(line)
        known = LABELS.get(label.group(1).lower()) if label else None
        bracketed = line.startswith('[')
        if known and (bracketed or label.group(3) is not None or len(line) <= 14):
            kind, hu, en = known
            rest = (label.group(3) or '').strip()
            rest_repeat = REPEAT.match(rest) if rest else None
            block = start(kind, (hu, en), label.group(2) or '')
            if rest_repeat:
                block.repeat = int(rest_repeat.group(1) or rest_repeat.group(2))
            elif rest and kind != 'inst' and not is_chord_line(rest):
                block.lines.append(rest)
            elif rest and kind == 'inst' and not is_chord_line(rest) and len(rest.split()) > 3:
                # A sentence after "Solo:" is more likely a remark worth keeping than chords.
                block.lines.append(rest)
            if kind == 'inst' and not block.lines:
                current = None
            continue
        if current is None:
            start()
        current.lines.append(line)

    blocks = [b for b in blocks if b.lines or b.kind]
    if not any(b.lines for b in blocks):
        return None, ['no lyric lines found']
    bullets = sum(1 for raw in raw_lines if re.match(r'^\s*[•·▪]', raw))
    numbered = sum(1 for raw in raw_lines if re.match(r'^\s*\d{1,2}\s*[.)]\s+\S', raw))
    if bullets >= 5 or numbered >= 8 or re.search(r'(?<![(\d])20\d\d|m[uű]sor|lista', filename, re.I):
        return None, ['looks like a set list, not a song']

    lang = detect_lang([l for b in blocks for l in b.lines])
    pick = (lambda names: names[0]) if lang == 'hu' else (lambda names: names[1])

    # Pass 2: "First words of a stanza…" on its own refers back to that stanza.
    keys = [fold(' '.join(b.lines)) for b in blocks]
    for i, block in enumerate(blocks):
        if len(block.lines) == 1 and ELLIPSIS.search(block.lines[0]) and block.kind in (None, 'chorus', 'verse', 'part'):
            stem = fold(ELLIPSIS.sub('', block.lines[0]))
            if len(stem) >= 6:
                for j in range(i - 1, -1, -1):
                    if blocks[j].reference is None and len(blocks[j].lines) > 1 and keys[j].startswith(stem):
                        block.reference = j
                        break
                if block.reference is None:
                    notes.append('unresolved reference')
        elif block.lines and block.kind != 'inst':
            for j in range(i):
                if blocks[j].reference is None and blocks[j].lines and keys[j] == keys[i] and len(keys[i]) > 12:
                    block.reference = j
                    break

    # A labelled chorus mark with no text ("Refr:") repeats the latest chorus.
    last_chorus = None
    for i, block in enumerate(blocks):
        if block.kind == 'chorus':
            if block.lines:
                if block.reference is None:
                    last_chorus = i
            elif last_chorus is not None:
                block.reference = last_chorus
            else:
                notes.append('chorus mark before any chorus text')

    # Pass 3: names. Stanzas that come back unchanged are the chorus, unless the sheet says otherwise.
    counts = {}
    for block in blocks:
        if block.reference is not None:
            counts[block.reference] = counts.get(block.reference, 0) + 1
    labelled_chorus = any(b.kind == 'chorus' and b.lines for b in blocks)
    repeated = sorted((j for j in counts if blocks[j].kind is None), key=lambda j: (-counts[j], j))
    used = {}

    def unique(base):
        used[base] = used.get(base, 0) + 1
        return base

    verse = 0
    extra_chorus = 0
    for i, block in enumerate(blocks):
        if block.reference is not None:
            continue
        if block.kind in ('chorus', 'part', 'inst'):
            base = pick(block.label)
            block.name = base + (' ' + block.number if block.number else '')
        elif block.kind == 'verse':
            verse = int(block.number) if block.number else verse + 1
            block.name = pick(block.label) + ' ' + str(verse)
        elif i in repeated and not labelled_chorus and i == repeated[0]:
            block.name = pick(('Refrén', 'Chorus'))
        elif i in repeated:
            extra_chorus += 1
            block.name = pick(('Refrén', 'Chorus')) + ' ' + str(extra_chorus + 1)
        else:
            verse += 1
            block.name = pick(('Versszak', 'Verse')) + ' ' + str(verse)
        unique(block.name)

    # The same name on two different written-out blocks would make a later bare header
    # reuse the wrong one, so later ones get a letter. Instrumental marks may repeat.
    seen = {}
    for block in blocks:
        if block.reference is not None or not block.lines:
            continue
        n = seen.get(block.name, 0)
        seen[block.name] = n + 1
        if n:
            block.name = block.name + ' ' + 'bcdefgh'[min(n - 1, 6)]

    # Pass 4: write.
    title = title.strip(' "“”„') or 'Untitled'
    out = ['title: ' + title]
    if artist:
        out.append('artist: ' + artist)
    out.append('lang: ' + lang)
    out.append('source: ' + unicodedata.normalize('NFC', re.sub(r'\.txt$', '', filename)))
    out.append('---')
    for block in blocks:
        name = blocks[block.reference].name if block.reference is not None else block.name
        header = '[' + name.replace('[', '(').replace(']', ')') + ']'
        if block.repeat > 1:
            header += ' x' + str(block.repeat)
        out.append(header)
        if block.reference is None:
            for line in block.lines:
                if line[0] in '[{':
                    line = '(' + line[1:].replace(']', ')').replace('}', ')')
                out.append(line)
        out.append('')

    lyric_blocks = [b for b in blocks if b.lines and b.reference is None]
    if len(lyric_blocks) == 1 and len(lyric_blocks[0].lines) > 12:
        notes.append('one long block, no stanza breaks')
    if max((len(l) for b in blocks for l in b.lines), default=0) > 110:
        notes.append('very long line')
    if dropped_chords:
        notes.append('chords removed: ' + str(dropped_chords))
    if good:
        notes.append('marked good in file name')
    stats = {
        'title': title, 'artist': artist or '', 'lang': lang,
        'sections': len(blocks), 'lines': sum(len(b.lines) for b in lyric_blocks),
        'reused': sum(1 for b in blocks if b.reference is not None), 'good': good,
        'key': fold(title), 'body': fold(' '.join(l for b in lyric_blocks for l in b.lines)),
    }
    return ('\n'.join(out).rstrip() + '\n', stats), notes


def slug(title):
    text = unicodedata.normalize('NFD', title.lower())
    text = ''.join(ch for ch in text if not unicodedata.combining(ch))
    return re.sub(r'[^a-z0-9]+', '-', text).strip('-') or 'song'


def main():
    source, target = sys.argv[1], sys.argv[2]
    os.makedirs(target, exist_ok=True)
    results = []
    report = []
    for folder, _, names in sorted(os.walk(source)):
        for name in sorted(names):
            if not name.endswith('.txt'):
                continue
            path = os.path.join(folder, name)
            text = open(path, encoding='utf-8', errors='replace').read()
            converted, notes = convert(text, name)
            rel = os.path.relpath(path, source)
            if converted is None:
                report.append(('SKIPPED', rel, '', '; '.join(notes)))
                continue
            results.append((rel, converted[0], converted[1], notes))

    # Several files for one song: keep one. Prefer the one marked good, then the longer one.
    by_key = {}
    for item in results:
        by_key.setdefault(item[2]['key'], []).append(item)
    written = 0
    for key in sorted(by_key):
        group = sorted(by_key[key], key=lambda it: (not it[2]['good'], -it[2]['lines'], it[0]))
        keep = [group[0]]
        for other in group[1:]:
            same = difflib.SequenceMatcher(None, other[2]['body'][:1500], keep[0][2]['body'][:1500]).ratio() > 0.6
            if same:
                report.append(('DUPLICATE', other[0], other[2]['title'], 'same song as ' + keep[0][0]))
            else:
                keep.append(other)
        for n, (rel, song, stats, notes) in enumerate(keep):
            name = slug(stats['title']) + ('-' + str(n + 1) if n else '') + '.txt'
            if n:
                notes = notes + ['same title as another, different text']
            open(os.path.join(target, name), 'w', encoding='utf-8').write(song)
            written += 1
            report.append(('OK', rel, stats['title'],
                           '%s; %d sections, %d lines, %d reused; %s' % (stats['lang'], stats['sections'], stats['lines'], stats['reused'], '; '.join(notes)), name))
    with open(os.path.join(target, 'report.tsv'), 'w', encoding='utf-8') as handle:
        for row in sorted(report):
            handle.write('\t'.join(row) + '\n')
    print('%d source files, %d songs written, %d duplicates, %d skipped' % (
        len(results) + sum(1 for r in report if r[0] == 'SKIPPED'), written,
        sum(1 for r in report if r[0] == 'DUPLICATE'), sum(1 for r in report if r[0] == 'SKIPPED')))


if __name__ == '__main__':
    main()
