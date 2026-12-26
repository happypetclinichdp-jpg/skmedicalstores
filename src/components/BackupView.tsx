import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudUpload,
  Download,
  ExternalLink,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Smartphone,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import {
  auth,
  clearDriveAccessToken,
  connectGoogleDriveWithPopup,
  getDriveAccessToken,
  subscribeDriveAccessToken,
} from '../firebase';
import {
  addExpenseOrIncome,
  logAuditAction,
  saveCustomer,
  saveProductWithOptionalBatch,
  saveSupplier,
} from '../services/shopService';
import {
  BackupExportResult,
  BackupSelection,
  CORE_BACKUP_SELECTION,
  createClinicBackupBlob,
  exportClinicDatabaseToJson,
  formatBytes,
  FULL_BACKUP_SELECTION,
} from '../utils/clinicDatabaseBackup';

type BackupChannel = 'cloud' | 'phone';
type CloudProviderId = 'google_drive' | 'onedrive' | 'jioaicloud' | 'mega' | 'others';
type OtherCloudAppId =
  | 'dropbox'
  | 'icloud'
  | 'box'
  | 'pcloud'
  | 'proton_drive'
  | 'terabox'
  | 'custom';

const OTHER_CLOUD_APPS: Array<{
  id: OtherCloudAppId;
  name: string;
  portalUrl: string;
}> = [
  { id: 'dropbox', name: 'Dropbox', portalUrl: 'https://www.dropbox.com/home' },
  { id: 'icloud', name: 'iCloud Drive', portalUrl: 'https://www.icloud.com/iclouddrive/' },
  { id: 'box', name: 'Box', portalUrl: 'https://app.box.com/folder/0' },
  { id: 'pcloud', name: 'pCloud', portalUrl: 'https://my.pcloud.com/' },
  { id: 'proton_drive', name: 'Proton Drive', portalUrl: 'https://drive.proton.me/' },
  { id: 'terabox', name: 'TeraBox', portalUrl: 'https://www.terabox.com/main' },
  { id: 'custom', name: 'Custom App', portalUrl: '' },
];

function normalizeSafeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

interface DriveBackupFile {
  id: string;
  name: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
}

interface OneDriveBackupFile {
  id: string;
  name: string;
  size?: number;
  lastModifiedDateTime?: string;
  webUrl?: string;
}

const CLINIC_FOLDER_NAME = 'SK Vet Clinic Records';

const CLOUD_PROVIDERS: Array<{
  id: CloudProviderId;
  name: string;
  tagline: string;
  portalUrl: string;
  portalLabel: string;
  activeCard: string;
  idleCard: string;
  iconTile: string;
  panelTheme: string;
  auditAction: string;
}> = [
  {
    id: 'google_drive',
    name: 'Google Drive',
    tagline: 'Direct Upload',
    portalUrl: 'https://drive.google.com/drive/my-drive',
    portalLabel: 'Open Google Drive',
    activeCard: 'border-teal-700 bg-teal-700 text-white shadow-xs',
    idleCard: 'border-slate-200 bg-white text-slate-900 hover:border-slate-300 hover:bg-slate-50/70',
    iconTile: 'bg-teal-700 text-white',
    panelTheme: 'border-slate-200 bg-white',
    auditAction: 'CLOUD_BACKUP_DRIVE',
  },
  {
    id: 'onedrive',
    name: 'OneDrive',
    tagline: 'Microsoft Cloud',
    portalUrl: 'https://onedrive.live.com/',
    portalLabel: 'Open OneDrive',
    activeCard: 'border-teal-700 bg-teal-700 text-white shadow-xs',
    idleCard: 'border-slate-200 bg-white text-slate-900 hover:border-slate-300 hover:bg-slate-50/70',
    iconTile: 'bg-teal-700 text-white',
    panelTheme: 'border-slate-200 bg-white',
    auditAction: 'CLOUD_BACKUP_ONEDRIVE',
  },
  {
    id: 'jioaicloud',
    name: 'JioAICloud',
    tagline: 'Jio Cloud Drive',
    portalUrl: 'https://www.jioaicloud.com/',
    portalLabel: 'Open JioAICloud',
    activeCard: 'border-teal-700 bg-teal-700 text-white shadow-xs',
    idleCard: 'border-slate-200 bg-white text-slate-900 hover:border-slate-300 hover:bg-slate-50/70',
    iconTile: 'bg-teal-700 text-white',
    panelTheme: 'border-slate-200 bg-white',
    auditAction: 'CLOUD_BACKUP_JIOAICLOUD',
  },
  {
    id: 'mega',
    name: 'MEGA',
    tagline: 'Encrypted Cloud',
    portalUrl: 'https://mega.nz/fm',
    portalLabel: 'Open MEGA Drive',
    activeCard: 'border-teal-700 bg-teal-700 text-white shadow-xs',
    idleCard: 'border-slate-200 bg-white text-slate-900 hover:border-slate-300 hover:bg-slate-50/70',
    iconTile: 'bg-teal-700 text-white',
    panelTheme: 'border-slate-200 bg-white',
    auditAction: 'CLOUD_BACKUP_MEGA',
  },
  {
    id: 'others',
    name: 'Others',
    tagline: 'Other Cloud Apps',
    portalUrl: 'https://www.dropbox.com/home',
    portalLabel: 'Open Cloud App',
    activeCard: 'border-teal-700 bg-teal-700 text-white shadow-xs',
    idleCard: 'border-slate-200 bg-white text-slate-900 hover:border-slate-300 hover:bg-slate-50/70',
    iconTile: 'bg-teal-700 text-white',
    panelTheme: 'border-slate-200 bg-white',
    auditAction: 'CLOUD_BACKUP_OTHER',
  },
];

function formatCloudDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function BackupView() {
  const {
    shop,
    operator,
    isAdmin,
    isDemoMode,
    lang,
    products,
    batches,
    customers,
    sales,
    salesReturns,
    purchases,
    suppliers,
    expenses,
    stockLedger,
    customerFeedback,
    consultations,
    animalPatients,
    clinicVaccinations,
    clinicLabReports,
    clinicAdmissions,
    animalWeightLogs,
    petGroomings,
    petMedicalLinks,
    employees,
    auditLogs,
  } = useShop();

  const [channel, setChannel] = useState<BackupChannel>('cloud');
  const [cloudProvider, setCloudProvider] = useState<CloudProviderId>('google_drive');
  const [backupSelection, setBackupSelection] = useState<BackupSelection>(FULL_BACKUP_SELECTION);
  const [showCustomScope, setShowCustomScope] = useState(false);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [lastPhoneExport, setLastPhoneExport] = useState<BackupExportResult | null>(null);
  const [lastProviderExport, setLastProviderExport] = useState<
    Partial<Record<CloudProviderId, BackupExportResult>>
  >({});

  // Google Drive Cloud Backup state
  const [driveToken, setDriveToken] = useState<string | null>(() => getDriveAccessToken());
  const [driveConnecting, setDriveConnecting] = useState(false);
  const [driveUploading, setDriveUploading] = useState(false);
  const [driveLoadingFiles, setDriveLoadingFiles] = useState(false);
  const [driveBackups, setDriveBackups] = useState<DriveBackupFile[]>([]);
  const [driveFolderId, setDriveFolderId] = useState<string | null>(null);
  const [driveRestoringId, setDriveRestoringId] = useState<string | null>(null);
  const [confirmDriveRestoreFile, setConfirmDriveRestoreFile] = useState<DriveBackupFile | null>(null);

  // Microsoft OneDrive Cloud Backup state
  const [oneDriveConfigured, setOneDriveConfigured] = useState(false);
  const [oneDriveConnected, setOneDriveConnected] = useState(false);
  const [oneDriveConnecting, setOneDriveConnecting] = useState(false);
  const [oneDriveUploading, setOneDriveUploading] = useState(false);
  const [oneDriveLoadingFiles, setOneDriveLoadingFiles] = useState(false);
  const [oneDriveBackups, setOneDriveBackups] = useState<OneDriveBackupFile[]>([]);
  const [oneDriveRestoringId, setOneDriveRestoringId] = useState<string | null>(null);
  const [confirmOneDriveRestoreFile, setConfirmOneDriveRestoreFile] =
    useState<OneDriveBackupFile | null>(null);
  const [pendingProviderRestore, setPendingProviderRestore] = useState<{
    provider: 'onedrive' | 'jioaicloud' | 'mega' | 'others' | 'phone';
    filename: string;
    sizeBytes: number;
    parsed: Record<string, unknown>;
    summaryText: string;
  } | null>(null);
  const [providerRestoring, setProviderRestoring] = useState(false);
  const [selectedOtherAppId, setSelectedOtherAppId] = useState<OtherCloudAppId>('dropbox');
  const [customOtherAppName, setCustomOtherAppName] = useState('');
  const [customOtherAppUrl, setCustomOtherAppUrl] = useState('');

  useEffect(() => {
    return subscribeDriveAccessToken((token) => setDriveToken(token));
  }, []);

  const collections = useMemo(
    () => ({
      shop,
      operator,
      isDemoMode,
      customers,
      products,
      batches,
      sales,
      salesReturns,
      purchases,
      suppliers,
      expenses,
      stockLedger,
      customerFeedback,
      consultations,
      animalPatients,
      clinicVaccinations,
      clinicLabReports,
      clinicAdmissions,
      animalWeightLogs,
      petGroomings,
      petMedicalLinks,
      employees,
      auditLogs,
    }),
    [
      shop,
      operator,
      isDemoMode,
      customers,
      products,
      batches,
      sales,
      salesReturns,
      purchases,
      suppliers,
      expenses,
      stockLedger,
      customerFeedback,
      consultations,
      animalPatients,
      clinicVaccinations,
      clinicLabReports,
      clinicAdmissions,
      animalWeightLogs,
      petGroomings,
      petMedicalLinks,
      employees,
      auditLogs,
    ]
  );

  const invoiceRecordCount = sales.length + salesReturns.length + purchases.length;
  const clinicalRecordCount =
    consultations.length +
    animalPatients.length +
    clinicVaccinations.length +
    clinicLabReports.length +
    clinicAdmissions.length +
    animalWeightLogs.length +
    petGroomings.length +
    petMedicalLinks.length;
  const operationsRecordCount =
    suppliers.length + expenses.length + stockLedger.length + customerFeedback.length;
  const adminRecordCount = employees.length + auditLogs.length;

  const selectedRecordCount = useMemo(() => {
    let total = 0;
    if (backupSelection.customers) total += customers.length;
    if (backupSelection.products) total += products.length + batches.length;
    if (backupSelection.invoices) total += invoiceRecordCount;
    if (backupSelection.clinicalRecords) total += clinicalRecordCount;
    if (backupSelection.operations) total += operationsRecordCount;
    if (backupSelection.administration) total += adminRecordCount;
    return total;
  }, [
    adminRecordCount,
    backupSelection,
    batches.length,
    clinicalRecordCount,
    customers.length,
    invoiceRecordCount,
    operationsRecordCount,
    products.length,
  ]);

  const anySectionSelected = Object.values(backupSelection).some(Boolean);
  const allSectionsSelected = Object.values(backupSelection).every(Boolean);

  const toggleBackupSection = (key: keyof BackupSelection) => {
    setBackupSelection((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const getAuthHeader = useCallback(async (): Promise<Record<string, string> | null> => {
    const user = auth.currentUser;
    if (!user) return null;
    try {
      const idToken = await user.getIdToken();
      return { Authorization: `Bearer ${idToken}` };
    } catch {
      return null;
    }
  }, []);

  // =========================================================================
  // 1. Google Drive Cloud Backup
  // =========================================================================
  const ensureClinicFolder = useCallback(async (token: string): Promise<string | null> => {
    const q = encodeURIComponent(
      `name='${CLINIC_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
    );
    const listRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=5`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (listRes.status === 401) {
      clearDriveAccessToken();
      throw new Error('Google Drive session expired. Please reconnect.');
    }
    if (!listRes.ok) return null;
    const listData = (await listRes.json()) as { files?: { id: string }[] };
    if (listData.files && listData.files.length > 0) {
      return listData.files[0].id;
    }

    const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: CLINIC_FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    });
    if (!createRes.ok) return null;
    const created = (await createRes.json()) as { id?: string };
    return created.id || null;
  }, []);

  const loadDriveBackups = useCallback(async (token: string) => {
    setDriveLoadingFiles(true);
    try {
      const q = encodeURIComponent(
        `trashed=false and (mimeType='application/json' or name contains 'backup' or name contains 'Backup')`
      );
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&pageSize=12&fields=files(id,name,size,modifiedTime,webViewLink)`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.status === 401) {
        clearDriveAccessToken();
        setDriveBackups([]);
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as { files?: DriveBackupFile[] };
      setDriveBackups(data.files || []);
    } finally {
      setDriveLoadingFiles(false);
    }
  }, []);

  useEffect(() => {
    if (driveToken && channel === 'cloud' && cloudProvider === 'google_drive') {
      void loadDriveBackups(driveToken);
    }
  }, [driveToken, channel, cloudProvider, loadDriveBackups]);

  const handleUploadBackupToGoogleDrive = async (overrideSelection?: BackupSelection) => {
    if (!isAdmin) return;
    const activeSelection = overrideSelection || backupSelection;
    if (!Object.values(activeSelection).some(Boolean)) {
      setBanner({ type: 'err', text: 'Select at least one dataset to back up.' });
      return;
    }

    let token = driveToken;
    if (!token) {
      setDriveConnecting(true);
      try {
        const res = await connectGoogleDriveWithPopup();
        token = res.accessToken;
        setDriveToken(token);
      } catch (err) {
        setBanner({
          type: 'err',
          text: err instanceof Error ? err.message : 'Please connect Google Drive first.',
        });
        setDriveConnecting(false);
        return;
      }
      setDriveConnecting(false);
    }

    if (!token) return;

    setDriveUploading(true);
    setBanner(null);
    try {
      const { blob, filename, sizeBytes, totalRecords, includedSections } = createClinicBackupBlob(
        collections,
        activeSelection
      );
      const folderId = await ensureClinicFolder(token);
      if (folderId) {
        setDriveFolderId(folderId);
      }
      const metadata: Record<string, unknown> = {
        name: filename,
        mimeType: 'application/json',
      };
      if (folderId) {
        metadata.parents = [folderId];
      }

      const form = new FormData();
      form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
      form.append('file', blob);

      const uploadRes = await fetch(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,modifiedTime,webViewLink',
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: form,
        }
      );

      if (uploadRes.status === 401) {
        clearDriveAccessToken();
        throw new Error('Google Drive session expired. Please reconnect and try again.');
      }
      if (!uploadRes.ok) {
        throw new Error(`Google Drive upload failed (HTTP ${uploadRes.status}).`);
      }

      setBanner({
        type: 'ok',
        text: `Uploaded backup to Google Drive (${filename} · ${totalRecords.toLocaleString('en-IN')} ${totalRecords === 1 ? 'record' : 'records'} · ${formatBytes(sizeBytes)}).`,
      });
      await loadDriveBackups(token);

      if (!isDemoMode && shop && operator) {
        try {
          await logAuditAction({
            shop,
            operator,
            action: 'CLOUD_BACKUP_DRIVE',
            module: 'backup',
            entityId: shop.id,
            summary: `Uploaded JSON backup to Google Drive (${includedSections.join(', ')}) — ${totalRecords} ${totalRecords === 1 ? 'record' : 'records'} (${formatBytes(sizeBytes)})`,
          });
        } catch {
          // Upload already succeeded.
        }
      }
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Google Drive backup failed.',
      });
    } finally {
      setDriveUploading(false);
    }
  };

  // =========================================================================
  // 2. Microsoft OneDrive Cloud Backup (OAuth + Graph API when configured)
  // =========================================================================
  const loadOneDriveFiles = useCallback(async () => {
    const headers = await getAuthHeader();
    if (!headers) return;
    setOneDriveLoadingFiles(true);
    try {
      const res = await fetch('/api/cloud/onedrive/files', { headers });
      if (res.status === 401) {
        setOneDriveConnected(false);
        setOneDriveBackups([]);
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as { files?: OneDriveBackupFile[] };
      setOneDriveBackups(data.files || []);
    } finally {
      setOneDriveLoadingFiles(false);
    }
  }, [getAuthHeader]);

  const checkOneDriveStatus = useCallback(async () => {
    if (isDemoMode) return;
    const headers = await getAuthHeader();
    if (!headers) return;
    try {
      const res = await fetch('/api/cloud/onedrive/status', { headers });
      if (!res.ok) return;
      const data = (await res.json()) as { configured?: boolean; connected?: boolean };
      setOneDriveConfigured(Boolean(data.configured));
      setOneDriveConnected(Boolean(data.connected));
      if (data.connected) {
        void loadOneDriveFiles();
      }
    } catch {
      // Non-fatal; fallback file export stays available.
    }
  }, [getAuthHeader, isDemoMode, loadOneDriveFiles]);

  useEffect(() => {
    if (channel === 'cloud' && cloudProvider === 'onedrive') {
      void checkOneDriveStatus();
    }
  }, [channel, cloudProvider, checkOneDriveStatus]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const origin = event.origin || '';
      if (!origin.endsWith('.run.app') && !origin.includes('localhost')) return;
      if (event.data?.type === 'ONEDRIVE_OAUTH_SUCCESS') {
        setOneDriveConnected(true);
        setOneDriveConnecting(false);
        setBanner({ type: 'ok', text: 'Microsoft OneDrive connected for direct Cloud Backups.' });
        void loadOneDriveFiles();
      } else if (event.data?.type === 'ONEDRIVE_OAUTH_ERROR') {
        setOneDriveConnecting(false);
        setBanner({
          type: 'err',
          text: String(event.data?.message || 'OneDrive sign-in was not completed.'),
        });
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [loadOneDriveFiles]);

  const handleConnectOneDrive = async () => {
    const headers = await getAuthHeader();
    if (!headers) {
      setBanner({ type: 'err', text: 'Sign in with your clinic account to connect OneDrive.' });
      return;
    }
    setOneDriveConnecting(true);
    setBanner(null);
    try {
      const res = await fetch('/api/cloud/onedrive/auth-url', { headers });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setBanner({
          type: 'err',
          text: data.error || 'Unable to start Microsoft OneDrive sign-in.',
        });
        setOneDriveConnecting(false);
        return;
      }
      const popup = window.open(data.url, 'onedrive_oauth_popup', 'width=600,height=700');
      if (!popup) {
        setBanner({
          type: 'err',
          text: 'Popup was blocked by the browser. Allow popups to sign in to OneDrive.',
        });
        setOneDriveConnecting(false);
      }
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to connect Microsoft OneDrive.',
      });
      setOneDriveConnecting(false);
    }
  };

  const handleUploadBackupToOneDrive = async (overrideSelection?: BackupSelection) => {
    if (!isAdmin) return;
    const activeSelection = overrideSelection || backupSelection;
    if (!Object.values(activeSelection).some(Boolean)) {
      setBanner({ type: 'err', text: 'Select at least one dataset to back up.' });
      return;
    }

    const headers = await getAuthHeader();
    if (!headers) {
      setBanner({ type: 'err', text: 'Sign in with your clinic account first.' });
      return;
    }

    setOneDriveUploading(true);
    setBanner(null);
    try {
      const { blob, filename, sizeBytes, totalRecords, includedSections } = createClinicBackupBlob(
        collections,
        activeSelection
      );
      const content = await blob.text();
      const res = await fetch('/api/cloud/onedrive/upload', {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ filename, content }),
      });

      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.status === 401) {
        setOneDriveConnected(false);
        throw new Error(data.error || 'OneDrive session expired. Please reconnect.');
      }
      if (!res.ok) {
        throw new Error(data.error || `OneDrive upload failed (HTTP ${res.status}).`);
      }

      setBanner({
        type: 'ok',
        text: `Uploaded backup to Microsoft OneDrive (${filename} · ${totalRecords.toLocaleString('en-IN')} ${totalRecords === 1 ? 'record' : 'records'} · ${formatBytes(sizeBytes)}).`,
      });
      await loadOneDriveFiles();

      if (!isDemoMode && shop && operator) {
        try {
          await logAuditAction({
            shop,
            operator,
            action: 'CLOUD_BACKUP_ONEDRIVE',
            module: 'backup',
            entityId: shop.id,
            summary: `Uploaded JSON backup to OneDrive (${includedSections.join(', ')}) — ${totalRecords} ${totalRecords === 1 ? 'record' : 'records'} (${formatBytes(sizeBytes)})`,
          });
        } catch {
          // Upload already succeeded.
        }
      }
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'OneDrive backup failed.',
      });
    } finally {
      setOneDriveUploading(false);
    }
  };

  const handleDisconnectOneDrive = async () => {
    try {
      const headers = await getAuthHeader();
      if (headers) {
        await fetch('/api/cloud/onedrive/disconnect', {
          method: 'POST',
          headers,
        });
      }
    } catch {
      // Clear local connection state regardless.
    } finally {
      setOneDriveConnected(false);
      setOneDriveBackups([]);
      setConfirmOneDriveRestoreFile(null);
    }
  };

  // =========================================================================
  // 3. Portable Cloud Upload Helper (OneDrive fallback, JioAICloud, MEGA)
  // =========================================================================
  const activeOtherAppPreset =
    OTHER_CLOUD_APPS.find((app) => app.id === selectedOtherAppId) || OTHER_CLOUD_APPS[0];
  const activeOtherAppName =
    selectedOtherAppId === 'custom'
      ? customOtherAppName.trim() || 'Other Cloud App'
      : activeOtherAppPreset.name;
  const activeOtherAppUrl =
    selectedOtherAppId === 'custom'
      ? normalizeSafeHttpUrl(customOtherAppUrl)
      : activeOtherAppPreset.portalUrl;

  const handleSaveBackupForCloudProvider = async (
    providerId: CloudProviderId,
    overrideSelection?: BackupSelection
  ) => {
    if (!isAdmin) return;
    const providerMeta = CLOUD_PROVIDERS.find((p) => p.id === providerId);
    if (!providerMeta) return;
    const displayProviderName =
      providerId === 'others' ? activeOtherAppName : providerMeta.name;

    const activeSelection = overrideSelection || backupSelection;
    if (!Object.values(activeSelection).some(Boolean)) {
      setBanner({ type: 'err', text: 'Select at least one dataset to back up.' });
      return;
    }

    setBusy(true);
    setBanner(null);
    try {
      const result = exportClinicDatabaseToJson(collections, activeSelection);
      setLastProviderExport((prev) => ({ ...prev, [providerId]: result }));
      setBanner({
        type: 'ok',
        text: `Saved ${result.filename} (${result.totalRecords.toLocaleString('en-IN')} ${result.totalRecords === 1 ? 'record' : 'records'} · ${formatBytes(result.sizeBytes)}). Open ${displayProviderName} below to upload it to your cloud folder.`,
      });

      if (!isDemoMode && shop && operator) {
        try {
          await logAuditAction({
            shop,
            operator,
            action: providerMeta.auditAction,
            module: 'backup',
            entityId: shop.id,
            summary: `Exported JSON backup for ${displayProviderName} (${result.includedSections.join(', ')}) — ${result.totalRecords} ${result.totalRecords === 1 ? 'record' : 'records'} (${formatBytes(result.sizeBytes)})`,
          });
        } catch {
          // File export already succeeded.
        }
      }
    } catch (err) {
      setBanner({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : `Failed to prepare ${displayProviderName} backup.`,
      });
    } finally {
      setBusy(false);
    }
  };

  // =========================================================================
  // 4. Phone / Local Storage Backup: Download, Native Phone Share, & Restore
  // =========================================================================
  const handleDownloadToPhone = async (overrideSelection?: BackupSelection) => {
    if (!isAdmin) return;
    const activeSelection = overrideSelection || backupSelection;
    if (!Object.values(activeSelection).some(Boolean)) {
      setBanner({ type: 'err', text: 'Select at least one dataset to save to your phone.' });
      return;
    }

    setBusy(true);
    setBanner(null);
    try {
      const result = exportClinicDatabaseToJson(collections, activeSelection);
      setLastPhoneExport(result);
      setBanner({
        type: 'ok',
        text: `Saved backup to phone storage (${result.filename} · ${result.totalRecords.toLocaleString('en-IN')} ${result.totalRecords === 1 ? 'record' : 'records'} · ${formatBytes(result.sizeBytes)}).`,
      });

      if (!isDemoMode && shop && operator) {
        try {
          await logAuditAction({
            shop,
            operator,
            action: 'PHONE_BACKUP_EXPORT',
            module: 'backup',
            entityId: shop.id,
            summary: `Saved local JSON backup to phone/device (${result.includedSections.join(', ')}) — ${result.totalRecords} ${result.totalRecords === 1 ? 'record' : 'records'} (${formatBytes(result.sizeBytes)})`,
          });
        } catch {
          // Local file download already succeeded.
        }
      }
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save backup file.',
      });
    } finally {
      setBusy(false);
    }
  };

  const restoreFromBackupJson = async (
    parsed: Record<string, unknown>,
    sourceName: string,
    sourceKind: 'google_drive' | 'onedrive' | 'jioaicloud' | 'mega' | 'others' | 'phone'
  ) => {
    if (!shop || !operator || !isAdmin) return;

    const rawProducts = Array.isArray(parsed.products)
      ? (parsed.products as Array<Record<string, unknown>>)
      : [];
    const rawBatches = Array.isArray(parsed.batches)
      ? (parsed.batches as Array<Record<string, unknown>>)
      : [];
    const rawCustomers = Array.isArray(parsed.customers)
      ? (parsed.customers as Array<Record<string, unknown>>)
      : [];
    const ops =
      parsed.operations && typeof parsed.operations === 'object'
        ? (parsed.operations as Record<string, unknown>)
        : null;
    const rawSuppliers = Array.isArray(ops?.suppliers)
      ? (ops.suppliers as Array<Record<string, unknown>>)
      : Array.isArray(parsed.suppliers)
        ? (parsed.suppliers as Array<Record<string, unknown>>)
        : [];
    const rawExpenses = Array.isArray(ops?.expenses)
      ? (ops.expenses as Array<Record<string, unknown>>)
      : Array.isArray(parsed.expenses)
        ? (parsed.expenses as Array<Record<string, unknown>>)
        : [];

    const hasRecognizedStructure =
      rawProducts.length > 0 ||
      rawCustomers.length > 0 ||
      rawSuppliers.length > 0 ||
      rawExpenses.length > 0 ||
      typeof parsed.schemaVersion === 'string' ||
      Boolean(parsed.invoices) ||
      Boolean(parsed.clinicalRecords);

    if (!hasRecognizedStructure) {
      throw new Error('This file does not appear to be a valid clinic backup JSON.');
    }

    let restoredProducts = 0;
    let restoredCustomers = 0;
    let restoredSuppliers = 0;
    let restoredExpenses = 0;

    const existingProductNames = new Set(products.map((ex) => ex.name.trim().toLowerCase()));
    for (const p of rawProducts) {
      const name = String(p.name || '').trim();
      if (!name || existingProductNames.has(name.toLowerCase())) continue;

      const productId = typeof p.id === 'string' ? p.id : '';
      const matchingBatch = productId
        ? rawBatches.find(
            (b) => b.productId === productId && Number(b.quantity || 0) > 0
          )
        : undefined;

      await saveProductWithOptionalBatch(shop, operator, {
        name,
        category: (String(p.category || 'cattle_buffalo') as Parameters<
          typeof saveProductWithOptionalBatch
        >[2]['category']),
        medicineType: String(p.medicineType || 'Veterinary Medicine'),
        manufacturer: String(p.manufacturer || ''),
        hsnCode: String(p.hsnCode || ''),
        packSize: String(p.packSize || ''),
        unit: String(p.unit || 'Unit'),
        mrp: Number(p.mrp) || 0,
        purchaseRate: Number(p.purchaseRate) || 0,
        sellingPrice: Number(p.sellingPrice) || 0,
        gstPercent: Number(p.gstPercent) || 12,
        barcode: String(p.barcode || ''),
        minStockLevel: Number(p.minStockLevel) || 5,
        ...(matchingBatch
          ? {
              initialBatchNumber: String(matchingBatch.batchNumber || 'RESTORED'),
              initialExpiryDate: String(matchingBatch.expiryDate || ''),
              initialStockQty: Math.max(0, Number(matchingBatch.quantity) || 0),
            }
          : {}),
      });
      existingProductNames.add(name.toLowerCase());
      restoredProducts += 1;
    }

    const existingMobiles = new Set(customers.map((ex) => ex.mobile.trim()));
    for (const c of rawCustomers) {
      const name = String(c.name || '').trim();
      const mobile = String(c.mobile || '').trim();
      if (!name || !mobile || existingMobiles.has(mobile)) continue;

      await saveCustomer(shop, operator, {
        name,
        mobile,
        email: String(c.email || ''),
        villageTown: String(c.villageTown || ''),
        address: String(c.address || ''),
        animalCategory: String(c.animalCategory || 'Cattle / Buffalo'),
        animalDetails: String(c.animalDetails || ''),
        farmerId: String(c.farmerId || ''),
      });
      existingMobiles.add(mobile);
      restoredCustomers += 1;
    }

    const existingSupplierNames = new Set(suppliers.map((ex) => ex.name.trim().toLowerCase()));
    for (const s of rawSuppliers) {
      const name = String(s.name || '').trim();
      if (!name || existingSupplierNames.has(name.toLowerCase())) continue;

      await saveSupplier(shop, operator, {
        name,
        mobile: String(s.mobile || ''),
        gstin: String(s.gstin || ''),
        address: String(s.address || ''),
      });
      existingSupplierNames.add(name.toLowerCase());
      restoredSuppliers += 1;
    }

    const existingExpenseKeys = new Set(
      expenses.map(
        (ex) =>
          `${ex.date}|${ex.entryType}|${ex.category.trim().toLowerCase()}|${Number(ex.amount).toFixed(2)}|${ex.description.trim().toLowerCase()}`
      )
    );
    for (const ex of rawExpenses) {
      const date = String(ex.date || '').trim();
      const category = String(ex.category || '').trim();
      const description = String(ex.description || '').trim();
      const amount = Number(ex.amount) || 0;
      const entryType = ex.entryType === 'other_income' ? 'other_income' : 'expense';
      const paymentMode =
        ex.paymentMode === 'UPI' || ex.paymentMode === 'Bank Transfer' ? ex.paymentMode : 'Cash';
      if (!date || !category || amount <= 0) continue;

      const key = `${date}|${entryType}|${category.toLowerCase()}|${amount.toFixed(2)}|${description.toLowerCase()}`;
      if (existingExpenseKeys.has(key)) continue;

      await addExpenseOrIncome(shop, operator, {
        date,
        entryType,
        category,
        description,
        amount,
        paymentMode,
      });
      existingExpenseKeys.add(key);
      restoredExpenses += 1;
    }

    const totalRestored =
      restoredProducts + restoredCustomers + restoredSuppliers + restoredExpenses;

    const parts: string[] = [];
    if (restoredProducts > 0) parts.push(`${restoredProducts} product(s)`);
    if (restoredCustomers > 0) parts.push(`${restoredCustomers} customer(s)`);
    if (restoredSuppliers > 0) parts.push(`${restoredSuppliers} supplier(s)`);
    if (restoredExpenses > 0) parts.push(`${restoredExpenses} expense/income entry(ies)`);

    const originLabelMap: Record<typeof sourceKind, string> = {
      google_drive: 'Google Drive',
      onedrive: 'OneDrive',
      jioaicloud: 'JioAICloud',
      mega: 'MEGA',
      others: activeOtherAppName,
      phone: 'backup file',
    };
    const auditActionMap: Record<typeof sourceKind, string> = {
      google_drive: 'CLOUD_RESTORE_DRIVE',
      onedrive: 'CLOUD_RESTORE_ONEDRIVE',
      jioaicloud: 'CLOUD_RESTORE_JIOAICLOUD',
      mega: 'CLOUD_RESTORE_MEGA',
      others: 'CLOUD_RESTORE_OTHER',
      phone: 'PHONE_BACKUP_RESTORE',
    };
    const originLabel = originLabelMap[sourceKind];
    setBanner({
      type: 'ok',
      text:
        totalRestored > 0
          ? `Recovery from ${originLabel} complete (${sourceName}): Restored ${parts.join(', ')}.`
          : `Checked ${sourceName}: All products, customers, suppliers, and expenses are already present.`,
    });

    if (!isDemoMode && totalRestored > 0) {
      try {
        await logAuditAction({
          shop,
          operator,
          action: auditActionMap[sourceKind],
          module: 'backup',
          entityId: shop.id,
          summary: `Restored ${parts.join(', ')} from ${originLabel} (${sourceName})`,
        });
      } catch {
        // Restore already succeeded.
      }
    }
  };

  const handleStartDriveRecovery = async () => {
    if (!isAdmin) return;
    setBanner(null);

    let token = driveToken;
    if (!token) {
      setDriveConnecting(true);
      try {
        const res = await connectGoogleDriveWithPopup();
        token = res.accessToken;
        setDriveToken(token);
        const folderId = await ensureClinicFolder(token);
        if (folderId) setDriveFolderId(folderId);
      } catch (err) {
        setBanner({
          type: 'err',
          text: err instanceof Error ? err.message : 'Please connect Google Drive first.',
        });
        setDriveConnecting(false);
        return;
      }
      setDriveConnecting(false);
    }

    if (!token) return;

    if (driveToken && driveBackups.length > 0) {
      setConfirmDriveRestoreFile(driveBackups[0]);
      return;
    }

    setDriveLoadingFiles(true);
    try {
      const q = encodeURIComponent(
        `trashed=false and (mimeType='application/json' or name contains 'backup' or name contains 'Backup')`
      );
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&pageSize=12&fields=files(id,name,size,modifiedTime,webViewLink)`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.status === 401) {
        clearDriveAccessToken();
        setDriveBackups([]);
        setDriveFolderId(null);
        setConfirmDriveRestoreFile(null);
        setBanner({ type: 'err', text: 'Google Drive session expired. Please reconnect.' });
        return;
      }
      if (!res.ok) {
        throw new Error(`Unable to read Google Drive backups (HTTP ${res.status}).`);
      }
      const data = (await res.json()) as { files?: DriveBackupFile[] };
      const list = data.files || [];
      setDriveBackups(list);
      if (list.length === 0) {
        setBanner({
          type: 'err',
          text: 'No backup JSON files were found in your Google Drive yet.',
        });
      } else {
        setConfirmDriveRestoreFile(list[0]);
      }
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to load Google Drive backups.',
      });
    } finally {
      setDriveLoadingFiles(false);
    }
  };

  const handleRecoverFromGoogleDrive = async (file: DriveBackupFile) => {
    if (!driveToken || !shop || !operator || !isAdmin) return;
    setDriveRestoringId(file.id);
    setBanner(null);
    try {
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`,
        { headers: { Authorization: `Bearer ${driveToken}` } }
      );

      if (res.status === 401) {
        clearDriveAccessToken();
        setDriveBackups([]);
        setDriveFolderId(null);
        setConfirmDriveRestoreFile(null);
        throw new Error('Google Drive session expired. Please reconnect and try again.');
      }

      if (!res.ok) {
        throw new Error(`Could not download backup from Google Drive (HTTP ${res.status}).`);
      }

      const text = await res.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new Error(`"${file.name}" is not a valid JSON backup file.`);
      }

      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error(`"${file.name}" does not contain a valid backup object.`);
      }

      await restoreFromBackupJson(parsed as Record<string, unknown>, file.name, 'google_drive');
      setConfirmDriveRestoreFile(null);
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Recovery from Google Drive failed.',
      });
    } finally {
      setDriveRestoringId(null);
    }
  };

  const handleStartOneDriveRecovery = async () => {
    if (!oneDriveConnected || !isAdmin) return;
    setBanner(null);

    if (oneDriveBackups.length > 0) {
      setConfirmOneDriveRestoreFile(oneDriveBackups[0]);
      return;
    }

    const headers = await getAuthHeader();
    if (!headers) {
      setBanner({ type: 'err', text: 'Sign in with your clinic account first.' });
      return;
    }

    setOneDriveLoadingFiles(true);
    try {
      const res = await fetch('/api/cloud/onedrive/files', { headers });
      if (res.status === 401) {
        setOneDriveConnected(false);
        setOneDriveBackups([]);
        setConfirmOneDriveRestoreFile(null);
        setBanner({ type: 'err', text: 'OneDrive session expired. Please reconnect.' });
        return;
      }
      if (!res.ok) {
        throw new Error(`Unable to read OneDrive backups (HTTP ${res.status}).`);
      }
      const data = (await res.json()) as { files?: OneDriveBackupFile[] };
      const list = data.files || [];
      setOneDriveBackups(list);
      if (list.length === 0) {
        setBanner({
          type: 'err',
          text: 'No backup JSON files were found in your OneDrive folder yet.',
        });
      } else {
        setConfirmOneDriveRestoreFile(list[0]);
      }
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to load OneDrive backups.',
      });
    } finally {
      setOneDriveLoadingFiles(false);
    }
  };

  const handleRecoverFromOneDrive = async (file: OneDriveBackupFile) => {
    if (!oneDriveConnected || !shop || !operator || !isAdmin) return;
    const headers = await getAuthHeader();
    if (!headers) {
      setBanner({ type: 'err', text: 'Sign in with your clinic account first.' });
      return;
    }

    setOneDriveRestoringId(file.id);
    setBanner(null);
    try {
      const res = await fetch(`/api/cloud/onedrive/download/${encodeURIComponent(file.id)}`, {
        headers,
      });
      const data = (await res.json().catch(() => ({}))) as { content?: string; error?: string };

      if (res.status === 401) {
        setOneDriveConnected(false);
        setOneDriveBackups([]);
        setConfirmOneDriveRestoreFile(null);
        throw new Error(data.error || 'OneDrive session expired. Please reconnect.');
      }
      if (!res.ok || typeof data.content !== 'string') {
        throw new Error(data.error || `Could not download backup from OneDrive (HTTP ${res.status}).`);
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(data.content);
      } catch {
        throw new Error(`"${file.name}" is not a valid JSON backup file.`);
      }

      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error(`"${file.name}" does not contain a valid backup object.`);
      }

      await restoreFromBackupJson(parsed as Record<string, unknown>, file.name, 'onedrive');
      setConfirmOneDriveRestoreFile(null);
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Recovery from OneDrive failed.',
      });
    } finally {
      setOneDriveRestoringId(null);
    }
  };

  const handleSelectProviderRecoveryFile = async (
    provider: 'onedrive' | 'jioaicloud' | 'mega' | 'others' | 'phone',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file || !isAdmin) return;
    setBanner(null);
    try {
      const text = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new Error(`"${file.name}" is not a valid JSON backup file.`);
      }

      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error(`"${file.name}" does not contain a valid backup object.`);
      }

      const obj = parsed as Record<string, unknown>;
      const ops =
        obj.operations && typeof obj.operations === 'object'
          ? (obj.operations as Record<string, unknown>)
          : null;
      const prodCount = Array.isArray(obj.products) ? obj.products.length : 0;
      const custCount = Array.isArray(obj.customers) ? obj.customers.length : 0;
      const supCount = Array.isArray(ops?.suppliers)
        ? ops.suppliers.length
        : Array.isArray(obj.suppliers)
          ? obj.suppliers.length
          : 0;
      const expCount = Array.isArray(ops?.expenses)
        ? ops.expenses.length
        : Array.isArray(obj.expenses)
          ? obj.expenses.length
          : 0;

      const summaryParts: string[] = [];
      if (prodCount > 0) summaryParts.push(`${prodCount} ${prodCount === 1 ? 'product' : 'products'}`);
      if (custCount > 0) summaryParts.push(`${custCount} ${custCount === 1 ? 'customer' : 'customers'}`);
      if (supCount > 0) summaryParts.push(`${supCount} ${supCount === 1 ? 'supplier' : 'suppliers'}`);
      if (expCount > 0) summaryParts.push(`${expCount} ${expCount === 1 ? 'expense' : 'expenses'}`);

      setPendingProviderRestore({
        provider,
        filename: file.name,
        sizeBytes: file.size,
        parsed: obj,
        summaryText:
          summaryParts.length > 0 ? summaryParts.join(' · ') : formatBytes(file.size),
      });
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Invalid backup JSON file.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmProviderFileRecovery = async () => {
    if (!pendingProviderRestore || !shop || !operator || !isAdmin) return;
    setProviderRestoring(true);
    setBanner(null);
    try {
      await restoreFromBackupJson(
        pendingProviderRestore.parsed,
        pendingProviderRestore.filename,
        pendingProviderRestore.provider
      );
      setPendingProviderRestore(null);
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Backup recovery failed.',
      });
    } finally {
      setProviderRestoring(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-lg mx-auto text-center space-y-3">
        <div className="w-11 h-11 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
          <Lock className="w-5 h-5" />
        </div>
        <h1 className="font-display text-lg font-bold text-slate-900">
          Administrator Access Required
        </h1>
        <p className="text-sm text-slate-600">
          Cloud and Phone clinic database backups are restricted to clinic administrators.
        </p>
      </div>
    );
  }

  const activeCloudDisplayName =
    cloudProvider === 'google_drive'
      ? 'Google Drive'
      : cloudProvider === 'onedrive'
        ? 'OneDrive'
        : cloudProvider === 'jioaicloud'
          ? 'JioAICloud'
          : cloudProvider === 'mega'
            ? 'MEGA'
            : activeOtherAppName;

  const activeCloudPortalUrl =
    cloudProvider === 'google_drive'
      ? driveFolderId
        ? `https://drive.google.com/drive/folders/${driveFolderId}`
        : 'https://drive.google.com/drive/my-drive'
      : cloudProvider === 'onedrive'
        ? 'https://onedrive.live.com/'
        : cloudProvider === 'jioaicloud'
          ? 'https://www.jioaicloud.com/'
          : cloudProvider === 'mega'
            ? 'https://mega.nz/fm'
            : activeOtherAppUrl;

  const needsOneDriveConnect =
    cloudProvider === 'onedrive' && oneDriveConfigured && !oneDriveConnected;

  const isCloudBusy =
    (cloudProvider === 'google_drive' &&
      (driveConnecting || driveUploading || Boolean(driveRestoringId))) ||
    (cloudProvider === 'onedrive' &&
      (oneDriveConnecting || oneDriveUploading || Boolean(oneDriveRestoringId))) ||
    busy ||
    providerRestoring;

  const handleUnifiedCloudBackup = (overrideSelection?: BackupSelection) => {
    if (cloudProvider === 'google_drive') {
      void handleUploadBackupToGoogleDrive(overrideSelection);
      return;
    }
    if (cloudProvider === 'onedrive') {
      if (oneDriveConfigured && !oneDriveConnected) {
        void handleConnectOneDrive();
      } else if (oneDriveConnected) {
        void handleUploadBackupToOneDrive(overrideSelection);
      } else {
        void handleSaveBackupForCloudProvider('onedrive', overrideSelection);
      }
      return;
    }
    void handleSaveBackupForCloudProvider(cloudProvider, overrideSelection);
  };

  const isCorePreset =
    backupSelection.customers &&
    backupSelection.products &&
    backupSelection.invoices &&
    !backupSelection.clinicalRecords &&
    !backupSelection.operations &&
    !backupSelection.administration;

  const datasetOptions = [
    {
      key: 'customers' as const,
      label: 'Customers',
      count: customers.length,
      tint: 'border-blue-200 bg-blue-50/60 text-blue-900',
      checkColor: 'text-blue-600 focus:ring-blue-500',
    },
    {
      key: 'products' as const,
      label: 'Products & Stock',
      count: products.length + batches.length,
      tint: 'border-amber-200 bg-amber-50/60 text-amber-900',
      checkColor: 'text-amber-600 focus:ring-amber-500',
    },
    {
      key: 'invoices' as const,
      label: 'Invoices',
      count: invoiceRecordCount,
      tint: 'border-emerald-200 bg-emerald-50/60 text-emerald-900',
      checkColor: 'text-emerald-600 focus:ring-emerald-500',
    },
    {
      key: 'clinicalRecords' as const,
      label: 'Clinical & Pets',
      count: clinicalRecordCount,
      tint: 'border-pink-200 bg-pink-50/60 text-pink-900',
      checkColor: 'text-pink-600 focus:ring-pink-500',
    },
    {
      key: 'operations' as const,
      label: 'Operations',
      count: operationsRecordCount,
      tint: 'border-violet-200 bg-violet-50/60 text-violet-900',
      checkColor: 'text-violet-600 focus:ring-violet-500',
    },
    {
      key: 'administration' as const,
      label: 'Staff & Audit',
      count: employees.length + auditLogs.length,
      tint: 'border-cyan-200 bg-cyan-50/60 text-cyan-900',
      checkColor: 'text-cyan-600 focus:ring-cyan-500',
    },
  ];
  const totalClinicRecords = datasetOptions.reduce((sum, item) => sum + item.count, 0);

  const selectedRecordUnit = selectedRecordCount === 1 ? 'record' : 'records';
  const totalClinicRecordUnit = totalClinicRecords === 1 ? 'record' : 'records';
  const activeScopeSummary = allSectionsSelected
    ? `All Clinic Data · ${selectedRecordCount.toLocaleString('en-IN')} ${selectedRecordUnit}`
    : isCorePreset
      ? `Core Data · ${selectedRecordCount.toLocaleString('en-IN')} ${selectedRecordUnit}`
      : `Custom · ${selectedRecordCount.toLocaleString('en-IN')} of ${totalClinicRecords.toLocaleString('en-IN')} ${totalClinicRecordUnit}`;

  const renderCollapsibleDataScope = () => (
    <div className="pt-3 border-t border-slate-200/80 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-600 tabular-nums truncate">
          {activeScopeSummary}
        </span>
        <button
          type="button"
          onClick={() => setShowCustomScope((v) => !v)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-950 cursor-pointer whitespace-nowrap shrink-0"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Customize</span>
          {showCustomScope ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {showCustomScope && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setBackupSelection(FULL_BACKUP_SELECTION)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                allSectionsSelected
                  ? 'bg-sky-600 text-white border-sky-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              All ({totalClinicRecords.toLocaleString('en-IN')})
            </button>
            <button
              type="button"
              onClick={() => setBackupSelection(CORE_BACKUP_SELECTION)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                isCorePreset
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Core Only
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {datasetOptions.map((item) => (
              <label
                key={item.key}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl border cursor-pointer transition-all ${
                  backupSelection[item.key]
                    ? item.tint
                    : 'border-slate-200 bg-white text-slate-500 opacity-75 hover:opacity-100'
                }`}
              >
                <input
                  type="checkbox"
                  checked={backupSelection[item.key]}
                  onChange={() => toggleBackupSection(item.key)}
                  className={`h-4 w-4 rounded border-slate-300 cursor-pointer shrink-0 ${item.checkColor}`}
                />
                <span className="min-w-0">
                  <span className="block text-xs font-semibold truncate">{item.label}</span>
                  <span className="block text-[11px] font-mono-num tabular-nums opacity-80">
                    {item.count.toLocaleString('en-IN')}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4 max-w-3xl">
      {/* Clean 2-Tab Backup Selector (Cloud Tab works like Language Tab) */}
      <div
        role="tablist"
        aria-label="Backup destination"
        className="grid grid-cols-2 gap-1.5 p-1.5 bg-gradient-to-r from-sky-50 via-slate-50 to-emerald-50 border border-sky-200 rounded-xl shadow-xs"
      >
        {/* Cloud Backup Tab — Scrollable Cloud Selector */}
        <div className="relative w-full min-w-0">
          <div
            aria-hidden="true"
            className={`w-full min-w-0 h-11 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg text-[13px] sm:text-sm font-semibold transition-all pointer-events-none ${
              channel === 'cloud'
                ? 'bg-sky-600 text-white shadow-xs'
                : 'bg-white/65 text-slate-800'
            }`}
          >
            <Cloud
              className={`w-4 h-4 shrink-0 ${
                channel === 'cloud' ? 'text-white' : 'text-sky-700'
              }`}
            />
            <span className="truncate">
              {channel === 'cloud'
                ? activeCloudDisplayName
                : lang === 'te'
                  ? 'క్లౌడ్ బ్యాకప్'
                  : 'Cloud Backup'}
            </span>
            <ChevronDown
              className={`w-4 h-4 shrink-0 ${
                channel === 'cloud' ? 'text-white/90' : 'text-sky-700'
              }`}
            />
          </div>

          <select
            aria-label={lang === 'te' ? 'క్లౌడ్ ఎంచుకోండి' : 'Select Cloud Backup'}
            value={
              cloudProvider === 'others'
                ? `other:${selectedOtherAppId}`
                : cloudProvider
            }
            onPointerDown={() => {
              if (channel !== 'cloud') {
                setChannel('cloud');
                setBanner(null);
              }
            }}
            onChange={(e) => {
              const val = e.target.value;
              setChannel('cloud');
              if (val.startsWith('other:')) {
                setCloudProvider('others');
                setSelectedOtherAppId(val.slice(6) as OtherCloudAppId);
              } else {
                setCloudProvider(val as CloudProviderId);
              }
              setBanner(null);
            }}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          >
            <option value="google_drive">Google Drive (Direct Upload)</option>
            <option value="onedrive">Microsoft OneDrive</option>
            <option value="jioaicloud">JioAICloud</option>
            <option value="mega">MEGA</option>
            {OTHER_CLOUD_APPS.map((app) => (
              <option key={app.id} value={`other:${app.id}`}>
                {app.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          role="tab"
          aria-selected={channel === 'phone'}
          onClick={() => {
            setChannel('phone');
            setBanner(null);
          }}
          className={`w-full min-w-0 h-11 inline-flex items-center justify-center gap-2 px-3 rounded-lg text-[13px] sm:text-sm font-semibold transition-all cursor-pointer ${
            channel === 'phone'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'bg-white/65 text-slate-800 hover:text-emerald-950 hover:bg-white'
          }`}
        >
          <Smartphone
            className={`w-4 h-4 shrink-0 ${
              channel === 'phone' ? 'text-white' : 'text-emerald-600'
            }`}
          />
          <span className="truncate">
            {lang === 'te' ? 'ఫోన్ బ్యాకప్' : 'Phone Backup'}
          </span>
        </button>
      </div>

      {/* Status Banner */}
      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs sm:text-sm font-medium flex items-center gap-2.5 ${
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {banner.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* ================================================================= */}
      {/* SIMPLIFIED CLOUD BACKUP CARD                                      */}
      {/* ================================================================= */}
      {channel === 'cloud' && (
        <div className="border border-blue-200/90 bg-gradient-to-b from-blue-50/45 via-white to-white rounded-2xl p-4 sm:p-5 space-y-4">
          {/* Compact Header */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
                {activeCloudDisplayName}
              </h2>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-0.5">
                {activeCloudPortalUrl ? (
                  <a
                    href={activeCloudPortalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
                  >
                    <span>{CLINIC_FOLDER_NAME}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ) : (
                  <span>{CLINIC_FOLDER_NAME}</span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {cloudProvider === 'google_drive' && driveToken && (
                <>
                  <button
                    type="button"
                    disabled={driveLoadingFiles}
                    onClick={() => void loadDriveBackups(driveToken)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-800 bg-white hover:bg-blue-50 border border-blue-200 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${driveLoadingFiles ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearDriveAccessToken();
                      setDriveBackups([]);
                      setDriveFolderId(null);
                      setConfirmDriveRestoreFile(null);
                    }}
                    className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-rose-700 bg-white border border-slate-200 hover:bg-rose-50 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    Disconnect
                  </button>
                </>
              )}

              {cloudProvider === 'onedrive' && oneDriveConnected && (
                <>
                  <button
                    type="button"
                    disabled={oneDriveLoadingFiles}
                    onClick={() => void loadOneDriveFiles()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-800 bg-white hover:bg-blue-50 border border-blue-200 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${oneDriveLoadingFiles ? 'animate-spin' : ''}`}
                    />
                    Refresh
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDisconnectOneDrive()}
                    className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-rose-700 bg-white border border-slate-200 hover:bg-rose-50 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    Disconnect
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Optional Custom Cloud App Inputs */}
          {cloudProvider === 'others' && selectedOtherAppId === 'custom' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={customOtherAppName}
                onChange={(e) => setCustomOtherAppName(e.target.value)}
                placeholder="Cloud App Name (e.g. Nextcloud, DigiBoxx)"
                aria-label="Cloud App Name"
                className="w-full h-10 px-3 text-sm bg-white border border-blue-200 rounded-xl text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="url"
                value={customOtherAppUrl}
                onChange={(e) => setCustomOtherAppUrl(e.target.value)}
                placeholder="Portal URL (Optional)"
                aria-label="Cloud Portal URL"
                className="w-full h-10 px-3 text-sm bg-white border border-blue-200 rounded-xl text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          )}

          {/* Simple 2-Button Primary Actions */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={isCloudBusy || (!needsOneDriveConnect && !anySectionSelected)}
              onClick={() => handleUnifiedCloudBackup()}
              className={`w-full h-12 inline-flex items-center justify-center gap-2 px-4 text-sm font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50 rounded-xl shadow-xs transition-all cursor-pointer ${
                needsOneDriveConnect ? 'col-span-2' : ''
              }`}
            >
              {driveConnecting || driveUploading || oneDriveConnecting || oneDriveUploading ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <CloudUpload className="w-4 h-4 shrink-0" />
              )}
              <span className="truncate">
                {driveConnecting || oneDriveConnecting
                  ? 'Connecting...'
                  : driveUploading || oneDriveUploading
                    ? 'Uploading...'
                    : needsOneDriveConnect
                      ? 'Connect OneDrive'
                      : 'Backup Now'}
              </span>
            </button>

            {cloudProvider === 'google_drive' ? (
              <button
                type="button"
                disabled={driveConnecting || driveLoadingFiles || Boolean(driveRestoringId)}
                onClick={() => void handleStartDriveRecovery()}
                className="w-full h-12 inline-flex items-center justify-center gap-2 px-4 text-sm font-semibold text-emerald-800 bg-white hover:bg-emerald-50 border border-emerald-200 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
              >
                {driveRestoringId || driveLoadingFiles ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <RotateCcw className="w-4 h-4 shrink-0" />
                )}
                <span className="truncate">
                  {driveRestoringId ? 'Restoring...' : 'Restore'}
                </span>
              </button>
            ) : cloudProvider === 'onedrive' && oneDriveConnected ? (
              <button
                type="button"
                disabled={oneDriveLoadingFiles || Boolean(oneDriveRestoringId)}
                onClick={() => void handleStartOneDriveRecovery()}
                className="w-full h-12 inline-flex items-center justify-center gap-2 px-4 text-sm font-semibold text-emerald-800 bg-white hover:bg-emerald-50 border border-emerald-200 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
              >
                {oneDriveRestoringId ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <RotateCcw className="w-4 h-4 shrink-0" />
                )}
                <span className="truncate">
                  {oneDriveRestoringId ? 'Restoring...' : 'Restore'}
                </span>
              </button>
            ) : !needsOneDriveConnect ? (
              <label className="w-full h-12 inline-flex items-center justify-center gap-2 px-4 text-sm font-semibold text-emerald-800 bg-white hover:bg-emerald-50 border border-emerald-200 rounded-xl transition-colors cursor-pointer">
                {providerRestoring && pendingProviderRestore?.provider === cloudProvider ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <RotateCcw className="w-4 h-4 shrink-0" />
                )}
                <span className="truncate">Restore</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  disabled={providerRestoring}
                  onChange={(e) =>
                    void handleSelectProviderRecoveryFile(
                      cloudProvider as 'onedrive' | 'jioaicloud' | 'mega' | 'others',
                      e
                    )
                  }
                  className="hidden"
                />
              </label>
            ) : null}
          </div>

          {renderCollapsibleDataScope()}

          {/* Inline Recovery Confirmation: Google Drive */}
          {cloudProvider === 'google_drive' && driveToken && confirmDriveRestoreFile && (
            <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl p-4 space-y-3">
              <div>
                <p className="text-xs font-bold text-emerald-950">
                  Clinic Data Recovery from Google Drive
                </p>
                <p className="text-xs text-emerald-800 mt-0.5">
                  Only missing products, customers, suppliers, and expenses will be restored. Existing records are never overwritten.
                </p>
              </div>

              {driveBackups.length > 1 ? (
                <div>
                  <label className="block text-[11px] font-semibold text-emerald-900 mb-1">
                    Backup File
                  </label>
                  <select
                    value={confirmDriveRestoreFile.id}
                    disabled={Boolean(driveRestoringId)}
                    onChange={(e) => {
                      const picked = driveBackups.find((f) => f.id === e.target.value);
                      if (picked) setConfirmDriveRestoreFile(picked);
                    }}
                    className="w-full px-3 py-2 text-xs font-mono-num bg-white border border-emerald-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {driveBackups.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({formatCloudDate(f.modifiedTime)}
                        {f.size ? ` · ${formatBytes(Number(f.size))}` : ''})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <p className="text-xs font-mono-num font-semibold text-slate-800 bg-white border border-emerald-200 rounded-lg px-3 py-2 truncate">
                  {confirmDriveRestoreFile.name}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={Boolean(driveRestoringId)}
                  onClick={() => void handleRecoverFromGoogleDrive(confirmDriveRestoreFile)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                >
                  {driveRestoringId === confirmDriveRestoreFile.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="w-3.5 h-3.5" />
                  )}
                  {driveRestoringId === confirmDriveRestoreFile.id
                    ? 'Recovering...'
                    : 'Confirm Recovery'}
                </button>
                <button
                  type="button"
                  disabled={Boolean(driveRestoringId)}
                  onClick={() => setConfirmDriveRestoreFile(null)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Inline Recovery Confirmation: Connected OneDrive */}
          {cloudProvider === 'onedrive' && oneDriveConnected && confirmOneDriveRestoreFile && (
            <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl p-4 space-y-3">
              <div>
                <p className="text-xs font-bold text-emerald-950">
                  Clinic Data Recovery from OneDrive
                </p>
                <p className="text-xs text-emerald-800 mt-0.5">
                  Only missing products, customers, suppliers, and expenses will be restored. Existing records are never overwritten.
                </p>
              </div>

              {oneDriveBackups.length > 1 ? (
                <div>
                  <label className="block text-[11px] font-semibold text-emerald-900 mb-1">
                    Backup File
                  </label>
                  <select
                    value={confirmOneDriveRestoreFile.id}
                    disabled={Boolean(oneDriveRestoringId)}
                    onChange={(e) => {
                      const picked = oneDriveBackups.find((f) => f.id === e.target.value);
                      if (picked) setConfirmOneDriveRestoreFile(picked);
                    }}
                    className="w-full px-3 py-2 text-xs font-mono-num bg-white border border-emerald-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {oneDriveBackups.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({formatCloudDate(f.lastModifiedDateTime)}
                        {f.size ? ` · ${formatBytes(f.size)}` : ''})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <p className="text-xs font-mono-num font-semibold text-slate-800 bg-white border border-emerald-200 rounded-lg px-3 py-2 truncate">
                  {confirmOneDriveRestoreFile.name}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={Boolean(oneDriveRestoringId)}
                  onClick={() => void handleRecoverFromOneDrive(confirmOneDriveRestoreFile)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                >
                  {oneDriveRestoringId === confirmOneDriveRestoreFile.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="w-3.5 h-3.5" />
                  )}
                  {oneDriveRestoringId === confirmOneDriveRestoreFile.id
                    ? 'Recovering...'
                    : 'Confirm Recovery'}
                </button>
                <button
                  type="button"
                  disabled={Boolean(oneDriveRestoringId)}
                  onClick={() => setConfirmOneDriveRestoreFile(null)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Inline Recovery Confirmation: Portable Cloud JSON File */}
          {pendingProviderRestore &&
            pendingProviderRestore.provider !== 'phone' &&
            pendingProviderRestore.provider === cloudProvider && (
              <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl p-4 space-y-3">
                <div>
                  <p className="text-xs font-bold text-emerald-950">
                    Clinic Data Recovery from {activeCloudDisplayName} Backup
                  </p>
                  <p className="text-xs text-emerald-800 mt-0.5">
                    Only missing products, customers, suppliers, and expenses will be restored. Existing records are never overwritten.
                  </p>
                </div>
                <div className="text-xs bg-white border border-emerald-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono-num font-semibold text-slate-800 truncate">
                    {pendingProviderRestore.filename}
                  </span>
                  <span className="text-slate-600 tabular-nums">
                    {pendingProviderRestore.summaryText}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={providerRestoring}
                    onClick={() => void handleConfirmProviderFileRecovery()}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                  >
                    {providerRestoring ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="w-3.5 h-3.5" />
                    )}
                    {providerRestoring ? 'Recovering...' : 'Confirm Recovery'}
                  </button>
                  <button
                    type="button"
                    disabled={providerRestoring}
                    onClick={() => setPendingProviderRestore(null)}
                    className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

          {/* Last Export Summary (Portable Cloud Destinations) */}
          {lastProviderExport[cloudProvider] && (
            <div className="pt-3 border-t border-blue-100 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2 tabular-nums">
              <span className="font-mono-num font-medium text-slate-800 truncate">
                {lastProviderExport[cloudProvider]!.filename}
              </span>
              <span>
                {lastProviderExport[cloudProvider]!.totalRecords.toLocaleString('en-IN')}{' '}
                {lastProviderExport[cloudProvider]!.totalRecords === 1 ? 'record' : 'records'} ·{' '}
                {formatBytes(lastProviderExport[cloudProvider]!.sizeBytes)}
              </span>
            </div>
          )}

          {/* Recent Backups List: Google Drive */}
          {cloudProvider === 'google_drive' && driveToken && (
            <div className="pt-3 border-t border-blue-100 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span className="font-bold text-slate-800">Recent Backups</span>
                <span className="tabular-nums">{driveBackups.length} file(s)</span>
              </div>

              {driveLoadingFiles ? (
                <p className="text-xs text-slate-500 py-2">Loading Google Drive backups...</p>
              ) : driveBackups.length === 0 ? (
                <p className="text-xs text-slate-500 py-2">No backups uploaded yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 bg-white border border-blue-100 rounded-xl">
                  {driveBackups.slice(0, 8).map((file) => (
                    <div
                      key={file.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-mono-num font-medium text-slate-900 truncate">
                          {file.name}
                        </p>
                        <p className="text-slate-500 tabular-nums mt-0.5">
                          {formatCloudDate(file.modifiedTime)}
                          {file.size ? ` · ${formatBytes(Number(file.size))}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={Boolean(driveRestoringId)}
                          onClick={() => setConfirmDriveRestoreFile(file)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                        >
                          {driveRestoringId === file.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <RotateCcw className="w-3 h-3" />
                          )}
                          {driveRestoringId === file.id ? 'Recovering...' : 'Recovery'}
                        </button>
                        {file.webViewLink && (
                          <a
                            href={file.webViewLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
                          >
                            Open
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Recent Backups List: OneDrive */}
          {cloudProvider === 'onedrive' && oneDriveConnected && (
            <div className="pt-3 border-t border-blue-100 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span className="font-bold text-slate-800">Recent Backups</span>
                <span className="tabular-nums">{oneDriveBackups.length} file(s)</span>
              </div>

              {oneDriveLoadingFiles ? (
                <p className="text-xs text-slate-500 py-2">Loading OneDrive backups...</p>
              ) : oneDriveBackups.length === 0 ? (
                <p className="text-xs text-slate-500 py-2">No backups uploaded yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 bg-white border border-blue-100 rounded-xl">
                  {oneDriveBackups.slice(0, 8).map((file) => (
                    <div
                      key={file.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-mono-num font-medium text-slate-900 truncate">
                          {file.name}
                        </p>
                        <p className="text-slate-500 tabular-nums mt-0.5">
                          {formatCloudDate(file.lastModifiedDateTime)}
                          {file.size ? ` · ${formatBytes(file.size)}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={Boolean(oneDriveRestoringId)}
                          onClick={() => setConfirmOneDriveRestoreFile(file)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                        >
                          {oneDriveRestoringId === file.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <RotateCcw className="w-3 h-3" />
                          )}
                          {oneDriveRestoringId === file.id ? 'Recovering...' : 'Recovery'}
                        </button>
                        {file.webUrl && (
                          <a
                            href={file.webUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
                          >
                            Open
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* SIMPLIFIED PHONE BACKUP CARD                                      */}
      {/* ================================================================= */}
      {channel === 'phone' && (
        <div className="border border-emerald-200/90 bg-gradient-to-b from-emerald-50/45 via-white to-white rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
              {lang === 'te' ? 'ఫోన్ బ్యాకప్' : 'Phone Storage'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Device Downloads · JSON backup &amp; restore
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={busy || providerRestoring || !anySectionSelected}
              onClick={() => void handleDownloadToPhone()}
              className="w-full h-12 inline-flex items-center justify-center gap-2 px-4 text-sm font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 disabled:opacity-50 rounded-xl shadow-xs transition-all cursor-pointer"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span className="truncate">Backup Now</span>
            </button>

            <label className="w-full h-12 inline-flex items-center justify-center gap-2 px-4 text-sm font-semibold text-emerald-800 bg-white hover:bg-emerald-50 border border-emerald-200 rounded-xl transition-colors cursor-pointer">
              {providerRestoring && pendingProviderRestore?.provider === 'phone' ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <RotateCcw className="w-4 h-4 shrink-0" />
              )}
              <span className="truncate">Restore</span>
              <input
                type="file"
                accept="application/json,.json"
                disabled={providerRestoring}
                onChange={(e) => void handleSelectProviderRecoveryFile('phone', e)}
                className="hidden"
              />
            </label>
          </div>

          {renderCollapsibleDataScope()}

          {pendingProviderRestore?.provider === 'phone' && (
            <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl p-4 space-y-3">
              <div>
                <p className="text-xs font-bold text-emerald-950">
                  Clinic Data Recovery from Phone Backup
                </p>
                <p className="text-xs text-emerald-800 mt-0.5">
                  Only missing products, customers, suppliers, and expenses will be restored. Existing records are never overwritten.
                </p>
              </div>
              <div className="text-xs bg-white border border-emerald-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono-num font-semibold text-slate-800 truncate">
                  {pendingProviderRestore.filename}
                </span>
                <span className="text-slate-600 tabular-nums">
                  {pendingProviderRestore.summaryText}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={providerRestoring}
                  onClick={() => void handleConfirmProviderFileRecovery()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                >
                  {providerRestoring ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="w-3.5 h-3.5" />
                  )}
                  {providerRestoring ? 'Recovering...' : 'Confirm Recovery'}
                </button>
                <button
                  type="button"
                  disabled={providerRestoring}
                  onClick={() => setPendingProviderRestore(null)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {lastPhoneExport && (
            <div className="pt-3 border-t border-emerald-100 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2 tabular-nums">
              <span className="font-mono-num font-medium text-slate-800 truncate">
                {lastPhoneExport.filename}
              </span>
              <span>
                {lastPhoneExport.totalRecords.toLocaleString('en-IN')}{' '}
                {lastPhoneExport.totalRecords === 1 ? 'record' : 'records'} ·{' '}
                {formatBytes(lastPhoneExport.sizeBytes)}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
