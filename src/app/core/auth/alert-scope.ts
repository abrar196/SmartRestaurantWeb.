import { Permission } from './auth.models';

/**
 * Who sees alerts, the same rule as the API's AlertScope.
 * alerts.view: every alert. Other staff see the alerts of their own work: waiters guest calls and late tickets,
 * chefs late tickets, cancellations and stock, storekeepers stock. The API filters the list; this only shows the bell.
 */
const WORK_WITH_ALERTS: readonly string[] = [Permission.SessionManage, Permission.OrderCreate, Permission.KitchenWork, Permission.StockView];

export function canSeeAlerts(permissions: readonly string[]): boolean {
  return permissions.includes(Permission.AlertsView) || WORK_WITH_ALERTS.some((p) => permissions.includes(p));
}

/** alerts.manage marks any alert read; staff without alerts.view mark read the alerts of their own work. alerts.view alone is read-only. */
export function canMarkAlertsRead(permissions: readonly string[]): boolean {
  if (permissions.includes(Permission.AlertsManage)) return true;
  return !permissions.includes(Permission.AlertsView) && WORK_WITH_ALERTS.some((p) => permissions.includes(p));
}
