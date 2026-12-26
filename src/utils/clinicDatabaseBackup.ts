import {
  ActiveOperator,
  AnimalPatient,
  AnimalWeightLog,
  AuditLog,
  ClinicAdmission,
  ClinicLabReport,
  ClinicVaccination,
  Customer,
  CustomerFeedback,
  Employee,
  ExpenseEntry,
  InventoryBatch,
  PetGroomingAppointment,
  PetMedicalLink,
  Product,
  PurchaseInvoice,
  SalesInvoice,
  SalesReturn,
  Shop,
  StockLedgerEntry,
  Supplier,
  VetConsultation,
} from '../types';
import { todayISO } from './calculations';

export interface BackupSelection {
  customers: boolean;
  products: boolean;
  invoices: boolean;
  clinicalRecords: boolean;
  operations: boolean;
  administration: boolean;
}

export const CORE_BACKUP_SELECTION: BackupSelection = {
  customers: true,
  products: true,
  invoices: true,
  clinicalRecords: false,
  operations: false,
  administration: false,
};

export const FULL_BACKUP_SELECTION: BackupSelection = {
  customers: true,
  products: true,
  invoices: true,
  clinicalRecords: true,
  operations: true,
  administration: true,
};

export interface ClinicDatabaseCollections {
  shop: Shop | null;
  operator: ActiveOperator | null;
  isDemoMode: boolean;
  customers: Customer[];
  products: Product[];
  batches: InventoryBatch[];
  sales: SalesInvoice[];
  salesReturns: SalesReturn[];
  purchases: PurchaseInvoice[];
  suppliers: Supplier[];
  expenses: ExpenseEntry[];
  stockLedger: StockLedgerEntry[];
  customerFeedback: CustomerFeedback[];
  consultations: VetConsultation[];
  animalPatients: AnimalPatient[];
  clinicVaccinations: ClinicVaccination[];
  clinicLabReports: ClinicLabReport[];
  clinicAdmissions: ClinicAdmission[];
  animalWeightLogs: AnimalWeightLog[];
  petGroomings: PetGroomingAppointment[];
  petMedicalLinks: PetMedicalLink[];
  employees: Employee[];
  auditLogs: AuditLog[];
}

export interface BackupExportResult {
  filename: string;
  sizeBytes: number;
  totalRecords: number;
  exportedAt: string;
  includedSections: string[];
}

/**
 * Recursively normalizes Firestore Timestamp instances and Date objects
 * into portable ISO-8601 strings so the exported JSON backup is clean and self-contained.
 */
function serializeValue(value: unknown): unknown {
  if (value === null || value === undefined) return value;

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (typeof value === 'object') {
    const maybeTs = value as { toDate?: () => Date; seconds?: number; nanoseconds?: number };
    if (typeof maybeTs.toDate === 'function') {
      try {
        return maybeTs.toDate().toISOString();
      } catch {
        return null;
      }
    }
    if (
      typeof maybeTs.seconds === 'number' &&
      typeof maybeTs.nanoseconds === 'number' &&
      Object.keys(value as Record<string, unknown>).length <= 2
    ) {
      return new Date(maybeTs.seconds * 1000 + Math.floor(maybeTs.nanoseconds / 1e6)).toISOString();
    }

    if (Array.isArray(value)) {
      return value.map((item) => serializeValue(item));
    }

    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = serializeValue(v);
      }
    }
    return out;
  }

  return value;
}

function slugifyShopName(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return cleaned || 'clinic';
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function buildClinicBackupPayload(
  data: ClinicDatabaseCollections,
  selection: BackupSelection
) {
  const exportedAt = new Date().toISOString();
  const includedSections: string[] = [];
  const counts: Record<string, number> = {};
  let totalRecords = 0;

  const clinicSummary = data.shop
    ? {
        id: data.shop.id,
        shopName: data.shop.shopName,
        ownerName: data.shop.ownerName,
        mobile: data.shop.mobile,
        address: data.shop.address,
        pinCode: data.shop.pinCode || '',
        locationLat: typeof data.shop.locationLat === 'number' ? data.shop.locationLat : null,
        locationLng: typeof data.shop.locationLng === 'number' ? data.shop.locationLng : null,
        locationLabel: data.shop.locationLabel || '',
        gstin: data.shop.gstin || '',
        upiId: data.shop.upiId || '',
        pharmacyLicense: data.shop.pharmacyLicense || '',
        invoicePrefix: data.shop.invoicePrefix,
        nextInvoiceSeq: data.shop.nextInvoiceSeq,
      }
    : null;

  const payload: Record<string, unknown> = {
    schemaVersion: '2.0',
    exportedAt,
    mode: data.isDemoMode ? 'demo' : 'live',
    exportedBy: data.operator
      ? {
          id: data.operator.id,
          name: data.operator.name,
          role: data.operator.role,
        }
      : null,
    clinic: clinicSummary,
    includedSections,
    counts,
  };

  if (selection.customers) {
    includedSections.push('customers');
    payload.customers = serializeValue(data.customers);
    counts.customers = data.customers.length;
    totalRecords += data.customers.length;
  }

  if (selection.products) {
    includedSections.push('products');
    payload.products = serializeValue(data.products);
    payload.batches = serializeValue(data.batches);
    counts.products = data.products.length;
    counts.batches = data.batches.length;
    totalRecords += data.products.length + data.batches.length;
  }

  if (selection.invoices) {
    includedSections.push('invoices');
    payload.invoices = {
      sales: serializeValue(data.sales),
      salesReturns: serializeValue(data.salesReturns),
      purchases: serializeValue(data.purchases),
    };
    counts.salesInvoices = data.sales.length;
    counts.salesReturns = data.salesReturns.length;
    counts.purchaseInvoices = data.purchases.length;
    totalRecords += data.sales.length + data.salesReturns.length + data.purchases.length;
  }

  if (selection.clinicalRecords) {
    includedSections.push('clinicalRecords');
    payload.clinicalRecords = {
      consultations: serializeValue(data.consultations),
      animalPatients: serializeValue(data.animalPatients),
      vaccinations: serializeValue(data.clinicVaccinations),
      labReports: serializeValue(data.clinicLabReports),
      admissions: serializeValue(data.clinicAdmissions),
      weightLogs: serializeValue(data.animalWeightLogs),
      petGroomings: serializeValue(data.petGroomings),
      petMedicalLinks: serializeValue(data.petMedicalLinks),
    };
    const clinicalCount =
      data.consultations.length +
      data.animalPatients.length +
      data.clinicVaccinations.length +
      data.clinicLabReports.length +
      data.clinicAdmissions.length +
      data.animalWeightLogs.length +
      data.petGroomings.length +
      data.petMedicalLinks.length;
    counts.clinicalRecords = clinicalCount;
    totalRecords += clinicalCount;
  }

  if (selection.operations) {
    includedSections.push('operations');
    payload.operations = {
      suppliers: serializeValue(data.suppliers),
      expenses: serializeValue(data.expenses),
      stockLedger: serializeValue(data.stockLedger),
      customerFeedback: serializeValue(data.customerFeedback),
    };
    const opsCount =
      data.suppliers.length +
      data.expenses.length +
      data.stockLedger.length +
      data.customerFeedback.length;
    counts.suppliers = data.suppliers.length;
    counts.expenses = data.expenses.length;
    counts.stockLedger = data.stockLedger.length;
    counts.customerFeedback = data.customerFeedback.length;
    totalRecords += opsCount;
  }

  if (selection.administration) {
    includedSections.push('administration');
    // Strip password hashes before writing to a local backup file
    const safeEmployees = data.employees.map(({ passwordHash: _ph, ...safe }) => safe);
    payload.administration = {
      employees: serializeValue(safeEmployees),
      auditLogs: serializeValue(data.auditLogs),
    };
    counts.employees = safeEmployees.length;
    counts.auditLogs = data.auditLogs.length;
    totalRecords += safeEmployees.length + data.auditLogs.length;
  }

  return {
    payload,
    exportedAt,
    includedSections,
    totalRecords,
  };
}

export function createClinicBackupBlob(
  data: ClinicDatabaseCollections,
  selection: BackupSelection
) {
  const { payload, exportedAt, includedSections, totalRecords } = buildClinicBackupPayload(
    data,
    selection
  );

  const jsonString = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
  const isFull = Object.values(selection).every(Boolean);
  const isCoreOnly =
    selection.customers &&
    selection.products &&
    selection.invoices &&
    !selection.clinicalRecords &&
    !selection.operations &&
    !selection.administration;

  const scopeSuffix = isFull ? 'full' : isCoreOnly ? 'core' : 'custom';
  const slug = slugifyShopName(data.shop?.shopName || 'sk-vet-clinic');
  const filename = `${slug}-backup-${scopeSuffix}-${todayISO()}.json`;

  return {
    blob,
    filename,
    sizeBytes: blob.size,
    totalRecords,
    exportedAt,
    includedSections,
  };
}

export function exportClinicDatabaseToJson(
  data: ClinicDatabaseCollections,
  selection: BackupSelection
): BackupExportResult {
  const { blob, filename, sizeBytes, totalRecords, exportedAt, includedSections } =
    createClinicBackupBlob(data, selection);

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  return {
    filename,
    sizeBytes,
    totalRecords,
    exportedAt,
    includedSections,
  };
}
