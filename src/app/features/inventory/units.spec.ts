import { formatQty, stockFill } from './units';

describe('inventory units', () => {
  it('formats quantities without trailing zeros', () => {
    expect(formatQty(12.5, 'Kilogram')).toBe('12.5 kg');
    expect(formatQty(3, 'Hali')).toBe('3 hali');
    expect(formatQty(0.1 + 0.2, 'Litre')).toBe('0.3 L');
    expect(formatQty(1250, 'Gram')).toBe('1,250 g');
  });

  it('scales the stock bar against twice the reorder level', () => {
    expect(stockFill(0, 10)).toBe(0);
    expect(stockFill(10, 10)).toBe(50);
    expect(stockFill(50, 10)).toBe(100);
    expect(stockFill(3, 0)).toBe(100);
  });
});
