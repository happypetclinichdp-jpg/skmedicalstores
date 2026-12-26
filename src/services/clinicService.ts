import { doc, serverTimestamp } from 'firebase/firestore';
import {
  sandboxDeleteDoc as deleteDoc,
  sandboxSetDoc as setDoc,
  sandboxUpdateDoc as updateDoc,
} from './demoSandbox';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  ActiveOperator,
  AnimalPatient,
  AnimalWeightLog,
  ClinicAdmission,
  ClinicAdmissionStatus,
  ClinicAdmissionType,
  ClinicAnimalSex,
  ClinicAnimalSpecies,
  ClinicLabCategory,
  ClinicLabFlag,
  ClinicLabReport,
  ClinicLabStatus,
  ClinicVaccination,
  PetMedicalLink,
  PetMedicalLinkType,
  SalesInvoice,
  Shop,
  VaccinationRecordType,
  VetPrescription,
  VetPrescriptionItem,
  VetPrescriptionStatus,
} from '../types';
import { generateSafeId, round2, todayISO } from '../utils/calculations';
import { logAuditAction } from './shopService';

function generateClinicCode(prefix: string): string {
  const num = Math.floor(10000 + Math.random() * 90000);
  return `${prefix}-${num}`;
}

// =========================================================================
// 1. Animal Patients Registry (EMR)
// =========================================================================
export interface AnimalPatientInput {
  id?: string;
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
}

export async function saveAnimalPatient(
  shop: Shop,
  operator: ActiveOperator,
  input: AnimalPatientInput
): Promise<string> {
  const isNew = !input.id;
  const patientId = input.id || generateSafeId('pat');
  const path = `shops/${shop.id}/animalPatients/${patientId}`;

  const editableFields: Record<string, unknown> = {
    animalName: input.animalName.trim().slice(0, 100),
    species: input.species,
    breed: (input.breed || '').trim().slice(0, 80),
    sex: input.sex,
    ageText: (input.ageText || '').trim().slice(0, 40),
    weightKg: Math.min(5000, Math.max(0, round2(Number(input.weightKg) || 0))),
    tagOrMicrochip: (input.tagOrMicrochip || '').trim().slice(0, 64),
    coatColor: (input.coatColor || '').trim().slice(0, 60),
    ownerName: input.ownerName.trim().slice(0, 120),
    ownerMobile: (input.ownerMobile || '').trim().slice(0, 16),
    villageTown: (input.villageTown || '').trim().slice(0, 120),
    allergies: (input.allergies || '').trim().slice(0, 300),
    chronicConditions: (input.chronicConditions || '').trim().slice(0, 400),
    status: input.status || 'active',
    updatedAt: serverTimestamp(),
  };

  if (input.customerId && input.customerId.trim()) {
    editableFields.customerId = input.customerId.trim().slice(0, 128);
  }

  try {
    if (isNew) {
      const patientCode = generateClinicCode('PAT');
      await setDoc(doc(db, 'shops', shop.id, 'animalPatients', patientId), {
        shopId: shop.id,
        ownerId: shop.ownerId,
        memberUids: shop.memberUids,
        patientCode,
        ...editableFields,
        createdBy: operator.id.slice(0, 128),
        createdByName: operator.name.slice(0, 100),
        createdAt: serverTimestamp(),
      });
      await logAuditAction({
        shop,
        operator,
        action: 'CREATE_ANIMAL_PATIENT',
        module: 'vet_clinic',
        entityId: patientId,
        summary: `Registered patient ${editableFields.animalName} (${input.species}) for ${editableFields.ownerName}`,
      });
    } else {
      await updateDoc(doc(db, 'shops', shop.id, 'animalPatients', patientId), editableFields);
      await logAuditAction({
        shop,
        operator,
        action: 'UPDATE_ANIMAL_PATIENT',
        module: 'vet_clinic',
        entityId: patientId,
        summary: `Updated patient profile ${editableFields.animalName} (${input.species})`,
      });
    }
    return patientId;
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteAnimalPatient(
  shop: Shop,
  operator: ActiveOperator,
  patient: AnimalPatient
): Promise<void> {
  const path = `shops/${shop.id}/animalPatients/${patient.id}`;
  try {
    await deleteDoc(doc(db, 'shops', shop.id, 'animalPatients', patient.id));
    await logAuditAction({
      shop,
      operator,
      action: 'DELETE_ANIMAL_PATIENT',
      module: 'vet_clinic',
      entityId: patient.id,
      summary: `Deleted patient ${patient.patientCode} (${patient.animalName})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =========================================================================
// 2. Vaccination & Deworming Records
// =========================================================================
export interface ClinicVaccinationInput {
  id?: string;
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
  administeredDate: string;
  nextDueDate: string;
  doctorName: string;
  fee: number;
  paymentStatus: 'paid' | 'pending';
  paymentMode: 'Cash' | 'UPI' | 'Credit';
  notes: string;
}

export async function saveClinicVaccination(
  shop: Shop,
  operator: ActiveOperator,
  input: ClinicVaccinationInput
): Promise<string> {
  const isNew = !input.id;
  const recordId = input.id || generateSafeId('vac');
  const path = `shops/${shop.id}/clinicVaccinations/${recordId}`;

  const editableFields: Record<string, unknown> = {
    recordType: input.recordType,
    patientName: input.patientName.trim().slice(0, 100),
    species: (input.species || 'Cattle').trim().slice(0, 60),
    ownerName: input.ownerName.trim().slice(0, 120),
    ownerMobile: (input.ownerMobile || '').trim().slice(0, 16),
    villageTown: (input.villageTown || '').trim().slice(0, 120),
    vaccineName: input.vaccineName.trim().slice(0, 120),
    batchNumber: (input.batchNumber || '').trim().slice(0, 60),
    doseAndRoute: (input.doseAndRoute || '').trim().slice(0, 120),
    administeredDate: (input.administeredDate || todayISO()).trim().slice(0, 20),
    nextDueDate: (input.nextDueDate || '').trim().slice(0, 20),
    doctorName: input.doctorName.trim().slice(0, 100),
    fee: Math.min(1000000, Math.max(0, round2(Number(input.fee) || 0))),
    paymentStatus: input.paymentStatus,
    paymentMode: input.paymentMode,
    notes: (input.notes || '').trim().slice(0, 400),
    updatedAt: serverTimestamp(),
  };

  if (input.patientId && input.patientId.trim()) {
    editableFields.patientId = input.patientId.trim().slice(0, 128);
  }
  if (input.customerId && input.customerId.trim()) {
    editableFields.customerId = input.customerId.trim().slice(0, 128);
  }

  try {
    if (isNew) {
      const recordCode = generateClinicCode(input.recordType === 'deworming' ? 'DWM' : 'VAC');
      await setDoc(doc(db, 'shops', shop.id, 'clinicVaccinations', recordId), {
        shopId: shop.id,
        ownerId: shop.ownerId,
        memberUids: shop.memberUids,
        recordCode,
        ...editableFields,
        createdBy: operator.id.slice(0, 128),
        createdByName: operator.name.slice(0, 100),
        createdAt: serverTimestamp(),
      });
      await logAuditAction({
        shop,
        operator,
        action: 'CREATE_VACCINATION',
        module: 'vet_clinic',
        entityId: recordId,
        summary: `Logged ${input.recordType} (${editableFields.vaccineName}) for ${editableFields.patientName}`,
      });
    } else {
      await updateDoc(doc(db, 'shops', shop.id, 'clinicVaccinations', recordId), editableFields);
      await logAuditAction({
        shop,
        operator,
        action: 'UPDATE_VACCINATION',
        module: 'vet_clinic',
        entityId: recordId,
        summary: `Updated ${input.recordType} (${editableFields.vaccineName}) for ${editableFields.patientName}`,
      });
    }
    return recordId;
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function updateClinicVaccinationQuick(
  shop: Shop,
  operator: ActiveOperator,
  record: ClinicVaccination,
  patch: {
    batchNumber?: string;
    doseAndRoute?: string;
    nextDueDate?: string;
    paymentStatus?: 'paid' | 'pending';
    paymentMode?: 'Cash' | 'UPI' | 'Credit';
    notes?: string;
  }
): Promise<void> {
  const path = `shops/${shop.id}/clinicVaccinations/${record.id}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.batchNumber !== undefined) payload.batchNumber = patch.batchNumber.trim().slice(0, 60);
  if (patch.doseAndRoute !== undefined) payload.doseAndRoute = patch.doseAndRoute.trim().slice(0, 120);
  if (patch.nextDueDate !== undefined) payload.nextDueDate = patch.nextDueDate.trim().slice(0, 20);
  if (patch.paymentStatus !== undefined) payload.paymentStatus = patch.paymentStatus;
  if (patch.paymentMode !== undefined) payload.paymentMode = patch.paymentMode;
  if (patch.notes !== undefined) payload.notes = patch.notes.trim().slice(0, 400);

  try {
    await updateDoc(doc(db, 'shops', shop.id, 'clinicVaccinations', record.id), payload);
    await logAuditAction({
      shop,
      operator,
      action: 'UPDATE_VACCINATION',
      module: 'vet_clinic',
      entityId: record.id,
      summary: `Updated vaccination record ${record.recordCode}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteClinicVaccination(
  shop: Shop,
  operator: ActiveOperator,
  record: ClinicVaccination
): Promise<void> {
  const path = `shops/${shop.id}/clinicVaccinations/${record.id}`;
  try {
    await deleteDoc(doc(db, 'shops', shop.id, 'clinicVaccinations', record.id));
    await logAuditAction({
      shop,
      operator,
      action: 'DELETE_VACCINATION',
      module: 'vet_clinic',
      entityId: record.id,
      summary: `Deleted vaccination record ${record.recordCode} (${record.vaccineName})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =========================================================================
// 3. Diagnostics & Lab Reports
// =========================================================================
export interface ClinicLabReportInput {
  id?: string;
  patientId?: string;
  patientName: string;
  species: string;
  customerId?: string;
  ownerName: string;
  ownerMobile: string;
  testCategory: ClinicLabCategory;
  testName: string;
  sampleType: string;
  collectedDate: string;
  reportedDate: string;
  status: ClinicLabStatus;
  resultFlag: ClinicLabFlag;
  findings: string;
  referenceRange: string;
  vetRemarks: string;
  doctorName: string;
  fee: number;
  paymentStatus: 'paid' | 'pending';
  paymentMode: 'Cash' | 'UPI' | 'Credit';
}

export async function saveClinicLabReport(
  shop: Shop,
  operator: ActiveOperator,
  input: ClinicLabReportInput
): Promise<string> {
  const isNew = !input.id;
  const reportId = input.id || generateSafeId('lab');
  const path = `shops/${shop.id}/clinicLabReports/${reportId}`;

  const editableFields: Record<string, unknown> = {
    patientName: input.patientName.trim().slice(0, 100),
    species: (input.species || 'Cattle').trim().slice(0, 60),
    ownerName: input.ownerName.trim().slice(0, 120),
    ownerMobile: (input.ownerMobile || '').trim().slice(0, 16),
    testCategory: input.testCategory,
    testName: input.testName.trim().slice(0, 120),
    sampleType: (input.sampleType || '').trim().slice(0, 80),
    collectedDate: (input.collectedDate || todayISO()).trim().slice(0, 20),
    reportedDate:
      input.status === 'reported'
        ? (input.reportedDate || todayISO()).trim().slice(0, 20)
        : (input.reportedDate || '').trim().slice(0, 20),
    status: input.status,
    resultFlag: input.resultFlag,
    findings: (input.findings || '').trim().slice(0, 1000),
    referenceRange: (input.referenceRange || '').trim().slice(0, 200),
    vetRemarks: (input.vetRemarks || '').trim().slice(0, 600),
    doctorName: input.doctorName.trim().slice(0, 100),
    fee: Math.min(1000000, Math.max(0, round2(Number(input.fee) || 0))),
    paymentStatus: input.paymentStatus,
    paymentMode: input.paymentMode,
    updatedAt: serverTimestamp(),
  };

  if (input.patientId && input.patientId.trim()) {
    editableFields.patientId = input.patientId.trim().slice(0, 128);
  }
  if (input.customerId && input.customerId.trim()) {
    editableFields.customerId = input.customerId.trim().slice(0, 128);
  }

  try {
    if (isNew) {
      const reportCode = generateClinicCode('LAB');
      await setDoc(doc(db, 'shops', shop.id, 'clinicLabReports', reportId), {
        shopId: shop.id,
        ownerId: shop.ownerId,
        memberUids: shop.memberUids,
        reportCode,
        ...editableFields,
        createdBy: operator.id.slice(0, 128),
        createdByName: operator.name.slice(0, 100),
        createdAt: serverTimestamp(),
      });
      await logAuditAction({
        shop,
        operator,
        action: 'CREATE_LAB_REPORT',
        module: 'vet_clinic',
        entityId: reportId,
        summary: `Ordered lab test ${editableFields.testName} for ${editableFields.patientName}`,
      });
    } else {
      await updateDoc(doc(db, 'shops', shop.id, 'clinicLabReports', reportId), editableFields);
      await logAuditAction({
        shop,
        operator,
        action: 'UPDATE_LAB_REPORT',
        module: 'vet_clinic',
        entityId: reportId,
        summary: `Updated lab report ${editableFields.testName} (${input.status})`,
      });
    }
    return reportId;
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function updateClinicLabResult(
  shop: Shop,
  operator: ActiveOperator,
  report: ClinicLabReport,
  patch: {
    reportedDate: string;
    status: ClinicLabStatus;
    resultFlag: ClinicLabFlag;
    findings: string;
    referenceRange: string;
    vetRemarks: string;
    paymentStatus: 'paid' | 'pending';
    paymentMode: 'Cash' | 'UPI' | 'Credit';
  }
): Promise<void> {
  const path = `shops/${shop.id}/clinicLabReports/${report.id}`;
  const isAlreadyReported = report.status === 'reported' && operator.role !== 'admin';

  const payload: Record<string, unknown> = isAlreadyReported
    ? {
        paymentStatus: patch.paymentStatus,
        paymentMode: patch.paymentMode,
        updatedAt: serverTimestamp(),
      }
    : {
        reportedDate:
          patch.status === 'reported'
            ? (patch.reportedDate || todayISO()).trim().slice(0, 20)
            : (patch.reportedDate || '').trim().slice(0, 20),
        status: patch.status,
        resultFlag: patch.resultFlag,
        findings: (patch.findings || '').trim().slice(0, 1000),
        referenceRange: (patch.referenceRange || '').trim().slice(0, 200),
        vetRemarks: (patch.vetRemarks || '').trim().slice(0, 600),
        paymentStatus: patch.paymentStatus,
        paymentMode: patch.paymentMode,
        updatedAt: serverTimestamp(),
      };

  try {
    await updateDoc(doc(db, 'shops', shop.id, 'clinicLabReports', report.id), payload);
    await logAuditAction({
      shop,
      operator,
      action: 'UPDATE_LAB_RESULT',
      module: 'vet_clinic',
      entityId: report.id,
      summary: `Updated lab report ${report.reportCode} (${patch.status}, ${patch.resultFlag})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteClinicLabReport(
  shop: Shop,
  operator: ActiveOperator,
  report: ClinicLabReport
): Promise<void> {
  const path = `shops/${shop.id}/clinicLabReports/${report.id}`;
  try {
    await deleteDoc(doc(db, 'shops', shop.id, 'clinicLabReports', report.id));
    await logAuditAction({
      shop,
      operator,
      action: 'DELETE_LAB_REPORT',
      module: 'vet_clinic',
      entityId: report.id,
      summary: `Deleted lab report ${report.reportCode} (${report.testName})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =========================================================================
// 4. IPD Ward & Surgery Admissions
// =========================================================================
export interface ClinicAdmissionInput {
  id?: string;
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
  admittedDate: string;
  dischargeDate: string;
  status: ClinicAdmissionStatus;
  progressNotes: string;
  dischargeSummary: string;
  doctorName: string;
  totalFee: number;
  paymentStatus: 'paid' | 'pending';
  paymentMode: 'Cash' | 'UPI' | 'Credit';
}

export async function saveClinicAdmission(
  shop: Shop,
  operator: ActiveOperator,
  input: ClinicAdmissionInput
): Promise<string> {
  const isNew = !input.id;
  const admissionId = input.id || generateSafeId('ipd');
  const path = `shops/${shop.id}/clinicAdmissions/${admissionId}`;

  const isTerminal = input.status === 'discharged' || input.status === 'referred';
  const editableFields: Record<string, unknown> = {
    caseType: input.caseType,
    wardBed: (input.wardBed || '').trim().slice(0, 40),
    patientName: input.patientName.trim().slice(0, 100),
    species: (input.species || 'Cattle').trim().slice(0, 60),
    ownerName: input.ownerName.trim().slice(0, 120),
    ownerMobile: (input.ownerMobile || '').trim().slice(0, 16),
    procedureOrReason: input.procedureOrReason.trim().slice(0, 240),
    anesthesiaProtocol: (input.anesthesiaProtocol || '').trim().slice(0, 300),
    admittedDate: (input.admittedDate || todayISO()).trim().slice(0, 20),
    dischargeDate: isTerminal
      ? (input.dischargeDate || todayISO()).trim().slice(0, 20)
      : (input.dischargeDate || '').trim().slice(0, 20),
    status: input.status,
    progressNotes: (input.progressNotes || '').trim().slice(0, 1000),
    dischargeSummary: (input.dischargeSummary || '').trim().slice(0, 1000),
    doctorName: input.doctorName.trim().slice(0, 100),
    totalFee: Math.min(10000000, Math.max(0, round2(Number(input.totalFee) || 0))),
    paymentStatus: input.paymentStatus,
    paymentMode: input.paymentMode,
    updatedAt: serverTimestamp(),
  };

  if (input.patientId && input.patientId.trim()) {
    editableFields.patientId = input.patientId.trim().slice(0, 128);
  }
  if (input.customerId && input.customerId.trim()) {
    editableFields.customerId = input.customerId.trim().slice(0, 128);
  }

  try {
    if (isNew) {
      const codePrefix =
        input.caseType === 'surgery'
          ? 'SRG'
          : input.caseType === 'emergency'
            ? 'EMG'
            : input.caseType === 'obstetrics'
              ? 'OBS'
              : 'IPD';
      const caseCode = generateClinicCode(codePrefix);
      await setDoc(doc(db, 'shops', shop.id, 'clinicAdmissions', admissionId), {
        shopId: shop.id,
        ownerId: shop.ownerId,
        memberUids: shop.memberUids,
        caseCode,
        ...editableFields,
        createdBy: operator.id.slice(0, 128),
        createdByName: operator.name.slice(0, 100),
        createdAt: serverTimestamp(),
      });
      await logAuditAction({
        shop,
        operator,
        action: 'CREATE_IPD_ADMISSION',
        module: 'vet_clinic',
        entityId: admissionId,
        summary: `Admitted ${editableFields.patientName} (${input.caseType}) — ${editableFields.procedureOrReason}`,
      });
    } else {
      await updateDoc(doc(db, 'shops', shop.id, 'clinicAdmissions', admissionId), editableFields);
      await logAuditAction({
        shop,
        operator,
        action: 'UPDATE_IPD_ADMISSION',
        module: 'vet_clinic',
        entityId: admissionId,
        summary: `Updated IPD/Surgery case for ${editableFields.patientName} (${input.status})`,
      });
    }
    return admissionId;
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function updateClinicAdmissionProgress(
  shop: Shop,
  operator: ActiveOperator,
  admission: ClinicAdmission,
  patch: {
    wardBed: string;
    anesthesiaProtocol: string;
    dischargeDate: string;
    status: ClinicAdmissionStatus;
    progressNotes: string;
    dischargeSummary: string;
    paymentStatus: 'paid' | 'pending';
    paymentMode: 'Cash' | 'UPI' | 'Credit';
  }
): Promise<void> {
  const path = `shops/${shop.id}/clinicAdmissions/${admission.id}`;
  const isAlreadyTerminal =
    (admission.status === 'discharged' || admission.status === 'referred') &&
    operator.role !== 'admin';
  const nextTerminal = patch.status === 'discharged' || patch.status === 'referred';

  const payload: Record<string, unknown> = isAlreadyTerminal
    ? {
        paymentStatus: patch.paymentStatus,
        paymentMode: patch.paymentMode,
        updatedAt: serverTimestamp(),
      }
    : {
        wardBed: (patch.wardBed || '').trim().slice(0, 40),
        anesthesiaProtocol: (patch.anesthesiaProtocol || '').trim().slice(0, 300),
        dischargeDate: nextTerminal
          ? (patch.dischargeDate || todayISO()).trim().slice(0, 20)
          : (patch.dischargeDate || '').trim().slice(0, 20),
        status: patch.status,
        progressNotes: (patch.progressNotes || '').trim().slice(0, 1000),
        dischargeSummary: (patch.dischargeSummary || '').trim().slice(0, 1000),
        paymentStatus: patch.paymentStatus,
        paymentMode: patch.paymentMode,
        updatedAt: serverTimestamp(),
      };

  try {
    await updateDoc(doc(db, 'shops', shop.id, 'clinicAdmissions', admission.id), payload);
    await logAuditAction({
      shop,
      operator,
      action: 'UPDATE_IPD_PROGRESS',
      module: 'vet_clinic',
      entityId: admission.id,
      summary: `Updated case ${admission.caseCode} (${patch.status})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteClinicAdmission(
  shop: Shop,
  operator: ActiveOperator,
  admission: ClinicAdmission
): Promise<void> {
  const path = `shops/${shop.id}/clinicAdmissions/${admission.id}`;
  try {
    await deleteDoc(doc(db, 'shops', shop.id, 'clinicAdmissions', admission.id));
    await logAuditAction({
      shop,
      operator,
      action: 'DELETE_IPD_ADMISSION',
      module: 'vet_clinic',
      entityId: admission.id,
      summary: `Deleted IPD/Surgery case ${admission.caseCode} (${admission.patientName})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =========================================================================
// 5. Animal Weight & Growth History Logs
// =========================================================================
export interface AnimalWeightLogInput {
  patient: AnimalPatient;
  recordedDate: string;
  weightKg: number;
  bodyConditionScore?: number;
  notes?: string;
  syncPatientWeight?: boolean;
}

export async function saveAnimalWeightLog(
  shop: Shop,
  operator: ActiveOperator,
  input: AnimalWeightLogInput
): Promise<string> {
  const logId = generateSafeId('wlog');
  const path = `shops/${shop.id}/animalWeightLogs/${logId}`;
  const cleanWeight = Math.min(5000, Math.max(0.05, round2(Number(input.weightKg) || 0)));

  const payload: Record<string, unknown> = {
    shopId: shop.id,
    ownerId: shop.ownerId,
    memberUids: shop.memberUids,
    patientId: input.patient.id,
    patientName: input.patient.animalName.trim().slice(0, 100),
    species: input.patient.species.trim().slice(0, 60),
    recordedDate: (input.recordedDate || todayISO()).trim().slice(0, 20),
    weightKg: cleanWeight,
    notes: (input.notes || '').trim().slice(0, 240),
    recordedBy: operator.id.slice(0, 128),
    recordedByName: operator.name.slice(0, 100),
    createdAt: serverTimestamp(),
  };

  if (
    typeof input.bodyConditionScore === 'number' &&
    Number.isFinite(input.bodyConditionScore) &&
    input.bodyConditionScore >= 1 &&
    input.bodyConditionScore <= 9
  ) {
    payload.bodyConditionScore = round2(input.bodyConditionScore);
  }

  try {
    await setDoc(doc(db, 'shops', shop.id, 'animalWeightLogs', logId), payload);

    // Optionally sync the patient EMR's current weightKg when this is the latest measurement
    if (input.syncPatientWeight !== false) {
      try {
        await updateDoc(doc(db, 'shops', shop.id, 'animalPatients', input.patient.id), {
          weightKg: cleanWeight,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-fatal if patient profile update is skipped; the weight log is persisted
      }
    }

    await logAuditAction({
      shop,
      operator,
      action: 'LOG_ANIMAL_WEIGHT',
      module: 'vet_clinic',
      entityId: logId,
      summary: `Logged weight ${cleanWeight} kg for ${input.patient.animalName} (${input.patient.species}) on ${payload.recordedDate}`,
    });

    return logId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteAnimalWeightLog(
  shop: Shop,
  operator: ActiveOperator,
  log: AnimalWeightLog
): Promise<void> {
  const path = `shops/${shop.id}/animalWeightLogs/${log.id}`;
  try {
    await deleteDoc(doc(db, 'shops', shop.id, 'animalWeightLogs', log.id));
    await logAuditAction({
      shop,
      operator,
      action: 'DELETE_ANIMAL_WEIGHT',
      module: 'vet_clinic',
      entityId: log.id,
      summary: `Deleted weight log (${log.weightKg} kg on ${log.recordedDate}) for ${log.patientName}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =========================================================================
// 6. Pet Medical History Invoice Links (Consultation Notes / Vaccination Records)
// =========================================================================
export interface PetMedicalLinkInput {
  id?: string;
  customerId: string;
  patientId?: string;
  petKey: string;
  petName: string;
  species: string;
  sale: SalesInvoice;
  linkType: PetMedicalLinkType;
  clinicalTitle: string;
  clinicalNotes: string;
  doctorName: string;
  nextDueDate?: string;
}

export async function savePetMedicalLink(
  shop: Shop,
  operator: ActiveOperator,
  input: PetMedicalLinkInput
): Promise<string> {
  const isNew = !input.id;
  const linkId = input.id || generateSafeId('pml');
  const path = `shops/${shop.id}/petMedicalLinks/${linkId}`;

  const cleanTitle =
    input.clinicalTitle.trim().slice(0, 120) ||
    (input.linkType === 'vaccination_record'
      ? `Vaccination Record (${input.sale.invoiceNumber})`
      : `Consultation Note (${input.sale.invoiceNumber})`);
  const cleanNotes = (input.clinicalNotes || '').trim().slice(0, 600);
  const cleanDoctor = (input.doctorName || '').trim().slice(0, 100);
  const cleanNextDue =
    input.linkType === 'vaccination_record'
      ? (input.nextDueDate || '').trim().slice(0, 20)
      : '';

  const itemsSummary = input.sale.items
    .map((it) => `${it.productName} x${it.qty}`)
    .join(', ')
    .slice(0, 300);

  const safePetKey =
    (input.petKey || `pet_${input.customerId}_primary`)
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 128) || 'pet_primary';

  try {
    if (isNew) {
      const linkedByUid = (auth.currentUser?.uid || shop.ownerId).slice(0, 128);
      const payload: Record<string, unknown> = {
        shopId: shop.id,
        ownerId: shop.ownerId,
        memberUids: shop.memberUids,
        customerId: input.customerId.trim().slice(0, 128),
        petKey: safePetKey,
        petName: (input.petName || 'Pet').trim().slice(0, 100),
        species: (input.species || '').trim().slice(0, 60),
        saleId: input.sale.id.trim().slice(0, 128),
        invoiceNumber: input.sale.invoiceNumber.trim().slice(0, 60),
        invoiceDate: (input.sale.invoiceDate || todayISO()).trim().slice(0, 40),
        invoiceTotal: Math.min(100000000, Math.max(0, round2(Number(input.sale.grandTotal) || 0))),
        invoiceItemsSummary: itemsSummary,
        linkType: input.linkType,
        clinicalTitle: cleanTitle,
        clinicalNotes: cleanNotes,
        doctorName: cleanDoctor,
        nextDueDate: cleanNextDue,
        linkedBy: linkedByUid,
        linkedByName: operator.name.trim().slice(0, 100) || 'Staff',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (input.patientId && input.patientId.trim()) {
        payload.patientId = input.patientId.trim().slice(0, 128);
      }

      await setDoc(doc(db, 'shops', shop.id, 'petMedicalLinks', linkId), payload);
      await logAuditAction({
        shop,
        operator,
        action: 'LINK_INVOICE_MEDICAL_HISTORY',
        module: 'customers',
        entityId: linkId,
        summary: `Linked invoice ${input.sale.invoiceNumber} to ${payload.petName} as ${
          input.linkType === 'vaccination_record' ? 'Vaccination Record' : 'Consultation Note'
        }`,
      });
    } else {
      await updateDoc(doc(db, 'shops', shop.id, 'petMedicalLinks', linkId), {
        linkType: input.linkType,
        clinicalTitle: cleanTitle,
        clinicalNotes: cleanNotes,
        doctorName: cleanDoctor,
        nextDueDate: cleanNextDue,
        updatedAt: serverTimestamp(),
      });
      await logAuditAction({
        shop,
        operator,
        action: 'UPDATE_MEDICAL_HISTORY_LINK',
        module: 'customers',
        entityId: linkId,
        summary: `Updated linked invoice ${input.sale.invoiceNumber} for ${input.petName}`,
      });
    }
    return linkId;
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deletePetMedicalLink(
  shop: Shop,
  operator: ActiveOperator,
  link: PetMedicalLink
): Promise<void> {
  const path = `shops/${shop.id}/petMedicalLinks/${link.id}`;
  try {
    await deleteDoc(doc(db, 'shops', shop.id, 'petMedicalLinks', link.id));
    await logAuditAction({
      shop,
      operator,
      action: 'UNLINK_INVOICE_MEDICAL_HISTORY',
      module: 'customers',
      entityId: link.id,
      summary: `Unlinked invoice ${link.invoiceNumber} from ${link.petName}'s medical history`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =========================================================================
// 7. Digital Veterinary Prescriptions (Rx)
// =========================================================================
export interface VetPrescriptionInput {
  id?: string;
  prescriptionDate: string;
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
}

function sanitizeRxItems(items: VetPrescriptionItem[]): VetPrescriptionItem[] {
  return items
    .map((it) => ({
      medicineName: (it.medicineName || '').trim().slice(0, 140),
      genericOrBrand: (it.genericOrBrand || '').trim().slice(0, 120),
      dosage: (it.dosage || '').trim().slice(0, 100),
      route: (it.route || '').trim().slice(0, 60),
      frequency: (it.frequency || '').trim().slice(0, 60),
      duration: (it.duration || '').trim().slice(0, 50),
      instructions: (it.instructions || '').trim().slice(0, 220),
      withdrawalNote: (it.withdrawalNote || '').trim().slice(0, 80),
    }))
    .filter((it) => it.medicineName.length > 0)
    .slice(0, 25);
}

export async function saveVetPrescription(
  shop: Shop,
  operator: ActiveOperator,
  input: VetPrescriptionInput
): Promise<{ id: string; rxCode: string }> {
  const isNew = !input.id;
  const prescriptionId = input.id || generateSafeId('rx');
  const path = `shops/${shop.id}/vetPrescriptions/${prescriptionId}`;

  const cleanItems = sanitizeRxItems(input.items);
  if (cleanItems.length === 0) {
    throw new Error('Add at least one medicine line to save the prescription.');
  }

  const cleanPatientName = (input.patientName || '').trim().slice(0, 100);
  const cleanOwnerName = (input.ownerName || '').trim().slice(0, 120);
  const cleanDoctorName = (
    (input.doctorName || '').trim() ||
    (shop.ownerName ? `Dr. ${shop.ownerName}` : 'Dr. Veterinary Officer')
  ).slice(0, 100);

  if (!cleanPatientName) {
    throw new Error('Patient / animal name is required.');
  }
  if (!cleanOwnerName) {
    throw new Error('Owner / farmer name is required.');
  }

  const cleanDate =
    (input.prescriptionDate || '').trim().length >= 8
      ? input.prescriptionDate.trim().slice(0, 20)
      : todayISO();

  const editableFields: Record<string, unknown> = {
    prescriptionDate: cleanDate,
    status:
      input.status === 'dispensed' || input.status === 'cancelled'
        ? input.status
        : 'active',
    patientName: cleanPatientName,
    species: input.species,
    breed: (input.breed || '').trim().slice(0, 80),
    sex: (input.sex || '').trim().slice(0, 40),
    ageText: (input.ageText || '').trim().slice(0, 40),
    weightKg: Math.min(5000, Math.max(0, round2(Number(input.weightKg) || 0))),
    tagOrMicrochip: (input.tagOrMicrochip || '').trim().slice(0, 64),
    ownerName: cleanOwnerName,
    ownerMobile: (input.ownerMobile || '').trim().slice(0, 16),
    villageTown: (input.villageTown || '').trim().slice(0, 120),
    doctorName: cleanDoctorName,
    doctorQualification: (input.doctorQualification || '').trim().slice(0, 120),
    doctorRegNo: (input.doctorRegNo || '').trim().slice(0, 60),
    temperature: (input.temperature || '').trim().slice(0, 40),
    pulseResp: (input.pulseResp || '').trim().slice(0, 80),
    symptoms: (input.symptoms || '').trim().slice(0, 600),
    diagnosis: (input.diagnosis || '').trim().slice(0, 600),
    items: cleanItems,
    advice: (input.advice || '').trim().slice(0, 800),
    followUpDate: (input.followUpDate || '').trim().slice(0, 20),
    templateName: (input.templateName || '').trim().slice(0, 120),
    updatedAt: serverTimestamp(),
  };

  if (input.patientId && input.patientId.trim()) {
    editableFields.patientId = input.patientId.trim().slice(0, 128);
  }
  if (input.customerId && input.customerId.trim()) {
    editableFields.customerId = input.customerId.trim().slice(0, 128);
  }
  if (input.consultationId && input.consultationId.trim()) {
    editableFields.consultationId = input.consultationId.trim().slice(0, 128);
  }

  const filteredMembers = Array.isArray(shop.memberUids)
    ? shop.memberUids.filter((u): u is string => typeof u === 'string' && u.length > 0).slice(0, 25)
    : [];
  const cleanMemberUids = filteredMembers.length > 0 ? filteredMembers : [shop.ownerId];

  const rxCode = generateClinicCode('RX');

  try {
    if (isNew) {
      await setDoc(doc(db, 'shops', shop.id, 'vetPrescriptions', prescriptionId), {
        shopId: shop.id,
        ownerId: shop.ownerId,
        memberUids: cleanMemberUids,
        rxCode,
        ...editableFields,
        createdBy: (operator.id || shop.ownerId).slice(0, 128),
        createdByName: (operator.name || shop.ownerName || 'Doctor').slice(0, 100),
        createdAt: serverTimestamp(),
      });
      await logAuditAction({
        shop,
        operator,
        action: 'CREATE_VET_PRESCRIPTION',
        module: 'vet_clinic',
        entityId: prescriptionId,
        summary: `Generated Rx ${rxCode} for ${cleanPatientName} (${input.species}) — Owner: ${cleanOwnerName} (${cleanItems.length} ${cleanItems.length === 1 ? 'medicine' : 'medicines'})`,
      });
    } else {
      await updateDoc(doc(db, 'shops', shop.id, 'vetPrescriptions', prescriptionId), editableFields);
      await logAuditAction({
        shop,
        operator,
        action: 'UPDATE_VET_PRESCRIPTION',
        module: 'vet_clinic',
        entityId: prescriptionId,
        summary: `Updated digital Rx for ${cleanPatientName} (${input.species}) — ${cleanItems.length} ${cleanItems.length === 1 ? 'medicine' : 'medicines'}`,
      });
    }
    return { id: prescriptionId, rxCode };
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function updateVetPrescriptionStatus(
  shop: Shop,
  operator: ActiveOperator,
  rx: VetPrescription,
  status: VetPrescriptionStatus
): Promise<void> {
  const path = `shops/${shop.id}/vetPrescriptions/${rx.id}`;
  try {
    await updateDoc(doc(db, 'shops', shop.id, 'vetPrescriptions', rx.id), {
      status,
      updatedAt: serverTimestamp(),
    });
    await logAuditAction({
      shop,
      operator,
      action: 'UPDATE_VET_PRESCRIPTION_STATUS',
      module: 'vet_clinic',
      entityId: rx.id,
      summary: `Marked Rx ${rx.rxCode} (${rx.patientName}) as ${status}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteVetPrescription(
  shop: Shop,
  operator: ActiveOperator,
  rx: VetPrescription
): Promise<void> {
  const path = `shops/${shop.id}/vetPrescriptions/${rx.id}`;
  try {
    await deleteDoc(doc(db, 'shops', shop.id, 'vetPrescriptions', rx.id));
    await logAuditAction({
      shop,
      operator,
      action: 'DELETE_VET_PRESCRIPTION',
      module: 'vet_clinic',
      entityId: rx.id,
      summary: `Deleted digital prescription ${rx.rxCode} (${rx.patientName})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}


