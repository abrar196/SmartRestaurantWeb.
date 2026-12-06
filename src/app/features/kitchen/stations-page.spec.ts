import { KitchenStation } from '../../core/api/api.models';
import { stationError } from './stations-page';

const existing: KitchenStation[] = [
  { kitchenStationId: 1, name: 'Main Kitchen', targetPrepMinutes: 20, displayOrder: 1, isActive: true },
  { kitchenStationId: 2, name: 'Beverage Bar', targetPrepMinutes: 5, displayOrder: 2, isActive: true },
];

describe('stationError', () => {
  it('accepts a new station', () => {
    expect(stationError({ name: 'Tandoor', targetPrepMinutes: 15, isActive: true }, existing)).toBeNull();
  });

  it('refuses an empty or duplicate name (case and spaces ignored)', () => {
    expect(stationError({ name: '  ', targetPrepMinutes: 15, isActive: true }, existing)).toMatch(/name/);
    expect(stationError({ name: ' main kitchen ', targetPrepMinutes: 15, isActive: true }, existing)).toMatch(/already exists/);
  });

  it('keeps the target time within 1–240 whole minutes', () => {
    expect(stationError({ name: 'Grill', targetPrepMinutes: 0, isActive: true }, existing)).toMatch(/1–240/);
    expect(stationError({ name: 'Grill', targetPrepMinutes: 241, isActive: true }, existing)).toMatch(/1–240/);
    expect(stationError({ name: 'Grill', targetPrepMinutes: 7.5, isActive: true }, existing)).toMatch(/1–240/);
  });
});
