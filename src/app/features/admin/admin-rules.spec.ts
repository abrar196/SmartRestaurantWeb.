import {
  auditChanges, businessDayStartUtc, fromTimeInput, groupPermissions, openHours, permissionLabel, timeLabel, toTimeInput, validateSetting,
} from './admin-rules';

describe('admin rules', () => {
  it('groups permissions by area and labels them', () => {
    const g = groupPermissions([
      { permissionId: 1, code: 'bill.void', description: null },
      { permissionId: 2, code: 'order.create', description: null },
      { permissionId: 3, code: 'payment.refund', description: null },
      { permissionId: 4, code: 'mystery.thing', description: null },
    ]);
    expect(g.map((x) => x.label)).toEqual(['Orders', 'Bills', 'Payments', 'Other']);
    expect(permissionLabel('bill.discount_any')).toBe('Discount any');
  });

  it('validates settings like the API, and whole minutes too', () => {
    expect(validateSetting('percent', '15')).toBeNull();
    expect(validateSetting('percent', '101')).not.toBeNull();
    expect(validateSetting('percent', '')).not.toBeNull();
    expect(validateSetting('minutes', '5')).toBeNull();
    expect(validateSetting('minutes', '5.5')).not.toBeNull();
    expect(validateSetting('days', '30, 15,7')).toBeNull();
    expect(validateSetting('days', '30;15')).not.toBeNull();
  });

  it('starts a business day at 04:00 Dhaka', () => {
    expect(businessDayStartUtc('2027-01-01')).toBe('2026-12-31T22:00:00Z');
  });

  it('handles times and late closing', () => {
    expect(toTimeInput('23:30:00')).toBe('23:30');
    expect(fromTimeInput('09:05')).toBe('09:05:00');
    expect(timeLabel('00:15:00')).toBe('12:15 AM');
    expect(timeLabel('12:00:00')).toBe('12:00 PM');
    expect(openHours('11:00:00', '01:00:00')).toBe(14);
    expect(openHours('10:00:00', '10:00:00')).toBe(24);
  });

  it('shows only the fields that changed', () => {
    expect(auditChanges('{"FullName":"Rahim","IsActive":true}', '{"FullName":"Rahim","IsActive":false}')).toEqual([
      { field: 'IsActive', before: 'true', after: 'false' },
    ]);
    expect(auditChanges('15', '7.5')).toEqual([{ field: 'value', before: '15', after: '7.5' }]);
    expect(auditChanges(null, null)).toEqual([]);
  });
});

import { passwordStrength } from './account-page';
import { generatePassword } from './employees-page';

describe('passwords', () => {
  it('rates strength for the hint', () => {
    expect(passwordStrength('short').score).toBe(0);
    expect(passwordStrength('abcdefgh').score).toBe(1);
    expect(passwordStrength('Abcdefg1').score).toBe(2);
    expect(passwordStrength('Abcdefgh123!').score).toBe(3);
  });

  it('generates a strong password', () => {
    const p = generatePassword();
    expect(p).toHaveLength(12);
    expect(passwordStrength(p).score).toBeGreaterThanOrEqual(2);
  });
});
