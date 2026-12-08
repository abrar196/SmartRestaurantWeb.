import { RetryKey } from './retry-key';

describe('RetryKey', () => {
  it('gives the same key to an identical retry', () => {
    const k = new RetryKey();
    expect(k.for({ amount: 100, note: 'rent' })).toBe(k.for({ amount: 100, note: 'rent' }));
  });

  it('gives a new key when the request changes', () => {
    const k = new RetryKey();
    expect(k.for({ amount: 100 })).not.toBe(k.for({ amount: 150 }));
  });

  it('gives a new key after a success, even for the same request', () => {
    const k = new RetryKey();
    const first = k.for({ amount: 100 });
    k.done();
    expect(k.for({ amount: 100 })).not.toBe(first);
  });
});
