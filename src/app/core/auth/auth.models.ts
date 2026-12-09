// Mirrors RestaurantManagement.DTOs/Security/AuthDtos.cs (ASP.NET Core serializes as camelCase).

export interface LoginRequest {
  userName: string; // employee code or email
  password: string;
  mfaCode?: string | null; // 6-digit authenticator code or a recovery code
  /** Multi-outlet: outlet to start in (the last one used). The API falls back to the home outlet. */
  outletId?: number | null;
}

/** One outlet the signed-in employee may work in. Mirrors OutletOption. */
export interface OutletOption {
  outletId: number;
  name: string;
  outletType: string;
  isHome: boolean;
  isActive: boolean;
}

export interface SwitchOutletRequest {
  outletId: number;
  refreshToken: string;
}

export interface LoginResponse {
  token: string;
  expiresAt: string;
  employeeId: number;
  fullName: string;
  /** Outlet this session works in now. */
  outletId: number;
  outletName: string;
  homeOutletId: number;
  outlets: OutletOption[];
  roleName: string;
  permissions: string[];
  refreshToken: string;
  refreshTokenExpiresAt: string;
}

export interface RefreshResponse {
  /** Changes when access to the previous outlet was taken away (falls back to home). */
  outletId: number;
  token: string;
  expiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
}

export interface MfaCredentialsRequest {
  userName: string;
  password: string;
}

export interface MfaEnableRequest extends MfaCredentialsRequest {
  code: string;
}

export interface MfaSetupResponse {
  sharedKey: string;
  otpAuthUri: string;
}

export interface MfaRecoveryCodesResponse {
  recoveryCodes: string[];
}

/** Who is signed in. Not secret: kept in localStorage so a page reload can restore the UI. */
export interface CurrentUser {
  employeeId: number;
  fullName: string;
  outletId: number;
  /** Multi-outlet. Missing on users saved by older versions of the app. */
  outletName?: string;
  homeOutletId?: number;
  outlets?: OutletOption[];
  roleName: string;
  permissions: string[];
}

/** Mirrors PermissionCodes.cs. The UI uses these only to show or hide things; the API checks every request. */
export const Permission = {
  SettingsManage: 'settings.manage',
  OutletManage: 'outlet.manage',
  OutletAdmin: 'outlet.admin',
  OutletAll: 'outlet.all',
  FeaturesManage: 'features.manage',
  ComplianceManage: 'compliance.manage',
  EmployeeManage: 'employee.manage',
  RoleManage: 'role.manage',
  AuditView: 'audit.view',
  AlertsView: 'alerts.view',
  AlertsManage: 'alerts.manage',
  FloorManage: 'floor.manage',
  TableChangeStatus: 'table.change_status',
  CustomerManage: 'customer.manage',
  ReservationManage: 'reservation.manage',
  SessionManage: 'session.manage',
  MenuManage: 'menu.manage',
  RecipeManage: 'recipe.manage',
  RecipeApprove: 'recipe.approve',
  OrderCreate: 'order.create',
  OrderModify: 'order.modify',
  OrderCancel: 'order.cancel',
  OrderCancelAny: 'order.cancel_any',
  KitchenWork: 'kitchen.work',
  KitchenManage: 'kitchen.manage',
  IngredientManage: 'ingredient.manage',
  StockView: 'stock.view',
  StockAdjust: 'stock.adjust',
  WasteRecord: 'waste.record',
  PurchasingManage: 'purchasing.manage',
  BillCreate: 'bill.create',
  BillDiscount: 'bill.discount',
  BillDiscountAny: 'bill.discount_any',
  BillVoid: 'bill.void',
  PaymentTake: 'payment.take',
  PaymentRefund: 'payment.refund',
  OfflineSell: 'offline.sell',
  OffersManage: 'offers.manage',
  FeedbackManage: 'feedback.manage',
  ServiceChargeManage: 'servicecharge.manage',
  ReportView: 'report.view',
  ExpenseManage: 'expense.manage',
  ExpenseVoid: 'expense.void',
  ExpenseApprove: 'expense.approve',
  CashClose: 'cash.close',
  CashCloseView: 'cash.view',
  AttendanceSelf: 'attendance.self',
  AttendanceManage: 'attendance.manage',
  PayrollView: 'payroll.view',
  PayrollManage: 'payroll.manage',
  SalaryManage: 'salary.manage',
  PayrollApprove: 'payroll.approve',
  CleaningLog: 'cleaning.log',
  CleaningManage: 'cleaning.manage',
} as const;

export type PermissionCode = (typeof Permission)[keyof typeof Permission];
