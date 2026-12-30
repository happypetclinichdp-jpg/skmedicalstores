import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Flag,
  Frown,
  Meh,
  MessageSquarePlus,
  Send,
  Smile,
  Trash2,
} from 'lucide-react';
import {
  ActiveOperator,
  CustomerFeedback,
  Language,
  SatisfactionLevel,
  Shop,
} from '../types';
import { addCustomerFeedback, deleteCustomerFeedback } from '../services/shopService';

interface SatisfactionMeta {
  level: SatisfactionLevel;
  labelEn: string;
  labelTe: string;
  badgeClass: string;
  activeBtnClass: string;
  idleBtnClass: string;
}

const SATISFACTION_OPTIONS: SatisfactionMeta[] = [
  {
    level: 'satisfied',
    labelEn: 'Satisfied',
    labelTe: 'సంతృప్తి',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    activeBtnClass: 'bg-emerald-700 text-white border-emerald-700',
    idleBtnClass: 'bg-white text-emerald-800 border-emerald-200 hover:bg-emerald-50',
  },
  {
    level: 'neutral',
    labelEn: 'Neutral',
    labelTe: 'సాధారణం',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    activeBtnClass: 'bg-amber-600 text-white border-amber-600',
    idleBtnClass: 'bg-white text-amber-800 border-amber-200 hover:bg-amber-50',
  },
  {
    level: 'dissatisfied',
    labelEn: 'Dissatisfied',
    labelTe: 'అసంతృప్తి',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
    activeBtnClass: 'bg-red-600 text-white border-red-600',
    idleBtnClass: 'bg-white text-red-700 border-red-200 hover:bg-red-50',
  },
];

const QUICK_NOTES_EN = [
  'Happy with dosage guidance',
  'Requested follow-up call',
  'Asked about next vaccine date',
  'Requested out-of-stock brand',
];

const QUICK_NOTES_TE = [
  'మోతాదు సూచనలతో సంతృప్తి',
  'ఫాలో-అప్ కాల్ కోరారు',
  'తదుపరి వ్యాక్సిన్ తేదీ అడిగారు',
  'స్టాక్ లేని బ్రాండ్ అడిగారు',
];

export function SatisfactionIcon({
  level,
  className = 'w-3.5 h-3.5 shrink-0',
}: {
  level: SatisfactionLevel;
  className?: string;
}) {
  if (level === 'satisfied') return <Smile className={className} aria-hidden="true" />;
  if (level === 'neutral') return <Meh className={className} aria-hidden="true" />;
  return <Frown className={className} aria-hidden="true" />;
}

export function SatisfactionBadge({
  level,
  lang,
  compact = false,
}: {
  level: SatisfactionLevel;
  lang: Language;
  compact?: boolean;
}) {
  const meta = SATISFACTION_OPTIONS.find((o) => o.level === level) || SATISFACTION_OPTIONS[0];
  return (
    <span
      className={`inline-flex items-center gap-1 border rounded-md font-semibold whitespace-nowrap shrink-0 ${
        compact ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-0.5 text-[11px]'
      } ${meta.badgeClass}`}
    >
      <SatisfactionIcon level={level} className={compact ? 'w-3 h-3 shrink-0' : 'w-3.5 h-3.5 shrink-0'} />
      {lang === 'te' ? meta.labelTe : meta.labelEn}
    </span>
  );
}

interface QuickFeedbackFormProps {
  shop: Shop;
  operator: ActiveOperator;
  customerId: string;
  customerName: string;
  saleId?: string;
  invoiceNumber?: string;
  lang: Language;
  compact?: boolean;
  onSaved?: () => void;
}

export function QuickFeedbackForm({
  shop,
  operator,
  customerId,
  customerName,
  saleId,
  invoiceNumber,
  lang,
  compact = false,
  onSaved,
}: QuickFeedbackFormProps) {
  const [satisfaction, setSatisfaction] = useState<SatisfactionLevel>('satisfied');
  const [note, setNote] = useState('');
  const [followUpNeeded, setFollowUpNeeded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedBanner, setSavedBanner] = useState(false);

  const presets = lang === 'te' ? QUICK_NOTES_TE : QUICK_NOTES_EN;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSavedBanner(false);
    setSaving(true);
    try {
      await addCustomerFeedback({
        shop,
        operator,
        customerId,
        customerName,
        saleId,
        invoiceNumber,
        satisfaction,
        note,
        followUpNeeded,
      });
      setNote('');
      setFollowUpNeeded(false);
      setSavedBanner(true);
      onSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save feedback.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`rounded-xl border border-slate-200 bg-white ${
        compact ? 'p-3.5 space-y-2.5' : 'p-4 space-y-3'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
          <MessageSquarePlus className="w-4 h-4 text-slate-700 shrink-0" />
          <span>
            {lang === 'te'
              ? 'ఫీడ్‌బ్యాక్ నమోదు చేయండి'
              : 'Log Feedback'}
          </span>
          {invoiceNumber && (
            <span className="font-mono-num text-[11px] font-medium text-slate-500">
              · {invoiceNumber}
            </span>
          )}
        </div>

        <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={followUpNeeded}
            onChange={(e) => setFollowUpNeeded(e.target.checked)}
            className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
          />
          <Flag className="w-3 h-3 text-amber-600" />
          {lang === 'te' ? 'ఫాలో-అప్ అవసరం' : 'Flag for follow-up'}
        </label>
      </div>

      {/* Satisfaction Selector */}
      <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
        {SATISFACTION_OPTIONS.map((opt) => {
          const active = satisfaction === opt.level;
          const activeText =
            opt.level === 'satisfied'
              ? 'text-emerald-700'
              : opt.level === 'neutral'
                ? 'text-amber-700'
                : 'text-rose-700';
          return (
            <button
              key={opt.level}
              type="button"
              onClick={() => setSatisfaction(opt.level)}
              aria-pressed={active}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer transition-all ${
                active
                  ? `bg-white shadow-xs ${activeText}`
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <SatisfactionIcon level={opt.level} />
              {lang === 'te' ? opt.labelTe : opt.labelEn}
            </button>
          );
        })}
      </div>

      {/* Quick Preset Notes */}
      <div className="flex flex-wrap gap-1.5">
        {presets.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() =>
              setNote((prev) =>
                prev.trim()
                  ? prev.includes(preset)
                    ? prev
                    : `${prev.trim()}; ${preset}`.slice(0, 300)
                  : preset
              )
            }
            className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md cursor-pointer transition-colors"
          >
            + {preset}
          </button>
        ))}
      </div>

      {/* Note input + submit */}
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          maxLength={300}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={
            lang === 'te'
              ? 'చిన్న నోట్ రాయండి (ఉదా: మందు వాడకం వివరాలు, తదుపరి సందర్శన)...'
              : 'Add a short note (e.g., dosage feedback, request)...'
          }
          className="flex-1 px-3 py-2 text-xs bg-slate-50 focus:bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
        />
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Send className="w-3.5 h-3.5 shrink-0" />
          {saving
            ? lang === 'te'
              ? 'సేవ్ అవుతోంది...'
              : 'Saving...'
            : lang === 'te'
            ? 'సేవ్'
            : 'Save'}
        </button>
      </div>

      {error && <p className="text-xs text-red-700 font-medium">{error}</p>}
      {savedBanner && (
        <p className="text-xs text-emerald-700 font-medium flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          {lang === 'te'
            ? 'కస్టమర్ ప్రొఫైల్‌లో ఫీడ్‌బ్యాక్ సేవ్ చేయబడింది.'
            : 'Feedback saved to customer profile.'}
        </p>
      )}
    </form>
  );
}

interface FeedbackListProps {
  entries: CustomerFeedback[];
  shop: Shop;
  operator: ActiveOperator;
  isAdmin: boolean;
  lang: Language;
}

export function CustomerFeedbackList({
  entries,
  shop,
  operator,
  isAdmin,
  lang,
}: FeedbackListProps) {
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleDelete = async (entry: CustomerFeedback) => {
    setDeletingId(entry.id);
    try {
      await deleteCustomerFeedback(shop, operator, entry);
    } finally {
      setDeletingId(null);
    }
  };

  if (entries.length === 0) {
    return (
      <div className="p-5 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
        {lang === 'te'
          ? 'ఈ కస్టమర్ కోసం ఇంకా ఫీడ్‌బ్యాక్ లేదా నోట్స్ నమోదు చేయబడలేదు.'
          : 'No interaction feedback or staff notes logged for this customer yet.'}
      </div>
    );
  }

  return (
    <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg bg-white">
      {entries.map((entry) => {
        const timeText = entry.createdAt
          ? entry.createdAt.toDate().toLocaleString('en-IN', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
          : 'Just now';

        return (
          <div key={entry.id} className="px-3.5 py-3 flex items-start justify-between gap-3 text-xs">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <SatisfactionBadge level={entry.satisfaction} lang={lang} />
                {entry.followUpNeeded && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-md whitespace-nowrap">
                    <Flag className="w-2.5 h-2.5 shrink-0" />
                    {lang === 'te' ? 'ఫాలో-అప్' : 'Follow-up'}
                  </span>
                )}
                {entry.invoiceNumber && (
                  <span className="font-mono-num text-[11px] font-semibold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                    {entry.invoiceNumber}
                  </span>
                )}
              </div>

              {entry.note && (
                <p className="text-slate-800 leading-relaxed break-words">{entry.note}</p>
              )}

              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1 font-mono-num">
                  <Clock className="w-3 h-3 shrink-0" />
                  {timeText}
                </span>
                <span>
                  {lang === 'te' ? 'సిబ్బంది:' : 'By:'} {entry.loggedByName}
                </span>
              </div>
            </div>

            {isAdmin && (
              <button
                type="button"
                disabled={deletingId === entry.id}
                onClick={() => void handleDelete(entry)}
                title={lang === 'te' ? 'ఫీడ్‌బ్యాక్ తొలగించు' : 'Delete feedback entry'}
                className="p-1 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer shrink-0 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
