#!/usr/bin/env python3
"""Second source for cover pictures (and real lengths): the iTunes Search API.
For songs that have an artist but no cover line. A result counts only when its
title and artist both match the header. The lyrics (everything from the ---
line on) are never touched; the script checks this by hash before writing.

Usage: python3 tools/covers-itunes.py <songs dir> [--write] [--country=hu]
Without --write it only prints what it would do. A header line
`meta: no catalogue match` keeps a song out (for a wrong match found before). About 3 s per song (rate limit).
"""
import glob, hashlib, json, os, re, sys, time, unicodedata, urllib.parse, urllib.request

UA = 'mneme-metadata-script/0.1 (lyrics prompter tooling)'
ESTIMATED = 'meta: duration estimated, check'
ALIASES = {'lgt': 'locomotivgt', 'edda': 'eddamuvek', 'charlie': 'horvathcharlie'}
BAD = re.compile(r'live|karaoke|instrumental|remix|koncert|tribute|cover|made famous', re.I)


def fold(s):
    s = unicodedata.normalize('NFD', (s or '').lower())
    return re.sub(r'[^a-z0-9]', '', ''.join(c for c in s if not unicodedata.combining(c)))


def same_artist(wanted, found):
    w, f = fold(wanted), fold(found)
    w2 = ALIASES.get(w, w)
    return bool(f) and (w in f or f in w or w2 in f or f in w2)


def same_title(wanted, found):
    w, f = fold(wanted), fold(re.sub(r'\s*[\(\[].*$', '', found))
    return w == f or (len(w) >= 8 and (f.startswith(w) or w.startswith(f)) and len(f) >= 8)


def search(term, country):
    url = 'https://itunes.apple.com/search?' + urllib.parse.urlencode({'term': term, 'entity': 'song', 'limit': 25, 'country': country})
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=20) as res:
                return json.load(res).get('results', [])
        except Exception as error:
            time.sleep(10 * (attempt + 1))
    return []


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    write = '--write' in sys.argv
    country = next((a.split('=')[1] for a in sys.argv if a.startswith('--country=')), 'hu')
    done = 0
    for path in sorted(glob.glob(os.path.join(args[0], '*.txt'))):
        text = open(path, encoding='utf-8').read()
        if '\n---\n' not in text:
            continue
        head, body = text.split('\n---\n', 1)
        lines = head.split('\n')
        get = lambda key: next((l.split(':', 1)[1].strip() for l in lines if l.lower().startswith(key + ':')), '')
        title, artist = get('title'), get('artist')
        if not artist or get('cover') or 'meta: no catalogue match' in lines:
            continue
        name = os.path.basename(path)[:-4]
        results = search(artist + ' ' + title, country)
        time.sleep(3.2)
        hits = [r for r in results if same_title(title, r.get('trackName', '')) and same_artist(artist, r.get('artistName', ''))]
        hits = [r for r in hits if not BAD.search(r.get('trackName', '') + ' ' + r.get('collectionName', ''))] or hits
        if not hits:
            print('%-40s none (%d results)' % (name, len(results)))
            continue
        hit = hits[0]
        cover = re.sub(r'/\d+x\d+bb\.(jpg|png)$', r'/250x250bb.\1', hit.get('artworkUrl100', ''))
        seconds = int(round(hit.get('trackTimeMillis', 0) / 1000))
        out = list(lines)
        note = []
        if cover.startswith('https://'):
            out.append('cover: ' + cover)
            note.append('cover')
        if ESTIMATED in out and seconds >= 60:
            out = [('duration: %d:%02d' % (seconds // 60, seconds % 60)) if l.lower().startswith('duration:') else l for l in out if l != ESTIMATED]
            note.append('duration %d:%02d' % (seconds // 60, seconds % 60))
        print('%-40s %s  <- %s | %s' % (name, ', '.join(note), hit.get('trackName'), hit.get('artistName')))
        if write and note:
            new = '\n'.join(out) + '\n---\n' + body
            assert hashlib.sha256(new.split('\n---\n', 1)[1].encode()).hexdigest() == hashlib.sha256(body.encode()).hexdigest()
            open(path, 'w', encoding='utf-8').write(new)
            done += 1
    print('%d files %s' % (done, 'written' if write else 'would change (run with --write)'))


main()
