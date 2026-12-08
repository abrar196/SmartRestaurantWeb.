import { of } from 'rxjs';
import { StockLevel } from '../../core/api/api.models';
import { InventoryApiService } from '../../core/api/inventory-api.service';
import { createPage, keysSent, lostReply } from '../../testing/page-harness';
import { StockPage } from './stock-page';

const rice = {
  ingredientId: 4,
  ingredientName: 'Rice',
  unit: 'Kg',
  quantityOnHand: 20,
  quantityReserved: 0,
  quantityAvailable: 20,
  isLow: false,
} as unknown as StockLevel;

describe('StockPage retry key', () => {
  let page: StockPage;
  let adjust: ReturnType<typeof vi.fn>;
  const updated = () => of({ ...rice, quantityOnHand: 18 });
  const keys = () => keysSent(adjust, (args) => args[3] as string);

  const count = (counted = 18) => {
    page.openAdjust(rice);
    page.counted = counted;
    page.reason = 'Weekly stock count';
  };

  beforeEach(() => {
    adjust = vi.fn();
    ({ page } = createPage(StockPage, [{ provide: InventoryApiService, useValue: { listStock: vi.fn(() => of([rice])), adjust } }]));
  });

  it('sends the same key when the same count is retried after a lost reply', () => {
    adjust.mockReturnValueOnce(lostReply()).mockImplementationOnce(updated);
    count();
    page.saveAdjust();
    page.saveAdjust();
    const [first, retry] = keys();
    expect(first).toBeTruthy();
    expect(retry).toBe(first);
  });

  it('sends a new key for the next count after a success, even with the same numbers', () => {
    adjust.mockImplementation(updated);
    count();
    page.saveAdjust();
    count();
    page.saveAdjust();
    const [first, second] = keys();
    expect(second).not.toBe(first);
  });

  it('sends a new key when the count is changed before retrying', () => {
    adjust.mockReturnValueOnce(lostReply()).mockImplementationOnce(updated);
    count(18);
    page.saveAdjust();
    page.counted = 17;
    page.saveAdjust();
    const [first, changed] = keys();
    expect(changed).not.toBe(first);
  });
});
