import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { StockLevel } from '../../core/api/api.models';
import { InventoryApiService } from '../../core/api/inventory-api.service';
import { createPage, keysSent, lostReply } from '../../testing/page-harness';
import { WastePage } from './waste-page';

const milk = { ingredientId: 9, ingredientName: 'Milk', ingredientNameBn: null, unit: 'Litre', quantityAvailable: 10 } as unknown as StockLevel;

describe('WastePage retry key', () => {
  let page: WastePage;
  let recordWaste: ReturnType<typeof vi.fn>;
  const recorded = () => of({ wasteRecordId: 3, ingredientName: 'Milk', unit: 'Litre', quantity: 2, costAmount: 200 });
  const keys = () => keysSent(recordWaste, (args) => args[4] as string);

  const enter = (quantity = 2) => {
    page.ingredientId = milk.ingredientId;
    page.quantity = quantity;
    page.reason = 'Spoiled';
  };

  beforeEach(async () => {
    recordWaste = vi.fn();
    ({ page } = createPage(WastePage, [
      { provide: InventoryApiService, useValue: { listStock: vi.fn(() => of([milk])), listWaste: vi.fn(() => of([])), recordWaste } },
    ]));
    TestBed.tick();
    // The first load (which fills the ingredient list) starts on a microtask.
    await Promise.resolve();
    expect(page.items().length).toBe(1);
  });

  it('sends the same key when the same waste is retried after a lost reply', () => {
    recordWaste.mockReturnValueOnce(lostReply()).mockImplementationOnce(recorded);
    enter();
    page.record();
    page.record();
    const [first, retry] = keys();
    expect(first).toBeTruthy();
    expect(retry).toBe(first);
  });

  it('sends a new key for the next entry after a success, even with the same details', () => {
    recordWaste.mockImplementation(recorded);
    enter();
    page.record();
    enter();
    page.record();
    const [first, second] = keys();
    expect(second).not.toBe(first);
  });

  it('sends a new key when the entry is changed before retrying', () => {
    recordWaste.mockReturnValueOnce(lostReply()).mockImplementationOnce(recorded);
    enter(2);
    page.record();
    page.quantity = 3;
    page.record();
    const [first, changed] = keys();
    expect(changed).not.toBe(first);
  });
});
