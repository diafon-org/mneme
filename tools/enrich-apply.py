#!/usr/bin/env python3
"""Pick a MusicBrainz match per song from the cache of enrich-fetch.py and
add header fields. The lyrics (everything from the --- line on) are never
touched; the script checks this by hash before writing.

Usage: python3 tools/enrich-apply.py <songs dir> <cache dir> <report.tsv> [--write] [--covers] [--skip=id,id]
Without --write it only writes the report. --covers asks the Cover Art
Archive whether a front cover exists (one request per accepted song).
"""
import glob, hashlib, json, os, re, sys, time, unicodedata, urllib.request, collections

UA = 'mneme-metadata-script/0.1 (lyrics prompter tooling)'
ALIASES = {'lgt': 'locomotivgt', 'edda': 'eddamuvek', 'charlie': 'horvathcharlie', 'republic': 'republic'}


def fold(s):
    s = unicodedata.normalize('NFD', (s or '').lower())
    return re.sub(r'[^a-z0-9]', '', ''.join(c for c in s if not unicodedata.combining(c)))


def artist_ok(wanted, rec):
    w = fold(wanted)
    w2 = ALIASES.get(w, w)
    for name in rec['artists'] + rec['artist_names']:
        f = fold(name)
        if f and (w in f or f in w or w2 in f or f in w2):
            return True
    return False


def studio(rec):
    """Not a live take, karaoke or compilation-only recording."""
    if re.search(r'live|karaoke|instrumental|remix|demo|koncert', rec.get('dis') or '', re.I):
        return False
    return True


def year_of(rec):
    dates = [rec.get('date')] + [r.get('date') for r in rec['releases']]
    years = [int(d[:4]) for d in dates if d and re.match(r'\d{4}', d)]
    return min(years) if years else None


def choose(entry):
    """Returns (fields, confidence, note). Confidence: high, guess, none."""
    title = fold(entry['title'])
    wanted = entry['artist'] or entry['hint']
    pool = entry['with_artist'] + entry.get('loose', []) + entry['title_only']
    exact = [r for r in pool if fold(r['title']) == title]
    if wanted and not [r for r in exact if artist_ok(wanted, r)] and len(title) >= 8:
        # The sheets often shorten titles: with a known artist a longer title that starts the same is accepted.
        exact = [r for r in pool if fold(r['title']).startswith(title) or (len(fold(r['title'])) >= 8 and title.startswith(fold(r['title'])))]
    if not exact:
        return None, 'none', 'no recording with this title'

    hinted = bool(entry.get('hint_artist'))
    if wanted:
        mine = [r for r in exact if artist_ok(wanted, r)]
        if not mine:
            return None, 'none', 'title found, artist "%s" not among %d results' % (wanted, len(exact))
        confidence, note = 'high', 'artist from the sheet'
        name = None if entry['artist'] else collections.Counter(r['artist_names'][0] for r in mine).most_common(1)[0][0]
        if name:
            note = 'artist from the title suffix'
        if hinted:
            # Title and artist from the hand-made table (metadata-hints.tsv), confirmed by a recording.
            name = entry['hint_artist']
            sure = entry.get('hint_confidence') == 'sure'
            confidence, note = ('high' if sure else 'guess'), 'title and artist from the hints table' + ('' if sure else ', not certain which version the band plays')
    else:
        # No artist known: accept only a clear winner with a distinctive title.
        counts = collections.Counter(r['artist_names'][0] for r in exact if r['artist_names'])
        (name, top), rest = counts.most_common(1)[0], len(exact)
        share = top / rest
        distinctive = len(title) >= 10
        if name in ('Various Artists', '[unknown]', None):
            return None, 'none', 'only unattributed recordings'
        mine = [r for r in exact if r['artist_names'] and r['artist_names'][0] == name]
        second = counts.most_common(2)[1][1] if len(counts) > 1 else 0
        if (top >= 3 and share >= 0.5 and distinctive) or (top >= 5 and top >= 3 * second):
            confidence, note = 'guess', 'no artist on the sheet; %s has %d of %d recordings with this title' % (name, top, rest)
        else:
            return {'artist?': name}, 'none', 'ambiguous: %s has %d of %d' % (name, top, rest)

    good = [r for r in mine if studio(r)] or mine
    fields = {}
    if name:
        fields['artist'] = name
    # The canonical recording: the one on the most official non-live releases (the
    # studio original is reissued most), earliest first among equals.
    def weight(r):
        return len([x for x in r['releases'] if x.get('status') == 'Official' and 'Live' not in (x.get('sec') or [])])
    good.sort(key=lambda r: (-weight(r), year_of(r) or 9999, r['id']))
    best = good[0]
    if best.get('length'):
        seconds = int(round(best['length'] / 1000))
        if 120 <= seconds <= 600:
            fields['duration'] = '%d:%02d' % (seconds // 60, seconds % 60)
    if confidence == 'guess' and not hinted:
        # A guessed artist needs a properly released recording, and a Hungarian
        # song a Hungarian release; bootleg-only and foreign namesakes are dropped.
        if weight(best) < 2:
            return {'artist?': name}, 'none', 'ambiguous: %s has only live or unofficial recordings' % name
        if entry['lang'] == 'hu' and not any(x.get('country') == 'HU' for r in mine for x in r['releases']):
            return {'artist?': name}, 'none', 'ambiguous: %s has no Hungarian release' % name
    fields['mbid'] = best['id']
    groups = []
    for r in good[:1] + good:
        for rel in r['releases']:
            if rel.get('rg') and rel.get('status') == 'Official' and rel.get('type') in ('Album', 'Single', 'EP') and not rel.get('sec'):
                y = int(rel['date'][:4]) if rel.get('date') and re.match(r'\d{4}', rel['date']) else 9999
                groups.append((y, rel['rg']))
    first = [g for y, g in sorted(groups[:len([1 for rel in best['releases']])])][:2]
    rest_groups = [g for y, g in sorted(groups)]
    seen = []
    for g in first + rest_groups:
        if g not in seen:
            seen.append(g)
    fields['_groups'] = seen[:3]
    return fields, confidence, note


def has_cover(group):
    url = 'https://coverartarchive.org/release-group/%s/front-250' % group
    req = urllib.request.Request(url, method='HEAD', headers={'User-Agent': UA})

    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *a, **k):
            return None
    try:
        urllib.request.build_opener(NoRedirect).open(req, timeout=20)
        return url
    except urllib.error.HTTPError as e:
        return url if e.code in (302, 307) else None
    except Exception:
        return None


def main():
    src, cache, report = sys.argv[1:4]
    write, covers = '--write' in sys.argv, '--covers' in sys.argv
    # --skip=id,id: matches seen to be wrong in the report.
    skip = set(a[7:] for a in sys.argv if a.startswith('--skip=')) and set(','.join(a[7:] for a in sys.argv if a.startswith('--skip=')).split(','))
    rows, stats = [], collections.Counter()
    for path in sorted(glob.glob(os.path.join(src, '*.txt'))):
        sid = os.path.basename(path)[:-4]
        cpath = os.path.join(cache, sid + '.json')
        if not os.path.exists(cpath):
            continue
        entry = json.load(open(cpath, encoding='utf8'))
        fields, confidence, note = choose(entry)
        if skip and sid in skip:
            fields, confidence, note = None, 'none', 'skipped by hand: wrong match'
        stats[confidence] += 1
        fields = fields or {}
        groups = fields.pop('_groups', [])
        if confidence != 'none' and covers:
            for g in groups:
                url = has_cover(g)
                time.sleep(0.5)
                if url:
                    fields['cover'] = url
                    break
        rows.append([sid, entry['title'], confidence, fields.get('artist', fields.get('artist?', entry['artist'])), fields.get('duration', ''), 'yes' if 'cover' in fields else '', fields.get('mbid', ''), note])
        if confidence == 'none' or not write:
            continue
        raw = open(path, 'rb').read()
        at = raw.index(b'\n---\n')
        head, body = raw[:at].decode('utf8'), raw[at:]
        before = hashlib.sha256(body).hexdigest()
        lines = head.split('\n')
        value = lambda key: next((l.split(':', 1)[1].strip() for l in lines if l.lower().startswith(key + ':')), None)
        drop = set()
        # An estimated duration gives way to a real one.
        if 'duration' in fields and (value('meta') or '').startswith('duration estimated'):
            drop.update(['duration', 'meta'])
        # A sheet artist that is plainly someone else (or misspelt) gives way to the hinted one.
        old = value('artist')
        if entry.get('hint_artist') and old is not None and not artist_ok(old, {'artists': [entry['hint_artist']], 'artist_names': []}):
            drop.add('artist')
        lines = [l for l in lines if l.split(':', 1)[0].strip().lower() not in drop]
        present = {l.split(':', 1)[0].strip().lower() for l in lines if ':' in l}
        add = [k + ': ' + fields[k] for k in ('artist', 'duration', 'cover', 'mbid') if k in fields and k not in present]
        if confidence == 'guess' and add and 'meta' not in present:
            add.append('meta: guessed from MusicBrainz, check')
        if not add:
            continue
        out = '\n'.join(lines + add).encode('utf8') + body
        assert hashlib.sha256(out[out.index(b'\n---\n'):]).hexdigest() == before
        open(path, 'wb').write(out)
        stats['written'] += 1
    with open(report, 'w', encoding='utf8') as f:
        f.write('id\ttitle\tconfidence\tartist\tduration\tcover\tmbid\tnote\n')
        for r in rows:
            f.write('\t'.join(r) + '\n')
    print(dict(stats))


if __name__ == '__main__':
    main()
