import { Converter } from '../diafon/convert';
import { buildScrollMap, locate, offsetAt, ScrollMap, Song, timeAt, Timeline } from '../song';
import { el, formatTime } from './dom';

/** Reading line position, as a share of the view height. */
const GUIDE = 0.2;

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
    this.root.appendChild(this.content);
    this.root.appendChild(this.guide);
  }

  /** Builds the DOM for a song, in Diafon script when a converter is given. Call `layout` afterwards. */
  render(song: Song, timeline: Timeline, converter?: Converter | null): void {
    this.timeline = timeline;
    this.content.textContent = '';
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
  }

  setFontSize(px: number): void {
    // Against the size of the lyrics box, which is 1rem (the text keeps its proportion
    // to the screen) and smaller on a phone, where the same steps give smaller text.
    this.content.style.fontSize = px / 16 + 'em';
  }

  /** Measures the rendered song. The only place that reads layout. */
  layout(): void {
    const height = this.root.clientHeight;
    this.guideY = Math.round(height * GUIDE);
    this.guide.style.top = this.guideY + 'px';
    const tops = this.segmentEls.map((node) => (node ? node.offsetTop : 0));
    const last = this.segmentEls[this.segmentEls.length - 1];
    const bottom = last ? last.offsetTop + last.offsetHeight : 0;
    this.map = buildScrollMap(this.timeline, tops, bottom);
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
        current.text.textContent = formatTime(left) + ' left';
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
