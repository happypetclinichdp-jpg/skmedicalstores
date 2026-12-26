import { Timestamp } from 'firebase/firestore';

export type Language = 'en' | 'hi' | 'te' | 'ta' | 'kn' | 'ml' | 'mr' | 'gu' | 'bn' | 'pa' | 'or';

export type UserRole = 'admin' | 'employee';

export type StaffType = 'admin' | 'billing' | 'vet_doctor' | 'groomer';

export type ProductCategory =
  | 'cattle_buffalo'
  | 'sheep_goat'
  | 'poultry'
  | 'dog_cat'
  | 'pet_accessories'
  | 'dairy_equipment';

export const PRODUCT_CATEGORIES: { id: ProductCategory; en: string; te: string }[] = [
  { id: 'cattle_buffalo', en: 'Cattle & Buffalo Medicines', te: 'ఆవులు & గేదెల మందులు' },
  { id: 'sheep_goat', en: 'Sheep & Goat Medicines', te: 'గొర్రెలు & మేకల మందులు' },
  { id: 'poultry', en: 'Poultry Medicines', te: 'కోళ్ల మందులు' },
  { id: 'dog_cat', en: 'Dog & Cat Medicines', te: 'కుక్కలు & పిల్లుల మందులు' },
  { id: 'pet_accessories', en: 'Pet Accessories', te: 'పెంపుడు జంతువుల సామాగ్రి' },
  { id: 'dairy_equipment', en: 'Dairy Equipment', te: 'డైరీ పరికరాలు' },
];

export const MEDICINE_TYPES = [
  'Antibiotic',
  'Dewormer / Anthelmintic',
  'Vitamin & Mineral',
  'Vaccine',
  'Anti-inflammatory / Analgesic',
  'Liver Tonic / Digestive',
  'Calcium & Feed Supplement',
  'Injection',
  'Bolus / Tablet',
  'Oral Liquid / Suspension',
  'Topical / Spray / Ointment',
  'Pet Food & Treats',
  'Grooming & Shampoo',
  'Pet Accessory',
  'Dairy Equipment',
];

export const ANIMAL_CATEGORIES = [
  'Cattle / Buffalo',
  'Sheep / Goat',
  'Poultry Farm',
  'Dog / Cat (Pet)',
  'Dairy Farm (Mixed)',
  'Other Livestock',
];

export interface EmployeePermissions {
  canCreateSales: boolean;
  canViewStock: boolean;
  canEditCustomers: boolean;
  canViewOwnSalesReports: boolean;
  canProcessReturns: boolean;
  canAccessVetClinic?: boolean;
  canAccessGrooming?: boolean;
  canAccessAiStudio?: boolean;
}

export interface Shop {
  id: string;
  ownerId: string;
  memberUids: string[];
  adminUids: string[];
  shopName: string;
  ownerName: string;
  mobile: string;
  otpVerified: boolean;
  address: string;
  pinCode?: string;
  locationLat?: number;
  locationLng?: number;
  locationLabel?: string;
  gstin?: string;
  upiId?: string;
  pharmacyLicense?: string;
  logoUrl?: string;
  invoicePrefix: string;
  nextInvoiceSeq: number;
  defaultLanguage?: Language;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Employee {
  id: string;
  shopId: string;
  ownerId: string;
  adminUids: string[];
  name: string;
  username: string;
  email?: string;
  mobile?: string;
  passwordHash: string;
  role: UserRole;
  staffType?: StaffType;
  permissions: EmployeePermissions;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ActiveOperator {
  id: string;
  name: string;
  username: string;
  role: UserRole;
  staffType: StaffType;
  permissions: Required<EmployeePermissions>;
  isOwnerAccount: boolean;
}

export interface Supplier {
  id: string;
  shopId: string;
  ownerId: string;
  adminUids: string[];
  name: string;
  mobile?: string;
  gstin?: string;
  address?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Product {
  id: string;
  shopId: string;
  ownerId: string;
  memberUids: string[];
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
  totalStock: number;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface InventoryBatch {
  id: string;
  shopId: string;
  ownerId: string;
  memberUids: string[];
  productId: string;
  productName: string;
  category: ProductCategory;
  batchNumber: string;
  expiryDate: string; // YYYY-MM-DD
  mrp: number;
  purchaseRate: number;
  sellingPrice: number;
  gstPercent: number;
  quantity: number;
  freeQuantity?: number;
  hsnCode?: string;
  manufacturer?: string;
  packSize?: string;
  supplierId?: string;
  purchaseInvoiceId?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PurchaseItemLine {
  productId?: string;
  category?: ProductCategory;
  itemName: string;
  hsnCode: string;
  mfr: string;
  pack: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  freeQuantity: number;
  mrp: number;
  purchaseRate: number;
  discountPercent: number;
  gstPercent: number;
  grossAmount: number;
  discountAmount: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  amount: number;
}

export interface PurchaseInvoice {
  id: string;
  shopId: string;
  ownerId: string;
  adminUids: string[];
  supplierId?: string;
  supplierName: string;
  supplierGstin?: string;
  supplierInvoiceNo: string;
  invoiceDate: string;
  entryDate: string;
  paymentMode: 'Cash' | 'UPI' | 'Bank Transfer' | 'Credit';
  items: PurchaseItemLine[];
  grossTotal: number;
  totalDiscount: number;
  taxableTotal: number;
  totalCgst: number;
  totalSgst: number;
  grandTotal: number;
  source: 'manual' | 'ocr';
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp;
}

export interface Customer {
  id: string;
  shopId: string;
  ownerId: string;
  memberUids: string[];
  name: string;
  mobile: string;
  email?: string;
  villageTown: string;
  address?: string;
  animalCategory: string;
  animalDetails?: string;
  farmerId?: string;
  outstandingBalance: number;
  totalPurchases: number;
  invoiceCount: number;
  status: 'active' | 'archived';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SalesItemLine {
  productId: string;
  batchId: string;
  productName: string;
  category: ProductCategory;
  hsnCode: string;
  batchNumber: string;
  expiryDate: string;
  qty: number;
  freeQty: number;
  mrp: number;
  sellingPrice: number;
  purchaseRate: number;
  itemDiscountPercent: number;
  itemDiscountAmount: number;
  billDiscountShare: number;
  taxableValue: number;
  gstPercent: number;
  cgst: number;
  sgst: number;
  totalAmount: number;
  cogs: number;
}

export interface SalesInvoice {
  id: string;
  shopId: string;
  ownerId: string;
  memberUids: string[];
  invoiceNumber: string;
  invoiceDate: string; // ISO string
  customerId?: string;
  customerName: string;
  customerMobile?: string;
  customerVillage?: string;
  items: SalesItemLine[];
  subtotal: number;
  itemDiscountsTotal: number;
  billDiscountPercent: number;
  billDiscountAmount: number;
  taxableTotal: number;
  totalCgst: number;
  totalSgst: number;
  roundOff: number;
  grandTotal: number;
  totalCogs: number;
  paymentMode: 'Cash' | 'UPI' | 'Credit' | 'Split';
  cashAmount: number;
  upiAmount: number;
  creditAmount: number;
  amountReceived: number;
  balanceDue: number;
  status: 'completed' | 'partial_return' | 'returned';
  returnedAmount: number;
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SalesReturn {
  id: string;
  shopId: string;
  ownerId: string;
  memberUids: string[];
  creditNoteNumber: string;
  originalSaleId: string;
  originalInvoiceNumber: string;
  customerId?: string;
  customerName: string;
  returnDate: string;
  reason: string;
  items: {
    productId: string;
    batchId: string;
    productName: string;
    batchNumber: string;
    returnQty: number;
    unitPrice: number;
    purchaseRate: number;
    gstPercent: number;
    taxableReturn: number;
    gstReturn: number;
    totalRefund: number;
  }[];
  taxableReturn: number;
  gstReturn: number;
  totalRefund: number;
  cogsReversed: number;
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp;
}

export interface StockLedgerEntry {
  id: string;
  shopId: string;
  ownerId: string;
  memberUids: string[];
  productId: string;
  productName: string;
  batchId: string;
  batchNumber: string;
  type: 'purchase' | 'sale' | 'return' | 'adjustment_in' | 'adjustment_out';
  qtyChange: number;
  balanceAfter: number;
  refNumber: string;
  notes?: string;
  performedBy: string;
  performedByName: string;
  createdAt?: Timestamp;
}

export interface ExpenseEntry {
  id: string;
  shopId: string;
  ownerId: string;
  adminUids: string[];
  date: string; // YYYY-MM-DD
  entryType: 'expense' | 'other_income';
  category: string;
  description: string;
  amount: number;
  paymentMode: 'Cash' | 'UPI' | 'Bank Transfer';
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp;
}

export interface AuditLog {
  id: string;
  shopId: string;
  ownerId: string;
  adminUids: string[];
  action: string;
  module: string;
  entityId: string;
  summary: string;
  performedBy: string;
  performedByName: string;
  role: UserRole;
  createdAt?: Timestamp;
}

export type SatisfactionLevel = 'satisfied' | 'neutral' | 'dissatisfied';

export interface CustomerFeedback {
  id: string;
  shopId: string;
  ownerId: string;
  memberUids: string[];
  customerId: string;
  customerName: string;
  saleId?: string;
  invoiceNumber?: string;
  satisfaction: SatisfactionLevel;
  note: string;
  followUpNeeded: boolean;
  loggedBy: string;
  loggedByName: string;
  createdAt?: Timestamp;
}

export type ConsultationMode = 'offline' | 'online';

export type ConsultationChannel = 'in_clinic' | 'farm_visit' | 'audio' | 'video';

export type ConsultationStatus = 'scheduled' | 'in_progress' | 'completed' | 'cancelled';

export interface VetConsultation {
  id: string;
  shopId: string;
  ownerId: string;
  memberUids: string[];
  consultationCode: string;
  consultationMode: ConsultationMode;
  channel: ConsultationChannel;
  status: ConsultationStatus;
  customerId?: string;
  customerName: string;
  customerMobile: string;
  villageTown: string;
  farmAddress?: string;
  animalCategory: string;
  animalDetails: string;
  doctorName: string;
  scheduledDate: string; // YYYY-MM-DD
  scheduledTime: string; // HH:MM
  symptoms: string;
  vitals?: string;
  diagnosis: string;
  prescription: string;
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
  callDurationSeconds: number;
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type PetSpecies = 'Dog' | 'Cat' | 'Rabbit' | 'Bird' | 'Other';

export type PetCoatType = 'Short' | 'Medium' | 'Long' | 'Double Coat' | 'Curly';

export type GroomingPackageType =
  | 'basic_bath'
  | 'full_grooming'
  | 'medicated_tick_bath'
  | 'puppy_kitten_care'
  | 'nail_ear_hygiene'
  | 'custom';

export type GroomingStatus =
  | 'scheduled'
  | 'checked_in'
  | 'in_progress'
  | 'ready_for_pickup'
  | 'completed'
  | 'cancelled';

export interface PetGroomingAppointment {
  id: string;
  shopId: string;
  ownerId: string;
  memberUids: string[];
  bookingCode: string;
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
  scheduledDate: string; // YYYY-MM-DD
  scheduledTime: string; // HH:MM
  status: GroomingStatus;
  groomingNotes: string;
  nextGroomingDate?: string;
  serviceFee: number;
  discountAmount: number;
  totalAmount: number;
  paymentStatus: 'paid' | 'pending';
  paymentMode: 'Cash' | 'UPI' | 'Credit';
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type ClinicAnimalSpecies =
  | 'Cattle'
  | 'Buffalo'
  | 'Goat'
  | 'Sheep'
  | 'Dog'
  | 'Cat'
  | 'Poultry Flock'
  | 'Horse'
  | 'Other';

export type ClinicAnimalSex = 'Male' | 'Female' | 'Neutered' | 'Spayed' | 'Mixed Flock';

export interface AnimalPatient {
  id: string;
  shopId: string;
  ownerId: string;
  memberUids: string[];
  patientCode: string;
  animalName: string;
  species: ClinicAnimalSpecies;
  breed: string;
  sex: ClinicAnimalSex;
  ageText: string;
  weightKg: number;
  tagOrMicrochip: string;
  coatColor: string;
  customerId?: string;
  ownerName: string;
  ownerMobile: string;
  villageTown: string;
  allergies: string;
  chronicConditions: string;
  status: 'active' | 'deceased' | 'archived';
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type VaccinationRecordType = 'vaccination' | 'deworming';

export interface ClinicVaccination {
  id: string;
  shopId: string;
  ownerId: string;
  memberUids: string[];
  recordCode: string;
  recordType: VaccinationRecordType;
  patientId?: string;
  patientName: string;
  species: string;
  customerId?: string;
  ownerName: string;
  ownerMobile: string;
  villageTown: string;
  vaccineName: string;
  batchNumber: string;
  doseAndRoute: string;
  administeredDate: string; // YYYY-MM-DD
  nextDueDate: string; // YYYY-MM-DD or ''
  doctorName: string;
  fee: number;
  paymentStatus: 'paid' | 'pending';
  paymentMode: 'Cash' | 'UPI' | 'Credit';
  notes: string;
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type ClinicLabCategory =
  | 'CBC / Hematology'
  | 'Blood Smear / Hemoprotozoa'
  | 'Fecal Examination'
  | 'Milk CMT / Mastitis'
  | 'Biochemistry (LFT/KFT)'
  | 'Urinalysis'
  | 'Skin Scraping'
  | 'X-Ray / Ultrasound'
  | 'Pregnancy Diagnosis'
  | 'Other';

export type ClinicLabStatus = 'sample_collected' | 'processing' | 'reported';
export type ClinicLabFlag = 'normal' | 'abnormal' | 'critical';

export interface ClinicLabReport {
  id: string;
  shopId: string;
  ownerId: string;
  memberUids: string[];
  reportCode: string;
  patientId?: string;
  patientName: string;
  species: string;
  customerId?: string;
  ownerName: string;
  ownerMobile: string;
  testCategory: ClinicLabCategory;
  testName: string;
  sampleType: string;
  collectedDate: string; // YYYY-MM-DD
  reportedDate: string; // YYYY-MM-DD or ''
  status: ClinicLabStatus;
  resultFlag: ClinicLabFlag;
  findings: string;
  referenceRange: string;
  vetRemarks: string;
  doctorName: string;
  fee: number;
  paymentStatus: 'paid' | 'pending';
  paymentMode: 'Cash' | 'UPI' | 'Credit';
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type ClinicAdmissionType = 'ipd_ward' | 'surgery' | 'emergency' | 'obstetrics';
export type ClinicAdmissionStatus =
  | 'admitted'
  | 'in_surgery'
  | 'recovering'
  | 'discharged'
  | 'referred';

export interface ClinicAdmission {
  id: string;
  shopId: string;
  ownerId: string;
  memberUids: string[];
  caseCode: string;
  caseType: ClinicAdmissionType;
  wardBed: string;
  patientId?: string;
  patientName: string;
  species: string;
  customerId?: string;
  ownerName: string;
  ownerMobile: string;
  procedureOrReason: string;
  anesthesiaProtocol: string;
  admittedDate: string; // YYYY-MM-DD
  dischargeDate: string; // YYYY-MM-DD or ''
  status: ClinicAdmissionStatus;
  progressNotes: string;
  dischargeSummary: string;
  doctorName: string;
  totalFee: number;
  paymentStatus: 'paid' | 'pending';
  paymentMode: 'Cash' | 'UPI' | 'Credit';
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AnimalWeightLog {
  id: string;
  shopId: string;
  ownerId: string;
  memberUids: string[];
  patientId: string;
  patientName: string;
  species: string;
  recordedDate: string; // YYYY-MM-DD
  weightKg: number;
  bodyConditionScore?: number; // 1-9 BCS scale
  notes: string;
  recordedBy: string;
  recordedByName: string;
  createdAt?: Timestamp;
}

export type VetPrescriptionStatus = 'active' | 'dispensed' | 'cancelled';

export interface VetPrescriptionItem {
  medicineName: string;
  genericOrBrand: string;
  dosage: string;
  route: string;
  frequency: string;
  duration: string;
  instructions: string;
  withdrawalNote: string;
}

export interface VetPrescription {
  id: string;
  shopId: string;
  ownerId: string;
  memberUids: string[];
  rxCode: string;
  prescriptionDate: string; // YYYY-MM-DD
  status: VetPrescriptionStatus;
  patientId?: string;
  customerId?: string;
  consultationId?: string;
  patientName: string;
  species: ClinicAnimalSpecies;
  breed: string;
  sex: string;
  ageText: string;
  weightKg: number;
  tagOrMicrochip: string;
  ownerName: string;
  ownerMobile: string;
  villageTown: string;
  doctorName: string;
  doctorQualification: string;
  doctorRegNo: string;
  temperature: string;
  pulseResp: string;
  symptoms: string;
  diagnosis: string;
  items: VetPrescriptionItem[];
  advice: string;
  followUpDate: string;
  templateName: string;
  createdBy: string;
  createdByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type PetMedicalLinkType = 'consultation_note' | 'vaccination_record';

export interface PetMedicalLink {
  id: string;
  shopId: string;
  ownerId: string;
  memberUids: string[];
  customerId: string;
  patientId?: string;
  petKey: string;
  petName: string;
  species: string;
  saleId: string;
  invoiceNumber: string;
  invoiceDate: string; // ISO date/time from SalesInvoice.invoiceDate
  invoiceTotal: number;
  invoiceItemsSummary: string;
  linkType: PetMedicalLinkType;
  clinicalTitle: string;
  clinicalNotes: string;
  doctorName: string;
  nextDueDate: string; // YYYY-MM-DD or ''
  linkedBy: string;
  linkedByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type ReminderChannel = 'email' | 'sms';
export type ReminderDeliveryStatus = 'sent' | 'failed' | 'not_configured';

export interface VaccinationReminderLog {
  id: string;
  shopId: string;
  ownerId: string;
  memberUids: string[];
  vaccinationId: string;
  customerId?: string;
  patientName: string;
  species?: string;
  ownerName: string;
  vaccineName: string;
  dueDate: string; // YYYY-MM-DD
  channel: ReminderChannel;
  recipient: string;
  status: ReminderDeliveryStatus;
  provider: string;
  providerMessageId?: string;
  errorMessage?: string;
  triggerMode: 'auto' | 'manual';
  sentBy: string;
  sentByName: string;
  createdAt?: Timestamp;
}

export interface VaccinationReminderSettings {
  id: string;
  shopId: string;
  ownerId: string;
  memberUids: string[];
  autoEnabled: boolean;
  enableEmail: boolean;
  enableSms: boolean;
  leadDays: number;
  includeOverdue: boolean;
  cooldownDays: number;
  customFooter?: string;
  updatedBy: string;
  updatedByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type AppUserStatus = 'active' | 'revoked';

export interface AppUser {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string;
  shopId: string;
  status: AppUserStatus;
  revokedReason: string;
  revokedBy: string;
  revokedAt?: Timestamp;
  lastLoginAt?: Timestamp;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface RevokedEmailEntry {
  id: string;
  emailKey: string;
  email: string;
  reason: string;
  revokedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type AppTab =
  | 'dashboard'
  | 'billing'
  | 'vet_consultant'
  | 'grooming'
  | 'pet_stores'
  | 'ai_studio'
  | 'purchases'
  | 'inventory'
  | 'customers'
  | 'admin'
  | 'backup';
