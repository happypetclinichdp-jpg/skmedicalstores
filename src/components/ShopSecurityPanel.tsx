import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Shield,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { DEMO_PIN_MARKER } from '../services/demoSandbox';
import { changeOperatorPassword, createAdminPasswordProfile } from '../services/shopService';

export function ShopSecurityPanel() {
  const {
    shop,
    operator,
    employees,
    firebaseUser,
    isDemoMode,
    lang,
    logoutAll,
    deleteAccount,
  } = useShop();

  const targetEmployee = useMemo(() => {
    if (!operator) return null;
    return (
      employees.find((e) => e.id === operator.id) ||
      employees.find((e) => e.username.toLowerCase() === operator.username.toLowerCase()) ||
      employees.find((e) => e.role === 'admin' && e.username.toLowerCase() === 'admin') ||
      employees.find((e) => e.role === 'admin') ||
      null
    );
  }, [employees, operator]);

  const isShopOwner = Boolean(
    isDemoMode || (shop && firebaseUser && shop.ownerId === firebaseUser.uid)
  );

  // Change Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdSuccess, setPwdSuccess] = useState('');
  const [pwdError, setPwdError] = useState('');

  // Logout state
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  // Delete Account state
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop || !operator) return;
    setPwdError('');
    setPwdSuccess('');

    if (targetEmployee && !currentPassword) {
      setPwdError(
        lang === 'te'
          ? 'దయచేసి మీ ప్రస్తుత పాస్‌వర్డ్ నమోదు చేయండి.'
          : 'Please enter your current password.'
      );
      return;
    }
    if (newPassword.length < 4 || newPassword.length > 64) {
      setPwdError(
        lang === 'te'
          ? 'కొత్త పాస్‌వర్డ్ 4 నుండి 64 అక్షరాల మధ్య ఉండాలి.'
          : 'New password must be between 4 and 64 characters.'
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdError(
        lang === 'te'
          ? 'కొత్త పాస్‌వర్డ్ మరియు నిర్ధారణ పాస్‌వర్డ్ సరిపోలడం లేదు.'
          : 'New password and confirmation do not match.'
      );
      return;
    }

    setPwdBusy(true);
    try {
      if (targetEmployee) {
        await changeOperatorPassword({
          shop,
          operator,
          targetEmployee,
          currentPassword,
          newPassword,
          isDemoMode,
        });
      } else {
        await createAdminPasswordProfile({
          shop,
          operator,
          email: firebaseUser?.email || '',
          newPassword,
        });
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowCurrent(false);
      setShowNew(false);
      setShowConfirm(false);
      setPwdSuccess(
        lang === 'te'
          ? 'పాస్‌వర్డ్ విజయవంతంగా అప్‌డేట్ చేయబడింది.'
          : 'Password updated successfully.'
      );
    } catch (err) {
      setPwdError(err instanceof Error ? err.message : 'Failed to update password.');
    } finally {
      setPwdBusy(false);
    }
  };

  const handleLogout = async () => {
    setLogoutError('');
    setLogoutBusy(true);
    try {
      await logoutAll();
    } catch (err) {
      setLogoutError(err instanceof Error ? err.message : 'Logout failed. Please try again.');
      setLogoutBusy(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deleteConfirmText.trim() !== 'DELETE') return;
    setDeleteError('');
    setDeleteBusy(true);
    try {
      await deleteAccount();
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setDeleteError(
          lang === 'te'
            ? 'ధృవీకరణ రద్దు చేయబడింది. మీ ఖాతా తొలగించబడలేదు.'
            : 'Re-authentication was cancelled. Your account was not deleted.'
        );
      } else if (code === 'auth/popup-blocked') {
        setDeleteError(
          'Browser blocked the sign-in confirmation popup. Please allow popups and try again.'
        );
      } else {
        setDeleteError(
          err instanceof Error ? err.message : 'Failed to delete account. Please try again.'
        );
      }
      setDeleteBusy(false);
    }
  };

  const targetUsername = targetEmployee?.username || operator?.username || 'admin';
  const showDemoDefaultHint = isDemoMode && targetEmployee?.passwordHash === DEMO_PIN_MARKER;

  return (
    <div className="space-y-4 max-w-3xl">
      {/* ==================== 1. CHANGE PASSWORD ==================== */}
      <form
        onSubmit={handleChangePassword}
        className="border border-indigo-200/80 bg-gradient-to-b from-indigo-50/40 via-white to-white rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-indigo-100">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {lang === 'te' ? 'పాస్‌వర్డ్ మార్చండి' : 'Change Password'}
              </h2>
              <p className="text-xs text-slate-500">
                {lang === 'te'
                  ? 'మీ అడ్మిన్ / ఆపరేటర్ లాగిన్ పాస్‌వర్డ్ లేదా PIN అప్‌డేట్ చేయండి'
                  : 'Update your admin / operator login password or PIN'}
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-lg">
            @{targetUsername}
          </span>
        </div>

        {showDemoDefaultHint && (
          <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            Demo mode default PIN is <span className="font-mono font-bold">1234</span>.
          </div>
        )}

        {pwdSuccess && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm font-medium text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            {pwdSuccess}
          </div>
        )}

        {pwdError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm font-medium text-rose-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            {pwdError}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          {targetEmployee && (
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'te' ? 'ప్రస్తుత పాస్‌వర్డ్ / PIN' : 'Current Password / PIN'}
              </label>
              <div className="relative">
                <input
                  type={showCurrent ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => {
                    setCurrentPassword(e.target.value);
                    setPwdError('');
                    setPwdSuccess('');
                  }}
                  placeholder={lang === 'te' ? 'ప్రస్తుత పాస్‌వర్డ్ నమోదు చేయండి' : 'Enter current password / PIN'}
                  className="w-full px-3 py-2 pr-10 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((v) => !v)}
                  aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
                >
                  {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {lang === 'te' ? 'కొత్త పాస్‌వర్డ్ / PIN' : 'New Password / PIN'}
            </label>
            <div className="relative">
              <input
                type={showNew ? 'text' : 'password'}
                required
                minLength={4}
                maxLength={64}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  setPwdError('');
                  setPwdSuccess('');
                }}
                placeholder="Min 4 characters"
                className="w-full px-3 py-2 pr-10 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
              />
              <button
                type="button"
                onClick={() => setShowNew((v) => !v)}
                aria-label={showNew ? 'Hide new password' : 'Show new password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
              >
                {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {lang === 'te' ? 'కొత్త పాస్‌వర్డ్ నిర్ధారించండి' : 'Confirm New Password'}
            </label>
            <div className="relative">
              <input
                type={showConfirm ? 'text' : 'password'}
                required
                minLength={4}
                maxLength={64}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setPwdError('');
                  setPwdSuccess('');
                }}
                placeholder="Re-enter new password / PIN"
                className="w-full px-3 py-2 pr-10 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((v) => !v)}
                aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
              >
                {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>

        <div className="pt-3 border-t border-indigo-100 flex justify-end">
          <button
            type="submit"
            disabled={pwdBusy}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 disabled:opacity-60 rounded-xl shadow-xs cursor-pointer transition-all"
          >
            <Shield className="w-4 h-4" />
            {pwdBusy
              ? lang === 'te'
                ? 'అప్‌డేట్ అవుతోంది...'
                : 'Updating...'
              : lang === 'te'
                ? 'పాస్‌వర్డ్ అప్‌డేట్ చేయండి'
                : 'Update Password'}
          </button>
        </div>
      </form>

      {/* ==================== 2. LOGOUT ==================== */}
      <div className="border border-slate-200 bg-white rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
              <UserCheck className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900">
                {lang === 'te' ? 'లాగ్ అవుట్' : 'Logout'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isDemoMode
                  ? 'Exit Full Testing Mode and return to the sign-in screen.'
                  : lang === 'te'
                    ? 'ఈ పరికరం నుండి మీ ఖాతాను సురక్షితంగా లాగ్ అవుట్ చేయండి.'
                    : 'Sign out of your account safely on this device.'}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-medium truncate max-w-full">
                  {isDemoMode ? 'Full Testing Mode (Sandbox)' : firebaseUser?.email || 'Signed-in User'}
                </span>
                {operator && (
                  <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-semibold">
                    {operator.name} (@{operator.username})
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            disabled={logoutBusy}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-bold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 disabled:opacity-60 rounded-xl cursor-pointer transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
            {logoutBusy
              ? lang === 'te'
                ? 'లాగ్ అవుట్ అవుతోంది...'
                : 'Logging out...'
              : lang === 'te'
                ? 'లాగ్ అవుట్ చేయండి'
                : 'Logout'}
          </button>
        </div>

        {logoutError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            {logoutError}
          </div>
        )}
      </div>

      {/* ==================== 3. DELETE ACCOUNT ==================== */}
      <div className="border border-rose-200 bg-gradient-to-b from-rose-50/55 via-white to-white rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0 mt-0.5">
              <Trash2 className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-rose-950">
                {lang === 'te' ? 'ఖాతాను తొలగించండి' : 'Delete Account'}
              </h2>
              <p className="text-xs text-rose-800/80 mt-0.5 leading-relaxed">
                {isDemoMode
                  ? 'Clear sandbox testing data and exit demo mode immediately.'
                  : isShopOwner
                    ? lang === 'te'
                      ? 'మీ షాప్ ప్రొఫైల్, యాక్సెస్ లింక్ మరియు సైన్-ఇన్ ఖాతాను శాశ్వతంగా తొలగిస్తుంది. ఈ చర్యను వెనక్కి తీసుకోలేము.'
                      : 'Permanently removes your shop profile, shop link, and sign-in account. This action cannot be undone.'
                    : 'Permanently removes your shop access link and sign-in account. This action cannot be undone.'}
              </p>
            </div>
          </div>

          {!confirmDeleteOpen && (
            <button
              type="button"
              onClick={() => {
                setConfirmDeleteOpen(true);
                setDeleteConfirmText('');
                setDeleteError('');
              }}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-rose-700 bg-white hover:bg-rose-50 border border-rose-300 rounded-xl cursor-pointer transition-colors shrink-0"
            >
              <Trash2 className="w-4 h-4" />
              {lang === 'te' ? 'ఖాతాను తొలగించండి' : 'Delete Account'}
            </button>
          )}
        </div>

        {confirmDeleteOpen && (
          <form
            onSubmit={handleDeleteAccount}
            className="p-4 rounded-xl bg-white border border-rose-200 space-y-3"
          >
            <div className="flex items-start gap-2 text-xs text-rose-900">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <p>
                {lang === 'te' ? (
                  <>
                    నిర్ధారించడానికి క్రింది బాక్స్‌లో <strong className="font-mono">DELETE</strong> అని
                    టైప్ చేయండి.
                  </>
                ) : (
                  <>
                    To confirm permanent deletion, type{' '}
                    <strong className="font-mono text-rose-700">DELETE</strong> below.
                    {!isDemoMode &&
                      ' You may be asked to re-confirm your Google sign-in before deletion completes.'}
                  </>
                )}
              </p>
            </div>

            {deleteError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
                {deleteError}
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => {
                  setDeleteConfirmText(e.target.value);
                  setDeleteError('');
                }}
                placeholder="Type DELETE to confirm"
                autoComplete="off"
                className="flex-1 px-3 py-2 text-sm font-mono bg-white border border-rose-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-500"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={() => {
                    setConfirmDeleteOpen(false);
                    setDeleteConfirmText('');
                    setDeleteError('');
                  }}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer transition-colors"
                >
                  {lang === 'te' ? 'రద్దు చేయి' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={deleteBusy || deleteConfirmText.trim() !== 'DELETE'}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {deleteBusy
                    ? lang === 'te'
                      ? 'తొలగిస్తోంది...'
                      : 'Deleting...'
                    : lang === 'te'
                      ? 'శాశ్వతంగా తొలగించు'
                      : 'Permanently Delete'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
