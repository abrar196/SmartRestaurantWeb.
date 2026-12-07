import { PaymentMethod } from '../../../core/api/api.models';

/** A payment method button on the POS checkout. Colours are the providers' own; the label and icon carry the meaning. */
export interface PaymentTile {
  method: PaymentMethod;
  label: string;
  icon: string;
  color: string;
}

/** Methods the POS checkout offers. Room charge and vouchers stay on the Bills page. */
export const POS_PAYMENT_TILES: PaymentTile[] = [
  { method: 'Cash', label: 'Cash', icon: 'mi mi-payments', color: '#059669' },
  { method: 'Card', label: 'Card', icon: 'mi mi-credit_card', color: '#2563eb' },
  { method: 'Bkash', label: 'bKash', icon: 'mi mi-smartphone', color: '#e2136e' },
  { method: 'Nagad', label: 'Nagad', icon: 'mi mi-smartphone', color: '#f7941d' },
  { method: 'Rocket', label: 'Rocket', icon: 'mi mi-smartphone', color: '#8c3494' },
  { method: 'Upay', label: 'Upay', icon: 'mi mi-smartphone', color: '#0ea5e9' },
  { method: 'DeliveryApp', label: 'Delivery app', icon: 'mi mi-delivery_dining', color: '#d70f64' },
];

/** Mobile wallets: the server requires the transaction ID (TrxID) and refuses one used before. */
export const WALLET_METHODS: PaymentMethod[] = ['Bkash', 'Nagad', 'Rocket', 'Upay', 'OnlineGateway'];

export interface PaymentForm {
  method: PaymentMethod;
  amount: number | null;
  /** Cash handed over by the guest, to work out the change. */
  tendered: number | null;
  referenceNumber: string;
  bankName: string;
  cardLast4: string;
}

export function emptyPaymentForm(amount: number | null = null, method: PaymentMethod = 'Cash'): PaymentForm {
  return { method, amount, tendered: null, referenceNumber: '', bankName: '', cardLast4: '' };
}

export interface DiscountRequest {
  percent: number | null;
  amount: number | null;
  reason: string;
}
