import { AppTab, Employee, EmployeePermissions, Language, StaffType, UserRole } from '../types';

export interface StaffRoleDefinition {
  id: StaffType;
  systemRole: UserRole;
  label: string;
  shortLabel: string;
  teLabel: string;
  description: string;
  defaultTab: AppTab;
  defaultPermissions: Required<EmployeePermissions>;
  textClass: string;
  avatarClass: string;
  activeBtnClass: string;
  idleBtnClass: string;
}

export const STAFF_ROLE_DEFINITIONS: Record<StaffType, StaffRoleDefinition> = {
  admin: {
    id: 'admin',
    systemRole: 'admin',
    label: 'Admin',
    shortLabel: 'Admin',
    teLabel: 'అడ్మిన్',
    description: 'Full clinic, pharmacy, purchases, P&L & staff control',
    defaultTab: 'dashboard',
    defaultPermissions: {
      canCreateSales: true,
      canViewStock: true,
      canEditCustomers: true,
      canViewOwnSalesReports: true,
      canProcessReturns: true,
      canAccessVetClinic: true,
      canAccessGrooming: true,
      canAccessAiStudio: true,
    },
    textClass: 'text-sky-700',
    avatarClass: 'bg-sky-100 text-sky-700',
    activeBtnClass: 'bg-sky-600 text-white border-sky-600',
    idleBtnClass: 'bg-sky-50/70 text-sky-900 border-sky-200 hover:bg-sky-100/70',
  },
  billing: {
    id: 'billing',
    systemRole: 'employee',
    label: 'Billing Staff',
    shortLabel: 'Billing',
    teLabel: 'బిల్లింగ్ సిబ్బంది',
    description: 'POS sales invoices, stock lookup & customer billing',
    defaultTab: 'billing',
    defaultPermissions: {
      canCreateSales: true,
      canViewStock: true,
      canEditCustomers: true,
      canViewOwnSalesReports: true,
      canProcessReturns: false,
      canAccessVetClinic: false,
      canAccessGrooming: false,
      canAccessAiStudio: false,
    },
    textClass: 'text-emerald-700',
    avatarClass: 'bg-emerald-100 text-emerald-800',
    activeBtnClass: 'bg-emerald-600 text-white border-emerald-600',
    idleBtnClass: 'bg-emerald-50/70 text-emerald-900 border-emerald-200 hover:bg-emerald-100/70',
  },
  vet_doctor: {
    id: 'vet_doctor',
    systemRole: 'employee',
    label: 'Vet (Doctor)',
    shortLabel: 'Vet Doctor',
    teLabel: 'వెట్ (డాక్టర్)',
    description: 'OPD consultations, prescriptions, vaccines, labs & IPD',
    defaultTab: 'vet_consultant',
    defaultPermissions: {
      canCreateSales: false,
      canViewStock: true,
      canEditCustomers: true,
      canViewOwnSalesReports: false,
      canProcessReturns: false,
      canAccessVetClinic: true,
      canAccessGrooming: false,
      canAccessAiStudio: true,
    },
    textClass: 'text-pink-700',
    avatarClass: 'bg-pink-100 text-pink-800',
    activeBtnClass: 'bg-pink-600 text-white border-pink-600',
    idleBtnClass: 'bg-pink-50/70 text-pink-900 border-pink-200 hover:bg-pink-100/70',
  },
  groomer: {
    id: 'groomer',
    systemRole: 'employee',
    label: 'Groomer',
    shortLabel: 'Groomer',
    teLabel: 'గ్రూమర్',
    description: 'Grooming bookings, bath/spa packages & queue',
    defaultTab: 'grooming',
    defaultPermissions: {
      canCreateSales: false,
      canViewStock: false,
      canEditCustomers: true,
      canViewOwnSalesReports: false,
      canProcessReturns: false,
      canAccessVetClinic: false,
      canAccessGrooming: true,
      canAccessAiStudio: false,
    },
    textClass: 'text-amber-700',
    avatarClass: 'bg-amber-100 text-amber-800',
    activeBtnClass: 'bg-amber-600 text-white border-amber-600',
    idleBtnClass: 'bg-amber-50/70 text-amber-900 border-amber-200 hover:bg-amber-100/70',
  },
};

export const STAFF_TYPE_ORDER: StaffType[] = ['billing', 'vet_doctor', 'groomer', 'admin'];

export function resolveStaffType(
  role?: UserRole,
  staffType?: StaffType
): StaffType {
  if (staffType && staffType in STAFF_ROLE_DEFINITIONS) {
    if (role === 'admin') return 'admin';
    return staffType;
  }
  return role === 'admin' ? 'admin' : 'billing';
}

export function getStaffRoleLabel(staffType: StaffType, lang: Language = 'en'): string {
  const def = STAFF_ROLE_DEFINITIONS[staffType] || STAFF_ROLE_DEFINITIONS.billing;
  return lang === 'te' ? def.teLabel : def.label;
}

export function getDefaultPermissionsForStaffType(
  staffType: StaffType
): Required<EmployeePermissions> {
  return { ...STAFF_ROLE_DEFINITIONS[staffType].defaultPermissions };
}

export function normalizeEmployeePermissions(
  perms: Partial<EmployeePermissions> | undefined,
  role: UserRole,
  staffType?: StaffType
): Required<EmployeePermissions> {
  const resolvedType = resolveStaffType(role, staffType);
  if (role === 'admin' || resolvedType === 'admin') {
    return { ...STAFF_ROLE_DEFINITIONS.admin.defaultPermissions };
  }
  const base = STAFF_ROLE_DEFINITIONS[resolvedType].defaultPermissions;
  return {
    canCreateSales:
      typeof perms?.canCreateSales === 'boolean' ? perms.canCreateSales : base.canCreateSales,
    canViewStock:
      typeof perms?.canViewStock === 'boolean' ? perms.canViewStock : base.canViewStock,
    canEditCustomers:
      typeof perms?.canEditCustomers === 'boolean' ? perms.canEditCustomers : base.canEditCustomers,
    canViewOwnSalesReports:
      typeof perms?.canViewOwnSalesReports === 'boolean'
        ? perms.canViewOwnSalesReports
        : base.canViewOwnSalesReports,
    canProcessReturns:
      typeof perms?.canProcessReturns === 'boolean'
        ? perms.canProcessReturns
        : base.canProcessReturns,
    canAccessVetClinic:
      typeof perms?.canAccessVetClinic === 'boolean'
        ? perms.canAccessVetClinic
        : base.canAccessVetClinic,
    canAccessGrooming:
      typeof perms?.canAccessGrooming === 'boolean'
        ? perms.canAccessGrooming
        : base.canAccessGrooming,
    canAccessAiStudio:
      typeof perms?.canAccessAiStudio === 'boolean'
        ? perms.canAccessAiStudio
        : base.canAccessAiStudio,
  };
}

export function summarizeEmployeePermissions(emp: Pick<Employee, 'role' | 'staffType' | 'permissions'>): string {
  const staffType = resolveStaffType(emp.role, emp.staffType);
  if (emp.role === 'admin' || staffType === 'admin') {
    return 'Full Application Access';
  }
  const p = normalizeEmployeePermissions(emp.permissions, emp.role, staffType);
  const labels: string[] = [];
  if (p.canCreateSales) labels.push('Sales Billing');
  if (p.canAccessVetClinic) labels.push('Vet Clinic');
  if (p.canAccessGrooming) labels.push('Grooming');
  if (p.canViewStock) labels.push('Stock');
  if (p.canEditCustomers) labels.push('Customers');
  if (p.canViewOwnSalesReports) labels.push('Sales Reports');
  if (p.canProcessReturns) labels.push('Returns');
  return labels.length > 0 ? labels.join(' · ') : 'Dashboard Only';
}

export function getDefaultLandingTab(
  role: UserRole,
  staffType: StaffType,
  permissions: Required<EmployeePermissions>
): AppTab {
  if (role === 'admin' || staffType === 'admin') return 'dashboard';
  if (staffType === 'vet_doctor' && permissions.canAccessVetClinic) return 'vet_consultant';
  if (staffType === 'groomer' && permissions.canAccessGrooming) return 'grooming';
  if (staffType === 'billing' && permissions.canCreateSales) return 'billing';
  if (permissions.canAccessVetClinic) return 'vet_consultant';
  if (permissions.canAccessGrooming) return 'grooming';
  if (permissions.canCreateSales) return 'billing';
  return 'dashboard';
}
