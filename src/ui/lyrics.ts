import { Converter } from '../diafon/convert';
import { buildScrollMap, locate, offsetAt, ScrollMap, Song, timeAt, Timeline } from '../song';
import { el, formatTime } from './dom';
import { icon } from './icons';
// `t` is the song time in this file.
import { t as say } from '../i18n';

/** Reading line position, as a share of the view height. */
const GUIDE = 0.2;
/** And never higher than this many rem: a low, wide window still needs room above the first section for Edit. */
const GUIDE_MIN_REM = 7.5;
/** Height of the fade at the top of the view (style sheet), in rem. Edit keeps out of it. */
const FADE_REM = 1.25;

const remPx = (): number => parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16;

/** Where the reading line stands in a view `height` pixels high. The editor stands its column by the same rule. */
export function guideLine(height: number): number {
  return Math.round(Math.max(height * GUIDE, GUIDE_MIN_REM * remPx()));
}

interface Box {
  fill: HTMLElement;
  text: HTMLElement;
  idle: string;
}

/**
 * The scrolling lyrics. Layout is read once per render, size change or resize
 * (`layout`); `setTime` only writes a transform and, when a line is passed,
 * a class name. Nothing in the per-frame path reads layout.
 */
export class LyricsView {
  readonly root: HTMLElement;
  private content: HTMLElement;
  private guide: HTMLElement;
  /** Edit, after the last line: out of the way while singing. The app handles the tap. */
  readonly edit: HTMLButtonElement;
  /** Edit again, in the middle of the room above the first section. It scrolls with the song and fades as the song gets under way. */
  readonly editTop: HTMLButtonElement;
  private under = false;
  private editable = false;
  private timeline: Timeline = { total: 0, segments: [], sectionStarts: [], warnings: [] };
  private map: ScrollMap = { times: [0], offsets: [0] };
  /** Element of each timeline segment. */
  private segmentEls: HTMLElement[] = [];
  /** Countdown block of each segment, where it has one. */
  private boxes: (Box | null)[] = [];
  /** Elements in reading order with the time at which each one is behind the reading line. */
  private dimEls: HTMLElement[] = [];
  private dimTimes: number[] = [];
  private dimmed = 0;
  private activeBox = -1;
  private secondsLeft = -1;
  private guideY = 0;
  private time = 0;

  constructor() {
    this.root = el('div', 'lyrics');
    this.content = el('div', 'lyrics-content');
    this.guide = el('div', 'guide');
    this.edit = el('button', 'song-edit');
    this.edit.type = 'button';
    this.editTop = el('button', 'song-edit top');
    this.editTop.type = 'button';
    this.root.appendChild(this.content);
    this.root.appendChild(this.guide);
  }

  /** Builds the DOM for a song, in Diafon script when a converter is given. Call `layout` afterwards. */
  render(song: Song, timeline: Timeline, converter?: Converter | null, editLabel?: string): void {
    this.timeline = timeline;
    this.content.textContent = '';
    this.editable = editLabel !== undefined;
    // The pencil alone, on a long button: it says enough, and reads the same in every language.
    this.edit.innerHTML = icon('edit', 24);
    this.editTop.innerHTML = this.edit.innerHTML;
    this.edit.setAttribute('aria-label', editLabel || '');
    this.editTop.setAttribute('aria-label', editLabel || '');
    this.showEditTop();
    this.dimEls = [];
    this.dimTimes = [];
    this.dimmed = 0;
    this.activeBox = -1;
    this.secondsLeft = -1;

    const index: { [key: string]: number } = {};
    timeline.segments.forEach((segment, i) => {
      index[segment.section + ':' + segment.item] = i;
    });
    this.segmentEls = new Array(timeline.segments.length);
    this.boxes = timeline.segments.map(() => null);

    const fragment = document.createDocumentFragment();
    const place = (node: HTMLElement, section: number, item: number): void => {
      const i = index[section + ':' + item];
      if (i === undefined) return;
      this.segmentEls[i] = node;
      this.dimEls.push(node);
      this.dimTimes.push(timeline.segments[i].end);
    };
    const box = (section: number, item: number, seconds: number): void => {
      const node = el('div', 'box');
      const fill = el('div', 'box-fill');
      const text = el('span', 'box-text', formatTime(seconds));
      node.appendChild(fill);
      node.appendChild(text);
      fragment.appendChild(node);
      place(node, section, item);
      const i = index[section + ':' + item];
      if (i !== undefined) this.boxes[i] = { fill, text, idle: formatTime(seconds) };
    };

    song.sections.forEach((section, s) => {
      const instrumental = section.time !== null && !section.items.some((item) => item.kind === 'line');
      for (let n = 0; n < section.gapsBefore; n++) fragment.appendChild(el('div', 'gap'));
      if (section.name !== '') {
        const label = el('div', 'sec');
        label.appendChild(el('span', 'sec-name', section.name));
        if (section.repeat > 1) label.appendChild(el('span', 'badge', '×' + section.repeat));
        fragment.appendChild(label);
        // The label goes dim together with the first thing in its section.
        const first = timeline.segments.filter((segment) => segment.section === s)[0];
        this.dimEls.push(label);
        this.dimTimes.push(first ? first.end : timeline.sectionStarts[s]);
      }
      if (instrumental && section.time !== null) box(s, -1, section.repeat * section.time);
      section.items.forEach((item, i) => {
        if (item.kind === 'line') {
          const line = el('p', 'ln');
          if (converter) {
            // Diafon script; what could not be read stays as written, marked.
            converter.line(item.text, song.lang).forEach((part) => {
              if (part.plain) line.appendChild(el('span', 'unread', part.text));
              else line.appendChild(document.createTextNode(part.text));
            });
          } else {
            line.textContent = item.text;
          }
          fragment.appendChild(line);
          place(line, s, i);
        } else if (item.kind === 'pause') {
          box(s, i, section.repeat * item.seconds);
        } else {
          fragment.appendChild(el('div', 'gap'));
        }
      });
    });
    this.content.appendChild(fragment);
    if (this.editable) {
      this.content.appendChild(this.editTop);
      this.content.appendChild(this.edit);
    }
  }

  /** Where the reading line stands, in pixels from the top of the view. The editor stands its column there. */
  guideAt(): number {
    return this.guideY;
  }

  /** Tells the view that the song is under way (playing, or not at its start): Edit above the first line fades away. */
  setUnder(under: boolean): void {
    if (under === this.under) return;
    this.under = under;
    this.showEditTop();
  }

  private showEditTop(): void {
    this.editTop.className = 'song-edit top' + (this.under ? ' gone' : '');
  }

  setFontSize(px: number): void {
    // Against the size of the lyrics box, which is 1rem (the text keeps its proportion
    // to the screen) and smaller on a phone, where the same steps give smaller text.
    this.content.style.fontSize = px / 16 + 'em';
  }

  /** Measures the rendered song. The only place that reads layout. */
  layout(): void {
    const height = this.root.clientHeight;
    const tops = this.segmentEls.map((node) => (node ? node.offsetTop : 0));
    // What stands above the first line (a section label, or several when the song opens with
    // empty sections) must leave room for Edit under the fade: the reading line gives way.
    const rem = remPx();
    const edit = this.editable ? this.editTop.offsetHeight + rem : 0;
    const before = tops.length > 0 ? tops[0] : 0;
    this.guideY = Math.max(guideLine(height), Math.round(before + FADE_REM * rem + edit));
    this.guide.style.top = this.guideY + 'px';
    const last = this.segmentEls[this.segmentEls.length - 1];
    const bottom = last ? last.offsetTop + last.offsetHeight : 0;
    this.map = buildScrollMap(this.timeline, tops, bottom);
    // Edit stands in the middle of the room the song has above its first section when it starts,
    // and the one under the last line has the same air above it.
    const room = Math.max(0, this.guideY - (tops.length > 0 ? tops[0] : 0));
    // The middle of what can be seen of that room: its top fades out.
    const air = Math.max(0, (room - FADE_REM * rem - this.editTop.offsetHeight) / 2);
    this.editTop.style.top = -Math.round(air + this.editTop.offsetHeight) + 'px';
    // Under the last line the same air, but never less than two rem: the upper one may be squeezed, this one has room.
    this.edit.style.marginTop = Math.round(Math.max(air, 2 * rem)) + 'px';
    this.setTime(this.time);
  }

  /** Moves the song to time `t` (seconds). Cheap enough to call every frame. */
  setTime(t: number): void {
    this.time = t;
    // Half pixels are real pixels on the Retina screen and keep slow scrolling smooth.
    const y = Math.round((this.guideY - offsetAt(this.map, t)) * 2) / 2;
    const transform = 'translate3d(0,' + y + 'px,0)';
    this.content.style.webkitTransform = transform;
    this.content.style.transform = transform;

    while (this.dimmed < this.dimEls.length && this.dimTimes[this.dimmed] <= t) {
      this.dimEls[this.dimmed++].classList.add('past');
    }
    while (this.dimmed > 0 && this.dimTimes[this.dimmed - 1] > t) {
      this.dimEls[--this.dimmed].classList.remove('past');
    }

    const position = locate(this.timeline, t);
    const active = position.index >= 0 && this.boxes[position.index] && position.fraction < 1 ? position.index : -1;
    if (active !== this.activeBox) {
      const previous = this.activeBox >= 0 ? this.boxes[this.activeBox] : null;
      if (previous) {
        previous.text.textContent = previous.idle;
        setScale(previous.fill, 0);
      }
      this.activeBox = active;
      this.secondsLeft = -1;
    }
    const current = active >= 0 ? this.boxes[active] : null;
    if (current) {
      setScale(current.fill, position.fraction);
      const left = Math.ceil(this.timeline.segments[active].end - t);
      if (left !== this.secondsLeft) {
        this.secondsLeft = left;
        current.text.textContent = say('{0} left', formatTime(left));
      }
    }
  }

  /** Song time that a drag of `dy` pixels (finger moving down is positive) from time `from` leads to. */
  timeAfterDrag(from: number, dy: number): number {
    return timeAt(this.map, offsetAt(this.map, from) - dy);
  }
}

function setScale(node: HTMLElement, fraction: number): void {
  const transform = 'scaleX(' + fraction + ')';
  node.style.webkitTransform = transform;
  node.style.transform = transform;
}
