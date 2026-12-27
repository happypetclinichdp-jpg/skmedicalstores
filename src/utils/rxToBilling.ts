import { InventoryBatch, Product, VetPrescriptionItem } from '../types';
import { isBatchExpired } from './calculations';
import type { PendingBillingPayload, PendingBillingServiceItem } from '../components/BillingView';
import type { ClinicFeePreset } from './clinicFeePresets';

const IGNORED_RX_TOKENS = new Set([
  'tab',
  'tabs',
  'tablet',
  'tablets',
  'cap',
  'caps',
  'capsule',
  'inj',
  'injection',
  'bolus',
  'bol',
  'syrup',
  'syr',
  'susp',
  'suspension',
  'oral',
  'liquid',
  'powder',
  'pwd',
  'gel',
  'cream',
  'ointment',
  'spray',
  'drops',
  'drop',
  'vial',
  'bottle',
  'vet',
  'veterinary',
  'solution',
  'sol',
  'forte',
  'plus',
  'ds',
  'mg',
  'ml',
  'gm',
  'kg',
  'mcg',
  'iu',
]);

function normalizeText(value: string | undefined): string {
  return (value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMeaningfulTokens(value: string): string[] {
  return normalizeText(value)
    .split(' ')
    .filter((tok) => tok.length >= 3 && !IGNORED_RX_TOKENS.has(tok) && !/^\d+$/.test(tok));
}

function pickBestFefoBatch(productId: string, batches: InventoryBatch[]): InventoryBatch | null {
  const candidates = batches
    .filter((b) => b.productId === productId && b.quantity > 0 && !isBatchExpired(b.expiryDate))
    .sort((a, b) => (a.expiryDate || '9999-12-31').localeCompare(b.expiryDate || '9999-12-31'));
  return candidates[0] || null;
}

export interface RxBillingInput {
  rxCode?: string;
  patientName?: string;
  customerId?: string;
  ownerName?: string;
  ownerMobile?: string;
  villageTown?: string;
  items: VetPrescriptionItem[];
  products: Product[];
  batches: InventoryBatch[];
  consultationFeePreset?: ClinicFeePreset | null;
}

export function buildPendingBillingFromRx(input: RxBillingInput): PendingBillingPayload {
  const validRxItems = input.items.filter((item) => item.medicineName.trim().length > 0);
  const activeProducts = input.products.filter((p) => p.active);

  // Precompute live FEFO batch per product for speed
  const bestBatchByProductId = new Map<string, InventoryBatch>();
  for (const p of activeProducts) {
    const fefo = pickBestFefoBatch(p.id, input.batches);
    if (fefo) {
      bestBatchByProductId.set(p.id, fefo);
    }
  }

  const qtyByBatchId = new Map<string, { batch: InventoryBatch; qty: number }>();
  const matchedNames: string[] = [];
  const unmatchedNames: string[] = [];

  for (const item of validRxItems) {
    const normMed = normalizeText(item.medicineName);
    const normGeneric = normalizeText(item.genericOrBrand);
    const medTokens = Array.from(
      new Set([
        ...extractMeaningfulTokens(item.medicineName),
        ...extractMeaningfulTokens(item.genericOrBrand),
      ])
    );

    let bestScore = 0;
    let bestProduct: Product | null = null;
    let bestBatch: InventoryBatch | null = null;

    for (const product of activeProducts) {
      const fefo = bestBatchByProductId.get(product.id);
      if (!fefo) continue;

      const normProdName = normalizeText(product.name);
      const prodHaystack = normalizeText(
        `${product.name} ${product.medicineType} ${product.manufacturer}`
      );
      let score = 0;

      if (normMed && normProdName === normMed) {
        score += 120;
      } else if (normMed.length >= 4 && normProdName.includes(normMed)) {
        score += 75;
      } else if (normProdName.length >= 4 && normMed.includes(normProdName)) {
        score += 65;
      }

      if (normGeneric.length >= 4) {
        if (prodHaystack.includes(normGeneric)) {
          score += 50;
        }
      }

      if (medTokens.length > 0) {
        const prodTokens = new Set(extractMeaningfulTokens(prodHaystack));
        let tokenHits = 0;
        for (const tok of medTokens) {
          if (prodTokens.has(tok) || prodHaystack.includes(tok)) {
            tokenHits++;
          }
        }
        if (tokenHits > 0) {
          score += tokenHits * 18;
          if (tokenHits === medTokens.length) score += 20;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestProduct = product;
        bestBatch = fefo;
      }
    }

    // Require at least one solid token or phrase hit to avoid bogus matches
    if (bestProduct && bestBatch && bestScore >= 18) {
      const existing = qtyByBatchId.get(bestBatch.id);
      if (existing) {
        existing.qty = Math.min(bestBatch.quantity, existing.qty + 1);
      } else {
        qtyByBatchId.set(bestBatch.id, { batch: bestBatch, qty: 1 });
      }
      matchedNames.push(item.medicineName.trim());
    } else {
      unmatchedNames.push(item.medicineName.trim());
    }
  }

  const rxTag = input.rxCode ? `Rx ${input.rxCode}` : 'Prescription';
  const patientTag = input.patientName?.trim() ? ` (${input.patientName.trim()})` : '';
  const totalCount = validRxItems.length;
  const matchedCount = matchedNames.length;
  const feePreset =
    input.consultationFeePreset && input.consultationFeePreset.fee >= 0
      ? input.consultationFeePreset
      : null;

  const services: PendingBillingServiceItem[] = feePreset
    ? [
        {
          id: `rx_fee_${feePreset.id}`,
          name: input.patientName?.trim()
            ? `${feePreset.name} (${input.patientName.trim()})`
            : feePreset.name,
          fee: feePreset.fee,
          code: feePreset.code,
          kind: 'vet_consultation',
        },
      ]
    : [];

  const feeTag = feePreset ? ` + ${feePreset.name} (₹${feePreset.fee})` : '';

  let sourceLabel = '';
  if (totalCount === 0) {
    sourceLabel = feePreset
      ? `Added ${feePreset.name} (₹${feePreset.fee}) for ${rxTag}${patientTag}. Add medicines manually.`
      : `Opened Billing for ${rxTag}${patientTag}. Add medicines manually.`;
  } else if (matchedCount === totalCount) {
    sourceLabel = `Loaded ${matchedCount} ${matchedCount === 1 ? 'medicine' : 'medicines'}${feeTag} from ${rxTag}${patientTag} — ready to pay.`;
  } else if (matchedCount > 0) {
    sourceLabel = `Loaded ${matchedCount} of ${totalCount} medicines${feeTag} from ${rxTag}${patientTag}. Not matched in stock: ${unmatchedNames.join(', ')}.`;
  } else {
    sourceLabel = feePreset
      ? `Added ${feePreset.name} (₹${feePreset.fee}) for ${rxTag}${patientTag} with owner prefilled. Not matched in stock: ${unmatchedNames.join(', ')}.`
      : `Opened Billing for ${rxTag}${patientTag} with owner prefilled. Not matched in stock: ${unmatchedNames.join(', ')}.`;
  }

  const hasCustomer = Boolean(
    input.customerId?.trim() || input.ownerName?.trim() || input.ownerMobile?.trim()
  );

  return {
    sourceLabel,
    items: Array.from(qtyByBatchId.values()),
    services: services.length > 0 ? services : undefined,
    customer: hasCustomer
      ? {
          customerId: input.customerId?.trim() || undefined,
          name: input.ownerName?.trim() || undefined,
          mobile: input.ownerMobile?.trim() || undefined,
          villageTown: input.villageTown?.trim() || undefined,
        }
      : undefined,
  };
}
