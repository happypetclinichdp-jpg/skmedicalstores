import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  deleteUser,
  getRedirectResult,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User,
} from 'firebase/auth';
import { Capacitor } from '@capacitor/core';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import {
  ActiveOperator,
  AnimalPatient,
  AnimalWeightLog,
  AppUser,
  AuditLog,
  ClinicAdmission,
  ClinicLabReport,
  ClinicVaccination,
  Customer,
  CustomerFeedback,
  Employee,
  ExpenseEntry,
  InventoryBatch,
  Language,
  PetGroomingAppointment,
  PetMedicalLink,
  Product,
  PurchaseInvoice,
  RevokedEmailEntry,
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
import { hashEmailKey, verifyPassword } from '../utils/calculations';
import { isValidLanguage } from '../i18n/translations';
import {
  deleteOwnAccountData,
  SUPER_ADMIN_EMAIL,
  syncSignedInAppUser,
} from '../services/shopService';
import {
  createDemoAdminOperator,
  DEMO_PIN_MARKER,
  DemoSandboxSnapshot,
  getDemoSnapshot,
  resetDemoSandbox,
  setDemoUrlParam,
  shouldAutoEnterDemoFromUrl,
  subscribeDemoSandbox,
} from '../services/demoSandbox';
import {
  getDefaultPermissionsForStaffType,
  normalizeEmployeePermissions,
  resolveStaffType,
} from '../utils/staffRoles';

function handleSnapshotError(err: unknown, operationType: OperationType, path: string): void {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '').toLowerCase()
      : '';
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  if (
    code === 'unavailable' ||
    code === 'cancelled' ||
    msg.includes('client is offline') ||
    msg.includes('unavailable')
  ) {
    return;
  }
  handleFirestoreError(err, operationType, path);
}

interface ShopContextValue {
  firebaseUser: User | null;
  authReady: boolean;
  accessChecked: boolean;
  accessRevoked: boolean;
  revokedReason: string;
  isSuperAdmin: boolean;
  shop: Shop | null;
  shopLoading: boolean;
  operator: ActiveOperator | null;
  isAdmin: boolean;
  lang: Language;
  setLang: (l: Language) => void;
  // Live shop collections
  products: Product[];
  batches: InventoryBatch[];
  customers: Customer[];
  customersLoaded: boolean;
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
  vaccinationReminderSettings: VaccinationReminderSettings | null;
  // Admin-only collections
  purchases: PurchaseInvoice[];
  suppliers: Supplier[];
  expenses: ExpenseEntry[];
  employees: Employee[];
  auditLogs: AuditLog[];
  // Super-Admin global app sign-in access control
  appUsers: AppUser[];
  revokedEmails: RevokedEmailEntry[];
  // Auth, Demo Sandbox & Staff switching actions
  isDemoMode: boolean;
  enterDemoMode: () => void;
  exitDemoMode: () => void;
  resetDemoData: () => void;
  signInWithGoogle: () => Promise<void>;
  logoutAll: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  refreshShopLink: () => Promise<void>;
  switchOperatorByCredentials: (
    username: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string; operator?: ActiveOperator }>;
  switchBackToOwnerAdmin: () => void;
}

const ShopContext = createContext<ShopContextValue | undefined>(undefined);

export function ShopProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [accessChecked, setAccessChecked] = useState(false);
  const [accessRevoked, setAccessRevoked] = useState(false);
  const [revokedReason, setRevokedReason] = useState('');
  const [shopId, setShopId] = useState<string | null>(null);
  const [shop, setShop] = useState<Shop | null>(null);
  const [shopLoading, setShopLoading] = useState(true);
  const [operator, setOperator] = useState<ActiveOperator | null>(null);
  const [legacyShopRenameId, setLegacyShopRenameId] = useState<string | null>(null);
  const attemptedShopRenameRef = useRef<Set<string>>(new Set());

  // Full Testing Mode (client-side isolated sandbox, zero Firestore access)
  const [isDemoMode, setIsDemoMode] = useState<boolean>(() => shouldAutoEnterDemoFromUrl());
  const [demoSnapshot, setDemoSnapshot] = useState<DemoSandboxSnapshot>(() => getDemoSnapshot());
  const [demoOperator, setDemoOperator] = useState<ActiveOperator>(() => createDemoAdminOperator());

  useEffect(() => {
    if (!isDemoMode) return;
    setDemoSnapshot(getDemoSnapshot());
    return subscribeDemoSandbox((nextSnap) => {
      setDemoSnapshot(nextSnap);
    });
  }, [isDemoMode]);

  const [lang, setLangState] = useState<Language>(() => {
    const saved = localStorage.getItem('sk_vet_lang');
    return isValidLanguage(saved) ? saved : 'en';
  });

  const [products, setProducts] = useState<Product[]>([]);
  const [batches, setBatches] = useState<InventoryBatch[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customersLoaded, setCustomersLoaded] = useState(false);
  const [sales, setSales] = useState<SalesInvoice[]>([]);
  const [salesReturns, setSalesReturns] = useState<SalesReturn[]>([]);
  const [stockLedger, setStockLedger] = useState<StockLedgerEntry[]>([]);
  const [customerFeedback, setCustomerFeedback] = useState<CustomerFeedback[]>([]);
  const [consultations, setConsultations] = useState<VetConsultation[]>([]);
  const [petGroomings, setPetGroomings] = useState<PetGroomingAppointment[]>([]);
  const [animalPatients, setAnimalPatients] = useState<AnimalPatient[]>([]);
  const [clinicVaccinations, setClinicVaccinations] = useState<ClinicVaccination[]>([]);
  const [clinicLabReports, setClinicLabReports] = useState<ClinicLabReport[]>([]);
  const [clinicAdmissions, setClinicAdmissions] = useState<ClinicAdmission[]>([]);
  const [animalWeightLogs, setAnimalWeightLogs] = useState<AnimalWeightLog[]>([]);
  const [vetPrescriptions, setVetPrescriptions] = useState<VetPrescription[]>([]);
  const [petMedicalLinks, setPetMedicalLinks] = useState<PetMedicalLink[]>([]);
  const [vaccinationReminderLogs, setVaccinationReminderLogs] = useState<VaccinationReminderLog[]>([]);
  const [vaccinationReminderSettingsList, setVaccinationReminderSettingsList] = useState<
    VaccinationReminderSettings[]
  >([]);

  const [purchases, setPurchases] = useState<PurchaseInvoice[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [expenses, setExpenses] = useState<ExpenseEntry[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [appUsers, setAppUsers] = useState<AppUser[]>([]);
  const [revokedEmails, setRevokedEmails] = useState<RevokedEmailEntry[]>([]);

  const isSuperAdmin =
    Boolean(firebaseUser?.email) &&
    firebaseUser!.email!.trim().toLowerCase() === SUPER_ADMIN_EMAIL;

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = (l: Language) => {
    setLangState(l);
    localStorage.setItem('sk_vet_lang', l);
  };

  const loadUserShopLink = async (user: User) => {
    setShopLoading(true);
    let linkedShopId: string | null = null;
    try {
      const linkRef = doc(db, 'userShopLinks', user.uid);
      let linkSnap;
      try {
        linkSnap = await getDoc(linkRef);
      } catch (firstErr) {
        const msg =
          firstErr instanceof Error ? firstErr.message.toLowerCase() : String(firstErr).toLowerCase();
        if (
          (msg.includes('client is offline') || msg.includes('unavailable')) &&
          (typeof navigator === 'undefined' || navigator.onLine)
        ) {
          await new Promise((resolve) => setTimeout(resolve, 1500));
          linkSnap = await getDoc(linkRef);
        } else {
          throw firstErr;
        }
      }
      if (linkSnap.exists()) {
        const data = linkSnap.data();
        linkedShopId = data.shopId || null;
        setShopId(linkedShopId);
        if (!linkedShopId) {
          setShopLoading(false);
        }
      } else {
        setShopId(null);
        setShop(null);
        setOperator(null);
        setShopLoading(false);
      }
    } catch (error) {
      setShopLoading(false);
      const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
      if (msg.includes('client is offline') || msg.includes('unavailable')) {
        return;
      }
      handleFirestoreError(error, OperationType.GET, `userShopLinks/${user.uid}`);
    }

    if (user.email) {
      try {
        await syncSignedInAppUser(
          {
            uid: user.uid,
            email: user.email,
            displayName: user.displayName || '',
            photoURL: user.photoURL || '',
          },
          linkedShopId || ''
        );
      } catch {
        // syncSignedInAppUser already reports structured Firestore errors; keep shop loading resilient
      }
    }
  };

  useEffect(() => {
    // Native WebViews cannot always use popup-based Firebase Auth.
    // Restore the Firebase user after a redirect sign-in callback.
    if (Capacitor.isNativePlatform()) {
      void getRedirectResult(auth).catch(() => {});
    }

    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setAccessChecked(true);
        setAccessRevoked(false);
        setRevokedReason('');
        setShopId(null);
        setShop(null);
        setOperator(null);
        setShopLoading(false);
      } else {
        setAccessChecked(false);
        setAccessRevoked(false);
        setRevokedReason('');
        setShopLoading(true);
      }
    });
    return () => unsub();
  }, []);

  // Real-time access gate for every signed-in Google account
  useEffect(() => {
    if (!firebaseUser) return;

    let cancelled = false;
    const unsubs: (() => void)[] = [];
    const normalizedEmail = (firebaseUser.email || '').trim().toLowerCase();
    const superAdminUser = normalizedEmail === SUPER_ADMIN_EMAIL;

    if (superAdminUser) {
      setAccessRevoked(false);
      setRevokedReason('');
      setAccessChecked(true);
      void loadUserShopLink(firebaseUser).catch(() => {});
      return;
    }

    let userDocRevoked = false;
    let userDocReason = '';
    let emailDocRevoked = false;
    let emailDocReason = '';
    let userDocReady = false;
    let emailDocReady = false;
    let linkLoaded = false;

    const evaluateAccess = () => {
      if (cancelled || !userDocReady || !emailDocReady) return;
      const revoked = userDocRevoked || emailDocRevoked;
      setAccessRevoked(revoked);
      setRevokedReason(userDocReason || emailDocReason || '');
      setAccessChecked(true);
      if (revoked) {
        setShopId(null);
        setShop(null);
        setOperator(null);
        setShopLoading(false);
      } else if (!linkLoaded) {
        linkLoaded = true;
        void loadUserShopLink(firebaseUser).catch(() => {});
      }
    };

    const userRef = doc(db, 'appUsers', firebaseUser.uid);
    unsubs.push(
      onSnapshot(
        userRef,
        (snap) => {
          if (snap.exists()) {
            const data = snap.data();
            userDocRevoked = data.status === 'revoked';
            userDocReason = typeof data.revokedReason === 'string' ? data.revokedReason : '';
          } else {
            userDocRevoked = false;
            userDocReason = '';
          }
          userDocReady = true;
          evaluateAccess();
        },
        () => {
          userDocReady = true;
          evaluateAccess();
        }
      )
    );

    if (normalizedEmail) {
      void hashEmailKey(normalizedEmail).then((emailKey) => {
        if (cancelled) return;
        const revEmailRef = doc(db, 'revokedEmails', emailKey);
        unsubs.push(
          onSnapshot(
            revEmailRef,
            (snap) => {
              if (snap.exists()) {
                const data = snap.data();
                emailDocRevoked = true;
                emailDocReason = typeof data.reason === 'string' ? data.reason : '';
              } else {
                emailDocRevoked = false;
                emailDocReason = '';
              }
              emailDocReady = true;
              evaluateAccess();
            },
            () => {
              emailDocReady = true;
              evaluateAccess();
            }
          )
        );
      });
    } else {
      emailDocReady = true;
      evaluateAccess();
    }

    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser?.uid, firebaseUser?.email]);

  // Super Admin live subscriptions for global sign-in users & revoked email list
  useEffect(() => {
    if (!firebaseUser || !isSuperAdmin) {
      setAppUsers([]);
      setRevokedEmails([]);
      return;
    }

    let cancelled = false;
    const unsubs: (() => void)[] = [];

    // Defer global Super Admin lists slightly so primary user/shop Watch handshake completes first
    const timerId = window.setTimeout(() => {
      if (cancelled) return;

      unsubs.push(
        onSnapshot(
          query(collection(db, 'appUsers'), limit(500)),
          (snap) => {
            const list = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<AppUser, 'id'>),
            }));
            list.sort(
              (a, b) =>
                (b.lastLoginAt?.toMillis() || b.createdAt?.toMillis() || 0) -
                (a.lastLoginAt?.toMillis() || a.createdAt?.toMillis() || 0)
            );
            setAppUsers(list);
          },
          (err) => handleSnapshotError(err, OperationType.LIST, 'appUsers')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'revokedEmails'), limit(500)),
          (snap) => {
            const list = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<RevokedEmailEntry, 'id'>),
            }));
            list.sort(
              (a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
            );
            setRevokedEmails(list);
          },
          (err) => handleSnapshotError(err, OperationType.LIST, 'revokedEmails')
        )
      );
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser?.uid, isSuperAdmin]);

  // Subscribe to Shop doc when shopId is known and user access is not revoked
  useEffect(() => {
    if (!firebaseUser || !shopId || accessRevoked) {
      setShop(null);
      return;
    }

    const shopRef = doc(db, 'shops', shopId);
    const unsub = onSnapshot(
      shopRef,
      (snap) => {
        if (snap.exists()) {
          const rawShop = { id: snap.id, ...(snap.data() as Omit<Shop, 'id'>) };
          const hasLegacyName =
            rawShop.shopName?.trim() === 'SK Veterinary Clinic & Pharmacy';
          const s: Shop = hasLegacyName
            ? { ...rawShop, shopName: 'SK Vet Clinic & Pharma' }
            : rawShop;
          setLegacyShopRenameId(hasLegacyName ? s.id : null);
          setShop(s);
          // Initialize active operator if not set yet
          setOperator((prev) => {
            if (prev) return prev;
            const isOwner = s.ownerId === firebaseUser.uid || s.adminUids.includes(firebaseUser.uid);
            const initialRole = isOwner ? 'admin' : 'employee';
            const initialStaffType = isOwner ? 'admin' : 'billing';
            return {
              id: firebaseUser.uid,
              name: isOwner ? s.ownerName : firebaseUser.displayName || 'Staff',
              username: isOwner ? 'admin' : firebaseUser.email?.split('@')[0] || 'staff',
              role: initialRole,
              staffType: initialStaffType,
              permissions: getDefaultPermissionsForStaffType(initialStaffType),
              isOwnerAccount: isOwner,
            };
          });
        } else {
          setLegacyShopRenameId(null);
          setShop(null);
        }
        setShopLoading(false);
      },
      (err) => handleSnapshotError(err, OperationType.GET, `shops/${shopId}`)
    );

    return () => unsub();
  }, [firebaseUser?.uid, shopId, accessRevoked]);

  const isShopFirebaseAdmin = Boolean(
    firebaseUser &&
      shop &&
      (shop.ownerId === firebaseUser.uid || shop.adminUids.includes(firebaseUser.uid))
  );

  // One-time admin persistence for renaming legacy default shopName in Firestore
  useEffect(() => {
    if (
      !firebaseUser ||
      !shop ||
      !isShopFirebaseAdmin ||
      legacyShopRenameId !== shop.id ||
      attemptedShopRenameRef.current.has(shop.id)
    ) {
      return;
    }
    attemptedShopRenameRef.current.add(shop.id);
    void updateDoc(doc(db, 'shops', shop.id), {
      shopName: 'SK Vet Clinic & Pharma',
      updatedAt: serverTimestamp(),
    }).catch(() => {
      // Display normalization already guarantees "SK Vet Clinic & Pharma" in UI
    });
  }, [firebaseUser, shop, isShopFirebaseAdmin, legacyShopRenameId]);

  // Subscribe to all operational shop subcollections
  useEffect(() => {
    if (!firebaseUser || !shop || accessRevoked) {
      setProducts([]);
      setBatches([]);
      setCustomers([]);
      setCustomersLoaded(false);
      setSales([]);
      setSalesReturns([]);
      setStockLedger([]);
      setCustomerFeedback([]);
      setConsultations([]);
      setPetGroomings([]);
      setAnimalPatients([]);
      setClinicVaccinations([]);
      setClinicLabReports([]);
      setClinicAdmissions([]);
      setAnimalWeightLogs([]);
      setVetPrescriptions([]);
      setPetMedicalLinks([]);
      setVaccinationReminderLogs([]);
      setVaccinationReminderSettingsList([]);
      setPurchases([]);
      setSuppliers([]);
      setExpenses([]);
      setEmployees([]);
      setAuditLogs([]);
      return;
    }

    const isFirebaseAdmin = isShopFirebaseAdmin;

    const makeScopeQuery = (colName: string, adminOnly = false, maxDocs?: number) => {
      const colRef = collection(db, 'shops', shop.id, colName);
      const scopeConstraint =
        shop.ownerId === firebaseUser.uid
          ? where('ownerId', '==', shop.ownerId)
          : where(adminOnly ? 'adminUids' : 'memberUids', 'array-contains', firebaseUser.uid);
      return maxDocs ? query(colRef, scopeConstraint, limit(maxDocs)) : query(colRef, scopeConstraint);
    };

    let cancelled = false;
    const unsubs: (() => void)[] = [];

    // Stage 1: Core operational collections (attached immediately for fast initial paint & Watch ACK)
    unsubs.push(
      onSnapshot(
        makeScopeQuery('products'),
        (snap) => {
          const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }));
          list.sort((a, b) => a.name.localeCompare(b.name));
          setProducts(list);
        },
          (err) => handleSnapshotError(err, OperationType.LIST, `shops/${shop.id}/products`)
        )
      );

    unsubs.push(
      onSnapshot(
        makeScopeQuery('batches'),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<InventoryBatch, 'id'>),
          }));
          list.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
          setBatches(list);
        },
        (err) => handleSnapshotError(err, OperationType.LIST, `shops/${shop.id}/batches`)
      )
    );

    setCustomersLoaded(false);
    unsubs.push(
      onSnapshot(
        makeScopeQuery('customers'),
        (snap) => {
          const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Customer, 'id'>) }));
          list.sort((a, b) => a.name.localeCompare(b.name));
          setCustomers(list);
          setCustomersLoaded(true);
        },
        (err) => handleSnapshotError(err, OperationType.LIST, `shops/${shop.id}/customers`)
      )
    );

    unsubs.push(
      onSnapshot(
        makeScopeQuery('sales'),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<SalesInvoice, 'id'>),
          }));
          list.sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate));
          setSales(list);
        },
        (err) => handleSnapshotError(err, OperationType.LIST, `shops/${shop.id}/sales`)
      )
    );

    unsubs.push(
      onSnapshot(
        makeScopeQuery('consultations'),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<VetConsultation, 'id'>),
          }));
          list.sort((a, b) => {
            const aKey = `${a.scheduledDate} ${a.scheduledTime}`;
            const bKey = `${b.scheduledDate} ${b.scheduledTime}`;
            return bKey.localeCompare(aKey);
          });
          setConsultations(list);
        },
        (err) => handleSnapshotError(err, OperationType.LIST, `shops/${shop.id}/consultations`)
      )
    );

    unsubs.push(
      onSnapshot(
        makeScopeQuery('petGroomings'),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<PetGroomingAppointment, 'id'>),
          }));
          list.sort((a, b) => {
            const aKey = `${a.scheduledDate} ${a.scheduledTime}`;
            const bKey = `${b.scheduledDate} ${b.scheduledTime}`;
            return bKey.localeCompare(aKey);
          });
          setPetGroomings(list);
        },
        (err) => handleSnapshotError(err, OperationType.LIST, `shops/${shop.id}/petGroomings`)
      )
    );

    if (isFirebaseAdmin) {
      unsubs.push(
        onSnapshot(
          makeScopeQuery('purchases', true),
          (snap) => {
            const list = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<PurchaseInvoice, 'id'>),
            }));
            list.sort((a, b) => b.entryDate.localeCompare(a.entryDate));
            setPurchases(list);
          },
          (err) => handleSnapshotError(err, OperationType.LIST, `shops/${shop.id}/purchases`)
        )
      );

      unsubs.push(
        onSnapshot(
          makeScopeQuery('suppliers', true),
          (snap) => {
            const list = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<Supplier, 'id'>),
            }));
            list.sort((a, b) => a.name.localeCompare(b.name));
            setSuppliers(list);
          },
          (err) => handleSnapshotError(err, OperationType.LIST, `shops/${shop.id}/suppliers`)
        )
      );

      unsubs.push(
        onSnapshot(
          makeScopeQuery('employees', true),
          (snap) => {
            const list = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<Employee, 'id'>),
            }));
            list.sort((a, b) => a.name.localeCompare(b.name));
            setEmployees(list);
          },
          (err) => handleSnapshotError(err, OperationType.LIST, `shops/${shop.id}/employees`)
        )
      );
    }

    // Stage 2: Clinical records (staggered briefly so primary Watch handshake completes cleanly)
    const stage2Timer = window.setTimeout(() => {
      if (cancelled) return;

      unsubs.push(
        onSnapshot(
          makeScopeQuery('animalPatients'),
          (snap) => {
            const list = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<AnimalPatient, 'id'>),
            }));
            list.sort((a, b) => a.animalName.localeCompare(b.animalName));
            setAnimalPatients(list);
          },
          (err) => handleSnapshotError(err, OperationType.LIST, `shops/${shop.id}/animalPatients`)
        )
      );

      unsubs.push(
        onSnapshot(
          makeScopeQuery('clinicVaccinations'),
          (snap) => {
            const list = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<ClinicVaccination, 'id'>),
            }));
            list.sort((a, b) => b.administeredDate.localeCompare(a.administeredDate));
            setClinicVaccinations(list);
          },
          (err) =>
            handleSnapshotError(err, OperationType.LIST, `shops/${shop.id}/clinicVaccinations`)
        )
      );

      unsubs.push(
        onSnapshot(
          makeScopeQuery('clinicLabReports'),
          (snap) => {
            const list = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<ClinicLabReport, 'id'>),
            }));
            list.sort((a, b) => b.collectedDate.localeCompare(a.collectedDate));
            setClinicLabReports(list);
          },
          (err) => handleSnapshotError(err, OperationType.LIST, `shops/${shop.id}/clinicLabReports`)
        )
      );

      unsubs.push(
        onSnapshot(
          makeScopeQuery('clinicAdmissions'),
          (snap) => {
            const list = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<ClinicAdmission, 'id'>),
            }));
            list.sort((a, b) => b.admittedDate.localeCompare(a.admittedDate));
            setClinicAdmissions(list);
          },
          (err) => handleSnapshotError(err, OperationType.LIST, `shops/${shop.id}/clinicAdmissions`)
        )
      );

      unsubs.push(
        onSnapshot(
          makeScopeQuery('vetPrescriptions'),
          (snap) => {
            const list = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<VetPrescription, 'id'>),
            }));
            list.sort((a, b) => {
              const cmp = (b.prescriptionDate || '').localeCompare(a.prescriptionDate || '');
              if (cmp !== 0) return cmp;
              return (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0);
            });
            setVetPrescriptions(list);
          },
          (err) => handleSnapshotError(err, OperationType.LIST, `shops/${shop.id}/vetPrescriptions`)
        )
      );
    }, 350);

    // Stage 3: Historical ledgers, logs & secondary clinic tables
    const stage3Timer = window.setTimeout(() => {
      if (cancelled) return;

      unsubs.push(
        onSnapshot(
          makeScopeQuery('salesReturns'),
          (snap) => {
            const list = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<SalesReturn, 'id'>),
            }));
            list.sort((a, b) => b.returnDate.localeCompare(a.returnDate));
            setSalesReturns(list);
          },
          (err) => handleSnapshotError(err, OperationType.LIST, `shops/${shop.id}/salesReturns`)
        )
      );

      unsubs.push(
        onSnapshot(
          makeScopeQuery('stockLedger', false, 500),
          (snap) => {
            const list = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<StockLedgerEntry, 'id'>),
            }));
            list.sort(
              (a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
            );
            setStockLedger(list);
          },
          (err) => handleSnapshotError(err, OperationType.LIST, `shops/${shop.id}/stockLedger`)
        )
      );

      unsubs.push(
        onSnapshot(
          makeScopeQuery('customerFeedback', false, 500),
          (snap) => {
            const list = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<CustomerFeedback, 'id'>),
            }));
            list.sort(
              (a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
            );
            setCustomerFeedback(list);
          },
          (err) => handleSnapshotError(err, OperationType.LIST, `shops/${shop.id}/customerFeedback`)
        )
      );

      unsubs.push(
        onSnapshot(
          makeScopeQuery('animalWeightLogs'),
          (snap) => {
            const list = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<AnimalWeightLog, 'id'>),
            }));
            list.sort((a, b) => {
              const cmp = a.recordedDate.localeCompare(b.recordedDate);
              if (cmp !== 0) return cmp;
              return (a.createdAt?.toMillis() || 0) - (b.createdAt?.toMillis() || 0);
            });
            setAnimalWeightLogs(list);
          },
          (err) => handleSnapshotError(err, OperationType.LIST, `shops/${shop.id}/animalWeightLogs`)
        )
      );

      unsubs.push(
        onSnapshot(
          makeScopeQuery('petMedicalLinks'),
          (snap) => {
            const list = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<PetMedicalLink, 'id'>),
            }));
            list.sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate));
            setPetMedicalLinks(list);
          },
          (err) => handleSnapshotError(err, OperationType.LIST, `shops/${shop.id}/petMedicalLinks`)
        )
      );

      unsubs.push(
        onSnapshot(
          makeScopeQuery('vaccinationReminderLogs', false, 500),
          (snap) => {
            const list = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<VaccinationReminderLog, 'id'>),
            }));
            list.sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
            setVaccinationReminderLogs(list);
          },
          (err) =>
            handleSnapshotError(err, OperationType.LIST, `shops/${shop.id}/vaccinationReminderLogs`)
        )
      );

      unsubs.push(
        onSnapshot(
          makeScopeQuery('vaccinationReminderSettings'),
          (snap) => {
            const list = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<VaccinationReminderSettings, 'id'>),
            }));
            setVaccinationReminderSettingsList(list);
          },
          (err) =>
            handleSnapshotError(
              err,
              OperationType.LIST,
              `shops/${shop.id}/vaccinationReminderSettings`
            )
        )
      );

      if (isFirebaseAdmin) {
        unsubs.push(
          onSnapshot(
            makeScopeQuery('expenses', true),
            (snap) => {
              const list = snap.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<ExpenseEntry, 'id'>),
              }));
              list.sort((a, b) => b.date.localeCompare(a.date));
              setExpenses(list);
            },
            (err) => handleSnapshotError(err, OperationType.LIST, `shops/${shop.id}/expenses`)
          )
        );

        unsubs.push(
          onSnapshot(
            makeScopeQuery('auditLogs', true, 500),
            (snap) => {
              const list = snap.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<AuditLog, 'id'>),
              }));
              list.sort(
                (a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
              );
              setAuditLogs(list);
            },
            (err) => handleSnapshotError(err, OperationType.LIST, `shops/${shop.id}/auditLogs`)
          )
        );
      }
    }, 900);

    return () => {
      cancelled = true;
      window.clearTimeout(stage2Timer);
      window.clearTimeout(stage3Timer);
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser?.uid, shop?.id, shop?.ownerId, isShopFirebaseAdmin, accessRevoked]);

  // Auto-revoke or live-sync active desk employee session if disabled, deleted, or edited in real time
  useEffect(() => {
    const activeOp = isDemoMode ? demoOperator : operator;
    const activeEmps = isDemoMode ? demoSnapshot.employees : employees;
    if (!activeOp || activeOp.isOwnerAccount || activeEmps.length === 0) return;
    const liveEmp = activeEmps.find((e) => e.id === activeOp.id);
    if (!liveEmp || !liveEmp.active) {
      switchBackToOwnerAdmin();
      return;
    }
    const nextStaffType = resolveStaffType(liveEmp.role, liveEmp.staffType);
    const nextPerms = normalizeEmployeePermissions(
      liveEmp.permissions,
      liveEmp.role,
      nextStaffType
    );
    const changed =
      activeOp.name !== liveEmp.name ||
      activeOp.username !== liveEmp.username ||
      activeOp.role !== liveEmp.role ||
      activeOp.staffType !== nextStaffType ||
      JSON.stringify(activeOp.permissions) !== JSON.stringify(nextPerms);
    if (changed) {
      const updatedOp: ActiveOperator = {
        ...activeOp,
        name: liveEmp.name,
        username: liveEmp.username,
        role: liveEmp.role,
        staffType: nextStaffType,
        permissions: nextPerms,
      };
      if (isDemoMode) {
        setDemoOperator(updatedOp);
      } else {
        setOperator(updatedOp);
      }
    }
  }, [employees, operator, isDemoMode, demoOperator, demoSnapshot.employees]);

  const enterDemoMode = () => {
    setDemoSnapshot(getDemoSnapshot());
    setDemoOperator(createDemoAdminOperator());
    setIsDemoMode(true);
    setDemoUrlParam(true);
  };

  const exitDemoMode = () => {
    setIsDemoMode(false);
    setDemoUrlParam(false);
  };

  const resetDemoData = () => {
    const fresh = resetDemoSandbox();
    setDemoSnapshot(fresh);
    setDemoOperator(createDemoAdminOperator());
  };

  const signInWithGoogle = async () => {
    if (Capacitor.isNativePlatform()) {
      await signInWithRedirect(auth, googleProvider);
      return;
    }

    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code || '')
          : '';

      if (
        code === 'auth/unauthorized-domain' ||
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user'
      ) {
        await signInWithRedirect(auth, googleProvider);
        return;
      }
      throw error;
    }

    setIsDemoMode(false);
    setDemoUrlParam(false);
  };

  const logoutAll = async () => {
    if (isDemoMode) {
      exitDemoMode();
      return;
    }
    await signOut(auth);
    setShop(null);
    setShopId(null);
    setOperator(null);
    setAccessRevoked(false);
    setRevokedReason('');
  };

  const deleteAccount = async () => {
    if (isDemoMode) {
      resetDemoData();
      exitDemoMode();
      return;
    }
    const currentUser = auth.currentUser || firebaseUser;
    if (!currentUser) {
      throw new Error('No active signed-in account found.');
    }

    // Re-authenticate proactively before deleting Firestore records if the session is older than 4 minutes,
    // so cancelling the Google confirmation popup leaves all user data untouched.
    const lastSignInMs = currentUser.metadata?.lastSignInTime
      ? Date.parse(currentUser.metadata.lastSignInTime)
      : 0;
    const isSessionFresh = lastSignInMs > 0 && Date.now() - lastSignInMs < 4 * 60 * 1000;
    if (!isSessionFresh) {
      await reauthenticateWithPopup(currentUser, googleProvider);
    }

    const isOwner = Boolean(shop && shop.ownerId === currentUser.uid);
    await deleteOwnAccountData({
      shop,
      uid: currentUser.uid,
      isOwner,
      isSuperAdmin,
    });

    try {
      await deleteUser(currentUser);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/requires-recent-login') {
        await reauthenticateWithPopup(currentUser, googleProvider);
        await deleteUser(currentUser);
      } else {
        throw err;
      }
    }

    setShop(null);
    setShopId(null);
    setOperator(null);
    setAccessRevoked(false);
    setRevokedReason('');
  };

  const refreshShopLink = async () => {
    if (isDemoMode) return;
    if (firebaseUser && !accessRevoked) {
      await loadUserShopLink(firebaseUser);
    }
  };

  const switchOperatorByCredentials = async (
    username: string,
    password: string
  ): Promise<{ ok: boolean; error?: string; operator?: ActiveOperator }> => {
    const cleanUser = username.trim().toLowerCase();
    const activeEmps = isDemoMode ? demoSnapshot.employees : employees;
    const matched = activeEmps.find((e) => e.username.toLowerCase() === cleanUser);
    if (!matched) {
      return { ok: false, error: 'Employee username not found.' };
    }
    if (!matched.active) {
      return { ok: false, error: 'This employee account has had its access removed.' };
    }
    const valid =
      isDemoMode && matched.passwordHash === DEMO_PIN_MARKER
        ? password.trim() === '1234'
        : await verifyPassword(password, matched.passwordHash);
    if (!valid) {
      return { ok: false, error: 'Incorrect password / PIN.' };
    }
    const staffType = resolveStaffType(matched.role, matched.staffType);
    const normalizedPermissions = normalizeEmployeePermissions(
      matched.permissions,
      matched.role,
      staffType
    );
    const nextOp: ActiveOperator = {
      id: matched.id,
      name: matched.name,
      username: matched.username,
      role: matched.role,
      staffType,
      permissions: normalizedPermissions,
      isOwnerAccount: isDemoMode && matched.role === 'admin' && matched.username === 'admin',
    };
    if (isDemoMode) {
      setDemoOperator(nextOp);
    } else {
      setOperator(nextOp);
    }
    return { ok: true, operator: nextOp };
  };

  const switchBackToOwnerAdmin = () => {
    if (isDemoMode) {
      setDemoOperator(createDemoAdminOperator());
      return;
    }
    if (!firebaseUser || !shop) return;
    if (shop.ownerId === firebaseUser.uid || shop.adminUids.includes(firebaseUser.uid)) {
      setOperator({
        id: firebaseUser.uid,
        name: shop.ownerName,
        username: 'admin',
        role: 'admin',
        staffType: 'admin',
        permissions: getDefaultPermissionsForStaffType('admin'),
        isOwnerAccount: true,
      });
    }
  };

  const effectiveShop = isDemoMode ? demoSnapshot.shop : shop;
  const effectiveOperator = isDemoMode ? demoOperator : operator;
  const isAdmin = effectiveOperator?.role === 'admin';

  return (
    <ShopContext.Provider
      value={{
        firebaseUser,
        authReady: isDemoMode ? true : authReady,
        accessChecked: isDemoMode ? true : accessChecked,
        accessRevoked: isDemoMode ? false : accessRevoked,
        revokedReason: isDemoMode ? '' : revokedReason,
        isSuperAdmin: isDemoMode ? false : isSuperAdmin,
        shop: effectiveShop,
        shopLoading: isDemoMode ? false : shopLoading,
        operator: effectiveOperator,
        isAdmin,
        lang,
        setLang,
        products: isDemoMode ? demoSnapshot.products : products,
        batches: isDemoMode ? demoSnapshot.batches : batches,
        customers: isDemoMode ? demoSnapshot.customers : customers,
        customersLoaded: isDemoMode ? true : customersLoaded,
        sales: isDemoMode ? demoSnapshot.sales : sales,
        salesReturns: isDemoMode ? demoSnapshot.salesReturns : salesReturns,
        stockLedger: isDemoMode ? demoSnapshot.stockLedger : stockLedger,
        customerFeedback: isDemoMode ? demoSnapshot.customerFeedback : customerFeedback,
        consultations: isDemoMode ? demoSnapshot.consultations : consultations,
        petGroomings: isDemoMode ? demoSnapshot.petGroomings : petGroomings,
        animalPatients: isDemoMode ? demoSnapshot.animalPatients : animalPatients,
        clinicVaccinations: isDemoMode ? demoSnapshot.clinicVaccinations : clinicVaccinations,
        clinicLabReports: isDemoMode ? demoSnapshot.clinicLabReports : clinicLabReports,
        clinicAdmissions: isDemoMode ? demoSnapshot.clinicAdmissions : clinicAdmissions,
        animalWeightLogs: isDemoMode ? demoSnapshot.animalWeightLogs : animalWeightLogs,
        vetPrescriptions: isDemoMode ? demoSnapshot.vetPrescriptions : vetPrescriptions,
        petMedicalLinks: isDemoMode ? demoSnapshot.petMedicalLinks : petMedicalLinks,
        vaccinationReminderLogs: isDemoMode
          ? demoSnapshot.vaccinationReminderLogs
          : vaccinationReminderLogs,
        vaccinationReminderSettings: isDemoMode
          ? demoSnapshot.vaccinationReminderSettings[0] || null
          : vaccinationReminderSettingsList[0] || null,
        purchases: isDemoMode ? demoSnapshot.purchases : purchases,
        suppliers: isDemoMode ? demoSnapshot.suppliers : suppliers,
        expenses: isDemoMode ? demoSnapshot.expenses : expenses,
        employees: isDemoMode ? demoSnapshot.employees : employees,
        auditLogs: isDemoMode ? demoSnapshot.auditLogs : auditLogs,
        appUsers: isDemoMode ? [] : appUsers,
        revokedEmails: isDemoMode ? [] : revokedEmails,
        isDemoMode,
        enterDemoMode,
        exitDemoMode,
        resetDemoData,
        signInWithGoogle,
        logoutAll,
        deleteAccount,
        refreshShopLink,
        switchOperatorByCredentials,
        switchBackToOwnerAdmin,
      }}
    >
      {children}
    </ShopContext.Provider>
  );
}

export function useShop() {
  const ctx = useContext(ShopContext);
  if (!ctx) throw new Error('useShop must be used inside ShopProvider');
  return ctx;
}
