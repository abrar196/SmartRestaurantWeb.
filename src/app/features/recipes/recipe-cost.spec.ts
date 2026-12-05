import { Recipe } from '../../core/api/api.models';
import { foodCostPercent, lineCost, portionCost, splitVersions } from './recipe-cost';

const v = (versionNumber: number, isActive: boolean, approvedAt: string | null = null) => ({ versionNumber, isActive, approvedAt }) as Recipe;

describe('recipe cost', () => {
  it('matches the API cost formula with waste', () => {
    // 0.25 kg hilsa, 25% cleaning loss, ৳1200/kg
    expect(lineCost(0.25, 25, 1200)).toBe(375);
    expect(portionCost([{ quantityPerPortion: 0.25, wastePercent: 25, unitCost: 1200 }, { quantityPerPortion: 0.02, wastePercent: 0, unitCost: 210 }])).toBe(379.2);
  });

  it('works out food cost %', () => {
    expect(foodCostPercent(120, 400)).toBe(30);
    expect(foodCostPercent(10, 0)).toBeNull();
  });

  it('finds the active and waiting versions', () => {
    expect(splitVersions([])).toEqual({ active: null, pending: null });
    const a = v(1, true, '2026-01-01T00:00:00');
    const p = v(2, false);
    expect(splitVersions([a, p])).toEqual({ active: a, pending: p });
    // An older replaced version is not "pending".
    const old = v(1, false, '2026-01-01T00:00:00');
    const cur = v(2, true, '2026-02-01T00:00:00');
    expect(splitVersions([old, cur])).toEqual({ active: cur, pending: null });
  });
});
