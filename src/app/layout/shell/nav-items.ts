import { Permission } from '../../core/auth/auth.models';

export interface NavItem {
  label: string;
  icon: string;
  route: string;
  /** Shown if the user has ANY of these. Empty = everyone signed in. */
  permissions: string[];
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

// Routes other than the dashboard are placeholders until each module is built.
export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'General',
    items: [
      { label: 'Dashboard', icon: 'mi mi-home', route: '/dashboard', permissions: [] },
      { label: 'Cleaning', icon: 'mi mi-cleaning_services', route: '/cleaning', permissions: [Permission.CleaningLog, Permission.CleaningManage] },
    ],
  },
  {
    label: 'Front of house',
    items: [
      { label: 'Orders / POS', icon: 'mi mi-shopping_cart', route: '/orders', permissions: [Permission.OrderCreate] },
      { label: 'Floor & tables', icon: 'mi mi-grid_view', route: '/floor', permissions: [Permission.FloorManage, Permission.TableChangeStatus, Permission.SessionManage] },
      { label: 'Reservations', icon: 'mi mi-calendar_month', route: '/reservations', permissions: [Permission.ReservationManage] },
      { label: 'Customers', icon: 'mi mi-group', route: '/customers', permissions: [Permission.CustomerManage] },
    ],
  },
  {
    label: 'Kitchen',
    items: [
      { label: 'Kitchen display', icon: 'mi mi-bolt', route: '/kitchen', permissions: [Permission.KitchenWork, Permission.KitchenManage] },
      { label: 'Kitchen stations', icon: 'mi mi-tune', route: '/kitchen-stations', permissions: [Permission.KitchenManage] },
      { label: 'Menu', icon: 'mi mi-menu_book', route: '/menu', permissions: [Permission.MenuManage] },
      { label: 'Recipes', icon: 'mi mi-list', route: '/recipes', permissions: [Permission.RecipeManage, Permission.RecipeApprove] },
    ],
  },
  {
    label: 'Billing',
    items: [
      { label: 'Bills & payments', icon: 'mi mi-receipt_long', route: '/bills', permissions: [Permission.BillCreate, Permission.PaymentTake] },
      { label: 'Delivery apps', icon: 'mi mi-delivery_dining', route: '/delivery-apps', permissions: [Permission.SettingsManage, Permission.CashClose, Permission.CashCloseView, Permission.ReportView] },
      { label: 'Offline sales', icon: 'mi mi-cloud_off', route: '/offline-sales', permissions: [Permission.BillCreate, Permission.ReportView] },
      { label: 'Cash close', icon: 'mi mi-account_balance_wallet', route: '/cash-close', permissions: [Permission.CashClose, Permission.CashCloseView] },
      { label: 'Expenses', icon: 'mi mi-payments', route: '/expenses', permissions: [Permission.ExpenseManage] },
    ],
  },
  {
    label: 'Inventory',
    items: [
      { label: 'Stock', icon: 'mi mi-inventory_2', route: '/stock', permissions: [Permission.StockView, Permission.StockAdjust] },
      { label: 'Ingredients', icon: 'mi mi-sell', route: '/ingredients', permissions: [Permission.IngredientManage] },
      { label: 'Purchasing', icon: 'mi mi-local_shipping', route: '/purchasing', permissions: [Permission.PurchasingManage] },
      { label: 'Waste', icon: 'mi mi-delete', route: '/waste', permissions: [Permission.WasteRecord] },
    ],
  },
  {
    label: 'Management',
    items: [
      { label: 'Reports', icon: 'mi mi-bar_chart', route: '/reports', permissions: [Permission.ReportView] },
      { label: 'Outlets', icon: 'mi mi-storefront', route: '/outlets', permissions: [Permission.OutletAdmin, Permission.OutletAll] },
      { label: 'Employees', icon: 'mi mi-badge', route: '/employees', permissions: [Permission.EmployeeManage] },
      { label: 'Attendance', icon: 'mi mi-event_available', route: '/attendance', permissions: [Permission.AttendanceManage] },
      { label: 'Salaries', icon: 'mi mi-payments', route: '/salaries', permissions: [Permission.PayrollView] },
      { label: 'Payroll', icon: 'mi mi-receipt_long', route: '/payroll', permissions: [Permission.PayrollView] },
      { label: 'Roles', icon: 'mi mi-shield', route: '/roles', permissions: [Permission.RoleManage] },
      { label: 'Audit log', icon: 'mi mi-history', route: '/audit', permissions: [Permission.AuditView] },
      { label: 'Settings', icon: 'mi mi-settings', route: '/settings', permissions: [Permission.SettingsManage, Permission.OutletManage, Permission.FeaturesManage] },
    ],
  },
];
