import { Routes } from '@angular/router';
import { authGuard, guestGuard, permissionGuard, permissionMatch } from './core/auth/auth.guards';
import { Permission } from './core/auth/auth.models';
import { NAV_GROUPS } from './layout/shell/nav-items';

/** Menu routes that already have a real page; the rest get a placeholder. */
const BUILT = ['/dashboard', '/orders', '/kitchen', '/kitchen-stations', '/bills', '/offline-sales', '/delivery-apps', '/floor', '/reservations', '/menu', '/customers', '/cash-close', '/expenses', '/stock', '/ingredients', '/waste', '/purchasing', '/recipes', '/reports', '/outlets', '/employees', '/roles', '/audit', '/settings', '/attendance', '/salaries', '/payroll', '/cleaning'];

// Every menu entry not built yet gets a placeholder page, protected by the same permissions as its menu item.
// Replace each with a lazy-loaded feature route as the module is built.
const placeholderRoutes: Routes = NAV_GROUPS.flatMap((g) => g.items)
  .filter((i) => !BUILT.includes(i.route))
  .map((i) => ({
    path: i.route.slice(1),
    canMatch: [permissionGuard],
    data: { permissions: i.permissions, title: i.label },
    loadComponent: () => import('./features/placeholder/placeholder').then((m) => m.Placeholder),
  }));

export const routes: Routes = [
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login/login').then((m) => m.Login),
  },
  {
    // Public table QR page for guests: no login, no staff shell. The token is the table's secret QR code.
    path: 't/:token',
    title: 'Menu · The Feathered Nest',
    loadComponent: () => import('./features/guest/guest-page').then((m) => m.GuestPage),
  },
  {
    path: 'mfa-setup',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/mfa-setup/mfa-setup').then((m) => m.MfaSetup),
  },
  {
    path: '',
    loadComponent: () => import('./layout/shell/shell').then((m) => m.Shell),
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard) },
      {
        path: 'orders',
        canMatch: [permissionMatch],
        data: { permissions: [Permission.OrderCreate] },
        loadChildren: () => import('./features/pos/pos.routes').then((m) => m.POS_ROUTES),
      },
      {
        // Cashiers (offline.sell without order.create): only the offline till, for when the server cannot be reached.
        path: 'orders',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.OfflineSell] },
        loadComponent: () => import('./features/pos/pages/offline-till/offline-till-page').then((m) => m.OfflineTillPage),
      },
      {
        path: 'kitchen',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.KitchenWork, Permission.KitchenManage] },
        loadComponent: () => import('./features/kitchen/kitchen-display').then((m) => m.KitchenDisplay),
      },
      {
        path: 'kitchen-stations',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.KitchenManage] },
        loadComponent: () => import('./features/kitchen/stations-page').then((m) => m.StationsPage),
      },
      {
        path: 'bills',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.BillCreate, Permission.PaymentTake, Permission.BillDiscount, Permission.BillVoid, Permission.PaymentRefund] },
        loadComponent: () => import('./features/billing/billing').then((m) => m.Billing),
      },
      {
        path: 'offline-sales',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.BillCreate, Permission.ReportView] },
        loadComponent: () => import('./features/billing/offline-sales-page').then((m) => m.OfflineSalesPage),
      },
      {
        path: 'delivery-apps',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.SettingsManage, Permission.CashClose, Permission.CashCloseView, Permission.ReportView] },
        loadComponent: () => import('./features/billing/delivery-apps-page').then((m) => m.DeliveryAppsPage),
      },
      {
        path: 'floor',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.FloorManage, Permission.TableChangeStatus, Permission.SessionManage] },
        loadComponent: () => import('./features/floor/floor-page').then((m) => m.FloorPage),
      },
      {
        path: 'reservations',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.ReservationManage] },
        loadComponent: () => import('./features/reservations/reservations-page').then((m) => m.ReservationsPage),
      },
      {
        path: 'menu',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.MenuManage] },
        loadComponent: () => import('./features/menu/menu-page').then((m) => m.MenuPage),
      },
      {
        path: 'customers',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.CustomerManage] },
        loadComponent: () => import('./features/customers/customers-page').then((m) => m.CustomersPage),
      },
      {
        path: 'cash-close',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.CashClose, Permission.CashCloseView] },
        loadComponent: () => import('./features/finance/cash-close-page').then((m) => m.CashClosePage),
      },
      {
        path: 'attendance',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.AttendanceManage] },
        loadComponent: () => import('./features/staff/attendance-page').then((m) => m.AttendancePage),
      },
      {
        path: 'salaries',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.PayrollView] },
        loadComponent: () => import('./features/staff/salaries-page').then((m) => m.SalariesPage),
      },
      {
        path: 'cleaning',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.CleaningLog, Permission.CleaningManage] },
        loadComponent: () => import('./features/cleaning/cleaning-page').then((m) => m.CleaningPage),
      },
      {
        path: 'payroll',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.PayrollView] },
        loadComponent: () => import('./features/staff/payroll-page').then((m) => m.PayrollPage),
      },
      {
        path: 'expenses',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.ExpenseManage] },
        loadComponent: () => import('./features/finance/expenses-page').then((m) => m.ExpensesPage),
      },
      {
        path: 'stock',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.StockView, Permission.StockAdjust] },
        loadComponent: () => import('./features/inventory/stock-page').then((m) => m.StockPage),
      },
      {
        path: 'ingredients',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.IngredientManage] },
        loadComponent: () => import('./features/inventory/ingredients-page').then((m) => m.IngredientsPage),
      },
      {
        path: 'waste',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.WasteRecord] },
        loadComponent: () => import('./features/inventory/waste-page').then((m) => m.WastePage),
      },
      {
        path: 'purchasing',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.PurchasingManage] },
        loadComponent: () => import('./features/purchasing/purchasing-page').then((m) => m.PurchasingPage),
      },
      {
        path: 'recipes',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.RecipeManage, Permission.RecipeApprove] },
        loadComponent: () => import('./features/recipes/recipes-page').then((m) => m.RecipesPage),
      },
      {
        path: 'reports',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.ReportView] },
        loadComponent: () => import('./features/reports/reports-page').then((m) => m.ReportsPage),
      },
      {
        path: 'outlets',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.OutletAdmin, Permission.OutletAll] },
        loadComponent: () => import('./features/admin/outlets-page').then((m) => m.OutletsPage),
      },
      {
        path: 'employees',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.EmployeeManage] },
        loadComponent: () => import('./features/admin/employees-page').then((m) => m.EmployeesPage),
      },
      {
        path: 'roles',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.RoleManage] },
        loadComponent: () => import('./features/admin/roles-page').then((m) => m.RolesPage),
      },
      {
        path: 'audit',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.AuditView] },
        loadComponent: () => import('./features/admin/audit-page').then((m) => m.AuditPage),
      },
      {
        path: 'settings',
        canMatch: [permissionGuard],
        data: { permissions: [Permission.SettingsManage, Permission.OutletManage, Permission.FeaturesManage] },
        loadComponent: () => import('./features/admin/settings-page').then((m) => m.SettingsPage),
      },
      { path: 'account', loadComponent: () => import('./features/admin/account-page').then((m) => m.AccountPage) },
      ...placeholderRoutes,
      {
        path: 'forbidden',
        data: { title: 'No access', message: 'Your role does not have permission to open this page.' },
        loadComponent: () => import('./features/placeholder/placeholder').then((m) => m.Placeholder),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
