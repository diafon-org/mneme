/**
 * Stops Safari from zooming the page: double tap and pinch.
 * iOS ignores `user-scalable=no` in Safari, and `touch-action` alone does not
 * cover every element on iOS 12. Touch events only (no Pointer Events there).
 */
export function preventZoom(): void {
  const QUICK_MS = 350;
  const SLOP = 10;
  const NEAR = 40;
  let lastEnd = 0;
  let lastX = -1000;
  let lastY = -1000;
  let startX = 0;
  let startY = 0;
  let moved = false;

  document.addEventListener(
    'touchstart',
    (event) => {
      if (event.touches.length > 1) {
        // Second finger: a pinch is starting.
        event.preventDefault();
        return;
      }
      startX = event.touches[0].clientX;
      startY = event.touches[0].clientY;
      moved = false;
    },
    { passive: false },
  );
  document.addEventListener(
    'touchmove',
    (event) => {
      const touch = event.touches[0];
      if (Math.abs(touch.clientX - startX) > SLOP || Math.abs(touch.clientY - startY) > SLOP) moved = true;
    },
    { passive: true },
  );
  document.addEventListener(
    'touchend',
    (event) => {
      const now = Date.now();
      // Only two taps on the same spot make a double tap; quick taps on two buttons do not.
      const near = Math.abs(startX - lastX) < NEAR && Math.abs(startY - lastY) < NEAR;
      const quick = now - lastEnd < QUICK_MS;
      lastEnd = now;
      lastX = startX;
      lastY = startY;
      if (moved || !quick || !near || event.touches.length > 0) return;
      // Icons are SVG, which has no click(): use the element around them.
      let target = event.target as Element | null;
      while (target && typeof (target as HTMLElement).click !== 'function') target = target.parentElement;
      if (!target || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      // The second tap of a double tap. Cancelling it stops the zoom but also the
      // click, so the click is sent by hand: fast repeated taps on a button still count.
      event.preventDefault();
      (target as HTMLElement).click();
    },
    { passive: false },
  );
  // Safari's own pinch events.
  ['gesturestart', 'gesturechange'].forEach((name) => {
    document.addEventListener(name, (event) => event.preventDefault(), { passive: false } as AddEventListenerOptions);
  });
}
