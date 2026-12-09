import { EmployeeDepartment, PermissionInfo, Role } from '../../core/api/api.models';
import { addDays } from '../../core/time/business-time';

// ---------- Permissions ----------
const AREA: Record<string, { label: string; icon: string }> = {
  order: { label: 'Orders', icon: 'mi mi-shopping_cart' },
  kitchen: { label: 'Kitchen', icon: 'mi mi-bolt' },
  bill: { label: 'Bills', icon: 'mi mi-receipt_long' },
  payment: { label: 'Payments', icon: 'mi mi-account_balance_wallet' },
  servicecharge: { label: 'Bills', icon: 'mi mi-receipt_long' },
  offers: { label: 'Bills', icon: 'mi mi-receipt_long' },
  offline: { label: 'Bills', icon: 'mi mi-receipt_long' },
  floor: { label: 'Floor & tables', icon: 'mi mi-grid_view' },
  table: { label: 'Floor & tables', icon: 'mi mi-grid_view' },
  session: { label: 'Floor & tables', icon: 'mi mi-grid_view' },
  reservation: { label: 'Guests', icon: 'mi mi-group' },
  customer: { label: 'Guests', icon: 'mi mi-group' },
  feedback: { label: 'Guests', icon: 'mi mi-group' },
  menu: { label: 'Menu & recipes', icon: 'mi mi-menu_book' },
  recipe: { label: 'Menu & recipes', icon: 'mi mi-menu_book' },
  ingredient: { label: 'Stock & purchasing', icon: 'mi mi-inventory_2' },
  stock: { label: 'Stock & purchasing', icon: 'mi mi-inventory_2' },
  waste: { label: 'Stock & purchasing', icon: 'mi mi-inventory_2' },
  purchasing: { label: 'Stock & purchasing', icon: 'mi mi-inventory_2' },
  cash: { label: 'Money & reports', icon: 'mi mi-show_chart' },
  expense: { label: 'Money & reports', icon: 'mi mi-show_chart' },
  report: { label: 'Money & reports', icon: 'mi mi-show_chart' },
  employee: { label: 'Administration', icon: 'mi mi-shield' },
  role: { label: 'Administration', icon: 'mi mi-shield' },
  audit: { label: 'Administration', icon: 'mi mi-shield' },
  settings: { label: 'Administration', icon: 'mi mi-shield' },
  outlet: { label: 'Administration', icon: 'mi mi-shield' },
  compliance: { label: 'Administration', icon: 'mi mi-shield' },
  alerts: { label: 'Administration', icon: 'mi mi-shield' },
  attendance: { label: 'Staff & payroll', icon: 'mi mi-badge' },
  payroll: { label: 'Staff & payroll', icon: 'mi mi-badge' },
  salary: { label: 'Staff & payroll', icon: 'mi mi-badge' },
  cleaning: { label: 'Cleanliness', icon: 'mi mi-cleaning_services' },
};

/** Permissions a role screen can never grant (the API refuses them). */
export const RESERVED_PERMISSIONS = ['role.manage', 'salary.manage', 'payroll.approve'];

/** Permissions that let someone hand out money, change prices or see everything: flagged in the UI. */
export const SENSITIVE_PERMISSIONS = new Set([
  'bill.discount_any', 'bill.void', 'payment.refund', 'order.cancel_any', 'employee.manage', 'settings.manage', 'outlet.manage', 'stock.adjust', 'expense.void', 'cash.close',
  'payroll.view', 'payroll.manage',
]);

export interface PermissionGroup {
  label: string;
  icon: string;
  items: PermissionInfo[];
}

/** Groups permissions by area (order.*, bill.*, …) in a stable order. Unknown prefixes go to "Other". */
export function groupPermissions(all: PermissionInfo[]): PermissionGroup[] {
  const order = [...new Set(Object.values(AREA).map((a) => a.label)), 'Other'];
  const groups = new Map<string, PermissionGroup>();
  for (const p of [...all].sort((a, b) => a.code.localeCompare(b.code))) {
    const area = AREA[p.code.split('.')[0]] ?? { label: 'Other', icon: 'mi mi-more_horiz' };
    const g = groups.get(area.label) ?? { label: area.label, icon: area.icon, items: [] };
    g.items.push(p);
    groups.set(area.label, g);
  }
  return order.filter((l) => groups.has(l)).map((l) => groups.get(l)!);
}

/** "bill.discount_any" → "Discount any". */
export function permissionLabel(code: string): string {
  const rest = code.split('.').slice(1).join(' ').replace(/_/g, ' ');
  const text = rest || code;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function isSuperAdmin(roleName: string | null | undefined): boolean {
  return (roleName ?? '').toLowerCase() === 'superadmin';
}

/** The Admin works under the SuperAdmin. */
export function isAdmin(roleName: string | null | undefined): boolean {
  return (roleName ?? '').toLowerCase() === 'admin';
}

/** Roles only a SuperAdmin may assign, and whose accounts only a SuperAdmin may edit (API rule). */
export function isSuperAdminOnlyRole(roleName: string | null | undefined): boolean {
  return isSuperAdmin(roleName) || isAdmin(roleName);
}

// ---------- Departments ----------
export interface DepartmentInfo {
  value: EmployeeDepartment;
  label: string;
  icon: string;
  /** Common job titles, offered as suggestions; any title can be typed. */
  titles: string[];
}

/** Where staff work. Separate from the role, which only controls what they may open in the system. */
export const DEPARTMENTS: readonly DepartmentInfo[] = [
  { value: 'Management', label: 'Management', icon: 'mi mi-manage_accounts', titles: ['Owner', 'General manager', 'Outlet manager', 'Accountant', 'Supervisor'] },
  { value: 'FrontOfHouse', label: 'Front of house', icon: 'mi mi-room_service', titles: ['Waiter', 'Senior waiter', 'Host', 'Cashier', 'Runner'] },
  { value: 'Kitchen', label: 'Kitchen', icon: 'mi mi-restaurant', titles: ['Head chef', 'Chef', 'Tandoor cook', 'Biryani cook', 'Kitchen helper', 'Dishwasher'] },
  { value: 'Bar', label: 'Bar', icon: 'mi mi-local_bar', titles: ['Juice maker', 'Tea maker', 'Barista'] },
  { value: 'Cleaning', label: 'Cleaning', icon: 'mi mi-cleaning_services', titles: ['Cleaner', 'Cleaning supervisor'] },
  { value: 'Store', label: 'Store', icon: 'mi mi-inventory_2', titles: ['Storekeeper', 'Purchaser'] },
  { value: 'Delivery', label: 'Delivery', icon: 'mi mi-delivery_dining', titles: ['Delivery rider', 'Driver'] },
  { value: 'Security', label: 'Security', icon: 'mi mi-shield', titles: ['Security guard', 'Gatekeeper'] },
];

export function departmentInfo(d: EmployeeDepartment | null | undefined): DepartmentInfo | null {
  return DEPARTMENTS.find((x) => x.value === d) ?? null;
}

/** "Kitchen · Tandoor cook", "Kitchen", "Tandoor cook", or null when neither is set. */
export function jobLine(department: EmployeeDepartment | null | undefined, jobTitle: string | null | undefined): string | null {
  const parts = [departmentInfo(department)?.label, jobTitle?.trim()].filter((x): x is string => !!x);
  return parts.length ? parts.join(' · ') : null;
}

/** A role name with extra spaces removed, as the API stores it. */
export function cleanRoleName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

/** Why this role name cannot be used, or null. Names are unique ignoring case (the built-in roles are in the list too). */
export function roleNameProblem(raw: string, roles: readonly Role[], exceptRoleId: number | null = null): string | null {
  const name = cleanRoleName(raw);
  if (name.length < 2) return 'Give the role a name (at least 2 letters).';
  if (name.length > 50) return 'Keep the name to 50 characters or fewer.';
  const taken = roles.find((r) => r.roleId !== exceptRoleId && r.name.toLowerCase() === name.toLowerCase());
  return taken ? `A role named ${taken.name} already exists.` : null;
}

/** Roles whose members must use two-step verification when it is switched on. */
export function usesTwoStep(roleName: string): boolean {
  return ['superadmin', 'admin', 'manager'].includes(roleName.toLowerCase());
}

// ---------- Settings ----------
export type SettingKind = 'percent' | 'bool' | 'minutes' | 'taka' | 'text' | 'days';

export interface SettingMeta {
  key: string;
  label: string;
  hint: string;
  kind: SettingKind;
  group: 'Bill' | 'Orders' | 'Guests & alerts' | 'Staff';
  /** Changing it affects money on bills: ask for an effective date and confirm. */
  money?: boolean;
}

/** Optional features live on the Settings "Features" tab (own permission), never in the rules list. */
export const FEATURE_KEYS = ['GuestOrderingEnabled', 'DeliveryAppsEnabled', 'Mushak63Enabled', 'DeliveryAutoImportEnabled', 'OnlinePaymentEnabled', 'SmsEnabled'];

export const SETTINGS: SettingMeta[] = [
  { key: 'VatRate', label: 'VAT rate', hint: 'Percent added to every bill. Use the rate your VAT registration requires.', kind: 'percent', group: 'Bill', money: true },
  { key: 'ServiceChargeRate', label: 'Service charge', hint: 'Percent of the bill before VAT. 0 = no service charge.', kind: 'percent', group: 'Bill', money: true },
  { key: 'ApplyServiceChargeToTakeaway', label: 'Service charge on takeaway', hint: 'Off = only dine-in bills get service charge.', kind: 'bool', group: 'Bill', money: true },
  { key: 'RoundBillToNearestTaka', label: 'Round bills to the nearest taka', hint: 'The rounding shows as its own line on the bill.', kind: 'bool', group: 'Bill', money: true },
  { key: 'MaxBillDiscountPercent', label: 'Discount limit without a manager', hint: 'Above this percent, a discount needs the "discount any" permission.', kind: 'percent', group: 'Bill' },
  { key: 'ExpenseApprovalLimit', label: 'Expense approval limit', hint: 'Taka. A larger expense waits for a manager with "approve expenses" before it counts. 0 = no approval step.', kind: 'taka', group: 'Bill' },
  { key: 'DefaultDeliveryCharge', label: 'Default delivery charge', hint: 'Taka added to delivery orders.', kind: 'taka', group: 'Bill', money: true },
  { key: 'InvoicePrefix', label: 'Invoice prefix', hint: 'Printed before the bill number, for example "GRD-".', kind: 'text', group: 'Bill' },
  { key: 'OrderModificationMinutes', label: 'Minutes a waiter can still change an order', hint: 'After this, changes need a manager.', kind: 'minutes', group: 'Orders' },
  { key: 'AllowChangeDuringPreparing', label: 'Allow changes while the kitchen is cooking', hint: '', kind: 'bool', group: 'Orders' },
  { key: 'RequireManagerApproval', label: 'Manager approval for late changes', hint: '', kind: 'bool', group: 'Orders' },
  { key: 'AllowCustomerCancellation', label: 'Guests may cancel their order', hint: '', kind: 'bool', group: 'Orders' },

  { key: 'CancellationTimeLimitMinutes', label: 'Minutes a guest can still cancel', hint: '', kind: 'minutes', group: 'Orders' },
  { key: 'NoShowGraceMinutes', label: 'Reservation no-show after (minutes)', hint: 'How long a table is held after the booked time.', kind: 'minutes', group: 'Guests & alerts' },
  { key: 'PayrollDaysPerMonth', label: 'Payroll: days per month', hint: 'One absent day costs monthly gross ÷ this number. 1–31 (usually 30 or 26).', kind: 'minutes', group: 'Staff', money: true },
  { key: 'PayrollLatesPerAbsentDay', label: 'Payroll: late days that cost one day', hint: 'Every this many late days deducts one day. 0 = no late penalty.', kind: 'minutes', group: 'Staff', money: true },
  { key: 'PayrollUnmarkedDaysPaid', label: 'Payroll: pay days nobody marked', hint: 'Off = a day without attendance counts as absent.', kind: 'bool', group: 'Staff', money: true },
  { key: 'PayrollOvertimeEnabled', label: 'Payroll: pay overtime', hint: 'Pays the overtime rate set on each salary for time worked beyond the standard shift.', kind: 'bool', group: 'Staff', money: true },
  { key: 'PayrollStandardShiftMinutes', label: 'Payroll: standard shift (minutes)', hint: 'Worked minutes above this count as overtime. 60–1440 (480 = 8 hours).', kind: 'minutes', group: 'Staff', money: true },
  { key: 'CleaningBackdateDays', label: 'Cleaning: days back a manager may record', hint: 'Missed entries can be filled in up to this many days later, with a reason. 0–31.', kind: 'minutes', group: 'Staff' },
  { key: 'AttendanceLateGraceMinutes', label: 'Late after (minutes past shift start)', hint: 'A check-in later than shift start plus this many minutes counts as late. 0–240.', kind: 'minutes', group: 'Staff' },
  { key: 'ComplianceAlertDays', label: 'Licence expiry reminders (days before)', hint: 'Comma-separated, for example 30,15,7.', kind: 'days', group: 'Guests & alerts' },
];

/** Same checks as the API, plus whole-number checks the API does not do (it silently falls back to a default). */
export function validateSetting(kind: SettingKind, raw: string): string | null {
  const v = raw.trim();
  switch (kind) {
    case 'percent': {
      const n = Number(v);
      return v !== '' && Number.isFinite(n) && n >= 0 && n <= 100 ? null : 'Enter a percentage between 0 and 100.';
    }
    case 'bool':
      return v === 'true' || v === 'false' ? null : 'Use on or off.';
    case 'minutes':
      return /^\d{1,4}$/.test(v) ? null : 'Enter whole minutes (0–9999).';
    case 'taka': {
      const n = Number(v);
      return v !== '' && Number.isFinite(n) && n >= 0 ? null : 'Enter an amount of 0 or more.';
    }
    case 'days':
      return /^\d{1,3}(\s*,\s*\d{1,3})*$/.test(v) ? null : 'Enter numbers separated by commas, for example 30,15,7.';
    default:
      return v.length > 0 && v.length <= 500 ? null : 'Enter 1–500 characters.';
  }
}

/** Start of a Dhaka business day (04:00 Dhaka = 22:00 UTC the day before), as UTC ISO. */
export function businessDayStartUtc(date: string): string {
  return `${addDays(date, -1)}T22:00:00Z`;
}

// ---------- Time of day ----------
/** "HH:mm:ss" or "HH:mm" → "HH:mm" for <input type="time">. */
export function toTimeInput(t: string | null | undefined): string {
  return t ? t.slice(0, 5) : '';
}

/** "HH:mm" → "HH:mm:00" for the API. */
export function fromTimeInput(t: string): string {
  return t.length === 5 ? `${t}:00` : t;
}

/** "23:30:00" → "11:30 PM". */
export function timeLabel(t: string | null | undefined): string {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** Hours open; closing after midnight counts into the next day. Same open and close = 24 hours. */
export function openHours(open: string, close: string): number {
  const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const d = (mins(close) - mins(open) + 1440) % 1440;
  return (d === 0 ? 1440 : d) / 60;
}

// ---------- Audit ----------
export interface AuditChange {
  field: string;
  before: string;
  after: string;
}

function flat(v: unknown): string {
  if (v === null || v === undefined) return '—';
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
}

function parse(s: string | null): unknown {
  if (s === null || s === '') return null;
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
}

/** Field-by-field changes when both sides are JSON objects; otherwise one "value" row. */
export function auditChanges(oldValue: string | null, newValue: string | null): AuditChange[] {
  const a = parse(oldValue);
  const b = parse(newValue);
  const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
  if (isObj(a) || isObj(b)) {
    const A = isObj(a) ? a : {};
    const B = isObj(b) ? b : {};
    return [...new Set([...Object.keys(A), ...Object.keys(B)])]
      .filter((k) => flat(A[k]) !== flat(B[k]))
      .map((k) => ({ field: k, before: flat(A[k]), after: flat(B[k]) }));
  }
  if (a === null && b === null) return [];
  return [{ field: 'value', before: flat(a), after: flat(b) }];
}

/** "bill.void" → { area: "bill", verb: "void" } for colour-free grouping chips. */
export function actionTone(action: string): 'danger' | 'money' | 'security' | 'normal' {
  if (/void|cancel|delete|refund|reject|reset|lock|disable/.test(action)) return 'danger';
  if (/payment|discount|cash|expense|setting/.test(action)) return 'money';
  if (/login|password|mfa|role|employee|bootstrap/.test(action)) return 'security';
  return 'normal';
}
