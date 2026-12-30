import React, { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TrendingUp } from 'lucide-react';
import {
  Language,
  PetGroomingAppointment,
  Product,
  SalesInvoice,
  VetConsultation,
  VetPrescription,
} from '../types';
import { formatCurrency, round2, todayISO } from '../utils/calculations';
import {
  isAnyPetStoreProduct,
  isConsultationServiceItem,
  isGroomingServiceItem,
} from '../utils/petStoreCatalog';
import {
  defaultCustomFromISO,
  FinancialTimeline,
  FinancialTimelineControl,
  getTimelineDisplayLabel,
  resolveTimelineDates,
} from './FinancialTimelineControl';

interface RevenueBucket {
  key: string;
  label: string;
  rangeLabel: string;
  pharmacyRevenue: number;
  consultancyRevenue: number;
  petStoreRevenue: number;
  groomingRevenue: number;
  totalRevenue: number;
  invoiceCount: number;
  consultCount: number;
  groomingCount: number;
  rxCount: number;
}

interface Props {
  sales: SalesInvoice[];
  products: Product[];
  vetPrescriptions: VetPrescription[];
  consultations: VetConsultation[];
  petGroomings: PetGroomingAppointment[];
  lang: Language;
  onOpenReports?: () => void;
  timeline?: FinancialTimeline;
  onTimelineChange?: (next: FinancialTimeline) => void;
  customFrom?: string;
  customTo?: string;
  onCustomFromChange?: (iso: string) => void;
  onCustomToChange?: (iso: string) => void;
  hideTimelineControl?: boolean;
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const PET_FOOD_FALLBACK_REGEX =
  /\b(food|treat|treats|kibble|biscuit|chew|chews|gravy|diet|pouch|pouches|jerky|nutrition|meal|milk replacer|starter|puppy food|kitten food|dog food|cat food|wet food|dry food|pellet|feed|royal canin|pedigree|drools|whiskas|me-o|jerhigh)\b/i;

function parseLocalDate(iso: string): Date {
  const [y, m, d] = (iso || '').slice(0, 10).split('-').map(Number);
  return new Date(y || 2000, (m || 1) - 1, d || 1);
}

function toIsoDate(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getMondayOfWeek(dt: Date): Date {
  const copy = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
  const day = copy.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

function formatShortDate(dt: Date): string {
  return `${MONTH_SHORT[dt.getMonth()]} ${dt.getDate()}`;
}

function formatCompactINR(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(abs % 1000 === 0 ? 0 : 1)}k`;
  return `${sign}₹${Math.round(abs)}`;
}

function normalizePhone(phone: string | undefined): string {
  return (phone || '').replace(/\D/g, '').slice(-10);
}

function buildCustomerKeys(id?: string, mobile?: string, name?: string): string[] {
  const keys: string[] = [];
  if (id) keys.push(`id:${id}`);
  const ph = normalizePhone(mobile);
  if (ph.length === 10) keys.push(`ph:${ph}`);
  const nm = (name || '').trim().toLowerCase();
  if (nm) keys.push(`nm:${nm}`);
  return keys;
}

export function DashboardWeeklyRevenueChart({
  sales,
  products,
  vetPrescriptions,
  consultations,
  petGroomings,
  lang,
  onOpenReports,
  timeline: controlledTimeline,
  onTimelineChange,
  customFrom: controlledCustomFrom,
  customTo: controlledCustomTo,
  onCustomFromChange,
  onCustomToChange,
  hideTimelineControl = false,
}: Props) {
  const isTe = lang === 'te';
  const [localTimeline, setLocalTimeline] = useState<FinancialTimeline>('30d');
  const [localCustomFrom, setLocalCustomFrom] = useState<string>(() => defaultCustomFromISO());
  const [localCustomTo, setLocalCustomTo] = useState<string>(() => todayISO());
  const [focusedDept, setFocusedDept] = useState<
    'all' | 'pharmacy' | 'consultancy' | 'pet_store' | 'grooming'
  >('all');

  const timeline = controlledTimeline ?? localTimeline;
  const setTimeline = onTimelineChange ?? setLocalTimeline;
  const customFrom = controlledCustomFrom ?? localCustomFrom;
  const setCustomFrom = onCustomFromChange ?? setLocalCustomFrom;
  const customTo = controlledCustomTo ?? localCustomTo;
  const setCustomTo = onCustomToChange ?? setLocalCustomTo;

  const toggleDept = (dept: 'pharmacy' | 'consultancy' | 'pet_store' | 'grooming') => {
    setFocusedDept((prev) => (prev === dept ? 'all' : dept));
  };

  const { buckets, granularity, totals, dateBounds } = useMemo(() => {
    const todayStr = todayISO();
    const { startISO, endISO } = resolveTimelineDates(timeline, customFrom, customTo, todayStr);
    const startDt = parseLocalDate(startISO);
    const endDt = parseLocalDate(endISO);
    const spanDays = Math.max(
      1,
      Math.round((endDt.getTime() - startDt.getTime()) / (1000 * 60 * 60 * 24)) + 1
    );

    const mode: 'single' | 'daily' | 'weekly' | 'monthly' =
      spanDays <= 1 ? 'single' : spanDays <= 14 ? 'daily' : spanDays <= 95 ? 'weekly' : 'monthly';

    const bucketList: RevenueBucket[] = [];
    const bucketMap = new Map<string, RevenueBucket>();

    const makeEmptyBucket = (key: string, label: string, rangeLabel: string): RevenueBucket => ({
      key,
      label,
      rangeLabel,
      pharmacyRevenue: 0,
      consultancyRevenue: 0,
      petStoreRevenue: 0,
      groomingRevenue: 0,
      totalRevenue: 0,
      invoiceCount: 0,
      consultCount: 0,
      groomingCount: 0,
      rxCount: 0,
    });

    if (mode === 'single') {
      const lbl = startISO === todayStr ? (isTe ? 'ఈరోజు' : 'Today') : formatShortDate(startDt);
      const b = makeEmptyBucket(startISO, lbl, formatShortDate(startDt));
      bucketList.push(b);
      bucketMap.set(startISO, b);
    } else if (mode === 'daily') {
      const cur = new Date(startDt);
      while (cur <= endDt) {
        const key = toIsoDate(cur);
        const label =
          spanDays <= 7
            ? `${DAY_SHORT[cur.getDay()]} ${cur.getDate()}`
            : formatShortDate(cur);
        const b = makeEmptyBucket(key, label, `${DAY_SHORT[cur.getDay()]}, ${formatShortDate(cur)}`);
        bucketList.push(b);
        bucketMap.set(key, b);
        cur.setDate(cur.getDate() + 1);
      }
    } else if (mode === 'weekly') {
      const startMonday = getMondayOfWeek(startDt);
      const endMonday = getMondayOfWeek(endDt);
      const currentMondayStr = toIsoDate(getMondayOfWeek(parseLocalDate(todayStr)));
      const cur = new Date(startMonday);
      while (cur <= endMonday) {
        const key = toIsoDate(cur);
        const wEnd = new Date(cur);
        wEnd.setDate(cur.getDate() + 6);
        const label =
          key === currentMondayStr ? (isTe ? 'ఈ వారం' : 'This Wk') : formatShortDate(cur);
        const b = makeEmptyBucket(key, label, `${formatShortDate(cur)} – ${formatShortDate(wEnd)}`);
        bucketList.push(b);
        bucketMap.set(key, b);
        cur.setDate(cur.getDate() + 7);
      }
    } else {
      const cur = new Date(startDt.getFullYear(), startDt.getMonth(), 1);
      const endMonth = new Date(endDt.getFullYear(), endDt.getMonth(), 1);
      while (cur <= endMonth) {
        const key = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}`;
        const label = `${MONTH_SHORT[cur.getMonth()]} '${String(cur.getFullYear()).slice(-2)}`;
        const rangeLabel = `${MONTH_SHORT[cur.getMonth()]} ${cur.getFullYear()}`;
        const b = makeEmptyBucket(key, label, rangeLabel);
        bucketList.push(b);
        bucketMap.set(key, b);
        cur.setMonth(cur.getMonth() + 1);
      }
    }

    const resolveBucket = (dateStr: string): RevenueBucket | null => {
      const iso = (dateStr || '').slice(0, 10);
      if (!iso || iso < startISO || iso > endISO) return null;
      if (mode === 'single') return bucketMap.get(startISO) || null;
      if (mode === 'daily') return bucketMap.get(iso) || null;
      if (mode === 'weekly') {
        const mon = toIsoDate(getMondayOfWeek(parseLocalDate(iso)));
        return bucketMap.get(mon) || null;
      }
      return bucketMap.get(iso.slice(0, 7)) || null;
    };

    const productById = new Map<string, Product>();
    for (const p of products) {
      productById.set(p.id, p);
    }

    const billedConsultKeysByBucket = new Map<string, Set<string>>();
    const billedGroomKeysByBucket = new Map<string, Set<string>>();

    for (const inv of sales) {
      const bucket = resolveBucket(inv.invoiceDate);
      if (!bucket) continue;
      bucket.invoiceCount += 1;

      const items = inv.items || [];
      let rawPharmacy = 0;
      let rawConsult = 0;
      let rawPetStore = 0;
      let rawGrooming = 0;
      let hasConsultItem = false;
      let hasGroomItem = false;

      for (const item of items) {
        const lineAmt = Math.max(0, Number(item.totalAmount) || 0);
        if (isGroomingServiceItem(item)) {
          rawGrooming += lineAmt;
          hasGroomItem = true;
        } else if (isConsultationServiceItem(item)) {
          rawConsult += lineAmt;
          hasConsultItem = true;
        } else {
          const prod = productById.get(item.productId);
          const isPetStore = prod
            ? isAnyPetStoreProduct(prod)
            : item.category === 'pet_accessories' ||
              (item.category === 'dog_cat' && PET_FOOD_FALLBACK_REGEX.test(item.productName || ''));
          if (isPetStore) {
            rawPetStore += lineAmt;
          } else {
            rawPharmacy += lineAmt;
          }
        }
      }

      const rawSum = rawPharmacy + rawConsult + rawPetStore + rawGrooming;
      const grand = Math.max(0, Number(inv.grandTotal) || 0);

      if (rawSum > 0 && grand >= 0) {
        const factor = grand / rawSum;
        bucket.pharmacyRevenue = round2(bucket.pharmacyRevenue + rawPharmacy * factor);
        bucket.consultancyRevenue = round2(bucket.consultancyRevenue + rawConsult * factor);
        bucket.petStoreRevenue = round2(bucket.petStoreRevenue + rawPetStore * factor);
        bucket.groomingRevenue = round2(bucket.groomingRevenue + rawGrooming * factor);
      } else if (grand > 0) {
        bucket.pharmacyRevenue = round2(bucket.pharmacyRevenue + grand);
      }

      const custKeys = buildCustomerKeys(inv.customerId, inv.customerMobile, inv.customerName);
      if (hasConsultItem && custKeys.length > 0) {
        const set = billedConsultKeysByBucket.get(bucket.key) || new Set<string>();
        custKeys.forEach((k) => set.add(k));
        billedConsultKeysByBucket.set(bucket.key, set);
      }
      if (hasGroomItem && custKeys.length > 0) {
        const set = billedGroomKeysByBucket.get(bucket.key) || new Set<string>();
        custKeys.forEach((k) => set.add(k));
        billedGroomKeysByBucket.set(bucket.key, set);
      }
    }

    // Add standalone (unbilled-on-POS) Consultancy fees
    for (const c of consultations) {
      if (c.status === 'cancelled') continue;
      const bucket = resolveBucket(c.scheduledDate);
      if (!bucket) continue;
      bucket.consultCount += 1;

      const fee = Math.max(0, Number(c.consultationFee) || 0);
      if (fee <= 0) continue;
      const billedSet = billedConsultKeysByBucket.get(bucket.key);
      const custKeys = buildCustomerKeys(c.customerId, c.customerMobile, c.customerName);
      const alreadyBilled = Boolean(billedSet && custKeys.some((k) => billedSet.has(k)));
      if (!alreadyBilled) {
        bucket.consultancyRevenue = round2(bucket.consultancyRevenue + fee);
      }
    }

    // Add standalone (unbilled-on-POS) Grooming session fees
    for (const g of petGroomings) {
      if (g.status === 'cancelled') continue;
      const bucket = resolveBucket(g.scheduledDate);
      if (!bucket) continue;
      bucket.groomingCount += 1;

      const fee = Math.max(0, Number(g.totalAmount) || 0);
      if (fee <= 0) continue;
      const billedSet = billedGroomKeysByBucket.get(bucket.key);
      const custKeys = buildCustomerKeys(g.customerId, g.customerMobile, g.customerName);
      const alreadyBilled = Boolean(billedSet && custKeys.some((k) => billedSet.has(k)));
      if (!alreadyBilled) {
        bucket.groomingRevenue = round2(bucket.groomingRevenue + fee);
      }
    }

    // Count non-cancelled prescriptions written
    for (const rx of vetPrescriptions) {
      if (rx.status === 'cancelled') continue;
      const bucket = resolveBucket(rx.prescriptionDate);
      if (!bucket) continue;
      bucket.rxCount += 1;
    }

    let pharmacyTotal = 0;
    let consultancyTotal = 0;
    let petStoreTotal = 0;
    let groomingTotal = 0;
    let rxTotal = 0;
    let invoiceTotal = 0;
    let consultTotal = 0;
    let groomingCountTotal = 0;

    for (const b of bucketList) {
      b.totalRevenue = round2(
        b.pharmacyRevenue + b.consultancyRevenue + b.petStoreRevenue + b.groomingRevenue
      );
      pharmacyTotal = round2(pharmacyTotal + b.pharmacyRevenue);
      consultancyTotal = round2(consultancyTotal + b.consultancyRevenue);
      petStoreTotal = round2(petStoreTotal + b.petStoreRevenue);
      groomingTotal = round2(groomingTotal + b.groomingRevenue);
      rxTotal += b.rxCount;
      invoiceTotal += b.invoiceCount;
      consultTotal += b.consultCount;
      groomingCountTotal += b.groomingCount;
    }

    const combinedTotal = round2(
      pharmacyTotal + consultancyTotal + petStoreTotal + groomingTotal
    );

    return {
      buckets: bucketList,
      granularity: mode,
      dateBounds: { startISO, endISO },
      totals: {
        combinedTotal,
        pharmacyTotal,
        consultancyTotal,
        petStoreTotal,
        groomingTotal,
        rxTotal,
        invoiceTotal,
        consultTotal,
        groomingCountTotal,
        hasAnyData: combinedTotal > 0 || rxTotal > 0 || consultTotal > 0 || groomingCountTotal > 0,
      },
    };
  }, [
    sales,
    products,
    vetPrescriptions,
    consultations,
    petGroomings,
    timeline,
    customFrom,
    customTo,
    isTe,
  ]);

  const granularityLabel =
    granularity === 'single'
      ? isTe
        ? 'రోజువారీ'
        : 'Daily'
      : granularity === 'daily'
        ? isTe
          ? 'రోజువారీ'
          : 'Daily trend'
        : granularity === 'weekly'
          ? isTe
            ? 'వారపు ట్రెండ్'
            : 'Weekly trend'
          : isTe
            ? 'నెలవారీ ట్రెండ్'
            : 'Monthly trend';

  return (
    <div className="bg-white border-2 border-sky-300 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden min-w-0">
      {/* Header + Uniform App Timeline Control */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200/80 bg-slate-50/60 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-lg bg-sky-100 text-sky-700 border border-sky-200 flex items-center justify-center shrink-0 mt-0.5">
            <TrendingUp className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-sm font-bold text-slate-900">
                {isTe
                  ? 'అన్ని విభాగాల ఆదాయ ట్రెండ్'
                  : 'Unified Revenue Trend — All Departments'}
              </h2>
              {onOpenReports && (
                <button
                  type="button"
                  onClick={onOpenReports}
                  className="text-[11px] font-semibold text-sky-700 hover:text-sky-900 underline cursor-pointer"
                >
                  {isTe ? 'రిపోర్ట్స్' : 'Reports'}
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {getTimelineDisplayLabel(timeline, lang)} · {granularityLabel} ·{' '}
              <span className="font-mono-num">
                {dateBounds.startISO} – {dateBounds.endISO}
              </span>
            </p>
          </div>
        </div>

        {!hideTimelineControl && (
          <FinancialTimelineControl
            value={timeline}
            onChange={setTimeline}
            customFrom={customFrom}
            customTo={customTo}
            onCustomFromChange={setCustomFrom}
            onCustomToChange={setCustomTo}
            lang={lang}
          />
        )}
      </div>

      {/* 5-Column Department Revenue Summary Strip (click any department to focus chart) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 border-b border-slate-100 bg-white">
        <button
          type="button"
          onClick={() => setFocusedDept('all')}
          aria-pressed={focusedDept === 'all'}
          className={`px-4 py-2.5 col-span-2 sm:col-span-1 text-left transition-colors cursor-pointer ${
            focusedDept === 'all' ? 'bg-slate-50/90' : 'hover:bg-slate-50/60'
          }`}
        >
          <p className="text-[11px] font-medium text-slate-500">
            {isTe ? 'మొత్తం ఆదాయం' : 'Total Revenue'}
            {focusedDept !== 'all' && (
              <span className="ml-1 text-[10px] font-semibold text-sky-700">
                ({isTe ? 'అన్నీ' : 'Show all'})
              </span>
            )}
          </p>
          <p className="font-mono-num tabular-nums text-base font-bold text-slate-900 mt-0.5">
            {formatCurrency(totals.combinedTotal)}
          </p>
          <p className="text-[10px] font-mono-num text-slate-500">
            {totals.invoiceTotal} {isTe ? 'బిల్లులు' : 'invoices'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => toggleDept('pharmacy')}
          aria-pressed={focusedDept === 'pharmacy'}
          className={`px-4 py-2.5 text-left transition-colors cursor-pointer ${
            focusedDept === 'pharmacy'
              ? 'bg-emerald-50 ring-1 ring-inset ring-emerald-300'
              : 'hover:bg-emerald-50/40'
          }`}
        >
          <p className="text-[11px] font-medium text-slate-500 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
            {isTe ? 'ఫార్మసీ' : 'Pharmacy'}
          </p>
          <p className="font-mono-num tabular-nums text-base font-bold text-emerald-700 mt-0.5">
            {formatCurrency(totals.pharmacyTotal)}
          </p>
          <p className="text-[10px] text-slate-500">
            {totals.combinedTotal > 0
              ? `${Math.round((totals.pharmacyTotal / totals.combinedTotal) * 100)}%`
              : '0%'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => toggleDept('consultancy')}
          aria-pressed={focusedDept === 'consultancy'}
          className={`px-4 py-2.5 text-left transition-colors cursor-pointer ${
            focusedDept === 'consultancy'
              ? 'bg-sky-50 ring-1 ring-inset ring-sky-300'
              : 'hover:bg-sky-50/40'
          }`}
        >
          <p className="text-[11px] font-medium text-slate-500 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-sky-600 shrink-0" />
            {isTe ? 'కన్సల్టెన్సీ' : 'Consultancy'}
          </p>
          <p className="font-mono-num tabular-nums text-base font-bold text-sky-700 mt-0.5">
            {formatCurrency(totals.consultancyTotal)}
          </p>
          <p className="text-[10px] font-mono-num text-violet-700 font-semibold">
            {totals.rxTotal} Rx · {totals.consultTotal}{' '}
            {isTe ? 'కేసులు' : 'visits'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => toggleDept('pet_store')}
          aria-pressed={focusedDept === 'pet_store'}
          className={`px-4 py-2.5 text-left transition-colors cursor-pointer ${
            focusedDept === 'pet_store'
              ? 'bg-amber-50 ring-1 ring-inset ring-amber-300'
              : 'hover:bg-amber-50/40'
          }`}
        >
          <p className="text-[11px] font-medium text-slate-500 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
            {isTe ? 'పెట్ స్టోర్స్' : 'Pet Stores'}
          </p>
          <p className="font-mono-num tabular-nums text-base font-bold text-amber-700 mt-0.5">
            {formatCurrency(totals.petStoreTotal)}
          </p>
          <p className="text-[10px] text-slate-500">
            {totals.combinedTotal > 0
              ? `${Math.round((totals.petStoreTotal / totals.combinedTotal) * 100)}%`
              : '0%'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => toggleDept('grooming')}
          aria-pressed={focusedDept === 'grooming'}
          className={`px-4 py-2.5 text-left transition-colors cursor-pointer ${
            focusedDept === 'grooming'
              ? 'bg-rose-50 ring-1 ring-inset ring-rose-300'
              : 'hover:bg-rose-50/40'
          }`}
        >
          <p className="text-[11px] font-medium text-slate-500 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
            {isTe ? 'గ్రూమింగ్' : 'Grooming'}
          </p>
          <p className="font-mono-num tabular-nums text-base font-bold text-rose-700 mt-0.5">
            {formatCurrency(totals.groomingTotal)}
          </p>
          <p className="text-[10px] font-mono-num text-slate-500">
            {totals.groomingCountTotal}{' '}
            {isTe ? 'సెషన్లు' : 'sessions'}
          </p>
        </button>
      </div>

      {/* Recharts Stacked Bar + Rx Count Line */}
      <div className="p-3 sm:p-5 min-w-0">
        {!totals.hasAnyData ? (
          <div className="h-[250px] flex flex-col items-center justify-center text-center text-xs text-slate-500 gap-2 bg-slate-50/60 border border-dashed border-slate-200 rounded-xl">
            <TrendingUp className="w-6 h-6 text-slate-400" />
            <p>
              {isTe
                ? 'ఎంచుకున్న కాల వ్యవధిలో ఫార్మసీ, కన్సల్టెన్సీ, పెట్ స్టోర్స్ లేదా గ్రూమింగ్ డేటా లేదు.'
                : 'No pharmacy, consultancy, pet store, or grooming revenue recorded in this timeline.'}
            </p>
          </div>
        ) : (
          <div className="w-full h-[280px] sm:h-[310px] min-w-0 chart-card-enter">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={buckets}
                margin={{ top: 10, right: 12, left: 0, bottom: 2 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="revenue"
                  tickFormatter={formatCompactINR}
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                />
                <YAxis
                  yAxisId="count"
                  orientation="right"
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#7c3aed' }}
                  axisLine={false}
                  tickLine={false}
                  width={30}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(14, 165, 233, 0.08)', radius: 6 }}
                  wrapperStyle={{ zIndex: 30, outline: 'none' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const row = payload[0]?.payload as RevenueBucket | undefined;
                    if (!row) return null;
                    const share = (val: number) =>
                      row.totalRevenue > 0 ? `${Math.round((val / row.totalRevenue) * 100)}%` : '0%';
                    return (
                      <div className="chart-tooltip-pop bg-white/95 backdrop-blur-md border border-slate-200/90 border-t-[3px] border-t-sky-600 rounded-xl shadow-xl px-3.5 py-2.5 text-xs space-y-1.5 min-w-[240px]">
                        <p className="font-bold text-slate-900 border-b border-slate-100 pb-1 flex items-center justify-between gap-2">
                          <span>{row.label}</span>
                          <span className="font-medium text-[11px] text-slate-500 font-mono-num bg-slate-100 px-1.5 py-0.5 rounded-md">
                            {row.rangeLabel}
                          </span>
                        </p>
                        <div className="flex items-center justify-between gap-4">
                          <span className="flex items-center gap-1.5 text-slate-700">
                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                            {isTe ? 'ఫార్మసీ' : 'Pharmacy'}
                          </span>
                          <span className="font-mono-num font-semibold text-emerald-700">
                            {formatCurrency(row.pharmacyRevenue)}
                            <span className="text-[10px] font-normal text-slate-500 ml-1.5">
                              {share(row.pharmacyRevenue)}
                            </span>
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="flex items-center gap-1.5 text-slate-700">
                            <span className="w-2.5 h-2.5 rounded-full bg-sky-600 inline-block" />
                            {isTe ? 'కన్సల్టెన్సీ' : 'Consultancy'}
                          </span>
                          <span className="font-mono-num font-semibold text-sky-700">
                            {formatCurrency(row.consultancyRevenue)}
                            <span className="text-[10px] font-normal text-slate-500 ml-1.5">
                              {share(row.consultancyRevenue)}
                            </span>
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="flex items-center gap-1.5 text-slate-700">
                            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />
                            {isTe ? 'పెట్ స్టోర్స్' : 'Pet Stores'}
                          </span>
                          <span className="font-mono-num font-semibold text-amber-700">
                            {formatCurrency(row.petStoreRevenue)}
                            <span className="text-[10px] font-normal text-slate-500 ml-1.5">
                              {share(row.petStoreRevenue)}
                            </span>
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="flex items-center gap-1.5 text-slate-700">
                            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
                            {isTe ? 'గ్రూమింగ్' : 'Grooming'}
                          </span>
                          <span className="font-mono-num font-semibold text-rose-700">
                            {formatCurrency(row.groomingRevenue)}
                            <span className="text-[10px] font-normal text-slate-500 ml-1.5">
                              {share(row.groomingRevenue)}
                            </span>
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100">
                          <span className="font-bold text-slate-900">
                            {isTe ? 'మొత్తం' : 'Total'}
                          </span>
                          <span className="font-mono-num font-bold text-slate-900">
                            {formatCurrency(row.totalRevenue)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 text-[11px] text-violet-700 font-semibold">
                          <span className="flex items-center gap-1.5">
                            <span className="w-2.5 h-0.5 bg-violet-600 inline-block rounded-full" />
                            {isTe ? 'రాసిన Rx' : 'Rx Written'}
                          </span>
                          <span className="font-mono-num">{row.rxCount}</span>
                        </div>
                        <p className="text-[10.5px] text-slate-500 font-mono-num pt-0.5">
                          {row.invoiceCount} {isTe ? 'బిల్లులు' : 'bills'} · {row.consultCount}{' '}
                          {isTe ? 'కన్సల్ట్' : 'consults'} · {row.groomingCount}{' '}
                          {isTe ? 'గ్రూమింగ్' : 'groom'}
                        </p>
                      </div>
                    );
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} iconType="circle" />
                {(focusedDept === 'all' || focusedDept === 'pharmacy') && (
                  <Bar
                    yAxisId="revenue"
                    stackId="rev"
                    dataKey="pharmacyRevenue"
                    name={isTe ? 'ఫార్మసీ' : 'Pharmacy'}
                    fill="#10b981"
                    radius={focusedDept === 'pharmacy' ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                    maxBarSize={38}
                    isAnimationActive={true}
                    animationBegin={40}
                    animationDuration={680}
                    animationEasing="ease-out"
                    activeBar={{ fill: '#059669' }}
                  />
                )}
                {(focusedDept === 'all' || focusedDept === 'consultancy') && (
                  <Bar
                    yAxisId="revenue"
                    stackId="rev"
                    dataKey="consultancyRevenue"
                    name={isTe ? 'కన్సల్టెన్సీ' : 'Consultancy'}
                    fill="#0284c7"
                    radius={focusedDept === 'consultancy' ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                    maxBarSize={38}
                    isAnimationActive={true}
                    animationBegin={110}
                    animationDuration={680}
                    animationEasing="ease-out"
                    activeBar={{ fill: '#0369a1' }}
                  />
                )}
                {(focusedDept === 'all' || focusedDept === 'pet_store') && (
                  <Bar
                    yAxisId="revenue"
                    stackId="rev"
                    dataKey="petStoreRevenue"
                    name={isTe ? 'పెట్ స్టోర్స్' : 'Pet Stores'}
                    fill="#f59e0b"
                    radius={focusedDept === 'pet_store' ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                    maxBarSize={38}
                    isAnimationActive={true}
                    animationBegin={180}
                    animationDuration={680}
                    animationEasing="ease-out"
                    activeBar={{ fill: '#d97706' }}
                  />
                )}
                {(focusedDept === 'all' || focusedDept === 'grooming') && (
                  <Bar
                    yAxisId="revenue"
                    stackId="rev"
                    dataKey="groomingRevenue"
                    name={isTe ? 'గ్రూమింగ్' : 'Grooming'}
                    fill="#f43f5e"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={38}
                    isAnimationActive={true}
                    animationBegin={250}
                    animationDuration={680}
                    animationEasing="ease-out"
                    activeBar={{ fill: '#e11d48' }}
                  />
                )}
                {(focusedDept === 'all' || focusedDept === 'consultancy') && (
                  <Line
                    yAxisId="count"
                    type="monotone"
                    dataKey="rxCount"
                    name={isTe ? 'రాసిన Rx సంఖ్య' : 'Rx Written'}
                    stroke="#7c3aed"
                    strokeWidth={2}
                    strokeDasharray="4 3"
                    dot={{ r: 3.5, fill: '#7c3aed', strokeWidth: 0 }}
                    activeDot={{ r: 5.5, fill: '#7c3aed', stroke: '#fff', strokeWidth: 2 }}
                    isAnimationActive={true}
                    animationBegin={320}
                    animationDuration={850}
                    animationEasing="ease-out"
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}
