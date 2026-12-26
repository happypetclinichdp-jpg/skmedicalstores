import {
  arrayRemove,
  collection,
  doc,
  getDoc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  DEMO_PIN_MARKER,
  sandboxDeleteDoc as deleteDoc,
  sandboxSetDoc as setDoc,
  sandboxUpdateDoc as updateDoc,
  sandboxWriteBatch as writeBatch,
} from './demoSandbox';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  ActiveOperator,
  AppUser,
  ConsultationChannel,
  ConsultationMode,
  ConsultationStatus,
  Customer,
  CustomerFeedback,
  Employee,
  EmployeePermissions,
  ExpenseEntry,
  GroomingPackageType,
  GroomingStatus,
  InventoryBatch,
  PetCoatType,
  PetGroomingAppointment,
  PetSpecies,
  Product,
  ProductCategory,
  PurchaseItemLine,
  RevokedEmailEntry,
  SalesInvoice,
  SalesReturn,
  SatisfactionLevel,
  Shop,
  StaffType,
  Supplier,
  VetConsultation,
} from '../types';
import {
  getDefaultPermissionsForStaffType,
  getStaffRoleLabel,
  normalizeEmployeePermissions,
  resolveStaffType,
} from '../utils/staffRoles';
import {
  calculatePurchaseTotals,
  calculateSalesInvoice,
  CartLineInput,
  generateSafeId,
  hashEmailKey,
  hashPassword,
  round2,
  todayISO,
  verifyPassword,
} from '../utils/calculations';
import { inferMedicineTypeForPurchase } from '../utils/petStoreCatalog';

export const SUPER_ADMIN_EMAIL = 'subbu.vety@gmail.com';

// =========================================================================
// Offline-Aware Firestore WriteBatch Commit Helper
// When offline, Firestore persists writes to IndexedDB immediately while its
// commit() promise waits for server acknowledgment. This helper resolves
// immediately offline so Billing & Inventory stay responsive and sync on reconnect.
// =========================================================================
async function commitWriteBatchOfflineAware(
  commitFn: () => Promise<void>,
  onSynced?: () => Promise<void>
): Promise<void> {
  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  if (isOffline) {
    commitFn()
      .then(() => onSynced?.())
      .catch((err) => {
        console.error('Deferred offline Firestore sync error:', err);
      });
    return;
  }
  await commitFn();
  if (onSynced) {
    await onSynced();
  }
}

// =========================================================================
// Audit Trail Logger
// =========================================================================
export async function logAuditAction(params: {
  shop: Shop;
  operator: ActiveOperator;
  action: string;
  module: string;
  entityId: string;
  summary: string;
}) {
  const logId = generateSafeId('aud');
  const path = `shops/${params.shop.id}/auditLogs/${logId}`;
  try {
    await setDoc(doc(db, 'shops', params.shop.id, 'auditLogs', logId), {
      shopId: params.shop.id,
      ownerId: params.shop.ownerId,
      adminUids: params.shop.adminUids,
      action: params.action.slice(0, 60),
      module: params.module.slice(0, 60),
      entityId: params.entityId.slice(0, 128),
      summary: params.summary.slice(0, 300),
      performedBy: params.operator.id.slice(0, 128),
      performedByName: params.operator.name.slice(0, 100),
      role: params.operator.role,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// =========================================================================
// Shop Registration (Atomic shop + member + userShopLink + admin employee)
// =========================================================================
export async function registerNewShop(params: {
  uid: string;
  email: string;
  shopName: string;
  ownerName: string;
  mobile: string;
  otpVerified: boolean;
  address: string;
  pinCode?: string;
  gstin?: string;
  pharmacyLicense?: string;
  logoUrl?: string;
  adminPin: string;
}): Promise<string> {
  const shopId = generateSafeId('shop');
  const empId = generateSafeId('emp');
  const passwordHash = await hashPassword(params.adminPin || '1234');
  const batch = writeBatch(db);

  const shopRef = doc(db, 'shops', shopId);
  batch.set(shopRef, {
    ownerId: params.uid,
    memberUids: [params.uid],
    adminUids: [params.uid],
    shopName: params.shopName.trim().slice(0, 120),
    ownerName: params.ownerName.trim().slice(0, 100),
    mobile: params.mobile.trim().slice(0, 16),
    otpVerified: Boolean(params.otpVerified),
    address: params.address.trim().slice(0, 300),
    pinCode: (params.pinCode || '').trim().slice(0, 12),
    gstin: (params.gstin || '').trim().toUpperCase().slice(0, 20),
    pharmacyLicense: (params.pharmacyLicense || '').trim().slice(0, 80),
    logoUrl: (params.logoUrl || '').slice(0, 200000),
    invoicePrefix: 'SKV',
    nextInvoiceSeq: 1001,
    defaultLanguage: 'en',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const memberRef = doc(db, 'shops', shopId, 'members', params.uid);
  batch.set(memberRef, {
    uid: params.uid,
    shopId,
    ownerId: params.uid,
    email: params.email.slice(0, 160),
    name: params.ownerName.trim().slice(0, 100),
    role: 'admin',
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const linkRef = doc(db, 'userShopLinks', params.uid);
  batch.set(linkRef, {
    userId: params.uid,
    shopId,
    email: params.email.slice(0, 160),
    role: 'admin',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `shops/${shopId}`);
  }

  // Create default Admin operator profile in employees collection (requires shop to exist first)
  try {
    await setDoc(doc(db, 'shops', shopId, 'employees', empId), {
      shopId,
      ownerId: params.uid,
      adminUids: [params.uid],
      name: params.ownerName.trim().slice(0, 100),
      username: 'admin',
      email: params.email.slice(0, 160),
      mobile: params.mobile.trim().slice(0, 16),
      passwordHash,
      role: 'admin',
      staffType: 'admin',
      permissions: getDefaultPermissionsForStaffType('admin'),
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `shops/${shopId}/employees/${empId}`);
  }

  return shopId;
}

export async function updateShopProfile(
  shop: Shop,
  operator: ActiveOperator,
  updates: Partial<
    Pick<
      Shop,
      | 'shopName'
      | 'ownerName'
      | 'mobile'
      | 'address'
      | 'pinCode'
      | 'locationLat'
      | 'locationLng'
      | 'locationLabel'
      | 'gstin'
      | 'upiId'
      | 'pharmacyLicense'
      | 'logoUrl'
      | 'invoicePrefix'
      | 'defaultLanguage'
    >
  >
) {
  const path = `shops/${shop.id}`;
  const sanitizedUpdates: Record<string, unknown> = {
    ...updates,
  };
  if (updates.pinCode !== undefined) {
    sanitizedUpdates.pinCode = updates.pinCode.trim().slice(0, 12);
  }
  if (updates.upiId !== undefined) {
    sanitizedUpdates.upiId = updates.upiId.trim().slice(0, 100);
  }
  if (updates.address !== undefined) {
    sanitizedUpdates.address = updates.address.trim().slice(0, 300);
  }
  if (updates.locationLabel !== undefined) {
    sanitizedUpdates.locationLabel = updates.locationLabel.trim().slice(0, 300);
  }
  if (updates.locationLat !== undefined) {
    const lat = Number(updates.locationLat);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      throw new Error('Latitude must be between -90 and 90.');
    }
    sanitizedUpdates.locationLat = Number(lat.toFixed(6));
  }
  if (updates.locationLng !== undefined) {
    const lng = Number(updates.locationLng);
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      throw new Error('Longitude must be between -180 and 180.');
    }
    sanitizedUpdates.locationLng = Number(lng.toFixed(6));
  }
  try {
    await updateDoc(doc(db, 'shops', shop.id), {
      ...sanitizedUpdates,
      updatedAt: serverTimestamp(),
    });
    await logAuditAction({
      shop,
      operator,
      action: 'UPDATE_SHOP',
      module: 'Settings',
      entityId: shop.id,
      summary: `Updated shop profile (${updates.shopName || shop.shopName})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// =========================================================================
// Employee CRUD (Admin Only)
// =========================================================================
export async function saveEmployee(
  shop: Shop,
  operator: ActiveOperator,
  input: {
    id?: string;
    name: string;
    username: string;
    email?: string;
    mobile?: string;
    password?: string;
    existingPasswordHash?: string;
    role: 'admin' | 'employee';
    staffType?: StaffType;
    permissions: EmployeePermissions;
    active: boolean;
  }
) {
  const isEdit = Boolean(input.id);
  const empId = input.id || generateSafeId('emp');
  const path = `shops/${shop.id}/employees/${empId}`;

  const resolvedStaffType: StaffType = input.staffType
    ? input.staffType
    : resolveStaffType(input.role);
  const resolvedRole: 'admin' | 'employee' = resolvedStaffType === 'admin' ? 'admin' : 'employee';
  const normalizedPermissions = normalizeEmployeePermissions(
    input.permissions,
    resolvedRole,
    resolvedStaffType
  );

  const passwordHash = input.password
    ? await hashPassword(input.password)
    : input.existingPasswordHash || (await hashPassword('1234'));

  try {
    if (isEdit) {
      await updateDoc(doc(db, 'shops', shop.id, 'employees', empId), {
        name: input.name.trim().slice(0, 100),
        username: input.username.trim().toLowerCase().slice(0, 50),
        email: (input.email || '').trim().toLowerCase().slice(0, 160),
        mobile: (input.mobile || '').trim().slice(0, 16),
        passwordHash,
        role: resolvedRole,
        staffType: resolvedStaffType,
        permissions: normalizedPermissions,
        active: input.active,
        adminUids: shop.adminUids,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'shops', shop.id, 'employees', empId), {
        shopId: shop.id,
        ownerId: shop.ownerId,
        adminUids: shop.adminUids,
        name: input.name.trim().slice(0, 100),
        username: input.username.trim().toLowerCase().slice(0, 50),
        email: (input.email || '').trim().toLowerCase().slice(0, 160),
        mobile: (input.mobile || '').trim().slice(0, 16),
        passwordHash,
        role: resolvedRole,
        staffType: resolvedStaffType,
        permissions: normalizedPermissions,
        active: input.active,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await logAuditAction({
      shop,
      operator,
      action: isEdit ? 'UPDATE_EMPLOYEE' : 'CREATE_EMPLOYEE',
      module: 'Employees',
      entityId: empId,
      summary: `${isEdit ? 'Updated' : 'Created'} ${getStaffRoleLabel(resolvedStaffType)} account: ${input.name} (@${input.username})`,
    });
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteEmployee(shop: Shop, operator: ActiveOperator, emp: Employee) {
  const path = `shops/${shop.id}/employees/${emp.id}`;
  try {
    await deleteDoc(doc(db, 'shops', shop.id, 'employees', emp.id));
    await logAuditAction({
      shop,
      operator,
      action: 'DELETE_EMPLOYEE',
      module: 'Employees',
      entityId: emp.id,
      summary: `Deleted employee login: ${emp.name} (@${emp.username})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =========================================================================
// Supplier CRUD (Admin Only)
// =========================================================================
export async function saveSupplier(
  shop: Shop,
  operator: ActiveOperator,
  input: { id?: string; name: string; mobile?: string; gstin?: string; address?: string }
): Promise<string> {
  const isEdit = Boolean(input.id);
  const supId = input.id || generateSafeId('sup');
  const path = `shops/${shop.id}/suppliers/${supId}`;
  try {
    if (isEdit) {
      await updateDoc(doc(db, 'shops', shop.id, 'suppliers', supId), {
        name: input.name.trim().slice(0, 140),
        mobile: (input.mobile || '').trim().slice(0, 20),
        gstin: (input.gstin || '').trim().toUpperCase().slice(0, 20),
        address: (input.address || '').trim().slice(0, 260),
        adminUids: shop.adminUids,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'shops', shop.id, 'suppliers', supId), {
        shopId: shop.id,
        ownerId: shop.ownerId,
        adminUids: shop.adminUids,
        name: input.name.trim().slice(0, 140),
        mobile: (input.mobile || '').trim().slice(0, 20),
        gstin: (input.gstin || '').trim().toUpperCase().slice(0, 20),
        address: (input.address || '').trim().slice(0, 260),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await logAuditAction({
      shop,
      operator,
      action: isEdit ? 'UPDATE_SUPPLIER' : 'CREATE_SUPPLIER',
      module: 'Purchases',
      entityId: supId,
      summary: `${isEdit ? 'Updated' : 'Added'} supplier: ${input.name}`,
    });
    return supId;
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

// =========================================================================
// Product & Initial Batch Management (Admin Only)
// =========================================================================
export async function saveProductWithOptionalBatch(
  shop: Shop,
  operator: ActiveOperator,
  input: {
    id?: string;
    name: string;
    category: ProductCategory;
    medicineType: string;
    manufacturer: string;
    hsnCode: string;
    packSize: string;
    unit: string;
    mrp: number;
    purchaseRate: number;
    sellingPrice: number;
    gstPercent: number;
    barcode?: string;
    minStockLevel: number;
    initialBatchNumber?: string;
    initialExpiryDate?: string;
    initialStockQty?: number;
    existingTotalStock?: number;
  }
): Promise<string> {
  const isEdit = Boolean(input.id);
  const prodId = input.id || generateSafeId('prod');
  const path = `shops/${shop.id}/products/${prodId}`;
  const batch = writeBatch(db);

  const initialQty = !isEdit ? Math.max(0, Number(input.initialStockQty) || 0) : 0;

  if (isEdit) {
    batch.update(doc(db, 'shops', shop.id, 'products', prodId), {
      name: input.name.trim().slice(0, 160),
      category: input.category,
      medicineType: input.medicineType.trim().slice(0, 80),
      manufacturer: input.manufacturer.trim().slice(0, 120),
      hsnCode: input.hsnCode.trim().slice(0, 20),
      packSize: input.packSize.trim().slice(0, 60),
      unit: input.unit.trim().slice(0, 30),
      mrp: round2(input.mrp),
      purchaseRate: round2(input.purchaseRate),
      sellingPrice: round2(input.sellingPrice),
      gstPercent: round2(input.gstPercent),
      barcode: (input.barcode || '').trim().slice(0, 64),
      minStockLevel: Math.max(0, Number(input.minStockLevel) || 0),
      memberUids: shop.memberUids,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(doc(db, 'shops', shop.id, 'products', prodId), {
      shopId: shop.id,
      ownerId: shop.ownerId,
      memberUids: shop.memberUids,
      name: input.name.trim().slice(0, 160),
      category: input.category,
      medicineType: input.medicineType.trim().slice(0, 80),
      manufacturer: input.manufacturer.trim().slice(0, 120),
      hsnCode: input.hsnCode.trim().slice(0, 20),
      packSize: input.packSize.trim().slice(0, 60),
      unit: input.unit.trim().slice(0, 30),
      mrp: round2(input.mrp),
      purchaseRate: round2(input.purchaseRate),
      sellingPrice: round2(input.sellingPrice),
      gstPercent: round2(input.gstPercent),
      barcode: (input.barcode || '').trim().slice(0, 64),
      minStockLevel: Math.max(0, Number(input.minStockLevel) || 0),
      totalStock: initialQty,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (initialQty > 0 && input.initialBatchNumber && input.initialExpiryDate) {
      const batchId = generateSafeId('bat');
      batch.set(doc(db, 'shops', shop.id, 'batches', batchId), {
        shopId: shop.id,
        ownerId: shop.ownerId,
        memberUids: shop.memberUids,
        productId: prodId,
        productName: input.name.trim().slice(0, 160),
        category: input.category,
        batchNumber: input.initialBatchNumber.trim().slice(0, 60),
        expiryDate: input.initialExpiryDate.slice(0, 20),
        mrp: round2(input.mrp),
        purchaseRate: round2(input.purchaseRate),
        sellingPrice: round2(input.sellingPrice),
        gstPercent: round2(input.gstPercent),
        quantity: initialQty,
        freeQuantity: 0,
        hsnCode: input.hsnCode.trim().slice(0, 20),
        manufacturer: input.manufacturer.trim().slice(0, 120),
        packSize: input.packSize.trim().slice(0, 60),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const ledId = generateSafeId('led');
      batch.set(doc(db, 'shops', shop.id, 'stockLedger', ledId), {
        shopId: shop.id,
        ownerId: shop.ownerId,
        memberUids: shop.memberUids,
        productId: prodId,
        productName: input.name.trim().slice(0, 160),
        batchId,
        batchNumber: input.initialBatchNumber.trim().slice(0, 60),
        type: 'adjustment_in',
        qtyChange: initialQty,
        balanceAfter: initialQty,
        refNumber: 'OPENING-STOCK',
        notes: 'Opening batch stock on product creation',
        performedBy: operator.id,
        performedByName: operator.name,
        createdAt: serverTimestamp(),
      });
    }
  }

  try {
    await commitWriteBatchOfflineAware(
      () => batch.commit(),
      () =>
        logAuditAction({
          shop,
          operator,
          action: isEdit ? 'UPDATE_PRODUCT' : 'CREATE_PRODUCT',
          module: 'Inventory',
          entityId: prodId,
          summary: `${isEdit ? 'Updated' : 'Created'} product: ${input.name}`,
        })
    );
    return prodId;
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function linkBarcodeToProduct(
  shop: Shop,
  operator: ActiveOperator,
  product: Product,
  barcode: string
): Promise<string> {
  const cleanBarcode = barcode.trim().slice(0, 64);
  if (!cleanBarcode) {
    throw new Error('Barcode value cannot be empty.');
  }
  const path = `shops/${shop.id}/products/${product.id}`;
  const batch = writeBatch(db);
  batch.update(doc(db, 'shops', shop.id, 'products', product.id), {
    barcode: cleanBarcode,
    updatedAt: serverTimestamp(),
  });
  try {
    await commitWriteBatchOfflineAware(
      () => batch.commit(),
      () =>
        logAuditAction({
          shop,
          operator,
          action: 'LINK_PRODUCT_BARCODE',
          module: 'Inventory',
          entityId: product.id,
          summary: `Linked barcode ${cleanBarcode} to ${product.name}`,
        })
    );
    return cleanBarcode;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProductAndBatches(
  shop: Shop,
  operator: ActiveOperator,
  product: Product,
  productBatches: InventoryBatch[]
) {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'shops', shop.id, 'products', product.id));
  for (const b of productBatches) {
    batch.delete(doc(db, 'shops', shop.id, 'batches', b.id));
  }
  try {
    await batch.commit();
    await logAuditAction({
      shop,
      operator,
      action: 'DELETE_PRODUCT',
      module: 'Inventory',
      entityId: product.id,
      summary: `Deleted product ${product.name} and ${productBatches.length} batch(es)`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `shops/${shop.id}/products/${product.id}`);
  }
}

export async function adjustBatchStock(params: {
  shop: Shop;
  operator: ActiveOperator;
  product: Product;
  batchDoc: InventoryBatch;
  direction: 'adjustment_in' | 'adjustment_out';
  qtyDelta: number;
  notes: string;
}) {
  const delta = Math.abs(Math.floor(params.qtyDelta));
  if (delta <= 0) throw new Error('Adjustment quantity must be greater than 0.');
  const signed = params.direction === 'adjustment_in' ? delta : -delta;
  const newBatchQty = params.batchDoc.quantity + signed;
  if (newBatchQty < 0) throw new Error('Batch stock cannot go below 0.');
  const newProdTotal = Math.max(0, params.product.totalStock + signed);

  const wb = writeBatch(db);
  wb.update(doc(db, 'shops', params.shop.id, 'batches', params.batchDoc.id), {
    quantity: newBatchQty,
    updatedAt: serverTimestamp(),
  });
  wb.update(doc(db, 'shops', params.shop.id, 'products', params.product.id), {
    totalStock: newProdTotal,
    updatedAt: serverTimestamp(),
  });
  const ledId = generateSafeId('led');
  wb.set(doc(db, 'shops', params.shop.id, 'stockLedger', ledId), {
    shopId: params.shop.id,
    ownerId: params.shop.ownerId,
    memberUids: params.shop.memberUids,
    productId: params.product.id,
    productName: params.product.name,
    batchId: params.batchDoc.id,
    batchNumber: params.batchDoc.batchNumber,
    type: params.direction,
    qtyChange: signed,
    balanceAfter: newBatchQty,
    refNumber: `ADJ-${Date.now().toString().slice(-5)}`,
    notes: params.notes.trim().slice(0, 240),
    performedBy: params.operator.id,
    performedByName: params.operator.name,
    createdAt: serverTimestamp(),
  });

  try {
    await commitWriteBatchOfflineAware(
      () => wb.commit(),
      () =>
        logAuditAction({
          shop: params.shop,
          operator: params.operator,
          action: 'STOCK_ADJUSTMENT',
          module: 'Inventory',
          entityId: params.batchDoc.id,
          summary: `${params.direction === 'adjustment_in' ? '+' : '-'}${delta} on ${params.product.name} [${params.batchDoc.batchNumber}]`,
        })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `shops/${params.shop.id}/batches/${params.batchDoc.id}`);
  }
}

// =========================================================================
// Purchase Invoice Save (Admin Only) -> Automatically updates Products, Batches & Ledger
// =========================================================================
export async function savePurchaseInvoice(params: {
  shop: Shop;
  operator: ActiveOperator;
  supplierId?: string;
  supplierName: string;
  supplierGstin?: string;
  supplierInvoiceNo: string;
  invoiceDate: string;
  entryDate: string;
  paymentMode: 'Cash' | 'UPI' | 'Bank Transfer' | 'Credit';
  source: 'manual' | 'ocr';
  lines: PurchaseItemLine[];
  existingProducts: Product[];
  existingBatches: InventoryBatch[];
}) {
  const purchaseId = generateSafeId('pur');
  const totals = calculatePurchaseTotals(params.lines);
  const wb = writeBatch(db);

  // Track cumulative stock additions within the same invoice if product appears twice
  const prodStockMap = new Map<string, number>();
  const createdProductsMap = new Map<string, string>();
  const batchQtyMap = new Map<string, number>();

  for (const p of params.existingProducts) prodStockMap.set(p.id, p.totalStock);
  for (const b of params.existingBatches) batchQtyMap.set(b.id, b.quantity);

  const normalizedItems: PurchaseItemLine[] = [];

  for (const line of params.lines) {
    const addedUnits = (line.quantity || 0) + (line.freeQuantity || 0);
    // Match product by ID or case-insensitive name
    let matchedProduct =
      (line.productId && params.existingProducts.find((p) => p.id === line.productId)) ||
      params.existingProducts.find((p) => p.name.trim().toLowerCase() === line.itemName.trim().toLowerCase());

    let prodId: string;
    const productCategory: ProductCategory = line.category || matchedProduct?.category || 'cattle_buffalo';

    if (matchedProduct) {
      prodId = matchedProduct.id;
      const updatedTotal = (prodStockMap.get(prodId) ?? matchedProduct.totalStock) + addedUnits;
      prodStockMap.set(prodId, updatedTotal);

      wb.update(doc(db, 'shops', params.shop.id, 'products', prodId), {
        mrp: line.mrp > 0 ? line.mrp : matchedProduct.mrp,
        purchaseRate: line.purchaseRate > 0 ? line.purchaseRate : matchedProduct.purchaseRate,
        sellingPrice:
          matchedProduct.sellingPrice > 0
            ? matchedProduct.sellingPrice
            : line.mrp > 0
            ? line.mrp
            : round2(line.purchaseRate * 1.18),
        gstPercent: line.gstPercent,
        hsnCode: line.hsnCode || matchedProduct.hsnCode,
        manufacturer: line.mfr || matchedProduct.manufacturer,
        packSize: line.pack || matchedProduct.packSize,
        totalStock: updatedTotal,
        updatedAt: serverTimestamp(),
      });
    } else {
      const nameKey = line.itemName.trim().toLowerCase();
      if (createdProductsMap.has(nameKey)) {
        prodId = createdProductsMap.get(nameKey)!;
        const updatedTotal = (prodStockMap.get(prodId) ?? 0) + addedUnits;
        prodStockMap.set(prodId, updatedTotal);
        wb.update(doc(db, 'shops', params.shop.id, 'products', prodId), {
          totalStock: updatedTotal,
          updatedAt: serverTimestamp(),
        });
      } else {
        prodId = generateSafeId('prod');
        createdProductsMap.set(nameKey, prodId);
        prodStockMap.set(prodId, addedUnits);
        const defaultSelling = line.mrp > 0 ? line.mrp : round2(line.purchaseRate * 1.2);
        wb.set(doc(db, 'shops', params.shop.id, 'products', prodId), {
          shopId: params.shop.id,
          ownerId: params.shop.ownerId,
          memberUids: params.shop.memberUids,
          name: line.itemName.trim().slice(0, 160),
          category: productCategory,
          medicineType: inferMedicineTypeForPurchase(productCategory, line.itemName, line.pack).slice(0, 80),
          manufacturer: (line.mfr || 'General').slice(0, 120),
          hsnCode: (line.hsnCode || '3004').slice(0, 20),
          packSize: (line.pack || '1 Unit').slice(0, 60),
          unit: 'Unit',
          mrp: round2(line.mrp || defaultSelling),
          purchaseRate: round2(line.purchaseRate),
          sellingPrice: round2(defaultSelling),
          gstPercent: round2(line.gstPercent),
          barcode: '',
          minStockLevel: 10,
          totalStock: addedUnits,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    // Effective unit purchase cost accounts for free quantity & item discount for accurate COGS
    const effectiveUnitCost =
      addedUnits > 0 ? round2(line.taxableValue / addedUnits) : round2(line.purchaseRate);

    // Check if same product + same batchNumber already exists
    const existingBatch = params.existingBatches.find(
      (b) => b.productId === prodId && b.batchNumber.trim().toLowerCase() === line.batchNumber.trim().toLowerCase()
    );

    let batchId: string;
    let newBatchQty: number;
    if (existingBatch) {
      batchId = existingBatch.id;
      newBatchQty = (batchQtyMap.get(batchId) ?? existingBatch.quantity) + addedUnits;
      batchQtyMap.set(batchId, newBatchQty);
      wb.update(doc(db, 'shops', params.shop.id, 'batches', batchId), {
        quantity: newBatchQty,
        expiryDate: line.expiryDate || existingBatch.expiryDate,
        mrp: line.mrp > 0 ? line.mrp : existingBatch.mrp,
        purchaseRate: effectiveUnitCost,
        gstPercent: line.gstPercent,
        updatedAt: serverTimestamp(),
      });
    } else {
      batchId = generateSafeId('bat');
      newBatchQty = addedUnits;
      batchQtyMap.set(batchId, newBatchQty);
      const sellingPrice =
        matchedProduct && matchedProduct.sellingPrice > 0
          ? matchedProduct.sellingPrice
          : line.mrp > 0
          ? line.mrp
          : round2(line.purchaseRate * 1.2);
      wb.set(doc(db, 'shops', params.shop.id, 'batches', batchId), {
        shopId: params.shop.id,
        ownerId: params.shop.ownerId,
        memberUids: params.shop.memberUids,
        productId: prodId,
        productName: line.itemName.trim().slice(0, 160),
        category: productCategory,
        batchNumber: line.batchNumber.trim().slice(0, 60),
        expiryDate: line.expiryDate.slice(0, 20),
        mrp: round2(line.mrp || sellingPrice),
        purchaseRate: effectiveUnitCost,
        sellingPrice: round2(sellingPrice),
        gstPercent: round2(line.gstPercent),
        quantity: addedUnits,
        freeQuantity: line.freeQuantity || 0,
        hsnCode: (line.hsnCode || '').slice(0, 20),
        manufacturer: (line.mfr || '').slice(0, 120),
        packSize: (line.pack || '').slice(0, 60),
        supplierId: params.supplierId || '',
        purchaseInvoiceId: purchaseId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Stock Ledger entry
    const ledId = generateSafeId('led');
    wb.set(doc(db, 'shops', params.shop.id, 'stockLedger', ledId), {
      shopId: params.shop.id,
      ownerId: params.shop.ownerId,
      memberUids: params.shop.memberUids,
      productId: prodId,
      productName: line.itemName.trim().slice(0, 160),
      batchId,
      batchNumber: line.batchNumber.trim().slice(0, 60),
      type: 'purchase',
      qtyChange: addedUnits,
      balanceAfter: newBatchQty,
      refNumber: params.supplierInvoiceNo.trim().slice(0, 60),
      notes: `Purchase from ${params.supplierName} (${line.quantity} + ${line.freeQuantity} free)`.slice(0, 240),
      performedBy: params.operator.id,
      performedByName: params.operator.name,
      createdAt: serverTimestamp(),
    });

    normalizedItems.push({ ...line, productId: prodId, category: productCategory });
  }

  wb.set(doc(db, 'shops', params.shop.id, 'purchases', purchaseId), {
    shopId: params.shop.id,
    ownerId: params.shop.ownerId,
    adminUids: params.shop.adminUids,
    supplierId: params.supplierId || '',
    supplierName: params.supplierName.trim().slice(0, 140),
    supplierGstin: (params.supplierGstin || '').trim().toUpperCase().slice(0, 20),
    supplierInvoiceNo: params.supplierInvoiceNo.trim().slice(0, 60),
    invoiceDate: params.invoiceDate.slice(0, 20),
    entryDate: params.entryDate.slice(0, 20),
    paymentMode: params.paymentMode,
    items: normalizedItems,
    grossTotal: totals.grossTotal,
    totalDiscount: totals.totalDiscount,
    taxableTotal: totals.taxableTotal,
    totalCgst: totals.totalCgst,
    totalSgst: totals.totalSgst,
    grandTotal: totals.grandTotal,
    source: params.source,
    createdBy: params.operator.id,
    createdByName: params.operator.name,
    createdAt: serverTimestamp(),
  });

  try {
    await wb.commit();
    await logAuditAction({
      shop: params.shop,
      operator: params.operator,
      action: params.source === 'ocr' ? 'CREATE_PURCHASE_OCR' : 'CREATE_PURCHASE',
      module: 'Purchases',
      entityId: purchaseId,
      summary: `Saved purchase invoice #${params.supplierInvoiceNo} from ${params.supplierName} (₹${totals.grandTotal.toFixed(2)}, ${normalizedItems.length} ${normalizedItems.length === 1 ? 'item' : 'items'})`,
    });
    return purchaseId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `shops/${params.shop.id}/purchases/${purchaseId}`);
  }
}

// =========================================================================
// Customer CRUD & Due Collection
// =========================================================================
export async function saveCustomer(
  shop: Shop,
  operator: ActiveOperator,
  input: {
    id?: string;
    name: string;
    mobile: string;
    email?: string;
    villageTown: string;
    address?: string;
    animalCategory: string;
    animalDetails?: string;
    farmerId?: string;
  }
): Promise<string> {
  const isEdit = Boolean(input.id);
  const custId = input.id || generateSafeId('cust');
  const path = `shops/${shop.id}/customers/${custId}`;
  const cleanEmail = (input.email || '').trim().toLowerCase().slice(0, 160);

  try {
    if (isEdit) {
      await updateDoc(doc(db, 'shops', shop.id, 'customers', custId), {
        name: input.name.trim().slice(0, 120),
        mobile: input.mobile.trim().slice(0, 16),
        email: cleanEmail,
        villageTown: input.villageTown.trim().slice(0, 120),
        address: (input.address || '').trim().slice(0, 260),
        animalCategory: input.animalCategory.trim().slice(0, 80),
        animalDetails: (input.animalDetails || '').trim().slice(0, 240),
        farmerId: (input.farmerId || '').trim().slice(0, 60),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'shops', shop.id, 'customers', custId), {
        shopId: shop.id,
        ownerId: shop.ownerId,
        memberUids: shop.memberUids,
        name: input.name.trim().slice(0, 120),
        mobile: input.mobile.trim().slice(0, 16),
        email: cleanEmail,
        villageTown: input.villageTown.trim().slice(0, 120),
        address: (input.address || '').trim().slice(0, 260),
        animalCategory: input.animalCategory.trim().slice(0, 80),
        animalDetails: (input.animalDetails || '').trim().slice(0, 240),
        farmerId: (input.farmerId || '').trim().slice(0, 60),
        outstandingBalance: 0,
        totalPurchases: 0,
        invoiceCount: 0,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await logAuditAction({
      shop,
      operator,
      action: isEdit ? 'UPDATE_CUSTOMER' : 'CREATE_CUSTOMER',
      module: 'Customers',
      entityId: custId,
      summary: `${isEdit ? 'Updated' : 'Added'} customer: ${input.name} (${input.mobile})`,
    });
    return custId;
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function archiveOrDeleteCustomer(
  shop: Shop,
  operator: ActiveOperator,
  customer: Customer,
  actionType: 'archive' | 'restore' | 'delete'
) {
  const path = `shops/${shop.id}/customers/${customer.id}`;
  try {
    if (actionType === 'delete') {
      if (customer.invoiceCount > 0) {
        throw new Error('Cannot delete a customer with linked invoices. Use Archive instead.');
      }
      await deleteDoc(doc(db, 'shops', shop.id, 'customers', customer.id));
    } else {
      await updateDoc(doc(db, 'shops', shop.id, 'customers', customer.id), {
        status: actionType === 'archive' ? 'archived' : 'active',
        updatedAt: serverTimestamp(),
      });
    }
    await logAuditAction({
      shop,
      operator,
      action: `CUSTOMER_${actionType.toUpperCase()}`,
      module: 'Customers',
      entityId: customer.id,
      summary: `${actionType} customer ${customer.name}`,
    });
  } catch (error) {
    handleFirestoreError(error, actionType === 'delete' ? OperationType.DELETE : OperationType.UPDATE, path);
  }
}

export async function collectCustomerPayment(
  shop: Shop,
  operator: ActiveOperator,
  customer: Customer,
  amountPaid: number,
  paymentMode: 'Cash' | 'UPI'
) {
  const pay = round2(Math.min(customer.outstandingBalance, Math.max(0, amountPaid)));
  if (pay <= 0) throw new Error('Payment amount must be greater than zero.');
  const newBalance = round2(Math.max(0, customer.outstandingBalance - pay));
  const path = `shops/${shop.id}/customers/${customer.id}`;
  try {
    await updateDoc(doc(db, 'shops', shop.id, 'customers', customer.id), {
      outstandingBalance: newBalance,
      updatedAt: serverTimestamp(),
    });
    await logAuditAction({
      shop,
      operator,
      action: 'COLLECT_DUE',
      module: 'Customers',
      entityId: customer.id,
      summary: `Collected ₹${pay.toFixed(2)} (${paymentMode}) from ${customer.name}. Remaining due: ₹${newBalance.toFixed(2)}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addCustomerFeedback(params: {
  shop: Shop;
  operator: ActiveOperator;
  customerId: string;
  customerName: string;
  saleId?: string;
  invoiceNumber?: string;
  satisfaction: SatisfactionLevel;
  note: string;
  followUpNeeded?: boolean;
}): Promise<string> {
  const feedbackId = generateSafeId('fbk');
  const path = `shops/${params.shop.id}/customerFeedback/${feedbackId}`;
  const cleanNote = (params.note || '').trim().slice(0, 300);
  try {
    await setDoc(doc(db, 'shops', params.shop.id, 'customerFeedback', feedbackId), {
      shopId: params.shop.id,
      ownerId: params.shop.ownerId,
      memberUids: params.shop.memberUids,
      customerId: params.customerId.trim().slice(0, 128),
      customerName: params.customerName.trim().slice(0, 120),
      saleId: (params.saleId || '').trim().slice(0, 128),
      invoiceNumber: (params.invoiceNumber || '').trim().slice(0, 40),
      satisfaction: params.satisfaction,
      note: cleanNote,
      followUpNeeded: Boolean(params.followUpNeeded),
      loggedBy: params.operator.id.slice(0, 128),
      loggedByName: params.operator.name.slice(0, 100),
      createdAt: serverTimestamp(),
    });
    await logAuditAction({
      shop: params.shop,
      operator: params.operator,
      action: 'LOG_FEEDBACK',
      module: 'Customers',
      entityId: feedbackId,
      summary: `Logged ${params.satisfaction} feedback for ${params.customerName}${
        params.invoiceNumber ? ` (${params.invoiceNumber})` : ''
      }`,
    });
    return feedbackId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCustomerFeedback(
  shop: Shop,
  operator: ActiveOperator,
  feedback: CustomerFeedback
) {
  const path = `shops/${shop.id}/customerFeedback/${feedback.id}`;
  try {
    await deleteDoc(doc(db, 'shops', shop.id, 'customerFeedback', feedback.id));
    await logAuditAction({
      shop,
      operator,
      action: 'DELETE_FEEDBACK',
      module: 'Customers',
      entityId: feedback.id,
      summary: `Removed interaction feedback entry for ${feedback.customerName}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =========================================================================
// Sales Invoice Creation (Atomic Batch Stock Reduction + Customer Balance Update)
// =========================================================================
export async function completeSalesInvoice(params: {
  shop: Shop;
  operator: ActiveOperator;
  customer: Customer | null;
  walkInName?: string;
  walkInMobile?: string;
  walkInVillage?: string;
  cartLines: CartLineInput[];
  billDiscountPercent: number;
  paymentMode: 'Cash' | 'UPI' | 'Credit' | 'Split';
  cashAmount: number;
  upiAmount: number;
  products: Product[];
}): Promise<SalesInvoice> {
  if (params.cartLines.length === 0) throw new Error('Add at least one item or service to the bill.');

  const calc = calculateSalesInvoice(params.cartLines, params.billDiscountPercent);
  const saleId = generateSafeId('inv');
  const invoiceNumber = `${params.shop.invoicePrefix}-${params.shop.nextInvoiceSeq}`;
  const invoiceDate = new Date().toISOString();

  let cashAmount = 0;
  let upiAmount = 0;
  let amountReceived = 0;

  if (params.paymentMode === 'Cash') {
    cashAmount = round2(Math.min(calc.grandTotal, Math.max(0, params.cashAmount)));
    amountReceived = cashAmount;
  } else if (params.paymentMode === 'UPI') {
    upiAmount = round2(Math.min(calc.grandTotal, Math.max(0, params.upiAmount)));
    amountReceived = upiAmount;
  } else if (params.paymentMode === 'Split') {
    cashAmount = round2(Math.max(0, params.cashAmount));
    upiAmount = round2(Math.max(0, params.upiAmount));
    amountReceived = round2(Math.min(calc.grandTotal, cashAmount + upiAmount));
  } else {
    // Credit
    amountReceived = 0;
  }

  const balanceDue = round2(Math.max(0, calc.grandTotal - amountReceived));
  const creditAmount = balanceDue;

  const customerName = params.customer?.name || params.walkInName?.trim() || 'Walk-in Customer';
  const customerMobile = params.customer?.mobile || params.walkInMobile?.trim() || '';
  const customerVillage = params.customer?.villageTown || params.walkInVillage?.trim() || '';

  const wb = writeBatch(db);

  // Track cumulative product & batch deductions
  const prodStockMap = new Map<string, number>();
  for (const p of params.products) prodStockMap.set(p.id, p.totalStock);
  const batchQtyMap = new Map<string, number>();

  for (const line of params.cartLines) {
    // Non-inventory service lines (Vet Consultation, Pet Grooming) do not deduct batch/product stock
    if (
      line.isService ||
      line.batch.id.startsWith('svc_') ||
      line.batch.productId.startsWith('svc_')
    ) {
      continue;
    }

    const deduct = (line.qty || 0) + (line.freeQty || 0);
    const currentBatchQty = batchQtyMap.has(line.batch.id)
      ? batchQtyMap.get(line.batch.id)!
      : line.batch.quantity;
    if (deduct > currentBatchQty) {
      throw new Error(`Insufficient stock in batch ${line.batch.batchNumber} for ${line.batch.productName}.`);
    }
    const newBatchQty = currentBatchQty - deduct;
    batchQtyMap.set(line.batch.id, newBatchQty);

    const newProdTotal = Math.max(0, (prodStockMap.get(line.batch.productId) ?? 0) - deduct);
    prodStockMap.set(line.batch.productId, newProdTotal);

    wb.update(doc(db, 'shops', params.shop.id, 'batches', line.batch.id), {
      quantity: newBatchQty,
      updatedAt: serverTimestamp(),
    });
    wb.update(doc(db, 'shops', params.shop.id, 'products', line.batch.productId), {
      totalStock: newProdTotal,
      updatedAt: serverTimestamp(),
    });

    const ledId = generateSafeId('led');
    wb.set(doc(db, 'shops', params.shop.id, 'stockLedger', ledId), {
      shopId: params.shop.id,
      ownerId: params.shop.ownerId,
      memberUids: params.shop.memberUids,
      productId: line.batch.productId,
      productName: line.batch.productName,
      batchId: line.batch.id,
      batchNumber: line.batch.batchNumber,
      type: 'sale',
      qtyChange: -deduct,
      balanceAfter: newBatchQty,
      refNumber: invoiceNumber,
      notes: `Sold to ${customerName}`,
      performedBy: params.operator.id,
      performedByName: params.operator.name,
      createdAt: serverTimestamp(),
    });
  }

  // Increment shop invoice sequence
  wb.update(doc(db, 'shops', params.shop.id), {
    nextInvoiceSeq: params.shop.nextInvoiceSeq + 1,
    updatedAt: serverTimestamp(),
  });

  // Update customer stats if registered customer selected
  if (params.customer) {
    wb.update(doc(db, 'shops', params.shop.id, 'customers', params.customer.id), {
      outstandingBalance: round2(params.customer.outstandingBalance + balanceDue),
      totalPurchases: round2(params.customer.totalPurchases + calc.grandTotal),
      invoiceCount: params.customer.invoiceCount + 1,
      updatedAt: serverTimestamp(),
    });
  }

  const saleRecord: Omit<SalesInvoice, 'id' | 'createdAt' | 'updatedAt'> = {
    shopId: params.shop.id,
    ownerId: params.shop.ownerId,
    memberUids: params.shop.memberUids,
    invoiceNumber,
    invoiceDate,
    customerId: params.customer?.id || '',
    customerName: customerName.slice(0, 120),
    customerMobile: customerMobile.slice(0, 16),
    customerVillage: customerVillage.slice(0, 120),
    items: calc.items,
    subtotal: calc.subtotal,
    itemDiscountsTotal: calc.itemDiscountsTotal,
    billDiscountPercent: calc.billDiscountPercent,
    billDiscountAmount: calc.billDiscountAmount,
    taxableTotal: calc.taxableTotal,
    totalCgst: calc.totalCgst,
    totalSgst: calc.totalSgst,
    roundOff: calc.roundOff,
    grandTotal: calc.grandTotal,
    totalCogs: calc.totalCogs,
    paymentMode: params.paymentMode,
    cashAmount,
    upiAmount,
    creditAmount,
    amountReceived,
    balanceDue,
    status: 'completed',
    returnedAmount: 0,
    createdBy: params.operator.id,
    createdByName: params.operator.name,
  };

  wb.set(doc(db, 'shops', params.shop.id, 'sales', saleId), {
    ...saleRecord,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await commitWriteBatchOfflineAware(
      () => wb.commit(),
      () =>
        logAuditAction({
          shop: params.shop,
          operator: params.operator,
          action: 'CREATE_SALE',
          module: 'Billing',
          entityId: saleId,
          summary: `Generated invoice ${invoiceNumber} for ${customerName} — Total ₹${calc.grandTotal.toFixed(2)} (${params.paymentMode})`,
        })
    );
    return { id: saleId, ...saleRecord };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `shops/${params.shop.id}/sales/${saleId}`);
  }
}

// =========================================================================
// Merge Multiple Sales & Pet Store / Grooming Bills into One Consolidated Invoice
// (Preserves inventory counts without double-deducting already-billed stock)
// =========================================================================
export async function createMergedSalesInvoice(params: {
  shop: Shop;
  operator: ActiveOperator;
  customer: Customer | null;
  walkInName?: string;
  walkInMobile?: string;
  walkInVillage?: string;
  sourceInvoices: SalesInvoice[];
  sourceGroomings: PetGroomingAppointment[];
  sourceConsultations?: VetConsultation[];
  paymentMode: 'Cash' | 'UPI' | 'Credit' | 'Split';
  cashAmount: number;
  upiAmount: number;
}): Promise<SalesInvoice> {
  const consultationsList = params.sourceConsultations || [];
  if (
    params.sourceInvoices.length === 0 &&
    params.sourceGroomings.length === 0 &&
    consultationsList.length === 0
  ) {
    throw new Error('Select at least one Sales, Grooming, or Consultation bill to merge.');
  }

  // Combine line items cleanly, merging identical product+batch+rate+gst lines
  const mergedMap = new Map<string, SalesInvoice['items'][number]>();

  for (const inv of params.sourceInvoices) {
    for (const item of inv.items) {
      const key = `${item.productId}::${item.batchId}::${item.sellingPrice}::${item.gstPercent}::${item.itemDiscountPercent}`;
      const existing = mergedMap.get(key);
      if (existing) {
        existing.qty = round2(existing.qty + item.qty);
        existing.freeQty = round2(existing.freeQty + (item.freeQty || 0));
        existing.itemDiscountAmount = round2(existing.itemDiscountAmount + item.itemDiscountAmount);
        existing.billDiscountShare = round2(existing.billDiscountShare + item.billDiscountShare);
        existing.taxableValue = round2(existing.taxableValue + item.taxableValue);
        existing.cgst = round2(existing.cgst + item.cgst);
        existing.sgst = round2(existing.sgst + item.sgst);
        existing.totalAmount = round2(existing.totalAmount + item.totalAmount);
        existing.cogs = round2(existing.cogs + item.cogs);
      } else {
        mergedMap.set(key, { ...item });
      }
    }
  }

  for (const g of params.sourceGroomings) {
    const lineAmount = round2(Math.max(0, g.totalAmount));
    const serviceLabel = `Grooming (${g.petName} · ${g.bookingCode})`;
    mergedMap.set(`groom_${g.id}`, {
      productId: `groom_${g.id}`,
      batchId: `groom_${g.id}`,
      productName: serviceLabel.slice(0, 120),
      category: 'pet_accessories',
      hsnCode: '9997',
      batchNumber: g.bookingCode.slice(0, 40),
      expiryDate: '',
      qty: 1,
      freeQty: 0,
      mrp: round2(g.serviceFee || lineAmount),
      sellingPrice: lineAmount,
      purchaseRate: 0,
      itemDiscountPercent: 0,
      itemDiscountAmount: round2(g.discountAmount || 0),
      billDiscountShare: 0,
      taxableValue: lineAmount,
      gstPercent: 0,
      cgst: 0,
      sgst: 0,
      totalAmount: lineAmount,
      cogs: 0,
    });
  }

  for (const c of consultationsList) {
    const lineAmount = round2(Math.max(0, c.consultationFee));
    const serviceLabel = `Vet Consultation (${c.animalCategory} · ${c.consultationCode})`;
    mergedMap.set(`consult_${c.id}`, {
      productId: `consult_${c.id}`,
      batchId: `consult_${c.id}`,
      productName: serviceLabel.slice(0, 120),
      category: 'dog_cat',
      hsnCode: '9993',
      batchNumber: c.consultationCode.slice(0, 40),
      expiryDate: '',
      qty: 1,
      freeQty: 0,
      mrp: lineAmount,
      sellingPrice: lineAmount,
      purchaseRate: 0,
      itemDiscountPercent: 0,
      itemDiscountAmount: 0,
      billDiscountShare: 0,
      taxableValue: lineAmount,
      gstPercent: 0,
      cgst: 0,
      sgst: 0,
      totalAmount: lineAmount,
      cogs: 0,
    });
  }

  const mergedItems = Array.from(mergedMap.values()).slice(0, 100);
  if (mergedItems.length === 0) {
    throw new Error('Selected bills contain no line items to merge.');
  }

  const subtotal = round2(
    mergedItems.reduce((s, it) => s + round2(it.qty * it.sellingPrice), 0)
  );
  const itemDiscountsTotal = round2(
    mergedItems.reduce((s, it) => s + (it.itemDiscountAmount || 0), 0)
  );
  const billDiscountAmount = round2(
    mergedItems.reduce((s, it) => s + (it.billDiscountShare || 0), 0)
  );
  const taxableTotal = round2(mergedItems.reduce((s, it) => s + it.taxableValue, 0));
  const totalCgst = round2(mergedItems.reduce((s, it) => s + it.cgst, 0));
  const totalSgst = round2(mergedItems.reduce((s, it) => s + it.sgst, 0));
  const totalCogs = round2(mergedItems.reduce((s, it) => s + it.cogs, 0));

  const exactGrand = round2(mergedItems.reduce((s, it) => s + it.totalAmount, 0));
  const grandTotal = Math.round(exactGrand);
  const roundOff = Math.max(-5, Math.min(5, round2(grandTotal - exactGrand)));

  let cashAmount = 0;
  let upiAmount = 0;
  let amountReceived = 0;

  if (params.paymentMode === 'Cash') {
    cashAmount = round2(Math.min(grandTotal, Math.max(0, params.cashAmount)));
    amountReceived = cashAmount;
  } else if (params.paymentMode === 'UPI') {
    upiAmount = round2(Math.min(grandTotal, Math.max(0, params.upiAmount)));
    amountReceived = upiAmount;
  } else if (params.paymentMode === 'Split') {
    cashAmount = round2(Math.max(0, params.cashAmount));
    upiAmount = round2(Math.max(0, params.upiAmount));
    amountReceived = round2(Math.min(grandTotal, cashAmount + upiAmount));
  } else {
    amountReceived = 0;
  }

  const balanceDue = round2(Math.max(0, grandTotal - amountReceived));
  const creditAmount = balanceDue;

  const firstInv = params.sourceInvoices[0];
  const firstGroom = params.sourceGroomings[0];
  const firstConsult = consultationsList[0];
  const customerName =
    params.customer?.name ||
    params.walkInName?.trim() ||
    firstInv?.customerName ||
    firstGroom?.customerName ||
    firstConsult?.customerName ||
    'Walk-in Customer';
  const customerMobile =
    params.customer?.mobile ||
    params.walkInMobile?.trim() ||
    firstInv?.customerMobile ||
    firstGroom?.customerMobile ||
    firstConsult?.customerMobile ||
    '';
  const customerVillage =
    params.customer?.villageTown ||
    params.walkInVillage?.trim() ||
    firstInv?.customerVillage ||
    firstConsult?.villageTown ||
    '';

  const saleId = generateSafeId('inv');
  const invoiceNumber = `${params.shop.invoicePrefix}-${params.shop.nextInvoiceSeq}`;
  const invoiceDate = new Date().toISOString();

  const saleRecord: Omit<SalesInvoice, 'id' | 'createdAt' | 'updatedAt'> = {
    shopId: params.shop.id,
    ownerId: params.shop.ownerId,
    memberUids: params.shop.memberUids,
    invoiceNumber,
    invoiceDate,
    customerId: params.customer?.id || '',
    customerName: customerName.slice(0, 120),
    customerMobile: customerMobile.slice(0, 16),
    customerVillage: customerVillage.slice(0, 120),
    items: mergedItems,
    subtotal,
    itemDiscountsTotal,
    billDiscountPercent: 0,
    billDiscountAmount,
    taxableTotal,
    totalCgst,
    totalSgst,
    roundOff,
    grandTotal,
    totalCogs,
    paymentMode: params.paymentMode,
    cashAmount,
    upiAmount,
    creditAmount,
    amountReceived,
    balanceDue,
    status: 'completed',
    returnedAmount: 0,
    createdBy: params.operator.id,
    createdByName: params.operator.name,
  };

  const wb = writeBatch(db);
  wb.update(doc(db, 'shops', params.shop.id), {
    nextInvoiceSeq: params.shop.nextInvoiceSeq + 1,
    updatedAt: serverTimestamp(),
  });
  wb.set(doc(db, 'shops', params.shop.id, 'sales', saleId), {
    ...saleRecord,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const mergedRefs = [
    ...params.sourceInvoices.map((i) => i.invoiceNumber),
    ...params.sourceGroomings.map((g) => g.bookingCode),
    ...consultationsList.map((c) => c.consultationCode),
  ].join(', ');

  try {
    await commitWriteBatchOfflineAware(
      () => wb.commit(),
      () =>
        logAuditAction({
          shop: params.shop,
          operator: params.operator,
          action: 'MERGE_SALES_INVOICES',
          module: 'Billing',
          entityId: saleId,
          summary: `Merged [${mergedRefs}] into new invoice ${invoiceNumber} for ${customerName} — Total ₹${grandTotal.toFixed(2)}`,
        })
    );
    return { id: saleId, ...saleRecord };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `shops/${params.shop.id}/sales/${saleId}`);
  }
}

// =========================================================================
// Sales Return & Credit Note (Reverses Batch Stock & COGS)
// =========================================================================
export async function createSalesReturn(params: {
  shop: Shop;
  operator: ActiveOperator;
  sale: SalesInvoice;
  reason: string;
  returnQuantities: Record<number, number>; // index -> qty to return
  batches: InventoryBatch[];
  products: Product[];
  customer?: Customer;
}): Promise<SalesReturn> {
  const returnItems: SalesReturn['items'] = [];
  let taxableReturn = 0;
  let gstReturn = 0;
  let totalRefund = 0;
  let cogsReversed = 0;

  const wb = writeBatch(db);
  const returnId = generateSafeId('cn');
  const creditNoteNumber = `CN-${params.sale.invoiceNumber}`;

  const prodStockMap = new Map<string, number>();
  for (const p of params.products) prodStockMap.set(p.id, p.totalStock);

  params.sale.items.forEach((item, idx) => {
    const rq = Math.min(item.qty, Math.max(0, Math.floor(params.returnQuantities[idx] || 0)));
    if (rq <= 0) return;

    const ratio = item.qty > 0 ? rq / item.qty : 0;
    const itemTaxableRet = round2(item.taxableValue * ratio);
    const itemGstRet = round2((item.cgst + item.sgst) * ratio);
    const itemRefund = round2(itemTaxableRet + itemGstRet);
    const itemCogsRev = round2(rq * item.purchaseRate);

    taxableReturn = round2(taxableReturn + itemTaxableRet);
    gstReturn = round2(gstReturn + itemGstRet);
    totalRefund = round2(totalRefund + itemRefund);
    cogsReversed = round2(cogsReversed + itemCogsRev);

    returnItems.push({
      productId: item.productId,
      batchId: item.batchId,
      productName: item.productName,
      batchNumber: item.batchNumber,
      returnQty: rq,
      unitPrice: item.sellingPrice,
      purchaseRate: item.purchaseRate,
      gstPercent: item.gstPercent,
      taxableReturn: itemTaxableRet,
      gstReturn: itemGstRet,
      totalRefund: itemRefund,
    });

    // Restore batch stock if batch still exists
    const batchDoc = params.batches.find((b) => b.id === item.batchId);
    if (batchDoc) {
      const newBatchQty = batchDoc.quantity + rq;
      wb.update(doc(db, 'shops', params.shop.id, 'batches', batchDoc.id), {
        quantity: newBatchQty,
        updatedAt: serverTimestamp(),
      });
      const newProdTotal = (prodStockMap.get(item.productId) ?? 0) + rq;
      prodStockMap.set(item.productId, newProdTotal);
      if (params.products.some((p) => p.id === item.productId)) {
        wb.update(doc(db, 'shops', params.shop.id, 'products', item.productId), {
          totalStock: newProdTotal,
          updatedAt: serverTimestamp(),
        });
      }
      const ledId = generateSafeId('led');
      wb.set(doc(db, 'shops', params.shop.id, 'stockLedger', ledId), {
        shopId: params.shop.id,
        ownerId: params.shop.ownerId,
        memberUids: params.shop.memberUids,
        productId: item.productId,
        productName: item.productName,
        batchId: batchDoc.id,
        batchNumber: batchDoc.batchNumber,
        type: 'return',
        qtyChange: rq,
        balanceAfter: newBatchQty,
        refNumber: creditNoteNumber,
        notes: `Sales return: ${params.reason}`.slice(0, 240),
        performedBy: params.operator.id,
        performedByName: params.operator.name,
        createdAt: serverTimestamp(),
      });
    }
  });

  if (returnItems.length === 0) throw new Error('Select at least one item quantity to return.');

  const newReturnedAmount = round2(params.sale.returnedAmount + totalRefund);
  const isFullReturn = newReturnedAmount >= params.sale.grandTotal - 1;

  wb.update(doc(db, 'shops', params.shop.id, 'sales', params.sale.id), {
    status: isFullReturn ? 'returned' : 'partial_return',
    returnedAmount: newReturnedAmount,
    updatedAt: serverTimestamp(),
  });

  if (params.customer && params.customer.outstandingBalance > 0) {
    const newDue = round2(Math.max(0, params.customer.outstandingBalance - totalRefund));
    wb.update(doc(db, 'shops', params.shop.id, 'customers', params.customer.id), {
      outstandingBalance: newDue,
      updatedAt: serverTimestamp(),
    });
  }

  const returnDoc: Omit<SalesReturn, 'id' | 'createdAt'> = {
    shopId: params.shop.id,
    ownerId: params.shop.ownerId,
    memberUids: params.shop.memberUids,
    creditNoteNumber,
    originalSaleId: params.sale.id,
    originalInvoiceNumber: params.sale.invoiceNumber,
    customerId: params.sale.customerId || '',
    customerName: params.sale.customerName,
    returnDate: new Date().toISOString(),
    reason: params.reason.trim().slice(0, 240),
    items: returnItems,
    taxableReturn,
    gstReturn,
    totalRefund,
    cogsReversed,
    createdBy: params.operator.id,
    createdByName: params.operator.name,
  };

  wb.set(doc(db, 'shops', params.shop.id, 'salesReturns', returnId), {
    ...returnDoc,
    createdAt: serverTimestamp(),
  });

  try {
    await wb.commit();
    await logAuditAction({
      shop: params.shop,
      operator: params.operator,
      action: 'SALES_RETURN',
      module: 'Billing',
      entityId: returnId,
      summary: `Issued Credit Note ${creditNoteNumber} for ₹${totalRefund.toFixed(2)}`,
    });
    return { id: returnId, ...returnDoc };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `shops/${params.shop.id}/salesReturns/${returnId}`);
  }
}

// =========================================================================
// Operating Expenses & Other Income (Admin Only)
// =========================================================================
export async function addExpenseOrIncome(
  shop: Shop,
  operator: ActiveOperator,
  input: {
    date: string;
    entryType: 'expense' | 'other_income';
    category: string;
    description: string;
    amount: number;
    paymentMode: 'Cash' | 'UPI' | 'Bank Transfer';
  }
) {
  const id = generateSafeId('exp');
  const path = `shops/${shop.id}/expenses/${id}`;
  try {
    await setDoc(doc(db, 'shops', shop.id, 'expenses', id), {
      shopId: shop.id,
      ownerId: shop.ownerId,
      adminUids: shop.adminUids,
      date: input.date.slice(0, 20),
      entryType: input.entryType,
      category: input.category.trim().slice(0, 80),
      description: input.description.trim().slice(0, 240),
      amount: round2(input.amount),
      paymentMode: input.paymentMode,
      createdBy: operator.id,
      createdByName: operator.name,
      createdAt: serverTimestamp(),
    });
    await logAuditAction({
      shop,
      operator,
      action: input.entryType === 'expense' ? 'ADD_EXPENSE' : 'ADD_OTHER_INCOME',
      module: 'Profit & Loss',
      entityId: id,
      summary: `${input.entryType === 'expense' ? 'Expense' : 'Other Income'}: ${input.category} ₹${input.amount.toFixed(2)}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteExpenseEntry(shop: Shop, operator: ActiveOperator, entry: ExpenseEntry) {
  const path = `shops/${shop.id}/expenses/${entry.id}`;
  try {
    await deleteDoc(doc(db, 'shops', shop.id, 'expenses', entry.id));
    await logAuditAction({
      shop,
      operator,
      action: 'DELETE_EXPENSE',
      module: 'Profit & Loss',
      entityId: entry.id,
      summary: `Deleted ${entry.entryType} entry: ${entry.category} ₹${entry.amount.toFixed(2)}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =========================================================================
// Veterinary Consultations (Offline In-Clinic/Farm Visit & Online Audio/Video)
// =========================================================================
function generateConsultationCode(): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const rnd = Math.floor(1000 + Math.random() * 9000);
  return `CON-${yy}${mm}-${rnd}`;
}

function generateOnlineRoomCode(channel: ConsultationChannel): string {
  if (channel !== 'audio' && channel !== 'video') return '';
  const prefix = channel === 'video' ? 'SKV-VID' : 'SKV-AUD';
  const rnd = Math.floor(100000 + Math.random() * 900000);
  return `${prefix}-${rnd}`;
}

export async function saveVetConsultation(
  shop: Shop,
  operator: ActiveOperator,
  input: {
    id?: string;
    consultationMode: ConsultationMode;
    channel: ConsultationChannel;
    status?: ConsultationStatus;
    customerId?: string;
    customerName: string;
    customerMobile: string;
    villageTown: string;
    farmAddress?: string;
    animalCategory: string;
    animalDetails: string;
    doctorName: string;
    scheduledDate: string;
    scheduledTime: string;
    symptoms: string;
    vitals?: string;
    diagnosis?: string;
    prescription?: string;
    chiefComplaint?: string;
    clinicalHistory?: string;
    clinicalFindings?: string;
    tentativeDiagnosis?: string;
    sampleCollection?: string;
    confirmatoryDiagnosis?: string;
    treatment?: string;
    prognosis?: string;
    preventiveMeasures?: string;
    followUpDate?: string;
    consultationFee: number;
    paymentStatus: 'paid' | 'pending';
    paymentMode: 'Cash' | 'UPI' | 'Credit';
    roomCode?: string;
    callDurationSeconds?: number;
  }
): Promise<string> {
  const isEdit = Boolean(input.id);
  const consultationId = input.id || generateSafeId('con');
  const path = `shops/${shop.id}/consultations/${consultationId}`;

  // Enforce consistent mode <-> channel pairing
  const mode: ConsultationMode =
    input.channel === 'audio' || input.channel === 'video' ? 'online' : 'offline';
  const channel: ConsultationChannel =
    mode === 'online'
      ? input.channel === 'video'
        ? 'video'
        : 'audio'
      : input.channel === 'farm_visit'
        ? 'farm_visit'
        : 'in_clinic';

  const cleanCustomerName = (input.customerName || '').trim().slice(0, 120);
  if (!cleanCustomerName) {
    throw new Error('Customer / farmer name is required.');
  }

  const now = new Date();
  const fallbackDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const fallbackTime = `${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}`;

  const rawDate = (input.scheduledDate || '').trim().slice(0, 20);
  const cleanScheduledDate = rawDate.length >= 8 ? rawDate : fallbackDate;
  const rawTime = (input.scheduledTime || '').trim().slice(0, 16);
  const cleanScheduledTime = rawTime.length >= 4 ? rawTime : fallbackTime;

  const cleanAnimalCategory = (input.animalCategory || '').trim().slice(0, 80) || 'Cattle / Buffalo';
  const cleanDoctorName = (
    (input.doctorName || '').trim() ||
    (shop.ownerName ? `Dr. ${shop.ownerName}` : 'Dr. Veterinary Officer')
  ).slice(0, 100);
  const cleanStatus: ConsultationStatus =
    input.status === 'scheduled' ||
    input.status === 'in_progress' ||
    input.status === 'completed' ||
    input.status === 'cancelled'
      ? input.status
      : 'scheduled';
  const cleanPaymentStatus: 'paid' | 'pending' =
    input.paymentStatus === 'pending' ? 'pending' : 'paid';
  const cleanPaymentMode: 'Cash' | 'UPI' | 'Credit' =
    input.paymentMode === 'UPI' || input.paymentMode === 'Credit' ? input.paymentMode : 'Cash';
  const cleanCreatedBy = (operator.id || shop.ownerId || '').trim().slice(0, 128) || shop.ownerId;
  const cleanCreatedByName =
    (operator.name || shop.ownerName || 'Admin').trim().slice(0, 100) || 'Admin';
  const filteredMembers = Array.isArray(shop.memberUids)
    ? shop.memberUids.filter((u): u is string => typeof u === 'string' && u.length > 0).slice(0, 25)
    : [];
  const cleanMemberUids = filteredMembers.length > 0 ? filteredMembers : [shop.ownerId];

  const cleanFee = round2(Math.max(0, Math.min(1000000, Number(input.consultationFee) || 0)));
  const cleanDuration = Math.max(0, Math.min(86400, Math.floor(Number(input.callDurationSeconds) || 0)));

  const cleanCustomerId = (input.customerId || '').trim().slice(0, 128);
  const cleanFarmAddress = (input.farmAddress || '').trim().slice(0, 260);
  const cleanVitals = (input.vitals || '').trim().slice(0, 240);
  const cleanFollowUpDate = (input.followUpDate || '').trim().slice(0, 20);
  const cleanChiefComplaint = (input.chiefComplaint || '').trim().slice(0, 400);
  const cleanClinicalHistory = (input.clinicalHistory || '').trim().slice(0, 800);
  const cleanSymptoms = ((input.symptoms || '').trim() || cleanChiefComplaint).slice(0, 600);
  const cleanClinicalFindings = (input.clinicalFindings || '').trim().slice(0, 800);
  const cleanTentativeDiagnosis = (input.tentativeDiagnosis || '').trim().slice(0, 400);
  const cleanSampleCollection = (input.sampleCollection || '').trim().slice(0, 400);
  const cleanConfirmatoryDiagnosis = (input.confirmatoryDiagnosis || '').trim().slice(0, 400);
  const cleanTreatment = (input.treatment || '').trim().slice(0, 1200);
  const cleanPrognosis = (input.prognosis || '').trim().slice(0, 300);
  const cleanPreventiveMeasures = (input.preventiveMeasures || '').trim().slice(0, 800);
  const syncedDiagnosis = (
    (input.diagnosis || '').trim() ||
    cleanTentativeDiagnosis ||
    cleanConfirmatoryDiagnosis
  ).slice(0, 600);
  const syncedPrescription = ((input.prescription || '').trim() || cleanTreatment).slice(0, 1000);

  try {
    if (isEdit) {
      await updateDoc(doc(db, 'shops', shop.id, 'consultations', consultationId), {
        consultationMode: mode,
        channel,
        status: cleanStatus,
        customerId: cleanCustomerId,
        customerName: cleanCustomerName,
        customerMobile: (input.customerMobile || '').trim().slice(0, 16),
        villageTown: (input.villageTown || '').trim().slice(0, 120),
        farmAddress: cleanFarmAddress,
        animalCategory: cleanAnimalCategory,
        animalDetails: (input.animalDetails || '').trim().slice(0, 240),
        doctorName: cleanDoctorName,
        scheduledDate: cleanScheduledDate,
        scheduledTime: cleanScheduledTime,
        symptoms: cleanSymptoms,
        vitals: cleanVitals,
        diagnosis: syncedDiagnosis,
        prescription: syncedPrescription,
        chiefComplaint: cleanChiefComplaint,
        clinicalHistory: cleanClinicalHistory,
        clinicalFindings: cleanClinicalFindings,
        tentativeDiagnosis: cleanTentativeDiagnosis,
        sampleCollection: cleanSampleCollection,
        confirmatoryDiagnosis: cleanConfirmatoryDiagnosis,
        treatment: cleanTreatment,
        prognosis: cleanPrognosis,
        preventiveMeasures: cleanPreventiveMeasures,
        followUpDate: cleanFollowUpDate,
        consultationFee: cleanFee,
        paymentStatus: cleanPaymentStatus,
        paymentMode: cleanPaymentMode,
        roomCode:
          mode === 'online'
            ? (input.roomCode || generateOnlineRoomCode(channel)).trim().slice(0, 40)
            : '',
        callDurationSeconds: cleanDuration,
        updatedAt: serverTimestamp(),
      });
    } else {
      const code = generateConsultationCode();
      const roomCode = mode === 'online' ? generateOnlineRoomCode(channel) : '';
      const createPayload: Record<string, unknown> = {
        shopId: shop.id,
        ownerId: shop.ownerId,
        memberUids: cleanMemberUids,
        consultationCode: code,
        consultationMode: mode,
        channel,
        status: cleanStatus,
        customerName: cleanCustomerName,
        customerMobile: (input.customerMobile || '').trim().slice(0, 16),
        villageTown: (input.villageTown || '').trim().slice(0, 120),
        animalCategory: cleanAnimalCategory,
        animalDetails: (input.animalDetails || '').trim().slice(0, 240),
        doctorName: cleanDoctorName,
        scheduledDate: cleanScheduledDate,
        scheduledTime: cleanScheduledTime,
        symptoms: cleanSymptoms,
        diagnosis: syncedDiagnosis,
        prescription: syncedPrescription,
        consultationFee: cleanFee,
        paymentStatus: cleanPaymentStatus,
        paymentMode: cleanPaymentMode,
        callDurationSeconds: cleanDuration,
        createdBy: cleanCreatedBy,
        createdByName: cleanCreatedByName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanCustomerId) createPayload.customerId = cleanCustomerId;
      if (cleanFarmAddress) createPayload.farmAddress = cleanFarmAddress;
      if (cleanVitals) createPayload.vitals = cleanVitals;
      if (cleanChiefComplaint) createPayload.chiefComplaint = cleanChiefComplaint;
      if (cleanClinicalHistory) createPayload.clinicalHistory = cleanClinicalHistory;
      if (cleanClinicalFindings) createPayload.clinicalFindings = cleanClinicalFindings;
      if (cleanTentativeDiagnosis) createPayload.tentativeDiagnosis = cleanTentativeDiagnosis;
      if (cleanSampleCollection) createPayload.sampleCollection = cleanSampleCollection;
      if (cleanConfirmatoryDiagnosis) createPayload.confirmatoryDiagnosis = cleanConfirmatoryDiagnosis;
      if (cleanTreatment) createPayload.treatment = cleanTreatment;
      if (cleanPrognosis) createPayload.prognosis = cleanPrognosis;
      if (cleanPreventiveMeasures) createPayload.preventiveMeasures = cleanPreventiveMeasures;
      if (cleanFollowUpDate) createPayload.followUpDate = cleanFollowUpDate;
      if (roomCode) createPayload.roomCode = roomCode;

      await setDoc(doc(db, 'shops', shop.id, 'consultations', consultationId), createPayload);
    }

    await logAuditAction({
      shop,
      operator,
      action: isEdit ? 'UPDATE_CONSULTATION' : 'CREATE_CONSULTATION',
      module: 'Vet Consultant',
      entityId: consultationId,
      summary: `${isEdit ? 'Updated' : 'Booked'} ${mode} (${channel}) consultation for ${cleanCustomerName} (${cleanAnimalCategory})`,
    });

    return consultationId;
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function updateVetConsultationSession(
  shop: Shop,
  operator: ActiveOperator,
  consultation: VetConsultation,
  patch: {
    status?: ConsultationStatus;
    symptoms?: string;
    vitals?: string;
    diagnosis?: string;
    prescription?: string;
    chiefComplaint?: string;
    clinicalHistory?: string;
    clinicalFindings?: string;
    tentativeDiagnosis?: string;
    sampleCollection?: string;
    confirmatoryDiagnosis?: string;
    treatment?: string;
    prognosis?: string;
    preventiveMeasures?: string;
    followUpDate?: string;
    paymentStatus?: 'paid' | 'pending';
    paymentMode?: 'Cash' | 'UPI' | 'Credit';
    callDurationSeconds?: number;
  }
) {
  const path = `shops/${shop.id}/consultations/${consultation.id}`;
  const updatePayload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (patch.status !== undefined) updatePayload.status = patch.status;
  if (patch.symptoms !== undefined) updatePayload.symptoms = patch.symptoms.trim().slice(0, 600);
  if (patch.vitals !== undefined) updatePayload.vitals = patch.vitals.trim().slice(0, 240);
  if (patch.diagnosis !== undefined) updatePayload.diagnosis = patch.diagnosis.trim().slice(0, 600);
  if (patch.prescription !== undefined) updatePayload.prescription = patch.prescription.trim().slice(0, 1000);
  if (patch.chiefComplaint !== undefined) updatePayload.chiefComplaint = patch.chiefComplaint.trim().slice(0, 400);
  if (patch.clinicalHistory !== undefined) updatePayload.clinicalHistory = patch.clinicalHistory.trim().slice(0, 800);
  if (patch.clinicalFindings !== undefined) updatePayload.clinicalFindings = patch.clinicalFindings.trim().slice(0, 800);
  if (patch.tentativeDiagnosis !== undefined) updatePayload.tentativeDiagnosis = patch.tentativeDiagnosis.trim().slice(0, 400);
  if (patch.sampleCollection !== undefined) updatePayload.sampleCollection = patch.sampleCollection.trim().slice(0, 400);
  if (patch.confirmatoryDiagnosis !== undefined) updatePayload.confirmatoryDiagnosis = patch.confirmatoryDiagnosis.trim().slice(0, 400);
  if (patch.treatment !== undefined) updatePayload.treatment = patch.treatment.trim().slice(0, 1200);
  if (patch.prognosis !== undefined) updatePayload.prognosis = patch.prognosis.trim().slice(0, 300);
  if (patch.preventiveMeasures !== undefined) updatePayload.preventiveMeasures = patch.preventiveMeasures.trim().slice(0, 800);
  if (patch.followUpDate !== undefined) updatePayload.followUpDate = patch.followUpDate.trim().slice(0, 20);
  if (patch.paymentStatus !== undefined) updatePayload.paymentStatus = patch.paymentStatus;
  if (patch.paymentMode !== undefined) updatePayload.paymentMode = patch.paymentMode;
  if (patch.callDurationSeconds !== undefined) {
    updatePayload.callDurationSeconds = Math.max(
      0,
      Math.min(86400, Math.floor(Number(patch.callDurationSeconds) || 0))
    );
  }

  try {
    await updateDoc(doc(db, 'shops', shop.id, 'consultations', consultation.id), updatePayload);
    await logAuditAction({
      shop,
      operator,
      action: 'UPDATE_CONSULTATION_SESSION',
      module: 'Vet Consultant',
      entityId: consultation.id,
      summary: `Updated consultation ${consultation.consultationCode} (${consultation.customerName}) -> ${
        patch.status || consultation.status
      }`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteVetConsultation(
  shop: Shop,
  operator: ActiveOperator,
  consultation: VetConsultation
) {
  const path = `shops/${shop.id}/consultations/${consultation.id}`;
  try {
    await deleteDoc(doc(db, 'shops', shop.id, 'consultations', consultation.id));
    await logAuditAction({
      shop,
      operator,
      action: 'DELETE_CONSULTATION',
      module: 'Vet Consultant',
      entityId: consultation.id,
      summary: `Deleted consultation ${consultation.consultationCode} for ${consultation.customerName}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =========================================================================
// Pet Grooming Salon Appointments (CRUD + Session Status / Payment Updates)
// =========================================================================
export async function savePetGrooming(
  shop: Shop,
  operator: ActiveOperator,
  input: {
    id?: string;
    customerId?: string;
    customerName: string;
    customerMobile: string;
    petName: string;
    petSpecies: PetSpecies;
    petBreed: string;
    coatType: PetCoatType;
    petWeightKg: number;
    packageType: GroomingPackageType;
    services: string[];
    groomerName: string;
    scheduledDate: string;
    scheduledTime: string;
    status: GroomingStatus;
    groomingNotes: string;
    nextGroomingDate?: string;
    serviceFee: number;
    discountAmount: number;
    paymentStatus: 'paid' | 'pending';
    paymentMode: 'Cash' | 'UPI' | 'Credit';
  }
): Promise<string> {
  const isEdit = Boolean(input.id);
  const groomingId = input.id || generateSafeId('grm');
  const path = `shops/${shop.id}/petGroomings/${groomingId}`;

  const cleanServices = input.services
    .map((s) => s.trim().slice(0, 60))
    .filter(Boolean)
    .slice(0, 12);
  if (cleanServices.length === 0) {
    cleanServices.push('Basic Bath & Brush');
  }

  const serviceFee = round2(Math.max(0, Math.min(100000, Number(input.serviceFee) || 0)));
  const discountAmount = round2(Math.max(0, Math.min(serviceFee, Number(input.discountAmount) || 0)));
  const totalAmount = round2(Math.max(0, Math.min(100000, serviceFee - discountAmount)));
  const petWeightKg = round2(Math.max(0, Math.min(150, Number(input.petWeightKg) || 0)));

  const bookingCode = `GRM-${String(Date.now()).slice(-6)}`;

  try {
    if (isEdit) {
      await updateDoc(doc(db, 'shops', shop.id, 'petGroomings', groomingId), {
        customerId: (input.customerId || '').trim().slice(0, 128),
        customerName: input.customerName.trim().slice(0, 120),
        customerMobile: (input.customerMobile || '').trim().slice(0, 16),
        petName: input.petName.trim().slice(0, 80),
        petSpecies: input.petSpecies,
        petBreed: (input.petBreed || '').trim().slice(0, 80),
        coatType: input.coatType,
        petWeightKg,
        packageType: input.packageType,
        services: cleanServices,
        groomerName: input.groomerName.trim().slice(0, 100),
        scheduledDate: input.scheduledDate.trim().slice(0, 20),
        scheduledTime: input.scheduledTime.trim().slice(0, 16),
        status: input.status,
        groomingNotes: (input.groomingNotes || '').trim().slice(0, 600),
        nextGroomingDate: (input.nextGroomingDate || '').trim().slice(0, 20),
        serviceFee,
        discountAmount,
        totalAmount,
        paymentStatus: input.paymentStatus,
        paymentMode: input.paymentMode,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'shops', shop.id, 'petGroomings', groomingId), {
        shopId: shop.id,
        ownerId: shop.ownerId,
        memberUids: shop.memberUids,
        bookingCode,
        customerId: (input.customerId || '').trim().slice(0, 128),
        customerName: input.customerName.trim().slice(0, 120),
        customerMobile: (input.customerMobile || '').trim().slice(0, 16),
        petName: input.petName.trim().slice(0, 80),
        petSpecies: input.petSpecies,
        petBreed: (input.petBreed || '').trim().slice(0, 80),
        coatType: input.coatType,
        petWeightKg,
        packageType: input.packageType,
        services: cleanServices,
        groomerName: input.groomerName.trim().slice(0, 100),
        scheduledDate: input.scheduledDate.trim().slice(0, 20),
        scheduledTime: input.scheduledTime.trim().slice(0, 16),
        status: input.status,
        groomingNotes: (input.groomingNotes || '').trim().slice(0, 600),
        nextGroomingDate: (input.nextGroomingDate || '').trim().slice(0, 20),
        serviceFee,
        discountAmount,
        totalAmount,
        paymentStatus: input.paymentStatus,
        paymentMode: input.paymentMode,
        createdBy: operator.id.slice(0, 128),
        createdByName: operator.name.slice(0, 100),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await logAuditAction({
      shop,
      operator,
      action: isEdit ? 'UPDATE_PET_GROOMING' : 'CREATE_PET_GROOMING',
      module: 'Grooming',
      entityId: groomingId,
      summary: `${isEdit ? 'Updated' : 'Booked'} grooming for ${input.petName} (${input.petSpecies}) · Owner: ${input.customerName} — ₹${totalAmount.toFixed(2)}`,
    });

    return groomingId;
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function updatePetGroomingSession(
  shop: Shop,
  operator: ActiveOperator,
  appointment: PetGroomingAppointment,
  patch: {
    status?: GroomingStatus;
    groomerName?: string;
    groomingNotes?: string;
    nextGroomingDate?: string;
    paymentStatus?: 'paid' | 'pending';
    paymentMode?: 'Cash' | 'UPI' | 'Credit';
  }
) {
  const path = `shops/${shop.id}/petGroomings/${appointment.id}`;
  const updatePayload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (patch.status !== undefined) updatePayload.status = patch.status;
  if (patch.groomerName !== undefined) updatePayload.groomerName = patch.groomerName.trim().slice(0, 100);
  if (patch.groomingNotes !== undefined) updatePayload.groomingNotes = patch.groomingNotes.trim().slice(0, 600);
  if (patch.nextGroomingDate !== undefined) {
    updatePayload.nextGroomingDate = patch.nextGroomingDate.trim().slice(0, 20);
  }
  if (patch.paymentStatus !== undefined) updatePayload.paymentStatus = patch.paymentStatus;
  if (patch.paymentMode !== undefined) updatePayload.paymentMode = patch.paymentMode;

  try {
    await updateDoc(doc(db, 'shops', shop.id, 'petGroomings', appointment.id), updatePayload);
    await logAuditAction({
      shop,
      operator,
      action: 'UPDATE_PET_GROOMING_STATUS',
      module: 'Grooming',
      entityId: appointment.id,
      summary: `Updated ${appointment.bookingCode} (${appointment.petName}) -> ${
        patch.status || appointment.status
      }${patch.paymentStatus ? ` (${patch.paymentStatus})` : ''}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePetGrooming(
  shop: Shop,
  operator: ActiveOperator,
  appointment: PetGroomingAppointment
) {
  const path = `shops/${shop.id}/petGroomings/${appointment.id}`;
  try {
    await deleteDoc(doc(db, 'shops', shop.id, 'petGroomings', appointment.id));
    await logAuditAction({
      shop,
      operator,
      action: 'DELETE_PET_GROOMING',
      module: 'Grooming',
      entityId: appointment.id,
      summary: `Deleted grooming booking ${appointment.bookingCode} (${appointment.petName} · ${appointment.customerName})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =========================================================================
// Seed Realistic Veterinary Clinic & Pharmacy Data (One-click for quick testing)
// =========================================================================
export async function seedVeterinarySampleData(shop: Shop, operator: ActiveOperator) {
  const wb = writeBatch(db);
  const today = todayISO();

  const sup1Id = generateSafeId('sup');
  const sup2Id = generateSafeId('sup');
  wb.set(doc(db, 'shops', shop.id, 'suppliers', sup1Id), {
    shopId: shop.id,
    ownerId: shop.ownerId,
    adminUids: shop.adminUids,
    name: 'Sri Venkateswara Vet Pharma Distributors',
    mobile: '9848012345',
    gstin: '37AABCS1429B1Z5',
    address: 'Auto Nagar, Vijayawada, Andhra Pradesh',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  wb.set(doc(db, 'shops', shop.id, 'suppliers', sup2Id), {
    shopId: shop.id,
    ownerId: shop.ownerId,
    adminUids: shop.adminUids,
    name: 'Deccan Livestock & Poultry Agencies',
    mobile: '9440198765',
    gstin: '36AACCD9812K1Z2',
    address: 'Koti Medical Market, Hyderabad, Telangana',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const sampleProducts: {
    name: string;
    category: ProductCategory;
    medicineType: string;
    manufacturer: string;
    hsnCode: string;
    packSize: string;
    unit: string;
    mrp: number;
    purchaseRate: number;
    sellingPrice: number;
    gstPercent: number;
    barcode: string;
    minStockLevel: number;
    batchNumber: string;
    expiryDate: string;
    qty: number;
  }[] = [
    {
      name: 'Intacef Tazo 4.5g Injection',
      category: 'cattle_buffalo',
      medicineType: 'Antibiotic',
      manufacturer: 'Intas Pharmaceuticals',
      hsnCode: '30049099',
      packSize: '4.5g Vial + WFI',
      unit: 'Vial',
      mrp: 315,
      purchaseRate: 215,
      sellingPrice: 285,
      gstPercent: 12,
      barcode: '890123400101',
      minStockLevel: 15,
      batchNumber: 'INT26A04',
      expiryDate: '2027-09-30',
      qty: 42,
    },
    {
      name: 'Melonex Plus 100ml Injection',
      category: 'cattle_buffalo',
      medicineType: 'Anti-inflammatory / Analgesic',
      manufacturer: 'Intas Pharmaceuticals',
      hsnCode: '30049099',
      packSize: '100ml Vial',
      unit: 'Bottle',
      mrp: 245,
      purchaseRate: 162,
      sellingPrice: 225,
      gstPercent: 12,
      barcode: '890123400102',
      minStockLevel: 12,
      batchNumber: 'MLP26C11',
      expiryDate: '2027-06-30',
      qty: 30,
    },
    {
      name: 'Ostovet Forte 1L Calcium Liquid',
      category: 'cattle_buffalo',
      medicineType: 'Calcium & Feed Supplement',
      manufacturer: 'Virbac Animal Health',
      hsnCode: '23099010',
      packSize: '1 Litre Bottle',
      unit: 'Bottle',
      mrp: 390,
      purchaseRate: 268,
      sellingPrice: 360,
      gstPercent: 5,
      barcode: '890123400103',
      minStockLevel: 10,
      batchNumber: 'OST26D09',
      expiryDate: '2027-11-30',
      qty: 28,
    },
    {
      name: 'Albomar 100ml Dewormer Suspension',
      category: 'sheep_goat',
      medicineType: 'Dewormer / Anthelmintic',
      manufacturer: 'Virbac Animal Health',
      hsnCode: '30049099',
      packSize: '100ml Bottle',
      unit: 'Bottle',
      mrp: 135,
      purchaseRate: 88,
      sellingPrice: 125,
      gstPercent: 12,
      barcode: '890123400104',
      minStockLevel: 15,
      batchNumber: 'ALB26B02',
      expiryDate: '2027-01-15', // Near expiry alert!
      qty: 18,
    },
    {
      name: 'Enrocin 10% Poultry Oral Solution 500ml',
      category: 'poultry',
      medicineType: 'Antibiotic',
      manufacturer: 'Venkateshwara Hatcheries',
      hsnCode: '30042099',
      packSize: '500ml Bottle',
      unit: 'Bottle',
      mrp: 480,
      purchaseRate: 340,
      sellingPrice: 445,
      gstPercent: 12,
      barcode: '890123400105',
      minStockLevel: 10,
      batchNumber: 'ENR26E19',
      expiryDate: '2027-08-31',
      qty: 6, // Low stock alert!
    },
    {
      name: 'Drontal Plus Tasty Dog Dewormer Tablet',
      category: 'dog_cat',
      medicineType: 'Dewormer / Anthelmintic',
      manufacturer: 'Elanco Animal Health',
      hsnCode: '30049099',
      packSize: 'Strip of 6 Tabs',
      unit: 'Strip',
      mrp: 660,
      purchaseRate: 465,
      sellingPrice: 615,
      gstPercent: 12,
      barcode: '890123400106',
      minStockLevel: 8,
      batchNumber: 'DRN26F05',
      expiryDate: '2028-02-28',
      qty: 20,
    },
    {
      name: 'Heavy Duty Nylon Dog Collar & Leash Set',
      category: 'pet_accessories',
      medicineType: 'Pet Accessory',
      manufacturer: 'PetsCare India',
      hsnCode: '42010000',
      packSize: '1 Set (Medium)',
      unit: 'Set',
      mrp: 450,
      purchaseRate: 240,
      sellingPrice: 395,
      gstPercent: 18,
      barcode: '890123400107',
      minStockLevel: 5,
      batchNumber: 'ACC2601',
      expiryDate: '2030-12-31',
      qty: 14,
    },
    {
      name: 'Stainless Steel Teat Dip Cup & Milk Strip Cup',
      category: 'dairy_equipment',
      medicineType: 'Dairy Equipment',
      manufacturer: 'Kamdhenu Dairy Tech',
      hsnCode: '84349090',
      packSize: '1 Unit',
      unit: 'Piece',
      mrp: 520,
      purchaseRate: 310,
      sellingPrice: 475,
      gstPercent: 12,
      barcode: '890123400108',
      minStockLevel: 5,
      batchNumber: 'DRY2603',
      expiryDate: '2030-12-31',
      qty: 9,
    },
  ];

  for (const sp of sampleProducts) {
    const prodId = generateSafeId('prod');
    const batId = generateSafeId('bat');
    const ledId = generateSafeId('led');

    wb.set(doc(db, 'shops', shop.id, 'products', prodId), {
      shopId: shop.id,
      ownerId: shop.ownerId,
      memberUids: shop.memberUids,
      name: sp.name,
      category: sp.category,
      medicineType: sp.medicineType,
      manufacturer: sp.manufacturer,
      hsnCode: sp.hsnCode,
      packSize: sp.packSize,
      unit: sp.unit,
      mrp: sp.mrp,
      purchaseRate: sp.purchaseRate,
      sellingPrice: sp.sellingPrice,
      gstPercent: sp.gstPercent,
      barcode: sp.barcode,
      minStockLevel: sp.minStockLevel,
      totalStock: sp.qty,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    wb.set(doc(db, 'shops', shop.id, 'batches', batId), {
      shopId: shop.id,
      ownerId: shop.ownerId,
      memberUids: shop.memberUids,
      productId: prodId,
      productName: sp.name,
      category: sp.category,
      batchNumber: sp.batchNumber,
      expiryDate: sp.expiryDate,
      mrp: sp.mrp,
      purchaseRate: sp.purchaseRate,
      sellingPrice: sp.sellingPrice,
      gstPercent: sp.gstPercent,
      quantity: sp.qty,
      freeQuantity: 0,
      hsnCode: sp.hsnCode,
      manufacturer: sp.manufacturer,
      packSize: sp.packSize,
      supplierId: sup1Id,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    wb.set(doc(db, 'shops', shop.id, 'stockLedger', ledId), {
      shopId: shop.id,
      ownerId: shop.ownerId,
      memberUids: shop.memberUids,
      productId: prodId,
      productName: sp.name,
      batchId: batId,
      batchNumber: sp.batchNumber,
      type: 'purchase',
      qtyChange: sp.qty,
      balanceAfter: sp.qty,
      refNumber: 'OPENING-SEED',
      notes: 'Initial clinic pharmacy stock',
      performedBy: operator.id,
      performedByName: operator.name,
      createdAt: serverTimestamp(),
    });
  }

  // Sample Farmers & Pet Owners
  const sampleCustomers = [
    {
      name: 'Rama Krishna Reddy',
      mobile: '9848221100',
      villageTown: 'Gannavaram',
      address: 'Main Road Dairy Farm, Plot 14',
      animalCategory: 'Cattle / Buffalo',
      animalDetails: '12 Murrah Buffaloes, 4 HF Cows',
      farmerId: 'AP-FRM-1042',
    },
    {
      name: 'Venkateswarlu Goud',
      mobile: '9701445566',
      villageTown: 'Nuzvid',
      address: 'Near Veterinary Hospital Road',
      animalCategory: 'Sheep / Goat',
      animalDetails: '65 Nellore Jodipi Sheep',
      farmerId: 'AP-FRM-1088',
    },
    {
      name: 'Lakshmi Narayana Poultry',
      mobile: '9989776655',
      villageTown: 'Hanuman Junction',
      address: 'Bypass Road Poultry Shed #3',
      animalCategory: 'Poultry Farm',
      animalDetails: '8,000 Broiler Birds',
      farmerId: 'AP-PLT-2210',
    },
    {
      name: 'Sravani Chowdary',
      mobile: '9121334455',
      villageTown: 'Vijayawada',
      address: 'Benz Circle, Flat 302',
      animalCategory: 'Dog / Cat (Pet)',
      animalDetails: '1 Golden Retriever (3 yrs), 1 Persian Cat',
      farmerId: '',
    },
  ];

  for (const c of sampleCustomers) {
    const cid = generateSafeId('cust');
    wb.set(doc(db, 'shops', shop.id, 'customers', cid), {
      shopId: shop.id,
      ownerId: shop.ownerId,
      memberUids: shop.memberUids,
      ...c,
      outstandingBalance: 0,
      totalPurchases: 0,
      invoiceCount: 0,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // Sample Clinic Operating Expense
  const expId = generateSafeId('exp');
  wb.set(doc(db, 'shops', shop.id, 'expenses', expId), {
    shopId: shop.id,
    ownerId: shop.ownerId,
    adminUids: shop.adminUids,
    date: today,
    entryType: 'expense',
    category: 'Electricity & Cold Chain',
    description: 'Vaccine refrigerator power & clinic utility bill',
    amount: 2450,
    paymentMode: 'UPI',
    createdBy: operator.id,
    createdByName: operator.name,
    createdAt: serverTimestamp(),
  });

  try {
    await wb.commit();
    await logAuditAction({
      shop,
      operator,
      action: 'SEED_SAMPLE_DATA',
      module: 'Settings',
      entityId: shop.id,
      summary: 'Loaded 8 veterinary medicines, 2 suppliers, 4 customers, and sample expense',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `shops/${shop.id}`);
  }
}

// =========================================================================
// Seed Starter Pet Store Retail Catalog (Pet Food, Grooming, Accessories, Care)
// =========================================================================
export async function seedPetStoreStarterCatalog(
  shop: Shop,
  operator: ActiveOperator,
  existingProducts: Product[]
): Promise<number> {
  const existingNames = new Set(existingProducts.map((p) => p.name.trim().toLowerCase()));

  const starterItems: {
    name: string;
    category: ProductCategory;
    medicineType: string;
    manufacturer: string;
    hsnCode: string;
    packSize: string;
    unit: string;
    mrp: number;
    purchaseRate: number;
    sellingPrice: number;
    gstPercent: number;
    barcode: string;
    minStockLevel: number;
    batchNumber: string;
    expiryDate: string;
    qty: number;
  }[] = [
    {
      name: 'Royal Canin Maxi Adult Dog Dry Food 4kg',
      category: 'pet_accessories',
      medicineType: 'Pet Food & Treats',
      manufacturer: 'Royal Canin India',
      hsnCode: '23091000',
      packSize: '4 kg Pack',
      unit: 'Bag',
      mrp: 3150,
      purchaseRate: 2420,
      sellingPrice: 2990,
      gstPercent: 18,
      barcode: '890456700201',
      minStockLevel: 4,
      batchNumber: 'RCM26A12',
      expiryDate: '2028-04-30',
      qty: 12,
    },
    {
      name: 'Whiskas Ocean Fish Adult Cat Food 1.2kg',
      category: 'pet_accessories',
      medicineType: 'Pet Food & Treats',
      manufacturer: 'Mars Petcare',
      hsnCode: '23091000',
      packSize: '1.2 kg Pack',
      unit: 'Bag',
      mrp: 485,
      purchaseRate: 365,
      sellingPrice: 460,
      gstPercent: 18,
      barcode: '890456700202',
      minStockLevel: 6,
      batchNumber: 'WHK26B08',
      expiryDate: '2028-02-28',
      qty: 18,
    },
    {
      name: 'Himalaya Erina-EP Anti-Tick & Flea Pet Shampoo 200ml',
      category: 'pet_accessories',
      medicineType: 'Grooming & Shampoo',
      manufacturer: 'Himalaya Wellness',
      hsnCode: '33051090',
      packSize: '200ml Bottle',
      unit: 'Bottle',
      mrp: 295,
      purchaseRate: 205,
      sellingPrice: 280,
      gstPercent: 18,
      barcode: '890456700203',
      minStockLevel: 8,
      batchNumber: 'HER26C05',
      expiryDate: '2028-09-30',
      qty: 24,
    },
    {
      name: 'Oatmeal & Aloe Sensitive Coat Dog Shampoo 350ml',
      category: 'pet_accessories',
      medicineType: 'Grooming & Shampoo',
      manufacturer: 'Virbac Pet Care',
      hsnCode: '33051090',
      packSize: '350ml Pump',
      unit: 'Bottle',
      mrp: 540,
      purchaseRate: 375,
      sellingPrice: 510,
      gstPercent: 18,
      barcode: '890456700204',
      minStockLevel: 5,
      batchNumber: 'OAT26D14',
      expiryDate: '2028-11-30',
      qty: 15,
    },
    {
      name: 'Stainless Steel Anti-Skid Twin Pet Feeding Bowl Set',
      category: 'pet_accessories',
      medicineType: 'Pet Accessory',
      manufacturer: 'PetsCare India',
      hsnCode: '73239390',
      packSize: 'Medium Twin Bowl',
      unit: 'Set',
      mrp: 680,
      purchaseRate: 410,
      sellingPrice: 620,
      gstPercent: 18,
      barcode: '890456700205',
      minStockLevel: 4,
      batchNumber: 'BWL2601',
      expiryDate: '2031-12-31',
      qty: 11,
    },
    {
      name: 'Virbac Nutrich Coat & Multivitamin Pet Tablets (60s)',
      category: 'dog_cat',
      medicineType: 'Vitamin & Mineral',
      manufacturer: 'Virbac Animal Health',
      hsnCode: '30045090',
      packSize: '60 Chewable Tabs',
      unit: 'Bottle',
      mrp: 495,
      purchaseRate: 345,
      sellingPrice: 465,
      gstPercent: 12,
      barcode: '890456700206',
      minStockLevel: 6,
      batchNumber: 'VNT26E09',
      expiryDate: '2028-06-30',
      qty: 16,
    },
  ];

  const toAdd = starterItems.filter((item) => !existingNames.has(item.name.toLowerCase()));
  if (toAdd.length === 0) return 0;

  const wb = writeBatch(db);
  for (const sp of toAdd) {
    const prodId = generateSafeId('prod');
    const batId = generateSafeId('bat');
    const ledId = generateSafeId('led');

    wb.set(doc(db, 'shops', shop.id, 'products', prodId), {
      shopId: shop.id,
      ownerId: shop.ownerId,
      memberUids: shop.memberUids,
      name: sp.name,
      category: sp.category,
      medicineType: sp.medicineType,
      manufacturer: sp.manufacturer,
      hsnCode: sp.hsnCode,
      packSize: sp.packSize,
      unit: sp.unit,
      mrp: sp.mrp,
      purchaseRate: sp.purchaseRate,
      sellingPrice: sp.sellingPrice,
      gstPercent: sp.gstPercent,
      barcode: sp.barcode,
      minStockLevel: sp.minStockLevel,
      totalStock: sp.qty,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    wb.set(doc(db, 'shops', shop.id, 'batches', batId), {
      shopId: shop.id,
      ownerId: shop.ownerId,
      memberUids: shop.memberUids,
      productId: prodId,
      productName: sp.name,
      category: sp.category,
      batchNumber: sp.batchNumber,
      expiryDate: sp.expiryDate,
      mrp: sp.mrp,
      purchaseRate: sp.purchaseRate,
      sellingPrice: sp.sellingPrice,
      gstPercent: sp.gstPercent,
      quantity: sp.qty,
      freeQuantity: 0,
      hsnCode: sp.hsnCode,
      manufacturer: sp.manufacturer,
      packSize: sp.packSize,
      supplierId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    wb.set(doc(db, 'shops', shop.id, 'stockLedger', ledId), {
      shopId: shop.id,
      ownerId: shop.ownerId,
      memberUids: shop.memberUids,
      productId: prodId,
      productName: sp.name,
      batchId: batId,
      batchNumber: sp.batchNumber,
      type: 'purchase',
      qtyChange: sp.qty,
      balanceAfter: sp.qty,
      refNumber: 'PET-STORE-SEED',
      notes: 'Initial Pet Stores retail catalog stock',
      performedBy: operator.id,
      performedByName: operator.name,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await wb.commit();
    await logAuditAction({
      shop,
      operator,
      action: 'SEED_PET_STORE',
      module: 'Pet Stores',
      entityId: shop.id,
      summary: `Added ${toAdd.length} starter Pet Stores items to retail inventory`,
    });
    return toAdd.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `shops/${shop.id}/products`);
  }
}

export async function seedPetStoreSectionCatalog(
  shop: Shop,
  operator: ActiveOperator,
  existingProducts: Product[],
  section: 'pet_foods' | 'pet_accessories'
): Promise<number> {
  const existingNames = new Set(existingProducts.map((p) => p.name.trim().toLowerCase()));

  const petFoodItems: {
    name: string;
    category: ProductCategory;
    medicineType: string;
    manufacturer: string;
    hsnCode: string;
    packSize: string;
    unit: string;
    mrp: number;
    purchaseRate: number;
    sellingPrice: number;
    gstPercent: number;
    barcode: string;
    minStockLevel: number;
    batchNumber: string;
    expiryDate: string;
    qty: number;
  }[] = [
    {
      name: 'Royal Canin Maxi Adult Dog Dry Food 4kg',
      category: 'pet_accessories',
      medicineType: 'Pet Food & Treats',
      manufacturer: 'Royal Canin India',
      hsnCode: '23091000',
      packSize: '4 kg Pack',
      unit: 'Bag',
      mrp: 3150,
      purchaseRate: 2420,
      sellingPrice: 2990,
      gstPercent: 18,
      barcode: '890456700201',
      minStockLevel: 4,
      batchNumber: 'RCM26A12',
      expiryDate: '2028-04-30',
      qty: 12,
    },
    {
      name: 'Pedigree Puppy Chicken & Milk Dry Dog Food 3kg',
      category: 'pet_accessories',
      medicineType: 'Pet Food & Treats',
      manufacturer: 'Mars Petcare',
      hsnCode: '23091000',
      packSize: '3 kg Pack',
      unit: 'Bag',
      mrp: 870,
      purchaseRate: 675,
      sellingPrice: 820,
      gstPercent: 18,
      barcode: '890456700211',
      minStockLevel: 6,
      batchNumber: 'PED26F18',
      expiryDate: '2028-05-31',
      qty: 16,
    },
    {
      name: 'Drools Focus Adult Super Premium Dog Food 4kg',
      category: 'pet_accessories',
      medicineType: 'Pet Food & Treats',
      manufacturer: 'Drools Pet Food',
      hsnCode: '23091000',
      packSize: '4 kg Pack',
      unit: 'Bag',
      mrp: 1799,
      purchaseRate: 1320,
      sellingPrice: 1650,
      gstPercent: 18,
      barcode: '890456700212',
      minStockLevel: 4,
      batchNumber: 'DRL26G04',
      expiryDate: '2028-07-31',
      qty: 10,
    },
    {
      name: 'Whiskas Ocean Fish Adult Cat Food 1.2kg',
      category: 'pet_accessories',
      medicineType: 'Pet Food & Treats',
      manufacturer: 'Mars Petcare',
      hsnCode: '23091000',
      packSize: '1.2 kg Pack',
      unit: 'Bag',
      mrp: 485,
      purchaseRate: 365,
      sellingPrice: 460,
      gstPercent: 18,
      barcode: '890456700202',
      minStockLevel: 6,
      batchNumber: 'WHK26B08',
      expiryDate: '2028-02-28',
      qty: 18,
    },
    {
      name: 'Me-O Tuna & Chicken Wet Cat Food Pouches (12x80g)',
      category: 'pet_accessories',
      medicineType: 'Pet Food & Treats',
      manufacturer: 'Perfect Companion',
      hsnCode: '23091000',
      packSize: '12 x 80g Box',
      unit: 'Box',
      mrp: 540,
      purchaseRate: 395,
      sellingPrice: 510,
      gstPercent: 18,
      barcode: '890456700213',
      minStockLevel: 5,
      batchNumber: 'MEO26H22',
      expiryDate: '2028-06-30',
      qty: 14,
    },
    {
      name: 'JerHigh Chicken Jerky Dog Treats 70g',
      category: 'pet_accessories',
      medicineType: 'Pet Food & Treats',
      manufacturer: 'JerHigh India',
      hsnCode: '23091000',
      packSize: '70g Pouch',
      unit: 'Pouch',
      mrp: 230,
      purchaseRate: 165,
      sellingPrice: 215,
      gstPercent: 18,
      barcode: '890456700214',
      minStockLevel: 8,
      batchNumber: 'JRH26J11',
      expiryDate: '2028-03-31',
      qty: 22,
    },
  ];

  const petAccessoryItems: typeof petFoodItems = [
    {
      name: 'Stainless Steel Anti-Skid Twin Pet Feeding Bowl Set',
      category: 'pet_accessories',
      medicineType: 'Pet Accessory',
      manufacturer: 'PetsCare India',
      hsnCode: '73239390',
      packSize: 'Medium Twin Bowl',
      unit: 'Set',
      mrp: 680,
      purchaseRate: 410,
      sellingPrice: 620,
      gstPercent: 18,
      barcode: '890456700205',
      minStockLevel: 4,
      batchNumber: 'BWL2601',
      expiryDate: '2031-12-31',
      qty: 11,
    },
    {
      name: 'Padded Nylon Dog Harness & Reflective Leash Set (M/L)',
      category: 'pet_accessories',
      medicineType: 'Pet Accessory',
      manufacturer: 'Trixie Pet India',
      hsnCode: '42010000',
      packSize: 'Medium / Large',
      unit: 'Set',
      mrp: 850,
      purchaseRate: 540,
      sellingPrice: 790,
      gstPercent: 18,
      barcode: '890456700221',
      minStockLevel: 4,
      batchNumber: 'HRN26A09',
      expiryDate: '2032-12-31',
      qty: 14,
    },
    {
      name: 'Slicker Coat Brush & Safety Nail Clipper Grooming Kit',
      category: 'pet_accessories',
      medicineType: 'Grooming & Shampoo',
      manufacturer: 'Wahl Pet Care',
      hsnCode: '96032900',
      packSize: '2-Piece Kit',
      unit: 'Kit',
      mrp: 595,
      purchaseRate: 380,
      sellingPrice: 540,
      gstPercent: 18,
      barcode: '890456700222',
      minStockLevel: 5,
      batchNumber: 'GRK26B15',
      expiryDate: '2032-12-31',
      qty: 12,
    },
    {
      name: 'Washable Orthopedic Plush Pet Cushion Bed (Medium)',
      category: 'pet_accessories',
      medicineType: 'Pet Accessory',
      manufacturer: 'PetsCare India',
      hsnCode: '94049099',
      packSize: '75 x 55 cm',
      unit: 'Piece',
      mrp: 1650,
      purchaseRate: 1080,
      sellingPrice: 1490,
      gstPercent: 18,
      barcode: '890456700223',
      minStockLevel: 3,
      batchNumber: 'BED26C07',
      expiryDate: '2032-12-31',
      qty: 7,
    },
    {
      name: 'Cotton Rope Chew & Rubber Squeaky Toy Combo Pack',
      category: 'pet_accessories',
      medicineType: 'Pet Accessory',
      manufacturer: 'Trixie Pet India',
      hsnCode: '95030090',
      packSize: '3-Piece Pack',
      unit: 'Pack',
      mrp: 399,
      purchaseRate: 240,
      sellingPrice: 360,
      gstPercent: 18,
      barcode: '890456700224',
      minStockLevel: 6,
      batchNumber: 'TOY26D03',
      expiryDate: '2032-12-31',
      qty: 18,
    },
    {
      name: 'Himalaya Erina-EP Anti-Tick & Flea Pet Shampoo 200ml',
      category: 'pet_accessories',
      medicineType: 'Grooming & Shampoo',
      manufacturer: 'Himalaya Wellness',
      hsnCode: '33051090',
      packSize: '200ml Bottle',
      unit: 'Bottle',
      mrp: 295,
      purchaseRate: 205,
      sellingPrice: 280,
      gstPercent: 18,
      barcode: '890456700203',
      minStockLevel: 8,
      batchNumber: 'HER26C05',
      expiryDate: '2028-09-30',
      qty: 24,
    },
  ];

  const sourceList = section === 'pet_foods' ? petFoodItems : petAccessoryItems;
  const toAdd = sourceList.filter((item) => !existingNames.has(item.name.toLowerCase()));
  if (toAdd.length === 0) return 0;

  const wb = writeBatch(db);
  for (const sp of toAdd) {
    const prodId = generateSafeId('prod');
    const batId = generateSafeId('bat');
    const ledId = generateSafeId('led');

    wb.set(doc(db, 'shops', shop.id, 'products', prodId), {
      shopId: shop.id,
      ownerId: shop.ownerId,
      memberUids: shop.memberUids,
      name: sp.name.slice(0, 160),
      category: sp.category,
      medicineType: sp.medicineType.slice(0, 80),
      manufacturer: sp.manufacturer.slice(0, 120),
      hsnCode: sp.hsnCode.slice(0, 20),
      packSize: sp.packSize.slice(0, 60),
      unit: sp.unit.slice(0, 30),
      mrp: sp.mrp,
      purchaseRate: sp.purchaseRate,
      sellingPrice: sp.sellingPrice,
      gstPercent: sp.gstPercent,
      barcode: sp.barcode.slice(0, 64),
      minStockLevel: sp.minStockLevel,
      totalStock: sp.qty,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    wb.set(doc(db, 'shops', shop.id, 'batches', batId), {
      shopId: shop.id,
      ownerId: shop.ownerId,
      memberUids: shop.memberUids,
      productId: prodId,
      productName: sp.name.slice(0, 160),
      category: sp.category,
      batchNumber: sp.batchNumber.slice(0, 60),
      expiryDate: sp.expiryDate.slice(0, 20),
      mrp: sp.mrp,
      purchaseRate: sp.purchaseRate,
      sellingPrice: sp.sellingPrice,
      gstPercent: sp.gstPercent,
      quantity: sp.qty,
      freeQuantity: 0,
      hsnCode: sp.hsnCode.slice(0, 20),
      manufacturer: sp.manufacturer.slice(0, 120),
      packSize: sp.packSize.slice(0, 60),
      supplierId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    wb.set(doc(db, 'shops', shop.id, 'stockLedger', ledId), {
      shopId: shop.id,
      ownerId: shop.ownerId,
      memberUids: shop.memberUids,
      productId: prodId,
      productName: sp.name.slice(0, 160),
      batchId: batId,
      batchNumber: sp.batchNumber.slice(0, 60),
      type: 'purchase',
      qtyChange: sp.qty,
      balanceAfter: sp.qty,
      refNumber: section === 'pet_foods' ? 'PET-FOOD-SEED' : 'PET-ACC-SEED',
      notes:
        section === 'pet_foods'
          ? 'Initial Pet Foods retail catalog stock'
          : 'Initial Pet Accessories retail catalog stock',
      performedBy: operator.id.slice(0, 128),
      performedByName: operator.name.slice(0, 100),
      createdAt: serverTimestamp(),
    });
  }

  try {
    await wb.commit();
    await logAuditAction({
      shop,
      operator,
      action: section === 'pet_foods' ? 'SEED_PET_FOODS' : 'SEED_PET_ACCESSORIES',
      module: 'Pet Stores',
      entityId: shop.id,
      summary: `Added ${toAdd.length} starter ${
        section === 'pet_foods' ? 'Pet Foods' : 'Pet Accessories'
      } items to retail inventory`,
    });
    return toAdd.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `shops/${shop.id}/products`);
  }
}

// =========================================================================
// App Sign-In Access Control & Revocation (Google Accounts + Desk Staff)
// =========================================================================
export async function syncSignedInAppUser(
  user: { uid: string; email: string; displayName: string; photoURL: string },
  shopId?: string
): Promise<void> {
  const email = user.email.trim().toLowerCase().slice(0, 160);
  if (!email) return;

  const displayName = (user.displayName || email.split('@')[0] || 'User').trim().slice(0, 120);
  const photoUrl = (user.photoURL || '').trim().slice(0, 500);
  const ref = doc(db, 'appUsers', user.uid);
  const path = `appUsers/${user.uid}`;

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email,
        displayName,
        photoUrl,
        shopId: (shopId || '').slice(0, 128),
        status: 'active',
        revokedReason: '',
        revokedBy: '',
        lastLoginAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const data = snap.data();
      if (data.status === 'revoked') {
        return;
      }
      await updateDoc(ref, {
        displayName,
        photoUrl,
        shopId: (shopId !== undefined ? shopId : data.shopId || '').slice(0, 128),
        lastLoginAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    if (msg.includes('client is offline') || msg.includes('unavailable')) {
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function revokeAppUserAccess(
  shop: Shop | null,
  operator: ActiveOperator,
  targetUser: AppUser,
  reason = ''
): Promise<void> {
  const normalizedEmail = targetUser.email.trim().toLowerCase();
  if (normalizedEmail === SUPER_ADMIN_EMAIL) {
    throw new Error('Primary application owner access cannot be removed.');
  }

  const cleanReason = reason.trim().slice(0, 240);
  const cleanBy = (operator.name || 'Admin').trim().slice(0, 160);
  const emailKey = await hashEmailKey(normalizedEmail);

  try {
    await updateDoc(doc(db, 'appUsers', targetUser.uid), {
      status: 'revoked',
      revokedReason: cleanReason,
      revokedBy: cleanBy,
      revokedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const revRef = doc(db, 'revokedEmails', emailKey);
    const revSnap = await getDoc(revRef);
    if (revSnap.exists()) {
      await updateDoc(revRef, {
        reason: cleanReason,
        revokedBy: cleanBy,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(revRef, {
        emailKey,
        email: normalizedEmail.slice(0, 160),
        reason: cleanReason,
        revokedBy: cleanBy,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Also remove from active shop membership if this user belongs to the shop
    if (shop && targetUser.uid !== shop.ownerId) {
      if (shop.memberUids.includes(targetUser.uid) || shop.adminUids.includes(targetUser.uid)) {
        await updateDoc(doc(db, 'shops', shop.id), {
          memberUids: arrayRemove(targetUser.uid),
          adminUids: arrayRemove(targetUser.uid),
          updatedAt: serverTimestamp(),
        });
      }
      const memberRef = doc(db, 'shops', shop.id, 'members', targetUser.uid);
      const memberSnap = await getDoc(memberRef);
      if (memberSnap.exists()) {
        await updateDoc(memberRef, {
          active: false,
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (shop) {
      await logAuditAction({
        shop,
        operator,
        action: 'REVOKE_USER_ACCESS',
        module: 'Access Control',
        entityId: targetUser.uid,
        summary: `Removed app sign-in access for ${targetUser.displayName} (${normalizedEmail})${cleanReason ? ` — ${cleanReason}` : ''}`,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `appUsers/${targetUser.uid}`);
  }
}

export async function restoreAppUserAccess(
  shop: Shop | null,
  operator: ActiveOperator,
  targetUser: AppUser
): Promise<void> {
  const normalizedEmail = targetUser.email.trim().toLowerCase();
  const emailKey = await hashEmailKey(normalizedEmail);

  try {
    await updateDoc(doc(db, 'appUsers', targetUser.uid), {
      status: 'active',
      revokedReason: '',
      revokedBy: '',
      updatedAt: serverTimestamp(),
    });

    const revRef = doc(db, 'revokedEmails', emailKey);
    const revSnap = await getDoc(revRef);
    if (revSnap.exists()) {
      await deleteDoc(revRef);
    }

    if (shop) {
      await logAuditAction({
        shop,
        operator,
        action: 'RESTORE_USER_ACCESS',
        module: 'Access Control',
        entityId: targetUser.uid,
        summary: `Restored app sign-in access for ${targetUser.displayName} (${normalizedEmail})`,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `appUsers/${targetUser.uid}`);
  }
}

export async function revokeEmailAccess(
  shop: Shop | null,
  operator: ActiveOperator,
  emailInput: string,
  reason = '',
  existingAppUsers: AppUser[] = []
): Promise<void> {
  const normalizedEmail = emailInput.trim().toLowerCase();
  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  if (normalizedEmail === SUPER_ADMIN_EMAIL) {
    throw new Error('Primary application owner email cannot be blocked.');
  }

  const cleanReason = reason.trim().slice(0, 240);
  const cleanBy = (operator.name || 'Admin').trim().slice(0, 160);
  const emailKey = await hashEmailKey(normalizedEmail);

  try {
    const revRef = doc(db, 'revokedEmails', emailKey);
    const revSnap = await getDoc(revRef);
    if (revSnap.exists()) {
      await updateDoc(revRef, {
        reason: cleanReason,
        revokedBy: cleanBy,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(revRef, {
        emailKey,
        email: normalizedEmail.slice(0, 160),
        reason: cleanReason,
        revokedBy: cleanBy,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // If this email already exists in appUsers, revoke their live session doc too
    const matchingUser = existingAppUsers.find(
      (u) => u.email.trim().toLowerCase() === normalizedEmail
    );
    if (matchingUser && matchingUser.status !== 'revoked') {
      await updateDoc(doc(db, 'appUsers', matchingUser.uid), {
        status: 'revoked',
        revokedReason: cleanReason,
        revokedBy: cleanBy,
        revokedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (shop) {
      await logAuditAction({
        shop,
        operator,
        action: 'REVOKE_EMAIL_ACCESS',
        module: 'Access Control',
        entityId: emailKey,
        summary: `Blocked app sign-in access for ${normalizedEmail}${cleanReason ? ` — ${cleanReason}` : ''}`,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `revokedEmails/${emailKey}`);
  }
}

export async function unblockEmailAccess(
  shop: Shop | null,
  operator: ActiveOperator,
  entry: RevokedEmailEntry,
  existingAppUsers: AppUser[] = []
): Promise<void> {
  const normalizedEmail = entry.email.trim().toLowerCase();
  try {
    await deleteDoc(doc(db, 'revokedEmails', entry.emailKey));

    const matchingUser = existingAppUsers.find(
      (u) => u.email.trim().toLowerCase() === normalizedEmail && u.status === 'revoked'
    );
    if (matchingUser) {
      await updateDoc(doc(db, 'appUsers', matchingUser.uid), {
        status: 'active',
        revokedReason: '',
        revokedBy: '',
        updatedAt: serverTimestamp(),
      });
    }

    if (shop) {
      await logAuditAction({
        shop,
        operator,
        action: 'RESTORE_EMAIL_ACCESS',
        module: 'Access Control',
        entityId: entry.emailKey,
        summary: `Removed sign-in block for ${normalizedEmail}`,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `revokedEmails/${entry.emailKey}`);
  }
}

export async function toggleEmployeeActive(
  shop: Shop,
  operator: ActiveOperator,
  emp: Employee,
  nextActive: boolean
): Promise<void> {
  const path = `shops/${shop.id}/employees/${emp.id}`;
  try {
    await updateDoc(doc(db, 'shops', shop.id, 'employees', emp.id), {
      active: nextActive,
      updatedAt: serverTimestamp(),
    });
    await logAuditAction({
      shop,
      operator,
      action: nextActive ? 'RESTORE_EMPLOYEE_ACCESS' : 'REVOKE_EMPLOYEE_ACCESS',
      module: 'Employees',
      entityId: emp.id,
      summary: `${nextActive ? 'Restored' : 'Removed'} desk login access for ${emp.name} (@${emp.username})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// =========================================================================
// Security: Change Operator / Admin Password & Self-Service Account Deletion
// =========================================================================
export async function changeOperatorPassword(params: {
  shop: Shop;
  operator: ActiveOperator;
  targetEmployee: Employee;
  currentPassword: string;
  newPassword: string;
  isDemoMode?: boolean;
}): Promise<void> {
  const { shop, operator, targetEmployee, currentPassword, newPassword, isDemoMode = false } = params;

  if (!currentPassword) {
    throw new Error('Please enter your current password.');
  }
  if (newPassword.length < 4 || newPassword.length > 64) {
    throw new Error('New password must be between 4 and 64 characters.');
  }
  if (newPassword === currentPassword) {
    throw new Error('New password must be different from your current password.');
  }

  const matchesCurrent =
    isDemoMode && targetEmployee.passwordHash === DEMO_PIN_MARKER
      ? currentPassword.trim() === '1234'
      : await verifyPassword(currentPassword, targetEmployee.passwordHash);

  if (!matchesCurrent) {
    throw new Error('Current password is incorrect.');
  }

  const passwordHash = await hashPassword(newPassword);
  const path = `shops/${shop.id}/employees/${targetEmployee.id}`;
  try {
    await updateDoc(doc(db, 'shops', shop.id, 'employees', targetEmployee.id), {
      passwordHash,
      updatedAt: serverTimestamp(),
    });
    await logAuditAction({
      shop,
      operator,
      action: 'CHANGE_PASSWORD',
      module: 'Security',
      entityId: targetEmployee.id,
      summary: `Updated login password for ${targetEmployee.name} (@${targetEmployee.username})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createAdminPasswordProfile(params: {
  shop: Shop;
  operator: ActiveOperator;
  email: string;
  newPassword: string;
}): Promise<void> {
  const { shop, operator, email, newPassword } = params;
  if (newPassword.length < 4 || newPassword.length > 64) {
    throw new Error('New password must be between 4 and 64 characters.');
  }
  const empId = generateSafeId('emp');
  const passwordHash = await hashPassword(newPassword);
  const path = `shops/${shop.id}/employees/${empId}`;
  try {
    await setDoc(doc(db, 'shops', shop.id, 'employees', empId), {
      shopId: shop.id,
      ownerId: shop.ownerId,
      adminUids: shop.adminUids,
      name: (operator.name || shop.ownerName || 'Admin').trim().slice(0, 100),
      username: 'admin',
      email: email.trim().slice(0, 160),
      mobile: (shop.mobile || '').trim().slice(0, 16),
      passwordHash,
      role: 'admin',
      staffType: 'admin',
      permissions: getDefaultPermissionsForStaffType('admin'),
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAuditAction({
      shop,
      operator,
      action: 'SET_ADMIN_PASSWORD',
      module: 'Security',
      entityId: empId,
      summary: `Configured admin login password for ${shop.ownerName} (@admin)`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteOwnAccountData(params: {
  shop: Shop | null;
  uid: string;
  isOwner: boolean;
  isSuperAdmin: boolean;
}): Promise<void> {
  const { shop, uid, isOwner, isSuperAdmin } = params;

  if (shop) {
    try {
      await deleteDoc(doc(db, 'shops', shop.id, 'members', uid));
    } catch {
      // Member document may already be absent; continue deletion
    }

    if (isOwner) {
      const shopPath = `shops/${shop.id}`;
      try {
        await deleteDoc(doc(db, 'shops', shop.id));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, shopPath);
      }
    } else {
      try {
        await updateDoc(doc(db, 'shops', shop.id), {
          memberUids: arrayRemove(uid),
          adminUids: arrayRemove(uid),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-owner membership cleanup best-effort
      }
    }
  }

  try {
    await deleteDoc(doc(db, 'userShopLinks', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `userShopLinks/${uid}`);
  }

  if (!isSuperAdmin) {
    try {
      await deleteDoc(doc(db, 'appUsers', uid));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `appUsers/${uid}`);
    }
  }
}


