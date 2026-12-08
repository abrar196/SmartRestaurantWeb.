import { canMarkAlertsRead, canSeeAlerts } from './alert-scope';
import { Permission } from './auth.models';

const waiter = [Permission.OrderCreate, Permission.OrderCancel, Permission.SessionManage, Permission.TableChangeStatus];
const chef = [Permission.KitchenWork, Permission.RecipeManage, Permission.StockView, Permission.WasteRecord];
const storekeeper = [Permission.IngredientManage, Permission.StockView, Permission.StockAdjust, Permission.PurchasingManage];
const cashier = [Permission.BillCreate, Permission.PaymentTake, Permission.OfflineSell, Permission.CashClose];

describe('alert scope', () => {
  it('shows the bell to managers and to waiters, chefs and storekeepers, not to cashiers', () => {
    expect(canSeeAlerts([Permission.AlertsView])).toBe(true);
    expect(canSeeAlerts(waiter)).toBe(true);
    expect(canSeeAlerts(chef)).toBe(true);
    expect(canSeeAlerts(storekeeper)).toBe(true);
    expect(canSeeAlerts(cashier)).toBe(false);
  });

  it('lets staff clear their own alerts, while view-only alert access stays read-only', () => {
    expect(canMarkAlertsRead([Permission.AlertsView, Permission.AlertsManage])).toBe(true);
    expect(canMarkAlertsRead(waiter)).toBe(true);
    expect(canMarkAlertsRead([Permission.AlertsView, ...waiter])).toBe(false);
    expect(canMarkAlertsRead(cashier)).toBe(false);
  });
});
