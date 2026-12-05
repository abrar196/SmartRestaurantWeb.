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
    items: [{ label: 'Dashboard', icon: 'pi pi-home', route: '/dashboard', permissions: [] }],
  },
  {
    label: 'Front of house',
    items: [
      { label: 'Orders / POS', icon: 'pi pi-shopping-cart', route: '/orders', permissions: [Permission.OrderCreate] },
      { label: 'Floor & tables', icon: 'pi pi-th-large', route: '/floor', permissions: [Permission.FloorManage, Permission.TableChangeStatus, Permission.SessionManage] },
      { label: 'Reservations', icon: 'pi pi-calendar', route: '/reservations', permissions: [Permission.ReservationManage] },
      { label: 'Customers', icon: 'pi pi-users', route: '/customers', permissions: [Permission.CustomerManage] },
    ],
  },
  {
    label: 'Kitchen',
    items: [
      { label: 'Kitchen display', icon: 'pi pi-bolt', route: '/kitchen', permissions: [Permission.KitchenWork, Permission.KitchenManage] },
      { label: 'Menu', icon: 'pi pi-book', route: '/menu', permissions: [Permission.MenuManage] },
      { label: 'Recipes', icon: 'pi pi-list', route: '/recipes', permissions: [Permission.RecipeManage, Permission.RecipeApprove] },
    ],
  },
  {
    label: 'Billing',
    items: [
      { label: 'Bills & payments', icon: 'pi pi-receipt', route: '/bills', permissions: [Permission.BillCreate, Permission.PaymentTake] },
      { label: 'Cash close', icon: 'pi pi-wallet', route: '/cash-close', permissions: [Permission.CashClose, Permission.CashCloseView] },
      { label: 'Expenses', icon: 'pi pi-money-bill', route: '/expenses', permissions: [Permission.ExpenseManage] },
    ],
  },
  {
    label: 'Inventory',
    items: [
      { label: 'Stock', icon: 'pi pi-box', route: '/stock', permissions: [Permission.StockView, Permission.StockAdjust] },
      { label: 'Ingredients', icon: 'pi pi-tags', route: '/ingredients', permissions: [Permission.IngredientManage] },
      { label: 'Purchasing', icon: 'pi pi-truck', route: '/purchasing', permissions: [Permission.PurchasingManage] },
      { label: 'Waste', icon: 'pi pi-trash', route: '/waste', permissions: [Permission.WasteRecord] },
    ],
  },
  {
    label: 'Management',
    items: [
      { label: 'Reports', icon: 'pi pi-chart-bar', route: '/reports', permissions: [Permission.ReportView] },
      { label: 'Employees', icon: 'pi pi-id-card', route: '/employees', permissions: [Permission.EmployeeManage] },
      { label: 'Roles', icon: 'pi pi-shield', route: '/roles', permissions: [Permission.RoleManage] },
      { label: 'Audit log', icon: 'pi pi-history', route: '/audit', permissions: [Permission.AuditView] },
      { label: 'Settings', icon: 'pi pi-cog', route: '/settings', permissions: [Permission.SettingsManage, Permission.OutletManage] },
    ],
  },
];
