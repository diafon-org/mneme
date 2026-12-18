import { describe, expect, it } from 'vitest';
import { loadSong } from '../src/song';
import { ESTIMATED, detectLang, importSong } from '../src/song/import';
import { splitSource } from '../src/song/source';
import demoEn from '../songs/how-it-works.txt?raw';
import demoHu from '../songs/igy-mukodik.txt?raw';

// Every lyric here is made up for the tests.

const flowOf = (text: string): string => splitSource(text).flow;
const metaOf = (text: string) => splitSource(text).meta;
const en = (text: string) => importSong(text, 'en');
const hu = (text: string) => importSong(text, 'hu');

const V1 = 'The kettle sings before the sun\nAnd all the streets are grey\nI count the windows one by one\nAnd walk the other way';
const V2 = 'The baker waves across the square\nHis apron white with flour\nI never tell him why I stare\nAt clocks that lost the hour';
const V3 = 'The river keeps a slower time\nThan anything I know\nIt carries leaves and bits of rhyme\nTo where the boats all go';
const CH = 'Hold the morning in your hands\nLet it run like water\nEvery road that leaves this land\nBrings me back to her daughter';

const H1 = 'Reggel a kanna újra fütyül\nSzürke még az utca\nAblakokat számolok egyedül\nÉs indulok a másik útra';
const H2 = 'A pék a téren integet\nLisztes még a kötény\nNem mondom el, mit nézek én\nAz órán, ami megállt rég';
const HC = 'Tartsd a reggelt két kezedben\nHadd folyjon, mint a víz\nMinden út, ami innen elmegy\nHozzád vissza visz';

describe('importSong: stanzas and names', () => {
  it('names plain stanzas as verses and guesses the length', () => {
    const result = en(V1 + '\n\n' + V2 + '\n');
    expect(flowOf(result.text)).toBe('[Verse 1]\n' + V1 + '\n\n[Verse 2]\n' + V2 + '\n');
    expect(metaOf(result.text).lang).toBe('en');
    expect(metaOf(result.text).duration).toBe('0:32');
    expect(metaOf(result.text).other).toBe(ESTIMATED);
    expect(result.estimated).toBe(true);
    expect(result.lines).toBe(8);
    expect(result.sections).toBe(2);
    expect(result.native).toBe(false);
  });

  it('calls the stanza that comes back the chorus and writes it once', () => {
    const result = en([V1, CH, V2, CH, V3, CH].join('\n\n'));
    expect(flowOf(result.text)).toBe(
      '[Verse 1]\n' + V1 + '\n\n[Chorus]\n' + CH + '\n\n[Verse 2]\n' + V2 + '\n\n[Chorus]\n\n[Verse 3]\n' + V3 + '\n\n[Chorus]\n',
    );
    expect(result.reused).toBe(2);
    expect(result.lines).toBe(16);
  });

  it('sees a repeat through case, accents and punctuation', () => {
    const shouted = CH.toUpperCase().replace(/\n/g, ',\n') + '!';
    const result = en([V1, CH, V2, shouted].join('\n\n'));
    expect(flowOf(result.text)).toMatch(/\[Chorus\]\n$/);
    expect(result.reused).toBe(1);
  });

  it('keeps stanzas that only resemble each other', () => {
    const almost = CH.replace('water', 'honey');
    const result = en([V1, CH, V2, almost].join('\n\n'));
    expect(result.reused).toBe(0);
    expect(flowOf(result.text)).toContain('Let it run like honey');
    expect(flowOf(result.text)).toContain('Let it run like water');
  });

  it('turns the same stanza twice in a row into one section sung twice', () => {
    const result = en([V1, CH, CH, V2, CH, CH, CH].join('\n\n'));
    expect(flowOf(result.text)).toBe('[Verse 1]\n' + V1 + '\n\n[Chorus] x2\n' + CH + '\n\n[Verse 2]\n' + V2 + '\n\n[Chorus] x3\n');
  });

  it('names sections in the language of the lyrics', () => {
    const result = en([H1, HC, H2, HC].join('\n\n'));
    expect(metaOf(result.text).lang).toBe('hu');
    expect(flowOf(result.text)).toBe('[Versszak 1]\n' + H1 + '\n\n[Refrén]\n' + HC + '\n\n[Versszak 2]\n' + H2 + '\n\n[Refrén]\n');
  });
});

describe('importSong: section marks', () => {
  it('reads Hungarian marks, and a bare one repeats the chorus', () => {
    const result = hu(H1 + '\n\nRefr:\n' + HC + '\n\n' + H2 + '\n\nRefr.\n');
    expect(flowOf(result.text)).toBe('[Versszak 1]\n' + H1 + '\n\n[Refrén]\n' + HC + '\n\n[Versszak 2]\n' + H2 + '\n\n[Refrén]\n');
  });

  it('takes the text after a mark as its first line', () => {
    const lines = HC.split('\n');
    const result = hu(H1 + '\n\nRefr: ' + lines[0] + '\n' + lines.slice(1).join('\n') + '\n\n' + H2 + '\n\nR.\n');
    expect(flowOf(result.text)).toBe('[Versszak 1]\n' + H1 + '\n\n[Refrén]\n' + HC + '\n\n[Versszak 2]\n' + H2 + '\n\n[Refrén]\n');
  });

  it('reads numbers before and after the mark', () => {
    const result = hu('1. versszak\n' + H1 + '\n\n2. versszak:\n' + H2 + '\n\nVers 3\n' + HC);
    expect(flowOf(result.text)).toBe('[Versszak 1]\n' + H1 + '\n\n[Versszak 2]\n' + H2 + '\n\n[Versszak 3]\n' + HC + '\n');
  });

  it('reads bracketed marks as lyric sites write them', () => {
    const text = '[Verse 1: The Singer]\n' + V1 + '\n\n[Pre-Chorus]\nNot yet, not yet\nBut soon\n\n[Chorus]\n' + CH + '\n\n[Verse 2]\n' + V2 + '\n\n[Chorus]\n' + CH + '\n\n[Whistling Part]\nOoh ooh\nOoh\n';
    const result = en(text);
    expect(flowOf(result.text)).toBe(
      '[Verse 1]\n' + V1 + '\n\n[Pre-Chorus]\nNot yet, not yet\nBut soon\n\n[Chorus]\n' + CH + '\n\n[Verse 2]\n' + V2 + '\n\n[Chorus]\n\n[Whistling Part]\nOoh ooh\nOoh\n',
    );
  });

  it('reads marks in round brackets and without a blank line before them', () => {
    const result = en(V1 + '\n(Chorus)\n' + CH + '\n(Bridge)\nOne more turn\nOne more mile\n' + V2 + '\n\n(Chorus)');
    expect(flowOf(result.text)).toBe('[Verse 1]\n' + V1 + '\n\n[Chorus]\n' + CH + '\n\n[Bridge]\nOne more turn\nOne more mile\n' + V2 + '\n\n[Chorus]\n');
  });

  it('gives two different stanzas under one mark different names', () => {
    const other = CH.replace('water', 'honey');
    const result = en('Chorus:\n' + CH + '\n\n' + V1 + '\n\nChorus:\n' + other + '\n\n' + V2 + '\n\nChorus\n');
    const flow = flowOf(result.text);
    expect(flow).toContain('[Chorus]\n' + CH);
    expect(flow).toContain('[Chorus b]\n' + other);
    // The bare mark repeats the latest chorus that was written out.
    expect(flow).toMatch(/\[Chorus b\]\n$/);
  });

  it('does not take a lyric line for a mark', () => {
    const text = 'Bridge over the sleeping town\nChorus of sparrows on the wire\nSolo I walk the long way down\nIntro to a morning choir';
    const result = en(text + '\n\n' + V2);
    expect(flowOf(result.text)).toBe('[Verse 1]\n' + text + '\n\n[Verse 2]\n' + V2 + '\n');
  });

  it('makes instrumental marks timed blocks', () => {
    const result = en('Intro\n\n' + V1 + '\n\nSolo:\n\n' + V2 + '\n\n[Guitar Solo]\n\n[Sax Solo]\n\nOutro');
    expect(flowOf(result.text)).toBe(
      '[Intro] {0:10}\n\n[Verse 1]\n' + V1 + '\n\n[Solo] {0:15}\n\n[Verse 2]\n' + V2 + '\n\n[Guitar Solo] {0:15}\n\n[Sax Solo] {0:15}\n\n[Outro] {0:10}\n',
    );
    // 8 lines at 4 s, plus 10 + 15 + 15 + 15 + 10.
    expect(metaOf(result.text).duration).toBe('1:37');
  });

  it('starts a new stanza after an instrumental mark', () => {
    const result = en('Intro:\n' + V1);
    expect(flowOf(result.text)).toBe('[Intro] {0:10}\n\n[Verse 1]\n' + V1 + '\n');
  });

  it('keeps a remark after an instrumental mark, not a word or two', () => {
    const result = en(V1 + '\n\nSolo: the whole band drops out here\n\nSolo: guitar\n\n' + V2);
    expect(flowOf(result.text)).toContain('[Solo]\nthe whole band drops out here\n');
    expect(flowOf(result.text)).toContain('[Solo] {0:15}\n');
    expect(flowOf(result.text)).not.toContain('guitar');
  });
});

describe('importSong: repeats', () => {
  it('reads a count on a line of its own', () => {
    expect(flowOf(en(V1 + '\n2x\n\n' + V2).text)).toBe('[Verse 1] x2\n' + V1 + '\n\n[Verse 2]\n' + V2 + '\n');
    expect(flowOf(en(V1 + '\n\n(x3)\n\n' + V2).text)).toBe('[Verse 1] x3\n' + V1 + '\n\n[Verse 2]\n' + V2 + '\n');
    expect(flowOf(en(V1 + '\n\n' + V2 + '\n×2').text)).toBe('[Verse 1]\n' + V1 + '\n\n[Verse 2] x2\n' + V2 + '\n');
  });

  it('reads a count on the mark', () => {
    const result = hu(H1 + '\n\nRefr. 2x\n' + HC + '\n\n' + H2 + '\n\nRefr: (2x)\n\n[Refr] x3\n');
    expect(flowOf(result.text)).toBe('[Versszak 1]\n' + H1 + '\n\n[Refrén] x2\n' + HC + '\n\n[Versszak 2]\n' + H2 + '\n\n[Refrén] x5\n');
  });

  it('leaves a count inside a lyric line alone', () => {
    const result = en('La la la la (2x)\nNa na na x2 again\n\n' + V1);
    expect(flowOf(result.text)).toContain('La la la la (2x)\nNa na na x2 again');
  });

  it('follows "first words…" back to the stanza', () => {
    const result = en([V1, CH, V2, 'Hold the morning...', V3, 'Hold the morning in your…'].join('\n\n'));
    expect(flowOf(result.text)).toBe(
      '[Verse 1]\n' + V1 + '\n\n[Chorus]\n' + CH + '\n\n[Verse 2]\n' + V2 + '\n\n[Chorus]\n\n[Verse 3]\n' + V3 + '\n\n[Chorus]\n',
    );
  });

  it('keeps a trailing-off line that points nowhere', () => {
    const result = en(V1 + '\n\nAnd then I wonder...\n\n' + V2);
    expect(flowOf(result.text)).toContain('And then I wonder...');
  });
});

describe('importSong: chords', () => {
  it('drops chord lines and tablature', () => {
    const lines = V1.split('\n');
    const text = 'G        D/F#      Em7\n' + lines[0] + '\nC  G  Dsus4  D\n' + lines[1] + '\n    Am   (C)   N.C.\n' + lines[2] + '\nA\n' + lines[3] + '\n\ne|---3---2---0---|\nB|---0---3---0---|\n\nHm  Fisz  E7\n' + V2;
    const result = en(text);
    expect(flowOf(result.text)).toBe('[Verse 1]\n' + V1 + '\n\n[Verse 2]\n' + V2 + '\n');
    expect(result.chords).toBe(5);
    expect(result.dropped).toBe(2);
  });

  it('takes chords out of the lines', () => {
    const result = en('[G]The kettle sings be[D]fore the sun\nAnd all the [Em7]streets are grey [C]\n[G] [D]\nI count the windows one by one\nAnd walk away');
    expect(flowOf(result.text)).toBe('[Verse 1]\nThe kettle sings before the sun\nAnd all the streets are grey\nI count the windows one by one\nAnd walk away\n');
    expect(result.chords).toBe(3);
  });

  it('keeps short words that are also chord names when the text has no chords', () => {
    const text = 'Go\nDo\nA\nAm I the only one\nBe the last to leave\nE';
    const result = en(text + '\n\n' + V1);
    expect(flowOf(result.text)).toBe('[Verse 1]\n' + text + '\n\n[Verse 2]\n' + V1 + '\n');
    expect(result.chords).toBe(0);
  });

  it('keeps lines that begin like a chord', () => {
    const text = 'Am I wrong to wait\nA long way from the gate\nD is for the door\nE minor days no more';
    expect(flowOf(en(text).text)).toBe('[Verse 1]\n' + text + '\n');
  });

  it('a chord sheet with a section mark over the chords', () => {
    const lines = HC.split('\n');
    const text = 'Refr:\nC      G\n' + lines[0] + '\nAm     F\n' + lines[1] + '\n' + lines[2] + '\n' + lines[3] + '\n\nSzóló:\nC G Am F\n\n' + H1;
    expect(flowOf(hu(text).text)).toBe('[Refrén]\n' + HC + '\n\n[Szóló] {0:15}\n\n[Versszak 1]\n' + H1 + '\n');
  });
});

describe('importSong: title, artist, length', () => {
  it('reads "Artist - Title"', () => {
    const result = en('The Paper Boats - Slow Morning\n\n' + V1);
    expect(result.title).toBe('Slow Morning');
    expect(result.artist).toBe('The Paper Boats');
    expect(metaOf(result.text).title).toBe('Slow Morning');
    expect(metaOf(result.text).artist).toBe('The Paper Boats');
    expect(flowOf(result.text)).toBe('[Verse 1]\n' + V1 + '\n');
  });

  it('keeps an apostrophe at the end of a title, and a title of one letter', () => {
    expect(en('The Paper Boats - Waitin’\n\n' + V1).title).toBe('Waitin’');
    expect(hu('Papírhajók - Ő\n\n' + H1).title).toBe('Ő');
    expect(en('“Slow Morning”\n\n' + V1).title).toBe('Slow Morning');
  });

  it('a bare chorus mark in a text that never names its chorus points at the stanza that comes back', () => {
    const result = en([V1, CH, V2, CH, V3, 'Refr.', 'Refr.'].join('\n\n'));
    expect(flowOf(result.text)).toMatch(/\[Verse 3\]\n[^[]+\n\[Chorus\] x2\n$/);
    expect(flowOf(en([V1, 'Refr.', 'Refr.', V2].join('\n\n')).text)).toContain('[Chorus] x2\n');
  });

  it('reads "Title / Artist" and a time after it', () => {
    const result = hu('Lassú reggel / Papírhajók (3:45)\n\n' + H1);
    expect(result.title).toBe('Lassú reggel');
    expect(result.artist).toBe('Papírhajók');
    expect(metaOf(result.text).duration).toBe('3:45');
    expect(metaOf(result.text).other).toBe('');
    expect(result.estimated).toBe(false);
  });

  it('reads a title alone above the first stanza', () => {
    const result = en('SLOW MORNING\n\n' + V1 + '\n\n' + V2);
    expect(result.title).toBe('Slow morning');
    expect(result.artist).toBe('');
    expect(result.lines).toBe(8);
  });

  it('reads what a lyric page puts first and last', () => {
    const text = '12 Contributors\nSlow Morning Lyrics\n\n[Verse 1]\n' + V1 + '\nYou might also like\n\n[Chorus]\n' + CH + '4Embed';
    const result = en(text);
    expect(result.title).toBe('Slow Morning');
    expect(flowOf(result.text)).toBe('[Verse 1]\n' + V1 + '\n\n[Chorus]\n' + CH + '\n');
    expect(result.dropped).toBe(2);
  });

  it('reads labelled lines above the lyrics', () => {
    const result = hu('Előadó: Papírhajók\nCím: Lassú reggel\nHangnem: G\nCapo: 2\nHossz: 4:05\n\n' + H1);
    expect(metaOf(result.text)).toEqual({ title: 'Lassú reggel', artist: 'Papírhajók', lang: 'hu', key: 'G', duration: '4:05', cover: '', other: '' });
    expect(flowOf(result.text)).toBe('[Versszak 1]\n' + H1 + '\n');
  });

  it('reads labelled lines under the title too', () => {
    const result = en('Slow Morning\nArtist: The Paper Boats\nCapo: 2\n\n' + V1);
    expect(result.title).toBe('Slow Morning');
    expect(result.artist).toBe('The Paper Boats');
    expect(result.lines).toBe(4);
  });

  it('does not take a first stanza for a title', () => {
    expect(en(V1 + '\n\n' + V2).title).toBe('');
    // Two short lines: nothing says which is the title.
    expect(en('Slow Morning\nThe Paper Boats\n\n' + V1).title).toBe('');
    // A lone line followed by more lone lines is a lyric.
    const single = en('One line here\n\nAnother line there\n\nAnd a third');
    expect(single.title).toBe('');
    expect(single.lines).toBe(3);
    // A line that ends in a comma goes on.
    expect(en('I waited by the door,\n\n' + V1).title).toBe('');
  });

  it('leaves the title empty when there is none, and the song still loads', () => {
    const result = en(V1);
    expect(result.title).toBe('');
    expect(result.text.indexOf('title:')).toBe(-1);
    expect(loadSong(result.text).errors).toEqual([]);
  });
});

describe('importSong: page furniture', () => {
  it('drops credits, addresses and rules, and counts them', () => {
    const text = 'Lyrics\n' + V1 + '\n\n***\n\n' + V2 + '\n\n-----\nSongwriters: A. Nobody / B. Noone\nWriter(s): A. Nobody\nSource: Somewhere\nLyrics powered by Someone\n© 2020 Nobody Music\nhttps://example.org/slow-morning\n';
    const result = en(text);
    expect(flowOf(result.text)).toBe('[Verse 1]\n' + V1 + '\n\n[Verse 2]\n' + V2 + '\n');
    expect(result.dropped).toBe(9);
  });

  it('a removed line does not split the stanza it stood in', () => {
    const lines = V1.split('\n');
    const result = en(lines[0] + '\n' + lines[1] + '\nYou might also like\n' + lines[2] + '\n' + lines[3]);
    expect(flowOf(result.text)).toBe('[Verse 1]\n' + V1 + '\n');
  });

  it('cleans what word processors leave behind', () => {
    const text = '\ufeff' + V1.replace(/ /g, '\u00a0').replace(/\n/g, ' \r\n') + '\r\n\r\n•\t' + V2.split('\n').join('\r\n•\t') + '\u2028';
    const result = en(text);
    expect(flowOf(result.text)).toBe('[Verse 1]\n' + V1 + '\n\n[Verse 2]\n' + V2 + '\n');
  });

  it('reads a text with an empty line after every line', () => {
    const spaced = (stanza: string): string => stanza.split('\n').join('\n\n');
    const result = en([spaced(V1), spaced(CH), spaced(V2), spaced(CH)].join('\n\n\n'));
    expect(flowOf(result.text)).toBe('[Verse 1]\n' + V1 + '\n\n[Chorus]\n' + CH + '\n\n[Verse 2]\n' + V2 + '\n\n[Chorus]\n');
  });

  it('a lyric line never reads as a header or a time', () => {
    const result = en('{softly} come closer now\nAnd stay\n\n' + V1);
    expect(flowOf(result.text)).toContain('(softly) come closer now\nAnd stay');
    expect(loadSong(result.text).errors).toEqual([]);
  });
});

describe('importSong: nothing to import', () => {
  it('returns no text for nothing, blanks or chords only', () => {
    expect(en('').text).toBe('');
    expect(en('  \n\n\t\n').text).toBe('');
    expect(en('G  D  Em  C\nAm7  D7\n').text).toBe('');
    expect(en('Intro\n\nSolo\n').text).toBe('');
  });
});

describe('importSong: a song in the stored format', () => {
  it('passes it on as it is', () => {
    const result = en(demoEn);
    expect(result.native).toBe(true);
    expect(result.text).toBe(demoEn.replace(/\n+$/, '') + '\n');
    expect(result.title).toBe('How It Works');
    expect(en(demoHu.replace(/\n/g, '\r\n')).text).toBe(demoHu.replace(/\n+$/, '') + '\n');
  });

  it('does not take any text with a rule in it for one', () => {
    const result = en('Artist: The Paper Boats\nTitle: Slow Morning\n---\n' + V1);
    expect(result.native).toBe(false);
    expect(result.title).toBe('Slow Morning');
    expect(flowOf(result.text)).toBe('[Verse 1]\n' + V1 + '\n');
  });
});

describe('detectLang', () => {
  it('tells Hungarian and English apart, and falls back when it cannot', () => {
    expect(detectLang(H1.split('\n'), 'en')).toBe('hu');
    expect(detectLang(V1.split('\n'), 'hu')).toBe('en');
    expect(detectLang(['Nem tudom hogy az mi volt', 'Csak egy alom vagy mar'], 'en')).toBe('hu');
    expect(detectLang(['La la la', 'Na na na'], 'hu')).toBe('hu');
    expect(detectLang(['La la la', 'Na na na'], 'en')).toBe('en');
  });
});

/** Texts as people paste them; every one must come out as a loadable song with all its lines. */
const SAMPLES: string[] = [
  V1,
  [V1, CH, V2, CH, V3, CH].join('\n\n'),
  'The Paper Boats - Slow Morning\n\n' + [V1, CH, V2, CH].join('\n\n'),
  H1 + '\n\nRefr:\n' + HC + '\n\n' + H2 + '\n\nRefr. 2x\n\nSzóló\n\nRefr.',
  '[Intro]\n\n[Verse 1]\n' + V1 + '\n\n[Chorus]\n' + CH + '\n\n[Instrumental Break]\n\n[Chorus]\n' + CH + '\n\n[Outro]\n' + V3,
  'Refr.\n\n' + H1 + '\n\nRefr.\n' + HC,
  'Solo\n\nSolo\n\n' + V1 + '\n\n[Unknown]\n\n[Unknown]\n',
  V1.split('\n').join('\n\n') + '\n\n\n' + V2.split('\n').join('\n\n') + '\n\n\n' + CH.split('\n').join('\n\n'),
  'x2\n' + V1 + '\n[\n{0:10}\n{oops\n[Verse\n---\n' + V2,
  'Verse 1\nVerse 1\nChorus\nChorus:\n' + V1,
  'One line',
  V1 + '\n\n\n\n\n\n\n\n\n\n' + V2,
  'duration: 3:00\n---\n' + V1,
  demoEn,
  demoHu,
];

describe('importSong: invariants', () => {
  const lyricsOf = (text: string): string[] => {
    const loaded = loadSong(text);
    if (!loaded.song) return [];
    const lines: string[] = [];
    loaded.song.sections.forEach((section) => {
      if (section.reused) return;
      section.items.forEach((item) => {
        if (item.kind === 'line') lines.push(item.text);
      });
    });
    return lines;
  };

  SAMPLES.forEach((sample, n) => {
    it('sample ' + (n + 1) + ' loads without an error and keeps its words', () => {
      ['hu', 'en'].forEach((lang) => {
        const result = importSong(sample, lang);
        expect(result.text).not.toBe('');
        const loaded = loadSong(result.text);
        expect(loaded.errors).toEqual([]);
        expect(loaded.song).not.toBeNull();
        // Every word of every written line was in what was pasted.
        const pasted = sample.replace(/\s+/g, ' ');
        lyricsOf(result.text).forEach((line) => {
          const body = line.replace(/^\(/, '').replace(/\)/, '');
          expect(pasted.replace(/[[\]{}]/g, ''), line).toContain(body.replace(/[[\]{}()]/g, ''));
        });
        if (!result.native) expect(lyricsOf(result.text).length).toBe(result.lines);
        // Importing the result again changes nothing.
        const again = importSong(result.text, lang);
        expect(again.native).toBe(true);
        expect(again.text).toBe(result.text);
      });
    });
  });

  it('the same text gives the same song', () => {
    expect(en(SAMPLES[3]).text).toBe(en(SAMPLES[3]).text);
  });
});

describe('importSong: the demo songs, written the way people write lyrics down', () => {
  /** A stored song as plain text: no brackets, repeats written out, a title line on top. */
  const plain = (source: string, chorus: RegExp): string => {
    const loaded = loadSong(source);
    if (!loaded.song) throw new Error('demo song does not load');
    const out: string[] = ['The Muses - ' + loaded.song.title, ''];
    loaded.song.sections.forEach((section) => {
      const lines = section.items.filter((item) => item.kind === 'line').map((item) => (item.kind === 'line' ? item.text : ''));
      if (lines.length === 0) {
        out.push(section.name, '');
        return;
      }
      for (let pass = 0; pass < section.repeat; pass++) {
        if (chorus.test(section.name) && section.reused) out.push(section.name + ':');
        else lines.forEach((line) => out.push(line));
        out.push('');
      }
    });
    return out.join('\n');
  };
  const shape = (source: string): Array<{ lines: string[]; repeat: number; timed: boolean }> => {
    const loaded = loadSong(source);
    expect(loaded.errors).toEqual([]);
    if (!loaded.song) return [];
    return loaded.song.sections.map((section) => {
      const lines = section.items.filter((item) => item.kind === 'line').map((item) => (item.kind === 'line' ? item.text : ''));
      return { lines, repeat: section.repeat, timed: lines.length === 0 };
    });
  };

  [
    { name: 'English', source: demoEn, chorus: /^Chorus$/, lang: 'en' },
    { name: 'Hungarian', source: demoHu, chorus: /^Refrén$/, lang: 'hu' },
  ].forEach((demo) => {
    it(demo.name + ': the sections, their lines and their repeats come back', () => {
      const result = importSong(plain(demo.source, demo.chorus), demo.lang === 'hu' ? 'en' : 'hu');
      expect(result.lang).toBe(demo.lang);
      expect(result.artist).toBe('The Muses');
      expect(result.title).toBe(loadSong(demo.source).song!.title);
      expect(shape(result.text)).toEqual(shape(demo.source));
      expect(result.reused).toBeGreaterThanOrEqual(2);
    });
  });
});

describe('importSong: any mix of lines', () => {
  const POOL = [
    '', '', '', 'Refr:', 'Refr.', 'R.', 'Chorus', '[Chorus]', '[Verse 2]', 'Verse', '2. versszak', 'Solo', 'Intro:', '[Odd Name]', '[Odd Name] x2',
    '2x', '(x3)', 'x1', 'G D Em', 'A', 'Am', '[G]word [D]', '[', ']', '{', '{0:10}', '{x}', '[]', '[ ]', '---', '***', '—', 'title: X', 'duration: 3:00',
    'Capo: 2', 'Hold the morning...', 'Hold the morning in your hands', 'Let it run like water', 'A pék a téren integet', 'Lisztes még a kötény',
    'One - two', 'One / two', 'word (3:10)', 'Lyrics', 'You might also like', 'line with [bracket] inside', '[bracket] first', '{brace} first',
    'x', '1', ':', 'a: b', '[Solo] {0:20}', '[Chorus] {bad}', '[Chorus] junk', 'Chorus: x2', 'Refr: text after', '  spaced   out  ', '\t• bullet',
  ];
  it('gives a song that loads, or nothing, and never throws', () => {
    let seed = 12345;
    const next = (): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let round = 0; round < 3000; round++) {
      const count = 1 + Math.floor(next() * 14);
      const lines: string[] = [];
      for (let i = 0; i < count; i++) lines.push(POOL[Math.floor(next() * POOL.length)]);
      const text = lines.join('\n');
      const result = importSong(text, round % 2 === 0 ? 'hu' : 'en');
      if (result.text === '') {
        expect(result.lines, text).toBe(0);
        continue;
      }
      // A song already in the stored format is passed on untouched, mistakes included: the editor shows them.
      if (!result.native) {
        expect(loadSong(result.text).errors, JSON.stringify(text) + '\n' + result.text).toEqual([]);
        expect(result.lines, text).toBeGreaterThan(0);
        const again = importSong(result.text, 'en');
        expect(again.native, JSON.stringify(text) + '\n' + result.text).toBe(true);
        expect(again.text).toBe(result.text);
      }
    }
  });
});
