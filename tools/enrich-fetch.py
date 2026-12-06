#!/usr/bin/env python3
"""Fetch MusicBrainz recording candidates for every song header.

Usage: python3 tools/enrich-fetch.py <songs dir> <cache dir> [--loose | --hints <table.tsv>]
Reads only the header (above ---). One request per second, results cached
as <cache dir>/<id>.json so a rerun continues where it stopped.
"""
import json, os, sys, time, glob, re, urllib.parse, urllib.request

UA = 'mneme-metadata-script/0.1 (lyrics prompter tooling)'
API = 'https://musicbrainz.org/ws/2/recording?fmt=json&limit=100&query='


def header(path):
    head = open(path, encoding='utf8').read().split('\n---\n')[0]
    out = {}
    for line in head.split('\n'):
        if ':' in line:
            k, v = line.split(':', 1)
            out[k.strip().lower()] = v.strip()
    return out


def clean_title(title):
    """Search form of a title: no trailing quote, no ' - Artist', no (ft. X)."""
    t = title.strip().strip("'’\"")
    hint = None
    m = re.match(r'^(.*?)\s+-\s+(.+)$', t)
    if m:
        t, hint = m.group(1), m.group(2)
    t = re.sub(r'\s*\((ft|feat)\.?[^)]*\)', '', t, flags=re.I)
    t = re.sub(r'\.\.\.$', '', t).strip()
    return t, hint


def lucene(s):
    return re.sub(r'([+\-&|!(){}\[\]^"~*?:\\/])', r'\\\1', s)


def get(query):
    req = urllib.request.Request(API + urllib.parse.quote(query), headers={'User-Agent': UA})
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except Exception as e:
            time.sleep(3 + attempt * 3)
    return {'recordings': []}


def slim(data):
    out = []
    for r in data.get('recordings', []):
        rels = []
        for x in r.get('releases', []) or []:
            g = x.get('release-group', {}) or {}
            rels.append({'date': x.get('date'), 'status': x.get('status'), 'country': x.get('country'),
                         'rg': g.get('id'), 'type': g.get('primary-type'), 'sec': g.get('secondary-types', [])})
        out.append({'id': r['id'], 'score': r.get('score'), 'title': r.get('title'), 'length': r.get('length'),
                    'date': r.get('first-release-date'), 'dis': r.get('disambiguation', ''),
                    'artists': [a.get('name') for a in r.get('artist-credit', [])],
                    'artist_names': [a.get('artist', {}).get('name') for a in r.get('artist-credit', [])],
                    'releases': rels})
    return out


def main(src, cache):
    os.makedirs(cache, exist_ok=True)
    for path in sorted(glob.glob(os.path.join(src, '*.txt'))):
        sid = os.path.basename(path)[:-4]
        dest = os.path.join(cache, sid + '.json')
        if os.path.exists(dest):
            continue
        h = header(path)
        title, hint = clean_title(h.get('title', sid))
        artist = h.get('artist') or hint
        result = {'id': sid, 'title': title, 'artist': h.get('artist', ''), 'hint': hint or '', 'lang': h.get('lang', ''), 'with_artist': [], 'title_only': []}
        if artist:
            result['with_artist'] = slim(get('recording:"%s" AND artist:"%s"' % (lucene(title), lucene(artist))))
            time.sleep(1.1)
        if not result['with_artist']:
            result['title_only'] = slim(get('recording:"%s"' % lucene(title)))
            time.sleep(1.1)
        json.dump(result, open(dest, 'w', encoding='utf8'), ensure_ascii=False)
        print(sid, len(result['with_artist']), len(result['title_only']), flush=True)


ALIASES = {'lgt': 'Locomotiv GT', 'edda': 'Edda Művek', 'charlie': 'Horváth Charlie', 'p-mobil': 'P. Mobil', 'kft': 'KFT'}


def loose(cache):
    """Second pass for songs with a known artist: unquoted words, artist aliases."""
    for dest in sorted(glob.glob(os.path.join(cache, '*.json'))):
        entry = json.load(open(dest, encoding='utf8'))
        artist = entry['artist'] or entry['hint']
        if not artist or 'loose' in entry:
            continue
        words = ' AND '.join(lucene(w) for w in re.findall(r'\w+', entry['title']) if len(w) > 1)
        name = ALIASES.get(artist.lower(), artist)
        entry['loose'] = slim(get('recording:(%s) AND (artist:"%s" OR artist:"%s")' % (words, lucene(artist), lucene(name)))) if words else []
        time.sleep(1.1)
        json.dump(entry, open(dest, 'w', encoding='utf8'), ensure_ascii=False)
        print(entry['id'], 'loose', len(entry['loose']), flush=True)


def hinted(cache, hints):
    """Third pass: a hand-made table (id, title, artist, confidence) for songs the sheets do not identify."""
    rows = [l.rstrip('\n').split('\t') for l in open(hints, encoding='utf8')][1:]
    for sid, title, artist, confidence in rows:
        dest = os.path.join(cache, sid + '.json')
        entry = json.load(open(dest, encoding='utf8')) if os.path.exists(dest) else {'id': sid, 'lang': ''}
        if entry.get('hint_title') == title and entry.get('hint_artist') == artist:
            continue
        strict = slim(get('recording:"%s" AND artist:"%s"' % (lucene(title), lucene(artist))))
        time.sleep(1.1)
        words = ' AND '.join(lucene(w) for w in re.findall(r'\w+', title) if len(w) > 1)
        wide = slim(get('recording:(%s) AND artist:"%s"' % (words, lucene(artist)))) if not strict and words else []
        if wide or not strict:
            time.sleep(1.1)
        entry.update({'title': title, 'artist': artist, 'hint': '', 'hint_title': title, 'hint_artist': artist,
                      'hint_confidence': confidence, 'with_artist': strict, 'loose': wide, 'title_only': []})
        json.dump(entry, open(dest, 'w', encoding='utf8'), ensure_ascii=False)
        print(sid, 'hint', len(strict), len(wide), flush=True)


if __name__ == '__main__':
    if len(sys.argv) > 4 and sys.argv[3] == '--hints':
        hinted(sys.argv[2], sys.argv[4])
    elif len(sys.argv) > 3 and sys.argv[3] == '--loose':
        loose(sys.argv[2])
    else:
        main(sys.argv[1], sys.argv[2])
