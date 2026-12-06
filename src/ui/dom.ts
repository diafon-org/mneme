/** Creates an element with a class and optional text. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Seconds as m:ss. */
export function formatTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const rest = whole % 60;
  return Math.floor(whole / 60) + ':' + (rest < 10 ? '0' : '') + rest;
}

/** An ISO time as local `2026-12-06 14:05`, for the release line. */
export function formatStamp(iso: string): string {
  const date = new Date(iso);
  if (isNaN(date.getTime())) return iso;
  const two = (n: number): string => (n < 10 ? '0' : '') + n;
  return (
    date.getFullYear() + '-' + two(date.getMonth() + 1) + '-' + two(date.getDate()) + ' ' + two(date.getHours()) + ':' + two(date.getMinutes())
  );
}

let toastTimer = 0;
/** A line at the foot of the screen that goes away by itself. One at a time. */
export function toast(text: string): void {
  let node = document.querySelector('.toast') as HTMLElement | null;
  if (!node) {
    node = document.createElement('div');
    node.className = 'toast';
    document.body.appendChild(node);
  }
  node.textContent = text;
  node.style.display = '';
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    if (node) node.style.display = 'none';
  }, 5000);
}
