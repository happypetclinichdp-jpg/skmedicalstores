import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Contact,
  DownloadCloud,
  Edit3,
  Loader2,
  LogOut,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UploadCloud,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import {
  clearWorkspaceAccessToken,
  connectGoogleWorkspaceWithPopup,
  getWorkspaceAccessToken,
  subscribeWorkspaceAccessToken,
} from '../firebase';
import { useGoogleContactsSync } from '../hooks/useGoogleContactsSync';
import { t } from '../i18n/translations';
import {
  createGoogleContactFromCustomer,
  enqueueCustomersBatchForGoogleContactsSync,
  markCustomerSyncedWithGoogle,
  primeGoogleContactPhoneIndex,
  setGoogleContactsAutoSyncEnabled,
  subscribeGoogleContactsSyncCompleted,
  toSyncableCustomerSnapshot,
} from '../services/googleContactsSyncService';
import { saveCustomer } from '../services/shopService';
import { ANIMAL_CATEGORIES, Customer } from '../types';

interface GooglePerson {
  resourceName: string;
  etag?: string;
  names?: Array<{ displayName?: string; givenName?: string; familyName?: string }>;
  phoneNumbers?: Array<{ value?: string; type?: string }>;
  emailAddresses?: Array<{ value?: string; type?: string }>;
  addresses?: Array<{ formattedValue?: string; city?: string; streetAddress?: string }>;
  organizations?: Array<{ name?: string; title?: string }>;
  biographies?: Array<{ value?: string }>;
  photos?: Array<{ url?: string }>;
}

interface ContactFormDraft {
  givenName: string;
  familyName: string;
  phone: string;
  email: string;
  organization: string;
  address: string;
  notes: string;
}

type ContactsSubTab = 'google' | 'clinic_sync';

type PendingContactMutation =
  | { type: 'create'; draft: ContactFormDraft }
  | { type: 'update'; person: GooglePerson; draft: ContactFormDraft }
  | { type: 'delete'; person: GooglePerson }
  | { type: 'sync_customer'; customer: Customer }
  | { type: 'sync_all_unsynced'; customers: Customer[] }
  | { type: 'enable_auto_sync' };

const PERSON_FIELDS = 'names,phoneNumbers,emailAddresses,addresses,organizations,biographies,photos';

function extractLast10Digits(raw?: string): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

function getDisplayName(person: GooglePerson): string {
  const n = person.names?.[0];
  if (n?.displayName) return n.displayName;
  const combined = `${n?.givenName || ''} ${n?.familyName || ''}`.trim();
  if (combined) return combined;
  return person.phoneNumbers?.[0]?.value || person.emailAddresses?.[0]?.value || 'Unnamed Contact';
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function GoogleContactsView({ embedded = false }: { embedded?: boolean } = {}) {
  const { shop, operator, lang, customers } = useShop();
  const googleSync = useGoogleContactsSync(shop?.id, shop?.shopName);

  const [accessToken, setAccessToken] = useState<string | null>(() => getWorkspaceAccessToken());
  const [connecting, setConnecting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [subTab, setSubTab] = useState<ContactsSubTab>('google');
  const [contacts, setContacts] = useState<GooglePerson[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Add / Edit Google Contact modal
  const [editorMode, setEditorMode] = useState<{ mode: 'create' } | { mode: 'edit'; person: GooglePerson } | null>(null);
  const [draft, setDraft] = useState<ContactFormDraft>({
    givenName: '',
    familyName: '',
    phone: '',
    email: '',
    organization: '',
    address: '',
    notes: '',
  });

  // Import Google Contact -> Clinic Customer modal
  const [importTarget, setImportTarget] = useState<GooglePerson | null>(null);
  const [importName, setImportName] = useState('');
  const [importMobile, setImportMobile] = useState('');
  const [importVillage, setImportVillage] = useState('');
  const [importAnimalCategory, setImportAnimalCategory] = useState<string>(ANIMAL_CATEGORIES[0]);
  const [importAnimalDetails, setImportAnimalDetails] = useState('');
  const [importingToClinic, setImportingToClinic] = useState(false);

  // Mandatory explicit confirmation dialog for ALL mutating / destructive Google Contacts API calls
  const [pendingMutation, setPendingMutation] = useState<PendingContactMutation | null>(null);
  const [executingMutation, setExecutingMutation] = useState(false);

  useEffect(() => {
    return subscribeWorkspaceAccessToken((token) => {
      setAccessToken(token);
      if (!token) {
        setContacts([]);
      }
    });
  }, []);

  const showBanner = useCallback((kind: 'ok' | 'err', text: string) => {
    setBanner({ kind, text });
    window.setTimeout(() => {
      setBanner((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const handleUnauthorized = useCallback(
    (status?: number) => {
      clearWorkspaceAccessToken();
      setAuthError(
        status === 403
          ? lang === 'te'
            ? 'Google Contacts అనుమతి అవసరం. దయచేసి మళ్ళీ Google తో సైన్ ఇన్ చేసి Contacts అనుమతి ఇవ్వండి.'
            : 'Google Contacts permission is required. Please sign in with Google again and grant Contacts access.'
          : lang === 'te'
            ? 'గూగుల్ సెషన్ గడువు ముగిసింది. దయచేసి మళ్ళీ సైన్ ఇన్ చేయండి.'
            : 'Your Google session expired. Please sign in with Google again.'
      );
    },
    [lang]
  );

  const loadContacts = useCallback(
    async (tokenOverride?: string) => {
      const token = tokenOverride || accessToken;
      if (!token) return;

      setLoadingContacts(true);
      setAuthError(null);
      try {
        const params = new URLSearchParams({
          personFields: PERSON_FIELDS,
          pageSize: '100',
          sortOrder: 'FIRST_NAME_ASCENDING',
        });
        const res = await fetch(
          `https://people.googleapis.com/v1/people/me/connections?${params.toString()}`,
          {
            headers: { Authorization: `Bearer ${token}` },
          }
        );

        if (res.status === 401 || res.status === 403) {
          handleUnauthorized(res.status);
          return;
        }
        if (!res.ok) {
          throw new Error(`Unable to load Google Contacts (${res.status}).`);
        }
        const data = (await res.json()) as { connections?: GooglePerson[] };
        const loaded = Array.isArray(data.connections) ? data.connections : [];
        setContacts(loaded);
        primeGoogleContactPhoneIndex(loaded);
      } catch (err) {
        showBanner(
          'err',
          err instanceof Error ? err.message : 'Unable to load Google Contacts.'
        );
      } finally {
        setLoadingContacts(false);
      }
    },
    [accessToken, handleUnauthorized, showBanner]
  );

  useEffect(() => {
    if (accessToken) {
      void loadContacts(accessToken);
    }
  }, [accessToken, loadContacts]);

  // Refresh contacts list smoothly when background sync adds a new customer
  useEffect(() => {
    if (!accessToken) return;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const unsub = subscribeGoogleContactsSyncCompleted(({ status }) => {
      if (status === 'synced') {
        if (refreshTimer) clearTimeout(refreshTimer);
        refreshTimer = setTimeout(() => {
          void loadContacts(accessToken);
        }, 600);
      }
    });
    return () => {
      unsub();
      if (refreshTimer) clearTimeout(refreshTimer);
    };
  }, [accessToken, loadContacts]);

  const handleConnectGoogle = async () => {
    setConnecting(true);
    setAuthError(null);
    try {
      const { accessToken: freshToken } = await connectGoogleWorkspaceWithPopup();
      setAccessToken(freshToken);
      await loadContacts(freshToken);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Google Sign-In was cancelled or failed. Please try again.'
      );
    } finally {
      setConnecting(false);
    }
  };

  // Sets for cross-matching between Clinic Customers (Firestore) and Google Contacts
  const clinicPhonesSet = useMemo(() => {
    const set = new Set<string>();
    customers.forEach((c) => {
      if (c.status === 'active') {
        const last10 = extractLast10Digits(c.mobile);
        if (last10.length >= 10) set.add(last10);
      }
    });
    return set;
  }, [customers]);

  const googlePhonesSet = useMemo(() => {
    const set = new Set<string>();
    contacts.forEach((p) => {
      p.phoneNumbers?.forEach((pn) => {
        const last10 = extractLast10Digits(pn.value);
        if (last10.length >= 10) set.add(last10);
      });
    });
    return set;
  }, [contacts]);

  const filteredContacts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter((person) => {
      const name = getDisplayName(person).toLowerCase();
      const phoneMatch = person.phoneNumbers?.some((p) => (p.value || '').toLowerCase().includes(q));
      const emailMatch = person.emailAddresses?.some((e) => (e.value || '').toLowerCase().includes(q));
      const orgMatch = person.organizations?.some((o) => (o.name || '').toLowerCase().includes(q));
      const addrMatch = person.addresses?.some((a) => (a.formattedValue || '').toLowerCase().includes(q));
      return name.includes(q) || phoneMatch || emailMatch || orgMatch || addrMatch;
    });
  }, [contacts, searchQuery]);

  const activeClinicCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customers
      .filter((c) => c.status === 'active')
      .filter((c) => {
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.mobile.includes(q) ||
          c.villageTown.toLowerCase().includes(q)
        );
      });
  }, [customers, searchQuery]);

  const unsyncedClinicCustomers = useMemo(() => {
    return customers.filter((c) => {
      if (c.status !== 'active') return false;
      const last10 = extractLast10Digits(c.mobile);
      return last10.length >= 10 && !googlePhonesSet.has(last10);
    });
  }, [customers, googlePhonesSet]);

  const unsyncedClinicCount = unsyncedClinicCustomers.length;

  const openCreateModal = () => {
    setDraft({
      givenName: '',
      familyName: '',
      phone: '',
      email: '',
      organization: '',
      address: '',
      notes: '',
    });
    setEditorMode({ mode: 'create' });
  };

  const openEditModal = (person: GooglePerson) => {
    const n = person.names?.[0];
    setDraft({
      givenName: n?.givenName || n?.displayName || '',
      familyName: n?.familyName || '',
      phone: person.phoneNumbers?.[0]?.value || '',
      email: person.emailAddresses?.[0]?.value || '',
      organization: person.organizations?.[0]?.name || '',
      address: person.addresses?.[0]?.formattedValue || '',
      notes: person.biographies?.[0]?.value || '',
    });
    setEditorMode({ mode: 'edit', person });
  };

  const handleEditorSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.givenName.trim() && !draft.phone.trim()) {
      showBanner('err', 'Please enter at least a name or phone number.');
      return;
    }
    if (!editorMode) return;
    if (editorMode.mode === 'create') {
      setPendingMutation({ type: 'create', draft: { ...draft } });
    } else {
      setPendingMutation({ type: 'update', person: editorMode.person, draft: { ...draft } });
    }
    setEditorMode(null);
  };

  const openImportModal = (person: GooglePerson) => {
    setImportTarget(person);
    setImportName(getDisplayName(person));
    setImportMobile(extractLast10Digits(person.phoneNumbers?.[0]?.value));
    setImportVillage(
      person.addresses?.[0]?.city || person.addresses?.[0]?.formattedValue || ''
    );
    setImportAnimalCategory(ANIMAL_CATEGORIES[0]);
    setImportAnimalDetails(person.biographies?.[0]?.value || '');
  };

  const handleConfirmImportToClinic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop || !operator || !importTarget) return;
    const digits = extractLast10Digits(importMobile);
    if (digits.length < 10) {
      showBanner('err', 'Please enter a valid 10-digit mobile number to save as a clinic customer.');
      return;
    }
    setImportingToClinic(true);
    try {
      const savedId = await saveCustomer(shop, operator, {
        name: importName.trim(),
        mobile: digits,
        villageTown: importVillage.trim() || 'Local',
        address: importTarget.addresses?.[0]?.formattedValue || '',
        animalCategory: importAnimalCategory,
        animalDetails: importAnimalDetails.trim(),
      });
      markCustomerSyncedWithGoogle(
        shop.id,
        {
          id: savedId,
          name: importName.trim(),
          mobile: digits,
          villageTown: importVillage.trim() || 'Local',
          address: importTarget.addresses?.[0]?.formattedValue || '',
          animalCategory: importAnimalCategory,
          animalDetails: importAnimalDetails.trim(),
        },
        importTarget.resourceName,
        'already_in_google'
      );
      setImportTarget(null);
      showBanner('ok', `Imported "${importName.trim()}" into your clinic Customer Directory.`);
    } catch (err) {
      showBanner('err', err instanceof Error ? err.message : 'Unable to import customer.');
    } finally {
      setImportingToClinic(false);
    }
  };

  // Executes Google Contacts API mutations ONLY after explicit confirmation modal approval
  const handleConfirmGoogleMutation = async () => {
    if (!pendingMutation || !accessToken) return;

    setExecutingMutation(true);
    try {
      if (pendingMutation.type === 'create') {
        const d = pendingMutation.draft;
        const body: Record<string, unknown> = {
          names: [{ givenName: d.givenName.trim(), familyName: d.familyName.trim() }],
        };
        if (d.phone.trim()) body.phoneNumbers = [{ value: d.phone.trim(), type: 'mobile' }];
        if (d.email.trim()) body.emailAddresses = [{ value: d.email.trim(), type: 'work' }];
        if (d.organization.trim()) body.organizations = [{ name: d.organization.trim() }];
        if (d.address.trim()) body.addresses = [{ formattedValue: d.address.trim() }];
        if (d.notes.trim()) body.biographies = [{ value: d.notes.trim(), contentType: 'TEXT_PLAIN' }];

        const res = await fetch('https://people.googleapis.com/v1/people:createContact', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
        });
        if (res.status === 401 || res.status === 403) {
          handleUnauthorized(res.status);
          return;
        }
        if (!res.ok) {
          throw new Error(`Unable to create contact (${res.status}).`);
        }
        showBanner('ok', `Created "${d.givenName.trim()} ${d.familyName.trim()}" in Google Contacts.`);
      } else if (pendingMutation.type === 'update') {
        const d = pendingMutation.draft;
        const person = pendingMutation.person;
        const body: Record<string, unknown> = {
          etag: person.etag,
          names: [{ givenName: d.givenName.trim(), familyName: d.familyName.trim() }],
          phoneNumbers: d.phone.trim() ? [{ value: d.phone.trim(), type: 'mobile' }] : [],
          emailAddresses: d.email.trim() ? [{ value: d.email.trim(), type: 'work' }] : [],
          organizations: d.organization.trim() ? [{ name: d.organization.trim() }] : [],
          addresses: d.address.trim() ? [{ formattedValue: d.address.trim() }] : [],
          biographies: d.notes.trim()
            ? [{ value: d.notes.trim(), contentType: 'TEXT_PLAIN' }]
            : [],
        };

        const res = await fetch(
          `https://people.googleapis.com/v1/${person.resourceName}:updateContact?updatePersonFields=${encodeURIComponent(
            'names,phoneNumbers,emailAddresses,addresses,organizations,biographies'
          )}`,
          {
            method: 'PATCH',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(body),
          }
        );
        if (res.status === 401 || res.status === 403) {
          handleUnauthorized(res.status);
          return;
        }
        if (!res.ok) {
          throw new Error(`Unable to update contact (${res.status}).`);
        }
        showBanner('ok', `Updated "${d.givenName.trim()} ${d.familyName.trim()}" in Google Contacts.`);
      } else if (pendingMutation.type === 'delete') {
        const person = pendingMutation.person;
        const res = await fetch(
          `https://people.googleapis.com/v1/${person.resourceName}:deleteContact`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${accessToken}` },
          }
        );
        if (res.status === 401 || res.status === 403) {
          handleUnauthorized(res.status);
          return;
        }
        if (!res.ok && res.status !== 204) {
          throw new Error(`Unable to delete contact (${res.status}).`);
        }
        showBanner('ok', `Deleted "${getDisplayName(person)}" from Google Contacts.`);
      } else if (pendingMutation.type === 'sync_customer') {
        const c = pendingMutation.customer;
        const snapshot = toSyncableCustomerSnapshot(c);
        const result = await createGoogleContactFromCustomer(
          accessToken,
          snapshot,
          shop?.shopName
        );
        if (result.unauthorizedStatus) {
          handleUnauthorized(result.unauthorizedStatus);
          return;
        }
        if (!result.ok) {
          throw new Error(result.error || 'Unable to save contact to Google Contacts.');
        }
        if (shop) {
          markCustomerSyncedWithGoogle(shop.id, snapshot, result.resourceName, 'synced');
        }
        showBanner('ok', `Saved "${c.name}" to your Google Contacts.`);
      } else if (pendingMutation.type === 'sync_all_unsynced') {
        if (shop) {
          const count = enqueueCustomersBatchForGoogleContactsSync(
            shop.id,
            pendingMutation.customers.map(toSyncableCustomerSnapshot),
            shop.shopName
          );
          showBanner(
            'ok',
            `Started background sync for ${count} clinic customer${count === 1 ? '' : 's'} to Google Contacts.`
          );
        }
        setPendingMutation(null);
        return;
      } else if (pendingMutation.type === 'enable_auto_sync') {
        if (shop) {
          setGoogleContactsAutoSyncEnabled(shop.id, true);
          showBanner(
            'ok',
            'Background auto-sync enabled. New clinic customers will automatically be added to Google Contacts.'
          );
        }
        setPendingMutation(null);
        return;
      }

      setPendingMutation(null);
      await loadContacts();
    } catch (err) {
      showBanner('err', err instanceof Error ? err.message : 'Google Contacts operation failed.');
    } finally {
      setExecutingMutation(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          {embedded ? (
            <>
              <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
                <span className="w-8 h-8 rounded-lg bg-teal-600 text-white flex items-center justify-center shrink-0">
                  <Contact className="w-4 h-4" />
                </span>
                {t(lang, 'googleContactsTitle')}
              </h2>
              <p className="text-xs text-slate-500 mt-1">{t(lang, 'googleContactsSubtitle')}</p>
            </>
          ) : (
            <>
              <h1 className="font-display text-2xl font-bold text-slate-900 flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-teal-600 text-white flex items-center justify-center shrink-0">
                  <Contact className="w-5 h-5" />
                </span>
                {t(lang, 'googleContactsTitle')}
              </h1>
              <p className="text-sm text-slate-500 mt-1">{t(lang, 'googleContactsSubtitle')}</p>
            </>
          )}
        </div>

        {accessToken && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {lang === 'te' ? 'కొత్త కాంటాక్ట్' : 'New Google Contact'}
            </button>
            <button
              type="button"
              onClick={() => void loadContacts()}
              disabled={loadingContacts}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingContacts ? 'animate-spin' : ''}`} />
              {lang === 'te' ? 'రిఫ్రెష్' : 'Refresh'}
            </button>
            <button
              type="button"
              onClick={() => clearWorkspaceAccessToken()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-rose-700 bg-white border border-slate-200 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              {lang === 'te' ? 'డిస్‌కనెక్ట్' : 'Disconnect'}
            </button>
          </div>
        )}
      </div>

      {banner && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between ${
            banner.kind === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span className="flex items-center gap-2">
            {banner.kind === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
            )}
            {banner.text}
          </span>
          <button type="button" onClick={() => setBanner(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Unauthenticated State */}
      {!accessToken ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 max-w-xl mx-auto text-center space-y-5 shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-teal-50 border border-teal-200 text-teal-600 flex items-center justify-center mx-auto">
            <Contact className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <h2 className="font-display text-xl font-bold text-slate-900">
              {lang === 'te' ? 'గూగుల్ కాంటాక్ట్స్ కనెక్ట్ చేయండి' : 'Connect Your Google Contacts'}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {lang === 'te'
                ? 'కాంటాక్ట్‌లను ఇంపోర్ట్ మరియు సింక్ చేయడానికి Google తో సైన్ ఇన్ చేయండి.'
                : 'Sign in with Google to import and sync contacts.'}
            </p>
          </div>

          {authError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {authError}
            </div>
          )}

          {/* Official-style Sign in with Google button */}
          <div className="flex justify-center pt-1">
            <button
              type="button"
              onClick={() => void handleConnectGoogle()}
              disabled={connecting}
              className="inline-flex items-center gap-3 px-5 py-2.5 bg-white hover:bg-slate-50 text-slate-800 font-medium text-sm border border-slate-300 rounded-lg shadow-xs transition-colors disabled:opacity-60 cursor-pointer"
            >
              {connecting ? (
                <Loader2 className="w-5 h-5 animate-spin text-teal-600" />
              ) : (
                <svg
                  version="1.1"
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 48 48"
                  className="w-5 h-5 shrink-0"
                  aria-hidden="true"
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                  <path fill="none" d="M0 0h48v48H0z" />
                </svg>
              )}
              <span>Sign in with Google</span>
            </button>
          </div>

          <p className="text-[11px] text-slate-600">
            {lang === 'te'
              ? 'మీ అనుమతి లేకుండా ఏ కాంటాక్ట్ మార్చబడదు లేదా తొలగించబడదు.'
              : 'Your Google access token is kept strictly in memory for this session. Creating, editing, or deleting any contact always asks for your confirmation.'}
          </p>
        </div>
      ) : (
        <>
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {lang === 'te' ? 'గూగుల్ కాంటాక్ట్స్' : 'Google Contacts'}
              </p>
              <p className="font-mono-num text-2xl font-bold text-teal-700 mt-1">
                {contacts.length}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {lang === 'te' ? 'క్లినిక్ కస్టమర్లు' : 'Clinic Customers'}
              </p>
              <p className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
                {customers.filter((c) => c.status === 'active').length}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {lang === 'te' ? 'సింక్ అయినవి' : 'Matched in Clinic'}
              </p>
              <p className="font-mono-num text-2xl font-bold text-emerald-700 mt-1">
                {
                  contacts.filter((p) =>
                    p.phoneNumbers?.some((pn) => clinicPhonesSet.has(extractLast10Digits(pn.value)))
                  ).length
                }
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {lang === 'te' ? 'సింక్ చేయవలసినవి' : 'Ready to Save to Google'}
              </p>
              <p className="font-mono-num text-2xl font-bold text-amber-700 mt-1">
                {unsyncedClinicCount}
              </p>
            </div>
          </div>

          {/* Search & Mode Toggle */}
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-col md:flex-row md:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  subTab === 'google'
                    ? lang === 'te'
                      ? 'పేరు, ఫోన్ నంబర్, ఇమెయిల్ లేదా గ్రామం ద్వారా వెతకండి...'
                      : 'Search Google Contacts by name, phone, email, or village...'
                    : lang === 'te'
                      ? 'క్లినిక్ కస్టమర్లను వెతకండి...'
                      : 'Search clinic customers to save to Google Contacts...'
                }
                className="w-full pl-10 pr-4 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div
              role="tablist"
              aria-label="Google contacts view"
              className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-xl shrink-0"
            >
              <button
                type="button"
                role="tab"
                aria-selected={subTab === 'google'}
                onClick={() => setSubTab('google')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                  subTab === 'google'
                    ? 'bg-white text-teal-800 shadow-xs ring-1 ring-slate-200/80'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Contact
                  className={`w-3.5 h-3.5 shrink-0 ${
                    subTab === 'google' ? 'text-teal-700' : 'text-slate-500'
                  }`}
                />
                <span>{lang === 'te' ? 'గూగుల్ కాంటాక్ట్స్' : 'Google Contacts'}</span>
                <span
                  className={`font-mono-num tabular-nums text-[11px] ${
                    subTab === 'google' ? 'text-teal-700' : 'text-slate-500'
                  }`}
                >
                  ({contacts.length})
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={subTab === 'clinic_sync'}
                onClick={() => setSubTab('clinic_sync')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                  subTab === 'clinic_sync'
                    ? 'bg-white text-teal-800 shadow-xs ring-1 ring-slate-200/80'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users
                  className={`w-3.5 h-3.5 shrink-0 ${
                    subTab === 'clinic_sync' ? 'text-teal-700' : 'text-slate-500'
                  }`}
                />
                <span>{lang === 'te' ? 'క్లినిక్ → గూగుల్ సింక్' : 'Clinic → Google Sync'}</span>
                <span
                  className={`font-mono-num tabular-nums text-[11px] ${
                    subTab === 'clinic_sync' ? 'text-teal-700' : 'text-slate-500'
                  }`}
                >
                  ({unsyncedClinicCount})
                </span>
              </button>
            </div>
          </div>

          {/* Sub-Tab 1: Google Contacts List */}
          {subTab === 'google' ? (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              {loadingContacts && contacts.length === 0 ? (
                <div className="p-12 flex flex-col items-center justify-center gap-2 text-slate-500">
                  <Loader2 className="w-6 h-6 animate-spin text-teal-600" />
                  <p className="text-xs">Loading Google Contacts...</p>
                </div>
              ) : filteredContacts.length === 0 ? (
                <div className="p-12 text-center space-y-2">
                  <Contact className="w-9 h-9 text-slate-400 mx-auto" />
                  <p className="text-sm font-semibold text-slate-700">
                    {lang === 'te' ? 'కాంటాక్ట్స్ కనుగొనబడలేదు' : 'No Google Contacts Found'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {lang === 'te'
                      ? 'కొత్త కాంటాక్ట్ జోడించండి లేదా మీ శోధనను మార్చండి.'
                      : 'Create a new Google Contact or sync your clinic customers over from the Sync tab.'}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {filteredContacts.map((person) => {
                    const displayName = getDisplayName(person);
                    const primaryPhone = person.phoneNumbers?.[0]?.value || '';
                    const last10 = extractLast10Digits(primaryPhone);
                    const isInClinic = last10.length >= 10 && clinicPhonesSet.has(last10);
                    const primaryEmail = person.emailAddresses?.[0]?.value || '';
                    const org = person.organizations?.[0]?.name || '';
                    const addr = person.addresses?.[0]?.formattedValue || '';

                    return (
                      <div
                        key={person.resourceName}
                        className="px-4 py-3.5 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-200 text-teal-800 font-display font-bold text-xs flex items-center justify-center shrink-0">
                            {getInitials(displayName)}
                          </div>
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-semibold text-slate-900 truncate">
                                {displayName}
                              </p>
                              {isInClinic && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-md">
                                  <UserCheck className="w-3 h-3" />
                                  In Clinic Directory
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                              {primaryPhone && (
                                <span className="inline-flex items-center gap-1 font-mono-num text-slate-700">
                                  <Phone className="w-3 h-3 text-teal-600" />
                                  {primaryPhone}
                                </span>
                              )}
                              {primaryEmail && (
                                <span className="inline-flex items-center gap-1 truncate">
                                  <Mail className="w-3 h-3 text-slate-500" />
                                  {primaryEmail}
                                </span>
                              )}
                              {org && (
                                <span className="inline-flex items-center gap-1 truncate">
                                  <Building2 className="w-3 h-3 text-slate-500" />
                                  {org}
                                </span>
                              )}
                              {addr && (
                                <span className="inline-flex items-center gap-1 truncate">
                                  <MapPin className="w-3 h-3 text-slate-500" />
                                  {addr}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                          {last10.length >= 10 && (
                            <>
                              <a
                                href={`tel:${primaryPhone}`}
                                title="Call contact"
                                className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg"
                              >
                                <Phone className="w-4 h-4" />
                              </a>
                              <a
                                href={`https://wa.me/91${last10}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Message on WhatsApp"
                                className="p-1.5 text-slate-500 hover:text-green-700 hover:bg-green-50 rounded-lg"
                              >
                                <MessageCircle className="w-4 h-4" />
                              </a>
                            </>
                          )}

                          {!isInClinic && (
                            <button
                              type="button"
                              onClick={() => openImportModal(person)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors cursor-pointer"
                            >
                              <DownloadCloud className="w-3.5 h-3.5" />
                              {lang === 'te' ? 'క్లినిక్‌లోకి' : 'Import to Clinic'}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => openEditModal(person)}
                            title="Edit Google Contact"
                            className="p-1.5 text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setPendingMutation({ type: 'delete', person })}
                            title="Delete Google Contact"
                            className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* Sub-Tab 2: Push Clinic Customers to Google Contacts + Auto-Sync Utility */
            <div className="space-y-3">
              {/* Background Auto-Sync & Batch Sync Strip */}
              <div className="bg-white border border-teal-200/80 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-slate-900">
                      {lang === 'te'
                        ? 'కొత్త కస్టమర్ల Google Contacts ఆటో-సింక్'
                        : 'Google Contacts Auto-Sync for New Customers'}
                    </p>
                    <span
                      className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border ${
                        googleSync.autoSyncEnabled
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {googleSync.autoSyncEnabled ? 'ON' : 'OFF'}
                    </span>
                    {googleSync.isProcessing && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        Syncing in background...
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    Automatically adds newly created customers from the Customers module to your
                    connected Google Contacts while skipping duplicate mobile numbers.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {unsyncedClinicCount > 0 && (
                    <button
                      type="button"
                      disabled={googleSync.isProcessing}
                      onClick={() =>
                        setPendingMutation({
                          type: 'sync_all_unsynced',
                          customers: unsyncedClinicCustomers,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg disabled:opacity-50 cursor-pointer transition-colors"
                    >
                      <UploadCloud className="w-3.5 h-3.5" />
                      Sync All Unsynced ({unsyncedClinicCount})
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      if (!shop) return;
                      if (googleSync.autoSyncEnabled) {
                        setGoogleContactsAutoSyncEnabled(shop.id, false);
                        showBanner('ok', 'Paused background auto-sync for new customers.');
                      } else {
                        setPendingMutation({ type: 'enable_auto_sync' });
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                      googleSync.autoSyncEnabled
                        ? 'bg-teal-600 text-white border-teal-600 hover:bg-teal-700'
                        : 'bg-white text-teal-800 border-teal-300 hover:bg-teal-50'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {googleSync.autoSyncEnabled ? 'Auto-Sync ON' : 'Enable Auto-Sync'}
                  </button>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                {activeClinicCustomers.length === 0 ? (
                  <div className="p-12 text-center space-y-2">
                    <Users className="w-9 h-9 text-slate-400 mx-auto" />
                    <p className="text-sm font-semibold text-slate-700">No Active Clinic Customers</p>
                    <p className="text-xs text-slate-500">
                      Add customers in the Customers directory to sync them to your Google Contacts.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                  {activeClinicCustomers.map((customer) => {
                    const last10 = extractLast10Digits(customer.mobile);
                    const alreadyInGoogle = last10.length >= 10 && googlePhonesSet.has(last10);
                    return (
                      <div
                        key={customer.id}
                        className="px-4 py-3.5 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-semibold text-slate-900">{customer.name}</p>
                            <span className="px-2 py-0.5 text-[11px] font-semibold bg-slate-100 text-slate-700 rounded-md">
                              {customer.animalCategory}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                            <span className="font-mono-num text-slate-700">{customer.mobile}</span>
                            <span>{customer.villageTown}</span>
                            {customer.animalDetails && (
                              <span className="truncate max-w-xs">{customer.animalDetails}</span>
                            )}
                          </div>
                        </div>

                        <div className="shrink-0">
                          {alreadyInGoogle ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Saved in Google Contacts
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setPendingMutation({ type: 'sync_customer', customer })
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors cursor-pointer"
                            >
                              <UploadCloud className="w-3.5 h-3.5" />
                              Save to Google Contacts
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Create / Edit Google Contact Form Modal */}
      {editorMode && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-slate-900">
                {editorMode.mode === 'create' ? 'New Google Contact' : 'Edit Google Contact'}
              </h2>
              <button
                type="button"
                onClick={() => setEditorMode(null)}
                className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleEditorSubmit} className="p-5 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    First Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={draft.givenName}
                    onChange={(e) => setDraft((prev) => ({ ...prev, givenName: e.target.value }))}
                    placeholder="e.g. Ramesh"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Last Name
                  </label>
                  <input
                    type="text"
                    value={draft.familyName}
                    onChange={(e) => setDraft((prev) => ({ ...prev, familyName: e.target.value }))}
                    placeholder="e.g. Reddy"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-teal-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mobile Number
                  </label>
                  <input
                    type="tel"
                    value={draft.phone}
                    onChange={(e) => setDraft((prev) => ({ ...prev, phone: e.target.value }))}
                    placeholder="e.g. +91 9876543210"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={draft.email}
                    onChange={(e) => setDraft((prev) => ({ ...prev, email: e.target.value }))}
                    placeholder="name@example.com"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-teal-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Farm / Clinic / Supplier
                  </label>
                  <input
                    type="text"
                    value={draft.organization}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, organization: e.target.value }))
                    }
                    placeholder="e.g. Sri Lakshmi Dairy Farm"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Village / Address
                  </label>
                  <input
                    type="text"
                    value={draft.address}
                    onChange={(e) => setDraft((prev) => ({ ...prev, address: e.target.value }))}
                    placeholder="Village / Town"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-teal-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={draft.notes}
                  onChange={(e) => setDraft((prev) => ({ ...prev, notes: e.target.value }))}
                  placeholder="Livestock count, pet breed, or supplier details..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditorMode(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
                >
                  Review & Confirm
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Import Google Contact into Clinic Customer Directory Modal */}
      {importTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-slate-900">
                Import to Clinic Customer Directory
              </h2>
              <button
                type="button"
                onClick={() => setImportTarget(null)}
                className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleConfirmImportToClinic(e)} className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Customer Name *
                </label>
                <input
                  type="text"
                  required
                  value={importName}
                  onChange={(e) => setImportName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-teal-500 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    10-Digit Mobile *
                  </label>
                  <input
                    type="tel"
                    required
                    value={importMobile}
                    onChange={(e) => setImportMobile(e.target.value)}
                    placeholder="9876543210"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Village / Town *
                  </label>
                  <input
                    type="text"
                    required
                    value={importVillage}
                    onChange={(e) => setImportVillage(e.target.value)}
                    placeholder="Village / Town"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-teal-500 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Animal Category
                </label>
                <select
                  value={importAnimalCategory}
                  onChange={(e) => setImportAnimalCategory(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-teal-500 focus:outline-none"
                >
                  {ANIMAL_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Animal Details (Optional)
                </label>
                <input
                  type="text"
                  value={importAnimalDetails}
                  onChange={(e) => setImportAnimalDetails(e.target.value)}
                  placeholder="e.g. 4 Murrah Buffaloes / 1 Labrador"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:border-teal-500 focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setImportTarget(null)}
                  disabled={importingToClinic}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={importingToClinic}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  {importingToClinic && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Import Customer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mandatory Explicit Confirmation Dialog for Mutating / Destructive Google Contacts Actions */}
      {pendingMutation && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle
                  className={`w-4 h-4 ${
                    pendingMutation.type === 'delete' ? 'text-rose-600' : 'text-teal-600'
                  }`}
                />
                <h2 className="font-display text-base font-bold text-slate-900">
                  {pendingMutation.type === 'delete'
                    ? 'Confirm Permanent Delete'
                    : pendingMutation.type === 'update'
                      ? 'Confirm Contact Update'
                      : pendingMutation.type === 'sync_customer'
                        ? 'Confirm Save to Google Contacts'
                        : pendingMutation.type === 'sync_all_unsynced'
                          ? 'Confirm Background Batch Sync'
                          : pendingMutation.type === 'enable_auto_sync'
                            ? 'Enable Google Contacts Auto-Sync?'
                            : 'Confirm New Google Contact'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPendingMutation(null)}
                disabled={executingMutation}
                className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {pendingMutation.type === 'delete' && (
                <p className="text-sm text-slate-700 leading-relaxed">
                  Are you sure you want to permanently delete{' '}
                  <span className="font-semibold text-slate-900">
                    "{getDisplayName(pendingMutation.person)}"
                  </span>{' '}
                  from your Google Contacts? This action cannot be undone.
                </p>
              )}

              {pendingMutation.type === 'create' && (
                <p className="text-sm text-slate-700 leading-relaxed">
                  Create a new contact for{' '}
                  <span className="font-semibold text-slate-900">
                    "{`${pendingMutation.draft.givenName} ${pendingMutation.draft.familyName}`.trim()}"
                  </span>
                  {pendingMutation.draft.phone ? ` (${pendingMutation.draft.phone})` : ''} in your
                  Google Contacts?
                </p>
              )}

              {pendingMutation.type === 'update' && (
                <p className="text-sm text-slate-700 leading-relaxed">
                  Update the contact details of{' '}
                  <span className="font-semibold text-slate-900">
                    "{getDisplayName(pendingMutation.person)}"
                  </span>{' '}
                  in your Google Contacts?
                </p>
              )}

              {pendingMutation.type === 'sync_customer' && (
                <p className="text-sm text-slate-700 leading-relaxed">
                  Save clinic customer{' '}
                  <span className="font-semibold text-slate-900">
                    "{pendingMutation.customer.name}"
                  </span>{' '}
                  ({pendingMutation.customer.mobile}, {pendingMutation.customer.villageTown}) to
                  your Google Contacts?
                </p>
              )}

              {pendingMutation.type === 'sync_all_unsynced' && (
                <p className="text-sm text-slate-700 leading-relaxed">
                  Add{' '}
                  <span className="font-semibold text-slate-900">
                    {pendingMutation.customers.length} unsynced clinic customer
                    {pendingMutation.customers.length === 1 ? '' : 's'}
                  </span>{' '}
                  to your Google Contacts in the background? Existing matching phone numbers will be
                  skipped automatically.
                </p>
              )}

              {pendingMutation.type === 'enable_auto_sync' && (
                <p className="text-sm text-slate-700 leading-relaxed">
                  Enable automatic background sync? Whenever a new customer is added in the
                  Customers module (or quick-added during billing), their name, mobile number,
                  village/address, and animal category will be automatically saved to your connected
                  Google Contacts (duplicates skipped).
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPendingMutation(null)}
                  disabled={executingMutation}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmGoogleMutation()}
                  disabled={executingMutation}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg disabled:opacity-50 cursor-pointer ${
                    pendingMutation.type === 'delete'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-teal-600 hover:bg-teal-700'
                  }`}
                >
                  {executingMutation && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {pendingMutation.type === 'delete' ? 'Delete Permanently' : 'Confirm'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
