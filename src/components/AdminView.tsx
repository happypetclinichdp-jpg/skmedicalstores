import React, { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  DatabaseBackup,
  History,
  IndianRupee,
  Lock,
  MapPin,
  Navigation,
  Save,
  ShieldCheck,
  Upload,
  UserCog,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { t } from '../i18n/translations';
import { updateShopProfile } from '../services/shopService';
import { AuditView } from './AuditView';
import { BackupView } from './BackupView';
import { ClinicFeePresetsPanel } from './ClinicFeePresetsPanel';
import { EmployeesView } from './EmployeesView';
import { ShopLocationMapPanel } from './ShopLocationMapPanel';
import { ShopSecurityPanel } from './ShopSecurityPanel';

const DEFAULT_LOGO_PATH = '/src/assets/images/sk_vet_logo_1795198075347.jpg';

export type AdminSectionTab = 'settings' | 'employees' | 'audit' | 'backup';

export type ShopProfileSubTab = 'shop_info' | 'shop_address' | 'clinic_fees' | 'security';

interface Props {
  initialTab?: AdminSectionTab | null;
  onConsumeInitialTab?: () => void;
}

export function AdminView({
  initialTab = null,
  onConsumeInitialTab,
}: Props = {}) {
  const { shop, operator, isAdmin, lang, employees, auditLogs } = useShop();

  const [tab, setTab] = useState<AdminSectionTab>(initialTab || 'settings');
  const [profileSubTab, setProfileSubTab] = useState<ShopProfileSubTab>('shop_info');
  const [showMapLocation, setShowMapLocation] = useState(false);

  useEffect(() => {
    if (initialTab) {
      setTab(initialTab);
      onConsumeInitialTab?.();
    }
  }, [initialTab, onConsumeInitialTab]);

  // Shop Profile fields
  const [shopName, setShopName] = useState(shop?.shopName || '');
  const [ownerName, setOwnerName] = useState(shop?.ownerName || '');
  const [mobile, setMobile] = useState(shop?.mobile || '');
  const [address, setAddress] = useState(shop?.address || '');
  const [pinCode, setPinCode] = useState(shop?.pinCode || '');
  const [gstin, setGstin] = useState(shop?.gstin || '');
  const [upiId, setUpiId] = useState(shop?.upiId || '');
  const [pharmacyLicense, setPharmacyLicense] = useState(shop?.pharmacyLicense || '');
  const [invoicePrefix, setInvoicePrefix] = useState(shop?.invoicePrefix || 'SKV');
  const [logoUrl, setLogoUrl] = useState(shop?.logoUrl || '');

  useEffect(() => {
    if (!shop) return;
    setShopName(shop.shopName || '');
    setOwnerName(shop.ownerName || '');
    setMobile(shop.mobile || '');
    setAddress(shop.address || '');
    setPinCode(shop.pinCode || '');
    setGstin(shop.gstin || '');
    setUpiId(shop.upiId || '');
    setPharmacyLicense(shop.pharmacyLicense || '');
    setInvoicePrefix(shop.invoicePrefix || 'SKV');
    setLogoUrl(shop.logoUrl || '');
  }, [shop?.id]);

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const handleSaveShopInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop || !operator || !isAdmin) return;
    setBusy(true);
    setMsg('');
    try {
      await updateShopProfile(shop, operator, {
        shopName,
        ownerName,
        mobile,
        gstin: gstin.toUpperCase(),
        upiId: upiId.trim().slice(0, 100),
        pharmacyLicense,
        invoicePrefix: invoicePrefix.toUpperCase(),
        logoUrl,
      });
      setMsg('Shop info updated and synced to cloud.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveShopAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop || !operator || !isAdmin) return;
    setBusy(true);
    setMsg('');
    try {
      await updateShopProfile(shop, operator, {
        address,
        pinCode: pinCode.trim().slice(0, 12),
      });
      setMsg('Shop address updated and synced to cloud.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveShopLocation = async (coords: { lat: number; lng: number; label: string }) => {
    if (!shop || !operator || !isAdmin) return;
    setBusy(true);
    setMsg('');
    try {
      await updateShopProfile(shop, operator, {
        locationLat: coords.lat,
        locationLng: coords.lng,
        locationLabel: coords.label,
      });
      setMsg('Shop location saved on Google Maps and synced to cloud.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Location save failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 220 / Math.max(img.width, img.height));
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          setLogoUrl(canvas.toDataURL('image/jpeg', 0.82));
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  if (!isAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-lg mx-auto text-center space-y-3">
        <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
          <Lock className="w-5 h-5" />
        </div>
        <h1 className="font-display text-lg font-bold text-slate-900">
          Administrator Access Required
        </h1>
        <p className="text-sm text-slate-600">
          Shop profile, staff access, sales reports, and profit &amp; loss are restricted to
          administrators.
        </p>
      </div>
    );
  }

  const activeStaffCount = employees.filter((e) => e.active).length;

  const adminCards: Array<{
    id: AdminSectionTab;
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'settings',
      label: t(lang, 'shopProfile'),
      subtitle: 'Clinic & GST',
      icon: Building2,
    },
    {
      id: 'employees',
      label: t(lang, 'navEmployees'),
      subtitle: `${activeStaffCount} Active`,
      icon: UserCog,
    },
    {
      id: 'audit',
      label: t(lang, 'navAudit'),
      subtitle: `${auditLogs.length.toLocaleString('en-IN')} Logs`,
      icon: History,
    },
    {
      id: 'backup',
      label: t(lang, 'navBackup'),
      subtitle: lang === 'te' ? 'క్లౌడ్ & ఫోన్' : 'Cloud & Phone',
      icon: DatabaseBackup,
    },
  ];

  const profileSubTabs: Array<{
    id: ShopProfileSubTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'shop_info',
      label: lang === 'te' ? 'షాప్ సమాచారం' : 'Shop Info',
      icon: Building2,
    },
    {
      id: 'shop_address',
      label: lang === 'te' ? 'షాప్ చిరునామా' : 'Shop Address',
      icon: MapPin,
    },
    {
      id: 'clinic_fees',
      label: lang === 'te' ? 'క్లినిక్ ఫీజులు' : 'Clinic Fees',
      icon: IndianRupee,
    },
    {
      id: 'security',
      label: lang === 'te' ? 'సెక్యూరిటీ' : 'Security',
      icon: Lock,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Clean Unified Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-slate-900">
            {t(lang, 'adminTitle')}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Settings, staff, audit &amp; backup
          </p>
        </div>
      </div>

      {/* Colorful 4-Tab Segmented Navigation (2x2 on mobile so Backup is always visible) */}
      <div
        role="tablist"
        aria-label="Admin sections"
        className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1.5 bg-gradient-to-r from-violet-50 via-sky-50/60 to-emerald-50/70 border border-violet-200 rounded-xl shadow-xs"
      >
        {adminCards.map((card) => {
          const selected = tab === card.id;
          const Icon = card.icon;
          const palette =
            card.id === 'settings'
              ? { active: 'bg-violet-600 text-white shadow-xs', idleIcon: 'text-violet-600' }
              : card.id === 'employees'
                ? { active: 'bg-sky-600 text-white shadow-xs', idleIcon: 'text-sky-700' }
                : card.id === 'audit'
                  ? { active: 'bg-amber-600 text-white shadow-xs', idleIcon: 'text-amber-600' }
                  : { active: 'bg-emerald-600 text-white shadow-xs', idleIcon: 'text-emerald-600' };
          return (
            <button
              key={card.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => {
                setTab(card.id);
                setMsg('');
              }}
              className={`w-full min-w-0 inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-[13px] sm:text-sm font-semibold transition-all cursor-pointer ${
                selected
                  ? palette.active
                  : 'bg-white/60 text-slate-800 hover:text-violet-950 hover:bg-white'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${selected ? 'text-white' : palette.idleIcon}`}
              />
              <span className="truncate">{card.label}</span>
              <span
                className={`font-mono-num tabular-nums text-xs hidden lg:inline shrink-0 ${
                  selected ? 'text-white/90' : 'text-slate-600'
                }`}
              >
                · {card.subtitle}
              </span>
            </button>
          );
        })}
      </div>

      {msg && tab === 'settings' && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm font-medium text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          {msg}
        </div>
      )}

      {/* ==================== TAB 1: SHOP PROFILE ==================== */}
      {tab === 'settings' && (
        <div className="space-y-4">
          {/* Shop Profile Sub-Tabs */}
          <div
            role="tablist"
            aria-label="Shop Profile Sections"
            className="bg-gradient-to-r from-violet-50 via-purple-50/70 to-indigo-50/60 border border-violet-200 rounded-xl shadow-xs p-1.5 inline-flex flex-wrap items-center gap-1.5"
          >
            {profileSubTabs.map((sub) => {
              const SubIcon = sub.icon;
              const isSelected = profileSubTab === sub.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => {
                    setProfileSubTab(sub.id);
                    setMsg('');
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                    isSelected
                      ? 'bg-violet-600 text-white shadow-xs'
                      : 'text-violet-950/80 hover:text-violet-950 hover:bg-white/85'
                  }`}
                >
                  <SubIcon
                    className={`w-4 h-4 shrink-0 ${
                      isSelected ? 'text-white' : 'text-violet-600'
                    }`}
                  />
                  <span>{sub.label}</span>
                </button>
              );
            })}
          </div>

          {/* SUB-TAB 1: SHOP INFO */}
          {profileSubTab === 'shop_info' && (
            <form
              onSubmit={handleSaveShopInfo}
              className="border border-slate-200 bg-white rounded-2xl p-5 sm:p-6 space-y-5 max-w-3xl"
            >
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
                <div className="flex items-center gap-3.5 min-w-0">
                  <img
                    src={logoUrl || DEFAULT_LOGO_PATH}
                    alt="Clinic Logo"
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 rounded-xl object-cover border border-slate-200 shrink-0"
                  />
                  <div className="min-w-0">
                    <h2 className="font-display text-base font-bold text-slate-900 truncate">
                      {shopName || 'Shop Profile'}
                    </h2>
                    <p className="text-xs text-slate-500 truncate">
                      {ownerName || 'Clinic Owner'} · {mobile || 'No mobile'}
                    </p>
                  </div>
                </div>

                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-indigo-800 bg-white hover:bg-indigo-50 border border-indigo-200 rounded-xl cursor-pointer transition-colors whitespace-nowrap shrink-0">
                  <Upload className="w-3.5 h-3.5" />
                  Change Logo
                  <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Shop / Clinic Name
                  </label>
                  <input
                    type="text"
                    required
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Owner Name
                  </label>
                  <input
                    type="text"
                    required
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mobile Number
                  </label>
                  <input
                    type="tel"
                    required
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    className="w-full px-3 py-2 bg-white font-mono-num border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Invoice Prefix
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={12}
                    value={invoicePrefix}
                    onChange={(e) => setInvoicePrefix(e.target.value)}
                    className="w-full px-3 py-2 bg-white font-mono-num border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">GSTIN</label>
                  <input
                    type="text"
                    maxLength={15}
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 bg-white font-mono-num border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Pharmacy Drug License No
                  </label>
                  <input
                    type="text"
                    value={pharmacyLicense}
                    onChange={(e) => setPharmacyLicense(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    UPI ID
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    placeholder="e.g. clinicname@upi"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    className="w-full px-3 py-2 bg-white font-mono-num border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-indigo-100 flex justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 rounded-xl shadow-xs cursor-pointer transition-all"
                >
                  <Save className="w-4 h-4" />
                  {busy ? 'Saving...' : 'Save Shop Info'}
                </button>
              </div>
            </form>
          )}

          {/* SUB-TAB 2: SHOP ADDRESS (WITH MERGED SET MAP LOCATION) */}
          {profileSubTab === 'shop_address' && (
            <div className="space-y-4">
              <form
                onSubmit={handleSaveShopAddress}
                className="border border-indigo-200 bg-gradient-to-br from-indigo-50/40 via-white to-white rounded-2xl p-5 sm:p-6 space-y-5 max-w-3xl"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-indigo-100">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                      <MapPin className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-display text-base font-bold text-slate-900">
                        {lang === 'te' ? 'షాప్ చిరునామా' : 'Shop Address'}
                      </h2>
                      <p className="text-xs text-slate-500">
                        {lang === 'te'
                          ? 'బిల్లులు మరియు ప్రింట్ రసీదులపై కనిపించే చిరునామా మరియు పిన్ కోడ్'
                          : 'Clinic address and PIN code shown on invoices and receipts'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    aria-expanded={showMapLocation}
                    onClick={() => {
                      setShowMapLocation((prev) => !prev);
                      setMsg('');
                    }}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      showMapLocation
                        ? 'bg-sky-600 text-white border-sky-600 hover:bg-sky-700'
                        : 'text-sky-800 bg-white hover:bg-sky-50 border-sky-200'
                    }`}
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>
                      {showMapLocation
                        ? lang === 'te'
                          ? 'మ్యాప్ మూసివేయి'
                          : 'Hide Map Location'
                        : lang === 'te'
                          ? 'మ్యాప్ లొకేషన్ సెట్ చేయండి'
                          : 'Set Map Location'}
                    </span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Address
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={300}
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      PIN Code
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={12}
                      placeholder="e.g. 522001"
                      value={pinCode}
                      onChange={(e) =>
                        setPinCode(e.target.value.replace(/[^\dA-Za-z\s-]/g, '').slice(0, 12))
                      }
                      className="w-full px-3 py-2 bg-white font-mono-num border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                    />
                  </div>
                </div>

                {!showMapLocation &&
                  typeof shop?.locationLat === 'number' &&
                  typeof shop?.locationLng === 'number' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-indigo-50/70 border border-indigo-100 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <Navigation className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        <span className="font-semibold text-slate-800 truncate">
                          {shop.locationLabel || 'Pinned on Google Maps'}
                        </span>
                        <span className="font-mono-num text-indigo-700 shrink-0">
                          ({shop.locationLat.toFixed(5)}, {shop.locationLng.toFixed(5)})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowMapLocation(true)}
                        className="text-indigo-700 hover:text-indigo-900 font-semibold underline cursor-pointer shrink-0"
                      >
                        {lang === 'te' ? 'మ్యాప్‌లో మార్చు' : 'Edit Pin'}
                      </button>
                    </div>
                  )}

                <div className="pt-3 border-t border-indigo-100 flex justify-end">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 rounded-xl shadow-xs cursor-pointer transition-all"
                  >
                    <Save className="w-4 h-4" />
                    {busy ? 'Saving...' : 'Save Shop Address'}
                  </button>
                </div>
              </form>

              {showMapLocation && (
                <ShopLocationMapPanel
                  lang={lang}
                  shopName={shopName}
                  shopAddress={address}
                  pinCode={pinCode}
                  savedLat={shop?.locationLat}
                  savedLng={shop?.locationLng}
                  savedLabel={shop?.locationLabel}
                  saving={busy}
                  onSaveLocation={handleSaveShopLocation}
                  onClose={() => setShowMapLocation(false)}
                />
              )}
            </div>
          )}

          {/* SUB-TAB 3: CLINIC FEES */}
          {profileSubTab === 'clinic_fees' && <ClinicFeePresetsPanel />}

          {/* SUB-TAB 4: SECURITY */}
          {profileSubTab === 'security' && <ShopSecurityPanel />}
        </div>
      )}

      {/* ==================== TAB 2: EMPLOYEES & ACCESS ==================== */}
      {tab === 'employees' && <EmployeesView embedded />}

      {/* ==================== TAB 3: AUDIT TRAIL ==================== */}
      {tab === 'audit' && <AuditView embedded />}

      {/* ==================== TAB 4: BACKUP ==================== */}
      {tab === 'backup' && <BackupView />}
    </div>
  );
}
