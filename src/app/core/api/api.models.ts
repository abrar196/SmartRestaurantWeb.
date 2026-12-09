// Hand-written from the API DTOs (RestaurantManagement.DTOs). Enums travel as strings (JsonStringEnumConverter).
// Replace with Swagger-generated types once client generation is set up.

// ---------- Common ----------
export interface PagedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

// ---------- Enums ----------
export type OrderType = 'DineIn' | 'Takeaway' | 'Delivery' | 'RoomService';
export type OrderSource = 'Waiter' | 'WalkIn' | 'Phone' | 'Facebook' | 'WhatsApp' | 'DeliveryApp' | 'Website' | 'QrTable' | 'OfflinePos';
export type OrderStatus = 'Draft' | 'Submitted' | 'Preparing' | 'Ready' | 'Served' | 'Cancelled';
export type OrderLineStatus = 'Pending' | 'Sent' | 'Preparing' | 'Ready' | 'Served' | 'Voided';
export type SpiceLevel = 'NoSpice' | 'Mild' | 'Medium' | 'Hot' | 'ExtraHot';
export type DeliveryStatus = 'Pending' | 'Assigned' | 'OutForDelivery' | 'Delivered' | 'Failed' | 'Cancelled';
export type TableStatus = 'Available' | 'Occupied' | 'Reserved' | 'Cleaning' | 'OutOfService';
export type GuestSessionStatus = 'Active' | 'Completed' | 'Cancelled';
export type TicketPriority = 'Normal' | 'Rush' | 'Vip';

// ---------- Menu (MenuResponse.cs, MenuItemResponse.cs) ----------
export interface MenuItem {
  menuItemId: number;
  menuCategoryId: number;
  kitchenStationId: number;
  itemCode: string;
  name: string;
  nameBn: string | null;
  description: string | null;
  price: number;
  prepMinutes: number;
  imageUrl: string | null;
  isOrderableNow: boolean;
  unavailableReason: string | null;
  /** Choices for this dish (size, add-ons), active only, in display order. Missing from older API versions. */
  modifierGroups?: ModifierGroup[];
}

/** A set of choices for a dish (Menu/ModifierDtos.cs). minSelect 1 = required (a default is pre-selected). */
export interface ModifierGroup {
  menuModifierGroupId: number;
  name: string;
  nameBn: string | null;
  minSelect: number;
  maxSelect: number;
  sortOrder: number;
  isActive: boolean;
  options: ModifierOption[];
}

export interface ModifierOption {
  menuModifierOptionId: number;
  name: string;
  nameBn: string | null;
  /** Added to the dish price (BDT, before VAT and service charge). */
  extraPrice: number;
  isDefault: boolean;
  sortOrder: number;
  isActive: boolean;
}

/** PUT body for a dish's modifier groups. Items without an id are added; groups/options left out are deactivated. */
export interface SaveModifierGroupsRequest {
  groups: {
    menuModifierGroupId?: number | null;
    name: string;
    nameBn?: string | null;
    minSelect: number;
    maxSelect: number;
    options: { menuModifierOptionId?: number | null; name: string; nameBn?: string | null; extraPrice: number; isDefault: boolean }[];
  }[];
}

export interface MenuCategory {
  menuCategoryId: number;
  name: string;
  nameBn: string | null;
  sortOrder: number;
  items: MenuItem[];
}

export interface Menu {
  outletId: number;
  generatedAt: string;
  categories: MenuCategory[];
}

// ---------- Floor (FloorDtos.cs) ----------
export interface RestaurantTable {
  restaurantTableId: number;
  sectionId: number;
  sectionName: string | null;
  tableNumber: string;
  capacity: number;
  status: TableStatus;
  currentSessionId: number | null;
  currentGuestCount: number | null;
  seatedSince: string | null;
}

export interface FloorSection {
  sectionId: number;
  name: string;
  isActive: boolean;
  tables: RestaurantTable[];
}

export interface Floor {
  outletId: number;
  sections: FloorSection[];
}

// ---------- Guest sessions (SessionDtos.cs) ----------
export interface OpenSessionRequest {
  reservationId?: number | null;
  guestCount: number;
  tableIds: number[];
  waiterId?: number | null;
  specialRequest?: string | null;
}

export interface SessionTable {
  restaurantTableId: number;
  tableNumber: string;
  assignedAt: string;
  releasedAt: string | null;
}

export interface WaiterAssignment {
  employeeId: number;
  fullName: string;
  startTime: string;
  endTime: string | null;
}

export interface GuestSession {
  guestSessionId: number;
  reservationId: number | null;
  guestCount: number;
  status: GuestSessionStatus;
  seatedAt: string;
  closedAt: string | null;
  specialRequest: string | null;
  tables: SessionTable[];
  waiters: WaiterAssignment[];
  orderCount: number;
  openBillId: number | null;
  /** Set when the session is a Foodpanda / Pathao order. */
  deliveryApp?: SessionDeliveryApp | null;
}

export interface SessionDeliveryApp {
  deliveryAppOrderId: number;
  platformName: string;
  platformOrderCode: string;
  customerName: string | null;
  priceMarkupPercent: number;
  roundPricesToWholeTaka: boolean;
  pickedUpAt: string | null;
}

// ---------- Delivery apps (Ordering/DeliveryAppDtos.cs) ----------
export type CommissionBase = 'FoodValue' | 'BillTotal';
export interface DeliveryPlatform {
  deliveryPlatformId: number;
  name: string;
  priceMarkupPercent: number;
  roundPricesToWholeTaka: boolean;
  commissionPercent: number;
  commissionBase: CommissionBase;
  fixedFeePerOrder: number;
  isActive: boolean;
}
export type SaveDeliveryPlatformRequest = Omit<DeliveryPlatform, 'deliveryPlatformId'>;
export interface DeliveryAppsStatus {
  enabled: boolean;
  platforms: DeliveryPlatform[];
}
export interface OpenDeliveryAppOrderRequest {
  deliveryPlatformId: number;
  platformOrderCode: string;
  customerName: string | null;
  riderName: string | null;
}
export type DeliveryAppOrderState = 'Open' | 'Paid' | 'Cancelled' | 'PaidOut';
export interface DeliveryAppOrder {
  deliveryAppOrderId: number;
  guestSessionId: number;
  deliveryPlatformId: number;
  platformName: string;
  platformOrderCode: string;
  customerName: string | null;
  riderName: string | null;
  createdAt: string;
  pickedUpAt: string | null;
  state: DeliveryAppOrderState;
  invoiceNumbers: string | null;
  priceMarkupPercent: number;
  commissionPercent: number;
  gross: number;
  commission: number;
  fee: number;
  expected: number;
  deliveryPayoutId: number | null;
}
export interface DeliveryPayoutPreview {
  deliveryPlatformId: number;
  platformName: string;
  periodFrom: string;
  periodTo: string;
  orderCount: number;
  gross: number;
  commission: number;
  fees: number;
  expected: number;
  orders: DeliveryAppOrder[];
}
export interface RecordDeliveryPayoutRequest {
  deliveryPlatformId: number;
  periodFrom: string;
  periodTo: string;
  receivedOn: string;
  amountReceived: number;
  reference: string | null;
  note: string | null;
  /** Same value on a retry: the server returns the first result instead of saving twice. */
  idempotencyKey?: string | null;
}
export interface DeliveryPayout {
  deliveryPayoutId: number;
  deliveryPlatformId: number;
  platformName: string;
  periodFrom: string;
  periodTo: string;
  receivedOn: string;
  orderCount: number;
  grossAmount: number;
  commissionAmount: number;
  feeAmount: number;
  expectedAmount: number;
  amountReceived: number;
  difference: number;
  reference: string | null;
  note: string | null;
  recordedByName: string | null;
  createdAt: string;
}
export interface DeliveryAppSummary {
  deliveryPlatformId: number;
  platformName: string;
  orders: number;
  gross: number;
  commission: number;
  fees: number;
  expected: number;
  paidOut: number;
  owed: number;
}

// ---------- Orders (Ordering/*.cs) ----------
export interface CreateModifierRequest {
  modifierText: string;
  isAllergy: boolean;
  removeBomLineId?: number | null;
}

export interface CreateOrderLineRequest {
  menuItemId: number;
  quantity: number;
  courseNumber: number;
  spiceLevel?: SpiceLevel | null;
  specialInstruction?: string | null;
  modifiers: CreateModifierRequest[];
  /** Chosen menu options; the server checks and prices them. Required groups left out get their default. */
  modifierOptionIds?: number[];
}

export interface DeliveryInfoRequest {
  contactName: string;
  contactPhone: string;
  deliveryAddress: string;
  area?: string | null;
  landmark?: string | null;
  isCashOnDelivery: boolean;
}

export interface CreateOrderRequest {
  guestSessionId: number;
  orderType: OrderType;
  source: OrderSource;
  /** New GUID per "Send order" click; reused on retry so a double click cannot create two orders. */
  idempotencyKey: string;
  specialInstruction?: string | null;
  delivery?: DeliveryInfoRequest | null;
  lines: CreateOrderLineRequest[];
}

export interface OrderModifier {
  modifierText: string;
  isAllergy: boolean;
  extraPrice: number;
}

export interface OrderLine {
  orderLineId: number;
  menuItemId: number;
  itemName: string;
  itemNameBn: string | null;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  courseNumber: number;
  status: OrderLineStatus;
  spiceLevel: SpiceLevel | null;
  specialInstruction: string | null;
  modifiers: OrderModifier[];
}

export interface DeliveryInfo {
  contactName: string;
  contactPhone: string;
  deliveryAddress: string;
  area: string | null;
  landmark: string | null;
  deliveryCharge: number;
  isCashOnDelivery: boolean;
  status: DeliveryStatus;
  riderName: string | null;
  riderPhone: string | null;
}

export interface Order {
  restaurantOrderId: number;
  orderNumber: string;
  guestSessionId: number;
  orderType: OrderType;
  source: OrderSource;
  status: OrderStatus;
  specialInstruction: string | null;
  createdAt: string;
  submittedAt: string | null;
  subtotal: number;
  delivery: DeliveryInfo | null;
  lines: OrderLine[];
}

// ---------- Kitchen (Kitchen/KitchenDtos.cs) ----------
export type KitchenTicketStatus = 'Received' | 'Accepted' | 'Preparing' | 'Ready' | 'Cancelled';
export type KitchenItemStatus = 'Received' | 'Preparing' | 'Ready' | 'Rejected';

export interface KitchenStation {
  kitchenStationId: number;
  name: string;
  targetPrepMinutes: number;
  displayOrder: number;
  isActive: boolean;
}

/** Mirrors KitchenStationRequest. Name unique per outlet; prep target 1–240 minutes. */
export interface KitchenStationRequest {
  name: string;
  targetPrepMinutes: number;
  displayOrder: number;
  isActive: boolean;
}

export interface KitchenTicketItem {
  kitchenTicketItemId: number;
  orderLineId: number;
  itemName: string;
  itemNameBn: string | null;
  quantity: number;
  status: KitchenItemStatus;
  spiceLevel: SpiceLevel | null;
  specialInstruction: string | null;
  modifiers: OrderModifier[];
  rejectReason: string | null;
}

export interface KitchenTicket {
  kitchenTicketId: number;
  ticketNumber: string;
  restaurantOrderId: number;
  orderNumber: string;
  orderType: OrderType;
  /** e.g. "T5"; null for takeaway and delivery. */
  tableNumbers: string | null;
  kitchenStationId: number;
  stationName: string;
  status: KitchenTicketStatus;
  priority: TicketPriority;
  createdAt: string;
  acceptedAt: string | null;
  readyAt: string | null;
  /** Worked out by the server so every screen agrees. */
  elapsedMinutes: number;
  targetPrepMinutes: number;
  isLate: boolean;
  items: KitchenTicketItem[];
}

// ---------- Alerts (Core/AlertDtos.cs) ----------
export type AlertType =
  | 'LowStock' | 'ExpiryNear' | 'ComplianceExpiry' | 'KitchenDelay' | 'OrderCancelled' | 'PaymentFailed' | 'Other'
  | 'GuestOrder' | 'GuestRequest' | 'OfflineSaleMismatch' | 'OfflineLateSale' | 'DeliveryPayoutMismatch';
export type AlertSeverity = 'Info' | 'Warning' | 'Critical';

export interface Alert {
  alertId: number;
  alertType: AlertType;
  severity: AlertSeverity;
  refType: string | null;
  refId: number | null;
  message: string;
  isRead: boolean;
  createdAt: string;
}

// ---------- Reports (Reports/SalesReportDtos.cs) ----------
export type PaymentMethod = 'Cash' | 'Card' | 'Bkash' | 'Nagad' | 'Rocket' | 'Upay' | 'OnlineGateway' | 'RoomCharge' | 'Voucher' | 'DeliveryApp';

export interface SalesReport {
  from: string;
  to: string;
  billCount: number;
  guestCount: number;
  subtotal: number;
  discountTotal: number;
  serviceChargeTotal: number;
  vatTotal: number;
  grandTotal: number;
  averageBill: number;
  byPaymentMethod: { method: PaymentMethod; paymentCount: number; amount: number }[];
  byOrderType: { orderType: OrderType; orderCount: number; amount: number }[];
  topItems: { menuItemId: number; itemName: string; itemNameBn: string | null; quantitySold: number; revenue: number; profit: number }[];
}

// ---------- Billing (Billing/*.cs) ----------
export type BillStatus = 'Open' | 'PartiallyPaid' | 'Paid' | 'Void';
export type PaymentStatus = 'Pending' | 'Completed' | 'Failed' | 'Refunded';

export interface Payment {
  paymentId: number;
  billId: number;
  method: PaymentMethod;
  status: PaymentStatus;
  amount: number;
  referenceNumber: string | null;
  bankName: string | null;
  cardLast4: string | null;
  roomNumber: string | null;
  cashierName: string | null;
  paidAt: string;
}

export interface BillLine {
  billLineId: number;
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface Bill {
  billId: number;
  /** VAT invoice number. */
  invoiceNumber: string;
  guestSessionId: number;
  status: BillStatus;
  hotelName: string | null;
  outletName: string | null;
  outletAddress: string | null;
  /** BIN printed on the VAT invoice. */
  bin: string | null;
  tableNumbers: string | null;
  subtotal: number;
  discountAmount: number;
  discountReason: string | null;
  bankOfferName: string | null;
  serviceChargeRate: number;
  serviceChargeAmount: number;
  vatRate: number;
  vatAmount: number;
  roundingAmount: number;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  createdAt: string;
  paidAt: string | null;
  lines: BillLine[];
  payments: Payment[];
}

export interface BillSummary {
  billId: number;
  invoiceNumber: string;
  status: BillStatus;
  tableNumbers: string | null;
  totalAmount: number;
  balanceDue: number;
  createdAt: string;
}

export interface TakePaymentRequest {
  billId: number;
  method: PaymentMethod;
  amount: number;
  /** New GUID per "Pay" click; reused on retry. */
  idempotencyKey: string;
  referenceNumber?: string | null;
  bankName?: string | null;
  /** Last 4 digits only. Never the full card number. */
  cardLast4?: string | null;
  roomNumber?: string | null;
}

export interface BankOffer {
  bankOfferId: number;
  bankName: string;
  cardNetwork: string;
  offerName: string;
  discountPercent: number;
  maxDiscountAmount: number;
  minBillAmount: number;
  validFrom: string;
  validTo: string;
  isActive: boolean;
}

// ---------- Reservations (Guests/ReservationDtos.cs) ----------
// TIME RULE: reserveTime is Dhaka wall-clock time without an offset, both ways (ReservationService.cs).
export type ReservationStatus = 'Pending' | 'Confirmed' | 'Seated' | 'Cancelled' | 'Completed' | 'NoShow';
export type ReservationSource = 'Phone' | 'Online' | 'WalkIn' | 'Facebook' | 'WhatsApp';

export interface Reservation {
  reservationId: number;
  customerId: number | null;
  contactName: string;
  contactPhone: string;
  partySize: number;
  /** Dhaka wall-clock, e.g. "2026-12-04T19:30:00". Do not parse as UTC. */
  reserveTime: string;
  source: ReservationSource;
  status: ReservationStatus;
  advanceDeposit: number;
  specialRequest: string | null;
  customerAllergyProfile: string | null;
  tables: { restaurantTableId: number; tableNumber: string; sectionName: string | null }[];
}

export interface ReservationRequest {
  customerId?: number | null;
  contactName: string;
  contactPhone: string;
  partySize: number;
  /** Dhaka wall-clock "yyyy-MM-ddTHH:mm:ss", no offset. */
  reserveTime: string;
  source?: ReservationSource;
  advanceDeposit?: number;
  specialRequest?: string | null;
  tableIds?: number[];
}

// ---------- Menu management (Menu/*.cs) ----------
/** [Flags] enum sent as names: "Saturday, Friday" or "All". Bangladesh week starts on Saturday. */
export type WeekDay = 'Saturday' | 'Sunday' | 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday';
export const WEEK_DAYS: WeekDay[] = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

export interface MenuSchedule {
  menuScheduleId: number;
  menuItemId: number;
  name: string;
  startDate: string | null;
  endDate: string | null;
  /** "HH:mm:ss" */
  startTime: string | null;
  endTime: string | null;
  days: string;
  isActive: boolean;
}

export interface MenuScheduleRequest {
  name: string;
  startDate: string | null;
  endDate: string | null;
  startTime: string | null;
  endTime: string | null;
  days: string;
  isActive: boolean;
}

export interface MenuItemRequest {
  menuCategoryId: number;
  kitchenStationId: number;
  /** Create only; the code cannot be changed later. */
  itemCode?: string;
  name: string;
  nameBn: string | null;
  description: string | null;
  price: number;
  prepMinutes: number;
  imageUrl: string | null;
  /** Update only. false = hide the item. */
  isActive?: boolean;
}

export interface MenuCategoryRequest {
  name: string;
  nameBn: string | null;
  sortOrder: number;
  /** Update only. false = hide the category. */
  isActive?: boolean;
}

// ---------- Customers (Guests/CustomerDtos.cs) ----------
export interface Customer {
  customerId: number;
  fullName: string;
  /** Stored normalised, e.g. 01712345678. */
  phone: string;
  email: string | null;
  allergyProfile: string | null;
  /** Counted by the API when a guest session is opened for the customer. */
  visitCount: number;
}

export interface CustomerRequest {
  fullName: string;
  phone: string;
  email: string | null;
  allergyProfile: string | null;
}

// ---------- Finance: expenses & daily cash close (Finance/FinanceDtos.cs) ----------
export type ExpenseCategory =
  | 'Rent' | 'Utilities' | 'Salary' | 'Maintenance' | 'Marketing' | 'Transport' | 'Cleaning' | 'Licence' | 'Packaging' | 'Other';
export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Utilities', 'Transport', 'Cleaning', 'Maintenance', 'Packaging', 'Marketing', 'Salary', 'Rent', 'Licence', 'Other',
];

/** Only Approved expenses count in the cash close, profit and loss and VAT report. */
export type ExpenseStatus = 'Approved' | 'Pending' | 'Rejected';

export interface Expense {
  expenseId: number;
  category: ExpenseCategory;
  /** Who was paid. Empty on entries saved before this field existed. */
  payeeName: string;
  payeePhone: string | null;
  description: string;
  /** The payee's bill / memo / invoice number. */
  invoiceNumber: string | null;
  /** Total paid, VAT included. */
  amount: number;
  /** VAT part of amount (input VAT). */
  vatAmount: number;
  /** amount - vatAmount. */
  netAmount: number;
  /** Mushak-6.3 VAT challan number. */
  vatChallanNumber: string | null;
  notes: string | null;
  /** Business date yyyy-MM-dd. */
  expenseDate: string;
  paymentMethod: PaymentMethod;
  paidFromCashDrawer: boolean;
  referenceNumber: string | null;
  recordedById: number;
  recordedByName: string;
  /** UTC without Z. */
  createdAt: string;
  status: ExpenseStatus;
  /** Null = approved automatically when recorded. */
  reviewedByName: string | null;
  /** UTC without Z. */
  reviewedAt: string | null;
  /** Approval note or rejection reason. */
  reviewNote: string | null;
  isVoided: boolean;
  voidedAt: string | null;
  voidReason: string | null;
}

export interface CreateExpenseRequest {
  category: ExpenseCategory;
  payeeName: string;
  payeePhone: string | null;
  description: string;
  invoiceNumber: string | null;
  /** Total paid, VAT included. */
  amount: number;
  /** VAT included in amount; 0 when the bill shows none. */
  vatAmount: number;
  vatChallanNumber: string | null;
  notes: string | null;
  /** Empty = today's business day. */
  expenseDate: string | null;
  paymentMethod: PaymentMethod;
  /** Cash only: came out of the till, so the cash close subtracts it. */
  paidFromCashDrawer: boolean;
  referenceNumber: string | null;
  /** Same value on a retry: the server returns the first result instead of saving twice. */
  idempotencyKey?: string | null;
}

export interface CashClosePreview {
  businessDate: string;
  alreadyClosed: boolean;
  suggestedOpeningCash: number;
  cashSales: number;
  cashRefunds: number;
  cashExpenses: number;
  /** Cash paid to suppliers out of the till (supplier payments and market purchases marked "from the cash drawer"). */
  cashSupplierPayments: number;
  nonCashSales: number;
  paidBillCount: number;
  openBillCount: number;
  /** Expenses of the day still waiting for approval: not in cashExpenses until approved. */
  pendingExpenseCount: number;
  pendingExpenseAmount: number;
  byPaymentMethod: { method: PaymentMethod; received: number; refunded: number; net: number }[];
}

export interface DailyCashClose {
  dailyCashCloseId: number;
  businessDate: string;
  openingCash: number;
  cashSales: number;
  cashRefunds: number;
  cashExpenses: number;
  cashSupplierPayments: number;
  expectedCash: number;
  countedCash: number;
  /** counted − expected: negative = short, positive = over. */
  variance: number;
  nonCashSales: number;
  paidBillCount: number;
  notes: string | null;
  closedByName: string;
  /** UTC without Z. */
  closedAt: string;
}

export interface CloseDayRequest {
  businessDate: string;
  /** null = the server uses the previous close's counted cash. */
  openingCash: number | null;
  countedCash: number;
  notes: string | null;
  /** Same value on a retry: the server returns the first result instead of saving twice. */
  idempotencyKey?: string | null;
}

// ---------- Inventory (Inventory/IngredientDtos.cs, StockDtos.cs) ----------
export type IngredientUnit = 'Kilogram' | 'Gram' | 'Litre' | 'Millilitre' | 'Piece' | 'Dozen' | 'Hali' | 'Packet' | 'Bunch';
export const INGREDIENT_UNITS: IngredientUnit[] = ['Kilogram', 'Gram', 'Litre', 'Millilitre', 'Piece', 'Dozen', 'Hali', 'Packet', 'Bunch'];

export interface Ingredient {
  ingredientId: number;
  ingredientCode: string;
  name: string;
  nameBn: string | null;
  category: string | null;
  unit: IngredientUnit;
  unitCost: number;
  reorderLevel: number;
  /** Comma separated, e.g. "peanut,milk". */
  allergenTags: string | null;
  supplierId: number | null;
  supplierName: string | null;
  isActive: boolean;
  /** True once used in stock, recipes, purchase orders or waste: the unit can no longer change. */
  unitLocked?: boolean;
}

export interface IngredientRequest {
  /** Required on create; on update optional and must stay unique. */
  ingredientCode?: string;
  name: string;
  nameBn: string | null;
  category: string | null;
  /** Required on create; on update refused once the ingredient is used. */
  unit?: IngredientUnit;
  /** Create: starting cost. Update: corrects the cost for the current outlet (purchase receipts still update it). */
  unitCost?: number;
  reorderLevel: number;
  allergenTags: string | null;
  supplierId: number | null;
  /** Update only. */
  isActive?: boolean;
}

export interface StockLevel {
  ingredientId: number;
  ingredientName: string;
  ingredientNameBn: string | null;
  category: string | null;
  unit: IngredientUnit;
  quantityOnHand: number;
  /** Held for orders not cooked yet. */
  quantityReserved: number;
  quantityAvailable: number;
  reorderLevel: number;
  /** API rule: reorderLevel > 0 and on-hand below it. */
  isLow: boolean;
}

export type StockTransactionType =
  | 'OpeningBalance' | 'PurchaseReceipt' | 'Consumption' | 'Waste' | 'Adjustment' | 'TransferIn' | 'TransferOut' | 'SupplierReturn';

export interface StockTransaction {
  stockTransactionId: number;
  ingredientId: number;
  ingredientName: string;
  transactionType: StockTransactionType;
  /** + in, − out. */
  quantity: number;
  unitCost: number;
  referenceType: string | null;
  referenceId: number | null;
  employeeName: string | null;
  notes: string | null;
  /** UTC without Z. */
  createdAt: string;
}

export type WasteReason = 'Expired' | 'Spoiled' | 'Overcooked' | 'Dropped' | 'CustomerReturn' | 'PrepLoss' | 'StaffMeal' | 'Complimentary';
export const WASTE_REASONS: WasteReason[] = ['Spoiled', 'Expired', 'Overcooked', 'Dropped', 'PrepLoss', 'CustomerReturn', 'StaffMeal', 'Complimentary'];

export interface WasteRecord {
  wasteRecordId: number;
  ingredientId: number;
  ingredientName: string;
  unit: IngredientUnit;
  quantity: number;
  reason: WasteReason;
  notes: string | null;
  costAmount: number;
  employeeName: string;
  /** UTC without Z. */
  createdAt: string;
}

export interface SupplierLite {
  supplierId: number;
  name: string;
}

// ---------- Purchasing (Purchasing/*.cs) ----------
export type PurchaseOrderStatus = 'Draft' | 'Ordered' | 'PartiallyReceived' | 'Received' | 'Cancelled';

export interface Supplier {
  supplierId: number;
  name: string;
  contactPerson: string | null;
  phone: string | null;
  address: string | null;
  leadTimeDays: number;
  /** 0 = pay on delivery. */
  creditDays: number;
  bin: string | null;
  halalCertificateNo: string | null;
  isActive: boolean;
  amountDue: number;
}

export type SupplierRequest = Omit<Supplier, 'supplierId' | 'amountDue'>;

export interface PurchaseOrderLine {
  purchaseOrderLineId: number;
  ingredientId: number;
  ingredientName: string;
  /** Always the ingredient's stock unit. */
  unit: IngredientUnit;
  quantity: number;
  receivedQuantity: number;
  unitCost: number;
  lineTotal: number;
}

export interface PurchaseOrder {
  purchaseOrderId: number;
  poNumber: string;
  supplierId: number;
  supplierName: string;
  status: PurchaseOrderStatus;
  isCashMarketPurchase: boolean;
  supplierInvoiceNumber: string | null;
  /** UTC without Z. */
  orderDate: string;
  /** Date the user picked (stored as sent). */
  expectedDeliveryDate: string | null;
  /** UTC without Z. */
  receivedDate: string | null;
  totalAmount: number;
  paidAmount: number;
  amountDue: number;
  notes: string | null;
  lines: PurchaseOrderLine[];
}

export interface CreatePurchaseOrderRequest {
  supplierId: number;
  expectedDeliveryDate: string | null;
  isCashMarketPurchase: boolean;
  /** Market purchase only: the cash came out of the till, so the cash close subtracts it. */
  paidFromCashDrawer?: boolean;
  supplierInvoiceNumber: string | null;
  notes: string | null;
  /** unit empty = the ingredient's own unit; the server converts. */
  lines: { ingredientId: number; quantity: number; unitCost: number; unit: IngredientUnit | null }[];
}

export interface SupplierLedger {
  supplierId: number;
  supplierName: string;
  from: string;
  to: string;
  openingBalance: number;
  totalDebits: number;
  totalCredits: number;
  closingBalance: number;
  entries: {
    /** UTC without Z. */
    dateUtc: string;
    type: 'Purchase' | 'Payment' | 'EarlierPayment' | string;
    purchaseOrderId: number;
    poNumber: string;
    debit: number;
    credit: number;
    balance: number;
    method: string | null;
    referenceNumber: string | null;
    notes: string | null;
  }[];
}

// ---------- Recipes (Recipe/RecipeDtos.cs) ----------
export interface BomLine {
  bomLineId: number;
  ingredientId: number;
  ingredientName: string;
  ingredientNameBn: string | null;
  unit: IngredientUnit;
  /** For ONE portion, in the ingredient's unit. */
  quantityPerPortion: number;
  /** Cleaning / cutting loss, 0–90. */
  wastePercent: number;
  isOptional: boolean;
  lineCost: number;
}

export interface Recipe {
  recipeId: number;
  menuItemId: number;
  menuItemName: string;
  versionNumber: number;
  yieldPortions: number;
  /** Only the approved, in-use version is active. A new version stays inactive until approved. */
  isActive: boolean;
  /** Cost of one portion. */
  computedCost: number;
  approvedByName: string | null;
  /** UTC without Z. */
  approvedAt: string | null;
  instructions: string | null;
  lines: BomLine[];
}

export interface CreateRecipeRequest {
  menuItemId: number;
  yieldPortions: number;
  instructions: string | null;
  lines: { ingredientId: number; quantityPerPortion: number; wastePercent: number; isOptional: boolean }[];
}

// ---------- Reports (Reports/*.cs, Finance/FinanceDtos.cs ProfitLoss) ----------
export interface ProfitLoss {
  from: string;
  to: string;
  /** Paid bills: subtotal − discounts (no VAT / service charge). */
  netSales: number;
  refunds: number;
  netRevenue: number;
  ingredientCost: number;
  wasteCost: number;
  costOfGoods: number;
  grossProfit: number;
  grossMarginPercent: number;
  operatingExpenses: number;
  expensesByCategory: { category: ExpenseCategory; count: number; amount: number }[];
  netProfit: number;
  netMarginPercent: number;
  vatCollected: number;
  serviceChargeCollected: number;
}

export interface FoodCostReport {
  from: string;
  to: string;
  sales: number;
  ingredientCost: number;
  foodCostPercent: number;
  wasteCost: number;
  wastePercentOfSales: number;
}

export interface VatReport {
  from: string;
  to: string;
  billCount: number;
  taxableAmount: number;
  serviceChargeTotal: number;
  vatBase: number;
  vatTotal: number;
  roundingTotal: number;
  grandTotal: number;
  refundsGross: number;
  /** VAT paid on approved expenses (input VAT), for information; not subtracted from vatTotal. */
  expenseVatCount: number;
  inputVatWithChallan: number;
  inputVatWithoutChallan: number;
  inputVatTotal: number;
  byRate: { vatRate: number; billCount: number; taxableAmount: number; serviceChargeTotal: number; vatBase: number; vatTotal: number; grandTotal: number }[];
  byDay: { businessDate: string; billCount: number; taxableAmount: number; serviceChargeTotal: number; vatTotal: number; grandTotal: number }[];
}

export interface PaymentMethodReport {
  from: string;
  to: string;
  totalCollected: number;
  totalRefunded: number;
  totalNet: number;
  rows: { method: PaymentMethod; paymentCount: number; collected: number; refundCount: number; refunded: number; net: number }[];
}

export interface CashierReport {
  from: string;
  to: string;
  rows: {
    cashierId: number | null;
    cashierName: string;
    paymentCount: number;
    collected: number;
    cashCollected: number;
    nonCashCollected: number;
    refundsApprovedCount: number;
    refundsApprovedAmount: number;
  }[];
}

export interface StockValuation {
  /** UTC without Z. */
  asOfUtc: string;
  totalValue: number;
  byCategory: { category: string; itemCount: number; value: number }[];
  items: {
    ingredientId: number;
    ingredientCode: string;
    name: string;
    category: string;
    unit: string;
    quantityOnHand: number;
    quantityReserved: number;
    unitCost: number;
    value: number;
    belowReorderLevel: boolean;
  }[];
}

// ---------- Admin (Security/EmployeeDtos, RoleDtos, Core/OutletDtos, SettingDtos, HolidayDtos) ----------
/** Where an employee works. Separate from the role, which only controls what they may open in the system. */
export type EmployeeDepartment = 'Management' | 'FrontOfHouse' | 'Kitchen' | 'Bar' | 'Cleaning' | 'Store' | 'Delivery' | 'Security';

export interface Employee {
  employeeId: number;
  employeeCode: string;
  fullName: string;
  roleId: number;
  roleName: string;
  phone: string | null;
  email: string | null;
  hasLogin: boolean;
  isActive: boolean;
  /** Null for staff added before departments existed. */
  department?: EmployeeDepartment | null;
  /** Their job: "Head chef", "Tandoor cook", "Cleaner". */
  jobTitle?: string | null;
  /** Multi-outlet: where the employee belongs, and the other outlets they may work in. */
  homeOutletId?: number;
  otherOutletIds?: number[];
  /** "HH:mm:ss" Dhaka time; null = the outlet's opening time. Used to work out late check-ins. */
  shiftStartTime?: string | null;
}

export interface CreateEmployeeRequest {
  roleId: number;
  employeeCode: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  /** Empty = this person does not log in. Min 8 characters. */
  initialPassword: string | null;
  shiftStartTime: string | null;
  department: EmployeeDepartment | null;
  jobTitle: string | null;
}

export interface UpdateEmployeeRequest {
  roleId: number;
  fullName: string;
  phone: string | null;
  email: string | null;
  isActive: boolean;
  shiftStartTime: string | null;
  department: EmployeeDepartment | null;
  jobTitle: string | null;
}

export interface PermissionInfo {
  permissionId: number;
  code: string;
  description: string | null;
}

export interface Role {
  roleId: number;
  name: string;
  description: string | null;
  /** Made by the system (SuperAdmin, Admin, Manager, Cashier, Waiter, Chef, Storekeeper): cannot be renamed or deleted. */
  isBuiltIn: boolean;
  /** Staff who have this role, active or not. A role in use cannot be deleted. */
  employeeCount: number;
  permissions: PermissionInfo[];
}

export interface SaveRoleRequest {
  name: string;
  description: string | null;
  /** Only when creating. */
  permissionIds?: number[];
}

export interface AuditEntry {
  auditLogId: number;
  employeeName: string | null;
  action: string;
  entityName: string;
  entityId: string | null;
  oldValue: string | null;
  newValue: string | null;
  /** UTC without Z. */
  createdAt: string;
}

export interface AuditQuery {
  employeeId?: number;
  action?: string;
  entityName?: string;
  /** Business dates. */
  from?: string;
  to?: string;
}

export interface Setting {
  settingKey: string;
  value: string;
  /** UTC without Z. */
  effectiveFrom: string;
}

export type OutletType = string;

export interface Outlet {
  outletId: number;
  hotelId: number;
  hotelName: string;
  bin: string | null;
  name: string;
  outletType: OutletType;
  /** "HH:mm:ss" */
  openTime: string;
  closeTime: string;
  avgDiningMinutes: number;
  address: string | null;
  phone: string | null;
  currency: string;
  timezone: string;
  isActive: boolean;
}

export interface UpdateOutletRequest {
  name: string;
  openTime: string;
  closeTime: string;
  avgDiningMinutes: number;
  address: string | null;
  phone: string | null;
  /** Left unchanged when omitted. */
  outletType?: OutletType | null;
}

/** Optional feature of the current outlet. Mirrors FeatureResponse. */
export interface Feature {
  /** Outlet setting key, e.g. "SmsEnabled". */
  key: string;
  name: string;
  description: string;
  /** Available = built and switchable. NotBuilt = waiting for something outside the system. */
  status: 'Available' | 'NotBuilt';
  waitingFor: string | null;
  enabled: boolean;
}

// ----- Multi-outlet -----

export interface CreateOutletRequest extends UpdateOutletRequest {
  /** Copy VAT, service charge, invoice prefix and order rules from the outlet you are in. */
  copySettingsFromCurrent: boolean;
}

export interface OutletListItem {
  outletId: number;
  name: string;
  outletType: OutletType;
  openTime: string;
  closeTime: string;
  avgDiningMinutes: number;
  address: string | null;
  phone: string | null;
  isActive: boolean;
  /** The outlet you are working in now. */
  isCurrent: boolean;
  /** Active employees whose home outlet this is. */
  staffCount: number;
}

export interface OutletSalesRow {
  outletId: number;
  name: string;
  isActive: boolean;
  billCount: number;
  guestCount: number;
  grandTotal: number;
  averageBill: number;
  expenseTotal: number;
}

export interface OutletSalesSummary {
  from: string;
  to: string;
  outlets: OutletSalesRow[];
  billCount: number;
  guestCount: number;
  grandTotal: number;
  expenseTotal: number;
}

export interface Holiday {
  outletHolidayId: number;
  holidayDate: string;
  name: string;
  isClosed: boolean;
  openTime: string | null;
  closeTime: string | null;
}

export type HolidayRequest = Omit<Holiday, 'outletHolidayId'>;

// ----- Guest QR ordering (staff side) -----
export interface GuestPendingOrder {
  restaurantOrderId: number;
  orderNumber: string;
  guestSessionId: number;
  tableNumbers: string[];
  itemCount: number;
  total: number;
  createdAt: string;
}

export interface TableQr {
  restaurantTableId: number;
  tableNumber: string;
  token: string;
}

// ---------- Offline POS (OfflineDtos.cs) ----------
/** What the POS keeps on the device to sell while the server cannot be reached. */
export interface OfflinePack {
  outletId: number;
  outletName: string;
  outletAddress: string | null;
  outletPhone: string | null;
  generatedAt: string;
  /** null = not configured: offline sales are refused (billing would refuse them too). */
  vatRate: number | null;
  serviceChargeRate: number | null;
  applyServiceChargeToTakeaway: boolean;
  roundBillToNearestTaka: boolean;
  maxAgeHours: number;
  menu: Menu;
}

export type OfflineSaleStatus = 'Processing' | 'Synced' | 'Cancelled';

export interface OfflineSaleRequest {
  clientSaleId: string;
  deviceId: string;
  provisionalNumber: string;
  occurredAt: string;
  orderType: 'Takeaway' | 'DineIn';
  tableLabel: string | null;
  cashierName: string | null;
  note: string | null;
  lines: { menuItemId: number; quantity: number; unitPrice: number; note: string | null }[];
  deviceTotal: number;
  cashReceived: number;
  cancelled: boolean;
}

export interface OfflineSaleResponse {
  offlineSaleId: number;
  clientSaleId: string;
  provisionalNumber: string;
  status: OfflineSaleStatus;
  occurredAt: string;
  receivedAt: string;
  syncedAt: string | null;
  cashierName: string | null;
  syncedByName: string | null;
  orderType: OrderType;
  tableLabel: string | null;
  deviceTotal: number;
  serverTotal: number | null;
  cashReceived: number;
  mismatch: boolean;
  billId: number | null;
  invoiceNumber: string | null;
  orderNumber: string | null;
  stockShortages: string[];
}


// ---------- Staff: attendance (Staff/AttendanceDtos.cs) ----------
export type AttendanceStatus = 'Present' | 'Late' | 'HalfDay' | 'Absent' | 'Leave' | 'WeeklyOff' | 'Holiday';
export type AttendanceSource = 'Manual' | 'SelfCheckIn';

export interface AttendanceRecord {
  attendanceRecordId: number;
  employeeId: number;
  outletId: number;
  /** Dhaka business day, yyyy-MM-dd. */
  businessDate: string;
  status: AttendanceStatus;
  /** UTC. */
  checkInAt: string | null;
  checkOutAt: string | null;
  lateMinutes: number;
  workedMinutes: number | null;
  source: AttendanceSource;
  note: string | null;
  markedByName: string | null;
  updatedAt: string;
}

export interface MarkAttendanceRequest {
  status: AttendanceStatus;
  /** "HH:mm:ss" Dhaka wall-clock time on that business day (before 04:00 = after midnight). */
  checkInTime: string | null;
  checkOutTime: string | null;
  note: string | null;
}

export interface AttendanceRegisterRow {
  employeeId: number;
  employeeCode: string;
  fullName: string;
  roleName: string;
  isActive: boolean;
  /** "HH:mm:ss". */
  shiftStartTime: string;
  record: AttendanceRecord | null;
}

export interface AttendanceRegister {
  businessDate: string;
  isHoliday: boolean;
  holidayName: string | null;
  lateGraceMinutes: number;
  rows: AttendanceRegisterRow[];
}

export interface AttendanceSummary {
  present: number;
  late: number;
  halfDay: number;
  absent: number;
  leave: number;
  weeklyOff: number;
  holiday: number;
  unmarked: number;
  lateMinutes: number;
  workedMinutes: number;
}

export interface AttendanceDay {
  date: string;
  status: AttendanceStatus | null;
  lateMinutes: number;
}

export interface MonthlyAttendanceRow {
  employeeId: number;
  employeeCode: string;
  fullName: string;
  roleName: string;
  summary: AttendanceSummary;
  days: AttendanceDay[];
}

export interface MonthlyAttendance {
  /** yyyy-MM. */
  month: string;
  from: string;
  to: string;
  rows: MonthlyAttendanceRow[];
}

export interface MyAttendance {
  today: string;
  todayRecord: AttendanceRecord | null;
  shiftStartTime: string;
  month: string;
  summary: AttendanceSummary;
  days: AttendanceRecord[];
}

// ---------- Staff: salaries (Staff/SalaryDtos.cs) ----------
export type PayType = 'Monthly' | 'Daily';

export interface Salary {
  employeeSalaryId: number;
  employeeId: number;
  payType: PayType;
  /** Monthly basic, or the rate per day for a daily wage. */
  basicAmount: number;
  houseRent: number;
  medical: number;
  conveyance: number;
  otherAllowance: number;
  /** Monthly: basic + allowances. Daily: the day rate. */
  gross: number;
  overtimeRatePerHour: number | null;
  /** Dhaka business date, yyyy-MM-dd. */
  effectiveFrom: string;
  note: string | null;
  setByName: string;
  updatedAt: string;
}

export interface SetSalaryRequest {
  payType: PayType;
  basicAmount: number;
  houseRent: number;
  medical: number;
  conveyance: number;
  otherAllowance: number;
  overtimeRatePerHour: number | null;
  /** null = today. The same date again corrects that row. */
  effectiveFrom: string | null;
  note: string | null;
}

export interface SalaryListRow {
  employeeId: number;
  employeeCode: string;
  fullName: string;
  roleName: string;
  isActive: boolean;
  current: Salary | null;
  upcoming: Salary | null;
}

export interface EmployeeSalaryHistory {
  employeeId: number;
  employeeCode: string;
  fullName: string;
  roleName: string;
  current: Salary | null;
  upcoming: Salary | null;
  /** Newest first. */
  history: Salary[];
}

// ---------- Staff: payroll and salary advances (Staff/PayrollDtos.cs) ----------
export type PayrollStatus = 'Draft' | 'Approved' | 'Paid' | 'Cancelled';

export interface SalaryAdvance {
  salaryAdvanceId: number;
  employeeId: number;
  employeeName: string;
  amount: number;
  givenOn: string;
  reason: string;
  paymentMethod: PaymentMethod;
  paidFromCashDrawer: boolean;
  recoveredInPayrollRunId: number | null;
  recoveredInMonth: string | null;
  givenByName: string;
  isVoided: boolean;
  voidReason: string | null;
  createdAt: string;
}

export interface CreateAdvanceRequest {
  employeeId: number;
  amount: number;
  reason: string;
  paymentMethod: PaymentMethod;
  paidFromCashDrawer: boolean;
}

export interface PayrollLine {
  payrollLineId: number;
  employeeId: number;
  employeeCode: string;
  fullName: string;
  roleName: string;
  payType: PayType;
  basicAmount: number;
  houseRent: number;
  medical: number;
  conveyance: number;
  otherAllowance: number;
  salaryGross: number;
  overtimeRatePerHour: number | null;
  daysInPeriod: number;
  present: number;
  late: number;
  halfDay: number;
  absent: number;
  leave: number;
  weeklyOff: number;
  holiday: number;
  unmarked: number;
  notEmployedDays: number;
  deductedDays: number;
  paidDays: number;
  latePenaltyDays: number;
  overtimeMinutes: number;
  earnedGross: number;
  absenceDeduction: number;
  overtimePay: number;
  bonus: number;
  otherDeduction: number;
  otherDeductionReason: string | null;
  advanceDeduction: number;
  netPay: number;
  paymentMethod: PaymentMethod;
  paymentReference: string | null;
  note: string | null;
}

export interface PayrollRunSummary {
  payrollRunId: number;
  month: string;
  periodFrom: string;
  periodTo: string;
  status: PayrollStatus;
  employeeCount: number;
  totalGross: number;
  totalDeductions: number;
  totalNet: number;
  preparedByName: string;
  preparedAt: string;
  approvedByName: string | null;
  approvedAt: string | null;
  paidByName: string | null;
  paidAt: string | null;
  paidOn: string | null;
  cancelReason: string | null;
}

export interface PayrollRun extends PayrollRunSummary {
  daysPerMonth: number;
  latesPerAbsentDay: number;
  unmarkedDaysPaid: boolean;
  overtimeEnabled: boolean;
  standardShiftMinutes: number;
  calculatedAt: string;
  /** Draft only: inputs changed after the calculation; recalculate before approving. */
  isStale: boolean;
  /** Draft only: staff who are not on the run because they have no salary. */
  missingSalary: string[];
  lines: PayrollLine[];
}

export interface UpdatePayrollLineRequest {
  bonus: number;
  otherDeduction: number;
  otherDeductionReason: string | null;
  paymentMethod: PaymentMethod;
  paymentReference: string | null;
  note: string | null;
}

export interface Payslip {
  payrollRunId: number;
  month: string;
  periodFrom: string;
  periodTo: string;
  status: PayrollStatus;
  paidOn: string | null;
  outletName: string;
  daysPerMonth: number;
  latesPerAbsentDay: number;
  line: PayrollLine;
}

// ---------- Cleanliness checklist (Hygiene/CleaningDtos.cs) ----------
export type CleaningFrequency = 'Daily' | 'Weekly' | 'Monthly';
export type InspectionResult = 'Passed' | 'Failed';
export type CleaningTaskState = 'Done' | 'Partly' | 'Due';

export interface CleaningTask {
  cleaningTaskId: number;
  cleaningAreaId: number;
  name: string;
  instructions: string | null;
  frequency: CleaningFrequency;
  timesPerDay: number;
  sortOrder: number;
  isActive: boolean;
}

export interface CleaningArea {
  cleaningAreaId: number;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  tasks: CleaningTask[];
}

export interface SaveCleaningAreaRequest {
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
}

export interface SaveCleaningTaskRequest {
  name: string;
  instructions: string | null;
  frequency: CleaningFrequency;
  timesPerDay: number;
  sortOrder: number;
  isActive: boolean;
}

export interface CleaningStaffOption {
  employeeId: number;
  name: string;
  roleName: string;
}

export interface CleaningLog {
  cleaningLogId: number;
  cleaningTaskId: number;
  businessDate: string;
  doneAt: string;
  doneById: number;
  doneByName: string;
  /** Set when someone else typed it in. */
  recordedByName: string | null;
  note: string | null;
  inspection: InspectionResult | null;
  inspectedByName: string | null;
  inspectedAt: string | null;
  inspectionNote: string | null;
  isVoided: boolean;
  voidReason: string | null;
  /** Not voided and not failed. */
  counts: boolean;
}

export interface CreateCleaningLogRequest {
  cleaningTaskId: number;
  businessDate?: string | null;
  doneByEmployeeId?: number | null;
  note?: string | null;
}

export interface CleaningBoardTask {
  cleaningTaskId: number;
  name: string;
  instructions: string | null;
  frequency: CleaningFrequency;
  timesPerDay: number;
  periodFrom: string;
  periodTo: string;
  required: number;
  done: number;
  state: CleaningTaskState;
  logs: CleaningLog[];
}

export interface CleaningBoardArea {
  cleaningAreaId: number;
  name: string;
  description: string | null;
  required: number;
  done: number;
  tasks: CleaningBoardTask[];
}

export interface CleaningBoard {
  businessDate: string;
  isToday: boolean;
  required: number;
  done: number;
  scorePercent: number;
  awaitingInspection: number;
  areas: CleaningBoardArea[];
}

export interface CleaningScore {
  required: number;
  done: number;
  scorePercent: number;
}

export interface CleaningReport {
  from: string;
  to: string;
  overall: CleaningScore;
  days: (CleaningScore & { date: string })[];
  areas: (CleaningScore & { cleaningAreaId: number; name: string })[];
  missed: { periodFrom: string; periodTo: string; areaName: string; taskName: string; frequency: CleaningFrequency; required: number; done: number }[];
  failedInspections: { cleaningLogId: number; businessDate: string; areaName: string; taskName: string; doneByName: string; inspectedByName: string | null; inspectionNote: string | null }[];
  cleaners: { employeeId: number; name: string; count: number }[];
}
