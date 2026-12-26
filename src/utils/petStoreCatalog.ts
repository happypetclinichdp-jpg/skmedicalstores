import { Product, ProductCategory, PurchaseInvoice, SalesInvoice } from '../types';
import { PurchaseLineInput } from './calculations';

export type PetCatalogSection = 'pet_foods' | 'pet_accessories';
export type SalesInvoiceOrigin =
  | 'vet_pharmacy'
  | 'pet_store'
  | 'grooming'
  | 'consultation'
  | 'combined';
export type PurchaseInvoiceOrigin = 'vet_pharmacy' | 'pet_store' | 'combined';

const PET_FOOD_REGEX =
  /\b(food|treat|treats|kibble|biscuit|chew|chews|gravy|diet|pouch|pouches|jerky|nutrition|meal|milk replacer|starter|puppy food|kitten food|dog food|cat food|wet food|dry food|pellet|feed|royal canin|pedigree|drools|whiskas|me-o|jerhigh)\b/i;

const PET_GROOMING_REGEX =
  /\b(shampoo|conditioner|brush|comb|nail clipper|grooming|tick bath|paw balm|coat spray|de-shed)\b/i;

const GROOMING_SERVICE_NAME_REGEX =
  /^(pet\s+)?grooming\b|pet grooming|basic bath\s*&\s*brush|full grooming|anti-tick\s*&\s*flea spa|puppy\s*&\s*kitten gentle care|nail,\s*ear\s*&\s*hygiene/i;

const CONSULTATION_SERVICE_NAME_REGEX =
  /^(opd\s+)?(vet(erinary)?\s+)?consultation\b|^follow-up checkup\b|^vaccination consultation|^farm\s*\/\s*home visit consultation|^emergency\s*\/\s*night consultation|^online audio\s*\/\s*video consultation|^custom consultation fee\b/i;

export function isGroomingServiceItem(
  item: Pick<
    SalesInvoice['items'][number],
    'productId' | 'batchId' | 'productName' | 'hsnCode' | 'batchNumber'
  >
): boolean {
  if (item.hsnCode === '9997') return true;
  if (/^(svc_)?(groom|grm)_/i.test(item.productId || '')) return true;
  if (/^(svc_)?(groom|grm)_/i.test(item.batchId || '')) return true;
  if (/^GRM[-_]/i.test(item.batchNumber || '')) return true;
  if (GROOMING_SERVICE_NAME_REGEX.test(item.productName || '')) return true;
  if (
    /^svc_/i.test(item.productId || '') &&
    /\bgroom(ing)?\b|\bbath\b|\bspa\b|\bhaircut\b/i.test(item.productName || '')
  ) {
    return true;
  }
  return false;
}

export function isConsultationServiceItem(
  item: Pick<
    SalesInvoice['items'][number],
    'productId' | 'batchId' | 'productName' | 'hsnCode' | 'batchNumber'
  >
): boolean {
  if (item.hsnCode === '9993') return true;
  if (/^(svc_)?(consult|con)_/i.test(item.productId || '')) return true;
  if (/^(svc_)?(consult|con)_/i.test(item.batchId || '')) return true;
  if (/^CON[-_]/i.test(item.batchNumber || '')) return true;
  if (CONSULTATION_SERVICE_NAME_REGEX.test(item.productName || '')) return true;
  if (
    /^svc_/i.test(item.productId || '') &&
    /\bconsult(ation)?\b|\bfollow-up\b/i.test(item.productName || '')
  ) {
    return true;
  }
  return false;
}

export function invoiceHasGroomingService(inv: Pick<SalesInvoice, 'items'>): boolean {
  return (inv.items || []).some((item) => isGroomingServiceItem(item));
}

export function invoiceHasConsultationService(inv: Pick<SalesInvoice, 'items'>): boolean {
  return (inv.items || []).some((item) => isConsultationServiceItem(item));
}

export function isPetFoodProduct(p: Pick<Product, 'active' | 'category' | 'medicineType' | 'name' | 'packSize'>): boolean {
  if (!p.active) return false;
  if (p.medicineType === 'Pet Food & Treats') return true;
  if (p.category === 'pet_accessories' || p.category === 'dog_cat') {
    return PET_FOOD_REGEX.test(`${p.name} ${p.medicineType} ${p.packSize}`);
  }
  return false;
}

export function isPetAccessoryProduct(p: Pick<Product, 'active' | 'category' | 'medicineType' | 'name' | 'packSize'>): boolean {
  if (!p.active) return false;
  if (isPetFoodProduct(p)) return false;
  return (
    p.category === 'pet_accessories' ||
    p.medicineType === 'Pet Accessory' ||
    p.medicineType === 'Grooming & Shampoo'
  );
}

export function isAnyPetStoreProduct(p: Pick<Product, 'active' | 'category' | 'medicineType' | 'name' | 'packSize'>): boolean {
  return isPetFoodProduct(p) || isPetAccessoryProduct(p);
}

export interface SalesInvoiceCategoryFlags {
  hasVetPharmacy: boolean;
  hasPetStore: boolean;
  hasGrooming: boolean;
  hasConsultation: boolean;
  origin: SalesInvoiceOrigin;
}

export function getSalesInvoiceCategories(
  inv: Pick<SalesInvoice, 'items'>,
  productByIdMap: Map<string, Product>
): SalesInvoiceCategoryFlags {
  let hasGrooming = false;
  let hasConsultation = false;
  let hasPetStore = false;
  let hasVetPharmacy = false;

  for (const item of inv.items || []) {
    if (isGroomingServiceItem(item)) {
      hasGrooming = true;
      continue;
    }
    if (isConsultationServiceItem(item)) {
      hasConsultation = true;
      continue;
    }
    const prod = productByIdMap.get(item.productId);
    const isPetItem = prod
      ? isAnyPetStoreProduct(prod)
      : item.category === 'pet_accessories' ||
        (item.category === 'dog_cat' && PET_FOOD_REGEX.test(item.productName));

    if (isPetItem) {
      hasPetStore = true;
    } else {
      hasVetPharmacy = true;
    }
  }

  const activeCategoryCount = [
    hasGrooming,
    hasConsultation,
    hasPetStore,
    hasVetPharmacy,
  ].filter(Boolean).length;

  let origin: SalesInvoiceOrigin;
  if (activeCategoryCount > 1) {
    origin = 'combined';
  } else if (hasConsultation) {
    origin = 'consultation';
  } else if (hasGrooming) {
    origin = 'grooming';
  } else if (hasPetStore) {
    origin = 'pet_store';
  } else {
    origin = 'vet_pharmacy';
  }

  return { hasVetPharmacy, hasPetStore, hasGrooming, hasConsultation, origin };
}

export function classifySalesInvoice(
  inv: Pick<SalesInvoice, 'items'>,
  productByIdMap: Map<string, Product>
): SalesInvoiceOrigin {
  return getSalesInvoiceCategories(inv, productByIdMap).origin;
}

export function classifyPurchaseInvoice(
  inv: Pick<PurchaseInvoice, 'items'>,
  productByIdMap: Map<string, Product>
): PurchaseInvoiceOrigin {
  let hasPetStore = false;
  let hasVetMedicine = false;

  for (const item of inv.items || []) {
    const prod = item.productId ? productByIdMap.get(item.productId) : undefined;
    const text = `${item.itemName || ''} ${item.pack || ''}`;
    const isPetItem = prod
      ? isAnyPetStoreProduct(prod)
      : item.category === 'pet_accessories' ||
        ((item.category === 'dog_cat' || !item.category) &&
          (PET_FOOD_REGEX.test(text) || PET_GROOMING_REGEX.test(text)));

    if (isPetItem) {
      hasPetStore = true;
    } else {
      hasVetMedicine = true;
    }
  }

  if (hasPetStore && hasVetMedicine) return 'combined';
  if (hasPetStore) return 'pet_store';
  return 'vet_pharmacy';
}

export function inferMedicineTypeForPurchase(
  category: ProductCategory,
  itemName: string,
  pack?: string
): string {
  const text = `${itemName} ${pack || ''}`;
  if (category === 'pet_accessories') {
    if (PET_FOOD_REGEX.test(text)) return 'Pet Food & Treats';
    if (PET_GROOMING_REGEX.test(text)) return 'Grooming & Shampoo';
    return 'Pet Accessory';
  }
  if (category === 'dog_cat' && PET_FOOD_REGEX.test(text)) {
    return 'Pet Food & Treats';
  }
  if (category === 'dairy_equipment') {
    return 'Dairy Equipment';
  }
  return 'Veterinary Medicine';
}

export function buildRestockPurchaseRow(product: Product, suggestedQty?: number): PurchaseLineInput {
  const defaultQty =
    suggestedQty ??
    Math.max(1, product.minStockLevel > 0 ? Math.max(product.minStockLevel * 2 - product.totalStock, product.minStockLevel) : 10);

  const nextYear = new Date();
  nextYear.setFullYear(nextYear.getFullYear() + 2);
  const expiryISO = nextYear.toISOString().slice(0, 10);

  return {
    productId: product.id,
    category: product.category,
    itemName: product.name,
    hsnCode: product.hsnCode || (isPetFoodProduct(product) ? '23091000' : '73239390'),
    mfr: product.manufacturer || '',
    pack: product.packSize || product.unit || '',
    batchNumber: `B${Date.now().toString().slice(-6)}`,
    expiryDate: expiryISO,
    quantity: defaultQty,
    freeQuantity: 0,
    mrp: product.mrp || 0,
    purchaseRate: product.purchaseRate || 0,
    discountPercent: 0,
    gstPercent: product.gstPercent ?? 18,
  };
}

export function buildBlankPetPurchaseRow(section: PetCatalogSection): PurchaseLineInput {
  const nextYear = new Date();
  nextYear.setFullYear(nextYear.getFullYear() + 2);
  const expiryISO = nextYear.toISOString().slice(0, 10);

  return {
    category: 'pet_accessories',
    itemName: '',
    hsnCode: section === 'pet_foods' ? '23091000' : '73239390',
    mfr: '',
    pack: section === 'pet_foods' ? '1 kg Pack' : '1 Piece',
    batchNumber: `PET${Date.now().toString().slice(-5)}`,
    expiryDate: expiryISO,
    quantity: 10,
    freeQuantity: 0,
    mrp: 0,
    purchaseRate: 0,
    discountPercent: 0,
    gstPercent: 18,
  };
}
