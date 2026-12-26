import React from 'react';
import { ChevronDown, Languages } from 'lucide-react';
import { Language } from '../types';
import { getLanguageOption, INDIAN_LANGUAGES, t } from '../i18n/translations';

interface LanguageSelectorMenuProps {
  lang: Language;
  onChange: (next: Language) => void;
}

/**
 * Compact header language button backed by a native scrollable <select>
 * so mobile and desktop users can simply scroll and select any Indian language.
 */
export function LanguageSelectorMenu({ lang, onChange }: LanguageSelectorMenuProps) {
  const current = getLanguageOption(lang);

  return (
    <div className="relative inline-flex items-center shrink-0">
      <div
        aria-hidden="true"
        className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 text-xs font-semibold text-indigo-700 bg-indigo-50/70 border border-indigo-200/80 rounded-xl transition-colors whitespace-nowrap pointer-events-none"
      >
        <Languages className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
        <span>{current.nativeName}</span>
        <ChevronDown className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
      </div>

      <select
        aria-label={t(lang, 'selectLanguage')}
        value={lang}
        onChange={(e) => onChange(e.target.value as Language)}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
      >
        {INDIAN_LANGUAGES.map((option) => (
          <option key={option.code} value={option.code}>
            {option.code === 'en'
              ? 'English'
              : `${option.nativeName} (${option.englishName})`}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * Simple scrollable select control for the mobile Quick Menu sheet.
 */
export function InlineIndianLanguagePicker({
  lang,
  onSelect,
}: {
  lang: Language;
  onSelect: (next: Language) => void;
}) {
  return (
    <div className="relative flex items-center">
      <Languages className="w-3.5 h-3.5 text-indigo-600 pointer-events-none absolute left-3" />
      <select
        aria-label={t(lang, 'selectLanguage')}
        value={lang}
        onChange={(e) => onSelect(e.target.value as Language)}
        className="appearance-none w-full py-2.5 pl-8 pr-7 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
      >
        {INDIAN_LANGUAGES.map((option) => (
          <option key={option.code} value={option.code}>
            {option.code === 'en'
              ? 'English'
              : `${option.nativeName} (${option.englishName})`}
          </option>
        ))}
      </select>
      <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5" />
    </div>
  );
}
