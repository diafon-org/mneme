export interface QrTools {
  /** The text of a QR code in RGBA pixels, or null when none is found. */
  decode(data: Uint8ClampedArray, width: number, height: number): string | null;
  /** The dark and light squares of a QR code for `text`, row by row. */
  matrix(text: string): boolean[][];
}

let pending: Promise<QrTools> | null = null;

/**
 * The QR reader and writer, fetched on first use. They are a separate plain
 * script (dist/qr.js, kept by the service worker), not import(): the Safari 12
 * syntax check refuses what the build emits for that. A failed load can be tried again.
 */
export function loadQr(): Promise<QrTools> {
  if (!pending) {
    pending = new Promise<QrTools>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'qr.js';
      script.onload = () => {
        const tools = (window as unknown as { MnemeQr?: QrTools }).MnemeQr;
        if (tools) resolve(tools);
        else reject(new Error('qr'));
      };
      script.onerror = () => reject(new Error('qr'));
      document.head.appendChild(script);
    });
    pending.catch(() => {
      pending = null;
    });
  }
  return pending;
}
