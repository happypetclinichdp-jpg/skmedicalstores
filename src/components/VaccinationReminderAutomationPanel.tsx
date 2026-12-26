import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Clock,
  History,
  Loader2,
  Mail,
  MessageSquare,
  Play,
  RefreshCw,
  Save,
  Send,
  Settings2,
  XCircle,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import {
  computeDueVaccinationQueue,
  DEFAULT_REMINDER_SETTINGS,
  dispatchVaccinationReminders,
  DispatchReminderTarget,
  DueVaccinationQueueItem,
  fetchNotificationGatewayStatus,
  NotificationGatewayStatus,
  ReminderSettingsDraft,
  saveVaccinationReminderSettings,
} from '../services/vaccinationNotificationService';
import { ReminderChannel } from '../types';

export function VaccinationReminderAutomationPanel() {
  const {
    shop,
    operator,
    isAdmin,
    lang,
    customers,
    clinicVaccinations,
    vaccinationReminderLogs,
    vaccinationReminderSettings,
  } = useShop();

  const [activeSubTab, setActiveSubTab] = useState<'queue' | 'logs' | 'settings'>('queue');
  const [gateway, setGateway] = useState<NotificationGatewayStatus | null>(null);
  const [loadingGateway, setLoadingGateway] = useState(false);

  const [draft, setDraft] = useState<ReminderSettingsDraft>(DEFAULT_REMINDER_SETTINGS);
  const [savingSettings, setSavingSettings] = useState(false);
  const [dispatchingKey, setDispatchingKey] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<{
    tone: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  const autoSweepRanRef = useRef(false);

  // Sync persisted Firestore settings into local form draft
  useEffect(() => {
    if (vaccinationReminderSettings) {
      setDraft({
        autoEnabled: vaccinationReminderSettings.autoEnabled,
        enableEmail: vaccinationReminderSettings.enableEmail,
        enableSms: vaccinationReminderSettings.enableSms,
        leadDays: vaccinationReminderSettings.leadDays,
        includeOverdue: vaccinationReminderSettings.includeOverdue,
        cooldownDays: vaccinationReminderSettings.cooldownDays,
        customFooter: vaccinationReminderSettings.customFooter || '',
      });
    } else {
      setDraft(DEFAULT_REMINDER_SETTINGS);
    }
  }, [vaccinationReminderSettings]);

  const loadGatewayStatus = useCallback(async () => {
    if (!shop) return;
    setLoadingGateway(true);
    try {
      const st = await fetchNotificationGatewayStatus(shop);
      setGateway(st);
    } catch {
      setGateway({
        emailConfigured: false,
        emailProvider: null,
        smsConfigured: false,
        smsProvider: null,
      });
    } finally {
      setLoadingGateway(false);
    }
  }, [shop]);

  useEffect(() => {
    void loadGatewayStatus();
  }, [loadGatewayStatus]);

  const activeSettings: ReminderSettingsDraft = useMemo(
    () =>
      vaccinationReminderSettings
        ? {
            autoEnabled: vaccinationReminderSettings.autoEnabled,
            enableEmail: vaccinationReminderSettings.enableEmail,
            enableSms: vaccinationReminderSettings.enableSms,
            leadDays: vaccinationReminderSettings.leadDays,
            includeOverdue: vaccinationReminderSettings.includeOverdue,
            cooldownDays: vaccinationReminderSettings.cooldownDays,
            customFooter: vaccinationReminderSettings.customFooter || '',
          }
        : draft,
    [vaccinationReminderSettings, draft]
  );

  const dueQueue = useMemo(
    () =>
      computeDueVaccinationQueue({
        vaccinations: clinicVaccinations,
        customers,
        logs: vaccinationReminderLogs,
        settings: activeSettings,
      }),
    [clinicVaccinations, customers, vaccinationReminderLogs, activeSettings]
  );

  // Build eligible pending targets (respecting cooldown & channel toggles)
  const pendingAutoTargets = useMemo<DispatchReminderTarget[]>(() => {
    const list: DispatchReminderTarget[] = [];
    for (const item of dueQueue) {
      if (activeSettings.enableEmail && item.customerEmail && !item.emailRecentlySent) {
        list.push({
          vaccination: item.vaccination,
          customerId: item.matchedCustomer?.id || item.vaccination.customerId,
          channel: 'email',
          recipient: item.customerEmail,
          daysUntilDue: item.daysUntilDue,
        });
      }
      if (activeSettings.enableSms && item.customerMobile && !item.smsRecentlySent) {
        list.push({
          vaccination: item.vaccination,
          customerId: item.matchedCustomer?.id || item.vaccination.customerId,
          channel: 'sms',
          recipient: item.customerMobile,
          daysUntilDue: item.daysUntilDue,
        });
      }
    }
    return list;
  }, [dueQueue, activeSettings]);

  const executeDispatch = useCallback(
    async (
      targets: DispatchReminderTarget[],
      triggerMode: 'auto' | 'manual',
      busyKey: string
    ) => {
      if (!shop || !operator || targets.length === 0) return;
      setDispatchingKey(busyKey);
      setStatusBanner(null);
      try {
        const summary = await dispatchVaccinationReminders({
          shop,
          operator,
          targets,
          triggerMode,
          customFooter: activeSettings.customFooter,
        });
        if (summary.sentCount > 0 && summary.failedCount === 0 && summary.unconfiguredCount === 0) {
          setStatusBanner({
            tone: 'success',
            text: `Successfully dispatched ${summary.sentCount} vaccination reminder${summary.sentCount > 1 ? 's' : ''}.`,
          });
        } else if (summary.unconfiguredCount > 0) {
          setStatusBanner({
            tone: 'warning',
            text: `${summary.sentCount} sent, ${summary.unconfiguredCount} skipped because Email/SMS provider secrets are not set in Settings > Secrets yet (logged in Delivery History).`,
          });
        } else {
          setStatusBanner({
            tone: summary.sentCount > 0 ? 'warning' : 'error',
            text: `Dispatched ${summary.sentCount} reminder(s), ${summary.failedCount} failed. Check Delivery History for details.`,
          });
        }
      } catch (err) {
        setStatusBanner({
          tone: 'error',
          text: err instanceof Error ? err.message : 'Failed to send vaccination reminders.',
        });
      } finally {
        setDispatchingKey(null);
      }
    },
    [shop, operator, activeSettings.customFooter]
  );

  // Automatic background sweep when Auto-Dispatch is enabled & at least one gateway is configured
  useEffect(() => {
    if (
      autoSweepRanRef.current ||
      !shop ||
      !operator ||
      !activeSettings.autoEnabled ||
      !gateway ||
      pendingAutoTargets.length === 0
    ) {
      return;
    }
    const readyTargets = pendingAutoTargets.filter(
      (t) =>
        (t.channel === 'email' && gateway.emailConfigured) ||
        (t.channel === 'sms' && gateway.smsConfigured)
    );
    if (readyTargets.length === 0) return;

    autoSweepRanRef.current = true;
    void executeDispatch(readyTargets.slice(0, 25), 'auto', 'auto-sweep');
  }, [shop, operator, activeSettings.autoEnabled, gateway, pendingAutoTargets, executeDispatch]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop || !operator || !isAdmin) return;
    setSavingSettings(true);
    setStatusBanner(null);
    try {
      await saveVaccinationReminderSettings(shop, operator, vaccinationReminderSettings, draft);
      setStatusBanner({
        tone: 'success',
        text: 'Automated vaccination reminder rules saved to Firestore.',
      });
    } catch (err) {
      setStatusBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not save reminder settings.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSendSingle = (item: DueVaccinationQueueItem, channel: ReminderChannel) => {
    const recipient = channel === 'email' ? item.customerEmail : item.customerMobile;
    if (!recipient) return;
    void executeDispatch(
      [
        {
          vaccination: item.vaccination,
          customerId: item.matchedCustomer?.id || item.vaccination.customerId,
          channel,
          recipient,
          daysUntilDue: item.daysUntilDue,
        },
      ],
      'manual',
      `${item.vaccination.id}-${channel}`
    );
  };

  const handleRunBatchNow = () => {
    if (pendingAutoTargets.length === 0) return;
    void executeDispatch(pendingAutoTargets.slice(0, 25), 'manual', 'batch-now');
  };

  if (!shop || !operator) return null;

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Header Row */}
      <div className="px-4 py-3.5 bg-gradient-to-r from-emerald-50 via-teal-50/70 to-sky-50/70 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 mt-0.5">
            <BellRing className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-display text-sm font-bold text-slate-900">
              {lang === 'te'
                ? 'ఆటోమేటెడ్ ఇమెయిల్ & SMS టీకా రిమైండర్ సేవ'
                : 'Automated Email & SMS Vaccination Reminder Service'}
            </h3>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Matches upcoming &amp; overdue pet vaccinations with customer Email &amp; Mobile in Firestore and prevents duplicate sends.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Gateway Readiness Indicators */}
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
              gateway?.emailConfigured
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            <Mail className="w-3 h-3" />
            {loadingGateway
              ? 'Email...'
              : gateway?.emailConfigured
                ? `Email: ${gateway.emailProvider}`
                : 'Email: Secret Needed'}
          </span>

          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
              gateway?.smsConfigured
                ? 'bg-sky-50 text-sky-800 border-sky-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            <MessageSquare className="w-3 h-3" />
            {loadingGateway
              ? 'SMS...'
              : gateway?.smsConfigured
                ? `SMS: ${gateway.smsProvider}`
                : 'SMS: Secret Needed'}
          </span>

          <button
            type="button"
            onClick={handleRunBatchNow}
            disabled={dispatchingKey !== null || pendingAutoTargets.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {dispatchingKey === 'batch-now' || dispatchingKey === 'auto-sweep' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            Send Due Now ({pendingAutoTargets.length})
          </button>
        </div>
      </div>

      {/* Unified Sub-Navigation Bar */}
      <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Vaccination automation tabs"
          className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-xl overflow-x-auto max-w-full"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === 'queue'}
            onClick={() => setActiveSubTab('queue')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
              activeSubTab === 'queue'
                ? 'bg-white text-teal-800 shadow-xs ring-1 ring-slate-200/80'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Send
              className={`w-3.5 h-3.5 shrink-0 ${
                activeSubTab === 'queue' ? 'text-teal-700' : 'text-slate-500'
              }`}
            />
            Upcoming Due Queue ({dueQueue.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === 'logs'}
            onClick={() => setActiveSubTab('logs')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
              activeSubTab === 'logs'
                ? 'bg-white text-teal-800 shadow-xs ring-1 ring-slate-200/80'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History
              className={`w-3.5 h-3.5 shrink-0 ${
                activeSubTab === 'logs' ? 'text-teal-700' : 'text-slate-500'
              }`}
            />
            Delivery History ({vaccinationReminderLogs.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === 'settings'}
            onClick={() => setActiveSubTab('settings')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
              activeSubTab === 'settings'
                ? 'bg-white text-teal-800 shadow-xs ring-1 ring-slate-200/80'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Settings2
              className={`w-3.5 h-3.5 shrink-0 ${
                activeSubTab === 'settings' ? 'text-teal-700' : 'text-slate-500'
              }`}
            />
            Automation Rules {activeSettings.autoEnabled ? '· ON' : '· OFF'}
          </button>
        </div>

        <button
          type="button"
          onClick={() => void loadGatewayStatus()}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
        >
          <RefreshCw className={`w-3 h-3 ${loadingGateway ? 'animate-spin' : ''}`} />
          Refresh Gateway Status
        </button>
      </div>

      {/* Feedback Banner */}
      {statusBanner && (
        <div
          className={`mx-4 mt-3 px-3.5 py-2.5 rounded-lg border text-xs font-medium flex items-center gap-2 ${
            statusBanner.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : statusBanner.tone === 'warning'
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {statusBanner.tone === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : statusBanner.tone === 'warning' ? (
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          ) : (
            <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{statusBanner.text}</span>
        </div>
      )}

      {/* TAB 1: UPCOMING DUE QUEUE */}
      {activeSubTab === 'queue' && (
        <div className="p-4">
          {dueQueue.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
              No pet vaccinations are due within the next{' '}
              <span className="font-semibold text-slate-700">{activeSettings.leadDays} days</span>
              {activeSettings.includeOverdue ? ' (including overdue)' : ''}. Adjust lead days under Automation Rules if needed.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="py-2 px-2.5">Pet &amp; Vaccine</th>
                    <th className="py-2 px-2.5">Due Date</th>
                    <th className="py-2 px-2.5">Customer Contact (Firestore)</th>
                    <th className="py-2 px-2.5 text-right">Dispatch Email / SMS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {dueQueue.map((item) => {
                    const emailBusy = dispatchingKey === `${item.vaccination.id}-email`;
                    const smsBusy = dispatchingKey === `${item.vaccination.id}-sms`;
                    return (
                      <tr key={item.vaccination.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-2.5">
                          <p className="font-semibold text-slate-900">
                            {item.vaccination.patientName}{' '}
                            <span className="text-slate-500 font-normal">
                              ({item.vaccination.species})
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-600">
                            {item.vaccination.vaccineName}
                          </p>
                        </td>
                        <td className="py-2.5 px-2.5 whitespace-nowrap">
                          <p className="font-mono-num font-semibold text-slate-900">
                            {item.vaccination.nextDueDate}
                          </p>
                          <p
                            className={`text-[11px] font-semibold ${
                              item.isOverdue
                                ? 'text-rose-700'
                                : item.daysUntilDue <= 3
                                  ? 'text-amber-700'
                                  : 'text-emerald-700'
                            }`}
                          >
                            {item.isOverdue
                              ? `Overdue by ${Math.abs(item.daysUntilDue)}d`
                              : item.daysUntilDue === 0
                                ? 'Due Today'
                                : `In ${item.daysUntilDue} day(s)`}
                          </p>
                        </td>
                        <td className="py-2.5 px-2.5">
                          <p className="font-medium text-slate-800">{item.vaccination.ownerName}</p>
                          <p className="text-[11px] text-slate-500 font-mono-num">
                            {item.customerMobile || 'No mobile'}
                            {item.customerEmail ? ` · ${item.customerEmail}` : ' · No email in Customer profile'}
                          </p>
                        </td>
                        <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={!item.customerEmail || dispatchingKey !== null}
                              onClick={() => handleSendSingle(item, 'email')}
                              title={
                                item.customerEmail
                                  ? `Send Email reminder to ${item.customerEmail}`
                                  : 'Add customer email in Customers tab first'
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                item.emailRecentlySent
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-sky-50 hover:bg-sky-100 text-sky-800 border-sky-200'
                              }`}
                            >
                              {emailBusy ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : item.emailRecentlySent ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : (
                                <Mail className="w-3 h-3" />
                              )}
                              {item.emailRecentlySent ? 'Email Sent' : 'Send Email'}
                            </button>

                            <button
                              type="button"
                              disabled={!item.customerMobile || dispatchingKey !== null}
                              onClick={() => handleSendSingle(item, 'sms')}
                              title={
                                item.customerMobile
                                  ? `Send SMS reminder to ${item.customerMobile}`
                                  : 'Mobile number missing'
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                item.smsRecentlySent
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border-indigo-200'
                              }`}
                            >
                              {smsBusy ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : item.smsRecentlySent ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : (
                                <MessageSquare className="w-3 h-3" />
                              )}
                              {item.smsRecentlySent ? 'SMS Sent' : 'Send SMS'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: DELIVERY HISTORY */}
      {activeSubTab === 'logs' && (
        <div className="p-4">
          {vaccinationReminderLogs.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
              No Email or SMS vaccination reminders have been dispatched yet.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-72 overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="py-2 px-2.5">When</th>
                    <th className="py-2 px-2.5">Pet &amp; Vaccine</th>
                    <th className="py-2 px-2.5">Channel &amp; Recipient</th>
                    <th className="py-2 px-2.5">Status &amp; Provider</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {vaccinationReminderLogs.slice(0, 40).map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="py-2 px-2.5 whitespace-nowrap text-[11px] font-mono-num text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {log.createdAt
                            ? log.createdAt.toDate().toLocaleString()
                            : 'Just now'}
                        </span>
                      </td>
                      <td className="py-2 px-2.5">
                        <p className="font-semibold text-slate-900">
                          {log.patientName} · {log.ownerName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {log.vaccineName} (Due {log.dueDate})
                        </p>
                      </td>
                      <td className="py-2 px-2.5 font-mono-num text-[11px]">
                        <span className="uppercase font-semibold text-slate-700 mr-1.5">
                          {log.channel}
                        </span>
                        <span className="text-slate-600">{log.recipient}</span>
                      </td>
                      <td className="py-2 px-2.5">
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                            log.status === 'sent'
                              ? 'text-emerald-700'
                              : log.status === 'not_configured'
                                ? 'text-amber-700'
                                : 'text-rose-700'
                          }`}
                        >
                          {log.status === 'sent'
                            ? `Sent (${log.provider})`
                            : log.status === 'not_configured'
                              ? 'Provider Secret Needed'
                              : `Failed (${log.provider})`}
                        </span>
                        {log.errorMessage && (
                          <p className="text-[11px] text-slate-600 max-w-xs truncate" title={log.errorMessage}>
                            {log.errorMessage}
                          </p>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: AUTOMATION RULES */}
      {activeSubTab === 'settings' && (
        <form onSubmit={handleSaveSettings} className="p-4 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 bg-slate-50/70 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.autoEnabled}
                disabled={!isAdmin}
                onChange={(e) => setDraft((prev) => ({ ...prev, autoEnabled: e.target.checked }))}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-emerald-600"
              />
              <span className="text-xs">
                <span className="font-semibold text-slate-900 block">Auto-Dispatch Reminders</span>
                <span className="text-[11px] text-slate-500">
                  Automatically send due Email &amp; SMS alerts when the clinic workspace opens.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 bg-slate-50/70 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.enableEmail}
                disabled={!isAdmin}
                onChange={(e) => setDraft((prev) => ({ ...prev, enableEmail: e.target.checked }))}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-sky-600"
              />
              <span className="text-xs">
                <span className="font-semibold text-slate-900 block">Enable Email Alerts</span>
                <span className="text-[11px] text-slate-500">
                  Uses customer Email saved in Customers directory (Resend / SendGrid / Brevo).
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 bg-slate-50/70 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.enableSms}
                disabled={!isAdmin}
                onChange={(e) => setDraft((prev) => ({ ...prev, enableSms: e.target.checked }))}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-indigo-600"
              />
              <span className="text-xs">
                <span className="font-semibold text-slate-900 block">Enable SMS Alerts</span>
                <span className="text-[11px] text-slate-500">
                  Uses customer Mobile number (Twilio / Fast2SMS / MSG91).
                </span>
              </span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Lead Window (Days Before Due)
              </label>
              <select
                value={draft.leadDays}
                disabled={!isAdmin}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, leadDays: Number(e.target.value) || 7 }))
                }
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value={3}>3 Days Before</option>
                <option value={7}>7 Days Before</option>
                <option value={14}>14 Days Before</option>
                <option value={30}>30 Days Before</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Duplicate Cooldown (Days)
              </label>
              <select
                value={draft.cooldownDays}
                disabled={!isAdmin}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, cooldownDays: Number(e.target.value) || 3 }))
                }
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value={1}>1 Day</option>
                <option value={3}>3 Days</option>
                <option value={7}>7 Days</option>
                <option value={14}>14 Days</option>
              </select>
            </div>

            <div className="flex items-end">
              <label className="w-full flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.includeOverdue}
                  disabled={!isAdmin}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, includeOverdue: e.target.checked }))
                  }
                  className="w-4 h-4 rounded border-slate-300 text-rose-600"
                />
                Include Overdue Vaccinations
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Optional Clinic Note / Timing Footer (included in Email &amp; SMS)
            </label>
            <input
              type="text"
              maxLength={240}
              disabled={!isAdmin}
              value={draft.customFooter}
              onChange={(e) => setDraft((prev) => ({ ...prev, customFooter: e.target.value }))}
              placeholder="e.g., Clinic Hours: 9 AM – 8 PM. Bring previous vaccination card."
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <p className="text-[11px] text-slate-500">
              Server secrets supported in Settings &gt; Secrets: <code className="font-mono-num">RESEND_API_KEY</code> /{' '}
              <code className="font-mono-num">SENDGRID_API_KEY</code> / <code className="font-mono-num">BREVO_API_KEY</code> (Email) and{' '}
              <code className="font-mono-num">TWILIO_*</code> / <code className="font-mono-num">FAST2SMS_API_KEY</code> /{' '}
              <code className="font-mono-num">MSG91_*</code> (SMS).
            </p>
            {isAdmin && (
              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
              >
                {savingSettings ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                Save Rules
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
