import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { CloseDayRequest } from '../../core/api/api.models';
import { FinanceApiService } from '../../core/api/finance-api.service';
import { OfflineService } from '../../core/offline/offline.service';
import { TODAY, createPage, keysSent, lostReply } from '../../testing/page-harness';
import { CashClosePage } from './cash-close-page';

describe('CashClosePage retry key', () => {
  let page: CashClosePage;
  let closeDay: ReturnType<typeof vi.fn>;
  const closed = (body: CloseDayRequest) => of({ businessDate: body.businessDate, countedCash: body.countedCash });
  const keys = () => keysSent(closeDay, ([body]) => (body as CloseDayRequest).idempotencyKey);

  beforeEach(() => {
    sessionStorage.clear();
    closeDay = vi.fn();
    ({ page } = createPage(CashClosePage, [
      {
        provide: FinanceApiService,
        useValue: { preview: vi.fn(() => of(null)), listCloses: vi.fn(() => of({ items: [] })), getClose: vi.fn(), closeDay },
      },
      { provide: OfflineService, useValue: {} },
    ]));
    // Let the day effect restore the (empty) draft before counting.
    TestBed.tick();
    page.manualTotal.set(12_500);
  });

  it('sends the same key when the close is retried after a lost reply', () => {
    closeDay.mockReturnValueOnce(lostReply()).mockImplementationOnce(closed);
    page.closeDay();
    page.closeDay();
    const [first, retry] = keys();
    expect(first).toBeTruthy();
    expect(retry).toBe(first);
    expect(page.saved()?.businessDate).toBe(TODAY);
  });

  it('sends a new key after a success', () => {
    closeDay.mockImplementation(closed);
    page.closeDay();
    page.closeDay();
    const [first, second] = keys();
    expect(second).not.toBe(first);
  });

  it('sends a new key when the count is changed before retrying', () => {
    closeDay.mockReturnValueOnce(lostReply()).mockImplementationOnce(closed);
    page.closeDay();
    page.manualTotal.set(12_400);
    page.closeDay();
    const [first, changed] = keys();
    expect(changed).not.toBe(first);
  });
});
