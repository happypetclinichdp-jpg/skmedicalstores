import { InventoryBatch, Product } from '../types';
import { isBatchExpired } from './calculations';

export type VoiceActionType = 'add' | 'remove' | 'clear_cart' | 'set_payment';

export interface VoiceProductCandidate {
  product: Product;
  batch: InventoryBatch | null;
  score: number;
  expiredOnly: boolean;
}

export interface ParsedVoiceCommand {
  rawSegment: string;
  action: VoiceActionType;
  query: string;
  quantity: number;
  paymentMode?: 'Cash' | 'UPI' | 'Credit' | 'Split';
}

const NUMBER_WORDS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  single: 1,
  two: 2,
  couple: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  dozen: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  // Common Indian English / Telugu phonetic variants
  okati: 1,
  oka: 1,
  rendu: 2,
  moodu: 3,
  nalugu: 4,
  aidu: 5,
  'ఒకటి': 1,
  'ఒక': 1,
  'రెండు': 2,
  'మూడు': 3,
  'నాలుగు': 4,
  'ఐదు': 5,
  'ఆరు': 6,
  'ఏడు': 7,
  'ఎనిమిది': 8,
  'తొమ్మిది': 9,
  'పది': 10,
};

const UNIT_STOPWORDS = new Set([
  'bottle',
  'bottles',
  'strip',
  'strips',
  'vial',
  'vials',
  'tablet',
  'tablets',
  'tab',
  'tabs',
  'capsule',
  'capsules',
  'pack',
  'packs',
  'packet',
  'packets',
  'box',
  'boxes',
  'tube',
  'tubes',
  'piece',
  'pieces',
  'pcs',
  'pc',
  'unit',
  'units',
  'no',
  'nos',
  'number',
  'numbers',
  'qty',
  'quantity',
  'of',
  'please',
  'medicine',
  'item',
  'items',
  'to',
  'cart',
  'bill',
  'invoice',
  'the',
]);

export function normalizeVoiceText(text: string): string {
  return text
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\u0C00-\u0C7F\s.+-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseQuantityToken(token: string): number | null {
  if (/^\d+$/.test(token)) {
    const n = parseInt(token, 10);
    if (n >= 1 && n <= 999) return n;
  }
  if (token in NUMBER_WORDS) {
    return NUMBER_WORDS[token];
  }
  return null;
}

/**
 * Parse a spoken billing utterance into one or more structured voice commands.
 * Supports multi-item speech like "add 2 Meloxicam and 3 Calcium bolus",
 * "remove Ivermectin", "payment UPI", or "clear bill".
 */
export function parseVoiceUtterance(transcript: string): ParsedVoiceCommand[] {
  const cleaned = normalizeVoiceText(transcript);
  if (!cleaned) return [];

  // Check whole-utterance utility commands first
  if (
    /^(clear|empty|reset)\s+(the\s+)?(cart|bill|items|invoice|all)$/.test(cleaned) ||
    cleaned === 'clear bill' ||
    cleaned === 'clear cart'
  ) {
    return [{ rawSegment: transcript.trim(), action: 'clear_cart', query: '', quantity: 0 }];
  }

  // Payment mode voice commands
  const paymentMatch = cleaned.match(
    /^(?:set\s+|change\s+|switch\s+|select\s+|pay\s+(?:by\s+|via\s+|with\s+)?|payment\s+(?:mode\s+)?)?(cash|upi|credit|split)(?:\s+payment|\s+mode)?$/
  );
  if (paymentMatch) {
    const rawMode = paymentMatch[1];
    const modeMap: Record<string, 'Cash' | 'UPI' | 'Credit' | 'Split'> = {
      cash: 'Cash',
      upi: 'UPI',
      credit: 'Credit',
      split: 'Split',
    };
    return [
      {
        rawSegment: transcript.trim(),
        action: 'set_payment',
        query: rawMode,
        quantity: 0,
        paymentMode: modeMap[rawMode],
      },
    ];
  }

  // Split multi-item utterances ("2 Meloxicam and 3 Ivermectin", "Albomar, Calcium")
  const rawSegments = cleaned
    .split(/\s+(?:and|plus|also|then)\s+|[,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const commands: ParsedVoiceCommand[] = [];

  for (const seg of rawSegments) {
    let working = seg;
    let action: VoiceActionType = 'add';

    // Detect leading action verb
    if (/^(remove|delete|drop|minus|cancel)\b/.test(working)) {
      action = 'remove';
      working = working.replace(/^(remove|delete|drop|minus|cancel)\s*/, '').trim();
    } else if (/^(add|put|give|bill|include|order|take|need|want|get)\b/.test(working)) {
      action = 'add';
      working = working.replace(/^(add|put|give|bill|include|order|take|need|want|get)\s*/, '').trim();
    }

    // Remove trailing "to cart" / "from cart" / "in bill"
    working = working.replace(/\b(?:to|from|in|into|on)\s+(?:the\s+)?(?:cart|bill|invoice)\b/g, '').trim();

    if (!working) continue;

    // Handle "half dozen"
    let quantity = 1;
    let qtyFound = false;

    if (/\bhalf\s+a?\s*dozen\b/.test(working)) {
      quantity = 6;
      qtyFound = true;
      working = working.replace(/\bhalf\s+a?\s*dozen\b/, '').trim();
    }

    const tokens = working.split(/\s+/).filter(Boolean);

    // 1. Check leading quantity: "2 meloxicam", "three bottles calcium", "2x albomar"
    if (!qtyFound && tokens.length >= 2) {
      const firstClean = tokens[0].replace(/x$/i, '');
      const leadQty = parseQuantityToken(firstClean);
      if (leadQty !== null) {
        quantity = leadQty;
        qtyFound = true;
        tokens.shift();
        // Skip optional "x" or unit word immediately following quantity
        if (tokens[0] === 'x') tokens.shift();
        if (tokens.length >= 2 && UNIT_STOPWORDS.has(tokens[0])) {
          tokens.shift();
        }
      }
    }

    // 2. Check trailing quantity: "meloxicam 3", "meloxicam qty 2", "meloxicam 2 bottles"
    if (!qtyFound && tokens.length >= 2) {
      let lastIdx = tokens.length - 1;
      // Strip trailing unit word if preceded by a quantity
      if (UNIT_STOPWORDS.has(tokens[lastIdx]) && lastIdx >= 1) {
        const beforeUnit = parseQuantityToken(tokens[lastIdx - 1].replace(/^x/i, ''));
        if (beforeUnit !== null) {
          quantity = beforeUnit;
          qtyFound = true;
          tokens.splice(lastIdx - 1, 2);
          lastIdx = tokens.length - 1;
          if (lastIdx >= 0 && (tokens[lastIdx] === 'x' || tokens[lastIdx] === 'qty' || tokens[lastIdx] === 'quantity')) {
            tokens.pop();
          }
        }
      }
      if (!qtyFound && tokens.length >= 2) {
        const tailClean = tokens[tokens.length - 1].replace(/^x/i, '');
        // Avoid misinterpreting dosage numbers like "100 ml" or "500 mg" as quantity
        const prev = tokens[tokens.length - 2];
        const tailQty = parseQuantityToken(tailClean);
        if (
          tailQty !== null &&
          tailQty <= 50 &&
          !/^(ml|mg|gm|g|kg|l|ltr|iu|mcg|%)$/.test(prev)
        ) {
          // Only treat trailing plain number as qty if it is <= 50 and not a common dosage (100, 250, 500)
          quantity = tailQty;
          qtyFound = true;
          tokens.pop();
          if (
            tokens.length >= 1 &&
            (tokens[tokens.length - 1] === 'x' ||
              tokens[tokens.length - 1] === 'qty' ||
              tokens[tokens.length - 1] === 'quantity' ||
              tokens[tokens.length - 1] === 'times')
          ) {
            tokens.pop();
          }
        }
      }
    }

    // Remove stray filler words at edges
    while (tokens.length > 1 && UNIT_STOPWORDS.has(tokens[0])) {
      tokens.shift();
    }
    while (tokens.length > 1 && UNIT_STOPWORDS.has(tokens[tokens.length - 1])) {
      tokens.pop();
    }

    const query = tokens.join(' ').trim();
    if (!query) continue;

    commands.push({
      rawSegment: seg,
      action,
      query,
      quantity,
    });
  }

  return commands;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

function tokenSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (!a || !b) return 0;
  if (b.startsWith(a) && a.length >= 3) {
    return 0.88 + 0.1 * (a.length / b.length);
  }
  if (a.startsWith(b) && b.length >= 3) {
    return 0.85 + 0.1 * (b.length / a.length);
  }
  if (b.includes(a) && a.length >= 4) {
    return 0.8;
  }
  const dist = levenshtein(a, b);
  const maxLen = Math.max(a.length, b.length);
  return Math.max(0, 1 - dist / maxLen);
}

function scoreProductMatch(query: string, product: Product): number {
  const qNorm = normalizeVoiceText(query);
  const nameNorm = normalizeVoiceText(product.name);
  const fullNorm = normalizeVoiceText(
    `${product.name} ${product.manufacturer} ${product.packSize} ${product.medicineType}`
  );

  if (!qNorm || !nameNorm) return 0;

  // 1. Exact product name match
  if (qNorm === nameNorm) return 1.0;

  // 2. Exact barcode match (if spoken as digits)
  if (product.barcode && normalizeVoiceText(product.barcode) === qNorm) return 1.0;

  // 3. Direct substring containment against product name
  if (nameNorm.includes(qNorm) && qNorm.length >= 3) {
    const coverage = qNorm.length / nameNorm.length;
    return Math.min(0.96, 0.8 + coverage * 0.16);
  }
  if (qNorm.includes(nameNorm) && nameNorm.length >= 4) {
    return 0.88;
  }

  // 4. Token-level fuzzy matching (handles Web Speech API phonetic quirks on vet drug names)
  const qTokens = qNorm.split(/\s+/).filter((t) => t.length >= 2);
  const nameTokens = nameNorm.split(/\s+/).filter((t) => t.length >= 2);
  const fullTokens = fullNorm.split(/\s+/).filter((t) => t.length >= 2);

  if (qTokens.length === 0 || nameTokens.length === 0) return 0;

  let totalScore = 0;
  let nameHits = 0;

  for (const qt of qTokens) {
    let bestName = 0;
    for (const nt of nameTokens) {
      const sim = tokenSimilarity(qt, nt);
      if (sim > bestName) bestName = sim;
    }

    let bestFull = bestName;
    if (bestName < 0.75) {
      for (const ft of fullTokens) {
        const sim = tokenSimilarity(qt, ft) * 0.85;
        if (sim > bestFull) bestFull = sim;
      }
    }

    if (bestName >= 0.65) nameHits += 1;
    totalScore += bestFull;
  }

  const avgTokenScore = totalScore / qTokens.length;

  // Compact string phonetic check (e.g. "iver mectin" vs "ivermectin")
  const qCompact = qNorm.replace(/\s+/g, '');
  const nameCompact = nameNorm.replace(/\s+/g, '');
  const compactSim = tokenSimilarity(qCompact, nameCompact);

  const combined = Math.max(avgTokenScore, compactSim);

  // Small boost if all spoken words hit the product name itself
  const bonus = nameHits === qTokens.length ? 0.04 : 0;
  return Math.min(0.95, combined + bonus);
}

/**
 * Find the best matching veterinary products and their FEFO non-expired batch for a spoken query.
 */
export function matchVoiceProduct(
  query: string,
  products: Product[],
  batches: InventoryBatch[]
): VoiceProductCandidate[] {
  const candidates: VoiceProductCandidate[] = [];

  for (const product of products) {
    if (!product.active) continue;
    const score = scoreProductMatch(query, product);
    if (score < 0.48) continue;

    // Pick FEFO (earliest expiry) non-expired batch with available stock
    const prodBatches = batches
      .filter((b) => b.productId === product.id && b.quantity > 0)
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

    const validBatch = prodBatches.find((b) => !isBatchExpired(b.expiryDate)) || null;
    const expiredOnly = !validBatch && prodBatches.length > 0;

    candidates.push({
      product,
      batch: validBatch,
      score,
      expiredOnly,
    });
  }

  candidates.sort((a, b) => {
    if (Math.abs(b.score - a.score) > 0.03) return b.score - a.score;
    // Tie-break: prefer products with valid in-stock batch
    const aHas = a.batch ? 1 : 0;
    const bHas = b.batch ? 1 : 0;
    if (bHas !== aHas) return bHas - aHas;
    return b.product.totalStock - a.product.totalStock;
  });

  return candidates.slice(0, 5);
}
