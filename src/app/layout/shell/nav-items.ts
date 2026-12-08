import { Permission } from '../../core/auth/auth.models';

/**
 * Single source of truth for the sidebar, the page title in the top bar and the placeholder routes.
 * Groups follow the restaurant's departments (see docs/navigation-architecture.md); routes and
 * permissions are the existing ones, unchanged. The backend still enforces every permission.
 */
export interface NavItem {
  /** Main name, first line in the sidebar and the page title. */
  label: string;
  /** Short second line under the label, e.g. what the page covers. */
  caption?: string;
  icon: string;
  route: string;
  /** Shown if the user has ANY of these. Empty = everyone signed in. */
  permissions: string[];
}

export interface NavGroup {
  /** Stable key, used to remember whether the group is open. */
  id: string;
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    id: 'overview',
    label: 'Overview',
    items: [
      { label: 'Dashboard', caption: 'Today at a glance', icon: 'mi mi-home', route: '/dashboard', permissions: [] },
    ],
  },
  {
    id: 'foh',
    label: 'Front of house',
    items: [
      { label: 'Orders', caption: 'POS & order taking', icon: 'mi mi-shopping_cart', route: '/orders', permissions: [Permission.OrderCreate, Permission.OfflineSell] },
      { label: 'Floor', caption: 'Tables & seating', icon: 'mi mi-grid_view', route: '/floor', permissions: [Permission.FloorManage, Permission.TableChangeStatus, Permission.SessionManage] },
      { label: 'Reservations', caption: 'Bookings & walk-ins', icon: 'mi mi-calendar_month', route: '/reservations', permissions: [Permission.ReservationManage] },
      { label: 'Customers', caption: 'Guests & history', icon: 'mi mi-group', route: '/customers', permissions: [Permission.CustomerManage] },
    ],
  },
  {
    id: 'kitchen',
    label: 'Kitchen & menu',
    items: [
      { label: 'Kitchen display', caption: 'Live tickets', icon: 'mi mi-bolt', route: '/kitchen', permissions: [Permission.KitchenWork, Permission.KitchenManage] },
      { label: 'Kitchen stations', caption: 'Grill, bar, bakery…', icon: 'mi mi-tune', route: '/kitchen-stations', permissions: [Permission.KitchenManage] },
      { label: 'Menu', caption: 'Items, prices & availability', icon: 'mi mi-menu_book', route: '/menu', permissions: [Permission.MenuManage] },
      { label: 'Recipes', caption: 'Ingredients & costing', icon: 'mi mi-list', route: '/recipes', permissions: [Permission.RecipeManage, Permission.RecipeApprove] },
    ],
  },
  {
    id: 'finance',
    label: 'Sales & finance',
    items: [
      { label: 'Bills', caption: 'Payments & refunds', icon: 'mi mi-receipt_long', route: '/bills', permissions: [Permission.BillCreate, Permission.PaymentTake] },
      { label: 'Delivery channels', caption: 'Delivery apps', icon: 'mi mi-delivery_dining', route: '/delivery-apps', permissions: [Permission.SettingsManage, Permission.CashClose, Permission.CashCloseView, Permission.ReportView] },
      { label: 'Offline sales', caption: 'Sales made without internet', icon: 'mi mi-cloud_off', route: '/offline-sales', permissions: [Permission.BillCreate, Permission.ReportView] },
      { label: 'Cash management', caption: 'Cash close', icon: 'mi mi-account_balance_wallet', route: '/cash-close', permissions: [Permission.CashClose, Permission.CashCloseView] },
      { label: 'Expenses', caption: 'Running costs', icon: 'mi mi-payments', route: '/expenses', permissions: [Permission.ExpenseManage] },
    ],
  },
  {
    id: 'inventory',
    label: 'Inventory & procurement',
    items: [
      { label: 'Stock', caption: 'Levels & movements', icon: 'mi mi-inventory_2', route: '/stock', permissions: [Permission.StockView, Permission.StockAdjust] },
      { label: 'Ingredients', caption: 'Items & units', icon: 'mi mi-sell', route: '/ingredients', permissions: [Permission.IngredientManage] },
      { label: 'Purchasing', caption: 'Suppliers & orders', icon: 'mi mi-local_shipping', route: '/purchasing', permissions: [Permission.PurchasingManage] },
      { label: 'Waste', caption: 'Spoiled & damaged stock', icon: 'mi mi-delete', route: '/waste', permissions: [Permission.WasteRecord] },
    ],
  },
  {
    id: 'workforce',
    label: 'Workforce',
    items: [
      { label: 'Employees', caption: 'Staff profiles', icon: 'mi mi-badge', route: '/employees', permissions: [Permission.EmployeeManage] },
      { label: 'Attendance', caption: 'Register & month sheet', icon: 'mi mi-event_available', route: '/attendance', permissions: [Permission.AttendanceManage] },
      { label: 'Salaries', caption: 'Pay rates & history', icon: 'mi mi-request_quote', route: '/salaries', permissions: [Permission.PayrollView] },
      { label: 'Payroll', caption: 'Pay runs & payslips', icon: 'mi mi-receipt_long', route: '/payroll', permissions: [Permission.PayrollView] },
    ],
  },
  {
    id: 'operations',
    label: 'Operations',
    items: [
      { label: 'Cleaning', caption: 'Checklists & inspection', icon: 'mi mi-cleaning_services', route: '/cleaning', permissions: [Permission.CleaningLog, Permission.CleaningManage] },
    ],
  },
  {
    id: 'analytics',
    label: 'Analytics',
    items: [
      { label: 'Reports', caption: 'Sales, cost & performance', icon: 'mi mi-bar_chart', route: '/reports', permissions: [Permission.ReportView] },
    ],
  },
  {
    id: 'admin',
    label: 'Administration',
    items: [
      { label: 'Outlets', caption: 'Branches & setup', icon: 'mi mi-storefront', route: '/outlets', permissions: [Permission.OutletAdmin, Permission.OutletAll] },
      { label: 'Roles', caption: 'Access & permissions', icon: 'mi mi-shield', route: '/roles', permissions: [Permission.RoleManage] },
      { label: 'Audit log', caption: 'Who did what', icon: 'mi mi-history', route: '/audit', permissions: [Permission.AuditView] },
      { label: 'Settings', caption: 'Restaurant & system', icon: 'mi mi-settings', route: '/settings', permissions: [Permission.SettingsManage, Permission.OutletManage, Permission.FeaturesManage] },
    ],
  },
];

/** True if the URL is this route or one of its sub-pages (whole segments, so "/kitchen-stations" is not "/kitchen"). */
export function routeMatches(url: string, route: string): boolean {
  const path = url.split(/[?#]/)[0];
  return path === route || path.startsWith(route + '/');
}
