/** Pure helpers for the song list, tonight's list and search. No DOM, no storage. */

export interface Titled {
  id: string;
  title: string;
}

/** Lower case without accents, so "igy" finds "Így". */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

/** Index letter of a title: A to Z, or # for anything else. */
export function letterOf(title: string): string {
  const first = fold(title.trim()).charAt(0).toUpperCase();
  return first >= 'A' && first <= 'Z' ? first : '#';
}

/** A to Z by title, ignoring case and accents, # group last. Does not change the input. */
export function sortByTitle<T extends Titled>(items: T[]): T[] {
  const key = (item: T): string => (letterOf(item.title) === '#' ? '~' : '') + fold(item.title.trim());
  return items.slice().sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    if (ka !== kb) return ka < kb ? -1 : 1;
    return a.title < b.title ? -1 : a.title > b.title ? 1 : 0;
  });
}

export interface LetterGroup<T> {
  letter: string;
  items: T[];
}

/** Groups an already sorted list under its index letters. */
export function groupByLetter<T extends Titled>(sorted: T[]): LetterGroup<T>[] {
  const groups: LetterGroup<T>[] = [];
  for (const item of sorted) {
    const letter = letterOf(item.title);
    const last = groups[groups.length - 1];
    if (last && last.letter === letter) last.items.push(item);
    else groups.push({ letter, items: [item] });
  }
  return groups;
}

/** Every word of the query must appear somewhere in the title. */
export function matches(title: string, query: string): boolean {
  const haystack = fold(title);
  return fold(query)
    .split(/\s+/)
    .every((word) => haystack.indexOf(word) >= 0);
}

/** Moves one entry; other entries keep their order. Returns a new list. */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  const next = list.slice();
  if (from < 0 || from >= next.length) return next;
  const target = Math.min(next.length - 1, Math.max(0, to));
  const moved = next.splice(from, 1)[0];
  next.splice(target, 0, moved);
  return next;
}

/** Adds the id at the end, or removes it if it is already there. Returns a new list. */
export function toggleItem(list: string[], id: string): string[] {
  return list.indexOf(id) >= 0 ? list.filter((entry) => entry !== id) : list.concat([id]);
}

/** Drops ids that no longer exist and repeated ones. Returns a new list. */
export function pruneList(list: string[], known: string[]): string[] {
  const seen: { [id: string]: boolean } = {};
  return list.filter((id) => {
    if (seen[id] || known.indexOf(id) < 0) return false;
    seen[id] = true;
    return true;
  });
}
