import { doc, serverTimestamp } from 'firebase/firestore';
import {
  isDemoShop,
  sandboxSetDoc as setDoc,
  sandboxUpdateDoc as updateDoc,
} from './demoSandbox';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  ActiveOperator,
  ClinicVaccination,
  Customer,
  ReminderChannel,
  ReminderDeliveryStatus,
  Shop,
  VaccinationReminderLog,
  VaccinationReminderSettings,
} from '../types';
import { generateSafeId, todayISO } from '../utils/calculations';
import { logAuditAction } from './shopService';

export interface NotificationGatewayStatus {
  emailConfigured: boolean;
  emailProvider: string | null;
  smsConfigured: boolean;
  smsProvider: string | null;
}

export interface DueVaccinationQueueItem {
  vaccination: ClinicVaccination;
  matchedCustomer: Customer | null;
  customerEmail: string;
  customerMobile: string;
  daysUntilDue: number;
  isOverdue: boolean;
  emailRecentlySent: boolean;
  smsRecentlySent: boolean;
  lastEmailLog: VaccinationReminderLog | null;
  lastSmsLog: VaccinationReminderLog | null;
}

export interface ReminderSettingsDraft {
  autoEnabled: boolean;
  enableEmail: boolean;
  enableSms: boolean;
  leadDays: number;
  includeOverdue: boolean;
  cooldownDays: number;
  customFooter: string;
}

export const DEFAULT_REMINDER_SETTINGS: ReminderSettingsDraft = {
  autoEnabled: false,
  enableEmail: true,
  enableSms: true,
  leadDays: 7,
  includeOverdue: true,
  cooldownDays: 3,
  customFooter: '',
};

export function normalizeDigits10(raw?: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

function diffDaysISO(fromIso: string, toIso: string): number {
  const a = new Date(`${fromIso}T00:00:00`);
  const b = new Date(`${toIso}T00:00:00`);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 9999;
  return Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
}

export function matchCustomerForVaccination(
  vaccination: ClinicVaccination,
  customers: Customer[]
): Customer | null {
  if (vaccination.customerId) {
    const byId = customers.find((c) => c.id === vaccination.customerId);
    if (byId) return byId;
  }
  const vacDigits = normalizeDigits10(vaccination.ownerMobile);
  if (vacDigits.length === 10) {
    const byMobile = customers.find((c) => normalizeDigits10(c.mobile) === vacDigits);
    if (byMobile) return byMobile;
  }
  return null;
}

export function computeDueVaccinationQueue(params: {
  vaccinations: ClinicVaccination[];
  customers: Customer[];
  logs: VaccinationReminderLog[];
  settings: ReminderSettingsDraft;
  today?: string;
}): DueVaccinationQueueItem[] {
  const today = params.today || todayISO();
  const nowMs = Date.now();
  const cooldownMs = Math.max(1, params.settings.cooldownDays) * 24 * 60 * 60 * 1000;

  const items: DueVaccinationQueueItem[] = [];

  for (const vac of params.vaccinations) {
    if (!vac.nextDueDate || vac.nextDueDate.length < 8) continue;
    const daysUntilDue = diffDaysISO(today, vac.nextDueDate);
    const isOverdue = daysUntilDue < 0;

    if (isOverdue && !params.settings.includeOverdue) continue;
    if (!isOverdue && daysUntilDue > params.settings.leadDays) continue;

    const matchedCustomer = matchCustomerForVaccination(vac, params.customers);
    const customerEmail = (matchedCustomer?.email || '').trim().toLowerCase();
    const customerMobile = (matchedCustomer?.mobile || vac.ownerMobile || '').trim();

    const vacLogs = params.logs.filter((l) => l.vaccinationId === vac.id);
    const emailLogs = vacLogs.filter((l) => l.channel === 'email');
    const smsLogs = vacLogs.filter((l) => l.channel === 'sms');

    const lastEmailLog = emailLogs[0] || null;
    const lastSmsLog = smsLogs[0] || null;

    const emailRecentlySent = emailLogs.some(
      (l) =>
        l.status === 'sent' &&
        l.dueDate === vac.nextDueDate &&
        nowMs - (l.createdAt?.toMillis() || 0) < cooldownMs
    );
    const smsRecentlySent = smsLogs.some(
      (l) =>
        l.status === 'sent' &&
        l.dueDate === vac.nextDueDate &&
        nowMs - (l.createdAt?.toMillis() || 0) < cooldownMs
    );

    items.push({
      vaccination: vac,
      matchedCustomer,
      customerEmail,
      customerMobile,
      daysUntilDue,
      isOverdue,
      emailRecentlySent,
      smsRecentlySent,
      lastEmailLog,
      lastSmsLog,
    });
  }

  items.sort((a, b) => a.daysUntilDue - b.daysUntilDue);
  return items;
}

export async function fetchNotificationGatewayStatus(
  shop?: Pick<Shop, 'id'> | null
): Promise<NotificationGatewayStatus> {
  if (isDemoShop(shop)) {
    return {
      emailConfigured: true,
      emailProvider: 'Demo Sandbox',
      smsConfigured: true,
      smsProvider: 'Demo Sandbox',
    };
  }

  const user = auth.currentUser;
  if (!user) {
    return {
      emailConfigured: false,
      emailProvider: null,
      smsConfigured: false,
      smsProvider: null,
    };
  }

  const token = await user.getIdToken();
  const resp = await fetch('/api/notifications/status', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (!resp.ok) {
    throw new Error('Could not check notification gateway status.');
  }
  const data = (await resp.json()) as NotificationGatewayStatus;
  return {
    emailConfigured: Boolean(data.emailConfigured),
    emailProvider: data.emailProvider || null,
    smsConfigured: Boolean(data.smsConfigured),
    smsProvider: data.smsProvider || null,
  };
}

export async function saveVaccinationReminderSettings(
  shop: Shop,
  operator: ActiveOperator,
  existing: VaccinationReminderSettings | null,
  draft: ReminderSettingsDraft
): Promise<void> {
  const settingId = existing?.id || 'default';
  const path = `shops/${shop.id}/vaccinationReminderSettings/${settingId}`;
  const actorUid = auth.currentUser?.uid || operator.id;
  const leadDays = Math.min(60, Math.max(1, Math.round(Number(draft.leadDays) || 7)));
  const cooldownDays = Math.min(30, Math.max(1, Math.round(Number(draft.cooldownDays) || 3)));
  const cleanFooter = (draft.customFooter || '').trim().slice(0, 240);

  try {
    if (existing) {
      await updateDoc(doc(db, 'shops', shop.id, 'vaccinationReminderSettings', settingId), {
        autoEnabled: Boolean(draft.autoEnabled),
        enableEmail: Boolean(draft.enableEmail),
        enableSms: Boolean(draft.enableSms),
        leadDays,
        includeOverdue: Boolean(draft.includeOverdue),
        cooldownDays,
        customFooter: cleanFooter,
        memberUids: shop.memberUids,
        updatedBy: actorUid,
        updatedByName: operator.name.slice(0, 100),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'shops', shop.id, 'vaccinationReminderSettings', settingId), {
        shopId: shop.id,
        ownerId: shop.ownerId,
        memberUids: shop.memberUids,
        autoEnabled: Boolean(draft.autoEnabled),
        enableEmail: Boolean(draft.enableEmail),
        enableSms: Boolean(draft.enableSms),
        leadDays,
        includeOverdue: Boolean(draft.includeOverdue),
        cooldownDays,
        customFooter: cleanFooter,
        updatedBy: actorUid,
        updatedByName: operator.name.slice(0, 100),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await logAuditAction({
      shop,
      operator,
      action: 'UPDATE_VACCINATION_REMINDER_SETTINGS',
      module: 'Vaccinations',
      entityId: settingId,
      summary: `Updated automated vaccination reminders (auto=${draft.autoEnabled}, email=${draft.enableEmail}, sms=${draft.enableSms}, lead=${leadDays}d)`,
    });
  } catch (error) {
    handleFirestoreError(error, existing ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export interface DispatchReminderTarget {
  vaccination: ClinicVaccination;
  customerId?: string;
  channel: ReminderChannel;
  recipient: string;
  daysUntilDue: number;
}

export interface DispatchReminderResultItem {
  vaccinationId: string;
  channel: ReminderChannel;
  recipient: string;
  status: ReminderDeliveryStatus;
  provider: string;
  providerMessageId?: string;
  errorMessage?: string;
}

export async function dispatchVaccinationReminders(params: {
  shop: Shop;
  operator: ActiveOperator;
  targets: DispatchReminderTarget[];
  triggerMode: 'auto' | 'manual';
  customFooter?: string;
}): Promise<{ results: DispatchReminderResultItem[]; sentCount: number; failedCount: number; unconfiguredCount: number }> {
  const { shop, operator, targets, triggerMode, customFooter } = params;
  if (targets.length === 0) {
    return { results: [], sentCount: 0, failedCount: 0, unconfiguredCount: 0 };
  }

  const batch = targets.slice(0, 25);
  let results: DispatchReminderResultItem[] = [];

  if (isDemoShop(shop)) {
    results = batch.map((t) => ({
      vaccinationId: t.vaccination.id,
      channel: t.channel,
      recipient: t.recipient,
      status: 'sent',
      provider: 'Demo Sandbox',
      providerMessageId: `demo_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    }));
  } else {
    const user = auth.currentUser;
    if (!user) {
      throw new Error('Please sign in to send automated vaccination reminders.');
    }
    const token = await user.getIdToken();
    const resp = await fetch('/api/notifications/vaccination-reminders/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        shopName: shop.shopName,
        shopMobile: shop.mobile,
        customFooter: (customFooter || '').trim().slice(0, 240),
        items: batch.map((t) => ({
          vaccinationId: t.vaccination.id,
          channel: t.channel,
          recipient: t.recipient,
          ownerName: t.vaccination.ownerName,
          patientName: t.vaccination.patientName,
          species: t.vaccination.species,
          vaccineName: t.vaccination.vaccineName,
          recordType: t.vaccination.recordType,
          dueDate: t.vaccination.nextDueDate,
          daysUntilDue: t.daysUntilDue,
        })),
      }),
    });

    const json = (await resp.json().catch(() => ({}))) as {
      error?: string;
      results?: DispatchReminderResultItem[];
    };
    if (!resp.ok || !Array.isArray(json.results)) {
      throw new Error(json.error || 'Failed to dispatch vaccination reminders.');
    }
    results = json.results;
  }

  // Persist immutable delivery audit log entries to Firestore
  const actorUid = auth.currentUser?.uid || operator.id;
  for (let i = 0; i < results.length; i++) {
    const resItem = results[i];
    const sourceTarget = batch[i];
    if (!sourceTarget) continue;

    const logId = generateSafeId('vrem');
    const path = `shops/${shop.id}/vaccinationReminderLogs/${logId}`;
    try {
      const payload: Record<string, unknown> = {
        shopId: shop.id,
        ownerId: shop.ownerId,
        memberUids: shop.memberUids,
        vaccinationId: sourceTarget.vaccination.id,
        patientName: sourceTarget.vaccination.patientName.trim().slice(0, 120) || 'Pet',
        species: (sourceTarget.vaccination.species || '').trim().slice(0, 60),
        ownerName: sourceTarget.vaccination.ownerName.trim().slice(0, 120) || 'Owner',
        vaccineName: sourceTarget.vaccination.vaccineName.trim().slice(0, 160) || 'Vaccination',
        dueDate: sourceTarget.vaccination.nextDueDate.trim().slice(0, 20),
        channel: resItem.channel,
        recipient: resItem.recipient.trim().slice(0, 160),
        status: resItem.status,
        provider: (resItem.provider || 'gateway').trim().slice(0, 60),
        providerMessageId: (resItem.providerMessageId || '').trim().slice(0, 200),
        errorMessage: (resItem.errorMessage || '').trim().slice(0, 400),
        triggerMode,
        sentBy: actorUid,
        sentByName: operator.name.trim().slice(0, 100) || 'Clinic Staff',
        createdAt: serverTimestamp(),
      };
      if (sourceTarget.customerId) {
        payload.customerId = sourceTarget.customerId;
      }
      await setDoc(doc(db, 'shops', shop.id, 'vaccinationReminderLogs', logId), payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  const sentCount = results.filter((r) => r.status === 'sent').length;
  const failedCount = results.filter((r) => r.status === 'failed').length;
  const unconfiguredCount = results.filter((r) => r.status === 'not_configured').length;

  return { results, sentCount, failedCount, unconfiguredCount };
}
