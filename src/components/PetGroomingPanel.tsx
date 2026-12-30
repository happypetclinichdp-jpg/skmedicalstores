import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  ListChecks,
  Loader2,
  MessageCircle,
  Plus,
  Printer,
  Scissors,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import {
  deletePetGrooming,
  savePetGrooming,
  updatePetGroomingSession,
} from '../services/shopService';
import {
  Customer,
  GroomingPackageType,
  GroomingStatus,
  PetCoatType,
  PetGroomingAppointment,
  PetSpecies,
} from '../types';
import { CustomerSelectOrNewField } from './CustomerSelectOrNewField';
import { formatCurrency, round2, todayISO } from '../utils/calculations';

const PET_SPECIES_OPTIONS: PetSpecies[] = ['Dog', 'Cat', 'Rabbit', 'Bird', 'Other'];
const COAT_TYPES: PetCoatType[] = ['Short', 'Medium', 'Long', 'Double Coat', 'Curly'];

interface GroomingPackagePreset {
  id: GroomingPackageType;
  label: string;
  price: number;
  duration: string;
  services: string[];
}

const GROOMING_PACKAGES: GroomingPackagePreset[] = [
  {
    id: 'basic_bath',
    label: 'Basic Bath & Brush',
    price: 499,
    duration: '45 min',
    services: ['Warm Shampoo Bath', 'Conditioning Rinse', 'Blow Dry & Brushing', 'Ear Cleaning'],
  },
  {
    id: 'full_grooming',
    label: 'Full Grooming & Haircut',
    price: 1199,
    duration: '90 min',
    services: [
      'Warm Shampoo Bath',
      'Full Body Haircut & Styling',
      'De-shedding & Detangling',
      'Nail Clipping & Paw Trim',
      'Ear & Eye Cleaning',
      'Sanitary Trim & Cologne',
    ],
  },
  {
    id: 'medicated_tick_bath',
    label: 'Medicated Anti-Tick & Flea Spa',
    price: 799,
    duration: '60 min',
    services: [
      'Medicated Anti-Tick Shampoo Soak',
      'Skin & Coat Check',
      'Blow Dry & Fine Comb Check',
      'Ear Cleaning',
      'Paw Pad Balm',
    ],
  },
  {
    id: 'puppy_kitten_care',
    label: 'Puppy & Kitten Gentle Care',
    price: 699,
    duration: '50 min',
    services: [
      'Tear-Free Mild Bath',
      'Low-Noise Gentle Dry',
      'Face & Eye Trim',
      'Nail Tip Clipping',
      'Gentle Coat Brush',
    ],
  },
  {
    id: 'nail_ear_hygiene',
    label: 'Nail, Ear & Hygiene Express',
    price: 349,
    duration: '25 min',
    services: ['Nail Clipping & Filing', 'Ear Cleaning', 'Sanitary Trim', 'Paw Hair Trim'],
  },
  {
    id: 'custom',
    label: 'Custom Grooming Package',
    price: 600,
    duration: 'Custom',
    services: ['Warm Shampoo Bath', 'Nail Clipping & Paw Trim'],
  },
];

const ALL_SERVICE_OPTIONS = [
  'Warm Shampoo Bath',
  'Medicated Anti-Tick Shampoo Soak',
  'Oatmeal Sensitive Skin Bath',
  'Conditioning Rinse',
  'Blow Dry & Brushing',
  'Full Body Haircut & Styling',
  'De-shedding & Detangling',
  'Nail Clipping & Paw Trim',
  'Ear Cleaning',
  'Eye & Face Trim',
  'Sanitary Trim & Cologne',
  'Teeth Brushing',
  'Paw Pad Balm',
];

const STATUS_META: Record<
  GroomingStatus,
  { label: string; textClass: string; next?: GroomingStatus; nextLabel?: string }
> = {
  scheduled: {
    label: 'Scheduled',
    textClass: 'text-sky-700 font-semibold',
    next: 'checked_in',
    nextLabel: 'Check In',
  },
  checked_in: {
    label: 'Checked In',
    textClass: 'text-indigo-700 font-semibold',
    next: 'in_progress',
    nextLabel: 'Start',
  },
  in_progress: {
    label: 'In Grooming',
    textClass: 'text-amber-700 font-semibold',
    next: 'ready_for_pickup',
    nextLabel: 'Mark Ready',
  },
  ready_for_pickup: {
    label: 'Ready',
    textClass: 'text-teal-700 font-semibold',
    next: 'completed',
    nextLabel: 'Complete',
  },
  completed: {
    label: 'Completed',
    textClass: 'text-emerald-700 font-semibold',
  },
  cancelled: {
    label: 'Cancelled',
    textClass: 'text-rose-700 font-semibold',
  },
};

function nowTimeHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function addDaysISO(baseISO: string, days: number): string {
  const dt = new Date(`${baseISO}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return '';
  dt.setDate(dt.getDate() + days);
  return dt.toISOString().slice(0, 10);
}

interface PetGroomingPanelProps {
  onNotify?: (message: string) => void;
}

export function PetGroomingPanel({ onNotify }: PetGroomingPanelProps) {
  const { shop, operator, isAdmin, lang, customers, petGroomings } = useShop();

  const today = todayISO();
  const [activeSubTab, setActiveSubTab] = useState<'bookings' | 'packages'>('bookings');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'in_grooming' | 'pending' | GroomingStatus>('all');

  // Booking Modal state
  const [showModal, setShowModal] = useState(false);
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [editing, setEditing] = useState<PetGroomingAppointment | null>(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerMobile, setCustomerMobile] = useState('');
  const [petName, setPetName] = useState('');
  const [petSpecies, setPetSpecies] = useState<PetSpecies>('Dog');
  const [petBreed, setPetBreed] = useState('');
  const [coatType, setCoatType] = useState<PetCoatType>('Medium');
  const [petWeightKg, setPetWeightKg] = useState('12');
  const [packageType, setPackageType] = useState<GroomingPackageType>('full_grooming');
  const [services, setServices] = useState<string[]>(GROOMING_PACKAGES[1].services);
  const [groomerName, setGroomerName] = useState('');
  const [scheduledDate, setScheduledDate] = useState(today);
  const [scheduledTime, setScheduledTime] = useState(nowTimeHHMM());
  const [status, setStatus] = useState<GroomingStatus>('scheduled');
  const [groomingNotes, setGroomingNotes] = useState('');
  const [nextGroomingDate, setNextGroomingDate] = useState(addDaysISO(today, 30));
  const [serviceFee, setServiceFee] = useState(String(GROOMING_PACKAGES[1].price));
  const [discountAmount, setDiscountAmount] = useState('0');
  const [paymentStatus, setPaymentStatus] = useState<'paid' | 'pending'>('pending');
  const [paymentMode, setPaymentMode] = useState<'Cash' | 'UPI' | 'Credit'>('UPI');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Print receipt & Delete confirm
  const [receiptItem, setReceiptItem] = useState<PetGroomingAppointment | null>(null);
  const [deletingItem, setDeletingItem] = useState<PetGroomingAppointment | null>(null);
  const [deleting, setDeleting] = useState(false);

  const stats = useMemo(() => {
    let todayCount = 0;
    let activeQueue = 0;
    let pendingPaymentCount = 0;
    let inProgressCount = 0;
    let readyCount = 0;
    let completedCount = 0;
    let revenuePaid = 0;

    for (const g of petGroomings) {
      if (g.scheduledDate === today && g.status !== 'cancelled') todayCount++;
      if (
        g.status === 'scheduled' ||
        g.status === 'checked_in' ||
        g.status === 'in_progress' ||
        g.status === 'ready_for_pickup'
      ) {
        activeQueue++;
      }
      if (g.paymentStatus === 'pending' && g.status !== 'cancelled') {
        pendingPaymentCount++;
      }
      if (g.status === 'in_progress') inProgressCount++;
      if (g.status === 'ready_for_pickup') readyCount++;
      if (g.status === 'completed') completedCount++;
      if (g.paymentStatus === 'paid' && g.status !== 'cancelled') {
        revenuePaid += g.totalAmount || 0;
      }
    }
    return {
      total: petGroomings.length,
      todayCount,
      activeQueue,
      pendingPaymentCount,
      inProgressCount,
      readyCount,
      completedCount,
      revenuePaid: round2(revenuePaid),
    };
  }, [petGroomings, today]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return petGroomings.filter((g) => {
      if (statusFilter === 'in_grooming') {
        if (
          g.status !== 'scheduled' &&
          g.status !== 'checked_in' &&
          g.status !== 'in_progress' &&
          g.status !== 'ready_for_pickup'
        ) {
          return false;
        }
      } else if (statusFilter === 'pending') {
        if (g.paymentStatus !== 'pending' || g.status === 'cancelled') {
          return false;
        }
      } else if (statusFilter !== 'all' && g.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        g.bookingCode.toLowerCase().includes(q) ||
        g.petName.toLowerCase().includes(q) ||
        g.petBreed.toLowerCase().includes(q) ||
        g.customerName.toLowerCase().includes(q) ||
        g.customerMobile.toLowerCase().includes(q) ||
        g.groomerName.toLowerCase().includes(q)
      );
    });
  }, [petGroomings, search, statusFilter]);

  const computedTotal = useMemo(() => {
    const fee = Math.max(0, Number(serviceFee) || 0);
    const disc = Math.max(0, Math.min(fee, Number(discountAmount) || 0));
    return round2(fee - disc);
  }, [serviceFee, discountAmount]);

  const openNewWithPackage = (preset: GroomingPackagePreset = GROOMING_PACKAGES[1]) => {
    setEditing(null);
    setShowMoreOptions(preset.id === 'custom');
    setSelectedCustomerId('');
    setCustomerName('');
    setCustomerMobile('');
    setPetName('');
    setPetSpecies('Dog');
    setPetBreed('');
    setCoatType('Medium');
    setPetWeightKg('12');
    setPackageType(preset.id);
    setServices([...preset.services]);
    setGroomerName(operator?.name || shop?.ownerName || 'Clinic Groomer');
    setScheduledDate(today);
    setScheduledTime(nowTimeHHMM());
    setStatus('scheduled');
    setGroomingNotes('');
    setNextGroomingDate(addDaysISO(today, 30));
    setServiceFee(String(preset.price));
    setDiscountAmount('0');
    setPaymentStatus('pending');
    setPaymentMode('UPI');
    setFormError('');
    setShowModal(true);
  };

  const openEdit = (appt: PetGroomingAppointment) => {
    setEditing(appt);
    setShowMoreOptions(true);
    setSelectedCustomerId(appt.customerId || '');
    setCustomerName(appt.customerName);
    setCustomerMobile(appt.customerMobile);
    setPetName(appt.petName);
    setPetSpecies(appt.petSpecies);
    setPetBreed(appt.petBreed);
    setCoatType(appt.coatType);
    setPetWeightKg(String(appt.petWeightKg || 0));
    setPackageType(appt.packageType);
    setServices([...appt.services]);
    setGroomerName(appt.groomerName);
    setScheduledDate(appt.scheduledDate);
    setScheduledTime(appt.scheduledTime);
    setStatus(appt.status);
    setGroomingNotes(appt.groomingNotes);
    setNextGroomingDate(appt.nextGroomingDate || '');
    setServiceFee(String(appt.serviceFee));
    setDiscountAmount(String(appt.discountAmount));
    setPaymentStatus(appt.paymentStatus);
    setPaymentMode(appt.paymentMode);
    setFormError('');
    setShowModal(true);
  };

  const handlePackageChange = (pkgId: GroomingPackageType) => {
    setPackageType(pkgId);
    const preset = GROOMING_PACKAGES.find((p) => p.id === pkgId);
    if (preset) {
      setServices([...preset.services]);
      setServiceFee(String(preset.price));
      if (pkgId === 'custom') setShowMoreOptions(true);
    }
  };

  const toggleService = (svc: string) => {
    setServices((prev) => {
      if (prev.includes(svc)) {
        return prev.length > 1 ? prev.filter((s) => s !== svc) : prev;
      }
      if (prev.length >= 12) return prev;
      return [...prev, svc];
    });
  };

  const handleCustomerPick = (cid: string, customerObj?: Customer) => {
    setSelectedCustomerId(cid);
    const c = customerObj || customers.find((item) => item.id === cid);
    if (c) {
      setCustomerName(c.name);
      setCustomerMobile(c.mobile);
    } else if (!cid) {
      setCustomerName('');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop || !operator) return;
    if (!customerName.trim() || !petName.trim() || !groomerName.trim()) {
      setFormError('Pet name, owner name, and groomer name are required.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      await savePetGrooming(shop, operator, {
        id: editing?.id,
        customerId: selectedCustomerId || undefined,
        customerName,
        customerMobile,
        petName,
        petSpecies,
        petBreed,
        coatType,
        petWeightKg: Number(petWeightKg) || 0,
        packageType,
        services,
        groomerName,
        scheduledDate,
        scheduledTime,
        status,
        groomingNotes,
        nextGroomingDate: nextGroomingDate || undefined,
        serviceFee: Number(serviceFee) || 0,
        discountAmount: Number(discountAmount) || 0,
        paymentStatus,
        paymentMode,
      });
      setShowModal(false);
      setActiveSubTab('bookings');
      onNotify?.(
        editing
          ? `Updated grooming booking for ${petName}.`
          : `Booked grooming appointment for ${petName} (${customerName}).`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save grooming booking.');
    } finally {
      setSaving(false);
    }
  };

  const handleAdvanceStatus = async (appt: PetGroomingAppointment) => {
    if (!shop || !operator) return;
    const next = STATUS_META[appt.status].next;
    if (!next) return;
    try {
      await updatePetGroomingSession(shop, operator, appt, {
        status: next,
        paymentStatus: next === 'completed' ? 'paid' : appt.paymentStatus,
      });
      onNotify?.(`${appt.petName} (${appt.bookingCode}) moved to ${STATUS_META[next].label}.`);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Unable to update grooming status.');
    }
  };

  const handleMarkPaid = async (appt: PetGroomingAppointment) => {
    if (!shop || !operator) return;
    try {
      await updatePetGroomingSession(shop, operator, appt, {
        paymentStatus: 'paid',
        paymentMode: appt.paymentMode === 'Credit' ? 'UPI' : appt.paymentMode,
      });
      onNotify?.(`Marked ${appt.bookingCode} as paid.`);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Unable to update payment status.');
    }
  };

  const confirmDelete = async () => {
    if (!shop || !operator || !deletingItem) return;
    setDeleting(true);
    try {
      await deletePetGrooming(shop, operator, deletingItem);
      onNotify?.(`Removed grooming booking ${deletingItem.bookingCode}.`);
      setDeletingItem(null);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Unable to delete grooming booking.');
      setDeletingItem(null);
    } finally {
      setDeleting(false);
    }
  };

  const buildPickupWhatsAppUrl = (appt: PetGroomingAppointment) => {
    const cleanPhone = appt.customerMobile.replace(/[^0-9]/g, '');
    const phone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    const storeName = shop?.shopName || 'SK Vet Clinic & Grooming';
    const pkgLabel =
      GROOMING_PACKAGES.find((p) => p.id === appt.packageType)?.label || appt.packageType;
    const text = [
      `Hello ${appt.customerName}!`,
      appt.status === 'ready_for_pickup'
        ? `Great news from ${storeName} — *${appt.petName}* has finished grooming and is ready for pickup!`
        : `Booking update from ${storeName} for *${appt.petName}* (${appt.bookingCode}):`,
      `Package: ${pkgLabel}`,
      `Date & Time: ${appt.scheduledDate} at ${appt.scheduledTime}`,
      `Status: ${STATUS_META[appt.status].label}`,
      `Total: ${formatCurrency(appt.totalAmount)} (${appt.paymentStatus === 'paid' ? 'Paid' : 'Pending'})`,
    ].join('\n');
    return phone
      ? `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
  };

  const packageLabel = (id: GroomingPackageType) =>
    GROOMING_PACKAGES.find((p) => p.id === id)?.label || id;

  const statusTabs = [
    { id: 'all' as const, label: lang === 'te' ? 'అన్నీ' : 'All', count: stats.total },
    {
      id: 'in_grooming' as const,
      label: lang === 'te' ? 'గ్రూమింగ్‌లో' : 'In Grooming',
      count: stats.activeQueue,
    },
    {
      id: 'pending' as const,
      label: lang === 'te' ? 'పెండింగ్' : 'Pending',
      count: stats.pendingPaymentCount,
    },
    {
      id: 'completed' as const,
      label: lang === 'te' ? 'పూర్తయినవి' : 'Completed',
      count: stats.completedCount,
    },
  ];

  const hasFilters = statusFilter !== 'all' || search.trim().length > 0;

  return (
    <section
      aria-label={lang === 'te' ? 'గ్రూమింగ్' : 'Grooming'}
      className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
    >
      {/* Unified Header + Top-Right Stacked 3-Tab Card (matching Stock Inventory) */}
      <div className="px-4 sm:px-6 pt-4 pb-3.5 border-b border-slate-200 bg-white min-w-0">
        <div className="flex items-start sm:items-center justify-between gap-3">
          <div className="flex items-baseline gap-x-2.5 gap-y-0.5 flex-wrap min-w-0 pt-0.5 sm:pt-0">
            <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900">
              {lang === 'te' ? 'గ్రూమింగ్' : 'Grooming'}
            </h1>
            <span className="text-xs text-slate-500 font-mono-num tabular-nums">
              {stats.todayCount} today · {stats.activeQueue} active ·{' '}
              <span className={stats.readyCount > 0 ? 'text-teal-700 font-semibold' : ''}>
                {stats.readyCount} ready
              </span>{' '}
              ·{' '}
              <span className="text-emerald-700 font-semibold">
                {formatCurrency(stats.revenuePaid)} paid
              </span>
            </span>
          </div>

          {/* Unified 3-Tab Top-Right Control (stacked on mobile, horizontal on desktop) */}
          <div
            role="tablist"
            aria-label="Grooming sections"
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={!showModal && activeSubTab === 'bookings'}
              onClick={() => setActiveSubTab('bookings')}
              className={`h-9 sm:h-8 min-w-[126px] sm:min-w-0 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                !showModal && activeSubTab === 'bookings'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'bg-white text-slate-800 hover:bg-rose-50/70'
              }`}
            >
              <Scissors
                className={`w-3.5 h-3.5 shrink-0 ${
                  !showModal && activeSubTab === 'bookings' ? 'text-white' : 'text-rose-700'
                }`}
              />
              <span className="whitespace-nowrap">{lang === 'te' ? 'బుకింగ్‌లు' : 'Bookings'}</span>
              <span
                className={`font-mono-num tabular-nums text-[11px] whitespace-nowrap ${
                  !showModal && activeSubTab === 'bookings' ? 'text-white/90' : 'text-slate-500 font-bold'
                }`}
              >
                ({stats.total})
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={!showModal && activeSubTab === 'packages'}
              onClick={() => setActiveSubTab('packages')}
              className={`h-9 sm:h-8 min-w-[126px] sm:min-w-0 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                !showModal && activeSubTab === 'packages'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-white text-slate-800 hover:bg-indigo-50/70'
              }`}
            >
              <ListChecks
                className={`w-3.5 h-3.5 shrink-0 ${
                  !showModal && activeSubTab === 'packages' ? 'text-white' : 'text-indigo-700'
                }`}
              />
              <span className="whitespace-nowrap">{lang === 'te' ? 'ప్యాకేజీలు' : 'Packages'}</span>
              <span
                className={`font-mono-num tabular-nums text-[11px] whitespace-nowrap ${
                  !showModal && activeSubTab === 'packages' ? 'text-white/90' : 'text-slate-500 font-bold'
                }`}
              >
                ({GROOMING_PACKAGES.length})
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={showModal}
              onClick={() => openNewWithPackage(GROOMING_PACKAGES[1])}
              className={`h-9 sm:h-8 min-w-[126px] sm:min-w-0 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                showModal
                  ? 'bg-teal-600 text-white shadow-xs'
                  : 'bg-white text-slate-800 hover:bg-teal-50/70'
              }`}
            >
              <Plus
                className={`w-3.5 h-3.5 shrink-0 ${showModal ? 'text-white' : 'text-teal-700'}`}
              />
              <span className="whitespace-nowrap">
                {lang === 'te' ? 'గ్రూమింగ్ బుక్ చేయి' : 'Book Grooming'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Sub-Tab 1: Live Bookings Queue */}
      {activeSubTab === 'bookings' && (
        <div>
          {/* Scrollable Segmented Status Tabs + Search Bar */}
          <div className="px-4 sm:px-6 py-3 border-b border-slate-100 bg-slate-50/50 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 min-w-0">
            <div
              role="tablist"
              aria-label="Filter grooming bookings by status"
              className="w-full lg:w-auto flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg overflow-x-auto touch-pan-x shrink-0"
            >
              {statusTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === tab.id}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`flex-none sm:flex-1 min-w-max shrink-0 min-h-[42px] sm:min-h-[36px] inline-flex items-center justify-center gap-1 px-3 text-xs font-semibold rounded-md transition-all active:scale-[0.98] whitespace-nowrap cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'text-slate-700 hover:text-slate-900 hover:bg-white/80'
                  }`}
                >
                  <span className="whitespace-nowrap">{tab.label}</span>
                  <span
                    className={`font-mono-num tabular-nums text-[11px] whitespace-nowrap ${
                      statusFilter === tab.id ? 'text-white/85' : 'text-slate-500'
                    }`}
                  >
                    ({tab.count})
                  </span>
                </button>
              ))}
            </div>

            <div className="relative w-full lg:w-64 shrink-0">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  lang === 'te'
                    ? 'పెంపుడు జంతువు, యజమాని, కోడ్...'
                    : 'Search pet, owner, code...'
                }
                className="w-full h-9 pl-9 pr-8 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-rose-500"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Bookings List */}
          {filtered.length === 0 ? (
            <div className="py-12 px-4 text-center">
              <Scissors className="w-8 h-8 text-slate-400 mx-auto mb-2.5" />
              <p className="text-sm font-semibold text-slate-700">
                {hasFilters ? 'No matching grooming bookings' : 'No grooming appointments yet'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {hasFilters
                  ? 'Try clearing your search or status filter.'
                  : 'Book a bath, haircut, or spa session to get started.'}
              </p>
              <div className="mt-4">
                {hasFilters ? (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('all');
                      setSearch('');
                    }}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                  >
                    Clear Filters
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => openNewWithPackage(GROOMING_PACKAGES[1])}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Book Grooming
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filtered.map((appt) => {
                const meta = STATUS_META[appt.status];
                return (
                  <div
                    key={appt.id}
                    className="px-4 sm:px-6 py-3.5 hover:bg-slate-50/70 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-3"
                  >
                    {/* Left: Pet, Owner & Package */}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-baseline justify-between gap-2 md:justify-start">
                        <div className="min-w-0 truncate">
                          <span className="text-sm font-semibold text-slate-900">
                            {appt.petName}
                          </span>
                          <span className="text-xs text-slate-500">
                            {' · '}
                            {appt.petSpecies}
                            {appt.petBreed ? ` (${appt.petBreed})` : ''}
                          </span>
                        </div>
                        {/* Mobile-only amount on top right */}
                        <div className="md:hidden text-right shrink-0 font-mono-num tabular-nums">
                          <span className="text-sm font-bold text-slate-900">
                            {formatCurrency(appt.totalAmount)}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                        <span className={meta.textClass}>{meta.label}</span>
                        <span aria-hidden="true" className="text-slate-400">
                          ·
                        </span>
                        <span className="font-medium text-slate-800">
                          {packageLabel(appt.packageType)}
                        </span>
                        <span aria-hidden="true" className="text-slate-400">
                          ·
                        </span>
                        <span className="font-mono-num tabular-nums text-slate-600">
                          {appt.scheduledDate} {appt.scheduledTime}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600">
                        <span>
                          {appt.customerName}
                          {appt.customerMobile ? ` (${appt.customerMobile})` : ''}
                        </span>
                        <span aria-hidden="true" className="text-slate-400">
                          ·
                        </span>
                        <span className="font-mono-num tabular-nums">{appt.bookingCode}</span>
                        {appt.groomerName && (
                          <>
                            <span aria-hidden="true" className="text-slate-400">
                              ·
                            </span>
                            <span>{appt.groomerName}</span>
                          </>
                        )}
                        {appt.nextGroomingDate && (
                          <>
                            <span aria-hidden="true" className="text-slate-400">
                              ·
                            </span>
                            <span className="font-mono-num tabular-nums">
                              Next due {appt.nextGroomingDate}
                            </span>
                          </>
                        )}
                        {/* Mobile-only payment status */}
                        <span className="md:hidden">
                          {' · '}
                          <span
                            className={
                              appt.paymentStatus === 'paid'
                                ? 'text-emerald-700 font-semibold'
                                : 'text-amber-700 font-semibold'
                            }
                          >
                            {appt.paymentStatus === 'paid' ? 'Paid' : 'Pending'}
                          </span>
                          {' ('}
                          {appt.paymentMode}
                          {')'}
                        </span>
                      </div>
                    </div>

                    {/* Desktop Amount & Payment Status */}
                    <div className="hidden md:block text-right shrink-0 font-mono-num tabular-nums min-w-[110px]">
                      <div className="text-sm font-bold text-slate-900">
                        {formatCurrency(appt.totalAmount)}
                      </div>
                      <div className="text-[11px] mt-0.5">
                        <span
                          className={
                            appt.paymentStatus === 'paid'
                              ? 'text-emerald-700 font-semibold'
                              : 'text-amber-700 font-semibold'
                          }
                        >
                          {appt.paymentStatus === 'paid' ? 'Paid' : 'Pending'}
                        </span>
                        <span className="text-slate-600"> · {appt.paymentMode}</span>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center justify-between md:justify-end gap-1.5 shrink-0 pt-1 md:pt-0 border-t border-slate-100 md:border-t-0">
                      <div className="flex items-center gap-1.5">
                        {meta.next && (
                          <button
                            type="button"
                            onClick={() => handleAdvanceStatus(appt)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                          >
                            {meta.nextLabel}
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {appt.paymentStatus === 'pending' && appt.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => handleMarkPaid(appt)}
                            title="Mark Paid"
                            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 border border-emerald-200/80 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span className="sm:hidden">Paid</span>
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-0.5">
                        <a
                          href={buildPickupWhatsAppUrl(appt)}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="WhatsApp Owner"
                          className="p-2 text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors"
                        >
                          <MessageCircle className="w-4 h-4" />
                        </a>
                        <button
                          type="button"
                          onClick={() => setReceiptItem(appt)}
                          title="Print Grooming Slip"
                          className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEdit(appt)}
                              title="Edit Booking"
                              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingItem(appt)}
                              title="Delete Booking"
                              className="p-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Sub-Tab 2: Grooming Packages Menu (Clean Hairline List) */}
      {activeSubTab === 'packages' && (
        <div className="divide-y divide-slate-100">
          {GROOMING_PACKAGES.map((pkg) => (
            <div
              key={pkg.id}
              onClick={() => openNewWithPackage(pkg)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openNewWithPackage(pkg);
                }
              }}
              className="px-4 sm:px-6 py-3.5 hover:bg-slate-50/80 transition-colors flex items-center justify-between gap-4 cursor-pointer group"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="text-sm font-semibold text-slate-900 group-hover:text-rose-700 transition-colors">
                    {pkg.label}
                  </span>
                  <span className="text-xs text-slate-500 font-mono-num">
                    {pkg.duration} · {pkg.services.length} services
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1 line-clamp-1">
                  {pkg.services.join(' · ')}
                </p>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span className="font-mono-num tabular-nums text-sm font-bold text-slate-900">
                  {formatCurrency(pkg.price)}
                </span>
                <span className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 group-hover:bg-rose-600 group-hover:text-white rounded-lg transition-colors whitespace-nowrap">
                  Book
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Book / Edit Grooming Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white z-10">
              <h2 className="text-base font-bold text-slate-900">
                {editing ? `Edit Grooming · ${editing.bookingCode}` : 'Book Grooming'}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Close modal"
                className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4">
              {/* Customer (Select / New) & Mobile */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <CustomerSelectOrNewField
                  customers={customers}
                  selectedCustomerId={selectedCustomerId}
                  customerName={customerName}
                  onSelectCustomer={handleCustomerPick}
                  onCustomerNameChange={setCustomerName}
                  initialMobile={customerMobile}
                  resetKey={showModal ? editing?.id || 'new' : 'closed'}
                />
                <label className="block">
                  <span className="text-xs font-semibold text-slate-700">Mobile</span>
                  <input
                    type="text"
                    value={customerMobile}
                    onChange={(e) => setCustomerMobile(e.target.value)}
                    placeholder="10-digit mobile"
                    className="mt-1 w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg"
                  />
                </label>
              </div>

              {/* Pet Name, Species, Breed */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <label className="block col-span-2 sm:col-span-1">
                  <span className="text-xs font-semibold text-slate-700">Pet Name *</span>
                  <input
                    type="text"
                    required
                    value={petName}
                    onChange={(e) => setPetName(e.target.value)}
                    placeholder="e.g., Bruno"
                    className="mt-1 w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-slate-700">Species</span>
                  <select
                    value={petSpecies}
                    onChange={(e) => setPetSpecies(e.target.value as PetSpecies)}
                    className="mt-1 w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    {PET_SPECIES_OPTIONS.map((sp) => (
                      <option key={sp} value={sp}>
                        {sp}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-slate-700">Breed</span>
                  <input
                    type="text"
                    value={petBreed}
                    onChange={(e) => setPetBreed(e.target.value)}
                    placeholder="e.g., Shih Tzu"
                    className="mt-1 w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </label>
              </div>

              {/* Package + Date/Time */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-semibold text-slate-700">Package</span>
                  <select
                    value={packageType}
                    onChange={(e) => handlePackageChange(e.target.value as GroomingPackageType)}
                    className="mt-1 w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    {GROOMING_PACKAGES.map((pkg) => (
                      <option key={pkg.id} value={pkg.id}>
                        {pkg.label} ({formatCurrency(pkg.price)})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-slate-700">Groomer *</span>
                  <input
                    type="text"
                    required
                    value={groomerName}
                    onChange={(e) => setGroomerName(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="block">
                  <span className="text-xs font-semibold text-slate-700">Date *</span>
                  <input
                    type="date"
                    required
                    value={scheduledDate}
                    onChange={(e) => setScheduledDate(e.target.value)}
                    className="mt-1 w-full px-2.5 py-2 text-xs font-mono-num border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-slate-700">Time *</span>
                  <input
                    type="time"
                    required
                    value={scheduledTime}
                    onChange={(e) => setScheduledTime(e.target.value)}
                    className="mt-1 w-full px-2.5 py-2 text-xs font-mono-num border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-slate-700">Status</span>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as GroomingStatus)}
                    className="mt-1 w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    {(Object.keys(STATUS_META) as GroomingStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {STATUS_META[st].label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Billing Row */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <label className="block">
                  <span className="text-xs font-semibold text-slate-700">Fee (₹)</span>
                  <input
                    type="number"
                    min="0"
                    value={serviceFee}
                    onChange={(e) => setServiceFee(e.target.value)}
                    className="mt-1 w-full px-2.5 py-2 text-xs font-mono-num border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-slate-700">Discount</span>
                  <input
                    type="number"
                    min="0"
                    value={discountAmount}
                    onChange={(e) => setDiscountAmount(e.target.value)}
                    className="mt-1 w-full px-2.5 py-2 text-xs font-mono-num border border-slate-200 rounded-lg"
                  />
                </label>
                <div className="block">
                  <span className="text-xs font-semibold text-slate-700">Total</span>
                  <div className="mt-1 px-2.5 py-2 text-xs font-mono-num tabular-nums font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
                    {formatCurrency(computedTotal)}
                  </div>
                </div>
                <label className="block">
                  <span className="text-xs font-semibold text-slate-700">Payment</span>
                  <select
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value as 'paid' | 'pending')}
                    className="mt-1 w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="pending">Pending</option>
                    <option value="paid">Paid</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-slate-700">Mode</span>
                  <select
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value as 'Cash' | 'UPI' | 'Credit')}
                    className="mt-1 w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="UPI">UPI</option>
                    <option value="Cash">Cash</option>
                    <option value="Credit">Credit</option>
                  </select>
                </label>
              </div>

              {/* Collapsible Optional Details (Services, Coat, Weight, Notes, Next Due) */}
              <div className="border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setShowMoreOptions((prev) => !prev)}
                  className="w-full flex items-center justify-between text-xs font-semibold text-slate-600 hover:text-slate-900 py-1 cursor-pointer"
                >
                  <span>
                    Services ({services.length}), Coat &amp; Notes
                  </span>
                  {showMoreOptions ? (
                    <ChevronUp className="w-4 h-4 text-slate-500" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500" />
                  )}
                </button>

                {showMoreOptions && (
                  <div className="mt-3 space-y-3">
                    <div className="flex flex-wrap gap-1.5">
                      {ALL_SERVICE_OPTIONS.map((svc) => {
                        const checked = services.includes(svc);
                        return (
                          <button
                            key={svc}
                            type="button"
                            onClick={() => toggleService(svc)}
                            className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors cursor-pointer ${
                              checked
                                ? 'bg-rose-600 text-white border-rose-600'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {svc}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <label className="block">
                        <span className="text-xs font-semibold text-slate-700">Coat</span>
                        <select
                          value={coatType}
                          onChange={(e) => setCoatType(e.target.value as PetCoatType)}
                          className="mt-1 w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                        >
                          {COAT_TYPES.map((ct) => (
                            <option key={ct} value={ct}>
                              {ct}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="text-xs font-semibold text-slate-700">Weight (kg)</span>
                        <input
                          type="number"
                          min="0"
                          max="150"
                          step="0.5"
                          value={petWeightKg}
                          onChange={(e) => setPetWeightKg(e.target.value)}
                          className="mt-1 w-full px-2.5 py-2 text-xs font-mono-num border border-slate-200 rounded-lg"
                        />
                      </label>
                      <label className="block">
                        <span className="text-xs font-semibold text-slate-700">Next Due</span>
                        <input
                          type="date"
                          value={nextGroomingDate}
                          onChange={(e) => setNextGroomingDate(e.target.value)}
                          className="mt-1 w-full px-2.5 py-2 text-xs font-mono-num border border-slate-200 rounded-lg"
                        />
                      </label>
                    </div>

                    <label className="block">
                      <span className="text-xs font-semibold text-slate-700">Notes</span>
                      <input
                        type="text"
                        value={groomingNotes}
                        onChange={(e) => setGroomingNotes(e.target.value)}
                        placeholder="Coat condition, behavior, or trim preference"
                        className="mt-1 w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      />
                    </label>
                  </div>
                )}
              </div>

              {formError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
                  {formError}
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-200 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editing ? 'Update Booking' : 'Confirm Booking'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Grooming Slip Modal */}
      {receiptItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xl w-full max-w-md p-6 space-y-4">
            <div className="border-b border-slate-200 pb-3 flex items-start justify-between">
              <div>
                <div className="text-xs font-semibold text-rose-700">Grooming Slip</div>
                <h3 className="text-base font-bold text-slate-900">{shop?.shopName}</h3>
                <p className="text-xs text-slate-500">{shop?.mobile}</p>
              </div>
              <div className="text-right font-mono-num tabular-nums text-xs">
                <div className="font-bold text-slate-900">{receiptItem.bookingCode}</div>
                <div className="text-slate-500">
                  {receiptItem.scheduledDate} {receiptItem.scheduledTime}
                </div>
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Pet</span>
                <span className="font-semibold text-slate-900">
                  {receiptItem.petName} ({receiptItem.petSpecies}
                  {receiptItem.petBreed ? ` · ${receiptItem.petBreed}` : ''})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Owner</span>
                <span className="font-semibold text-slate-900">
                  {receiptItem.customerName}{' '}
                  {receiptItem.customerMobile ? `(${receiptItem.customerMobile})` : ''}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Package</span>
                <span className="font-semibold text-slate-900">
                  {packageLabel(receiptItem.packageType)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Groomer</span>
                <span className="text-slate-800">{receiptItem.groomerName}</span>
              </div>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs">
              <div className="text-xs font-semibold text-slate-600 mb-1">Services Performed</div>
              <div className="text-slate-700">{receiptItem.services.join(' · ')}</div>
              {receiptItem.groomingNotes && (
                <div className="text-slate-500 mt-1.5 pt-1.5 border-t border-slate-200">
                  Notes: {receiptItem.groomingNotes}
                </div>
              )}
            </div>

            <div className="border-t border-slate-200 pt-3 space-y-1 text-xs font-mono-num tabular-nums">
              <div className="flex justify-between text-slate-600">
                <span>Service Fee</span>
                <span>{formatCurrency(receiptItem.serviceFee)}</span>
              </div>
              {receiptItem.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span>-{formatCurrency(receiptItem.discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-bold text-slate-900 pt-1">
                <span>Total ({receiptItem.paymentMode})</span>
                <span>
                  {formatCurrency(receiptItem.totalAmount)} ·{' '}
                  {receiptItem.paymentStatus === 'paid' ? 'Paid' : 'Pending'}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 no-print">
              <button
                type="button"
                onClick={() => setReceiptItem(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 border border-slate-200 rounded-lg cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Slip
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {deletingItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xl w-full max-w-md p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Delete Grooming Booking?</h3>
            <p className="text-xs text-slate-600">
              Permanently remove booking{' '}
              <span className="font-semibold text-slate-900">
                {deletingItem.bookingCode} ({deletingItem.petName})
              </span>
              ?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingItem(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 border border-slate-200 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDelete}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer disabled:opacity-60"
              >
                {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
