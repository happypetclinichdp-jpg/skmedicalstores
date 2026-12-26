import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import jsPDF from 'jspdf';
import { InventoryBatch, Product, Shop } from '../types';
import { formatPdfCurrency } from './exportUtils';

export type BarcodeSymbology = 'CODE128' | 'EAN13' | 'QR' | 'HYBRID';

export type LabelSheetPreset = 'a4_24' | 'a4_40' | 'thermal_50x25' | 'thermal_50x30';

export interface LabelPrintConfig {
  preset: LabelSheetPreset;
  symbology: BarcodeSymbology;
  showShopName: boolean;
  showPrice: boolean;
  showMrp: boolean;
  showBatchExpiry: boolean;
}

export interface LabelPrintEntry {
  product: Product;
  batch?: InventoryBatch | null;
  barcodeValue: string;
  copies: number;
}

export interface LabelPresetMeta {
  id: LabelSheetPreset;
  label: string;
  description: string;
  cols: number;
  rows: number;
  labelWidthMm: number;
  labelHeightMm: number;
  isThermal: boolean;
}

export const LABEL_PRESETS: Record<LabelSheetPreset, LabelPresetMeta> = {
  a4_24: {
    id: 'a4_24',
    label: 'A4 Sheet · 24/page',
    description: '3 × 8 grid · 64 × 33 mm',
    cols: 3,
    rows: 8,
    labelWidthMm: 64,
    labelHeightMm: 33,
    isThermal: false,
  },
  a4_40: {
    id: 'a4_40',
    label: 'A4 Compact · 40/page',
    description: '4 × 10 grid · 48 × 25 mm',
    cols: 4,
    rows: 10,
    labelWidthMm: 48,
    labelHeightMm: 25,
    isThermal: false,
  },
  thermal_50x25: {
    id: 'thermal_50x25',
    label: 'Thermal 50 × 25 mm',
    description: 'Standard barcode roll',
    cols: 1,
    rows: 1,
    labelWidthMm: 50,
    labelHeightMm: 25,
    isThermal: true,
  },
  thermal_50x30: {
    id: 'thermal_50x30',
    label: 'Thermal 50 × 30 mm',
    description: 'Tall pharmacy sticker',
    cols: 1,
    rows: 1,
    labelWidthMm: 50,
    labelHeightMm: 30,
    isThermal: true,
  },
};

function computeEan13CheckDigit(first12Digits: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = Number(first12Digits[i]) || 0;
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  return String((10 - (sum % 10)) % 10);
}

export function isValidEan13Input(value: string): boolean {
  const digits = value.trim();
  if (/^\d{12}$/.test(digits)) return true;
  if (/^\d{13}$/.test(digits)) {
    return computeEan13CheckDigit(digits.slice(0, 12)) === digits[12];
  }
  return false;
}

/**
 * Generates a unique, valid GS1 internal-use EAN-13 barcode (prefix 200) with modulo-10 check digit.
 */
export function generateEan13Barcode(existingBarcodes?: Set<string>): string {
  for (let attempt = 0; attempt < 40; attempt++) {
    // 200 (GS1 in-store prefix) + 9 numeric digits derived from timestamp & random
    const timePart = String(Date.now()).slice(-5);
    const randPart = String(Math.floor(1000 + Math.random() * 9000));
    const base12 = `200${timePart}${randPart}`;
    const candidate = `${base12}${computeEan13CheckDigit(base12)}`;
    if (!existingBarcodes || !existingBarcodes.has(candidate)) {
      return candidate;
    }
  }
  const fallback12 = `200${String(Math.floor(100000000 + Math.random() * 900000000))}`;
  return `${fallback12}${computeEan13CheckDigit(fallback12)}`;
}

/**
 * Builds the QR payload string in `barcode|batchNumber` format so Sales Billing's
 * packaging parser matches both the exact product and exact batch automatically.
 */
export function buildQrLabelPayload(barcodeValue: string, batchNumber?: string): string {
  const cleanCode = barcodeValue.trim();
  const cleanBatch = (batchNumber || '').trim();
  return cleanBatch ? `${cleanCode}|${cleanBatch}` : cleanCode;
}

/**
 * Renders a crisp high-DPI 1D barcode PNG data URL using JsBarcode.
 * Automatically falls back to CODE128 if the input does not satisfy EAN-13 digit/checksum rules.
 */
export function render1DBarcodeDataUrl(
  value: string,
  preferredFormat: 'CODE128' | 'EAN13' = 'CODE128'
): string {
  const clean = value.trim() || '000000';
  const canvas = document.createElement('canvas');
  const format =
    preferredFormat === 'EAN13' && isValidEan13Input(clean) ? 'EAN13' : 'CODE128';

  try {
    JsBarcode(canvas, clean, {
      format,
      lineColor: '#0f172a',
      background: '#ffffff',
      width: 2.2,
      height: 48,
      displayValue: false,
      margin: 4,
    });
    return canvas.toDataURL('image/png');
  } catch {
    // Final safe fallback to CODE128 with ASCII-safe characters
    const asciiSafe = clean.replace(/[^\x20-\x7E]/g, '') || '000000';
    JsBarcode(canvas, asciiSafe, {
      format: 'CODE128',
      lineColor: '#0f172a',
      background: '#ffffff',
      width: 2.2,
      height: 48,
      displayValue: false,
      margin: 4,
    });
    return canvas.toDataURL('image/png');
  }
}

/**
 * Renders a crisp 2D QR code PNG data URL using qrcode.
 */
export async function renderQrCodeDataUrl(payload: string): Promise<string> {
  const safe = payload.trim() || '000000';
  return QRCode.toDataURL(safe, {
    width: 240,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

function truncateText(text: string, maxChars: number): string {
  const clean = text.trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(1, maxChars - 1)).trim()}…`;
}

/**
 * Exports a print-ready millimeter-accurate PDF of custom barcode / QR labels
 * sized for A4 sticker sheets (24-up or 40-up) or Thermal roll printers (50×25mm / 50×30mm).
 */
export async function exportBarcodeLabelsPDF(
  entries: LabelPrintEntry[],
  shop: Shop,
  config: LabelPrintConfig
): Promise<number> {
  const validEntries = entries.filter((e) => e.copies > 0 && e.barcodeValue.trim().length > 0);
  if (validEntries.length === 0) return 0;

  const preset = LABEL_PRESETS[config.preset];

  // Pre-render unique barcode & QR images once per queue entry
  const assetCache = new Map<
    number,
    { barcodeImg?: string; qrImg?: string; effectiveValue: string }
  >();

  for (let i = 0; i < validEntries.length; i++) {
    const entry = validEntries[i];
    const effectiveValue = entry.barcodeValue.trim();
    let barcodeImg: string | undefined;
    let qrImg: string | undefined;

    if (config.symbology === 'CODE128' || config.symbology === 'EAN13' || config.symbology === 'HYBRID') {
      barcodeImg = render1DBarcodeDataUrl(
        effectiveValue,
        config.symbology === 'EAN13' ? 'EAN13' : 'CODE128'
      );
    }
    if (config.symbology === 'QR' || config.symbology === 'HYBRID') {
      const qrPayload = buildQrLabelPayload(effectiveValue, entry.batch?.batchNumber);
      qrImg = await renderQrCodeDataUrl(qrPayload);
    }
    assetCache.set(i, { barcodeImg, qrImg, effectiveValue });
  }

  // Expand copies into flat list of label slots
  const expanded: { entry: LabelPrintEntry; cacheIdx: number }[] = [];
  validEntries.forEach((entry, idx) => {
    const count = Math.min(200, Math.max(1, Math.floor(entry.copies)));
    for (let c = 0; c < count; c++) {
      expanded.push({ entry, cacheIdx: idx });
    }
  });

  const doc = preset.isThermal
    ? new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: [preset.labelWidthMm, preset.labelHeightMm],
      })
    : new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const gapX = preset.isThermal ? 0 : 3;
  const gapY = preset.isThermal ? 0 : 2.5;
  const gridWidth = preset.cols * preset.labelWidthMm + (preset.cols - 1) * gapX;
  const gridHeight = preset.rows * preset.labelHeightMm + (preset.rows - 1) * gapY;
  const startMarginX = preset.isThermal ? 0 : Math.max(4, (pageWidth - gridWidth) / 2);
  const startMarginY = preset.isThermal ? 0 : Math.max(6, (pageHeight - gridHeight) / 2);
  const perPage = preset.cols * preset.rows;

  expanded.forEach((slot, globalIdx) => {
    if (globalIdx > 0 && globalIdx % perPage === 0) {
      if (preset.isThermal) {
        doc.addPage([preset.labelWidthMm, preset.labelHeightMm], 'landscape');
      } else {
        doc.addPage('a4', 'portrait');
      }
    }

    const indexOnPage = globalIdx % perPage;
    const col = indexOnPage % preset.cols;
    const row = Math.floor(indexOnPage / preset.cols);
    const x = startMarginX + col * (preset.labelWidthMm + gapX);
    const y = startMarginY + row * (preset.labelHeightMm + gapY);
    const w = preset.labelWidthMm;
    const h = preset.labelHeightMm;
    const pad = preset.isThermal ? 1.8 : 2.2;
    const compact = h <= 26;

    // Subtle cut-guide border for A4 sticker sheets
    if (!preset.isThermal) {
      doc.setDrawColor(215, 222, 232);
      doc.setLineWidth(0.15);
      doc.roundedRect(x, y, w, h, 1.2, 1.2);
    }

    const { entry, cacheIdx } = slot;
    const assets = assetCache.get(cacheIdx)!;
    const sellingPrice = entry.batch?.sellingPrice || entry.product.sellingPrice || entry.product.mrp;
    const mrp = entry.batch?.mrp || entry.product.mrp;

    let cursorY = y + pad + (compact ? 2.1 : 2.6);

    // 1. Shop Name (optional)
    if (config.showShopName && shop.shopName) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(compact ? 5.2 : 6);
      doc.setTextColor(15, 118, 110);
      doc.text(truncateText(shop.shopName.toUpperCase(), compact ? 28 : 34), x + w / 2, cursorY, {
        align: 'center',
      });
      cursorY += compact ? 2.4 : 2.9;
    }

    // 2. Product Name + Pack Size
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(compact ? 6.4 : 7.4);
    doc.setTextColor(15, 23, 42);
    const titleText = entry.product.packSize
      ? `${entry.product.name} (${entry.product.packSize})`
      : entry.product.name;
    doc.text(truncateText(titleText, compact ? 26 : 34), x + w / 2, cursorY, {
      align: 'center',
    });
    cursorY += compact ? 1.3 : 1.8;

    // Reserve footer space for code text + batch/expiry + price
    const hasMetaLine = Boolean(
      config.showBatchExpiry && entry.batch?.batchNumber
    );
    const hasPriceLine = Boolean(config.showPrice || config.showMrp);
    const footerLines = 1 + (hasMetaLine ? 1 : 0) + (hasPriceLine ? 1 : 0);
    const footerHeight = footerLines * (compact ? 2.4 : 2.9) + 1.2;
    const graphicAvailH = Math.max(7, y + h - pad - footerHeight - cursorY);

    // 3. Barcode / QR Graphic
    if (config.symbology === 'QR' && assets.qrImg) {
      const qrSize = Math.min(graphicAvailH, w - pad * 2, compact ? 12 : 16);
      const qrX = x + (w - qrSize) / 2;
      const qrY = cursorY + (graphicAvailH - qrSize) / 2;
      doc.addImage(assets.qrImg, 'PNG', qrX, qrY, qrSize, qrSize);
    } else if (config.symbology === 'HYBRID' && assets.barcodeImg && assets.qrImg) {
      const qrSize = Math.min(graphicAvailH, compact ? 10.5 : 13.5);
      const innerW = w - pad * 2;
      const barW = Math.max(16, innerW - qrSize - 2);
      const barH = Math.min(graphicAvailH, compact ? 9.5 : 12.5);
      const barY = cursorY + (graphicAvailH - barH) / 2;
      const qrY = cursorY + (graphicAvailH - qrSize) / 2;
      doc.addImage(assets.barcodeImg, 'PNG', x + pad, barY, barW, barH);
      doc.addImage(assets.qrImg, 'PNG', x + w - pad - qrSize, qrY, qrSize, qrSize);
    } else if (assets.barcodeImg) {
      const barW = w - pad * 2 - 2;
      const barH = Math.min(graphicAvailH, compact ? 10 : 13.5);
      const barX = x + (w - barW) / 2;
      const barY = cursorY + (graphicAvailH - barH) / 2;
      doc.addImage(assets.barcodeImg, 'PNG', barX, barY, barW, barH);
    }

    // 4. Footer lines anchored neatly from bottom up
    let footY = y + h - pad - 0.5;

    if (hasPriceLine) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(compact ? 6.2 : 7.2);
      doc.setTextColor(15, 23, 42);
      const parts: string[] = [];
      if (config.showPrice) parts.push(`Price: ${formatPdfCurrency(sellingPrice)}`);
      if (config.showMrp && (!config.showPrice || Math.abs(mrp - sellingPrice) > 0.01)) {
        parts.push(`MRP: ${formatPdfCurrency(mrp)}`);
      } else if (config.showMrp && !config.showPrice) {
        parts.push(`MRP: ${formatPdfCurrency(mrp)}`);
      }
      doc.text(parts.join('  |  '), x + w / 2, footY, { align: 'center' });
      footY -= compact ? 2.5 : 3;
    }

    if (hasMetaLine && entry.batch) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(compact ? 5.2 : 6);
      doc.setTextColor(71, 85, 105);
      const expShort = entry.batch.expiryDate ? entry.batch.expiryDate.slice(0, 7) : '-';
      doc.text(`B: ${entry.batch.batchNumber}  |  Exp: ${expShort}`, x + w / 2, footY, {
        align: 'center',
      });
      footY -= compact ? 2.3 : 2.8;
    }

    // Human-readable barcode code string
    doc.setFont('courier', 'bold');
    doc.setFontSize(compact ? 5.8 : 6.6);
    doc.setTextColor(30, 41, 59);
    doc.text(truncateText(assets.effectiveValue, 26), x + w / 2, footY, { align: 'center' });
  });

  const dateStamp = new Date().toISOString().slice(0, 10);
  const safeShop = (shop.shopName || 'Clinic').replace(/[^a-zA-Z0-9_-]+/g, '_');
  doc.save(`${safeShop}_Barcode_Labels_${config.preset}_${dateStamp}.pdf`);
  return expanded.length;
}
