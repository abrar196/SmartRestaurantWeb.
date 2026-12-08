import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { CreateExpenseRequest } from '../../core/api/api.models';
import { FinanceApiService } from '../../core/api/finance-api.service';
import { TODAY, createPage, keysSent, lostReply } from '../../testing/page-harness';
import { ExpensesPage } from './expenses-page';

describe('ExpensesPage retry key', () => {
  let page: ExpensesPage;
  let createExpense: ReturnType<typeof vi.fn>;
  const saved = (body: CreateExpenseRequest) => of({ expenseId: 1, ...body, isVoided: false, createdAt: `${TODAY}T06:00:00` });
  const keys = () => keysSent(createExpense, ([body]) => (body as CreateExpenseRequest).idempotencyKey);

  const fill = (amount = 500) => {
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
