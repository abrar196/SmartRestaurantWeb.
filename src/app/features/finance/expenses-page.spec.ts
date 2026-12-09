import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { CreateExpenseRequest, Expense } from '../../core/api/api.models';
import { FinanceApiService } from '../../core/api/finance-api.service';
import { TODAY, createPage, keysSent, lostReply } from '../../testing/page-harness';
import { ExpensesPage, vatInside } from './expenses-page';

describe('ExpensesPage retry key', () => {
  let page: ExpensesPage;
  let createExpense: ReturnType<typeof vi.fn>;
  const saved = (body: CreateExpenseRequest) =>
    of({ expenseId: 1, ...body, status: 'Approved', isVoided: false, createdAt: `${TODAY}T06:00:00` });
  const keys = () => keysSent(createExpense, ([body]) => (body as CreateExpenseRequest).idempotencyKey);

  const fill = (amount = 500) => {
    page.form.payeeName = 'Titas Gas';
    page.form.description = 'Gas bill';
    page.form.amount = amount;
  };

  beforeEach(() => {
    createExpense = vi.fn();
    ({ page } = createPage(ExpensesPage, [
      { provide: FinanceApiService, useValue: { listExpenses: vi.fn(() => of([])), createExpense } },
    ]));
    TestBed.tick();
  });

  it('sends the same key when the same expense is retried after a lost reply', () => {
    createExpense.mockReturnValueOnce(lostReply()).mockImplementationOnce(saved);
    fill();
    page.add();
    page.add();
    const [first, retry] = keys();
    expect(first).toBeTruthy();
    expect(retry).toBe(first);
  });

  it('sends a new key for the next expense after a success, even with the same details', () => {
    createExpense.mockImplementation(saved);
    fill();
    page.add();
    fill();
    page.add();
    const [first, second] = keys();
    expect(second).not.toBe(first);
  });

  it('sends a new key when the expense is changed before retrying', () => {
    createExpense.mockReturnValueOnce(lostReply()).mockImplementationOnce(saved);
    fill(500);
    page.add();
    fill(550);
    page.add();
    const [first, changed] = keys();
    expect(changed).not.toBe(first);
  });
});

describe('ExpensesPage process', () => {
  let page: ExpensesPage;
  let listExpenses: ReturnType<typeof vi.fn>;
  let createExpense: ReturnType<typeof vi.fn>;

  const row = (over: Partial<Expense>): Expense => ({
    expenseId: 1, category: 'Utilities', payeeName: 'Titas Gas', payeePhone: null, description: 'Gas bill', invoiceNumber: null,
    amount: 1150, vatAmount: 150, netAmount: 1000, vatChallanNumber: 'M63-1', notes: null, expenseDate: TODAY, paymentMethod: 'Cash',
    paidFromCashDrawer: true, referenceNumber: null, recordedById: 7, recordedByName: 'Rahim', createdAt: `${TODAY}T06:00:00`,
    status: 'Approved', reviewedByName: null, reviewedAt: null, reviewNote: null, isVoided: false, voidedAt: null, voidReason: null, ...over,
  });

  beforeEach(() => {
    listExpenses = vi.fn((_f: string | null, _t: string | null, opts: { status?: string }) =>
      of(opts?.status === 'Pending'
        ? [row({ expenseId: 9, status: 'Pending', amount: 8000, vatAmount: 0, payeeName: 'Printer shop' })]
        : [row({}), row({ expenseId: 2, status: 'Rejected', amount: 500, vatAmount: 0 }), row({ expenseId: 3, isVoided: true, amount: 200 })]));
    createExpense = vi.fn();
    ({ page } = createPage(ExpensesPage, [{ provide: FinanceApiService, useValue: { listExpenses, createExpense } }]));
    TestBed.tick();
  });

  it('works out the VAT inside a VAT-inclusive total', () => {
    expect(vatInside(1150, 15)).toBe(150);
    expect(vatInside(1075, 7.5)).toBe(75);
    page.form.amount = 1150;
    page.setVatRate(15);
    expect(page.form.vatAmount).toBe(150);
    expect(page.netAmount()).toBe(1000);
  });

  it('needs who was paid, and VAT below the total', () => {
    page.form.description = 'Gas bill';
    page.form.amount = 100;
    expect(page.formError()).toMatch(/Who was paid/);
    page.form.payeeName = 'Titas Gas';
    page.form.vatAmount = 100;
    expect(page.formError()).toMatch(/VAT must be less/);
    page.form.vatAmount = 0;
    page.form.vatChallanNumber = 'M63-1';
    expect(page.formError()).toMatch(/VAT shown on the challan/);
    page.form.vatChallanNumber = '';
    expect(page.formError()).toBeNull();
  });

  it('adds up only approved, non-voided expenses and lists waiting ones separately', () => {
    expect(page.total()).toBe(1150);
    expect(page.vatTotal()).toBe(150);
    expect(page.pending().map((e) => e.expenseId)).toEqual([9]);
    expect(page.pendingTotal()).toBe(8000);
    expect(page.payees()).toContain('Printer shop');
  });

  it('sends payee, VAT, challan and notes to the API', () => {
    createExpense.mockImplementation((body: CreateExpenseRequest) => of(row({ payeeName: body.payeeName, status: 'Pending' })));
    Object.assign(page.form, { payeeName: ' Titas Gas ', description: 'Gas bill', amount: 1150, vatAmount: 150, vatChallanNumber: 'M63-1', notes: 'Nov' });
    page.add();
    const body = createExpense.mock.calls[0][0] as CreateExpenseRequest;
    expect(body).toMatchObject({ payeeName: 'Titas Gas', vatAmount: 150, vatChallanNumber: 'M63-1', notes: 'Nov', payeePhone: null });
  });
});
