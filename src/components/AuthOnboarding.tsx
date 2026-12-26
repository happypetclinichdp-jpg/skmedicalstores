import React, { useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  FlaskConical,
  Languages,
  Lock,
  Phone,
  ShieldCheck,
  ShieldOff,
  Upload,
  LogOut,
  ArrowRight,
  Stethoscope,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { registerNewShop } from '../services/shopService';
import { getDemoShareUrl, isAiStudioPreviewHost } from '../services/demoSandbox';
import { ConnectionStatusFooter } from './ConnectionStatusFooter';

const DEFAULT_LOGO_PATH = '/src/assets/images/sk_vet_logo_1795198075347.jpg';
const HERO_IMAGE_PATH = '/src/assets/images/vet_clinic_hero_1795198088155.jpg';

export function AuthOnboarding() {
  const {
    firebaseUser,
    accessRevoked,
    revokedReason,
    enterDemoMode,
    signInWithGoogle,
    logoutAll,
    refreshShopLink,
    lang,
    setLang,
  } = useShop();

  const [authError, setAuthError] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [copiedDemoLink, setCopiedDemoLink] = useState(false);

  const handleCopyDemoLink = async () => {
    const url = getDemoShareUrl();
    try {
      await navigator.clipboard.writeText(url);
      setCopiedDemoLink(true);
      window.setTimeout(() => setCopiedDemoLink(false), 2500);
    } catch {
      setCopiedDemoLink(false);
    }
  };

  // Shop registration fields
  const [shopName, setShopName] = useState('SK Vet Clinic & Pharma');
  const [ownerName, setOwnerName] = useState(firebaseUser?.displayName || '');
  const [mobile, setMobile] = useState('');
  const [address, setAddress] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [gstin, setGstin] = useState('');
  const [pharmacyLicense, setPharmacyLicense] = useState('');
  const [adminPin, setAdminPin] = useState('1234');
  const [logoUrl, setLogoUrl] = useState('');

  // OTP state
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpPreview, setOtpPreview] = useState('');
  const [otpVerified, setOtpVerified] = useState(false);
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpMessage, setOtpMessage] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const getAuthErrorMessage = (err: unknown): string => {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code === 'auth/unauthorized-domain') {
      return 'Google sign-in is blocked for this app URL in Firebase. Add this domain in Firebase Console > Authentication > Settings > Authorized domains, or use Full Test Mode.';
    }
    if (code === 'auth/popup-blocked') {
      return 'The sign-in window was blocked. Allow popups and try again.';
    }
    if (code === 'auth/popup-closed-by-user') {
      return 'Google sign-in was cancelled.';
    }
    if (code === 'auth/network-request-failed') {
      return 'Sign-in could not reach Google or Firebase. Check your internet connection and try again.';
    }
    return err instanceof Error ? err.message : 'Sign-in cancelled or failed.';
  };

  const handleGoogleSignIn = async () => {
    setAuthError('');
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(getAuthErrorMessage(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleSendOtp = async () => {
    setFormError('');
    setOtpMessage('');
    const digits = mobile.replace(/\D/g, '');
    if (digits.length < 10) {
      setFormError('Please enter a valid 10-digit mobile number first.');
      return;
    }
    setOtpBusy(true);
    try {
      const res = await fetch('/api/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile: digits }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send OTP');
      setOtpSent(true);
      setOtpPreview(data.verificationCodePreview || '');
      setOtpMessage(
        lang === 'te'
          ? '6-అంకెల OTP పంపబడింది. దయచేసి క్రింద నమోదు చేయండి.'
          : '6-digit OTP generated. Enter the code below to verify your mobile.'
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'OTP send failed.');
    } finally {
      setOtpBusy(false);
    }
  };

  const handleVerifyOtp = async () => {
    setFormError('');
    setOtpBusy(true);
    try {
      const res = await fetch('/api/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile: mobile.replace(/\D/g, ''), code: otpCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.verified) throw new Error(data.error || 'Invalid OTP');
      setOtpVerified(true);
      setOtpMessage(lang === 'te' ? 'మొబైల్ నంబర్ ధృవీకరించబడింది!' : 'Mobile number verified successfully.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'OTP verification failed.');
    } finally {
      setOtpBusy(false);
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
        const maxDim = 220;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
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

  const handleRegisterShop = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!firebaseUser) return;
    if (shopName.trim().length < 2) {
      setFormError('Enter your veterinary clinic / pharmacy name.');
      return;
    }
    if (ownerName.trim().length < 2) {
      setFormError('Enter the owner name.');
      return;
    }
    if (!otpVerified) {
      setFormError('Please complete mobile OTP verification before registering your shop.');
      return;
    }
    if (address.trim().length < 4) {
      setFormError('Enter the complete shop address.');
      return;
    }
    if (gstin.trim() && !/^[0-9A-Z]{15}$/.test(gstin.trim().toUpperCase())) {
      setFormError('GSTIN must be 15 alphanumeric characters (or leave blank if not applicable).');
      return;
    }
    if (adminPin.trim().length < 4) {
      setFormError('Admin login password/PIN must be at least 4 characters.');
      return;
    }

    setSubmitting(true);
    try {
      await registerNewShop({
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        shopName,
        ownerName,
        mobile: mobile.replace(/\D/g, ''),
        otpVerified: true,
        address,
        pinCode,
        gstin,
        pharmacyLicense,
        logoUrl,
        adminPin,
      });
      await refreshShopLink();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Shop registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  // =========================================================================
  // VIEW 1: Unauthenticated Welcome & Secure Sign-In
  // =========================================================================
  if (!firebaseUser) {
    return (
      <div className="min-h-screen bg-[#F7FAF8] flex flex-col">
        {/* Clean 3-Zone Top Bar */}
        <header className="w-full bg-white border-b border-emerald-100 px-6 py-4 flex items-center justify-between gap-8">
          <div className="flex items-center whitespace-nowrap shrink-0">
            <img
              src={DEFAULT_LOGO_PATH}
              alt="Clinic Logo"
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-lg object-cover border border-emerald-200"
            />
          </div>

          <div className="hidden md:flex items-center gap-6 text-sm text-slate-600">
            <span>GST Billing</span>
            <span aria-hidden="true">·</span>
            <span>Batch Inventory</span>
            <span aria-hidden="true">·</span>
            <span>OCR Purchase Scan</span>
            <span aria-hidden="true">·</span>
            <span>P&amp;L Accounting</span>
          </div>

          <button
            onClick={() => setLang(lang === 'en' ? 'te' : 'en')}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Languages className="w-4 h-4" />
            {lang === 'en' ? 'తెలుగు' : 'English'}
          </button>
        </header>

        {/* Main 2-Column Split */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-sm font-semibold text-emerald-700 mb-3">
              {lang === 'te'
                ? 'పశువైద్య క్లినిక్ & ఫార్మసీ క్లౌడ్ ప్లాట్‌ఫారమ్'
                : 'Cloud Veterinary Pharmacy & Clinic Platform'}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight leading-tight text-balance mb-4">
              {lang === 'te'
                ? 'ఎస్‌కె వెటర్నరీ క్లినిక్ & ఫార్మసీ మేనేజ్‌మెంట్ సిస్టమ్'
                : 'Complete Billing, Batch Stock & Profit Accounting for Veterinary Clinics'}
            </h1>
            <p className="text-slate-600 text-base leading-relaxed mb-8 max-w-xl">
              {lang === 'te'
                ? 'జిఎస్‌టి బిల్లింగ్, బ్యాచ్ వారీ స్టాక్ & గడువు హెచ్చరికలు, AI కొనుగోలు ఇన్‌వాయిస్ స్కానింగ్, రైతుల ఖాతా మరియు లాభ-నష్టాల నివేదికలు ఒకే సురక్షిత వేదికపై.'
                : 'Manage cattle, sheep, poultry, and pet medicines with strict batch expiry protection, automated purchase invoice OCR scanning, role-based staff logins, and true batch-wise COGS profit statements.'}
            </p>

            <div className="bg-white border border-emerald-200/80 rounded-xl p-6 max-w-md">
              <h2 className="font-display text-base font-semibold text-slate-900 mb-1">
                {lang === 'te' ? 'అడ్మిన్ / షాప్ సైన్ ఇన్' : 'Sign in to your clinic workspace'}
              </h2>
              <p className="text-sm text-slate-500 mb-5">
                {lang === 'te'
                  ? 'ప్రతి షాప్‌కు ప్రత్యేకమైన మరియు సురక్షితమైన క్లౌడ్ డేటాబేస్ ఉంటుంది.'
                  : 'Multi-shop isolated cloud database with role-based Admin and Employee controls.'}
              </p>

              {authError && (
                <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
                  {authError}
                </div>
              )}

              <button
                onClick={handleGoogleSignIn}
                disabled={signingIn}
                className="w-full inline-flex items-center justify-center gap-3 px-5 py-3 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-5 h-5" />
                {signingIn
                  ? 'Connecting...'
                  : lang === 'te'
                  ? 'Google ఖాతాతో సైన్ ఇన్ చేయండి'
                  : 'Continue with Google Account'}
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="relative my-4 flex items-center">
                <div className="flex-grow border-t border-slate-200" />
                <span className="mx-3 text-xs text-slate-600">
                  {lang === 'te' ? 'లేదా లాగిన్ లేకుండా పరీక్షించండి' : 'or test without signing in'}
                </span>
                <div className="flex-grow border-t border-slate-200" />
              </div>

              <button
                type="button"
                onClick={enterDemoMode}
                className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-2.5 text-sm font-semibold text-amber-950 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg transition-colors cursor-pointer"
              >
                <FlaskConical className="w-4 h-4 text-amber-700 shrink-0" />
                {lang === 'te'
                  ? 'ఫుల్ టెస్టింగ్ మోడ్ ప్రారంభించండి (లాగిన్ అవసరం లేదు)'
                  : 'Launch Full Test Mode (No Login)'}
              </button>

              <p className="mt-2.5 text-xs text-slate-500 leading-relaxed">
                {lang === 'te'
                  ? 'నమూనా డేటాతో అన్ని క్లినిక్ & ఫార్మసీ మాడ్యూల్స్‌ను సురక్షితంగా పరీక్షించండి.'
                  : 'Explore all clinic, billing, inventory, and reporting modules with isolated sample data.'}
              </p>

              <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
                <span>Protected Cloud Firestore</span>
                <button
                  type="button"
                  onClick={handleCopyDemoLink}
                  className="inline-flex items-center gap-1.5 font-medium text-emerald-700 hover:text-emerald-800 cursor-pointer whitespace-nowrap"
                >
                  {copiedDemoLink ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      {lang === 'te' ? 'లింక్ కాపీ అయింది' : 'Test Link Copied'}
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      {lang === 'te' ? 'టెస్ట్ లింక్ కాపీ చేయండి' : 'Copy Test Link'}
                    </>
                  )}
                </button>
              </div>
              {copiedDemoLink && isAiStudioPreviewHost() && (
                <p className="mt-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
                  {lang === 'te'
                    ? 'ఇతర డివైస్‌లలో 403 లేకుండా తెరవడానికి AI Studio లో Deploy చేసి, ఆ పబ్లిక్ URL కు /?demo=1 జోడించి షేర్ చేయండి.'
                    : 'For external devices without a Google 403, deploy via AI Studio Deploy and share <deployed-url>/?demo=1.'}
                </p>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 flex">
            <div className="w-full rounded-2xl overflow-hidden border border-emerald-200/70 bg-white flex flex-col">
              <div className="relative flex-1 min-h-[280px] bg-emerald-50">
                <img
                  src={HERO_IMAGE_PATH}
                  alt="Modern Veterinary Clinic and Pharmacy Counter"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/80 via-slate-950/35 to-transparent p-6 text-white">
                  <p className="text-sm font-semibold">Built for Livestock &amp; Companion Animal Pharmacies</p>
                  <p className="text-xs text-slate-200 mt-1">
                    A4 &amp; 80mm Thermal Invoices · Expiry Blocking · AI Invoice OCR · Excel &amp; PDF Reports
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 bg-white">
                <div className="p-4">
                  <p className="text-xs text-slate-500">Inventory</p>
                  <p className="text-sm font-semibold text-blue-700 mt-0.5">Batch &amp; Expiry</p>
                </div>
                <div className="p-4">
                  <p className="text-xs text-slate-500">Purchases</p>
                  <p className="text-sm font-semibold text-purple-700 mt-0.5">15-Col OCR Scan</p>
                </div>
                <div className="p-4">
                  <p className="text-xs text-slate-500">Billing</p>
                  <p className="text-sm font-semibold text-emerald-700 mt-0.5">GST + Thermal</p>
                </div>
                <div className="p-4">
                  <p className="text-xs text-slate-500">Accounting</p>
                  <p className="text-sm font-semibold text-red-700 mt-0.5">True Batch P&amp;L</p>
                </div>
              </div>
            </div>
          </div>
        </main>

        <ConnectionStatusFooter lang={lang} />
      </div>
    );
  }

  // =========================================================================
  // VIEW 1B: Access Removed Lockout (Revoked Google Account)
  // =========================================================================
  if (accessRevoked) {
    return (
      <div className="min-h-screen bg-[#F7FAF8] flex flex-col items-center justify-center px-4 py-10">
        <div className="w-full max-w-md bg-white border border-red-200 rounded-2xl p-7 shadow-sm text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center mx-auto">
            <ShieldOff className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <h1 className="font-display text-xl font-bold text-slate-900">
              {lang === 'te' ? 'యాప్ యాక్సెస్ తొలగించబడింది' : 'App Access Removed'}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {lang === 'te'
                ? 'ఈ ఖాతాకు అడ్మినిస్ట్రేటర్ ద్వారా యాక్సెస్ తొలగించబడింది. కొనసాగడానికి అడ్మిన్‌ను సంప్రదించండి లేదా వేరే ఖాతాతో సైన్ ఇన్ చేయండి.'
                : 'Your sign-in access to SK Vet Clinic & Pharma has been removed by the administrator. Please contact the clinic administrator if you believe this was a mistake.'}
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-left space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Account</span>
              <span className="font-mono-num font-semibold text-slate-800 truncate">
                {firebaseUser.email}
              </span>
            </div>
            {revokedReason && (
              <div className="pt-1.5 border-t border-slate-200">
                <span className="text-slate-500 block mb-0.5">Reason</span>
                <p className="text-red-700 font-medium">{revokedReason}</p>
              </div>
            )}
          </div>

          <div className="pt-1 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={logoutAll}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              {lang === 'te' ? 'సైన్ అవుట్ / ఖాతా మార్చండి' : 'Sign Out & Switch Account'}
            </button>
          </div>
        </div>
        <div className="w-full max-w-md mt-6 rounded-xl overflow-hidden border border-slate-200">
          <ConnectionStatusFooter lang={lang} className="border-t-0" />
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: Shop Registration Wizard (Authenticated User without Shop yet)
  // =========================================================================
  return (
    <div className="min-h-screen bg-[#F7FAF8] py-8 px-4">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center">
              <Stethoscope className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-slate-900">
                {lang === 'te' ? 'కొత్త వెటర్నరీ షాప్ నమోదు' : 'Register Your Veterinary Clinic & Pharmacy'}
              </h1>
              <p className="text-xs text-slate-500">
                Signed in as {firebaseUser.email}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap justify-end">
            <button
              type="button"
              onClick={enterDemoMode}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-950 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg cursor-pointer"
            >
              <FlaskConical className="w-3.5 h-3.5 text-amber-700" />
              {lang === 'te' ? 'ఫుల్ టెస్ట్ మోడ్' : 'Try Full Test Mode'}
            </button>
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'te' : 'en')}
              className="px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg cursor-pointer"
            >
              {lang === 'en' ? 'తెలుగు' : 'English'}
            </button>
            <button
              type="button"
              onClick={logoutAll}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        <form onSubmit={handleRegisterShop} className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          {formError && (
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {formError}
            </div>
          )}

          {/* Section 1: Business & Owner Details */}
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-2 mb-4">
              <Building2 className="w-4 h-4 text-emerald-700" />
              1. Shop &amp; Owner Information
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Shop / Clinic Name *</label>
                <input
                  type="text"
                  required
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  placeholder="SK Vet Clinic & Pharma"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Owner Name *</label>
                <input
                  type="text"
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  placeholder="Dr. Subba Rao"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Complete Shop Address *</label>
                <input
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  placeholder="Door No, Main Road, Town/Village, District, State"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">PIN Code</label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={12}
                  value={pinCode}
                  onChange={(e) =>
                    setPinCode(e.target.value.replace(/[^\dA-Za-z\s-]/g, '').slice(0, 12))
                  }
                  className="w-full px-3.5 py-2.5 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  placeholder="522001"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">GSTIN (Optional)</label>
                <input
                  type="text"
                  maxLength={15}
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  className="w-full px-3.5 py-2.5 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  placeholder="37AABCS1429B1Z5"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Pharmacy Drug License / Reg No (Optional)</label>
                <input
                  type="text"
                  value={pharmacyLicense}
                  onChange={(e) => setPharmacyLicense(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  placeholder="DL-AP-20B-2026-0412"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Mobile OTP Verification */}
          <div className="pt-5 border-t border-slate-100">
            <h2 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-2 mb-4">
              <Phone className="w-4 h-4 text-blue-700" />
              2. Mobile Number &amp; OTP Verification *
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-5">
                <label className="block text-xs font-medium text-slate-700 mb-1">Mobile Number</label>
                <input
                  type="tel"
                  required
                  disabled={otpVerified}
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-mono-num border border-slate-300 rounded-lg disabled:bg-slate-50"
                  placeholder="9848012345"
                />
              </div>
              <div className="sm:col-span-3">
                <button
                  type="button"
                  disabled={otpBusy || otpVerified}
                  onClick={handleSendOtp}
                  className="w-full px-4 py-2.5 text-sm font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {otpVerified ? 'Verified' : otpSent ? 'Resend OTP' : 'Send OTP'}
                </button>
              </div>
              {otpSent && !otpVerified && (
                <>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">6-Digit OTP</label>
                    <input
                      type="text"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                      className="w-full px-3 py-2.5 text-sm font-mono-num border border-slate-300 rounded-lg text-center"
                      placeholder="123456"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="button"
                      disabled={otpBusy || otpCode.length !== 6}
                      onClick={handleVerifyOtp}
                      className="w-full px-3 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50 cursor-pointer"
                    >
                      Verify
                    </button>
                  </div>
                </>
              )}
            </div>

            {otpMessage && (
              <div
                className={`mt-3 p-3 rounded-lg text-xs flex items-center justify-between gap-2 ${
                  otpVerified
                    ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                    : 'bg-blue-50 border border-blue-200 text-blue-800'
                }`}
              >
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  {otpMessage}
                </span>
                {!otpVerified && otpPreview && (
                  <span className="font-mono-num font-bold bg-white px-2.5 py-1 rounded border border-blue-200">
                    OTP: {otpPreview}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Section 3: Logo & Admin Security PIN */}
          <div className="pt-5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-2 mb-3">
                <Upload className="w-4 h-4 text-purple-700" />
                3. Shop Logo (Optional)
              </h2>
              <div className="flex items-center gap-4">
                <img
                  src={logoUrl || DEFAULT_LOGO_PATH}
                  alt="Shop Logo Preview"
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 rounded-xl object-cover border border-slate-200 bg-white"
                />
                <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-purple-800 bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-lg cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  Upload Logo
                  <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                </label>
              </div>
            </div>

            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 flex items-center gap-2 mb-3">
                <Lock className="w-4 h-4 text-emerald-700" />
                4. Admin Staff-Switch PIN *
              </h2>
              <input
                type="password"
                required
                minLength={4}
                value={adminPin}
                onChange={(e) => setAdminPin(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono-num border border-slate-300 rounded-lg"
                placeholder="Min 4 characters"
              />
              <p className="text-xs text-slate-500 mt-1">
                Used to unlock Admin mode when switching back from an Employee login on a shared desk.
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex justify-end">
            <button
              type="submit"
              disabled={submitting || !otpVerified}
              className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              {submitting ? 'Creating Isolated Cloud Shop...' : 'Complete Shop Registration'}
            </button>
          </div>
        </form>
      </div>
      <div className="max-w-3xl mx-auto mt-6 rounded-xl overflow-hidden border border-slate-200">
        <ConnectionStatusFooter lang={lang} className="border-t-0" />
      </div>
    </div>
  );
}
