import { Recipe } from '../../core/api/api.models';

/** Same formula as RecipeService.Cost: quantity × (1 + waste%) × unit cost, rounded to paisa. */
export function lineCost(quantityPerPortion: number, wastePercent: number, unitCost: number): number {
  return Math.round(quantityPerPortion * (1 + wastePercent / 100) * unitCost * 100) / 100;
}

export function portionCost(lines: { quantityPerPortion: number; wastePercent: number; unitCost: number }[]): number {
  const raw = lines.reduce((s, l) => s + l.quantityPerPortion * (1 + l.wastePercent / 100) * l.unitCost, 0);
  return Math.round(raw * 100) / 100;
}

/** Food cost as % of the menu price (price excludes VAT and service charge). Null without a price. */
export function foodCostPercent(cost: number, price: number): number | null {
  return price > 0 ? Math.round((cost / price) * 1000) / 10 : null;
}

/** The version orders use, and a newer one waiting for approval (if any). */
export function splitVersions(versions: Recipe[]): { active: Recipe | null; pending: Recipe | null } {
  const active = versions.find((v) => v.isActive) ?? null;
  const newest = [...versions].sort((a, b) => b.versionNumber - a.versionNumber)[0] ?? null;
  const pending = newest && !newest.isActive && !newest.approvedAt && (!active || newest.versionNumber > active.versionNumber) ? newest : null;
  return { active, pending };
}
