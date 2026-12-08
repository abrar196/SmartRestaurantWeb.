import { DeliveryInfoRequest, OrderSource, TicketPriority } from '../../../core/api/api.models';

export const EMPTY_DELIVERY: DeliveryInfoRequest = {
  contactName: '',
  contactPhone: '',
  deliveryAddress: '',
  area: '',
  landmark: '',
  isCashOnDelivery: true,
};

export const ORDER_SOURCES: { label: string; value: OrderSource }[] = [
  { label: 'Waiter', value: 'Waiter' },
  { label: 'Walk-in', value: 'WalkIn' },
  { label: 'Phone', value: 'Phone' },
  { label: 'Facebook', value: 'Facebook' },
  { label: 'WhatsApp', value: 'WhatsApp' },
  { label: 'Delivery app', value: 'DeliveryApp' },
  { label: 'Website', value: 'Website' },
];

export const PRIORITIES: { label: string; value: TicketPriority }[] = [
  { label: 'Normal', value: 'Normal' },
  { label: 'Rush', value: 'Rush' },
  { label: 'VIP', value: 'Vip' },
];
