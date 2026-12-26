import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  Calendar,
  CalendarCheck2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Loader2,
  X,
} from 'lucide-react';
import { connectGoogleWorkspaceWithPopup } from '../firebase';
import {
  FollowUpReminderMode,
  FollowUpReminderPayload,
  InternalFollowUpAlert,
  scheduleFollowUpInGoogleCalendar,
  updateInternalAlertStatus,
  updateVetFollowUpPrefs,
  VetFollowUpRemindersSnapshot,
} from '../services/vetFollowUpReminderService';
import { Language } from '../types';
import { todayISO } from '../utils/calculations';

const REMINDER_TIME_OPTIONS = [
  { value: '09:00', label: '09:00 AM' },
  { value: '10:00', label: '10:00 AM' },
  { value: '11:00', label: '11:00 AM' },
  { value: '15:00', label: '03:00 PM' },
  { value: '17:00', label: '05:00 PM' },
];

interface Props {
  shopId: string;
  lang: Language;
  snapshot: VetFollowUpRemindersSnapshot;
  pendingSingleCalendarEvent: FollowUpReminderPayload | null;
  onClosePendingSingleCalendarEvent: () => void;
  onNotify: (kind: 'ok' | 'err', text: string) => void;
  onOpenConsultationById?: (consultationId: string) => void;
  primaryAction?: React.ReactNode;
}

export function VetFollowUpRemindersBar({
  shopId,
  lang,
  snapshot,
  pendingSingleCalendarEvent,
  onClosePendingSingleCalendarEvent,
  onNotify,
  onOpenConsultationById,
  primaryAction,
}: Props) {
  const { prefs, isGoogleConnected, internalAlerts } = snapshot;

  const [connectingGoogle, setConnectingGoogle] = useState(false);
  const [confirmEnableGoogleModal, setConfirmEnableGoogleModal] = useState(false);
  const [schedulingSingle, setSchedulingSingle] = useState(false);
  const [settingsExpanded, setSettingsExpanded] = useState(false);
  const [alertsExpanded, setAlertsExpanded] = useState(false);

  const today = todayISO();

  const activeAlerts = useMemo(() => {
    return internalAlerts
      .filter((a) => a.status === 'active')
      .sort((a, b) => a.followUpDate.localeCompare(b.followUpDate));
  }, [internalAlerts]);

  const dueOrOverdueCount = useMemo(
    () => activeAlerts.filter((a) => a.followUpDate <= today).length,
    [activeAlerts, today]
  );

  const handleConnectGoogle = async (): Promise<boolean> => {
    setConnectingGoogle(true);
    try {
      await connectGoogleWorkspaceWithPopup();
      onNotify(
        'ok',
        lang === 'te'
          ? 'Google Calendar కనెక్ట్ అయింది. ఫాలో-అప్ రిమైండర్లు సిద్ధంగా ఉన్నాయి.'
          : 'Google Calendar connected. Follow-up reminders can now be scheduled directly to your calendar.'
      );
      return true;
    } catch (err) {
      onNotify(
        'err',
        err instanceof Error
          ? err.message
          : 'Google Sign-In was cancelled or failed. Please try again.'
      );
      return false;
    } finally {
      setConnectingGoogle(false);
    }
  };

  const handleToggleAutoSchedule = () => {
    if (prefs.autoScheduleEnabled) {
      updateVetFollowUpPrefs(shopId, { autoScheduleEnabled: false });
      onNotify(
        'ok',
        lang === 'te'
          ? 'ఆటో ఫాలో-అప్ రిమైండర్లు నిలిపివేయబడ్డాయి.'
          : 'Automatic follow-up reminder scheduling paused.'
      );
      return;
    }

    if (prefs.mode === 'google_calendar') {
      // Mandatory explicit confirmation before enabling Google Calendar writes
      setConfirmEnableGoogleModal(true);
    } else {
      updateVetFollowUpPrefs(shopId, { autoScheduleEnabled: true });
      onNotify(
        'ok',
        lang === 'te'
          ? 'ఇంటర్నల్ అలర్ట్ ఆటో-రిమైండర్లు ప్రారంభమయ్యాయి.'
          : 'Automatic internal alert reminders enabled for treatment plans with follow-up dates.'
      );
    }
  };

  const handleSelectMode = (nextMode: FollowUpReminderMode) => {
    if (nextMode === prefs.mode) return;
    if (nextMode === 'google_calendar' && prefs.autoScheduleEnabled) {
      // Require explicit user confirmation when switching active auto-schedule to Google Calendar
      setConfirmEnableGoogleModal(true);
      return;
    }
    updateVetFollowUpPrefs(shopId, { mode: nextMode });
  };

  const handleConfirmEnableGoogleCalendar = async () => {
    setConfirmEnableGoogleModal(false);
    updateVetFollowUpPrefs(shopId, {
      mode: 'google_calendar',
      autoScheduleEnabled: true,
    });
    if (!isGoogleConnected) {
      await handleConnectGoogle();
    } else {
      onNotify(
        'ok',
        lang === 'te'
          ? 'Google Calendar ఆటో ఫాలో-అప్ రిమైండర్లు ప్రారంభమయ్యాయి.'
          : 'Automatic Google Calendar follow-up scheduling is now enabled.'
      );
    }
  };

  const handleConfirmSingleCalendarSchedule = async () => {
    if (!pendingSingleCalendarEvent) return;
    setSchedulingSingle(true);
    try {
      let connected = isGoogleConnected;
      if (!connected) {
        connected = await handleConnectGoogle();
        if (!connected) return;
      }
      const res = await scheduleFollowUpInGoogleCalendar(shopId, pendingSingleCalendarEvent);
      if (res.ok) {
        onNotify(
          'ok',
          res.alreadyScheduled
            ? `Follow-up for ${pendingSingleCalendarEvent.customerName} is already scheduled in Google Calendar.`
            : `Scheduled Google Calendar follow-up for ${pendingSingleCalendarEvent.customerName} on ${pendingSingleCalendarEvent.followUpDate}.`
        );
        onClosePendingSingleCalendarEvent();
      } else {
        onNotify('err', res.error || 'Could not schedule Google Calendar event.');
      }
    } finally {
      setSchedulingSingle(false);
    }
  };

  const renderAlertRow = (alert: InternalFollowUpAlert) => {
    const isOverdue = alert.followUpDate < today;
    const isToday = alert.followUpDate === today;

    return (
      <div
        key={alert.id}
        className={`px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
          isOverdue
            ? 'bg-rose-50/70'
            : isToday
              ? 'bg-amber-50/70'
              : 'bg-white'
        }`}
      >
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`px-1.5 py-0.5 text-[11px] font-bold rounded border font-mono-num ${
                isOverdue
                  ? 'bg-rose-100 text-rose-800 border-rose-200'
                  : isToday
                    ? 'bg-amber-100 text-amber-900 border-amber-200'
                    : 'bg-indigo-50 text-indigo-800 border-indigo-200'
              }`}
            >
              {isOverdue ? 'OVERDUE' : isToday ? 'DUE TODAY' : alert.followUpDate}
            </span>
            {!isOverdue && !isToday ? null : (
              <span className="font-mono-num text-[11px] text-slate-600">
                {alert.followUpDate} · {alert.reminderTime}
              </span>
            )}
            {!isOverdue && !isToday && (
              <span className="font-mono-num text-[11px] text-slate-500">
                {alert.reminderTime}
              </span>
            )}
            <span className="font-semibold text-slate-900">{alert.customerName}</span>
            <span className="text-slate-500">
              ({alert.animalCategory}
              {alert.animalDetails ? ` · ${alert.animalDetails.slice(0, 35)}` : ''})
            </span>
          </div>
          {(alert.diagnosis || alert.treatmentPlan) && (
            <p className="text-[11px] text-slate-600 truncate max-w-2xl">
              {alert.diagnosis ? `Dx: ${alert.diagnosis}` : ''}
              {alert.diagnosis && alert.treatmentPlan ? ' · ' : ''}
              {alert.treatmentPlan ? `Plan: ${alert.treatmentPlan}` : ''}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenConsultationById && (
            <button
              type="button"
              onClick={() => onOpenConsultationById(alert.consultationId)}
              className="px-2.5 py-1 text-[11px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg cursor-pointer"
            >
              Open Case
            </button>
          )}
          <button
            type="button"
            onClick={() => updateInternalAlertStatus(shopId, alert.id, 'done')}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer"
          >
            <CheckCircle2 className="w-3 h-3" />
            Done
          </button>
          <button
            type="button"
            onClick={() => updateInternalAlertStatus(shopId, alert.id, 'dismissed')}
            title="Dismiss alert"
            className="p-1 text-slate-500 hover:text-slate-800 rounded cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-2">
      {/* Compact Follow up Case Strip */}
      <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
        <div className="px-3.5 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center justify-between gap-2 min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                  prefs.autoScheduleEnabled
                    ? prefs.mode === 'google_calendar'
                      ? 'bg-sky-50 text-sky-700 border border-sky-200'
                      : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                {prefs.mode === 'google_calendar' ? (
                  <CalendarCheck2 className="w-3.5 h-3.5" />
                ) : (
                  <BellRing className="w-3.5 h-3.5" />
                )}
              </span>
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs min-w-0">
                <span className="font-semibold text-slate-900 whitespace-nowrap">
                  {lang === 'te' ? 'ఫాలో-అప్ కేసు' : 'Follow-Up Case'}
                </span>
                <span
                  className={`text-[11px] font-medium whitespace-nowrap ${
                    prefs.autoScheduleEnabled
                      ? prefs.mode === 'google_calendar' && !isGoogleConnected
                        ? 'text-amber-700'
                        : 'text-emerald-700'
                      : 'text-slate-600'
                  }`}
                >
                  {prefs.autoScheduleEnabled
                    ? prefs.mode === 'google_calendar'
                      ? isGoogleConnected
                        ? `Calendar · ${prefs.defaultReminderTime}`
                        : 'Sign-In Needed'
                      : `In-App · ${prefs.defaultReminderTime}`
                    : lang === 'te'
                      ? 'ఆఫ్'
                      : 'Off'}
                </span>
              </div>
            </div>

            {primaryAction && (
              <div className="sm:hidden flex items-center gap-1.5 shrink-0">
                {primaryAction}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-1.5 shrink-0">
            <div className="flex items-center gap-1.5">
              {activeAlerts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setAlertsExpanded((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border whitespace-nowrap transition-colors cursor-pointer ${
                    dueOrOverdueCount > 0
                      ? 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
                      : 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
                  }`}
                >
                  <Bell className="w-3 h-3 shrink-0" />
                  <span>
                    {dueOrOverdueCount > 0
                      ? `${dueOrOverdueCount} ${lang === 'te' ? 'బకాయి' : 'Due'}`
                      : `${activeAlerts.length}`}
                  </span>
                  {alertsExpanded ? (
                    <ChevronUp className="w-3 h-3" />
                  ) : (
                    <ChevronDown className="w-3 h-3" />
                  )}
                </button>
              )}

              <button
                type="button"
                role="switch"
                aria-checked={prefs.autoScheduleEnabled}
                onClick={handleToggleAutoSchedule}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg border whitespace-nowrap transition-colors cursor-pointer ${
                  prefs.autoScheduleEnabled
                    ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {prefs.autoScheduleEnabled ? 'Auto: ON' : 'Auto: OFF'}
              </button>

              <button
                type="button"
                onClick={() => setSettingsExpanded((v) => !v)}
                aria-expanded={settingsExpanded}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>{lang === 'te' ? 'ఆప్షన్స్' : 'Options'}</span>
                {settingsExpanded ? (
                  <ChevronUp className="w-3 h-3" />
                ) : (
                  <ChevronDown className="w-3 h-3" />
                )}
              </button>
            </div>

            {primaryAction && (
              <div className="hidden sm:flex items-center gap-1.5 pl-1">
                {primaryAction}
              </div>
            )}
          </div>
        </div>

        {/* Compact Reminder Settings Drawer */}
        {settingsExpanded && (
          <div className="px-3.5 py-2 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-end gap-2">
            <div
              className="inline-flex p-0.5 bg-slate-200/70 rounded-lg"
              role="group"
              aria-label="Follow-up reminder mode"
            >
              <button
                type="button"
                onClick={() => handleSelectMode('google_calendar')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                  prefs.mode === 'google_calendar'
                    ? 'bg-white text-sky-800 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Calendar className="w-3 h-3 text-sky-600" />
                Calendar
              </button>
              <button
                type="button"
                onClick={() => handleSelectMode('internal_alert')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                  prefs.mode === 'internal_alert'
                    ? 'bg-white text-indigo-800 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Bell className="w-3 h-3 text-indigo-600" />
                In-App
              </button>
            </div>

            <label className="inline-flex items-center gap-1 px-2 py-1 bg-white border border-slate-200 rounded-lg text-[11px] text-slate-700">
              <Clock className="w-3 h-3 text-slate-500" />
              <select
                aria-label="Default follow-up reminder time"
                value={prefs.defaultReminderTime}
                onChange={(e) =>
                  updateVetFollowUpPrefs(shopId, { defaultReminderTime: e.target.value })
                }
                className="bg-transparent font-mono-num font-semibold text-[11px] focus:outline-none cursor-pointer"
              >
                {REMINDER_TIME_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            {prefs.mode === 'google_calendar' && !isGoogleConnected && (
              <button
                type="button"
                disabled={connectingGoogle}
                onClick={() => void handleConnectGoogle()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
              >
                {connectingGoogle ? (
                  <Loader2 className="w-3 h-3 animate-spin text-sky-600" />
                ) : (
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    className="w-3 h-3 shrink-0"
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
            )}
          </div>
        )}

        {/* Expandable Active Follow-Up Alerts List */}
        {activeAlerts.length > 0 && alertsExpanded && (
          <div className="divide-y divide-slate-200/80 border-t border-slate-200/80">
            {activeAlerts.map(renderAlertRow)}
          </div>
        )}
      </div>

      {/* Explicit Confirmation Modal: Enable Automatic Google Calendar Scheduling */}
      {confirmEnableGoogleModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarCheck2 className="w-4 h-4 text-sky-600" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  Enable Google Calendar Auto-Scheduling?
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setConfirmEnableGoogleModal(false)}
                className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-slate-700 leading-relaxed">
                When enabled, saving a consultation or treatment plan with a{' '}
                <span className="font-semibold text-slate-900">Follow-Up Date</span> will
                automatically create a 30-minute reminder event in your primary{' '}
                <span className="font-semibold text-slate-900">Google Calendar</span> at{' '}
                <span className="font-mono-num font-semibold">{prefs.defaultReminderTime}</span>{' '}
                with pet, owner, diagnosis, and treatment notes.
              </p>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
                <p>• Includes automatic 1-day and 1-hour popup reminders in Google Calendar.</p>
                <p>• Existing calendar events are never modified or deleted.</p>
                <p>• You can switch back to Internal Alerts or disable auto-scheduling anytime.</p>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setConfirmEnableGoogleModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmEnableGoogleCalendar()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {isGoogleConnected ? 'Confirm & Enable' : 'Confirm & Sign in with Google'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Confirmation Modal: Schedule Single Consultation Follow-Up in Google Calendar */}
      {pendingSingleCalendarEvent && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-sky-600" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  Add Follow-Up to Google Calendar?
                </h2>
              </div>
              <button
                type="button"
                disabled={schedulingSingle}
                onClick={onClosePendingSingleCalendarEvent}
                className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-slate-700 leading-relaxed">
                Create a follow-up reminder event in your Google Calendar for{' '}
                <span className="font-semibold text-slate-900">
                  {pendingSingleCalendarEvent.customerName}
                </span>{' '}
                ({pendingSingleCalendarEvent.animalCategory}) on{' '}
                <span className="font-mono-num font-semibold text-slate-900">
                  {pendingSingleCalendarEvent.followUpDate}
                </span>{' '}
                at{' '}
                <span className="font-mono-num font-semibold">
                  {pendingSingleCalendarEvent.reminderTime || prefs.defaultReminderTime}
                </span>
                ?
              </p>
              {pendingSingleCalendarEvent.treatmentPlan && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
                  <p className="font-semibold text-slate-800 mb-0.5">Treatment Plan Included:</p>
                  <p className="line-clamp-3 whitespace-pre-line">
                    {pendingSingleCalendarEvent.treatmentPlan}
                  </p>
                </div>
              )}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={schedulingSingle}
                  onClick={onClosePendingSingleCalendarEvent}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={schedulingSingle}
                  onClick={() => void handleConfirmSingleCalendarSchedule()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg disabled:opacity-60 cursor-pointer"
                >
                  {schedulingSingle ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ExternalLink className="w-3.5 h-3.5" />
                  )}
                  {isGoogleConnected ? 'Add to Google Calendar' : 'Sign in & Add Event'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
