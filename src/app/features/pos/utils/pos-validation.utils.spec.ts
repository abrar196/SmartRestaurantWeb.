import { emptyPaymentForm } from '../models/pos-payment.models';
import { cashSuggestions, changeDue, deliveryProblem, discountProblem, isBdMobile, paymentProblem } from './pos-validation.utils';

const bill = { balanceDue: 1265, status: 'Open' as const };

describe('pos validation', () => {
  it('accepts Bangladesh mobile numbers like the server', () => {
    expect(isBdMobile('01712345678')).toBe(true);
    expect(isBdMobile('+8801712345678')).toBe(true);
    expect(isBdMobile('017-1234-5678')).toBe(true);
    expect(isBdMobile('01212345678')).toBe(false);
    expect(isBdMobile('0171234567')).toBe(false);
  });

  it('needs name, a valid phone and address for delivery', () => {
    const ok = { contactName: 'Rahim', contactPhone: '01712345678', deliveryAddress: 'Road 5', isCashOnDelivery: true };
    expect(deliveryProblem(ok)).toBeNull();
    expect(deliveryProblem({ ...ok, deliveryAddress: ' ' })).toContain('name, phone and address');
    expect(deliveryProblem({ ...ok, contactPhone: '12345' })).toContain('valid Bangladesh mobile');
  });

  it('checks the payment like the server', () => {
    expect(paymentProblem(emptyPaymentForm(1265), bill, false)).toBeNull();
    expect(paymentProblem(emptyPaymentForm(2000), bill, false)).toContain('more than the balance');
    expect(paymentProblem({ ...emptyPaymentForm(500), tendered: 400 }, bill, false)).toContain('less than the amount');
    expect(paymentProblem(emptyPaymentForm(500, 'Bkash'), bill, false)).toContain('TrxID');
    expect(paymentProblem({ ...emptyPaymentForm(500, 'Bkash'), referenceNumber: '9AB7' }, bill, false)).toBeNull();
    expect(paymentProblem({ ...emptyPaymentForm(500, 'Card'), bankName: 'City', cardLast4: '12' }, bill, false)).toContain('last 4');
    expect(paymentProblem(emptyPaymentForm(500, 'DeliveryApp'), bill, false)).toContain('Foodpanda');
    expect(paymentProblem(emptyPaymentForm(500), { ...bill, status: 'Paid' }, false)).toContain('cannot take more');
  });

  it('works out change and quick cash amounts', () => {
    expect(changeDue({ method: 'Cash', amount: 1265, tendered: 1500 })).toBe(235);
    expect(changeDue({ method: 'Card', amount: 1265, tendered: 1500 })).toBe(0);
    expect(cashSuggestions(1265)).toEqual([1265, 1300, 1500, 2000]);
    expect(cashSuggestions(0)).toEqual([]);
  });

  it('takes either a percent or an amount, with a reason', () => {
    expect(discountProblem({ percent: 10, amount: null, reason: 'Regular guest' }, 1000)).toBeNull();
    expect(discountProblem({ percent: 10, amount: 50, reason: 'x' }, 1000)).toContain('either');
    expect(discountProblem({ percent: null, amount: 1200, reason: 'x' }, 1000)).toContain('more than the subtotal');
    expect(discountProblem({ percent: 5, amount: null, reason: '' }, 1000)).toContain('reason');
  });
});
