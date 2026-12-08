import { GuestSession } from '../../../core/api/api.models';

export function activeTables(session: GuestSession) {
  return session.tables.filter((t) => t.releasedAt === null);
}

export function sessionLabel(session: GuestSession): string {
  if (session.deliveryApp) return `${session.deliveryApp.platformName} #${session.deliveryApp.platformOrderCode}`;
  const tables = activeTables(session);
  return tables.length > 0 ? `Table ${tables.map((t) => t.tableNumber).join(', ')}` : `Takeaway #${session.guestSessionId}`;
}
