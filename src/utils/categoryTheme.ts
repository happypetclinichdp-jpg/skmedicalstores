import { AppTab, ProductCategory } from '../types';

export interface CategoryColorStyle {
  text: string;
  softBg: string;
  border: string;
  activeBtn: string;
  inactiveBtn: string;
}

/**
 * Distinct, high-contrast category colors built for legibility on light surfaces.
 */
export const CATEGORY_COLOR_MAP: Record<ProductCategory, CategoryColorStyle> = {
  cattle_buffalo: {
    text: 'text-emerald-800',
    softBg: 'bg-emerald-50/80',
    border: 'border-emerald-200',
    activeBtn: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
    inactiveBtn: 'bg-white text-emerald-800 border-emerald-200/80 hover:bg-emerald-50/70',
  },
  sheep_goat: {
    text: 'text-amber-800',
    softBg: 'bg-amber-50/80',
    border: 'border-amber-200',
    activeBtn: 'bg-amber-600 text-white border-amber-600 shadow-xs',
    inactiveBtn: 'bg-white text-amber-800 border-amber-200/80 hover:bg-amber-50/70',
  },
  poultry: {
    text: 'text-orange-800',
    softBg: 'bg-orange-50/80',
    border: 'border-orange-200',
    activeBtn: 'bg-orange-600 text-white border-orange-600 shadow-xs',
    inactiveBtn: 'bg-white text-orange-800 border-orange-200/80 hover:bg-orange-50/70',
  },
  dog_cat: {
    text: 'text-teal-800',
    softBg: 'bg-teal-50/80',
    border: 'border-teal-200',
    activeBtn: 'bg-teal-600 text-white border-teal-600 shadow-xs',
    inactiveBtn: 'bg-white text-teal-800 border-teal-200/80 hover:bg-teal-50/70',
  },
  pet_accessories: {
    text: 'text-rose-800',
    softBg: 'bg-rose-50/80',
    border: 'border-rose-200',
    activeBtn: 'bg-rose-600 text-white border-rose-600 shadow-xs',
    inactiveBtn: 'bg-white text-rose-800 border-rose-200/80 hover:bg-rose-50/70',
  },
  dairy_equipment: {
    text: 'text-sky-800',
    softBg: 'bg-sky-50/80',
    border: 'border-sky-200',
    activeBtn: 'bg-sky-600 text-white border-sky-600 shadow-xs',
    inactiveBtn: 'bg-white text-sky-800 border-sky-200/80 hover:bg-sky-50/70',
  },
};

export interface ModuleThemeStyle {
  activeRow: string;
  idleRow: string;
  activeIconTile: string;
  idleIconTile: string;
  activeKbd: string;
  headerText: string;
  topBarGradient: string;
  mobileActive: string;
  mobileActiveBg: string;
  mobileActiveIconTile: string;
  mobileTopBar: string;
}

/**
 * Harmonious jewel-toned module color system:
 * Each clinic module gets a crisp, recognizable color identity while preserving
 * clean white surfaces, strong WCAG AA contrast, and effortless visual scanning.
 */
const DASHBOARD_THEME: ModuleThemeStyle = {
  activeRow: 'bg-sky-700 text-white font-semibold border-sky-700 shadow-sm',
  idleRow: 'text-slate-700 hover:bg-sky-50/80 hover:text-sky-900 border-transparent',
  activeIconTile: 'bg-white/20 text-white',
  idleIconTile: 'bg-sky-50 text-sky-700',
  activeKbd: 'bg-white/15 text-white border-white/25',
  headerText: 'text-sky-950',
  topBarGradient: 'from-sky-700 via-sky-600 to-sky-400',
  mobileActive: 'text-sky-800 font-semibold',
  mobileActiveBg: 'bg-sky-50',
  mobileActiveIconTile: 'bg-sky-700 text-white shadow-xs',
  mobileTopBar: 'bg-sky-700',
};

const BILLING_THEME: ModuleThemeStyle = {
  activeRow: 'bg-emerald-600 text-white font-semibold border-emerald-600 shadow-sm',
  idleRow: 'text-slate-700 hover:bg-emerald-50/70 hover:text-emerald-900 border-transparent',
  activeIconTile: 'bg-white/20 text-white',
  idleIconTile: 'bg-emerald-50 text-emerald-600',
  activeKbd: 'bg-white/15 text-white border-white/25',
  headerText: 'text-emerald-950',
  topBarGradient: 'from-emerald-600 via-emerald-500 to-teal-500',
  mobileActive: 'text-emerald-700 font-semibold',
  mobileActiveBg: 'bg-emerald-50',
  mobileActiveIconTile: 'bg-emerald-600 text-white shadow-xs',
  mobileTopBar: 'bg-emerald-600',
};

const VET_CLINIC_THEME: ModuleThemeStyle = {
  activeRow: 'bg-teal-600 text-white font-semibold border-teal-600 shadow-sm',
  idleRow: 'text-slate-700 hover:bg-teal-50/70 hover:text-teal-900 border-transparent',
  activeIconTile: 'bg-white/20 text-white',
  idleIconTile: 'bg-teal-50 text-teal-600',
  activeKbd: 'bg-white/15 text-white border-white/25',
  headerText: 'text-teal-950',
  topBarGradient: 'from-teal-600 via-teal-500 to-cyan-500',
  mobileActive: 'text-teal-700 font-semibold',
  mobileActiveBg: 'bg-teal-50',
  mobileActiveIconTile: 'bg-teal-600 text-white shadow-xs',
  mobileTopBar: 'bg-teal-600',
};

const GROOMING_THEME: ModuleThemeStyle = {
  activeRow: 'bg-rose-600 text-white font-semibold border-rose-600 shadow-sm',
  idleRow: 'text-slate-700 hover:bg-rose-50/70 hover:text-rose-900 border-transparent',
  activeIconTile: 'bg-white/20 text-white',
  idleIconTile: 'bg-rose-50 text-rose-600',
  activeKbd: 'bg-white/15 text-white border-white/25',
  headerText: 'text-rose-950',
  topBarGradient: 'from-rose-600 via-rose-500 to-pink-500',
  mobileActive: 'text-rose-700 font-semibold',
  mobileActiveBg: 'bg-rose-50',
  mobileActiveIconTile: 'bg-rose-600 text-white shadow-xs',
  mobileTopBar: 'bg-rose-600',
};

const PURCHASES_THEME: ModuleThemeStyle = {
  activeRow: 'bg-amber-600 text-white font-semibold border-amber-600 shadow-sm',
  idleRow: 'text-slate-700 hover:bg-amber-50/70 hover:text-amber-900 border-transparent',
  activeIconTile: 'bg-white/20 text-white',
  idleIconTile: 'bg-amber-50 text-amber-600',
  activeKbd: 'bg-white/15 text-white border-white/25',
  headerText: 'text-amber-950',
  topBarGradient: 'from-amber-600 via-amber-500 to-orange-500',
  mobileActive: 'text-amber-700 font-semibold',
  mobileActiveBg: 'bg-amber-50',
  mobileActiveIconTile: 'bg-amber-600 text-white shadow-xs',
  mobileTopBar: 'bg-amber-600',
};

const INVENTORY_THEME: ModuleThemeStyle = {
  activeRow: 'bg-sky-600 text-white font-semibold border-sky-600 shadow-sm',
  idleRow: 'text-slate-700 hover:bg-sky-50/80 hover:text-sky-900 border-transparent',
  activeIconTile: 'bg-white/20 text-white',
  idleIconTile: 'bg-sky-50 text-sky-700',
  activeKbd: 'bg-white/15 text-white border-white/25',
  headerText: 'text-sky-950',
  topBarGradient: 'from-sky-600 via-sky-500 to-sky-400',
  mobileActive: 'text-sky-700 font-semibold',
  mobileActiveBg: 'bg-sky-50',
  mobileActiveIconTile: 'bg-sky-600 text-white shadow-xs',
  mobileTopBar: 'bg-sky-600',
};

const ADMIN_THEME: ModuleThemeStyle = {
  activeRow: 'bg-violet-600 text-white font-semibold border-violet-600 shadow-sm',
  idleRow: 'text-slate-700 hover:bg-violet-50/70 hover:text-violet-900 border-transparent',
  activeIconTile: 'bg-white/20 text-white',
  idleIconTile: 'bg-violet-50 text-violet-600',
  activeKbd: 'bg-white/15 text-white border-white/25',
  headerText: 'text-violet-950',
  topBarGradient: 'from-violet-600 via-violet-500 to-purple-500',
  mobileActive: 'text-violet-700 font-semibold',
  mobileActiveBg: 'bg-violet-50',
  mobileActiveIconTile: 'bg-violet-600 text-white shadow-xs',
  mobileTopBar: 'bg-violet-600',
};

const PET_STORES_THEME: ModuleThemeStyle = {
  activeRow: 'bg-orange-600 text-white font-semibold border-orange-600 shadow-sm',
  idleRow: 'text-slate-700 hover:bg-orange-50/70 hover:text-orange-900 border-transparent',
  activeIconTile: 'bg-white/20 text-white',
  idleIconTile: 'bg-orange-50 text-orange-600',
  activeKbd: 'bg-white/15 text-white border-white/25',
  headerText: 'text-orange-950',
  topBarGradient: 'from-orange-600 via-orange-500 to-amber-500',
  mobileActive: 'text-orange-700 font-semibold',
  mobileActiveBg: 'bg-orange-50',
  mobileActiveIconTile: 'bg-orange-600 text-white shadow-xs',
  mobileTopBar: 'bg-orange-600',
};

const CUSTOMERS_THEME: ModuleThemeStyle = {
  activeRow: 'bg-cyan-600 text-white font-semibold border-cyan-600 shadow-sm',
  idleRow: 'text-slate-700 hover:bg-cyan-50/70 hover:text-cyan-900 border-transparent',
  activeIconTile: 'bg-white/20 text-white',
  idleIconTile: 'bg-cyan-50 text-cyan-700',
  activeKbd: 'bg-white/15 text-white border-white/25',
  headerText: 'text-cyan-950',
  topBarGradient: 'from-cyan-600 via-cyan-500 to-teal-500',
  mobileActive: 'text-cyan-700 font-semibold',
  mobileActiveBg: 'bg-cyan-50',
  mobileActiveIconTile: 'bg-cyan-600 text-white shadow-xs',
  mobileTopBar: 'bg-cyan-600',
};

export const MODULE_THEME_MAP: Record<AppTab, ModuleThemeStyle> = {
  dashboard: DASHBOARD_THEME,
  billing: BILLING_THEME,
  vet_consultant: VET_CLINIC_THEME,
  grooming: GROOMING_THEME,
  pet_stores: PET_STORES_THEME,
  purchases: PURCHASES_THEME,
  inventory: INVENTORY_THEME,
  customers: CUSTOMERS_THEME,
  admin: ADMIN_THEME,
  backup: BILLING_THEME,
  ai_studio: DASHBOARD_THEME,
};

export function getPaymentModeTextClass(mode: string): string {
  switch (mode) {
    case 'Cash':
      return 'text-emerald-700 font-semibold';
    case 'UPI':
      return 'text-sky-700 font-semibold';
    case 'Credit':
      return 'text-rose-700 font-semibold';
    case 'Split':
      return 'text-amber-700 font-semibold';
    default:
      return 'text-slate-700 font-medium';
  }
}

export function getAnimalCategoryTextClass(animalCategory: string): string {
  const lower = animalCategory.toLowerCase();
  if (lower.includes('cattle') || lower.includes('buffalo')) return 'text-emerald-700 font-medium';
  if (lower.includes('sheep') || lower.includes('goat')) return 'text-amber-700 font-medium';
  if (lower.includes('poultry')) return 'text-orange-700 font-medium';
  if (lower.includes('dog') || lower.includes('cat') || lower.includes('pet')) return 'text-teal-700 font-medium';
  if (lower.includes('dairy')) return 'text-sky-700 font-medium';
  return 'text-slate-700';
}
