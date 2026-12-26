import {
  deleteDoc as firebaseDeleteDoc,
  DocumentData,
  DocumentReference,
  Firestore,
  serverTimestamp,
  setDoc as firebaseSetDoc,
  Timestamp,
  updateDoc as firebaseUpdateDoc,
  writeBatch as firebaseWriteBatch,
} from 'firebase/firestore';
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
  VaccinationReminderLog,
  VaccinationReminderSettings,
  VetConsultation,
  VetPrescription,
} from '../types';
import { calculateSalesInvoice, round2 } from '../utils/calculations';

export const DEMO_SHOP_ID = 'demo_sk_vet_clinic';
export const DEMO_OWNER_UID = 'demo_owner_uid';
export const DEMO_PIN_MARKER = 'demo_pin_1234';

export interface DemoPinnedDriveFile {
  docId: string;
  localId: string;
  driveFileId: string;
  name: string;
  mimeType: string;
  url: string;
  iconUrl?: string | null;
  sizeBytes?: number | null;
  category: string;
  notes: string;
  createdAt?: string;
}

export interface DemoSandboxSnapshot {
  shop: Shop;
  products: Product[];
  batches: InventoryBatch[];
  customers: Customer[];
  sales: SalesInvoice[];
  salesReturns: SalesReturn[];
  stockLedger: StockLedgerEntry[];
  customerFeedback: CustomerFeedback[];
  consultations: VetConsultation[];
  petGroomings: PetGroomingAppointment[];
  animalPatients: AnimalPatient[];
  clinicVaccinations: ClinicVaccination[];
  clinicLabReports: ClinicLabReport[];
  clinicAdmissions: ClinicAdmission[];
  animalWeightLogs: AnimalWeightLog[];
  vetPrescriptions: VetPrescription[];
  petMedicalLinks: PetMedicalLink[];
  vaccinationReminderLogs: VaccinationReminderLog[];
  vaccinationReminderSettings: VaccinationReminderSettings[];
  purchases: PurchaseInvoice[];
  suppliers: Supplier[];
  expenses: ExpenseEntry[];
  employees: Employee[];
  auditLogs: AuditLog[];
  pinnedDriveFiles: DemoPinnedDriveFile[];
}

export function isDemoShopId(shopId?: string | null): boolean {
  return shopId === DEMO_SHOP_ID;
}

export function isDemoShop(shop?: Pick<Shop, 'id'> | null): boolean {
  return shop?.id === DEMO_SHOP_ID;
}

export function getDemoShareUrl(): string {
  if (typeof window === 'undefined') return '/?demo=1';
  return `${window.location.origin}/?demo=1`;
}

export function isAiStudioPreviewHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return host.startsWith('ais-dev-') || host.startsWith('ais-pre-');
}

export function shouldAutoEnterDemoFromUrl(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    const demoParam = (params.get('demo') || '').trim().toLowerCase();
    const testParam = (params.get('test') || '').trim().toLowerCase();
    const modeParam = (params.get('mode') || '').trim().toLowerCase();
    const hash = (window.location.hash || '').trim().toLowerCase();
    return (
      demoParam === '1' ||
      demoParam === 'true' ||
      testParam === '1' ||
      testParam === 'true' ||
      modeParam === 'demo' ||
      modeParam === 'test' ||
      hash === '#demo' ||
      hash === '#test'
    );
  } catch {
    return false;
  }
}

export function setDemoUrlParam(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (enabled) {
      url.searchParams.set('demo', '1');
      url.searchParams.delete('test');
      if (url.hash === '#demo' || url.hash === '#test') {
        url.hash = '';
      }
    } else {
      url.searchParams.delete('demo');
      url.searchParams.delete('test');
      if (
        url.searchParams.get('mode') === 'demo' ||
        url.searchParams.get('mode') === 'test'
      ) {
        url.searchParams.delete('mode');
      }
      if (url.hash === '#demo' || url.hash === '#test') {
        url.hash = '';
      }
    }
    window.history.replaceState({}, '', url.toString());
  } catch {
    // Ignore history API restrictions in embedded frames
  }
}

export function createDemoAdminOperator(): ActiveOperator {
  return {
    id: DEMO_OWNER_UID,
    name: 'Dr. Subba Rao (Demo)',
    username: 'admin',
    role: 'admin',
    staffType: 'admin',
    permissions: {
      canCreateSales: true,
      canViewStock: true,
      canEditCustomers: true,
      canViewOwnSalesReports: true,
      canProcessReturns: true,
      canAccessVetClinic: true,
      canAccessGrooming: true,
      canAccessAiStudio: true,
    },
    isOwnerAccount: true,
  };
}

// =========================================================================
// Date Helpers (Relative to Today so Charts & Alerts Stay Fresh Forever)
// =========================================================================
function offsetDateISO(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function offsetDateTimeISO(daysOffset: number, hour: number, minute: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function offsetTimestamp(daysOffset: number, hour = 10, minute = 0): Timestamp {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  d.setHours(hour, minute, 0, 0);
  return Timestamp.fromDate(d);
}

// =========================================================================
// Pre-Seeded Realistic 30-Day Veterinary Clinic & Pharmacy Sandbox Data
// =========================================================================
export function createInitialDemoSnapshot(): DemoSandboxSnapshot {
  const memberUids = [DEMO_OWNER_UID];
  const adminUids = [DEMO_OWNER_UID];
  const nowTs = Timestamp.fromDate(new Date());

  const shop: Shop = {
    id: DEMO_SHOP_ID,
    ownerId: DEMO_OWNER_UID,
    memberUids,
    adminUids,
    shopName: 'SK Vet Clinic & Pharma (Demo)',
    ownerName: 'Dr. Subba Rao',
    mobile: '9848012345',
    otpVerified: true,
    address: 'Main Road, Near Rythu Bazaar, Guntur, Andhra Pradesh',
    pinCode: '522001',
    gstin: '37AABCS1429B1Z5',
    upiId: 'skvetclinic@upi',
    pharmacyLicense: 'DL-AP-20B-2026-0412',
    logoUrl: '',
    invoicePrefix: 'SKV',
    nextInvoiceSeq: 1025,
    defaultLanguage: 'en',
    createdAt: offsetTimestamp(-90),
    updatedAt: nowTs,
  };

  const suppliers: Supplier[] = [
    {
      id: 'demo_sup_1',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      adminUids,
      name: 'Sri Lakshmi Vet Pharma Distributors',
      mobile: '9849022110',
      gstin: '37AABSL8890K1Z2',
      address: 'Auto Nagar, Vijayawada, AP',
      createdAt: offsetTimestamp(-60),
      updatedAt: offsetTimestamp(-2),
    },
    {
      id: 'demo_sup_2',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      adminUids,
      name: 'Venkateswara Livestock Healthcare',
      mobile: '9440155221',
      gstin: '37AADCV3120M1Z9',
      address: 'Brodipet 4th Lane, Guntur, AP',
      createdAt: offsetTimestamp(-55),
      updatedAt: offsetTimestamp(-5),
    },
    {
      id: 'demo_sup_3',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      adminUids,
      name: 'Royal Pet & Nutrition Agencies',
      mobile: '9177488320',
      gstin: '37AAHCR9012D1Z4',
      address: 'Benz Circle, Vijayawada, AP',
      createdAt: offsetTimestamp(-45),
      updatedAt: offsetTimestamp(-3),
    },
  ];

  const products: Product[] = [
    {
      id: 'demo_prod_1',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      name: 'Enrofloxacin 10% Vet Injection (100ml)',
      category: 'cattle_buffalo',
      medicineType: 'Injection',
      manufacturer: 'Intas Animal Health',
      hsnCode: '30042099',
      packSize: '100ml Vial',
      unit: 'Vial',
      mrp: 245,
      purchaseRate: 175,
      sellingPrice: 235,
      gstPercent: 12,
      barcode: '8901234560011',
      minStockLevel: 12,
      totalStock: 42,
      active: true,
      createdAt: offsetTimestamp(-60),
      updatedAt: nowTs,
    },
    {
      id: 'demo_prod_2',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      name: 'Ivermectin 1% Injection (50ml)',
      category: 'cattle_buffalo',
      medicineType: 'Dewormer / Anthelmintic',
      manufacturer: 'Virbac India',
      hsnCode: '30049099',
      packSize: '50ml Vial',
      unit: 'Vial',
      mrp: 290,
      purchaseRate: 205,
      sellingPrice: 275,
      gstPercent: 12,
      barcode: '8901234560028',
      minStockLevel: 15,
      totalStock: 56,
      active: true,
      createdAt: offsetTimestamp(-60),
      updatedAt: nowTs,
    },
    {
      id: 'demo_prod_3',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      name: 'Agrimin Forte Chelated Mineral Mix (1kg)',
      category: 'cattle_buffalo',
      medicineType: 'Calcium & Feed Supplement',
      manufacturer: 'Virbac India',
      hsnCode: '23099090',
      packSize: '1 kg Pack',
      unit: 'Pack',
      mrp: 280,
      purchaseRate: 210,
      sellingPrice: 265,
      gstPercent: 5,
      barcode: '8901234560035',
      minStockLevel: 18,
      totalStock: 64,
      active: true,
      createdAt: offsetTimestamp(-58),
      updatedAt: nowTs,
    },
    {
      id: 'demo_prod_4',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      name: 'Cal-Up Ionic Calcium Oral Gel (300ml)',
      category: 'cattle_buffalo',
      medicineType: 'Calcium & Feed Supplement',
      manufacturer: 'Zydus AH',
      hsnCode: '23099090',
      packSize: '300ml Bottle',
      unit: 'Bottle',
      mrp: 310,
      purchaseRate: 225,
      sellingPrice: 295,
      gstPercent: 5,
      barcode: '8901234560042',
      minStockLevel: 12,
      totalStock: 4, // Low Stock alert!
      active: true,
      createdAt: offsetTimestamp(-55),
      updatedAt: nowTs,
    },
    {
      id: 'demo_prod_5',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      name: 'Albendazole 2.5% Oral Suspension (1L)',
      category: 'sheep_goat',
      medicineType: 'Dewormer / Anthelmintic',
      manufacturer: 'Vetoquinol',
      hsnCode: '30049099',
      packSize: '1 Litre Bottle',
      unit: 'Bottle',
      mrp: 360,
      purchaseRate: 260,
      sellingPrice: 340,
      gstPercent: 12,
      barcode: '8901234560059',
      minStockLevel: 10,
      totalStock: 34,
      active: true,
      createdAt: offsetTimestamp(-50),
      updatedAt: nowTs,
    },
    {
      id: 'demo_prod_6',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      name: 'Oxytetracycline LA 20% Injection (50ml)',
      category: 'sheep_goat',
      medicineType: 'Antibiotic',
      manufacturer: 'Zoetis Vet',
      hsnCode: '30042099',
      packSize: '50ml Vial',
      unit: 'Vial',
      mrp: 220,
      purchaseRate: 158,
      sellingPrice: 210,
      gstPercent: 12,
      barcode: '8901234560066',
      minStockLevel: 10,
      totalStock: 3, // Low Stock alert!
      active: true,
      createdAt: offsetTimestamp(-48),
      updatedAt: nowTs,
    },
    {
      id: 'demo_prod_7',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      name: 'Vimeral Poultry Liquid Vitamins (500ml)',
      category: 'poultry',
      medicineType: 'Vitamin & Mineral',
      manufacturer: 'Virbac India',
      hsnCode: '23099010',
      packSize: '500ml Bottle',
      unit: 'Bottle',
      mrp: 495,
      purchaseRate: 370,
      sellingPrice: 475,
      gstPercent: 5,
      barcode: '8901234560073',
      minStockLevel: 10,
      totalStock: 38,
      active: true,
      createdAt: offsetTimestamp(-45),
      updatedAt: nowTs,
    },
    {
      id: 'demo_prod_8',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      name: 'Amprolium 20% Poultry Powder (200g)',
      category: 'poultry',
      medicineType: 'Antibiotic',
      manufacturer: 'Venkys Animal Health',
      hsnCode: '30049099',
      packSize: '200g Sachet',
      unit: 'Sachet',
      mrp: 195,
      purchaseRate: 138,
      sellingPrice: 185,
      gstPercent: 12,
      barcode: '8901234560080',
      minStockLevel: 10,
      totalStock: 26,
      active: true,
      createdAt: offsetTimestamp(-42),
      updatedAt: nowTs,
    },
    {
      id: 'demo_prod_9',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      name: 'Meloxicam Vet Injection (30ml)',
      category: 'cattle_buffalo',
      medicineType: 'Anti-inflammatory / Analgesic',
      manufacturer: 'Intas Animal Health',
      hsnCode: '30049099',
      packSize: '30ml Vial',
      unit: 'Vial',
      mrp: 135,
      purchaseRate: 92,
      sellingPrice: 128,
      gstPercent: 12,
      barcode: '8901234560097',
      minStockLevel: 10,
      totalStock: 5, // Low Stock alert!
      active: true,
      createdAt: offsetTimestamp(-40),
      updatedAt: nowTs,
    },
    {
      id: 'demo_prod_10',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      name: 'Pedigree Adult Chicken & Veg Dry Dog Food (3kg)',
      category: 'dog_cat',
      medicineType: 'Pet Food & Treats',
      manufacturer: 'Mars Petcare',
      hsnCode: '23091000',
      packSize: '3 kg Bag',
      unit: 'Bag',
      mrp: 790,
      purchaseRate: 620,
      sellingPrice: 760,
      gstPercent: 18,
      barcode: '8901234560103',
      minStockLevel: 8,
      totalStock: 22,
      active: true,
      createdAt: offsetTimestamp(-35),
      updatedAt: nowTs,
    },
    {
      id: 'demo_prod_11',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      name: 'Anti-Tick & Flea Medicated Dog Shampoo (250ml)',
      category: 'dog_cat',
      medicineType: 'Grooming & Shampoo',
      manufacturer: 'Himalaya Vet',
      hsnCode: '33051090',
      packSize: '250ml Bottle',
      unit: 'Bottle',
      mrp: 285,
      purchaseRate: 205,
      sellingPrice: 270,
      gstPercent: 18,
      barcode: '8901234560110',
      minStockLevel: 8,
      totalStock: 19,
      active: true,
      createdAt: offsetTimestamp(-32),
      updatedAt: nowTs,
    },
    {
      id: 'demo_prod_12',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      name: 'Reflective Nylon Dog Leash & Collar Set (Medium)',
      category: 'pet_accessories',
      medicineType: 'Pet Accessory',
      manufacturer: 'Trixie Pet Care',
      hsnCode: '42010000',
      packSize: '1 Set',
      unit: 'Set',
      mrp: 450,
      purchaseRate: 295,
      sellingPrice: 425,
      gstPercent: 18,
      barcode: '8901234560127',
      minStockLevel: 6,
      totalStock: 14,
      active: true,
      createdAt: offsetTimestamp(-30),
      updatedAt: nowTs,
    },
    {
      id: 'demo_prod_13',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      name: 'Stainless Steel Teat Dip Cup (Non-Return)',
      category: 'dairy_equipment',
      medicineType: 'Dairy Equipment',
      manufacturer: 'DeLaval Agro',
      hsnCode: '84349020',
      packSize: '1 Unit',
      unit: 'Unit',
      mrp: 520,
      purchaseRate: 365,
      sellingPrice: 495,
      gstPercent: 12,
      barcode: '8901234560134',
      minStockLevel: 5,
      totalStock: 11,
      active: true,
      createdAt: offsetTimestamp(-28),
      updatedAt: nowTs,
    },
  ];

  const batches: InventoryBatch[] = [
    {
      id: 'demo_bat_1',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      productId: 'demo_prod_1',
      productName: 'Enrofloxacin 10% Vet Injection (100ml)',
      category: 'cattle_buffalo',
      batchNumber: 'ENR-2601A',
      expiryDate: offsetDateISO(320),
      mrp: 245,
      purchaseRate: 175,
      sellingPrice: 235,
      gstPercent: 12,
      quantity: 42,
      hsnCode: '30042099',
      manufacturer: 'Intas Animal Health',
      packSize: '100ml Vial',
      supplierId: 'demo_sup_1',
      createdAt: offsetTimestamp(-30),
      updatedAt: nowTs,
    },
    {
      id: 'demo_bat_2',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      productId: 'demo_prod_2',
      productName: 'Ivermectin 1% Injection (50ml)',
      category: 'cattle_buffalo',
      batchNumber: 'IVM-2604B',
      expiryDate: offsetDateISO(410),
      mrp: 290,
      purchaseRate: 205,
      sellingPrice: 275,
      gstPercent: 12,
      quantity: 56,
      hsnCode: '30049099',
      manufacturer: 'Virbac India',
      packSize: '50ml Vial',
      supplierId: 'demo_sup_1',
      createdAt: offsetTimestamp(-28),
      updatedAt: nowTs,
    },
    {
      id: 'demo_bat_3',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      productId: 'demo_prod_3',
      productName: 'Agrimin Forte Chelated Mineral Mix (1kg)',
      category: 'cattle_buffalo',
      batchNumber: 'AGR-2611C',
      expiryDate: offsetDateISO(290),
      mrp: 280,
      purchaseRate: 210,
      sellingPrice: 265,
      gstPercent: 5,
      quantity: 64,
      hsnCode: '23099090',
      manufacturer: 'Virbac India',
      packSize: '1 kg Pack',
      supplierId: 'demo_sup_2',
      createdAt: offsetTimestamp(-25),
      updatedAt: nowTs,
    },
    {
      id: 'demo_bat_4',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      productId: 'demo_prod_4',
      productName: 'Cal-Up Ionic Calcium Oral Gel (300ml)',
      category: 'cattle_buffalo',
      batchNumber: 'CAL-2510D',
      expiryDate: offsetDateISO(52), // Near expiry alert!
      mrp: 310,
      purchaseRate: 225,
      sellingPrice: 295,
      gstPercent: 5,
      quantity: 4,
      hsnCode: '23099090',
      manufacturer: 'Zydus AH',
      packSize: '300ml Bottle',
      supplierId: 'demo_sup_2',
      createdAt: offsetTimestamp(-40),
      updatedAt: nowTs,
    },
    {
      id: 'demo_bat_5',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      productId: 'demo_prod_5',
      productName: 'Albendazole 2.5% Oral Suspension (1L)',
      category: 'sheep_goat',
      batchNumber: 'ALB-2603E',
      expiryDate: offsetDateISO(365),
      mrp: 360,
      purchaseRate: 260,
      sellingPrice: 340,
      gstPercent: 12,
      quantity: 34,
      hsnCode: '30049099',
      manufacturer: 'Vetoquinol',
      packSize: '1 Litre Bottle',
      supplierId: 'demo_sup_1',
      createdAt: offsetTimestamp(-22),
      updatedAt: nowTs,
    },
    {
      id: 'demo_bat_6',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      productId: 'demo_prod_6',
      productName: 'Oxytetracycline LA 20% Injection (50ml)',
      category: 'sheep_goat',
      batchNumber: 'OXY-2509F',
      expiryDate: offsetDateISO(21), // Critical near expiry!
      mrp: 220,
      purchaseRate: 158,
      sellingPrice: 210,
      gstPercent: 12,
      quantity: 3,
      hsnCode: '30042099',
      manufacturer: 'Zoetis Vet',
      packSize: '50ml Vial',
      supplierId: 'demo_sup_1',
      createdAt: offsetTimestamp(-45),
      updatedAt: nowTs,
    },
    {
      id: 'demo_bat_7',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      productId: 'demo_prod_7',
      productName: 'Vimeral Poultry Liquid Vitamins (500ml)',
      category: 'poultry',
      batchNumber: 'VIM-2608G',
      expiryDate: offsetDateISO(280),
      mrp: 495,
      purchaseRate: 370,
      sellingPrice: 475,
      gstPercent: 5,
      quantity: 38,
      hsnCode: '23099010',
      manufacturer: 'Virbac India',
      packSize: '500ml Bottle',
      supplierId: 'demo_sup_2',
      createdAt: offsetTimestamp(-20),
      updatedAt: nowTs,
    },
    {
      id: 'demo_bat_8a',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      productId: 'demo_prod_8',
      productName: 'Amprolium 20% Poultry Powder (200g)',
      category: 'poultry',
      batchNumber: 'AMP-2512H',
      expiryDate: offsetDateISO(42), // Near expiry
      mrp: 195,
      purchaseRate: 138,
      sellingPrice: 185,
      gstPercent: 12,
      quantity: 6,
      hsnCode: '30049099',
      manufacturer: 'Venkys Animal Health',
      packSize: '200g Sachet',
      supplierId: 'demo_sup_2',
      createdAt: offsetTimestamp(-38),
      updatedAt: nowTs,
    },
    {
      id: 'demo_bat_8b',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      productId: 'demo_prod_8',
      productName: 'Amprolium 20% Poultry Powder (200g)',
      category: 'poultry',
      batchNumber: 'AMP-2607H',
      expiryDate: offsetDateISO(390),
      mrp: 195,
      purchaseRate: 138,
      sellingPrice: 185,
      gstPercent: 12,
      quantity: 20,
      hsnCode: '30049099',
      manufacturer: 'Venkys Animal Health',
      packSize: '200g Sachet',
      supplierId: 'demo_sup_2',
      createdAt: offsetTimestamp(-10),
      updatedAt: nowTs,
    },
    {
      id: 'demo_bat_9',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      productId: 'demo_prod_9',
      productName: 'Meloxicam Vet Injection (30ml)',
      category: 'cattle_buffalo',
      batchNumber: 'MEL-2605J',
      expiryDate: offsetDateISO(240),
      mrp: 135,
      purchaseRate: 92,
      sellingPrice: 128,
      gstPercent: 12,
      quantity: 5,
      hsnCode: '30049099',
      manufacturer: 'Intas Animal Health',
      packSize: '30ml Vial',
      supplierId: 'demo_sup_1',
      createdAt: offsetTimestamp(-18),
      updatedAt: nowTs,
    },
    {
      id: 'demo_bat_10',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      productId: 'demo_prod_10',
      productName: 'Pedigree Adult Chicken & Veg Dry Dog Food (3kg)',
      category: 'dog_cat',
      batchNumber: 'PED-2609K',
      expiryDate: offsetDateISO(310),
      mrp: 790,
      purchaseRate: 620,
      sellingPrice: 760,
      gstPercent: 18,
      quantity: 22,
      hsnCode: '23091000',
      manufacturer: 'Mars Petcare',
      packSize: '3 kg Bag',
      supplierId: 'demo_sup_3',
      createdAt: offsetTimestamp(-14),
      updatedAt: nowTs,
    },
    {
      id: 'demo_bat_11',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      productId: 'demo_prod_11',
      productName: 'Anti-Tick & Flea Medicated Dog Shampoo (250ml)',
      category: 'dog_cat',
      medicineType: undefined,
      batchNumber: 'SHP-2606L',
      expiryDate: offsetDateISO(460),
      mrp: 285,
      purchaseRate: 205,
      sellingPrice: 270,
      gstPercent: 18,
      quantity: 19,
      hsnCode: '33051090',
      manufacturer: 'Himalaya Vet',
      packSize: '250ml Bottle',
      supplierId: 'demo_sup_3',
      createdAt: offsetTimestamp(-16),
      updatedAt: nowTs,
    } as InventoryBatch,
    {
      id: 'demo_bat_12',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      productId: 'demo_prod_12',
      productName: 'Reflective Nylon Dog Leash & Collar Set (Medium)',
      category: 'pet_accessories',
      batchNumber: 'ACC-2601M',
      expiryDate: offsetDateISO(900),
      mrp: 450,
      purchaseRate: 295,
      sellingPrice: 425,
      gstPercent: 18,
      quantity: 14,
      hsnCode: '42010000',
      manufacturer: 'Trixie Pet Care',
      packSize: '1 Set',
      supplierId: 'demo_sup_3',
      createdAt: offsetTimestamp(-20),
      updatedAt: nowTs,
    },
    {
      id: 'demo_bat_13',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      productId: 'demo_prod_13',
      productName: 'Stainless Steel Teat Dip Cup (Non-Return)',
      category: 'dairy_equipment',
      batchNumber: 'EQP-2602N',
      expiryDate: offsetDateISO(1000),
      mrp: 520,
      purchaseRate: 365,
      sellingPrice: 495,
      gstPercent: 12,
      quantity: 11,
      hsnCode: '84349020',
      manufacturer: 'DeLaval Agro',
      packSize: '1 Unit',
      supplierId: 'demo_sup_2',
      createdAt: offsetTimestamp(-24),
      updatedAt: nowTs,
    },
  ];

  const batchById = new Map(batches.map((b) => [b.id, b]));

  const customers: Customer[] = [
    {
      id: 'demo_cust_1',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      name: 'K. Ramesh Reddy',
      mobile: '9848112233',
      villageTown: 'Tenali',
      address: 'Sri Sai Dairy Farm, Angalakuduru Road, Tenali',
      animalCategory: 'Dairy Farm (Mixed)',
      animalDetails: '18 Murrah Buffaloes & 6 HF Cows',
      farmerId: 'FRM-1042',
      outstandingBalance: 1450,
      totalPurchases: 14820,
      invoiceCount: 6,
      status: 'active',
      createdAt: offsetTimestamp(-50),
      updatedAt: nowTs,
    },
    {
      id: 'demo_cust_2',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      name: 'M. Lakshmi Narayana',
      mobile: '9440223344',
      villageTown: 'Mangalagiri',
      address: 'Poultry Shed Complex, Chinakakani',
      animalCategory: 'Poultry Farm',
      animalDetails: '6,500 Layer & Broiler Birds',
      farmerId: 'FRM-1088',
      outstandingBalance: 820,
      totalPurchases: 11460,
      invoiceCount: 4,
      status: 'active',
      createdAt: offsetTimestamp(-44),
      updatedAt: nowTs,
    },
    {
      id: 'demo_cust_3',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      name: 'P. Srinivas Rao',
      mobile: '9989334455',
      villageTown: 'Ponnur',
      address: 'Kothapeta Street, Ponnur',
      animalCategory: 'Sheep / Goat',
      animalDetails: '85 Nellore Jodipi Sheep',
      farmerId: 'FRM-1105',
      outstandingBalance: 0,
      totalPurchases: 7640,
      invoiceCount: 3,
      status: 'active',
      createdAt: offsetTimestamp(-38),
      updatedAt: nowTs,
    },
    {
      id: 'demo_cust_4',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      name: 'Ananya Sharma',
      mobile: '9177445566',
      villageTown: 'Guntur',
      address: 'Lakshmipuram 3rd Line, Guntur',
      animalCategory: 'Dog / Cat (Pet)',
      animalDetails: 'Golden Retriever (Bruno, 3 yrs) & Persian Cat (Milo)',
      outstandingBalance: 0,
      totalPurchases: 6250,
      invoiceCount: 4,
      status: 'active',
      createdAt: offsetTimestamp(-32),
      updatedAt: nowTs,
    },
    {
      id: 'demo_cust_5',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      name: 'V. Padmavathi Devi',
      mobile: '9701556677',
      villageTown: 'Sattenapalli',
      address: 'Grama Panchayat Road, Phirangipuram',
      animalCategory: 'Cattle / Buffalo',
      animalDetails: '8 Graded Murrah Buffaloes',
      farmerId: 'FRM-1129',
      outstandingBalance: 0,
      totalPurchases: 5310,
      invoiceCount: 2,
      status: 'active',
      createdAt: offsetTimestamp(-26),
      updatedAt: nowTs,
    },
  ];

  // Build 14 realistic sales invoices across the last 26 days + current week + today
  // so Daily Sales & Peak Clinic Hours + Fast-Moving 30-Day Trend + 6-Month Chart all shine!
  type SeedSaleSpec = {
    seq: number;
    daysOffset: number;
    hour: number;
    minute: number;
    customerIdx: number | null;
    paymentMode: 'Cash' | 'UPI' | 'Credit' | 'Split';
    lines: { batchId: string; qty: number }[];
  };

  const saleSpecs: SeedSaleSpec[] = [
    { seq: 1011, daysOffset: -24, hour: 9, minute: 30, customerIdx: 0, paymentMode: 'UPI', lines: [{ batchId: 'demo_bat_3', qty: 6 }, { batchId: 'demo_bat_2', qty: 4 }] },
    { seq: 1012, daysOffset: -20, hour: 11, minute: 15, customerIdx: 1, paymentMode: 'Cash', lines: [{ batchId: 'demo_bat_7', qty: 5 }, { batchId: 'demo_bat_8b', qty: 4 }] },
    { seq: 1013, daysOffset: -16, hour: 16, minute: 45, customerIdx: 2, paymentMode: 'UPI', lines: [{ batchId: 'demo_bat_5', qty: 5 }, { batchId: 'demo_bat_2', qty: 3 }] },
    { seq: 1014, daysOffset: -13, hour: 10, minute: 20, customerIdx: 3, paymentMode: 'UPI', lines: [{ batchId: 'demo_bat_10', qty: 3 }, { batchId: 'demo_bat_11', qty: 2 }] },
    { seq: 1015, daysOffset: -10, hour: 17, minute: 35, customerIdx: 0, paymentMode: 'Cash', lines: [{ batchId: 'demo_bat_3', qty: 8 }, { batchId: 'demo_bat_1', qty: 4 }] },
    { seq: 1016, daysOffset: -7, hour: 9, minute: 40, customerIdx: 4, paymentMode: 'UPI', lines: [{ batchId: 'demo_bat_2', qty: 5 }, { batchId: 'demo_bat_4', qty: 3 }] },
    { seq: 1017, daysOffset: -5, hour: 10, minute: 50, customerIdx: 1, paymentMode: 'UPI', lines: [{ batchId: 'demo_bat_7', qty: 6 }, { batchId: 'demo_bat_3', qty: 4 }] },
    { seq: 1018, daysOffset: -4, hour: 17, minute: 15, customerIdx: 2, paymentMode: 'Cash', lines: [{ batchId: 'demo_bat_5', qty: 6 }, { batchId: 'demo_bat_9', qty: 3 }] },
    { seq: 1019, daysOffset: -3, hour: 11, minute: 10, customerIdx: 3, paymentMode: 'UPI', lines: [{ batchId: 'demo_bat_10', qty: 4 }, { batchId: 'demo_bat_12', qty: 2 }] },
    { seq: 1020, daysOffset: -2, hour: 10, minute: 25, customerIdx: 0, paymentMode: 'Split', lines: [{ batchId: 'demo_bat_3', qty: 7 }, { batchId: 'demo_bat_2', qty: 5 }, { batchId: 'demo_bat_1', qty: 3 }] },
    { seq: 1021, daysOffset: -1, hour: 16, minute: 55, customerIdx: 4, paymentMode: 'UPI', lines: [{ batchId: 'demo_bat_2', qty: 4 }, { batchId: 'demo_bat_5', qty: 4 }, { batchId: 'demo_bat_13', qty: 2 }] },
    { seq: 1022, daysOffset: 0, hour: 9, minute: 20, customerIdx: 0, paymentMode: 'UPI', lines: [{ batchId: 'demo_bat_3', qty: 5 }, { batchId: 'demo_bat_2', qty: 4 }] },
    { seq: 1023, daysOffset: 0, hour: 11, minute: 40, customerIdx: 3, paymentMode: 'Cash', lines: [{ batchId: 'demo_bat_10', qty: 2 }, { batchId: 'demo_bat_11', qty: 2 }] },
    { seq: 1024, daysOffset: 0, hour: 17, minute: 10, customerIdx: 1, paymentMode: 'UPI', lines: [{ batchId: 'demo_bat_7', qty: 4 }, { batchId: 'demo_bat_1', qty: 3 }] },
  ];

  const sales: SalesInvoice[] = saleSpecs
    .map((spec) => {
      const cartLines = spec.lines
        .map((l) => {
          const b = batchById.get(l.batchId);
          if (!b) return null;
          return {
            batch: b,
            qty: l.qty,
            freeQty: 0,
            sellingPrice: b.sellingPrice,
            itemDiscountPercent: 0,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      const calc = calculateSalesInvoice(cartLines, 0);
      const cust = spec.customerIdx !== null ? customers[spec.customerIdx] : null;
      const cashAmount =
        spec.paymentMode === 'Cash'
          ? calc.grandTotal
          : spec.paymentMode === 'Split'
          ? round2(calc.grandTotal * 0.5)
          : 0;
      const upiAmount =
        spec.paymentMode === 'UPI'
          ? calc.grandTotal
          : spec.paymentMode === 'Split'
          ? round2(calc.grandTotal - cashAmount)
          : 0;
      const amountReceived = round2(cashAmount + upiAmount);
      const balanceDue = round2(Math.max(0, calc.grandTotal - amountReceived));
      const invDate = offsetDateTimeISO(spec.daysOffset, spec.hour, spec.minute);
      const ts = offsetTimestamp(spec.daysOffset, spec.hour, spec.minute);

      return {
        id: `demo_inv_${spec.seq}`,
        shopId: DEMO_SHOP_ID,
        ownerId: DEMO_OWNER_UID,
        memberUids,
        invoiceNumber: `SKV-${spec.seq}`,
        invoiceDate: invDate,
        customerId: cust?.id || '',
        customerName: cust?.name || 'Walk-in Customer',
        customerMobile: cust?.mobile || '',
        customerVillage: cust?.villageTown || '',
        items: calc.items,
        subtotal: calc.subtotal,
        itemDiscountsTotal: calc.itemDiscountsTotal,
        billDiscountPercent: 0,
        billDiscountAmount: 0,
        taxableTotal: calc.taxableTotal,
        totalCgst: calc.totalCgst,
        totalSgst: calc.totalSgst,
        roundOff: calc.roundOff,
        grandTotal: calc.grandTotal,
        totalCogs: calc.totalCogs,
        paymentMode: spec.paymentMode,
        cashAmount,
        upiAmount,
        creditAmount: balanceDue,
        amountReceived,
        balanceDue,
        status: 'completed' as const,
        returnedAmount: 0,
        createdBy: DEMO_OWNER_UID,
        createdByName: 'Dr. Subba Rao (Demo)',
        createdAt: ts,
        updatedAt: ts,
      };
    })
    .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate));

  const salesReturns: SalesReturn[] = [
    {
      id: 'demo_ret_1',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      creditNoteNumber: 'CN-SKV-1018',
      originalSaleId: 'demo_inv_1018',
      originalInvoiceNumber: 'SKV-1018',
      customerId: 'demo_cust_3',
      customerName: 'P. Srinivas Rao',
      returnDate: offsetDateTimeISO(-3, 14, 15),
      reason: 'Customer switched to 500ml pack',
      items: [
        {
          productId: 'demo_prod_9',
          batchId: 'demo_bat_9',
          productName: 'Meloxicam Vet Injection (30ml)',
          batchNumber: 'MEL-2605J',
          returnQty: 1,
          unitPrice: 128,
          purchaseRate: 92,
          gstPercent: 12,
          taxableReturn: 114.29,
          gstReturn: 13.71,
          totalRefund: 128,
        },
      ],
      taxableReturn: 114.29,
      gstReturn: 13.71,
      totalRefund: 128,
      cogsReversed: 92,
      createdBy: DEMO_OWNER_UID,
      createdByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(-3, 14, 15),
    },
  ];

  const purchases: PurchaseInvoice[] = [
    {
      id: 'demo_pur_1',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      adminUids,
      supplierId: 'demo_sup_1',
      supplierName: 'Sri Lakshmi Vet Pharma Distributors',
      supplierGstin: '37AABSL8890K1Z2',
      supplierInvoiceNo: 'SLV-2026-481',
      invoiceDate: offsetDateISO(0),
      entryDate: offsetDateISO(0),
      paymentMode: 'UPI',
      items: [
        {
          productId: 'demo_prod_1',
          category: 'cattle_buffalo',
          itemName: 'Enrofloxacin 10% Vet Injection (100ml)',
          hsnCode: '30042099',
          mfr: 'Intas Animal Health',
          pack: '100ml Vial',
          batchNumber: 'ENR-2601A',
          expiryDate: offsetDateISO(320),
          quantity: 20,
          freeQuantity: 2,
          mrp: 245,
          purchaseRate: 175,
          discountPercent: 5,
          gstPercent: 12,
          grossAmount: 3500,
          discountAmount: 175,
          taxableValue: 3325,
          cgst: 199.5,
          sgst: 199.5,
          amount: 3724,
        },
      ],
      grossTotal: 3500,
      totalDiscount: 175,
      taxableTotal: 3325,
      totalCgst: 199.5,
      totalSgst: 199.5,
      grandTotal: 3724,
      source: 'ocr',
      createdBy: DEMO_OWNER_UID,
      createdByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(0, 8, 45),
    },
    {
      id: 'demo_pur_2',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      adminUids,
      supplierId: 'demo_sup_3',
      supplierName: 'Royal Pet & Nutrition Agencies',
      supplierGstin: '37AAHCR9012D1Z4',
      supplierInvoiceNo: 'RPN-2026-192',
      invoiceDate: offsetDateISO(-6),
      entryDate: offsetDateISO(-6),
      paymentMode: 'Bank Transfer',
      items: [
        {
          productId: 'demo_prod_10',
          category: 'dog_cat',
          itemName: 'Pedigree Adult Chicken & Veg Dry Dog Food (3kg)',
          hsnCode: '23091000',
          mfr: 'Mars Petcare',
          pack: '3 kg Bag',
          batchNumber: 'PED-2609K',
          expiryDate: offsetDateISO(310),
          quantity: 12,
          freeQuantity: 0,
          mrp: 790,
          purchaseRate: 620,
          discountPercent: 0,
          gstPercent: 18,
          grossAmount: 7440,
          discountAmount: 0,
          taxableValue: 7440,
          cgst: 669.6,
          sgst: 669.6,
          amount: 8779.2,
        },
      ],
      grossTotal: 7440,
      totalDiscount: 0,
      taxableTotal: 7440,
      totalCgst: 669.6,
      totalSgst: 669.6,
      grandTotal: 8779.2,
      source: 'manual',
      createdBy: DEMO_OWNER_UID,
      createdByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(-6, 15, 10),
    },
  ];

  const stockLedger: StockLedgerEntry[] = [
    {
      id: 'demo_led_1',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      productId: 'demo_prod_1',
      productName: 'Enrofloxacin 10% Vet Injection (100ml)',
      batchId: 'demo_bat_1',
      batchNumber: 'ENR-2601A',
      type: 'purchase',
      qtyChange: 22,
      balanceAfter: 45,
      refNumber: 'SLV-2026-481',
      notes: 'Purchased from Sri Lakshmi Vet Pharma Distributors',
      performedBy: DEMO_OWNER_UID,
      performedByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(0, 8, 45),
    },
    {
      id: 'demo_led_2',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      productId: 'demo_prod_3',
      productName: 'Agrimin Forte Chelated Mineral Mix (1kg)',
      batchId: 'demo_bat_3',
      batchNumber: 'AGR-2611C',
      type: 'sale',
      qtyChange: -5,
      balanceAfter: 64,
      refNumber: 'SKV-1022',
      notes: 'Sold to K. Ramesh Reddy',
      performedBy: DEMO_OWNER_UID,
      performedByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(0, 9, 20),
    },
    {
      id: 'demo_led_3',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      productId: 'demo_prod_7',
      productName: 'Vimeral Poultry Liquid Vitamins (500ml)',
      batchId: 'demo_bat_7',
      batchNumber: 'VIM-2608G',
      type: 'sale',
      qtyChange: -4,
      balanceAfter: 38,
      refNumber: 'SKV-1024',
      notes: 'Sold to M. Lakshmi Narayana',
      performedBy: DEMO_OWNER_UID,
      performedByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(0, 17, 10),
    },
  ];

  const expenses: ExpenseEntry[] = [
    {
      id: 'demo_exp_1',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      adminUids,
      date: offsetDateISO(-5),
      entryType: 'expense',
      category: 'Shop Rent',
      description: 'Monthly veterinary clinic & pharmacy premises rent',
      amount: 12000,
      paymentMode: 'Bank Transfer',
      createdBy: DEMO_OWNER_UID,
      createdByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(-5, 11, 0),
    },
    {
      id: 'demo_exp_2',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      adminUids,
      date: offsetDateISO(-2),
      entryType: 'expense',
      category: 'Electricity & Cold Chain',
      description: 'Vaccine refrigerator & clinic electricity bill',
      amount: 2450,
      paymentMode: 'UPI',
      createdBy: DEMO_OWNER_UID,
      createdByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(-2, 13, 20),
    },
    {
      id: 'demo_exp_3',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      adminUids,
      date: offsetDateISO(-1),
      entryType: 'other_income',
      category: 'Clinic Consultation & Vaccination Fees',
      description: 'Weekly outpatient & farm consultation collections',
      amount: 4600,
      paymentMode: 'Cash',
      createdBy: DEMO_OWNER_UID,
      createdByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(-1, 18, 0),
    },
  ];

  const employees: Employee[] = [
    {
      id: 'demo_emp_admin',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      adminUids,
      name: 'Dr. Subba Rao (Demo)',
      username: 'admin',
      email: 'demo-admin@skvet.local',
      mobile: '9848012345',
      passwordHash: DEMO_PIN_MARKER,
      role: 'admin',
      staffType: 'admin',
      permissions: {
        canCreateSales: true,
        canViewStock: true,
        canEditCustomers: true,
        canViewOwnSalesReports: true,
        canProcessReturns: true,
        canAccessVetClinic: true,
        canAccessGrooming: true,
        canAccessAiStudio: true,
      },
      active: true,
      createdAt: offsetTimestamp(-60),
      updatedAt: nowTs,
    },
    {
      id: 'demo_emp_cashier',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      adminUids,
      name: 'Anitha Reddy',
      username: 'cashier',
      email: 'cashier@skvet.local',
      mobile: '9848099887',
      passwordHash: DEMO_PIN_MARKER,
      role: 'employee',
      staffType: 'billing',
      permissions: {
        canCreateSales: true,
        canViewStock: true,
        canEditCustomers: true,
        canViewOwnSalesReports: true,
        canProcessReturns: false,
        canAccessVetClinic: false,
        canAccessGrooming: false,
        canAccessAiStudio: false,
      },
      active: true,
      createdAt: offsetTimestamp(-30),
      updatedAt: nowTs,
    },
    {
      id: 'demo_emp_doctor',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      adminUids,
      name: 'Dr. Kavya Nair',
      username: 'doctor',
      email: 'doctor@skvet.local',
      mobile: '9848077665',
      passwordHash: DEMO_PIN_MARKER,
      role: 'employee',
      staffType: 'vet_doctor',
      permissions: {
        canCreateSales: false,
        canViewStock: true,
        canEditCustomers: true,
        canViewOwnSalesReports: false,
        canProcessReturns: false,
        canAccessVetClinic: true,
        canAccessGrooming: false,
        canAccessAiStudio: true,
      },
      active: true,
      createdAt: offsetTimestamp(-24),
      updatedAt: nowTs,
    },
    {
      id: 'demo_emp_groomer',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      adminUids,
      name: 'Rahul Verma',
      username: 'groomer',
      email: 'groomer@skvet.local',
      mobile: '9848055443',
      passwordHash: DEMO_PIN_MARKER,
      role: 'employee',
      staffType: 'groomer',
      permissions: {
        canCreateSales: false,
        canViewStock: false,
        canEditCustomers: true,
        canViewOwnSalesReports: false,
        canProcessReturns: false,
        canAccessVetClinic: false,
        canAccessGrooming: true,
        canAccessAiStudio: false,
      },
      active: true,
      createdAt: offsetTimestamp(-18),
      updatedAt: nowTs,
    },
  ];

  const animalPatients: AnimalPatient[] = [
    {
      id: 'demo_pat_1',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      patientCode: 'PAT-10412',
      animalName: 'Ganga',
      species: 'Cattle',
      breed: 'HF Cross',
      sex: 'Female',
      ageText: '4.5 yrs',
      weightKg: 435,
      tagOrMicrochip: 'INAP-2026-4418',
      coatColor: 'Black & White',
      customerId: 'demo_cust_1',
      ownerName: 'K. Ramesh Reddy',
      ownerMobile: '9848112233',
      villageTown: 'Tenali',
      allergies: 'None reported',
      chronicConditions: 'Post-calving hypocalcemia history',
      status: 'active',
      createdBy: DEMO_OWNER_UID,
      createdByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(-45),
      updatedAt: offsetTimestamp(-1),
    },
    {
      id: 'demo_pat_2',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      patientCode: 'PAT-10419',
      animalName: 'Bruno',
      species: 'Dog',
      breed: 'Golden Retriever',
      sex: 'Male',
      ageText: '3 yrs',
      weightKg: 31.5,
      tagOrMicrochip: 'MC-90011800241',
      coatColor: 'Golden',
      customerId: 'demo_cust_4',
      ownerName: 'Ananya Sharma',
      ownerMobile: '9177445566',
      villageTown: 'Guntur',
      allergies: 'Mild chicken-skin sensitivity',
      chronicConditions: 'None',
      status: 'active',
      createdBy: DEMO_OWNER_UID,
      createdByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(-30),
      updatedAt: offsetTimestamp(-2),
    },
    {
      id: 'demo_pat_3',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      patientCode: 'PAT-10425',
      animalName: 'Lakshmi',
      species: 'Buffalo',
      breed: 'Graded Murrah',
      sex: 'Female',
      ageText: '5 yrs',
      weightKg: 510,
      tagOrMicrochip: 'INAP-2026-5902',
      coatColor: 'Jet Black',
      customerId: 'demo_cust_5',
      ownerName: 'V. Padmavathi Devi',
      ownerMobile: '9701556677',
      villageTown: 'Sattenapalli',
      allergies: 'None',
      chronicConditions: 'Subclinical mastitis monitoring',
      status: 'active',
      createdBy: DEMO_OWNER_UID,
      createdByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(-20),
      updatedAt: offsetTimestamp(0),
    },
  ];

  const consultations: VetConsultation[] = [
    {
      id: 'demo_con_1',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      consultationCode: 'CON-2611-4102',
      consultationMode: 'offline',
      channel: 'in_clinic',
      status: 'completed',
      customerId: 'demo_cust_4',
      customerName: 'Ananya Sharma',
      customerMobile: '9177445566',
      villageTown: 'Guntur',
      animalCategory: 'Dog / Cat (Pet)',
      animalDetails: 'Bruno · Golden Retriever · 31.5 kg',
      doctorName: 'Dr. Subba Rao',
      scheduledDate: offsetDateISO(0),
      scheduledTime: '10:30',
      symptoms: 'Mild ear scratching and tick exposure after park walk',
      vitals: 'Temp 101.4°F · HR 88 bpm · Mucosa pink',
      diagnosis: 'Mild ectoparasite infestation (ticks) & early otitis externa',
      prescription: 'Anti-Tick Medicated Bath + Otic drops 4 drops BID x 5 days',
      chiefComplaint: 'Scratching right ear & spotted 2 ticks',
      treatment: 'Spot-on ectoparasiticide applied in clinic',
      followUpDate: offsetDateISO(7),
      consultationFee: 350,
      paymentStatus: 'paid',
      paymentMode: 'UPI',
      callDurationSeconds: 0,
      createdBy: DEMO_OWNER_UID,
      createdByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(0, 10, 30),
      updatedAt: offsetTimestamp(0, 10, 50),
    },
    {
      id: 'demo_con_2',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      consultationCode: 'CON-2611-4118',
      consultationMode: 'offline',
      channel: 'farm_visit',
      status: 'scheduled',
      customerId: 'demo_cust_1',
      customerName: 'K. Ramesh Reddy',
      customerMobile: '9848112233',
      villageTown: 'Tenali',
      farmAddress: 'Sri Sai Dairy Farm, Angalakuduru Road',
      animalCategory: 'Cattle / Buffalo',
      animalDetails: 'Ganga · HF Cross Cow · 2nd Lactation',
      doctorName: 'Dr. Subba Rao',
      scheduledDate: offsetDateISO(0),
      scheduledTime: '16:30',
      symptoms: 'Reduced milk yield & mild stiffness after calving',
      diagnosis: 'Suspected subclinical hypocalcemia (to examine)',
      prescription: 'Carry Cal-Up Oral Gel & Calcium Borogluconate IV',
      consultationFee: 600,
      paymentStatus: 'pending',
      paymentMode: 'Cash',
      callDurationSeconds: 0,
      createdBy: DEMO_OWNER_UID,
      createdByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(0, 8, 15),
      updatedAt: offsetTimestamp(0, 8, 15),
    },
    {
      id: 'demo_con_3',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      consultationCode: 'CON-2611-4095',
      consultationMode: 'online',
      channel: 'video',
      status: 'completed',
      customerId: 'demo_cust_2',
      customerName: 'M. Lakshmi Narayana',
      customerMobile: '9440223344',
      villageTown: 'Mangalagiri',
      animalCategory: 'Poultry Farm',
      animalDetails: 'Broiler Batch #4 · 1,800 birds (22 days old)',
      doctorName: 'Dr. Subba Rao',
      scheduledDate: offsetDateISO(-1),
      scheduledTime: '18:00',
      symptoms: 'Watery droppings & reduced feed intake in Shed B',
      diagnosis: 'Early coccidiosis stress',
      prescription: 'Amprolium 20% in drinking water x 5 days + Vimeral supplement',
      roomCode: 'SKV-VID-518290',
      callDurationSeconds: 640,
      followUpDate: offsetDateISO(4),
      consultationFee: 400,
      paymentStatus: 'paid',
      paymentMode: 'UPI',
      createdBy: DEMO_OWNER_UID,
      createdByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(-1, 18, 0),
      updatedAt: offsetTimestamp(-1, 18, 15),
    },
  ];

  const petGroomings: PetGroomingAppointment[] = [
    {
      id: 'demo_grm_1',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      bookingCode: 'GRM-2611-201',
      customerId: 'demo_cust_4',
      customerName: 'Ananya Sharma',
      customerMobile: '9177445566',
      petName: 'Bruno',
      petSpecies: 'Dog',
      petBreed: 'Golden Retriever',
      coatType: 'Double Coat',
      petWeightKg: 31.5,
      packageType: 'medicated_tick_bath',
      services: ['Medicated Anti-Tick Bath', 'Blow Dry & De-shedding', 'Ear Cleaning', 'Nail Trim'],
      groomerName: 'Suresh (Pet Groomer)',
      scheduledDate: offsetDateISO(0),
      scheduledTime: '14:00',
      status: 'in_progress',
      groomingNotes: 'Gentle drying around right ear',
      nextGroomingDate: offsetDateISO(30),
      serviceFee: 1200,
      discountAmount: 100,
      totalAmount: 1100,
      paymentStatus: 'paid',
      paymentMode: 'UPI',
      createdBy: DEMO_OWNER_UID,
      createdByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(0, 12, 10),
      updatedAt: offsetTimestamp(0, 14, 5),
    },
    {
      id: 'demo_grm_2',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      bookingCode: 'GRM-2611-202',
      customerId: 'demo_cust_4',
      customerName: 'Ananya Sharma',
      customerMobile: '9177445566',
      petName: 'Milo',
      petSpecies: 'Cat',
      petBreed: 'Persian',
      coatType: 'Long',
      petWeightKg: 4.2,
      packageType: 'full_grooming',
      services: ['Warm Coat Bath', 'De-matting Brush', 'Sanitary Trim', 'Nail Clipping'],
      groomerName: 'Suresh (Pet Groomer)',
      scheduledDate: offsetDateISO(1),
      scheduledTime: '11:30',
      status: 'scheduled',
      groomingNotes: 'Calm low-noise dryer preferred',
      serviceFee: 950,
      discountAmount: 0,
      totalAmount: 950,
      paymentStatus: 'pending',
      paymentMode: 'Cash',
      createdBy: DEMO_OWNER_UID,
      createdByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(0, 12, 15),
      updatedAt: offsetTimestamp(0, 12, 15),
    },
  ];

  const clinicVaccinations: ClinicVaccination[] = [
    {
      id: 'demo_vac_1',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      recordCode: 'VAC-44210',
      recordType: 'vaccination',
      patientId: 'demo_pat_1',
      patientName: 'Ganga',
      species: 'Cattle',
      customerId: 'demo_cust_1',
      ownerName: 'K. Ramesh Reddy',
      ownerMobile: '9848112233',
      villageTown: 'Tenali',
      vaccineName: 'Raksha-Ovac FMD Trivalent',
      batchNumber: 'FMD-26A12',
      doseAndRoute: '2 ml Deep IM',
      administeredDate: offsetDateISO(-18),
      nextDueDate: offsetDateISO(162),
      doctorName: 'Dr. Subba Rao',
      fee: 250,
      paymentStatus: 'paid',
      paymentMode: 'UPI',
      notes: 'No post-vaccination swelling observed',
      createdBy: DEMO_OWNER_UID,
      createdByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(-18),
      updatedAt: offsetTimestamp(-18),
    },
    {
      id: 'demo_vac_2',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      recordCode: 'VAC-44288',
      recordType: 'vaccination',
      patientId: 'demo_pat_2',
      patientName: 'Bruno',
      species: 'Dog',
      customerId: 'demo_cust_4',
      ownerName: 'Ananya Sharma',
      ownerMobile: '9177445566',
      villageTown: 'Guntur',
      vaccineName: 'Nobivac Rabies + DHPPi Booster',
      batchNumber: 'NBR-26C09',
      doseAndRoute: '1 ml SC',
      administeredDate: offsetDateISO(-5),
      nextDueDate: offsetDateISO(360),
      doctorName: 'Dr. Subba Rao',
      fee: 650,
      paymentStatus: 'paid',
      paymentMode: 'UPI',
      notes: 'Annual booster certificate issued',
      createdBy: DEMO_OWNER_UID,
      createdByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(-5),
      updatedAt: offsetTimestamp(-5),
    },
    {
      id: 'demo_vac_3',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      recordCode: 'DWM-44305',
      recordType: 'deworming',
      patientId: 'demo_pat_3',
      patientName: 'Lakshmi',
      species: 'Buffalo',
      customerId: 'demo_cust_5',
      ownerName: 'V. Padmavathi Devi',
      ownerMobile: '9701556677',
      villageTown: 'Sattenapalli',
      vaccineName: 'Albendazole 2.5% Broad-Spectrum Drench',
      batchNumber: 'ALB-2603E',
      doseAndRoute: '90 ml Oral Drench',
      administeredDate: offsetDateISO(-85),
      nextDueDate: offsetDateISO(5), // Upcoming due in 5 days!
      doctorName: 'Dr. Subba Rao',
      fee: 180,
      paymentStatus: 'paid',
      paymentMode: 'Cash',
      notes: 'Due for quarterly repeat deworming',
      createdBy: DEMO_OWNER_UID,
      createdByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(-85),
      updatedAt: offsetTimestamp(-85),
    },
  ];

  const clinicLabReports: ClinicLabReport[] = [
    {
      id: 'demo_lab_1',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      reportCode: 'LAB-78102',
      patientId: 'demo_pat_3',
      patientName: 'Lakshmi',
      species: 'Buffalo',
      customerId: 'demo_cust_5',
      ownerName: 'V. Padmavathi Devi',
      ownerMobile: '9701556677',
      testCategory: 'Milk CMT / Mastitis',
      testName: 'California Mastitis Test (4-Quarter)',
      sampleType: 'Quarter Milk Sample',
      collectedDate: offsetDateISO(-1),
      reportedDate: offsetDateISO(0),
      status: 'reported',
      resultFlag: 'abnormal',
      findings: 'Right Hind Quarter: +2 gel thickening; other 3 quarters negative',
      referenceRange: 'Negative (no gel formation)',
      vetRemarks: 'Start intramammary antibiotic & Meloxicam for 3 days',
      doctorName: 'Dr. Subba Rao',
      fee: 250,
      paymentStatus: 'paid',
      paymentMode: 'UPI',
      createdBy: DEMO_OWNER_UID,
      createdByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(-1),
      updatedAt: offsetTimestamp(0),
    },
    {
      id: 'demo_lab_2',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      reportCode: 'LAB-78119',
      patientId: 'demo_pat_2',
      patientName: 'Bruno',
      species: 'Dog',
      customerId: 'demo_cust_4',
      ownerName: 'Ananya Sharma',
      ownerMobile: '9177445566',
      testCategory: 'Blood Smear / Hemoprotozoa',
      testName: 'Peripheral Blood Smear (Babesia / Ehrlichia)',
      sampleType: 'EDTA Whole Blood',
      collectedDate: offsetDateISO(0),
      reportedDate: '',
      status: 'processing',
      resultFlag: 'normal',
      findings: 'Giemsa stain under microscopy review',
      referenceRange: 'No hemoprotozoa detected',
      vetRemarks: 'Preventive check following tick exposure',
      doctorName: 'Dr. Subba Rao',
      fee: 450,
      paymentStatus: 'paid',
      paymentMode: 'UPI',
      createdBy: DEMO_OWNER_UID,
      createdByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(0, 10, 45),
      updatedAt: offsetTimestamp(0, 10, 45),
    },
  ];

  const clinicAdmissions: ClinicAdmission[] = [
    {
      id: 'demo_ipd_1',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      caseCode: 'IPD-30112',
      caseType: 'ipd_ward',
      wardBed: 'Large Animal Bay 2',
      patientId: 'demo_pat_1',
      patientName: 'Ganga',
      species: 'Cattle',
      customerId: 'demo_cust_1',
      ownerName: 'K. Ramesh Reddy',
      ownerMobile: '9848112233',
      procedureOrReason: 'Post-parturient hypocalcemia stabilization & IV calcium therapy',
      anesthesiaProtocol: 'None (Conscious standing IV infusion)',
      admittedDate: offsetDateISO(-1),
      dischargeDate: '',
      status: 'recovering',
      progressNotes: 'Standing comfortably, rumination resumed, appetite improved after slow IV calcium.',
      dischargeSummary: '',
      doctorName: 'Dr. Subba Rao',
      totalFee: 1850,
      paymentStatus: 'pending',
      paymentMode: 'Cash',
      createdBy: DEMO_OWNER_UID,
      createdByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(-1, 16, 0),
      updatedAt: offsetTimestamp(0, 9, 0),
    },
    {
      id: 'demo_ipd_2',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      caseCode: 'SRG-30098',
      caseType: 'surgery',
      wardBed: 'Small Animal Ward A1',
      patientId: 'demo_pat_2',
      patientName: 'Bruno',
      species: 'Dog',
      customerId: 'demo_cust_4',
      ownerName: 'Ananya Sharma',
      ownerMobile: '9177445566',
      procedureOrReason: 'Paw pad laceration debridement & suturing',
      anesthesiaProtocol: 'Xylazine + Ketamine sedation with local ring block',
      admittedDate: offsetDateISO(-12),
      dischargeDate: offsetDateISO(-11),
      status: 'discharged',
      progressNotes: 'Sutures intact, clean healing, E-collar advised for 7 days.',
      dischargeSummary: 'Discharged in stable condition with oral Cefpodoxime & antiseptic dressing.',
      doctorName: 'Dr. Subba Rao',
      totalFee: 2400,
      paymentStatus: 'paid',
      paymentMode: 'UPI',
      createdBy: DEMO_OWNER_UID,
      createdByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(-12),
      updatedAt: offsetTimestamp(-11),
    },
  ];

  const animalWeightLogs: AnimalWeightLog[] = [
    {
      id: 'demo_wlog_1',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      patientId: 'demo_pat_1',
      patientName: 'Ganga',
      species: 'Cattle',
      recordedDate: offsetDateISO(-40),
      weightKg: 422,
      bodyConditionScore: 5.5,
      notes: 'Late gestation check',
      recordedBy: DEMO_OWNER_UID,
      recordedByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(-40),
    },
    {
      id: 'demo_wlog_2',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      patientId: 'demo_pat_1',
      patientName: 'Ganga',
      species: 'Cattle',
      recordedDate: offsetDateISO(-1),
      weightKg: 435,
      bodyConditionScore: 6,
      notes: 'Good post-calving body condition',
      recordedBy: DEMO_OWNER_UID,
      recordedByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(-1),
    },
    {
      id: 'demo_wlog_3',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      patientId: 'demo_pat_2',
      patientName: 'Bruno',
      species: 'Dog',
      recordedDate: offsetDateISO(-30),
      weightKg: 30.2,
      bodyConditionScore: 5,
      notes: 'Routine wellness visit',
      recordedBy: DEMO_OWNER_UID,
      recordedByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(-30),
    },
    {
      id: 'demo_wlog_4',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      patientId: 'demo_pat_2',
      patientName: 'Bruno',
      species: 'Dog',
      recordedDate: offsetDateISO(0),
      weightKg: 31.5,
      bodyConditionScore: 5.5,
      notes: 'Healthy ideal coat & muscle tone',
      recordedBy: DEMO_OWNER_UID,
      recordedByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(0),
    },
  ];

  const customerFeedback: CustomerFeedback[] = [
    {
      id: 'demo_fb_1',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      customerId: 'demo_cust_1',
      customerName: 'K. Ramesh Reddy',
      saleId: 'demo_inv_1022',
      invoiceNumber: 'SKV-1022',
      satisfaction: 'satisfied',
      note: 'Fast counter billing and clear Telugu dosage instructions.',
      followUpNeeded: false,
      loggedBy: DEMO_OWNER_UID,
      loggedByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(0, 9, 45),
    },
    {
      id: 'demo_fb_2',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      customerId: 'demo_cust_4',
      customerName: 'Ananya Sharma',
      saleId: 'demo_inv_1023',
      invoiceNumber: 'SKV-1023',
      satisfaction: 'satisfied',
      note: 'Great grooming service and helpful vaccination reminder.',
      followUpNeeded: false,
      loggedBy: DEMO_OWNER_UID,
      loggedByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(0, 12, 0),
    },
  ];

  const auditLogs: AuditLog[] = [
    {
      id: 'demo_aud_1',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      adminUids,
      action: 'CREATE_SALE',
      module: 'Billing',
      entityId: 'demo_inv_1024',
      summary: 'Generated invoice SKV-1024 for M. Lakshmi Narayana (UPI)',
      performedBy: DEMO_OWNER_UID,
      performedByName: 'Dr. Subba Rao (Demo)',
      role: 'admin',
      createdAt: offsetTimestamp(0, 17, 10),
    },
    {
      id: 'demo_aud_2',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      adminUids,
      action: 'CREATE_PURCHASE',
      module: 'Purchases',
      entityId: 'demo_pur_1',
      summary: 'Saved OCR purchase invoice SLV-2026-481 (Sri Lakshmi Vet Pharma Distributors)',
      performedBy: DEMO_OWNER_UID,
      performedByName: 'Dr. Subba Rao (Demo)',
      role: 'admin',
      createdAt: offsetTimestamp(0, 8, 45),
    },
    {
      id: 'demo_aud_3',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      adminUids,
      action: 'CREATE_LAB_REPORT',
      module: 'vet_clinic',
      entityId: 'demo_lab_2',
      summary: 'Ordered lab test Peripheral Blood Smear for Bruno',
      performedBy: DEMO_OWNER_UID,
      performedByName: 'Dr. Subba Rao (Demo)',
      role: 'admin',
      createdAt: offsetTimestamp(0, 10, 45),
    },
  ];

  const pinnedDriveFiles: DemoPinnedDriveFile[] = [
    {
      docId: 'demo_pin_1',
      localId: 'demo-pin-1',
      driveFileId: 'demo_drive_fmd_schedule',
      name: 'AP_Livestock_FMD_Vaccination_Protocol_2026.pdf',
      mimeType: 'application/pdf',
      url: 'https://drive.google.com/',
      sizeBytes: 428600,
      category: 'Vaccination Certificate',
      notes: 'Sample pinned vaccination schedule for Full Testing Mode',
      createdAt: offsetDateTimeISO(-4, 11, 0),
    },
    {
      docId: 'demo_pin_2',
      localId: 'demo-pin-2',
      driveFileId: 'demo_drive_lab_mastitis',
      name: 'Lakshmi_Buffalo_CMT_Mastitis_Report.pdf',
      mimeType: 'application/pdf',
      url: 'https://drive.google.com/',
      sizeBytes: 215400,
      category: 'Lab Report',
      notes: 'Right hind quarter +2 mastitis screening record',
      createdAt: offsetDateTimeISO(-1, 15, 20),
    },
    {
      docId: 'demo_pin_3',
      localId: 'demo-pin-3',
      driveFileId: 'demo_drive_license',
      name: 'SK_Vet_Pharmacy_Drug_License_20B.jpg',
      mimeType: 'image/jpeg',
      url: 'https://drive.google.com/',
      sizeBytes: 812000,
      category: 'Clinic Record',
      notes: 'Sample clinic registration & drug license copy',
      createdAt: offsetDateTimeISO(-14, 9, 30),
    },
  ];

  const saleById = new Map(sales.map((s) => [s.id, s]));
  const inv1014 = saleById.get('demo_inv_1014');
  const inv1023 = saleById.get('demo_inv_1023');
  const inv1020 = saleById.get('demo_inv_1020');

  const petMedicalLinks: PetMedicalLink[] = [
    ...(inv1014
      ? [
          {
            id: 'demo_pml_1',
            shopId: DEMO_SHOP_ID,
            ownerId: DEMO_OWNER_UID,
            memberUids,
            customerId: 'demo_cust_4',
            patientId: 'demo_pat_2',
            petKey: 'demo_pat_2',
            petName: 'Bruno',
            species: 'Dog',
            saleId: inv1014.id,
            invoiceNumber: inv1014.invoiceNumber,
            invoiceDate: inv1014.invoiceDate,
            invoiceTotal: inv1014.grandTotal,
            invoiceItemsSummary: inv1014.items
              .map((it) => `${it.productName} x${it.qty}`)
              .join(', '),
            linkType: 'consultation_note' as const,
            clinicalTitle: 'Coat & Tick Dermatitis Follow-up',
            clinicalNotes:
              'Prescribed medicated anti-tick bath weekly for 3 weeks along with nutrition supplement.',
            doctorName: 'Dr. Subba Rao',
            nextDueDate: '',
            linkedBy: DEMO_OWNER_UID,
            linkedByName: 'Dr. Subba Rao (Demo)',
            createdAt: offsetTimestamp(-13, 10, 40),
            updatedAt: offsetTimestamp(-13, 10, 40),
          },
        ]
      : []),
    ...(inv1023
      ? [
          {
            id: 'demo_pml_2',
            shopId: DEMO_SHOP_ID,
            ownerId: DEMO_OWNER_UID,
            memberUids,
            customerId: 'demo_cust_4',
            patientId: 'demo_pat_2',
            petKey: 'demo_pat_2',
            petName: 'Bruno',
            species: 'Dog',
            saleId: inv1023.id,
            invoiceNumber: inv1023.invoiceNumber,
            invoiceDate: inv1023.invoiceDate,
            invoiceTotal: inv1023.grandTotal,
            invoiceItemsSummary: inv1023.items
              .map((it) => `${it.productName} x${it.qty}`)
              .join(', '),
            linkType: 'vaccination_record' as const,
            clinicalTitle: 'Annual Booster & Preventive Care Kit',
            clinicalNotes:
              'Post-vaccination preventive tick wash & dietary support dispensed with booster visit.',
            doctorName: 'Dr. Subba Rao',
            nextDueDate: offsetDateISO(360),
            linkedBy: DEMO_OWNER_UID,
            linkedByName: 'Dr. Subba Rao (Demo)',
            createdAt: offsetTimestamp(0, 11, 50),
            updatedAt: offsetTimestamp(0, 11, 50),
          },
        ]
      : []),
    ...(inv1020
      ? [
          {
            id: 'demo_pml_3',
            shopId: DEMO_SHOP_ID,
            ownerId: DEMO_OWNER_UID,
            memberUids,
            customerId: 'demo_cust_1',
            patientId: 'demo_pat_1',
            petKey: 'demo_pat_1',
            petName: 'Ganga',
            species: 'Cattle',
            saleId: inv1020.id,
            invoiceNumber: inv1020.invoiceNumber,
            invoiceDate: inv1020.invoiceDate,
            invoiceTotal: inv1020.grandTotal,
            invoiceItemsSummary: inv1020.items
              .map((it) => `${it.productName} x${it.qty}`)
              .join(', '),
            linkType: 'consultation_note' as const,
            clinicalTitle: 'Post-Calving Calcium & Mineral Support',
            clinicalNotes:
              'Dispensed oral calcium gel and liver tonic for peak lactation transition.',
            doctorName: 'Dr. Subba Rao',
            nextDueDate: '',
            linkedBy: DEMO_OWNER_UID,
            linkedByName: 'Dr. Subba Rao (Demo)',
            createdAt: offsetTimestamp(-2, 10, 45),
            updatedAt: offsetTimestamp(-2, 10, 45),
          },
        ]
      : []),
  ];

  const vetPrescriptions: VetPrescription[] = [
    {
      id: 'demo_rx_1',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      rxCode: 'RX-48210',
      prescriptionDate: offsetDateISO(0),
      status: 'active',
      patientId: animalPatients[0]?.id,
      customerId: customers[0]?.id,
      patientName: animalPatients[0]?.animalName || 'Lakshmi',
      species: 'Cattle',
      breed: animalPatients[0]?.breed || 'HF Cross',
      sex: 'Female',
      ageText: '5 yrs',
      weightKg: 420,
      tagOrMicrochip: animalPatients[0]?.tagOrMicrochip || 'IND-AP-44019',
      ownerName: animalPatients[0]?.ownerName || customers[0]?.name || 'Ramesh Naidu',
      ownerMobile: animalPatients[0]?.ownerMobile || customers[0]?.mobile || '9848112233',
      villageTown: animalPatients[0]?.villageTown || 'Tenali',
      doctorName: 'Dr. Subba Rao',
      doctorQualification: 'B.V.Sc. & A.H., M.V.Sc. (Veterinary Medicine)',
      doctorRegNo: 'APSVC-4821',
      temperature: '103.8°F',
      pulseResp: 'P: 76/min · R: 28/min',
      symptoms: 'Hot swollen right hind quarter, milk clots/flakes, reduced feed intake.',
      diagnosis: 'Acute Clinical Mastitis (Bacterial — CMT +++ Positive)',
      items: [
        {
          medicineName: 'Inj. Ceftriaxone + Tazobactam (3.375 g)',
          genericOrBrand: 'Intacef Tazo (250 mg/ml)',
          dosage: '17 ml (10 mg/kg)',
          route: 'Deep IM / Slow IV',
          frequency: 'OD (q24h)',
          duration: '5 days',
          instructions: 'Reconstitute freshly with sterile WFI; split IM site if >10 ml.',
          withdrawalNote: 'Milk: 3d · Meat: 10d',
        },
        {
          medicineName: 'Inj. Meloxicam (5 mg/ml)',
          genericOrBrand: 'Melonex',
          dosage: '42 ml (0.5 mg/kg)',
          route: 'IM',
          frequency: 'OD (q24h)',
          duration: '3 days',
          instructions: 'Anti-inflammatory & analgesic support for udder edema.',
          withdrawalNote: 'Milk: 5d · Meat: 15d',
        },
        {
          medicineName: 'Intramammary Infusion (Cefoperazone)',
          genericOrBrand: 'Mammicef Syringe',
          dosage: '1 tube per affected quarter',
          route: 'Intramammary',
          frequency: 'OD after complete stripping',
          duration: '3 days',
          instructions: 'Disinfect teat orifice before infusing.',
          withdrawalNote: 'Milk: 4d',
        },
      ],
      advice:
        'Strip affected quarter completely every 4–6 hours. Use 0.5% Povidone-Iodine teat dip after every milking and keep shed dry.',
      followUpDate: offsetDateISO(3),
      templateName: 'Acute Clinical Mastitis',
      createdBy: DEMO_OWNER_UID,
      createdByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(0, 9, 30),
      updatedAt: offsetTimestamp(0, 9, 30),
    },
    {
      id: 'demo_rx_2',
      shopId: DEMO_SHOP_ID,
      ownerId: DEMO_OWNER_UID,
      memberUids,
      rxCode: 'RX-48104',
      prescriptionDate: offsetDateISO(-2),
      status: 'dispensed',
      patientName: 'Bruno',
      species: 'Dog',
      breed: 'Labrador Retriever',
      sex: 'Male',
      ageText: '3 yrs',
      weightKg: 28,
      tagOrMicrochip: 'MC-900118203',
      ownerName: customers[2]?.name || 'Srinivas Rao',
      ownerMobile: customers[2]?.mobile || '9849556677',
      villageTown: customers[2]?.villageTown || 'Guntur',
      doctorName: 'Dr. Subba Rao',
      doctorQualification: 'B.V.Sc. & A.H., M.V.Sc. (Veterinary Medicine)',
      doctorRegNo: 'APSVC-4821',
      temperature: '104.2°F',
      pulseResp: 'P: 112/min · CRT < 2s',
      symptoms: 'High fever, lethargy, reduced appetite, history of brown dog ticks.',
      diagnosis: 'Canine Monocytic Ehrlichiosis (Tick Fever)',
      items: [
        {
          medicineName: 'Tab. Doxycycline 100 mg',
          genericOrBrand: 'Doxypet / VibraVet',
          dosage: '2.75 tabs (10 mg/kg)',
          route: 'PO (With meal)',
          frequency: 'OD (q24h)',
          duration: '21 days',
          instructions: 'Give strictly with food; avoid milk/calcium within 2 hrs.',
          withdrawalNote: 'N/A (Companion)',
        },
        {
          medicineName: 'Platelet & Hematinic Syrup',
          genericOrBrand: 'Platigro / Hemobest Pet',
          dosage: '10 ml orally',
          route: 'PO (Oral)',
          frequency: 'BID (q12h)',
          duration: '15 days',
          instructions: 'Supports platelet & RBC recovery.',
          withdrawalNote: 'N/A (Companion)',
        },
      ],
      advice: 'Apply tick preventive spot-on and repeat CBC / Platelet count after 14 days.',
      followUpDate: offsetDateISO(12),
      templateName: 'Canine Tick Fever (Ehrlichiosis)',
      createdBy: DEMO_OWNER_UID,
      createdByName: 'Dr. Subba Rao (Demo)',
      createdAt: offsetTimestamp(-2, 16, 15),
      updatedAt: offsetTimestamp(-2, 16, 15),
    },
  ];

  return {
    shop,
    products: [...products].sort((a, b) => a.name.localeCompare(b.name)),
    batches: [...batches].sort((a, b) => a.expiryDate.localeCompare(b.expiryDate)),
    customers: [...customers].sort((a, b) => a.name.localeCompare(b.name)),
    sales,
    salesReturns,
    stockLedger,
    customerFeedback,
    consultations,
    petGroomings,
    animalPatients: [...animalPatients].sort((a, b) => a.animalName.localeCompare(b.animalName)),
    clinicVaccinations: [...clinicVaccinations].sort((a, b) =>
      b.administeredDate.localeCompare(a.administeredDate)
    ),
    clinicLabReports: [...clinicLabReports].sort((a, b) =>
      b.collectedDate.localeCompare(a.collectedDate)
    ),
    clinicAdmissions: [...clinicAdmissions].sort((a, b) =>
      b.admittedDate.localeCompare(a.admittedDate)
    ),
    animalWeightLogs: [...animalWeightLogs].sort((a, b) =>
      a.recordedDate.localeCompare(b.recordedDate)
    ),
    vetPrescriptions: [...vetPrescriptions].sort((a, b) =>
      b.prescriptionDate.localeCompare(a.prescriptionDate)
    ),
    petMedicalLinks: [...petMedicalLinks].sort((a, b) =>
      b.invoiceDate.localeCompare(a.invoiceDate)
    ),
    vaccinationReminderLogs: [],
    vaccinationReminderSettings: [],
    purchases: [...purchases].sort((a, b) => b.entryDate.localeCompare(a.entryDate)),
    suppliers: [...suppliers].sort((a, b) => a.name.localeCompare(b.name)),
    expenses: [...expenses].sort((a, b) => b.date.localeCompare(a.date)),
    employees: [...employees].sort((a, b) => a.name.localeCompare(b.name)),
    auditLogs,
    pinnedDriveFiles,
  };
}

// =========================================================================
// Reactive In-Memory Store for Full Testing Mode
// =========================================================================
let demoStore: DemoSandboxSnapshot | null = null;
const sandboxListeners = new Set<(snap: DemoSandboxSnapshot) => void>();

function ensureDemoStore(): DemoSandboxSnapshot {
  if (!demoStore) {
    demoStore = createInitialDemoSnapshot();
  }
  return demoStore;
}

function emitDemoStore(): void {
  if (!demoStore) return;
  const nextSnapshot: DemoSandboxSnapshot = { ...demoStore };
  demoStore = nextSnapshot;
  sandboxListeners.forEach((listener) => listener(nextSnapshot));
}

export function getDemoSnapshot(): DemoSandboxSnapshot {
  return ensureDemoStore();
}

export function subscribeDemoSandbox(
  listener: (snap: DemoSandboxSnapshot) => void
): () => void {
  sandboxListeners.add(listener);
  return () => {
    sandboxListeners.delete(listener);
  };
}

export function resetDemoSandbox(): DemoSandboxSnapshot {
  demoStore = createInitialDemoSnapshot();
  emitDemoStore();
  return demoStore;
}

export function updateDemoPinnedDriveFiles(
  updater: (prev: DemoPinnedDriveFile[]) => DemoPinnedDriveFile[]
): void {
  const store = ensureDemoStore();
  store.pinnedDriveFiles = updater(store.pinnedDriveFiles);
  emitDemoStore();
}

// =========================================================================
// Firestore-Compatible Sandbox Interceptor (Zero Firestore Calls in Demo Mode)
// =========================================================================
const SERVER_TS_SENTINEL = serverTimestamp();

function isServerTimestampSentinel(val: unknown): boolean {
  if (!val || typeof val !== 'object' || val instanceof Timestamp || val instanceof Date) {
    return false;
  }
  const maybeFieldValue = val as { isEqual?: (other: unknown) => boolean; _methodName?: string };
  if (typeof maybeFieldValue.isEqual === 'function') {
    try {
      return maybeFieldValue.isEqual(SERVER_TS_SENTINEL);
    } catch {
      return false;
    }
  }
  return maybeFieldValue._methodName === 'serverTimestamp';
}

function resolveSentinels<T>(value: T): T {
  if (isServerTimestampSentinel(value)) {
    return Timestamp.fromDate(new Date()) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => resolveSentinels(item)) as unknown as T;
  }
  if (
    value &&
    typeof value === 'object' &&
    !(value instanceof Timestamp) &&
    !(value instanceof Date)
  ) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = resolveSentinels(v);
      }
    }
    return out as T;
  }
  return value;
}

type CollectionKey = Exclude<keyof DemoSandboxSnapshot, 'shop' | 'pinnedDriveFiles'>;

const COLLECTION_KEYS = new Set<string>([
  'products',
  'batches',
  'customers',
  'sales',
  'salesReturns',
  'stockLedger',
  'customerFeedback',
  'consultations',
  'petGroomings',
  'animalPatients',
  'clinicVaccinations',
  'clinicLabReports',
  'clinicAdmissions',
  'animalWeightLogs',
  'vetPrescriptions',
  'petMedicalLinks',
  'vaccinationReminderLogs',
  'vaccinationReminderSettings',
  'purchases',
  'suppliers',
  'expenses',
  'employees',
  'auditLogs',
]);

function sortDemoCollection(store: DemoSandboxSnapshot, key: CollectionKey): void {
  switch (key) {
    case 'products':
      store.products = [...store.products].sort((a, b) => a.name.localeCompare(b.name));
      break;
    case 'batches':
      store.batches = [...store.batches].sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
      break;
    case 'customers':
      store.customers = [...store.customers].sort((a, b) => a.name.localeCompare(b.name));
      break;
    case 'sales':
      store.sales = [...store.sales].sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate));
      break;
    case 'salesReturns':
      store.salesReturns = [...store.salesReturns].sort((a, b) =>
        b.returnDate.localeCompare(a.returnDate)
      );
      break;
    case 'stockLedger':
      store.stockLedger = [...store.stockLedger].sort(
        (a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
      );
      break;
    case 'customerFeedback':
      store.customerFeedback = [...store.customerFeedback].sort(
        (a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
      );
      break;
    case 'consultations':
      store.consultations = [...store.consultations].sort((a, b) =>
        `${b.scheduledDate} ${b.scheduledTime}`.localeCompare(
          `${a.scheduledDate} ${a.scheduledTime}`
        )
      );
      break;
    case 'petGroomings':
      store.petGroomings = [...store.petGroomings].sort((a, b) =>
        `${b.scheduledDate} ${b.scheduledTime}`.localeCompare(
          `${a.scheduledDate} ${a.scheduledTime}`
        )
      );
      break;
    case 'animalPatients':
      store.animalPatients = [...store.animalPatients].sort((a, b) =>
        a.animalName.localeCompare(b.animalName)
      );
      break;
    case 'clinicVaccinations':
      store.clinicVaccinations = [...store.clinicVaccinations].sort((a, b) =>
        b.administeredDate.localeCompare(a.administeredDate)
      );
      break;
    case 'clinicLabReports':
      store.clinicLabReports = [...store.clinicLabReports].sort((a, b) =>
        b.collectedDate.localeCompare(a.collectedDate)
      );
      break;
    case 'clinicAdmissions':
      store.clinicAdmissions = [...store.clinicAdmissions].sort((a, b) =>
        b.admittedDate.localeCompare(a.admittedDate)
      );
      break;
    case 'animalWeightLogs':
      store.animalWeightLogs = [...store.animalWeightLogs].sort((a, b) => {
        const cmp = a.recordedDate.localeCompare(b.recordedDate);
        if (cmp !== 0) return cmp;
        return (a.createdAt?.toMillis() || 0) - (b.createdAt?.toMillis() || 0);
      });
      break;
    case 'vetPrescriptions':
      store.vetPrescriptions = [...store.vetPrescriptions].sort((a, b) => {
        const cmp = b.prescriptionDate.localeCompare(a.prescriptionDate);
        if (cmp !== 0) return cmp;
        return (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0);
      });
      break;
    case 'petMedicalLinks':
      store.petMedicalLinks = [...store.petMedicalLinks].sort((a, b) =>
        b.invoiceDate.localeCompare(a.invoiceDate)
      );
      break;
    case 'vaccinationReminderLogs':
      store.vaccinationReminderLogs = [...store.vaccinationReminderLogs].sort(
        (a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
      );
      break;
    case 'vaccinationReminderSettings':
      break;
    case 'purchases':
      store.purchases = [...store.purchases].sort((a, b) => b.entryDate.localeCompare(a.entryDate));
      break;
    case 'suppliers':
      store.suppliers = [...store.suppliers].sort((a, b) => a.name.localeCompare(b.name));
      break;
    case 'expenses':
      store.expenses = [...store.expenses].sort((a, b) => b.date.localeCompare(a.date));
      break;
    case 'employees':
      store.employees = [...store.employees].sort((a, b) => a.name.localeCompare(b.name));
      break;
    case 'auditLogs':
      store.auditLogs = [...store.auditLogs].sort(
        (a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
      );
      break;
  }
}

function isDemoRefPath(path: string): boolean {
  return path === `shops/${DEMO_SHOP_ID}` || path.startsWith(`shops/${DEMO_SHOP_ID}/`);
}

function applyDemoOp(
  op: 'set' | 'update' | 'delete',
  path: string,
  data?: Record<string, unknown>
): void {
  const store = ensureDemoStore();
  const segments = path.split('/').filter(Boolean);

  // Shop root document: shops/demo_sk_vet_clinic
  if (segments.length === 2 && segments[0] === 'shops' && segments[1] === DEMO_SHOP_ID) {
    if (op === 'update' || op === 'set') {
      const resolved = resolveSentinels(data || {});
      store.shop = {
        ...store.shop,
        ...(resolved as Partial<Shop>),
        id: DEMO_SHOP_ID,
      };
    }
    return;
  }

  // Shop subcollection document: shops/demo_sk_vet_clinic/<col>/<docId>
  if (segments.length === 4 && segments[0] === 'shops' && segments[1] === DEMO_SHOP_ID) {
    const colName = segments[2];
    const docId = segments[3];
    if (!COLLECTION_KEYS.has(colName)) return;
    const key = colName as CollectionKey;
    const list = store[key] as unknown as Array<{ id: string } & Record<string, unknown>>;

    if (op === 'delete') {
      (store[key] as unknown as Array<{ id: string }>) = list.filter((item) => item.id !== docId);
      return;
    }

    const resolved = resolveSentinels(data || {});
    const idx = list.findIndex((item) => item.id === docId);
    if (op === 'set') {
      const record = { id: docId, ...resolved };
      if (idx >= 0) {
        const next = [...list];
        next[idx] = record;
        (store[key] as unknown as unknown[]) = next;
      } else {
        (store[key] as unknown as unknown[]) = [...list, record];
      }
    } else if (op === 'update' && idx >= 0) {
      const next = [...list];
      next[idx] = { ...next[idx], ...resolved, id: docId };
      (store[key] as unknown as unknown[]) = next;
    }
    sortDemoCollection(store, key);
  }
}

export async function sandboxSetDoc(
  ref: DocumentReference<DocumentData, DocumentData>,
  data: Record<string, unknown>
): Promise<void> {
  if (isDemoRefPath(ref.path)) {
    applyDemoOp('set', ref.path, data);
    emitDemoStore();
    return;
  }
  await firebaseSetDoc(ref, data);
}

export async function sandboxUpdateDoc(
  ref: DocumentReference<DocumentData, DocumentData>,
  data: Record<string, unknown>
): Promise<void> {
  if (isDemoRefPath(ref.path)) {
    applyDemoOp('update', ref.path, data);
    emitDemoStore();
    return;
  }
  await firebaseUpdateDoc(ref, data);
}

export async function sandboxDeleteDoc(
  ref: DocumentReference<DocumentData, DocumentData>
): Promise<void> {
  if (isDemoRefPath(ref.path)) {
    applyDemoOp('delete', ref.path);
    emitDemoStore();
    return;
  }
  await firebaseDeleteDoc(ref);
}

export function sandboxWriteBatch(firestoreDb: Firestore) {
  let realBatch: ReturnType<typeof firebaseWriteBatch> | null = null;
  const demoOps: Array<{
    op: 'set' | 'update' | 'delete';
    path: string;
    data?: Record<string, unknown>;
  }> = [];

  const ensureRealBatch = () => {
    if (!realBatch) {
      realBatch = firebaseWriteBatch(firestoreDb);
    }
    return realBatch;
  };

  return {
    set(ref: DocumentReference<DocumentData, DocumentData>, data: Record<string, unknown>) {
      if (isDemoRefPath(ref.path)) {
        demoOps.push({ op: 'set', path: ref.path, data });
      } else {
        ensureRealBatch().set(ref, data);
      }
      return this;
    },
    update(ref: DocumentReference<DocumentData, DocumentData>, data: Record<string, unknown>) {
      if (isDemoRefPath(ref.path)) {
        demoOps.push({ op: 'update', path: ref.path, data });
      } else {
        ensureRealBatch().update(ref, data);
      }
      return this;
    },
    delete(ref: DocumentReference<DocumentData, DocumentData>) {
      if (isDemoRefPath(ref.path)) {
        demoOps.push({ op: 'delete', path: ref.path });
      } else {
        ensureRealBatch().delete(ref);
      }
      return this;
    },
    async commit(): Promise<void> {
      if (demoOps.length > 0) {
        for (const item of demoOps) {
          applyDemoOp(item.op, item.path, item.data);
        }
        emitDemoStore();
      }
      if (realBatch) {
        await realBatch.commit();
      }
    },
  };
}
