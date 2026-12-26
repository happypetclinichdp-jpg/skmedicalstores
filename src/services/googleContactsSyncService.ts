import {
  clearWorkspaceAccessToken,
  getWorkspaceAccessToken,
  subscribeWorkspaceAccessToken,
} from '../firebase';
import { Customer } from '../types';

export type CustomerGoogleSyncStatus =
  | 'queued'
  | 'syncing'
  | 'synced'
  | 'already_in_google'
  | 'failed';

export interface SyncableCustomerSnapshot {
  id: string;
  name: string;
  mobile: string;
  villageTown: string;
  address?: string;
  animalCategory: string;
  animalDetails?: string;
  farmerId?: string;
}

export interface CustomerSyncRecord {
  customerId: string;
  customer: SyncableCustomerSnapshot;
  status: CustomerGoogleSyncStatus;
  resourceName?: string;
  syncedAt?: number;
  updatedAt: number;
  attempts: number;
  error?: string;
}

export interface GoogleContactsSyncSnapshot {
  shopId: string | null;
  autoSyncEnabled: boolean;
  isConnected: boolean;
  isProcessing: boolean;
  records: Record<string, CustomerSyncRecord>;
  queuedCount: number;
  syncingCount: number;
  syncedCount: number;
  failedCount: number;
  lastSyncedName: string | null;
  lastSyncedAt: number | null;
  lastAuthError: string | null;
}

const AUTO_SYNC_PREF_PREFIX = 'sk_vet_gcontacts_autosync_v1_';
const SYNC_RECORDS_PREFIX = 'sk_vet_gcontacts_records_v1_';
const PHONE_INDEX_TTL_MS = 3 * 60 * 1000; // 3 minutes
const MAX_AUTO_RETRIES = 2;

export function extractLast10Digits(raw?: string): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function buildCustomerContactPayload(
  customer: SyncableCustomerSnapshot,
  shopName?: string
): Record<string, unknown> {
  const notesParts = [
    `Clinic Customer (${shopName || 'SK Veterinary Clinic'})`,
    customer.animalCategory ? `Animals: ${customer.animalCategory}` : '',
    customer.animalDetails ? `Details: ${customer.animalDetails}` : '',
    customer.farmerId ? `Farmer ID: ${customer.farmerId}` : '',
  ].filter(Boolean);

  const formattedAddr = (customer.address || customer.villageTown || '').trim();
  const body: Record<string, unknown> = {
    names: [{ givenName: customer.name.trim() }],
    phoneNumbers: [{ value: customer.mobile.trim(), type: 'mobile' }],
    organizations: [{ name: customer.animalCategory || 'Veterinary Client' }],
    biographies: [{ value: notesParts.join(' | '), contentType: 'TEXT_PLAIN' }],
  };

  if (formattedAddr || customer.villageTown.trim()) {
    body.addresses = [
      {
        formattedValue: formattedAddr || customer.villageTown.trim(),
        city: customer.villageTown.trim() || undefined,
      },
    ];
  }

  return body;
}

export function toSyncableCustomerSnapshot(
  c: Pick<
    Customer,
    'id' | 'name' | 'mobile' | 'villageTown' | 'address' | 'animalCategory' | 'animalDetails' | 'farmerId'
  >
): SyncableCustomerSnapshot {
  return {
    id: c.id,
    name: c.name.trim(),
    mobile: c.mobile.trim(),
    villageTown: c.villageTown.trim(),
    address: c.address?.trim() || '',
    animalCategory: c.animalCategory.trim(),
    animalDetails: c.animalDetails?.trim() || '',
    farmerId: c.farmerId?.trim() || '',
  };
}

// =========================================================================
// In-Memory Phone Index Cache (deduplication against existing Google Contacts)
// =========================================================================
let cachedPhoneIndex: Set<string> | null = null;
let cachedPhoneIndexToken: string | null = null;
let cachedPhoneIndexFetchedAt = 0;

export function primeGoogleContactPhoneIndex(
  contacts: Array<{ phoneNumbers?: Array<{ value?: string }> }>
): void {
  const token = getWorkspaceAccessToken();
  if (!token) return;
  const set = new Set<string>();
  for (const person of contacts) {
    person.phoneNumbers?.forEach((pn) => {
      const last10 = extractLast10Digits(pn.value);
      if (last10.length >= 10) set.add(last10);
    });
  }
  cachedPhoneIndex = set;
  cachedPhoneIndexToken = token;
  cachedPhoneIndexFetchedAt = Date.now();
}

export function invalidateGoogleContactPhoneIndex(): void {
  cachedPhoneIndex = null;
  cachedPhoneIndexToken = null;
  cachedPhoneIndexFetchedAt = 0;
}

async function getOrFetchGooglePhoneIndex(
  accessToken: string
): Promise<{ phones: Set<string> | null; unauthorizedStatus?: number }> {
  const now = Date.now();
  if (
    cachedPhoneIndex &&
    cachedPhoneIndexToken === accessToken &&
    now - cachedPhoneIndexFetchedAt < PHONE_INDEX_TTL_MS
  ) {
    return { phones: cachedPhoneIndex };
  }

  const phones = new Set<string>();
  let pageToken: string | undefined;
  let pagesFetched = 0;

  while (pagesFetched < 10) {
    const params = new URLSearchParams({
      personFields: 'phoneNumbers',
      pageSize: '200',
    });
    if (pageToken) params.set('pageToken', pageToken);

    const res = await fetch(
      `https://people.googleapis.com/v1/people/me/connections?${params.toString()}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (res.status === 401 || res.status === 403) {
      return { phones: null, unauthorizedStatus: res.status };
    }
    if (!res.ok) {
      throw new Error(`Unable to inspect existing Google Contacts (${res.status}).`);
    }

    const data = (await res.json()) as {
      connections?: Array<{ phoneNumbers?: Array<{ value?: string }> }>;
      nextPageToken?: string;
    };

    if (Array.isArray(data.connections)) {
      for (const p of data.connections) {
        p.phoneNumbers?.forEach((pn) => {
          const last10 = extractLast10Digits(pn.value);
          if (last10.length >= 10) phones.add(last10);
        });
      }
    }

    pageToken = data.nextPageToken;
    pagesFetched += 1;
    if (!pageToken) break;
  }

  cachedPhoneIndex = phones;
  cachedPhoneIndexToken = accessToken;
  cachedPhoneIndexFetchedAt = Date.now();
  return { phones };
}

export async function createGoogleContactFromCustomer(
  accessToken: string,
  customer: SyncableCustomerSnapshot,
  shopName?: string
): Promise<{
  ok: boolean;
  resourceName?: string;
  unauthorizedStatus?: number;
  error?: string;
}> {
  const body = buildCustomerContactPayload(customer, shopName);
  const res = await fetch('https://people.googleapis.com/v1/people:createContact', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (res.status === 401 || res.status === 403) {
    return { ok: false, unauthorizedStatus: res.status };
  }
  if (!res.ok) {
    let detail = '';
    try {
      const errJson = (await res.json()) as { error?: { message?: string } };
      detail = errJson.error?.message ? `: ${errJson.error.message}` : '';
    } catch {
      // ignore body parse failure
    }
    return {
      ok: false,
      error: `Google Contacts API error (${res.status})${detail}`,
    };
  }

  const created = (await res.json()) as { resourceName?: string };
  const last10 = extractLast10Digits(customer.mobile);
  if (last10.length >= 10 && cachedPhoneIndex && cachedPhoneIndexToken === accessToken) {
    cachedPhoneIndex.add(last10);
  }
  return { ok: true, resourceName: created.resourceName };
}

// =========================================================================
// Background Sync Manager State (Non-sensitive metadata only; NO tokens stored)
// =========================================================================
let activeShopId: string | null = null;
let activeShopName: string = 'SK Veterinary Clinic';
let autoSyncEnabled = false;
let records: Record<string, CustomerSyncRecord> = {};
let isProcessing = false;
let lastSyncedName: string | null = null;
let lastSyncedAt: number | null = null;
let lastAuthError: string | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let listenersInitialized = false;

type SnapshotListener = (snapshot: GoogleContactsSyncSnapshot) => void;
const listeners = new Set<SnapshotListener>();

type SyncCompletedListener = (event: {
  customerName: string;
  status: 'synced' | 'already_in_google';
}) => void;
const syncCompletedListeners = new Set<SyncCompletedListener>();

function readAutoSyncPref(shopId: string): boolean {
  try {
    return localStorage.getItem(`${AUTO_SYNC_PREF_PREFIX}${shopId}`) === '1';
  } catch {
    return false;
  }
}

function writeAutoSyncPref(shopId: string, enabled: boolean): void {
  try {
    localStorage.setItem(`${AUTO_SYNC_PREF_PREFIX}${shopId}`, enabled ? '1' : '0');
  } catch {
    // ignore storage quota errors
  }
}

function readRecordsFromStorage(shopId: string): Record<string, CustomerSyncRecord> {
  try {
    const raw = localStorage.getItem(`${SYNC_RECORDS_PREFIX}${shopId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, CustomerSyncRecord>;
    if (!parsed || typeof parsed !== 'object') return {};
    // Reset any stale 'syncing' status left over from an interrupted tab reload back to 'queued'
    const normalized: Record<string, CustomerSyncRecord> = {};
    for (const [id, rec] of Object.entries(parsed)) {
      if (rec && rec.customerId && rec.customer) {
        normalized[id] =
          rec.status === 'syncing'
            ? { ...rec, status: 'queued', updatedAt: Date.now() }
            : rec;
      }
    }
    return normalized;
  } catch {
    return {};
  }
}

function persistRecords(shopId: string, map: Record<string, CustomerSyncRecord>): void {
  try {
    // Keep at most the most recent 500 records to prevent unbounded localStorage growth
    const entries = Object.entries(map);
    const trimmed =
      entries.length > 500
        ? Object.fromEntries(
            entries
              .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
              .slice(0, 500)
          )
        : map;
    localStorage.setItem(`${SYNC_RECORDS_PREFIX}${shopId}`, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

export function getGoogleContactsSyncSnapshot(): GoogleContactsSyncSnapshot {
  let queuedCount = 0;
  let syncingCount = 0;
  let syncedCount = 0;
  let failedCount = 0;

  for (const rec of Object.values(records)) {
    if (rec.status === 'queued') queuedCount += 1;
    else if (rec.status === 'syncing') syncingCount += 1;
    else if (rec.status === 'synced' || rec.status === 'already_in_google') syncedCount += 1;
    else if (rec.status === 'failed') failedCount += 1;
  }

  return {
    shopId: activeShopId,
    autoSyncEnabled,
    isConnected: Boolean(getWorkspaceAccessToken()),
    isProcessing,
    records: { ...records },
    queuedCount,
    syncingCount,
    syncedCount,
    failedCount,
    lastSyncedName,
    lastSyncedAt,
    lastAuthError,
  };
}

function emitSnapshot(): void {
  const snap = getGoogleContactsSyncSnapshot();
  listeners.forEach((listener) => listener(snap));
}

function emitSyncCompleted(customerName: string, status: 'synced' | 'already_in_google'): void {
  syncCompletedListeners.forEach((listener) => listener({ customerName, status }));
}

function ensureGlobalListeners(): void {
  if (listenersInitialized) return;
  listenersInitialized = true;

  subscribeWorkspaceAccessToken((token) => {
    if (!token) {
      invalidateGoogleContactPhoneIndex();
    } else {
      lastAuthError = null;
      // If connected and there are queued items, automatically resume background sync
      if (activeShopId) {
        void processGoogleContactsSyncQueue();
      }
    }
    emitSnapshot();
  });

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => {
      if (activeShopId && getWorkspaceAccessToken()) {
        void processGoogleContactsSyncQueue();
      }
    });
  }
}

export function initGoogleContactsSyncForShop(shopId: string | null, shopName?: string): void {
  ensureGlobalListeners();
  if (shopName) activeShopName = shopName;

  if (activeShopId === shopId) {
    return;
  }

  activeShopId = shopId;
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }

  if (!shopId) {
    autoSyncEnabled = false;
    records = {};
    isProcessing = false;
    lastSyncedName = null;
    lastSyncedAt = null;
    lastAuthError = null;
    emitSnapshot();
    return;
  }

  autoSyncEnabled = readAutoSyncPref(shopId);
  records = readRecordsFromStorage(shopId);
  lastAuthError = null;
  emitSnapshot();

  // Drain any queued new customers if already connected in this session
  if (getWorkspaceAccessToken()) {
    void processGoogleContactsSyncQueue();
  }
}

export function setGoogleContactsAutoSyncEnabled(shopId: string, enabled: boolean): void {
  ensureGlobalListeners();
  if (activeShopId !== shopId) {
    initGoogleContactsSyncForShop(shopId);
  }
  autoSyncEnabled = enabled;
  writeAutoSyncPref(shopId, enabled);
  emitSnapshot();

  if (enabled && getWorkspaceAccessToken()) {
    void processGoogleContactsSyncQueue();
  }
}

export function clearGoogleContactsSyncAuthError(): void {
  if (lastAuthError !== null) {
    lastAuthError = null;
    emitSnapshot();
  }
}

export function markCustomerSyncedWithGoogle(
  shopId: string,
  customer: SyncableCustomerSnapshot,
  resourceName?: string,
  status: 'synced' | 'already_in_google' = 'synced'
): void {
  ensureGlobalListeners();
  if (activeShopId !== shopId) {
    initGoogleContactsSyncForShop(shopId);
  }
  const now = Date.now();
  records = {
    ...records,
    [customer.id]: {
      customerId: customer.id,
      customer,
      status,
      resourceName,
      syncedAt: now,
      updatedAt: now,
      attempts: 1,
    },
  };
  persistRecords(shopId, records);
  emitSnapshot();
}

/**
 * Enqueues a newly created customer for background sync to Google Contacts.
 * - If `force` is false (default), only enqueues when Auto-Sync is enabled for the shop.
 * - If `force` is true (e.g., user checked "Sync to Google Contacts" on the Add Customer modal
 *   or explicitly confirmed a batch sync), enqueues immediately.
 */
export function enqueueCustomerForGoogleContactsSync(
  shopId: string,
  customer: SyncableCustomerSnapshot,
  options?: { shopName?: string; force?: boolean }
): boolean {
  ensureGlobalListeners();
  if (activeShopId !== shopId) {
    initGoogleContactsSyncForShop(shopId, options?.shopName);
  } else if (options?.shopName) {
    activeShopName = options.shopName;
  }

  if (!options?.force && !autoSyncEnabled) {
    return false;
  }

  const last10 = extractLast10Digits(customer.mobile);
  if (last10.length < 10) {
    return false;
  }

  const existing = records[customer.id];
  if (existing && (existing.status === 'synced' || existing.status === 'already_in_google')) {
    return false;
  }

  const now = Date.now();
  records = {
    ...records,
    [customer.id]: {
      customerId: customer.id,
      customer,
      status: 'queued',
      updatedAt: now,
      attempts: existing?.attempts || 0,
    },
  };
  persistRecords(shopId, records);
  emitSnapshot();

  // Trigger background worker asynchronously (never blocks caller UI)
  if (getWorkspaceAccessToken()) {
    void processGoogleContactsSyncQueue();
  }
  return true;
}

export function enqueueCustomersBatchForGoogleContactsSync(
  shopId: string,
  customers: SyncableCustomerSnapshot[],
  shopName?: string
): number {
  ensureGlobalListeners();
  if (activeShopId !== shopId) {
    initGoogleContactsSyncForShop(shopId, shopName);
  } else if (shopName) {
    activeShopName = shopName;
  }

  const now = Date.now();
  let added = 0;
  const next = { ...records };

  for (const customer of customers) {
    const last10 = extractLast10Digits(customer.mobile);
    if (last10.length < 10) continue;
    const existing = next[customer.id];
    if (existing && (existing.status === 'synced' || existing.status === 'already_in_google')) {
      continue;
    }
    next[customer.id] = {
      customerId: customer.id,
      customer,
      status: 'queued',
      updatedAt: now,
      attempts: 0,
    };
    added += 1;
  }

  if (added > 0) {
    records = next;
    persistRecords(shopId, records);
    emitSnapshot();
    if (getWorkspaceAccessToken()) {
      void processGoogleContactsSyncQueue();
    }
  }
  return added;
}

export function retryFailedCustomerGoogleSync(shopId: string, customerId?: string): void {
  ensureGlobalListeners();
  if (activeShopId !== shopId) {
    initGoogleContactsSyncForShop(shopId);
  }

  const now = Date.now();
  let changed = false;
  const next = { ...records };

  for (const [id, rec] of Object.entries(next)) {
    if (customerId && id !== customerId) continue;
    if (rec.status === 'failed') {
      next[id] = {
        ...rec,
        status: 'queued',
        attempts: 0,
        error: undefined,
        updatedAt: now,
      };
      changed = true;
    }
  }

  if (changed) {
    records = next;
    persistRecords(shopId, records);
    emitSnapshot();
    if (getWorkspaceAccessToken()) {
      void processGoogleContactsSyncQueue();
    }
  }
}

export function dismissFailedOrQueuedSyncRecord(shopId: string, customerId: string): void {
  if (activeShopId !== shopId || !records[customerId]) return;
  const next = { ...records };
  delete next[customerId];
  records = next;
  persistRecords(shopId, records);
  emitSnapshot();
}

export async function processGoogleContactsSyncQueue(): Promise<void> {
  if (isProcessing || !activeShopId) return;
  const shopIdAtStart = activeShopId;
  const token = getWorkspaceAccessToken();
  if (!token) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;

  const queuedIds = Object.values(records)
    .filter((r) => r.status === 'queued')
    .sort((a, b) => a.updatedAt - b.updatedAt)
    .map((r) => r.customerId);

  if (queuedIds.length === 0) return;

  isProcessing = true;
  emitSnapshot();

  let needsDelayedRetry = false;
  let maxAttemptsSeen = 0;

  try {
    // 1. Ensure we have an up-to-date phone index to prevent duplicate contacts
    const phoneCheck = await getOrFetchGooglePhoneIndex(token);
    if (phoneCheck.unauthorizedStatus) {
      clearWorkspaceAccessToken();
      lastAuthError =
        phoneCheck.unauthorizedStatus === 403
          ? 'Google Contacts permission is required. Please sign in with Google again.'
          : 'Your Google session expired. Sign in with Google again to sync queued customers.';
      return;
    }

    const phoneSet = phoneCheck.phones || new Set<string>();

    // 2. Process queued items sequentially
    for (const custId of queuedIds) {
      if (activeShopId !== shopIdAtStart) break;
      const liveToken = getWorkspaceAccessToken();
      if (!liveToken) break;
      if (typeof navigator !== 'undefined' && !navigator.onLine) break;

      const rec = records[custId];
      if (!rec || rec.status !== 'queued') continue;

      const last10 = extractLast10Digits(rec.customer.mobile);
      if (last10.length < 10) {
        records = {
          ...records,
          [custId]: {
            ...rec,
            status: 'failed',
            error: 'Valid 10-digit mobile number required.',
            updatedAt: Date.now(),
          },
        };
        persistRecords(shopIdAtStart, records);
        emitSnapshot();
        continue;
      }

      // Deduplicate against existing Google Contacts
      if (phoneSet.has(last10)) {
        const now = Date.now();
        records = {
          ...records,
          [custId]: {
            ...rec,
            status: 'already_in_google',
            syncedAt: now,
            updatedAt: now,
            error: undefined,
          },
        };
        lastSyncedName = rec.customer.name;
        lastSyncedAt = now;
        persistRecords(shopIdAtStart, records);
        emitSnapshot();
        emitSyncCompleted(rec.customer.name, 'already_in_google');
        continue;
      }

      // Mark actively syncing
      records = {
        ...records,
        [custId]: {
          ...rec,
          status: 'syncing',
          attempts: rec.attempts + 1,
          updatedAt: Date.now(),
        },
      };
      emitSnapshot();

      try {
        const result = await createGoogleContactFromCustomer(
          liveToken,
          rec.customer,
          activeShopName
        );

        if (result.unauthorizedStatus) {
          // Put back into queued state so nothing is lost when user reconnects
          records = {
            ...records,
            [custId]: {
              ...records[custId],
              status: 'queued',
              updatedAt: Date.now(),
            },
          };
          persistRecords(shopIdAtStart, records);
          clearWorkspaceAccessToken();
          lastAuthError =
            result.unauthorizedStatus === 403
              ? 'Google Contacts permission is required. Please sign in with Google again.'
              : 'Your Google session expired. Sign in with Google again to sync queued customers.';
          break;
        }

        if (result.ok) {
          phoneSet.add(last10);
          const now = Date.now();
          records = {
            ...records,
            [custId]: {
              ...records[custId],
              status: 'synced',
              resourceName: result.resourceName,
              syncedAt: now,
              updatedAt: now,
              error: undefined,
            },
          };
          lastSyncedName = rec.customer.name;
          lastSyncedAt = now;
          persistRecords(shopIdAtStart, records);
          emitSnapshot();
          emitSyncCompleted(rec.customer.name, 'synced');
        } else {
          const attempts = records[custId].attempts;
          if (attempts <= MAX_AUTO_RETRIES) {
            records = {
              ...records,
              [custId]: {
                ...records[custId],
                status: 'queued',
                error: result.error,
                updatedAt: Date.now(),
              },
            };
            needsDelayedRetry = true;
            maxAttemptsSeen = Math.max(maxAttemptsSeen, attempts);
          } else {
            records = {
              ...records,
              [custId]: {
                ...records[custId],
                status: 'failed',
                error: result.error || 'Failed to add contact to Google Contacts.',
                updatedAt: Date.now(),
              },
            };
          }
          persistRecords(shopIdAtStart, records);
          emitSnapshot();
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Network error during Google Contacts sync.';
        const attempts = records[custId]?.attempts || 1;
        if (attempts <= MAX_AUTO_RETRIES) {
          records = {
            ...records,
            [custId]: {
              ...records[custId],
              status: 'queued',
              error: message,
              updatedAt: Date.now(),
            },
          };
          needsDelayedRetry = true;
          maxAttemptsSeen = Math.max(maxAttemptsSeen, attempts);
        } else {
          records = {
            ...records,
            [custId]: {
              ...records[custId],
              status: 'failed',
              error: message,
              updatedAt: Date.now(),
            },
          };
        }
        persistRecords(shopIdAtStart, records);
        emitSnapshot();
      }
    }
  } catch (err) {
    // Non-fatal network error while loading phone index; schedule one retry
    if (typeof navigator === 'undefined' || navigator.onLine) {
      needsDelayedRetry = true;
      maxAttemptsSeen = Math.max(maxAttemptsSeen, 1);
    }
    console.warn('Google Contacts background sync deferred:', err);
  } finally {
    isProcessing = false;
    emitSnapshot();

    if (needsDelayedRetry && activeShopId === shopIdAtStart && getWorkspaceAccessToken()) {
      const delayMs = maxAttemptsSeen <= 1 ? 2500 : 6500;
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = setTimeout(() => {
        retryTimer = null;
        void processGoogleContactsSyncQueue();
      }, delayMs);
    } else if (
      activeShopId === shopIdAtStart &&
      getWorkspaceAccessToken() &&
      Object.values(records).some((r) => r.status === 'queued')
    ) {
      // Pick up any newly enqueued items added while this pass was running
      void processGoogleContactsSyncQueue();
    }
  }
}

export function subscribeGoogleContactsSync(listener: SnapshotListener): () => void {
  ensureGlobalListeners();
  listeners.add(listener);
  listener(getGoogleContactsSyncSnapshot());
  return () => {
    listeners.delete(listener);
  };
}

export function subscribeGoogleContactsSyncCompleted(
  listener: SyncCompletedListener
): () => void {
  ensureGlobalListeners();
  syncCompletedListeners.add(listener);
  return () => {
    syncCompletedListeners.delete(listener);
  };
}
