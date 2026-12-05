import { countTotal, expectedCash, varianceOf } from './cash-count';

describe('cash count', () => {
  it('adds up notes and ignores bad input', () => {
    expect(countTotal({ 1000: 3, 500: 1, 100: 2, 5: 1, 1: 4 })).toBe(3709);
    expect(countTotal({ 1000: -2, 500: 1.7 })).toBe(500);
    expect(countTotal({})).toBe(0);
  });

  it('computes expected cash like the API, rounded to paisa', () => {
    expect(expectedCash(2000, 15450.5, 300, 1200.25)).toBe(15950.25);
    expect(expectedCash(0.1, 0.2, 0, 0)).toBe(0.3);
  });

  it('labels short, over and balanced', () => {
    expect(varianceOf(15900, 15950.25)).toEqual({ amount: -50.25, kind: 'short' });
    expect(varianceOf(16000, 15950.25)).toEqual({ amount: 49.75, kind: 'over' });
    expect(varianceOf(0.3, 0.1 + 0.2)).toEqual({ amount: 0, kind: 'balanced' });
  });
});
