import { LibrarySong } from '../library';
import { coverUrl } from '../song/source';
import { groupByLetter, matches, moveItem, toggleItem } from '../store/tonight';
import { el, formatTime } from './dom';
import { icon } from './icons';

/** What the picker needs from the app. The picker owns no state of its own beyond what is on screen. */
export interface PickerHost {
  /** All songs, sorted A to Z. */
  library(): LibrarySong[];
  tonight(): string[];
  setTonight(ids: string[]): void;
  currentId(): string;
  /** The singer picked a song. */
  choose(id: string): void;
  newSong(): void;
  /** Opens the song that explains the app. */
  openGuide(): void;
  openSettings(): void;
}

export interface Picker {
  open(): void;
  close(): void;
  isOpen(): boolean;
}

/** While a row is dragged this close (px) to the top or bottom of the list, the list scrolls. */
const EDGE = 56;
/** Pixels per frame of that scrolling. */
const EDGE_SPEED = 9;

function button(className: string, label: string, html: string, onPress: () => void): HTMLButtonElement {
  const node = el('button', className);
  node.type = 'button';
  node.setAttribute('aria-label', label);
  node.innerHTML = html;
  node.addEventListener('click', onPress);
  return node;
}

function searchBox(placeholder: string, onInput: (query: string) => void): HTMLElement {
  const box = el('label', 'search');
  box.innerHTML = icon('search', 20);
  const input = el('input');
  input.type = 'search';
  input.placeholder = placeholder;
  input.setAttribute('aria-label', 'Search songs');
  input.setAttribute('autocomplete', 'off');
  input.setAttribute('autocorrect', 'off');
  input.setAttribute('autocapitalize', 'off');
  input.spellcheck = false;
  input.addEventListener('input', () => onInput(input.value.trim()));
  box.appendChild(input);
  return box;
}

export function createPicker(root: HTMLElement, host: PickerHost): Picker {
  const overlay = el('div', 'overlay');
  const sheet = el('div', 'sheet');
  overlay.appendChild(sheet);
  overlay.style.display = 'none';
  root.appendChild(overlay);

  let open = false;
  let mode: 'pick' | 'edit' = 'pick';
  let query = '';
  /** Redraws the parts that depend on tonight's list or the search. Set by the current mode. */
  let refresh: () => void = () => undefined;

  const byId = (): { [id: string]: LibrarySong } => {
    const map: { [id: string]: LibrarySong } = {};
    host.library().forEach((entry) => (map[entry.id] = entry));
    return map;
  };
  const tonightSongs = (): LibrarySong[] => {
    const map = byId();
    return host
      .tonight()
      .map((id) => map[id])
      .filter((entry) => !!entry);
  };
  const summary = (): string => {
    const list = tonightSongs();
    const seconds = list.reduce((sum, entry) => sum + entry.timeline.total, 0);
    return list.length + (list.length === 1 ? ' song' : ' songs') + ' · ' + formatTime(seconds);
  };

  /** Title, with the artist after it in a quieter colour. */
  function named(className: string, entry: LibrarySong): HTMLElement {
    const node = el('span', className, entry.song.title);
    const artist = entry.song.extra.artist;
    if (artist) node.appendChild(el('small', 'by', artist));
    return node;
  }

  /**
   * A small cover for a list row. The picture is asked for only when its row comes
   * near the screen (see `lazyCovers`): the list is long and the iPad is old.
   * A song without a picture, or one that does not load, keeps the empty frame.
   */
  function cover(entry: LibrarySong): HTMLElement {
    const slot = el('span', 'cov');
    const address = coverUrl(entry.song.extra.cover);
    if (address) slot.setAttribute('data-src', address);
    return slot;
  }

  /** Loads the covers of the rows on and near the screen, now and as the list scrolls. */
  function lazyCovers(list: HTMLElement): void {
    let waiting = Array.prototype.slice.call(list.querySelectorAll('.cov[data-src]')) as HTMLElement[];
    // Row positions are read once; the list does not change until it is drawn again.
    const tops = waiting.map((slot) => (slot.parentNode as HTMLElement).offsetTop);
    let frame = 0;
    const load = (): void => {
      frame = 0;
      const from = list.scrollTop - 300;
      const to = list.scrollTop + list.clientHeight + 600;
      const rest: HTMLElement[] = [];
      const restTops: number[] = [];
      waiting.forEach((slot, i) => {
        if (tops[i] < from || tops[i] > to) {
          rest.push(slot);
          restTops.push(tops[i]);
          return;
        }
        const picture = el('img');
        picture.alt = '';
        picture.addEventListener('error', () => {
          if (picture.parentNode) picture.parentNode.removeChild(picture);
        });
        picture.src = slot.getAttribute('data-src') || '';
        slot.appendChild(picture);
      });
      waiting = rest;
      tops.length = 0;
      restTops.forEach((top) => tops.push(top));
    };
    list.onscroll = () => {
      if (!frame && waiting.length > 0) frame = window.requestAnimationFrame(load);
    };
    load();
  }

  /** The A to Z list with letter headers; `row` builds one line. Returns the letter headers for the index. */
  function fillAll(list: HTMLElement, row: (entry: LibrarySong) => HTMLElement): { [letter: string]: HTMLElement } {
    list.textContent = '';
    list.scrollTop = 0;
    const found = host.library().filter((entry) => query === '' || matches(entry.song.title + ' ' + (entry.song.extra.artist || ''), query));
    const heads: { [letter: string]: HTMLElement } = {};
    if (found.length === 0) {
      list.appendChild(el('div', 'empty', query === '' ? 'No songs yet.' : 'No song matches “' + query + '”.'));
      return heads;
    }
    const titled = found.map((entry) => ({ id: entry.id, title: entry.song.title, entry }));
    groupByLetter(titled).forEach((group) => {
      const head = el('div', 'ltr', group.letter);
      heads[group.letter] = head;
      list.appendChild(head);
      group.items.forEach((item) => list.appendChild(row(item.entry)));
    });
    lazyCovers(list);
    return heads;
  }

  function letterIndex(list: HTMLElement, heads: { [letter: string]: HTMLElement }): HTMLElement {
    const index = el('div', 'letters');
    index.setAttribute('aria-label', 'Jump to letter');
    const letters = Object.keys(heads);
    letters.forEach((letter) => index.appendChild(el('span', '', letter)));
    // One handler for tap and slide: the letter under the finger wins.
    const jump = (clientY: number): void => {
      const box = index.getBoundingClientRect();
      const at = Math.floor(((clientY - box.top) / box.height) * letters.length);
      const head = heads[letters[Math.min(letters.length - 1, Math.max(0, at))]];
      if (head) list.scrollTop = head.offsetTop;
    };
    index.addEventListener('touchstart', (event) => jump(event.touches[0].clientY));
    index.addEventListener('touchmove', (event) => jump(event.touches[0].clientY));
    index.addEventListener('click', (event) => jump(event.clientY));
    return index;
  }

  // Choose a song
  function showPick(): void {
    mode = 'pick';
    query = '';
    sheet.textContent = '';

    const head = el('div', 'sheet-head');
    head.appendChild(el('h1', 'sheet-title', 'Choose a song'));
    head.appendChild(
      searchBox('Search ' + host.library().length + ' songs', (value) => {
        query = value;
        drawAll();
      }),
    );
    head.appendChild(
      button('sq', 'New song', icon('plus', 24), () => {
        close();
        host.newSong();
      }),
    );
    head.appendChild(
      button('sq', 'How it works', icon('help', 24), () => {
        close();
        host.openGuide();
      }),
    );
    head.appendChild(
      button('sq', 'Settings', icon('gear', 24), () => {
        close();
        host.openSettings();
      }),
    );
    head.appendChild(button('sq', 'Close', icon('close', 24), close));

    const body = el('div', 'sheet-body');
    const left = el('div', 'pane pane-tonight');
    const bar = el('div', 'pane-bar');
    const caption = el('div', 'caption');
    const edit = button('sq', 'Edit tonight', icon('edit', 24), showEdit);
    bar.appendChild(caption);
    bar.appendChild(edit);
    const tiles = el('div', 'tiles scroll');
    left.appendChild(bar);
    left.appendChild(tiles);

    const right = el('div', 'pane pane-all');
    const all = el('div', 'all scroll');
    const indexSlot = el('div', 'letters-slot');
    right.appendChild(all);
    right.appendChild(indexSlot);

    body.appendChild(left);
    body.appendChild(right);
    sheet.appendChild(head);
    sheet.appendChild(body);

    const pick = (id: string): void => {
      close();
      host.choose(id);
    };

    function drawAll(): void {
      const tonight = host.tonight();
      const heads = fillAll(all, (entry) => {
        const row = el('button', 'li');
        row.type = 'button';
        const name = named('li-name', entry);
        if (tonight.indexOf(entry.id) >= 0) name.className += ' on';
        if (entry.id === host.currentId()) row.className += ' current';
        row.appendChild(cover(entry));
        row.appendChild(name);
        row.appendChild(el('i', 'li-time', formatTime(entry.timeline.total)));
        row.addEventListener('click', () => pick(entry.id));
        return row;
      });
      indexSlot.textContent = '';
      if (query === '' && Object.keys(heads).length > 1) indexSlot.appendChild(letterIndex(all, heads));
    }

    refresh = () => {
      caption.textContent = 'Tonight · ' + summary();
      tiles.textContent = '';
      const list = tonightSongs();
      if (list.length === 0) {
        tiles.appendChild(el('div', 'empty', 'No songs for tonight yet. Tap Edit to choose them.'));
      }
      list.forEach((entry, i) => {
        const tile = el('button', 'tile' + (entry.id === host.currentId() ? ' current' : ''));
        tile.type = 'button';
        tile.appendChild(el('b', '', String(i + 1)));
        const picture = coverUrl(entry.song.extra.cover);
        if (picture) {
          // Decoration only: a picture that does not load (offline, never seen) leaves no trace.
          const thumb = el('img', 'thumb');
          thumb.alt = '';
          thumb.addEventListener('error', () => {
            if (thumb.parentNode) thumb.parentNode.removeChild(thumb);
          });
          thumb.src = picture;
          tile.appendChild(thumb);
        }
        tile.appendChild(named('tile-name', entry));
        tile.appendChild(el('i', '', formatTime(entry.timeline.total)));
        tile.addEventListener('click', () => pick(entry.id));
        tiles.appendChild(tile);
      });
      drawAll();
    };
    refresh();
  }

  // Edit tonight
  function showEdit(): void {
    mode = 'edit';
    query = '';
    sheet.textContent = '';

    const head = el('div', 'sheet-head');
    head.appendChild(el('h1', 'sheet-title', 'Edit tonight'));
    // The same search as when choosing a song, in the same place.
    head.appendChild(
      searchBox('Search ' + host.library().length + ' songs', (value) => {
        query = value;
        drawAll();
      }),
    );
    // Clearing a set list by accident right before a gig would hurt: ask for a second tap.
    let armed = 0;
    const clear = button('pill', 'Clear all', '<span>Clear all</span>', () => {
      if (armed) {
        window.clearTimeout(armed);
        armed = 0;
        clear.className = 'pill';
        clear.innerHTML = '<span>Clear all</span>';
        host.setTonight([]);
        refresh();
        return;
      }
      clear.className = 'pill danger';
      clear.innerHTML = '<span>Tap again to clear</span>';
      armed = window.setTimeout(() => {
        armed = 0;
        clear.className = 'pill';
        clear.innerHTML = '<span>Clear all</span>';
      }, 3000);
    });
    head.appendChild(clear);
    head.appendChild(button('pill primary', 'Done', '<span>Done</span>', showPick));

    const body = el('div', 'sheet-body');
    const left = el('div', 'pane pane-edit');
    const caption = el('div', 'caption');
    left.appendChild(caption);
    const rows = el('div', 'rows scroll');
    left.appendChild(rows);

    const right = el('div', 'pane pane-all adding');
    const all = el('div', 'all scroll');
    const indexSlot = el('div', 'letters-slot');
    right.appendChild(all);
    right.appendChild(indexSlot);

    body.appendChild(left);
    body.appendChild(right);
    sheet.appendChild(head);
    sheet.appendChild(body);

    function drawAll(): void {
      const keep = all.scrollTop;
      const tonight = host.tonight();
      const heads = fillAll(all, (entry) => {
        const at = tonight.indexOf(entry.id);
        const row = el('button', 'li' + (at >= 0 ? ' picked' : ''));
        row.type = 'button';
        row.setAttribute('aria-label', (at >= 0 ? 'Remove ' : 'Add ') + entry.song.title);
        row.appendChild(cover(entry));
        row.appendChild(named('li-name' + (at >= 0 ? ' on' : ''), entry));
        row.appendChild(el('i', 'li-time' + (at >= 0 ? ' on' : ''), at >= 0 ? '#' + (at + 1) : formatTime(entry.timeline.total)));
        const mark = el('span', 'ib' + (at >= 0 ? ' on' : ''));
        mark.innerHTML = icon(at >= 0 ? 'check' : 'plus', 24);
        row.appendChild(mark);
        row.addEventListener('click', () => {
          host.setTonight(toggleItem(host.tonight(), entry.id));
          refresh();
        });
        return row;
      });
      indexSlot.textContent = '';
      if (query === '' && Object.keys(heads).length > 1) indexSlot.appendChild(letterIndex(all, heads));
      all.scrollTop = keep;
    }

    function drawRows(): void {
      const keep = rows.scrollTop;
      rows.textContent = '';
      const list = tonightSongs();
      if (list.length === 0) rows.appendChild(el('div', 'empty', 'Empty. Add songs from the list on the right.'));
      list.forEach((entry, i) => {
        const row = el('div', 't');
        const grip = el('span', 'ib grip');
        grip.innerHTML = icon('grip', 22);
        row.appendChild(grip);
        row.appendChild(el('b', '', String(i + 1)));
        row.appendChild(el('span', 't-name', entry.song.title));
        row.appendChild(el('i', '', formatTime(entry.timeline.total)));
        row.appendChild(
          button('ib', 'Remove ' + entry.song.title, icon('close', 20), () => {
            host.setTonight(host.tonight().filter((id) => id !== entry.id));
            refresh();
          }),
        );
        grip.addEventListener('touchstart', (event) => {
          event.preventDefault();
          startDrag(i, event.touches[0].clientY);
        });
        grip.addEventListener('mousedown', (event) => {
          event.preventDefault();
          startDrag(i, event.clientY);
        });
        rows.appendChild(row);
      });
      rows.scrollTop = keep;
    }

    // Reordering. Layout is read once when the drag starts; after that only transforms are written.
    let drag: {
      from: number;
      to: number;
      startY: number;
      lastY: number;
      step: number;
      top: number;
      bottom: number;
      scroll0: number;
      scroll: number;
      maxScroll: number;
      nodes: HTMLElement[];
      frame: number;
    } | null = null;

    function place(): void {
      if (!drag) return;
      const state = drag;
      const dy = state.lastY - state.startY + (state.scroll - state.scroll0);
      const count = state.nodes.length;
      state.to = Math.min(count - 1, Math.max(0, Math.round(state.from + dy / state.step)));
      state.nodes.forEach((node, i) => {
        let shift = 0;
        if (i === state.from) shift = dy;
        else if (state.from < i && i <= state.to) shift = -state.step;
        else if (state.to <= i && i < state.from) shift = state.step;
        const transform = shift === 0 ? '' : 'translate3d(0,' + shift + 'px,0)';
        node.style.webkitTransform = transform;
        node.style.transform = transform;
      });
    }

    function edgeScroll(): void {
      if (!drag) return;
      let delta = 0;
      if (drag.lastY < drag.top + EDGE) delta = -EDGE_SPEED;
      else if (drag.lastY > drag.bottom - EDGE) delta = EDGE_SPEED;
      if (delta !== 0) {
        const next = Math.min(drag.maxScroll, Math.max(0, drag.scroll + delta));
        if (next !== drag.scroll) {
          drag.scroll = next;
          rows.scrollTop = next;
          place();
        }
      }
      drag.frame = window.requestAnimationFrame(edgeScroll);
    }

    function startDrag(index: number, clientY: number): void {
      const nodes = Array.prototype.slice.call(rows.querySelectorAll('.t')) as HTMLElement[];
      if (drag || nodes.length < 2) return;
      const box = rows.getBoundingClientRect();
      const step = nodes[1].offsetTop - nodes[0].offsetTop;
      drag = {
        from: index,
        to: index,
        startY: clientY,
        lastY: clientY,
        step,
        top: box.top,
        bottom: box.bottom,
        scroll0: rows.scrollTop,
        scroll: rows.scrollTop,
        maxScroll: rows.scrollHeight - rows.clientHeight,
        nodes,
        frame: 0,
      };
      nodes[index].className += ' dragging';
      rows.className += ' sorting';
      drag.frame = window.requestAnimationFrame(edgeScroll);
    }

    function moveDrag(clientY: number): void {
      if (!drag) return;
      drag.lastY = clientY;
      place();
    }

    function endDrag(commit: boolean): void {
      if (!drag) return;
      const state = drag;
      drag = null;
      window.cancelAnimationFrame(state.frame);
      rows.className = 'rows scroll';
      if (commit && state.to !== state.from) host.setTonight(moveItem(host.tonight(), state.from, state.to));
      refresh();
    }

    // The finger leaves the handle while dragging, so these listen on the whole sheet.
    sheet.ontouchmove = (event) => {
      if (drag) moveDrag(event.touches[0].clientY);
    };
    sheet.ontouchend = () => endDrag(true);
    sheet.ontouchcancel = () => endDrag(false);
    sheet.onmousemove = (event) => moveDrag(event.clientY);
    sheet.onmouseup = () => endDrag(true);
    sheet.onmouseleave = () => endDrag(false);

    refresh = () => {
      caption.textContent = 'Tonight · ' + summary() + ' · drag to reorder';
      drawRows();
      drawAll();
    };
    refresh();
  }

  function close(): void {
    if (!open) return;
    open = false;
    overlay.style.display = 'none';
    sheet.textContent = '';
    const focused = document.activeElement as HTMLElement | null;
    if (focused && focused.blur) focused.blur();
  }

  // A tap on the dimmed lyrics around the sheet closes it, as long as nothing is being edited.
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay && mode === 'pick') close();
  });

  return {
    open(): void {
      if (open) return;
      open = true;
      overlay.style.display = '';
      showPick();
    },
    close,
    isOpen: () => open,
  };
}
