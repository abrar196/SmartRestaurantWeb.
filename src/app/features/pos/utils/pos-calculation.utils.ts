import { ModifierGroup, ModifierOption, OfflinePack, OrderType, SessionDeliveryApp } from '../../../core/api/api.models';
import { OfflineTotals, offlineTotals } from '../../../core/offline/offline-bill';
import { CartLine, CartOption } from '../models/pos.models';

/**
 * Money rules the POS shows before the server has priced anything. The server stays the authority:
 * it re-prices every line (OrderPricing) and works out the bill (BillCalculator); these only have to agree with it.
 */

export type AppTerms = Pick<SessionDeliveryApp, 'priceMarkupPercent' | 'roundPricesToWholeTaka'>;

/** Same rule as the server (OrderPricing.AppPrice): menu price x (1 + markup %), to poisha or to the whole taka. */
export function appPrice(menuPrice: number, app: AppTerms): number {
  const raw = menuPrice * (1 + app.priceMarkupPercent / 100);
  // half away from zero, like the server; the small epsilon absorbs binary floating-point error (313.5 stored as 313.4999…)
  return app.roundPricesToWholeTaka ? Math.round(raw + 1e-9) : Math.round(raw * 100 + 1e-7) / 100;
}

/** Price on this ticket: the app's price on an app order, else the menu price. */
export function ticketPrice(menuPrice: number, app: AppTerms | null): number {
  return app ? appPrice(menuPrice, app) : menuPrice;
}

/** One unit with its options. On an app order the dish and each paid option are marked up separately, like the server. */
export function unitPrice(menuPrice: number, options: readonly Pick<ModifierOption, 'extraPrice'>[], app: AppTerms | null): number {
  const cents = Math.round(ticketPrice(menuPrice, app) * 100) + options.reduce((sum, o) => sum + Math.round(ticketPrice(o.extraPrice, app) * 100), 0);
  return cents / 100;
}

/** Totals of the cart, in poisha so floating point cannot drift. */
export function cartSubtotal(lines: readonly Pick<CartLine, 'unitPrice' | 'quantity'>[]): number {
  return lines.reduce((sum, l) => sum + Math.round(l.unitPrice * 100) * l.quantity, 0) / 100;
}

export function cartCount(lines: readonly Pick<CartLine, 'quantity'>[]): number {
  return lines.reduce((sum, l) => sum + l.quantity, 0);
}

/** Two lines merge only when they are the same dish with the same options and nothing written on them. */
export function canMerge(line: CartLine, menuItemId: number, optionIds: readonly number[]): boolean {
  return (
    line.menuItemId === menuItemId &&
    !line.note &&
    !line.allergy &&
    line.spiceLevel === null &&
    optionsKey(line.options.map((o) => o.menuModifierOptionId)) === optionsKey(optionIds)
  );
}

export function optionsKey(ids: readonly number[]): string {
  return [...ids].sort((a, b) => a - b).join(',');
}

/**
 * VAT and service charge on the new items, from the outlet's settings saved for offline use. An estimate only:
 * discounts, earlier orders on the same bill and rounding of the whole bill are applied by the server.
 * Service charge: on dine-in (and room service), on takeaway/delivery only when the outlet says so (BillingService).
 */
export function estimateBill(
  lines: readonly Pick<CartLine, 'unitPrice' | 'quantity'>[],
  pack: Pick<OfflinePack, 'vatRate' | 'serviceChargeRate' | 'applyServiceChargeToTakeaway' | 'roundBillToNearestTaka'> | null,
  orderType: OrderType,
): OfflineTotals | null {
  if (!pack || pack.vatRate === null) return null;
  const dineIn = orderType === 'DineIn' || orderType === 'RoomService';
  return offlineTotals(lines, pack, dineIn ? 'DineIn' : 'Takeaway');
}

// ----- Choosing options (same rules as the server's ModifierRules) -----

/** Active groups and options in display order. */
export function visibleGroups(groups: readonly ModifierGroup[] | undefined): ModifierGroup[] {
  return [...(groups ?? [])]
    .filter((g) => g.isActive !== false)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.menuModifierGroupId - b.menuModifierGroupId)
    .map((g) => ({
      ...g,
      options: [...g.options].filter((o) => o.isActive !== false).sort((a, b) => a.sortOrder - b.sortOrder || a.menuModifierOptionId - b.menuModifierOptionId),
    }))
    .filter((g) => g.options.length > 0);
}

/** What a required group gets when nothing is chosen: its default. Optional groups start empty. */
export function defaultSelection(groups: readonly ModifierGroup[]): number[] {
  return groups.flatMap((g) => {
    if (g.minSelect < 1) return [];
    const d = g.options.find((o) => o.isDefault) ?? null;
    return d ? [d.menuModifierOptionId] : [];
  });
}

/** Tap on an option: a single-choice group swaps, a multi-choice group toggles up to its maximum. */
export function toggleOption(group: ModifierGroup, selected: readonly number[], optionId: number): number[] {
  const inGroup = new Set(group.options.map((o) => o.menuModifierOptionId));
  const others = selected.filter((id) => !inGroup.has(id));
  const mine = selected.filter((id) => inGroup.has(id));
  if (group.maxSelect === 1) {
    // a required single choice cannot be emptied; an optional one can
    if (mine.includes(optionId)) return group.minSelect >= 1 ? [...selected] : others;
    return [...others, optionId];
  }
  if (mine.includes(optionId)) return [...others, ...mine.filter((id) => id !== optionId)];
  if (mine.length >= group.maxSelect) return [...selected];
  return [...others, ...mine, optionId];
}

/** Why this choice cannot be ordered, or null when it is fine. */
export function selectionProblem(groups: readonly ModifierGroup[], selected: readonly number[]): string | null {
  for (const g of groups) {
    const n = g.options.filter((o) => selected.includes(o.menuModifierOptionId)).length;
    if (n < g.minSelect) return `Choose a ${g.name}.`;
    if (n > g.maxSelect) return g.maxSelect === 1 ? `Choose only one ${g.name}.` : `Choose at most ${g.maxSelect} for ${g.name}.`;
  }
  return null;
}

/** The chosen options as cart options, in display order, priced for this ticket. */
export function chosenOptions(groups: readonly ModifierGroup[], selected: readonly number[], app: AppTerms | null): CartOption[] {
  return groups.flatMap((g) =>
    g.options
      .filter((o) => selected.includes(o.menuModifierOptionId))
      .map((o) => ({ menuModifierOptionId: o.menuModifierOptionId, groupName: g.name, name: o.name, extraPrice: ticketPrice(o.extraPrice, app) })),
  );
}
