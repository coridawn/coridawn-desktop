/**
 * ESC/POS Byte Encoder & Hardware Thermal Printer Service
 * Supports 80mm (48 columns) and 58mm (32 columns) thermal receipt printers over:
 * - WebSerial (`navigator.serial`)
 * - WebUSB (`navigator.usb`)
 * - Coridawn Desktop / Tauri IPC bridge (`window.__TAURI_INTERNALS__`)
 */

export interface EscPosLineItem {
  name: string;
  qty: string;
  rate: string;
  discount?: string;
  total: string;
}

export interface EscPosVoucherDoc {
  businessName: string;
  address?: string | null;
  gstin?: string | null;
  documentTitle: string;
  voucherNumber: string;
  date: string;
  partyName?: string | null;
  items: EscPosLineItem[];
  subtotal: string;
  discountTotal?: string;
  cgst?: string;
  sgst?: string;
  igst?: string;
  roundOff?: string;
  grandTotal: string;
  upiQrData?: string | null;
  footerMessage?: string | null;
}

const encoder = new TextEncoder();

function textBytes(str: string): number[] {
  // Replace rupee symbol with "Rs." for legacy ESC/POS codepage compatibility
  const safe = str.replace(/₹/g, "Rs.").replace(/[^\x20-\x7E\n]/g, " ");
  return Array.from(encoder.encode(safe));
}

function wrapText(text: string, width: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [""];
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    if (!current) {
      current = w.slice(0, width);
    } else if (current.length + 1 + w.length <= width) {
      current = `${current} ${w}`;
    } else {
      lines.push(current);
      current = w.slice(0, width);
    }
  }
  if (current) lines.push(current);
  return lines;
}

function padTwoCol(left: string, right: string, width: number): string {
  const r = right.slice(0, width);
  const avail = Math.max(1, width - r.length);
  const l = left.slice(0, avail);
  const gap = Math.max(1, width - l.length - r.length);
  return `${l}${" ".repeat(gap)}${r}`;
}

/**
 * Encodes a voucher into raw ESC/POS bytes:
 * - `ESC @` init
 * - `ESC a n` alignment (0 left, 1 center, 2 right)
 * - `ESC E n` bold
 * - 48-col (80mm) or 32-col (58mm) word-wrapped 2-row item layout
 * - Native `GS ( k` QR code (Model 2)
 * - `GS V 66 0` feed & partial cut
 * - Optional `ESC p` cash drawer kick
 */
export function encodeVoucherToEscPos(
  doc: EscPosVoucherDoc,
  options: { widthMm?: 80 | 58; openCashDrawer?: boolean } = {},
): Uint8Array {
  const widthMm = options.widthMm ?? 80;
  const cols = widthMm === 58 ? 32 : 48;
  const divider = `${"-".repeat(cols)}\n`;
  const bytes: number[] = [];

  // Initialize printer (ESC @)
  bytes.push(0x1b, 0x40);

  // Header (centered, bold business name)
  bytes.push(0x1b, 0x61, 0x01); // center
  bytes.push(0x1b, 0x45, 0x01); // bold on
  for (const line of wrapText(doc.businessName, cols)) {
    bytes.push(...textBytes(`${line}\n`));
  }
  bytes.push(0x1b, 0x45, 0x00); // bold off
  if (doc.address) {
    for (const line of wrapText(doc.address, cols)) {
      bytes.push(...textBytes(`${line}\n`));
    }
  }
  if (doc.gstin) {
    bytes.push(...textBytes(`GSTIN: ${doc.gstin}\n`));
  }
  bytes.push(...textBytes(`${doc.documentTitle}\n`));
  bytes.push(...textBytes(divider));

  // Document metadata (left aligned)
  bytes.push(0x1b, 0x61, 0x00);
  bytes.push(
    ...textBytes(padTwoCol(`No: ${doc.voucherNumber}`, doc.date, cols) + "\n"),
  );
  if (doc.partyName) {
    for (const line of wrapText(`Party: ${doc.partyName}`, cols)) {
      bytes.push(...textBytes(`${line}\n`));
    }
  }
  bytes.push(...textBytes(divider));

  // 2-row item entries so long names never clip
  for (const item of doc.items) {
    for (const nameLine of wrapText(item.name, cols)) {
      bytes.push(...textBytes(`${nameLine}\n`));
    }
    const leftDetail =
      item.discount && item.discount !== "0.00"
        ? `  ${item.qty} x ${item.rate} (-${item.discount})`
        : `  ${item.qty} x ${item.rate}`;
    bytes.push(...textBytes(`${padTwoCol(leftDetail, item.total, cols)}\n`));
  }
  bytes.push(...textBytes(divider));

  // Totals
  bytes.push(...textBytes(`${padTwoCol("Subtotal", doc.subtotal, cols)}\n`));
  if (doc.discountTotal && doc.discountTotal !== "0.00") {
    bytes.push(
      ...textBytes(`${padTwoCol("Discount", `-${doc.discountTotal}`, cols)}\n`),
    );
  }
  if (doc.cgst && doc.cgst !== "0.00") {
    bytes.push(...textBytes(`${padTwoCol("CGST", doc.cgst, cols)}\n`));
  }
  if (doc.sgst && doc.sgst !== "0.00") {
    bytes.push(...textBytes(`${padTwoCol("SGST", doc.sgst, cols)}\n`));
  }
  if (doc.igst && doc.igst !== "0.00") {
    bytes.push(...textBytes(`${padTwoCol("IGST", doc.igst, cols)}\n`));
  }
  if (doc.roundOff && doc.roundOff !== "0.00") {
    bytes.push(...textBytes(`${padTwoCol("Round off", doc.roundOff, cols)}\n`));
  }
  bytes.push(0x1b, 0x45, 0x01); // bold on
  bytes.push(
    ...textBytes(`${padTwoCol("TOTAL", `Rs.${doc.grandTotal}`, cols)}\n`),
  );
  bytes.push(0x1b, 0x45, 0x00); // bold off
  bytes.push(...textBytes(divider));

  // Native ESC/POS QR code via GS ( k (Model 2)
  if (doc.upiQrData && doc.upiQrData.trim().length > 0) {
    const qrBytes = textBytes(doc.upiQrData.trim());
    const pL = (qrBytes.length + 3) & 0xff;
    const pH = ((qrBytes.length + 3) >> 8) & 0xff;
    bytes.push(0x1b, 0x61, 0x01); // center
    // Set QR model 2
    bytes.push(0x1d, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00);
    // Set module size (5)
    bytes.push(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, 0x05);
    // Error correction level M (49)
    bytes.push(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31);
    // Store data
    bytes.push(0x1d, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30, ...qrBytes);
    // Print QR
    bytes.push(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30);
    bytes.push(...textBytes("\nScan to pay via UPI\n"));
  }

  // Footer
  bytes.push(0x1b, 0x61, 0x01);
  if (doc.footerMessage) {
    for (const line of wrapText(doc.footerMessage, cols)) {
      bytes.push(...textBytes(`${line}\n`));
    }
  } else {
    bytes.push(...textBytes("Thank you for your business!\n"));
  }
  bytes.push(...textBytes("\n\n\n"));

  // Optional cash drawer kick (ESC p 0 25 250)
  if (options.openCashDrawer) {
    bytes.push(0x1b, 0x70, 0x00, 0x19, 0xfa);
  }

  // Feed & partial cut (GS V 66 0)
  bytes.push(0x1d, 0x56, 0x42, 0x00);

  return new Uint8Array(bytes);
}

export interface EscPosCapabilities {
  webSerial: boolean;
  webUsb: boolean;
  desktopBridge: boolean;
}

export function getEscPosCapabilities(): EscPosCapabilities {
  if (typeof window === "undefined") {
    return { webSerial: false, webUsb: false, desktopBridge: false };
  }
  const nav = window.navigator as Navigator & {
    serial?: unknown;
    usb?: unknown;
  };
  const win = window as Window & {
    __TAURI_INTERNALS__?: { invoke?: unknown };
  };
  return {
    webSerial: Boolean(nav.serial),
    webUsb: Boolean(nav.usb),
    desktopBridge: typeof win.__TAURI_INTERNALS__?.invoke === "function",
  };
}

export async function printRawEscPosViaSerial(
  bytes: Uint8Array,
  baudRate = 9600,
): Promise<{ ok: boolean; error?: string }> {
  if (typeof window === "undefined") {
    return { ok: false, error: "WebSerial is only available in the browser." };
  }
  const nav = window.navigator as Navigator & {
    serial?: {
      requestPort: () => Promise<{
        open: (opts: { baudRate: number }) => Promise<void>;
        close: () => Promise<void>;
        writable: WritableStream<Uint8Array> | null;
      }>;
    };
  };
  if (!nav.serial) {
    return {
      ok: false,
      error:
        "WebSerial is not supported in this browser. Use Exact PDF or Dynamic Print.",
    };
  }
  try {
    const port = await nav.serial.requestPort();
    await port.open({ baudRate });
    const writer = port.writable?.getWriter();
    if (!writer) {
      await port.close();
      return { ok: false, error: "Printer serial port is not writable." };
    }
    await writer.write(bytes);
    writer.releaseLock();
    await port.close();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not print to serial printer.",
    };
  }
}
