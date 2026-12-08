import { of } from 'rxjs';
import { PurchaseOrder } from '../../core/api/api.models';
import { InventoryApiService } from '../../core/api/inventory-api.service';
import { PurchasingApiService } from '../../core/api/purchasing-api.service';
import { createPage, keysSent, lostReply } from '../../testing/page-harness';
import { PurchasingPage } from './purchasing-page';

const order = {
  purchaseOrderId: 11,
  poNumber: 'PO-11',
  supplierId: 2,
  supplierName: 'Karwan Bazar Traders',
  status: 'Ordered',
  supplierInvoiceNumber: null,
  orderDate: '2026-12-07T05:00:00',
  amountDue: 0,
  lines: [{ purchaseOrderLineId: 21, ingredientId: 4, ingredientName: 'Rice', quantity: 50, receivedQuantity: 0, unitCost: 80 }],
} as unknown as PurchaseOrder;

describe('PurchasingPage goods received retry key', () => {
  let page: PurchasingPage;
  let receive: ReturnType<typeof vi.fn>;
  const received = () => of({ ...order, status: 'PartiallyReceived' });
  const keys = () => keysSent(receive, (args) => args[3] as string);

  const enter = (quantity = 20) => {
    page.openReceive(order);
    page.receiveLines[0]!.now = quantity;
  };

  beforeEach(() => {
    receive = vi.fn();
    ({ page } = createPage(PurchasingPage, [
      {
        provide: PurchasingApiService,
        useValue: { listOrders: vi.fn(() => of([])), listUnpaid: vi.fn(() => of([])), listSuppliers: vi.fn(() => of([])), receive },
      },
      { provide: InventoryApiService, useValue: { listIngredients: vi.fn(() => of([])) } },
    ]));
  });

  it('sends the same key when the same delivery is retried after a lost reply', () => {
    receive.mockReturnValueOnce(lostReply()).mockImplementationOnce(received);
    enter();
    page.saveReceive();
    page.saveReceive();
    const [first, retry] = keys();
    expect(first).toBeTruthy();
    expect(retry).toBe(first);
  });

  it('sends a new key for the next delivery after a success, even with the same quantities', () => {
    receive.mockImplementation(received);
    enter();
    page.saveReceive();
    enter();
    page.saveReceive();
    const [first, second] = keys();
    expect(second).not.toBe(first);
  });

  it('sends a new key when the delivery is changed before retrying', () => {
    receive.mockReturnValueOnce(lostReply()).mockImplementationOnce(received);
    enter(20);
    page.saveReceive();
    page.receiveLines[0]!.now = 25;
    page.saveReceive();
    const [first, changed] = keys();
    expect(changed).not.toBe(first);
  });
});
