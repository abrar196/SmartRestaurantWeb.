import { of } from 'rxjs';
import { RecordDeliveryPayoutRequest } from '../../core/api/api.models';
import { DeliveryAppsApiService } from '../../core/api/delivery-apps-api.service';
import { createPage, keysSent, lostReply } from '../../testing/page-harness';
import { DeliveryAppsPage } from './delivery-apps-page';

describe('DeliveryAppsPage payout retry key', () => {
  let page: DeliveryAppsPage;
  let recordPayout: ReturnType<typeof vi.fn>;
  const recorded = () => of({ platformName: 'Foodpanda', orderCount: 4, difference: 0 });
  const keys = () => keysSent(recordPayout, ([body]) => (body as RecordDeliveryPayoutRequest).idempotencyKey);

  const enter = (amount = 4200) => {
    page.openPayout(1);
    page.payoutForm.amount = amount;
  };

  beforeEach(() => {
    recordPayout = vi.fn();
    ({ page } = createPage(DeliveryAppsPage, [
      {
        provide: DeliveryAppsApiService,
        useValue: {
          platforms: vi.fn(() => of([{ deliveryPlatformId: 1, name: 'Foodpanda' }])),
          status: vi.fn(() => of({ enabled: true })),
          summary: vi.fn(() => of([])),
          orders: vi.fn(() => of({ items: [], totalCount: 0 })),
          payouts: vi.fn(() => of([])),
          previewPayout: vi.fn(() => of({ orderCount: 4, expected: 4200 })),
          recordPayout,
        },
      },
    ]));
  });

  it('sends the same key when the same payout is retried after a lost reply', () => {
    recordPayout.mockReturnValueOnce(lostReply()).mockImplementationOnce(recorded);
    enter();
    page.recordPayout();
    page.recordPayout();
    const [first, retry] = keys();
    expect(first).toBeTruthy();
    expect(retry).toBe(first);
  });

  it('sends a new key for the next payout after a success, even with the same details', () => {
    recordPayout.mockImplementation(recorded);
    enter();
    page.recordPayout();
    enter();
    page.recordPayout();
    const [first, second] = keys();
    expect(second).not.toBe(first);
  });

  it('sends a new key when the payout is changed before retrying', () => {
    recordPayout.mockReturnValueOnce(lostReply()).mockImplementationOnce(recorded);
    enter(4200);
    page.recordPayout();
    page.payoutForm.amount = 4150;
    page.recordPayout();
    const [first, changed] = keys();
    expect(changed).not.toBe(first);
  });
});
