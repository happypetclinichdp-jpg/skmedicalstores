import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import {
  doc,
  enableNetwork,
  Firestore,
  FirestoreSettings,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  setLogLevel,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

const firestoreDatabaseId = (
  firebaseConfig as { firestoreDatabaseId?: string }
).firestoreDatabaseId;

function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    // Cross-origin frame access throws SecurityError -> definitely inside an iframe
    return true;
  }
}

function createOfflineCapableFirestore(): Firestore {
  const isBrowser = typeof window !== 'undefined';
  // Use adaptive WebChannel with automatic long-polling fallback so Firestore
  // connects quickly where streaming works and falls back cleanly on proxies.
  const transportSettings: FirestoreSettings = isBrowser
    ? {
        experimentalAutoDetectLongPolling: true,
      }
    : {};

  const initWithSettings = (settings: FirestoreSettings): Firestore =>
    firestoreDatabaseId
      ? initializeFirestore(app, settings, firestoreDatabaseId)
      : initializeFirestore(app, settings);

  if (isBrowser) {
    // Inside embedded preview iframes (e.g. mobile Chat/Preview tab switching),
    // IndexedDB persistence leases frequently stall across frame reloads and
    // trigger Firestore's 10-second watch stream timeout. Use fast memoryLocalCache
    // in embedded iframes and full multi-tab persistentLocalCache in standalone/PWA.
    const preferMemoryCache = isEmbeddedIframe() || typeof indexedDB === 'undefined';
    if (!preferMemoryCache) {
      try {
        return initWithSettings({
          ...transportSettings,
          localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
        });
      } catch {
        // Fall through to memory cache
      }
    }

    try {
      return initWithSettings({
        ...transportSettings,
        localCache: memoryLocalCache(),
      });
    } catch {
      // Firestore instance was already initialized for this app/database
    }
  } else {
    try {
      return initWithSettings(transportSettings);
    } catch {
      // Firestore instance was already initialized
    }
  }

  return firestoreDatabaseId
    ? getFirestore(app, firestoreDatabaseId)
    : getFirestore(app);
}

// Suppress internal SDK console errors for transient Watch/WebChannel drops on mobile/iframe networks;
// real permission, config, and validation failures are surfaced via handleFirestoreError and testConnection.
setLogLevel('silent');

export const db = createOfflineCapableFirestore();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export const GOOGLE_DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.activity',
  'https://www.googleapis.com/auth/drive.activity.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.apps.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.install',
  'https://www.googleapis.com/auth/drive.meet.readonly',
  'https://www.googleapis.com/auth/drive.metadata',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/drive.photos.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.scripts',
] as const;

export const GOOGLE_CONTACTS_SCOPES = [
  'https://www.googleapis.com/auth/contacts',
] as const;

export const GOOGLE_CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
] as const;

export const GOOGLE_WORKSPACE_SCOPES = [
  ...GOOGLE_DRIVE_SCOPES,
  ...GOOGLE_CONTACTS_SCOPES,
  ...GOOGLE_CALENDAR_SCOPES,
] as const;

const googleWorkspaceProvider = new GoogleAuthProvider();
GOOGLE_WORKSPACE_SCOPES.forEach((scope) => {
  googleWorkspaceProvider.addScope(scope);
});

// In-memory only cache for Google Workspace OAuth access token (never stored in localStorage/sessionStorage)
let cachedWorkspaceAccessToken: string | null = null;
const workspaceTokenListeners = new Set<(token: string | null) => void>();

function notifyWorkspaceTokenListeners() {
  workspaceTokenListeners.forEach((listener) => listener(cachedWorkspaceAccessToken));
}

onAuthStateChanged(auth, (user: User | null) => {
  if (!user && cachedWorkspaceAccessToken !== null) {
    cachedWorkspaceAccessToken = null;
    notifyWorkspaceTokenListeners();
  }
});

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceAccessToken;
}

export function clearWorkspaceAccessToken(): void {
  cachedWorkspaceAccessToken = null;
  notifyWorkspaceTokenListeners();
}

export function subscribeWorkspaceAccessToken(
  listener: (token: string | null) => void
): () => void {
  workspaceTokenListeners.add(listener);
  return () => {
    workspaceTokenListeners.delete(listener);
  };
}

export async function connectGoogleWorkspaceWithPopup(): Promise<{
  user: User;
  accessToken: string;
}> {
  const result = await signInWithPopup(auth, googleWorkspaceProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Could not obtain Google Workspace access token from Google Sign-In.');
  }
  cachedWorkspaceAccessToken = credential.accessToken;
  notifyWorkspaceTokenListeners();
  return { user: result.user, accessToken: cachedWorkspaceAccessToken };
}

// Backwards-compatible Drive aliases sharing the same in-memory Workspace token
export const getDriveAccessToken = getWorkspaceAccessToken;
export const clearDriveAccessToken = clearWorkspaceAccessToken;
export const subscribeDriveAccessToken = subscribeWorkspaceAccessToken;
export const connectGoogleDriveWithPopup = connectGoogleWorkspaceWithPopup;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function isTransientOfflineError(error: unknown): boolean {
  if (!error) return false;
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '').toLowerCase()
      : '';
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    code === 'unavailable' ||
    msg.includes('the client is offline') ||
    msg.includes('could not reach cloud firestore') ||
    msg.includes('unavailable')
  );
}

async function isFirestoreConfigValidViaRest(): Promise<'valid' | 'invalid' | 'unreachable'> {
  const projectId = (firebaseConfig as { projectId?: string }).projectId;
  const apiKey = (firebaseConfig as { apiKey?: string }).apiKey;
  if (!projectId || !apiKey || typeof fetch !== 'function') {
    return !projectId || !apiKey ? 'invalid' : 'unreachable';
  }
  const databaseId = firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/test/connection?key=${encodeURIComponent(apiKey)}`;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer =
    controller && typeof window !== 'undefined'
      ? window.setTimeout(() => controller.abort(), 6000)
      : null;
  try {
    const resp = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller?.signal,
    });
    if (resp.status === 400 || resp.status === 404) {
      return 'invalid';
    }
    if (resp.status === 200 || resp.status === 401 || resp.status === 403) {
      return 'valid';
    }
    return 'unreachable';
  } catch {
    return 'unreachable';
  } finally {
    if (timer !== null && typeof window !== 'undefined') {
      window.clearTimeout(timer);
    }
  }
}

async function testConnection() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }
  const attempt = async () => {
    await getDocFromServer(doc(db, 'test', 'connection'));
  };
  try {
    await attempt();
  } catch (error) {
    const stillOnline = typeof navigator === 'undefined' || navigator.onLine;
    if (stillOnline && isTransientOfflineError(error)) {
      // Retry once after a brief pause and reset network state in case Watch stalled on load
      await new Promise((resolve) => setTimeout(resolve, 2500));
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      try {
        await enableNetwork(db).catch(() => {});
        await attempt();
      } catch (retryError) {
        const onlineAfterRetry = typeof navigator === 'undefined' || navigator.onLine;
        const msg =
          retryError instanceof Error
            ? retryError.message.toLowerCase()
            : String(retryError).toLowerCase();
        if (onlineAfterRetry && msg.includes('the client is offline')) {
          const restStatus = await isFirestoreConfigValidViaRest();
          if (restStatus === 'invalid') {
            console.error('Please check your Firebase configuration.');
          } else if (restStatus === 'valid') {
            void enableNetwork(db).catch(() => {});
          }
        }
      }
    }
  }
}

function scheduleConnectionCheck() {
  if (typeof window === 'undefined') return;
  window.addEventListener('online', () => {
    void enableNetwork(db).catch(() => {});
  });
  const run = () => {
    window.setTimeout(() => {
      void testConnection();
    }, 500);
  };
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        document.removeEventListener('visibilitychange', onVisible);
        run();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return;
  }
  run();
}

scheduleConnectionCheck();
