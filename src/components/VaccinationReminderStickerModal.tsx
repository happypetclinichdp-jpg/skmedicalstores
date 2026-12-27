import React, { useEffect, useMemo, useState } from 'react';
import jsPDF from 'jspdf';
import {
  Check,
  Download,
  Loader2,
  Minus,
  Plus,
  Printer,
  QrCode,
  Tag,
  X,
} from 'lucide-react';
import { ClinicVaccination, Shop } from '../types';
import { renderQrCodeDataUrl } from '../utils/barcodeLabelPdf';
import { todayISO } from '../utils/calculations';
import type { PatientHistoryTarget } from './AnimalPatientHistoryModal';

export type StickerFormatId = 'thermal_50x30' | 'thermal_75x50' | 'a4_24' | 'a4_14';

interface StickerFormatSpec {
  id: StickerFormatId;
  label: string;
  labelTe: string;
  sublabel: string;
  cols: number;
  rows: number;
  widthMm: number;
  heightMm: number;
  isThermal: boolean;
}

const STICKER_FORMATS: Record<StickerFormatId, StickerFormatSpec> = {
  thermal_50x30: {
    id: 'thermal_50x30',
    label: 'Thermal 50 × 30 mm',
    labelTe: 'థర్మల్ 50 × 30 mm',
    sublabel: 'Compact vaccination card roll',
    cols: 1,
    rows: 1,
    widthMm: 50,
    heightMm: 30,
    isThermal: true,
  },
  thermal_75x50: {
    id: 'thermal_75x50',
    label: 'Thermal 75 × 50 mm',
    labelTe: 'థర్మల్ 75 × 50 mm',
    sublabel: 'Large appointment sticker roll',
    cols: 1,
    rows: 1,
    widthMm: 75,
    heightMm: 50,
    isThermal: true,
  },
  a4_24: {
    id: 'a4_24',
    label: 'A4 Sheet · 24/page',
    labelTe: 'A4 షీట్ · 24 స్టికర్లు',
    sublabel: '3 × 8 grid · 64 × 33 mm',
    cols: 3,
    rows: 8,
    widthMm: 64,
    heightMm: 33,
    isThermal: false,
  },
  a4_14: {
    id: 'a4_14',
    label: 'A4 Sheet · 14/page',
    labelTe: 'A4 షీట్ · 14 స్టికర్లు',
    sublabel: '2 × 7 grid · 99 × 38 mm',
    cols: 2,
    rows: 7,
    widthMm: 99,
    heightMm: 38,
    isThermal: false,
  },
};

interface StickerItem {
  id: string;
  vaccineName: string;
  recordType: 'vaccination' | 'deworming';
  givenDate: string;
  nextDueDate: string;
  note: string;
}

interface VaccinationReminderStickerModalProps {
  open: boolean;
  lang: string;
  shop: Shop | null;
  target: PatientHistoryTarget;
  vaccinations: ClinicVaccination[];
  initialRecordId?: string;
  onClose: () => void;
}

function buildReminderQrText(
  shop: Shop | null,
  target: PatientHistoryTarget,
  item: StickerItem
): string {
  const lines = [
    shop?.shopName || 'Veterinary Clinic',
    `Pet: ${target.animalName} (${target.species})`,
    `Owner: ${target.ownerName}${target.ownerMobile ? ` ${target.ownerMobile}` : ''}`,
    `${item.recordType === 'deworming' ? 'Deworming' : 'Vaccine'}: ${item.vaccineName}`,
    item.nextDueDate ? `Next Due: ${item.nextDueDate}` : '',
    item.givenDate ? `Given: ${item.givenDate}` : '',
    shop?.mobile ? `Clinic Ph: ${shop.mobile}` : '',
  ].filter(Boolean);
  return lines.join('\n');
}

function truncatePdfText(text: string, maxLen: number): string {
  const clean = text.replace(/[^\x20-\x7E]/g, '').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(0, maxLen - 1)).trim()}...`;
}

export function VaccinationReminderStickerModal({
  open,
  lang,
  shop,
  target,
  vaccinations,
  initialRecordId,
  onClose,
}: VaccinationReminderStickerModalProps) {
  const isTe = lang === 'te';
  const today = todayISO();

  const [format, setFormat] = useState<StickerFormatId>('thermal_50x30');
  const [copies, setCopies] = useState(1);
  const [showClinic, setShowClinic] = useState(true);
  const [showOwner, setShowOwner] = useState(true);
  const [showQr, setShowQr] = useState(true);
  const [useCustom, setUseCustom] = useState(false);

  const [customVaccine, setCustomVaccine] = useState('Annual Booster / Rabies');
  const [customDueDate, setCustomDueDate] = useState(today);
  const [customType, setCustomType] = useState<'vaccination' | 'deworming'>('vaccination');
  const [customNote, setCustomNote] = useState('Bring vaccination card');

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [exportingPdf, setExportingPdf] = useState(false);

  useEffect(() => {
    if (!open) return;
    document.body.classList.add('printing-vac-stickers');
    return () => {
      document.body.classList.remove('printing-vac-stickers');
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (initialRecordId) {
      setUseCustom(false);
      setSelectedIds([initialRecordId]);
      return;
    }
    const withDue = vaccinations.filter((v) => Boolean(v.nextDueDate));
    if (withDue.length > 0) {
      setUseCustom(false);
      setSelectedIds([withDue[0].id]);
    } else if (vaccinations.length > 0) {
      setUseCustom(false);
      setSelectedIds([vaccinations[0].id]);
    } else {
      setUseCustom(true);
      setSelectedIds([]);
    }
  }, [open, initialRecordId, vaccinations]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [open, onClose]);

  const activeItems = useMemo<StickerItem[]>(() => {
    if (useCustom) {
      return [
        {
          id: 'custom_reminder',
          vaccineName: customVaccine.trim() || 'Booster Vaccination',
          recordType: customType,
          givenDate: '',
          nextDueDate: customDueDate,
          note: customNote.trim(),
        },
      ];
    }
    return vaccinations
      .filter((v) => selectedIds.includes(v.id))
      .map((v) => ({
        id: v.id,
        vaccineName: v.vaccineName,
        recordType: v.recordType === 'deworming' ? 'deworming' : 'vaccination',
        givenDate: v.administeredDate || '',
        nextDueDate: v.nextDueDate || '',
        note: v.nextDueDate ? '' : 'Record booster date',
      }));
  }, [useCustom, customVaccine, customType, customDueDate, customNote, vaccinations, selectedIds]);

  const expandedStickers = useMemo(() => {
    const out: Array<StickerItem & { copyIndex: number }> = [];
    for (const item of activeItems) {
      for (let i = 0; i < copies; i++) {
        out.push({ ...item, copyIndex: i });
      }
    }
    return out;
  }, [activeItems, copies]);

  useEffect(() => {
    if (!open || !showQr || activeItems.length === 0) return;
    let cancelled = false;
    (async () => {
      const next: Record<string, string> = {};
      for (const item of activeItems) {
        try {
          next[item.id] = await renderQrCodeDataUrl(buildReminderQrText(shop, target, item));
        } catch {
          // Ignore QR generation errors
        }
      }
      if (!cancelled) setQrMap(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [open, showQr, activeItems, shop, target]);

  if (!open) return null;

  const spec = STICKER_FORMATS[format];

  const toggleRecordSelection = (id: string) => {
    setUseCustom(false);
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handlePrint = () => {
    if (expandedStickers.length === 0) return;
    window.print();
  };

  const handleDownloadPdf = async () => {
    if (expandedStickers.length === 0) return;
    setExportingPdf(true);
    try {
      const isThermal = spec.isThermal;
      const doc = new jsPDF({
        orientation: isThermal ? 'landscape' : 'portrait',
        unit: 'mm',
        format: isThermal ? [spec.widthMm, spec.heightMm] : 'a4',
      });

      const pageW = isThermal ? spec.widthMm : 210;
      const pageH = isThermal ? spec.heightMm : 297;
      const gapX = isThermal ? 0 : 4;
      const gapY = isThermal ? 0 : 3;
      const gridW = spec.cols * spec.widthMm + (spec.cols - 1) * gapX;
      const gridH = spec.rows * spec.heightMm + (spec.rows - 1) * gapY;
      const startX = isThermal ? 0 : Math.max(4, (pageW - gridW) / 2);
      const startY = isThermal ? 0 : Math.max(6, (pageH - gridH) / 2);
      const perPage = spec.cols * spec.rows;

      for (let i = 0; i < expandedStickers.length; i++) {
        if (i > 0 && i % perPage === 0) {
          doc.addPage(isThermal ? [spec.widthMm, spec.heightMm] : 'a4', isThermal ? 'landscape' : 'portrait');
        }
        const slot = i % perPage;
        const col = slot % spec.cols;
        const row = Math.floor(slot / spec.cols);
        const x = startX + col * (spec.widthMm + gapX);
        const y = startY + row * (spec.heightMm + gapY);
        const item = expandedStickers[i];
        const compact = spec.widthMm <= 52;
        const pad = compact ? 2 : 3;
        const qrSize = showQr ? (compact ? 11 : spec.widthMm >= 75 ? 17 : 13) : 0;
        const textMaxW = spec.widthMm - pad * 2 - (qrSize > 0 ? qrSize + 2 : 0);

        // Border
        doc.setDrawColor(14, 116, 144);
        doc.setLineWidth(0.25);
        doc.roundedRect(x + 0.5, y + 0.5, spec.widthMm - 1, spec.heightMm - 1, 1.5, 1.5);

        // Top header bar
        const hdrH = compact ? 4.8 : 6;
        doc.setFillColor(2, 132, 199);
        doc.roundedRect(x + 0.5, y + 0.5, spec.widthMm - 1, hdrH, 1.5, 1.5, 'F');
        doc.rect(x + 0.5, y + hdrH - 1.2, spec.widthMm - 1, 1.7, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(compact ? 5.6 : 6.8);
        const hdrLabel =
          item.recordType === 'deworming'
            ? 'DEWORMING REMINDER'
            : 'VACCINATION REMINDER';
        doc.text(hdrLabel, x + pad + 0.5, y + (compact ? 3.9 : 4.7));

        let cursorY = y + hdrH + (compact ? 3.8 : 4.8);

        // Pet Name
        doc.setTextColor(15, 23, 42);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(compact ? 7.8 : spec.widthMm >= 75 ? 10 : 8.6);
        doc.text(
          truncatePdfText(`${target.animalName} (${target.species})`, compact ? 22 : 30),
          x + pad,
          cursorY
        );
        cursorY += compact ? 3.5 : 4.3;

        // Vaccine Name
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(compact ? 6.6 : spec.widthMm >= 75 ? 8.5 : 7.4);
        doc.setTextColor(3, 105, 161);
        doc.text(
          truncatePdfText(item.vaccineName, compact ? 24 : 34),
          x + pad,
          cursorY,
          { maxWidth: textMaxW }
        );
        cursorY += compact ? 3.8 : 4.8;

        // Next Due Date pill box
        doc.setFillColor(240, 249, 255);
        doc.setDrawColor(125, 211, 252);
        doc.setLineWidth(0.2);
        const dueBoxH = compact ? 4.4 : 5.4;
        doc.roundedRect(x + pad, cursorY - (compact ? 3 : 3.6), textMaxW, dueBoxH, 0.8, 0.8, 'FD');
        doc.setTextColor(12, 74, 110);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(compact ? 6.8 : spec.widthMm >= 75 ? 8.4 : 7.4);
        doc.text(
          `DUE: ${item.nextDueDate || 'TBD'}`,
          x + pad + 1.2,
          cursorY + (compact ? 0.3 : 0.5)
        );
        cursorY += compact ? 4.2 : 5.1;

        if (item.givenDate && !compact) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(5.8);
          doc.setTextColor(71, 85, 105);
          doc.text(`Given: ${item.givenDate}`, x + pad, cursorY);
          cursorY += 3.2;
        }

        if (showOwner) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(compact ? 5.6 : 6.4);
          doc.setTextColor(51, 65, 85);
          const ownerLine = [target.ownerName, target.ownerMobile].filter(Boolean).join(' · ');
          doc.text(truncatePdfText(ownerLine, compact ? 26 : 36), x + pad, cursorY, {
            maxWidth: textMaxW,
          });
          cursorY += compact ? 2.8 : 3.4;
        }

        if (showClinic && shop) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(compact ? 5.1 : 5.9);
          doc.setTextColor(71, 85, 105);
          const clinicLine = [shop.shopName, shop.mobile].filter(Boolean).join(' · ');
          doc.text(
            truncatePdfText(clinicLine, compact ? 28 : 40),
            x + pad,
            y + spec.heightMm - (compact ? 1.8 : 2.3),
            { maxWidth: spec.widthMm - pad * 2 }
          );
        }

        if (showQr && qrMap[item.id]) {
          const qrX = x + spec.widthMm - pad - qrSize;
          const qrY = y + hdrH + (compact ? 2.2 : 2.8);
          doc.addImage(qrMap[item.id], 'PNG', qrX, qrY, qrSize, qrSize);
        }
      }

      const safePet =
        target.animalName.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'pet';
      doc.save(`${safePet}_vaccination_stickers_${format}.pdf`);
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-slate-900/65 flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={isTe ? 'వ్యాక్సినేషన్ రిమైండర్ స్టికర్లు' : 'Vaccination reminder stickers'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl shadow-2xl overflow-hidden my-auto flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-sky-50/70 flex items-center justify-between gap-3 shrink-0 no-print">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
              <Tag className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-base font-bold text-slate-900 truncate">
                {isTe
                  ? 'వ్యాక్సినేషన్ రిమైండర్ స్టికర్లు'
                  : 'Vaccination Reminder Stickers'}
              </h3>
              <p className="text-xs text-slate-600 truncate">
                {target.animalName} · {target.species} · {target.ownerName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isTe ? 'మూసివేయండి' : 'Close sticker modal'}
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-white rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Settings Column */}
          <div className="lg:col-span-5 space-y-4 no-print">
            {/* Format Picker */}
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                {isTe ? 'స్టికర్ సైజ్' : 'Adhesive Sticker Size'}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {(Object.values(STICKER_FORMATS) as StickerFormatSpec[]).map((opt) => {
                  const active = format === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setFormat(opt.id)}
                      className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-sky-50 border-sky-500 text-sky-900'
                          : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <p className="text-xs font-bold leading-snug">
                        {isTe ? opt.labelTe : opt.label}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5 leading-tight">
                        {opt.sublabel}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Record Selector */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  {isTe ? 'రికార్డులు ఎంచుకోండి' : 'Select Reminders'}
                </p>
                <button
                  type="button"
                  onClick={() => setUseCustom((prev) => !prev)}
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded border cursor-pointer ${
                    useCustom
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-white text-sky-700 border-sky-200 hover:bg-sky-50'
                  }`}
                >
                  {useCustom
                    ? isTe
                      ? 'కస్టమ్ ఆన్‌లో ఉంది'
                      : 'Custom Active'
                    : isTe
                      ? '+ కస్టమ్ అపాయింట్‌మెంట్'
                      : '+ Custom Reminder'}
                </button>
              </div>

              {useCustom ? (
                <div className="space-y-2.5 p-3 rounded-xl bg-sky-50/50 border border-sky-200">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      {isTe ? 'రకం' : 'Type'}
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCustomType('vaccination')}
                        className={`py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                          customType === 'vaccination'
                            ? 'bg-sky-600 text-white border-sky-600'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        {isTe ? 'వ్యాక్సిన్' : 'Vaccination'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCustomType('deworming')}
                        className={`py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                          customType === 'deworming'
                            ? 'bg-teal-600 text-white border-teal-600'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        {isTe ? 'డీవార్మింగ్' : 'Deworming'}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      {isTe ? 'వ్యాక్సిన్ / మందు పేరు' : 'Vaccine / Medication'}
                    </label>
                    <input
                      type="text"
                      value={customVaccine}
                      onChange={(e) => setCustomVaccine(e.target.value)}
                      maxLength={80}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      {isTe ? 'తదుపరి తేదీ' : 'Next Due Date'}
                    </label>
                    <input
                      type="date"
                      value={customDueDate}
                      onChange={(e) => setCustomDueDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      {isTe ? 'చిన్న గమనిక' : 'Short Note'}
                    </label>
                    <input
                      type="text"
                      value={customNote}
                      onChange={(e) => setCustomNote(e.target.value)}
                      maxLength={60}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500"
                    />
                  </div>
                </div>
              ) : (
                <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white">
                  {vaccinations.length === 0 ? (
                    <p className="p-3 text-xs text-slate-500 text-center">
                      {isTe
                        ? 'వ్యాక్సినేషన్ రికార్డులు లేవు. కస్టమ్ రిమైండర్ ఉపయోగించండి.'
                        : 'No saved vaccination records yet. Use Custom Reminder above.'}
                    </p>
                  ) : (
                    vaccinations.map((v) => {
                      const checked = selectedIds.includes(v.id);
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => toggleRecordSelection(v.id)}
                          className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs transition-colors cursor-pointer ${
                            checked ? 'bg-sky-50' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">{v.vaccineName}</p>
                            <p className="text-[11px] font-mono-num text-slate-500">
                              {v.nextDueDate
                                ? `${isTe ? 'తదుపరి' : 'Due'}: ${v.nextDueDate}`
                                : `${isTe ? 'ఇచ్చినది' : 'Given'}: ${v.administeredDate || '—'}`}
                            </p>
                          </div>
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                              checked
                                ? 'bg-sky-600 border-sky-600 text-white'
                                : 'bg-white border-slate-300'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* Copies & Options */}
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-slate-700">
                  {isTe ? 'ఒక్కో స్టికర్ కాపీలు' : 'Copies per reminder'}
                </span>
                <div className="inline-flex items-center gap-1 border border-slate-200 rounded-lg bg-white p-0.5">
                  <button
                    type="button"
                    onClick={() => setCopies((c) => Math.max(1, c - 1))}
                    className="p-1 text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                    aria-label="Decrease copies"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-8 text-center text-xs font-mono-num font-bold text-slate-900">
                    {copies}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCopies((c) => Math.min(24, c + 1))}
                    className="p-1 text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                    aria-label="Increase copies"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showClinic}
                    onChange={(e) => setShowClinic(e.target.checked)}
                    className="accent-sky-600"
                  />
                  {isTe ? 'క్లినిక్ పేరు' : 'Clinic info'}
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showOwner}
                    onChange={(e) => setShowOwner(e.target.checked)}
                    className="accent-sky-600"
                  />
                  {isTe ? 'యజమాని & ఫోన్' : 'Owner & phone'}
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showQr}
                    onChange={(e) => setShowQr(e.target.checked)}
                    className="accent-sky-600"
                  />
                  <QrCode className="w-3.5 h-3.5 text-sky-600" />
                  QR
                </label>
              </div>
            </div>
          </div>

          {/* Right Live Preview & Printable Surface */}
          <div className="lg:col-span-7 flex flex-col gap-3 min-w-0">
            <div className="flex items-center justify-between gap-2 no-print">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                {isTe ? 'ప్రివ్యూ' : 'Live Sticker Preview'} · {expandedStickers.length}{' '}
                {expandedStickers.length === 1
                  ? isTe
                    ? 'స్టికర్'
                    : 'sticker'
                  : isTe
                    ? 'స్టికర్లు'
                    : 'stickers'}
              </p>
              <span className="text-[11px] text-slate-500 font-mono-num">
                {spec.widthMm} × {spec.heightMm} mm
              </span>
            </div>

            <div className="flex-1 bg-slate-100/80 border border-dashed border-slate-300 rounded-xl p-4 overflow-auto">
              {expandedStickers.length === 0 ? (
                <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-center text-xs text-slate-500 gap-2">
                  <Tag className="w-6 h-6 text-slate-400" />
                  <p>
                    {isTe
                      ? 'స్టికర్ ప్రింట్ చేయడానికి కనీసం ఒక రికార్డు ఎంచుకోండి.'
                      : 'Select at least one vaccination record or switch to Custom Reminder.'}
                  </p>
                </div>
              ) : (
                <div
                  id="printable-vaccination-stickers"
                  className={
                    spec.isThermal
                      ? 'flex flex-col items-center gap-3 print:gap-0'
                      : spec.cols === 2
                        ? 'grid grid-cols-1 sm:grid-cols-2 gap-3 print:grid-cols-2 print:gap-2'
                        : 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5 print:grid-cols-3 print:gap-2'
                  }
                >
                  {expandedStickers.map((item) => {
                    const isCompact = spec.widthMm <= 52;
                    const isLarge = spec.widthMm >= 75;
                    const isDeworm = item.recordType === 'deworming';
                    return (
                      <div
                        key={`${item.id}_${item.copyIndex}`}
                        className="vac-sticker-card bg-white border border-sky-700 rounded-md overflow-hidden flex flex-col justify-between shadow-xs print:shadow-none"
                        style={{
                          width: spec.isThermal ? `${spec.widthMm}mm` : '100%',
                          minHeight: `${spec.heightMm}mm`,
                        }}
                      >
                        {/* Accent header */}
                        <div
                          className={`px-2 py-0.5 text-white flex items-center justify-between gap-1 ${
                            isDeworm ? 'bg-teal-700' : 'bg-sky-600'
                          }`}
                        >
                          <span className="text-[9px] font-bold uppercase tracking-wider truncate">
                            {isDeworm
                              ? isTe
                                ? 'డీవార్మింగ్ రిమైండర్'
                                : 'Deworming Reminder'
                              : isTe
                                ? 'వ్యాక్సినేషన్ రిమైండర్'
                                : 'Vaccination Reminder'}
                          </span>
                          <span className="text-[8px] font-mono-num opacity-90 shrink-0">
                            {target.patientCode || ''}
                          </span>
                        </div>

                        {/* Sticker content */}
                        <div
                          className={`flex-1 flex items-center justify-between gap-2 ${
                            isCompact ? 'px-2 py-1' : 'px-2.5 py-1.5'
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <p
                              className={`font-bold text-slate-900 leading-tight truncate ${
                                isLarge ? 'text-xs' : 'text-[11px]'
                              }`}
                            >
                              {target.animalName}{' '}
                              <span className="font-medium text-slate-600">
                                ({target.species})
                              </span>
                            </p>
                            <p
                              className={`font-semibold leading-tight truncate ${
                                isDeworm ? 'text-teal-800' : 'text-sky-800'
                              } ${isLarge ? 'text-[11px]' : 'text-[10px]'}`}
                            >
                              {item.vaccineName}
                            </p>
                            <div
                              className={`inline-block rounded px-1.5 py-0.5 border font-mono-num font-bold leading-none ${
                                isDeworm
                                  ? 'bg-teal-50 border-teal-300 text-teal-900'
                                  : 'bg-sky-50 border-sky-300 text-sky-900'
                              } ${isLarge ? 'text-[11px]' : 'text-[9.5px]'}`}
                            >
                              {isTe ? 'తేదీ' : 'DUE'}: {item.nextDueDate || 'TBD'}
                            </div>
                            {item.givenDate && !isCompact && (
                              <p className="text-[8.5px] font-mono-num text-slate-500 leading-tight">
                                {isTe ? 'ఇచ్చినది' : 'Given'}: {item.givenDate}
                              </p>
                            )}
                            {item.note && isLarge && (
                              <p className="text-[8.5px] text-slate-600 truncate leading-tight">
                                {item.note}
                              </p>
                            )}
                            {showOwner && (
                              <p className="text-[8.5px] text-slate-700 truncate leading-tight">
                                {target.ownerName}
                                {target.ownerMobile ? ` · ${target.ownerMobile}` : ''}
                              </p>
                            )}
                          </div>

                          {showQr && qrMap[item.id] && (
                            <img
                              src={qrMap[item.id]}
                              alt="Reminder QR"
                              className={`shrink-0 border border-slate-200 rounded-sm bg-white p-0.5 ${
                                isCompact
                                  ? 'w-11 h-11'
                                  : isLarge
                                    ? 'w-16 h-16'
                                    : 'w-12 h-12'
                              }`}
                            />
                          )}
                        </div>

                        {/* Clinic footer */}
                        {showClinic && shop && (
                          <div className="px-2 py-0.5 bg-slate-50 border-t border-slate-200 text-[8px] font-semibold text-slate-700 truncate">
                            {shop.shopName}
                            {shop.mobile ? ` · ${shop.mobile}` : ''}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 shrink-0 no-print">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl cursor-pointer"
          >
            {isTe ? 'మూసివేయి' : 'Cancel'}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={expandedStickers.length === 0 || exportingPdf}
              onClick={() => void handleDownloadPdf()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 disabled:opacity-50 rounded-xl cursor-pointer transition-colors"
            >
              {exportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              {isTe ? 'PDF డౌన్‌లోడ్' : 'Download PDF'}
            </button>
            <button
              type="button"
              disabled={expandedStickers.length === 0}
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-50 rounded-xl cursor-pointer transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              {isTe ? 'స్టికర్లు ప్రింట్' : 'Print Stickers'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
