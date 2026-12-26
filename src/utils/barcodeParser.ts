import { InventoryBatch, Product } from '../types';
import { isBatchExpired } from './calculations';

export interface ParsedPackagingCode {
  raw: string;
  code: string;
  normalizedDigits?: string;
  gtin13?: string;
  batchHint?: string;
  expiryHint?: string;
  formatHint: 'gs1' | 'json' | 'url' | 'kv' | 'pipe' | 'plain';
}

export interface PackagingLookupResult {
  parsed: ParsedPackagingCode;
  matchedBy: 'barcode' | 'gtin' | 'batch' | 'name' | null;
  product: Product | null;
  recommendedBatch: InventoryBatch | null;
  availableBatches: InventoryBatch[];
  expiredOnly: boolean;
  outOfStock: boolean;
}

function normalizeCodeToken(value: string): string {
  return value.trim().toLowerCase().replace(/[\s-]+/g, '');
}

function extractDigits(value: string): string {
  return value.replace(/\D/g, '');
}

function deriveGtin13(digits: string): string | undefined {
  if (digits.length === 14 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  if (digits.length === 13) {
    return digits;
  }
  if (digits.length === 12) {
    return `0${digits}`;
  }
  return undefined;
}

function formatGs1Expiry(yymmdd: string): string | undefined {
  if (!/^\d{6}$/.test(yymmdd)) return undefined;
  const yy = Number(yymmdd.slice(0, 2));
  const mm = yymmdd.slice(2, 4);
  const dd = yymmdd.slice(4, 6);
  const year = 2000 + yy;
  const day = dd === '00' ? '28' : dd;
  return `${year}-${mm}-${day}`;
}

/**
 * Parses raw text decoded from product packaging QR codes, GS1-128 / DataMatrix labels,
 * and standard 1D barcodes (EAN-13, EAN-8, UPC-A, Code128, Code39).
 */
export function parsePackagingCode(rawInput: string): ParsedPackagingCode {
  // Strip GS1 symbology prefix (e.g., ]C1, ]d2, ]Q3) and leading/trailing whitespace
  const raw = rawInput.trim().replace(/^\](C1|d2|Q3|E0)/i, '').trim();

  // 1. JSON QR payload (e.g. {"barcode":"8901234567890","batch":"B2401"})
  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const code = String(
        parsed.barcode ||
          parsed.gtin ||
          parsed.ean ||
          parsed.sku ||
          parsed.code ||
          parsed.product ||
          ''
      ).trim();
      const batchHint = String(
        parsed.batch || parsed.batchNumber || parsed.lot || parsed.lotNumber || ''
      ).trim();
      const expiryHint = String(parsed.exp || parsed.expiry || parsed.expiryDate || '').trim();
      if (code || batchHint) {
        const effectiveCode = code || batchHint;
        const digits = extractDigits(effectiveCode);
        return {
          raw,
          code: effectiveCode,
          normalizedDigits: digits || undefined,
          gtin13: deriveGtin13(digits),
          batchHint: batchHint || undefined,
          expiryHint: expiryHint || undefined,
          formatHint: 'json',
        };
      }
    } catch {
      // Fall through to other formats
    }
  }

  // 2. URL QR payload (e.g. https://pharma.example/verify?gtin=890...&batch=B12)
  if (/^https?:\/\//i.test(raw)) {
    try {
      const url = new URL(raw);
      const paramCode =
        url.searchParams.get('barcode') ||
        url.searchParams.get('gtin') ||
        url.searchParams.get('ean') ||
        url.searchParams.get('code') ||
        url.searchParams.get('sku') ||
        url.searchParams.get('id');
      const paramBatch =
        url.searchParams.get('batch') ||
        url.searchParams.get('lot') ||
        url.searchParams.get('bn') ||
        undefined;
      const paramExp = url.searchParams.get('exp') || url.searchParams.get('expiry') || undefined;

      // Also check last numeric path segment (common in GS1 Digital Link: /01/08901234567890/10/BATCH)
      const gs1LinkMatch = url.pathname.match(/\/01\/(\d{8,14})(?:\/10\/([^/?#]+))?/i);
      const effectiveCode = (paramCode || gs1LinkMatch?.[1] || '').trim();
      const effectiveBatch = (paramBatch || gs1LinkMatch?.[2] || '').trim() || undefined;

      if (effectiveCode || effectiveBatch) {
        const finalCode = effectiveCode || effectiveBatch || raw;
        const digits = extractDigits(finalCode);
        return {
          raw,
          code: finalCode,
          normalizedDigits: digits || undefined,
          gtin13: deriveGtin13(digits),
          batchHint: effectiveBatch,
          expiryHint: paramExp?.trim() || undefined,
          formatHint: 'url',
        };
      }
    } catch {
      // Fall through
    }
  }

  // 3. GS1 bracketed Application Identifiers: (01)08901234567890(17)261231(10)BCH42
  const bracketGtin = raw.match(/\(01\)(\d{8,14})/);
  if (bracketGtin) {
    const gtin = bracketGtin[1];
    const bracketBatch = raw.match(/\(10\)([^\(\x1d\r\n]{1,24})/);
    const bracketExp = raw.match(/\(17\)(\d{6})/);
    return {
      raw,
      code: gtin,
      normalizedDigits: gtin,
      gtin13: deriveGtin13(gtin),
      batchHint: bracketBatch?.[1]?.trim() || undefined,
      expiryHint: bracketExp?.[1] ? formatGs1Expiry(bracketExp[1]) : undefined,
      formatHint: 'gs1',
    };
  }

  // 4. GS1 raw / FNC1-delimited pharma barcode: 01 + 14-digit GTIN + optional 17(YYMMDD) / 10(Batch)
  const rawGs1 = raw.match(/^01(\d{14})(.*)$/);
  if (rawGs1) {
    const gtin = rawGs1[1];
    const rest = rawGs1[2] || '';
    let batchHint: string | undefined;
    let expiryHint: string | undefined;

    // Split on ASCII GS (\x1d) if present
    const segments = rest.split('\x1d').filter(Boolean);
    const tail = segments[0] || rest;

    const expAndBatch = tail.match(/^17(\d{6})(?:10([A-Za-z0-9._/-]{1,24}))?/);
    if (expAndBatch) {
      expiryHint = formatGs1Expiry(expAndBatch[1]);
      if (expAndBatch[2]) batchHint = expAndBatch[2].trim();
    } else if (tail.startsWith('10') && tail.length > 2) {
      batchHint = tail.slice(2, 26).trim();
    }
    if (!batchHint && segments.length > 1) {
      const batchSeg = segments.find((s) => s.startsWith('10') && s.length > 2);
      if (batchSeg) batchHint = batchSeg.slice(2, 26).trim();
    }

    return {
      raw,
      code: gtin,
      normalizedDigits: gtin,
      gtin13: deriveGtin13(gtin),
      batchHint,
      expiryHint,
      formatHint: 'gs1',
    };
  }

  // 5. Pipe-delimited label: CODE|BATCH
  if (raw.includes('|')) {
    const [first, second] = raw.split('|').map((s) => s.trim());
    if (first) {
      const digits = extractDigits(first);
      return {
        raw,
        code: first,
        normalizedDigits: digits || undefined,
        gtin13: deriveGtin13(digits),
        batchHint: second || undefined,
        formatHint: 'pipe',
      };
    }
  }

  // 6. Multi-line or semicolon-delimited key: value packaging QR text
  if (/[:=]/.test(raw) && /[\n;,]/.test(raw)) {
    const pairs = raw.split(/[\r\n;]+/);
    let foundCode = '';
    let foundBatch = '';
    let foundName = '';
    for (const part of pairs) {
      const m = part.match(/^\s*([A-Za-z0-9 _-]+?)\s*[:=]\s*(.+?)\s*$/);
      if (!m) continue;
      const key = m[1].toLowerCase().trim();
      const val = m[2].trim();
      if (!val) continue;
      if (['barcode', 'gtin', 'ean', 'upc', 'sku', 'code'].includes(key) && !foundCode) {
        foundCode = val;
      } else if (['batch', 'batch no', 'batch number', 'lot', 'lot no', 'b.no'].includes(key) && !foundBatch) {
        foundBatch = val;
      } else if (['product', 'name', 'medicine', 'item'].includes(key) && !foundName) {
        foundName = val;
      }
    }
    if (foundCode || foundBatch || foundName) {
      const effective = foundCode || foundBatch || foundName;
      const digits = extractDigits(effective);
      return {
        raw,
        code: effective,
        normalizedDigits: digits || undefined,
        gtin13: deriveGtin13(digits),
        batchHint: foundBatch || undefined,
        formatHint: 'kv',
      };
    }
  }

  // 7. Plain 1D barcode / batch number / product name
  const digits = extractDigits(raw);
  return {
    raw,
    code: raw,
    normalizedDigits: digits.length >= 6 ? digits : undefined,
    gtin13: digits.length >= 12 ? deriveGtin13(digits) : undefined,
    formatHint: 'plain',
  };
}

/**
 * Matches a decoded packaging QR/barcode against the clinic's product catalog and inventory batches,
 * returning the matched product, FEFO recommended batch, and all available non-expired batches.
 */
export function resolvePackagingScan(
  rawInput: string,
  products: Product[],
  batches: InventoryBatch[]
): PackagingLookupResult {
  const parsed = parsePackagingCode(rawInput);
  const codeNorm = normalizeCodeToken(parsed.code);
  const batchNorm = parsed.batchHint ? normalizeCodeToken(parsed.batchHint) : '';
  const digits = parsed.normalizedDigits || '';
  const gtin13 = parsed.gtin13 || '';

  const productById = new Map<string, Product>();
  for (const p of products) productById.set(p.id, p);

  let matchedProduct: Product | null = null;
  let matchedBy: PackagingLookupResult['matchedBy'] = null;
  let directBatch: InventoryBatch | undefined;

  // 1. Exact barcode match (normalized)
  matchedProduct =
    products.find((p) => p.barcode && normalizeCodeToken(p.barcode) === codeNorm) || null;
  if (matchedProduct) {
    matchedBy = 'barcode';
  }

  // 2. GTIN-14 <-> EAN-13 / UPC-A numeric equivalence match
  if (!matchedProduct && (gtin13 || digits.length >= 8)) {
    matchedProduct =
      products.find((p) => {
        if (!p.barcode) return false;
        const pDigits = extractDigits(p.barcode);
        if (!pDigits) return false;
        if (digits && pDigits === digits) return true;
        const pGtin13 = deriveGtin13(pDigits);
        return Boolean(gtin13 && pGtin13 && pGtin13 === gtin13);
      }) || null;
    if (matchedProduct) {
      matchedBy = 'gtin';
    }
  }

  // 3. Exact batch number match (either from parsed.batchHint or parsed.code)
  if (!matchedProduct) {
    const candidateTokens = [batchNorm, codeNorm].filter(Boolean);
    const matchedBatches = batches.filter((b) =>
      candidateTokens.includes(normalizeCodeToken(b.batchNumber))
    );
    if (matchedBatches.length > 0) {
      directBatch =
        matchedBatches.find((b) => b.quantity > 0 && !isBatchExpired(b.expiryDate)) ||
        matchedBatches.find((b) => b.quantity > 0) ||
        matchedBatches[0];
      matchedProduct = productById.get(directBatch.productId) || null;
      matchedBy = 'batch';
    }
  }

  // 4. Fallback: exact product name match (case-insensitive)
  if (!matchedProduct) {
    const rawLower = parsed.code.trim().toLowerCase();
    matchedProduct =
      products.find((p) => p.name.trim().toLowerCase() === rawLower) || null;
    if (matchedProduct) {
      matchedBy = 'name';
    }
  }

  if (!matchedProduct && !directBatch) {
    return {
      parsed,
      matchedBy: null,
      product: null,
      recommendedBatch: null,
      availableBatches: [],
      expiredOnly: false,
      outOfStock: false,
    };
  }

  const targetProductId = matchedProduct?.id || directBatch?.productId || '';
  const productBatches = batches
    .filter((b) => b.productId === targetProductId && b.quantity > 0)
    .sort((a, b) => (a.expiryDate || '9999-12-31').localeCompare(b.expiryDate || '9999-12-31'));

  const validBatches = productBatches.filter((b) => !isBatchExpired(b.expiryDate));
  const expiredOnly = productBatches.length > 0 && validBatches.length === 0;
  const outOfStock = productBatches.length === 0;

  let recommendedBatch: InventoryBatch | null = null;
  if (batchNorm) {
    recommendedBatch =
      validBatches.find((b) => normalizeCodeToken(b.batchNumber) === batchNorm) ||
      productBatches.find((b) => normalizeCodeToken(b.batchNumber) === batchNorm) ||
      null;
  }
  if (!recommendedBatch && directBatch && directBatch.quantity > 0) {
    recommendedBatch = directBatch;
  }
  if (!recommendedBatch) {
    recommendedBatch = validBatches[0] || productBatches[0] || null;
  }

  return {
    parsed,
    matchedBy,
    product: matchedProduct,
    recommendedBatch,
    availableBatches: validBatches,
    expiredOnly,
    outOfStock,
  };
}
