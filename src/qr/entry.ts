// Built on its own as dist/qr.js and loaded only when Settings needs it (see ./load.ts).
import jsQR from 'jsqr';
import qrcode from 'qrcode-generator';
import { QrTools } from './load';

const tools: QrTools = {
  decode(data, width, height) {
    const found = jsQR(data, width, height, { inversionAttempts: 'dontInvert' });
    return found ? found.data : null;
  },
  matrix(text) {
    const code = qrcode(0, 'M');
    code.addData(text);
    code.make();
    const count = code.getModuleCount();
    const rows: boolean[][] = [];
    for (let r = 0; r < count; r++) {
      const row: boolean[] = [];
      for (let c = 0; c < count; c++) row.push(code.isDark(r, c));
      rows.push(row);
    }
    return rows;
  },
};
(window as unknown as { MnemeQr: QrTools }).MnemeQr = tools;
