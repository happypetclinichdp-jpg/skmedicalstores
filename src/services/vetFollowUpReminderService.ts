import {
  clearWorkspaceAccessToken,
  getWorkspaceAccessToken,
  subscribeWorkspaceAccessToken,
} from '../firebase';

export type FollowUpReminderMode = 'google_calendar' | 'internal_alert';

export interface FollowUpReminderPrefs {
  autoScheduleEnabled: boolean;
  mode: FollowUpReminderMode;
  defaultReminderTime: string; // HH:MM (24h)
}

export interface FollowUpReminderPayload {
  consultationId: string;
  consultationCode?: string;
  customerName: string;
  customerMobile?: string;
  villageTown?: string;
  animalCategory: string;
  animalDetails?: string;
  doctorName?: string;
  diagnosis?: string;
  treatmentPlan?: string;
  followUpDate: string; // YYYY-MM-DD
  reminderTime?: string; // HH:MM
  shopName?: string;
}

export interface ScheduledCalendarRecord {
  consultationId: string;
  followUpDate: string;
  reminderTime: string;
  eventId?: string;
  htmlLink?: string;
  scheduledAt: number;
}

export interface InternalFollowUpAlert {
  id: string;
  consultationId: string;
  consultationCode?: string;
  customerName: string;
  customerMobile?: string;
  animalCategory: string;
  animalDetails?: string;
  doctorName?: string;
  diagnosis?: string;
  treatmentPlan?: string;
  followUpDate: string; // YYYY-MM-DD
  reminderTime: string; // HH:MM
  status: 'active' | 'done' | 'dismissed';
  createdAt: number;
  updatedAt: number;
}

export interface VetFollowUpRemindersSnapshot {
  shopId: string | null;
  prefs: FollowUpReminderPrefs;
  isGoogleConnected: boolean;
  calendarRecords: Record<string, ScheduledCalendarRecord>;
  internalAlerts: InternalFollowUpAlert[];
}

const PREFS_KEY_PREFIX = 'sk_vet_followup_prefs_v1_';
const CAL_RECORDS_KEY_PREFIX = 'sk_vet_followup_cal_v1_';
const ALERTS_KEY_PREFIX = 'sk_vet_followup_alerts_v1_';

const DEFAULT_PREFS: FollowUpReminderPrefs = {
  autoScheduleEnabled: false,
  mode: 'internal_alert',
  defaultReminderTime: '10:00',
};

let activeShopId: string | null = null;
let currentPrefs: FollowUpReminderPrefs = { ...DEFAULT_PREFS };
let calendarRecords: Record<string, ScheduledCalendarRecord> = {};
let internalAlerts: InternalFollowUpAlert[] = [];
let globalBound = false;

type SnapshotListener = (snap: VetFollowUpRemindersSnapshot) => void;
const listeners = new Set<SnapshotListener>();

function readPrefs(shopId: string): FollowUpReminderPrefs {
  try {
    const raw = localStorage.getItem(`${PREFS_KEY_PREFIX}${shopId}`);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<FollowUpReminderPrefs>;
    return {
      autoScheduleEnabled: Boolean(parsed.autoScheduleEnabled),
      mode: parsed.mode === 'google_calendar' ? 'google_calendar' : 'internal_alert',
      defaultReminderTime:
        typeof parsed.defaultReminderTime === 'string' && /^\d{2}:\d{2}$/.test(parsed.defaultReminderTime)
          ? parsed.defaultReminderTime
          : '10:00',
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function writePrefs(shopId: string, prefs: FollowUpReminderPrefs): void {
  try {
    localStorage.setItem(`${PREFS_KEY_PREFIX}${shopId}`, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

function readCalendarRecords(shopId: string): Record<string, ScheduledCalendarRecord> {
  try {
    const raw = localStorage.getItem(`${CAL_RECORDS_KEY_PREFIX}${shopId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, ScheduledCalendarRecord>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeCalendarRecords(
  shopId: string,
  map: Record<string, ScheduledCalendarRecord>
): void {
  try {
    const entries = Object.entries(map);
    const trimmed =
      entries.length > 400
        ? Object.fromEntries(
            entries.sort((a, b) => b[1].scheduledAt - a[1].scheduledAt).slice(0, 400)
          )
        : map;
    localStorage.setItem(`${CAL_RECORDS_KEY_PREFIX}${shopId}`, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

function readInternalAlerts(shopId: string): InternalFollowUpAlert[] {
  try {
    const raw = localStorage.getItem(`${ALERTS_KEY_PREFIX}${shopId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as InternalFollowUpAlert[]) : [];
  } catch {
    return [];
  }
}

function writeInternalAlerts(shopId: string, list: InternalFollowUpAlert[]): void {
  try {
    const trimmed = list.slice(0, 300);
    localStorage.setItem(`${ALERTS_KEY_PREFIX}${shopId}`, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

function ensureGlobalBinding(): void {
  if (globalBound) return;
  globalBound = true;
  subscribeWorkspaceAccessToken(() => {
    emitSnapshot();
  });
}

export function getVetFollowUpSnapshot(): VetFollowUpRemindersSnapshot {
  return {
    shopId: activeShopId,
    prefs: { ...currentPrefs },
    isGoogleConnected: Boolean(getWorkspaceAccessToken()),
    calendarRecords: { ...calendarRecords },
    internalAlerts: [...internalAlerts],
  };
}

function emitSnapshot(): void {
  const snap = getVetFollowUpSnapshot();
  listeners.forEach((l) => l(snap));
}

export function initVetFollowUpRemindersForShop(shopId: string | null): void {
  ensureGlobalBinding();
  if (activeShopId === shopId) return;
  activeShopId = shopId;

  if (!shopId) {
    currentPrefs = { ...DEFAULT_PREFS };
    calendarRecords = {};
    internalAlerts = [];
    emitSnapshot();
    return;
  }

  currentPrefs = readPrefs(shopId);
  calendarRecords = readCalendarRecords(shopId);
  internalAlerts = readInternalAlerts(shopId);
  emitSnapshot();
}

export function subscribeVetFollowUpReminders(listener: SnapshotListener): () => void {
  ensureGlobalBinding();
  listeners.add(listener);
  listener(getVetFollowUpSnapshot());
  return () => {
    listeners.delete(listener);
  };
}

export function updateVetFollowUpPrefs(
  shopId: string,
  patch: Partial<FollowUpReminderPrefs>
): FollowUpReminderPrefs {
  ensureGlobalBinding();
  if (activeShopId !== shopId) {
    initVetFollowUpRemindersForShop(shopId);
  }
  currentPrefs = {
    ...currentPrefs,
    ...patch,
  };
  writePrefs(shopId, currentPrefs);
  emitSnapshot();
  return currentPrefs;
}

export function upsertInternalFollowUpAlert(
  shopId: string,
  payload: FollowUpReminderPayload
): InternalFollowUpAlert {
  ensureGlobalBinding();
  if (activeShopId !== shopId) {
    initVetFollowUpRemindersForShop(shopId);
  }
  const now = Date.now();
  const time = payload.reminderTime || currentPrefs.defaultReminderTime || '10:00';
  const existingIdx = internalAlerts.findIndex(
    (a) => a.consultationId === payload.consultationId
  );

  const alert: InternalFollowUpAlert = {
    id: existingIdx >= 0 ? internalAlerts[existingIdx].id : `alert_${payload.consultationId}`,
    consultationId: payload.consultationId,
    consultationCode: payload.consultationCode,
    customerName: payload.customerName.trim(),
    customerMobile: payload.customerMobile?.trim() || '',
    animalCategory: payload.animalCategory,
    animalDetails: payload.animalDetails?.trim() || '',
    doctorName: payload.doctorName?.trim() || '',
    diagnosis: payload.diagnosis?.trim() || '',
    treatmentPlan: payload.treatmentPlan?.trim() || '',
    followUpDate: payload.followUpDate,
    reminderTime: time,
    status: 'active',
    createdAt: existingIdx >= 0 ? internalAlerts[existingIdx].createdAt : now,
    updatedAt: now,
  };

  if (existingIdx >= 0) {
    const next = [...internalAlerts];
    next[existingIdx] = alert;
    internalAlerts = next;
  } else {
    internalAlerts = [alert, ...internalAlerts];
  }
  internalAlerts.sort((a, b) => a.followUpDate.localeCompare(b.followUpDate));
  writeInternalAlerts(shopId, internalAlerts);
  emitSnapshot();
  return alert;
}

export function updateInternalAlertStatus(
  shopId: string,
  alertId: string,
  status: 'active' | 'done' | 'dismissed'
): void {
  if (activeShopId !== shopId) {
    initVetFollowUpRemindersForShop(shopId);
  }
  const now = Date.now();
  internalAlerts = internalAlerts.map((a) =>
    a.id === alertId ? { ...a, status, updatedAt: now } : a
  );
  writeInternalAlerts(shopId, internalAlerts);
  emitSnapshot();
}

export function deleteInternalAlertForConsultation(
  shopId: string,
  consultationId: string
): void {
  if (activeShopId !== shopId) return;
  const filtered = internalAlerts.filter((a) => a.consultationId !== consultationId);
  if (filtered.length !== internalAlerts.length) {
    internalAlerts = filtered;
    writeInternalAlerts(shopId, internalAlerts);
    emitSnapshot();
  }
}

function buildLocalDateTimeIso(dateYmd: string, timeHm: string, addMinutes = 0): string {
  const [y, m, d] = dateYmd.split('-').map(Number);
  const [hh, mm] = timeHm.split(':').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1, hh || 10, (mm || 0) + addMinutes, 0);

  const pad = (n: number) => String(n).padStart(2, '0');
  const tzOffsetMin = -dt.getTimezoneOffset();
  const sign = tzOffsetMin >= 0 ? '+' : '-';
  const absMin = Math.abs(tzOffsetMin);
  const tzH = pad(Math.floor(absMin / 60));
  const tzM = pad(absMin % 60);

  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(
    dt.getHours()
  )}:${pad(dt.getMinutes())}:00${sign}${tzH}:${tzM}`;
}

export async function scheduleFollowUpInGoogleCalendar(
  shopId: string,
  payload: FollowUpReminderPayload
): Promise<{
  ok: boolean;
  alreadyScheduled?: boolean;
  eventId?: string;
  htmlLink?: string;
  needsAuth?: boolean;
  error?: string;
}> {
  ensureGlobalBinding();
  if (activeShopId !== shopId) {
    initVetFollowUpRemindersForShop(shopId);
  }

  if (!payload.followUpDate || !/^\d{4}-\d{2}-\d{2}$/.test(payload.followUpDate)) {
    return { ok: false, error: 'A valid follow-up date is required.' };
  }

  const reminderTime = payload.reminderTime || currentPrefs.defaultReminderTime || '10:00';
  const existing = calendarRecords[payload.consultationId];
  if (
    existing &&
    existing.followUpDate === payload.followUpDate &&
    existing.reminderTime === reminderTime
  ) {
    return {
      ok: true,
      alreadyScheduled: true,
      eventId: existing.eventId,
      htmlLink: existing.htmlLink,
    };
  }

  const accessToken = getWorkspaceAccessToken();
  if (!accessToken) {
    return {
      ok: false,
      needsAuth: true,
      error: 'Google Calendar is not connected in this session.',
    };
  }

  const timeZone =
    typeof Intl !== 'undefined'
      ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata'
      : 'Asia/Kolkata';

  const animalLabel = payload.animalDetails
    ? `${payload.animalCategory} (${payload.animalDetails.slice(0, 60)})`
    : payload.animalCategory;

  const summary = `Vet Follow-Up: ${payload.customerName.trim()} — ${animalLabel}`;
  const locationParts = [payload.villageTown?.trim(), payload.shopName?.trim()].filter(Boolean);
  const descriptionLines = [
    `Clinic: ${payload.shopName || 'SK Vet Clinic & Pharma'}`,
    payload.consultationCode ? `Case Code: ${payload.consultationCode}` : '',
    `Owner: ${payload.customerName.trim()}${
      payload.customerMobile ? ` (${payload.customerMobile.trim()})` : ''
    }`,
    `Patient / Livestock: ${animalLabel}`,
    payload.doctorName ? `Attending Vet: ${payload.doctorName.trim()}` : '',
    payload.diagnosis ? `Diagnosis: ${payload.diagnosis.trim()}` : '',
    payload.treatmentPlan ? `Treatment Plan / Rx:\n${payload.treatmentPlan.trim()}` : '',
  ].filter(Boolean);

  const eventBody = {
    summary: summary.slice(0, 220),
    location: locationParts.join(' · ').slice(0, 200),
    description: descriptionLines.join('\n'),
    start: {
      dateTime: buildLocalDateTimeIso(payload.followUpDate, reminderTime, 0),
      timeZone,
    },
    end: {
      dateTime: buildLocalDateTimeIso(payload.followUpDate, reminderTime, 30),
      timeZone,
    },
    reminders: {
      useDefault: false,
      overrides: [
        { method: 'popup', minutes: 1440 }, // 1 day before
        { method: 'popup', minutes: 60 }, // 1 hour before
      ],
    },
  };

  try {
    const res = await fetch(
      'https://www.googleapis.com/calendar/v3/calendars/primary/events',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(eventBody),
      }
    );

    if (res.status === 401 || res.status === 403) {
      clearWorkspaceAccessToken();
      return {
        ok: false,
        needsAuth: true,
        error:
          res.status === 403
            ? 'Google Calendar permission is required. Please sign in with Google again and grant Calendar access.'
            : 'Your Google session expired. Please sign in with Google again.',
      };
    }

    if (!res.ok) {
      let detail = '';
      try {
        const errJson = (await res.json()) as { error?: { message?: string } };
        detail = errJson.error?.message ? `: ${errJson.error.message}` : '';
      } catch {
        // ignore parse error
      }
      return {
        ok: false,
        error: `Could not create Google Calendar event (${res.status})${detail}`,
      };
    }

    const created = (await res.json()) as { id?: string; htmlLink?: string };
    const record: ScheduledCalendarRecord = {
      consultationId: payload.consultationId,
      followUpDate: payload.followUpDate,
      reminderTime,
      eventId: created.id,
      htmlLink: created.htmlLink,
      scheduledAt: Date.now(),
    };

    calendarRecords = {
      ...calendarRecords,
      [payload.consultationId]: record,
    };
    writeCalendarRecords(shopId, calendarRecords);
    emitSnapshot();

    return {
      ok: true,
      eventId: created.id,
      htmlLink: created.htmlLink,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Network error while scheduling Google Calendar follow-up reminder.',
    };
  }
}
