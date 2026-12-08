import { GuestStage } from '../../core/api/guest-api.service';

export type GuestLang = 'en' | 'bn';

/** The guest page's own words in English and Bangla. Menu names come from the menu (Name / NameBn). */
const TEXT = {
  table: { en: 'Table', bn: 'টেবিল' },
  menu: { en: 'Menu', bn: 'মেনু' },
  myOrders: { en: 'My orders', bn: 'আমার অর্ডার' },
  add: { en: 'Add', bn: 'যোগ করুন' },
  unavailable: { en: 'Not available now', bn: 'এখন পাওয়া যাচ্ছে না' },
  viewOrder: { en: 'View order', bn: 'অর্ডার দেখুন' },
  yourOrder: { en: 'Your order', bn: 'আপনার অর্ডার' },
  items: { en: 'items', bn: 'টি আইটেম' },
  noteForKitchen: { en: 'Note for the kitchen (e.g. less spicy)', bn: 'রান্নাঘরের জন্য নোট (যেমন: কম ঝাল)' },
  orderNote: { en: 'Note for the whole order', bn: 'পুরো অর্ডারের জন্য নোট' },
  total: { en: 'Total', bn: 'মোট' },
  send: { en: 'Send to waiter', bn: 'ওয়েটারকে পাঠান' },
  sending: { en: 'Sending…', bn: 'পাঠানো হচ্ছে…' },
  sent: { en: 'Sent! Your waiter will check it and send it to the kitchen.', bn: 'পাঠানো হয়েছে! ওয়েটার দেখে রান্নাঘরে পাঠাবেন।' },
  callWaiter: { en: 'Call waiter', bn: 'ওয়েটার ডাকুন' },
  askBill: { en: 'Ask for the bill', bn: 'বিল চান' },
  waiterComing: { en: 'A waiter is on the way.', bn: 'ওয়েটার আসছেন।' },
  billComing: { en: 'Your bill is being prepared.', bn: 'আপনার বিল তৈরি হচ্ছে।' },
  noOrders: { en: 'No orders yet. Add dishes from the menu.', bn: 'এখনো কোনো অর্ডার নেই। মেনু থেকে খাবার যোগ করুন।' },
  emptyCart: { en: 'Your order is empty.', bn: 'আপনার অর্ডার খালি।' },
  close: { en: 'Close', bn: 'বন্ধ করুন' },
  remove: { en: 'Remove', bn: 'বাদ দিন' },
  fromPhone: { en: 'From your phone', bn: 'আপনার ফোন থেকে' },
  byWaiter: { en: 'Taken by waiter', bn: 'ওয়েটার নিয়েছেন' },
  badLink: { en: 'This QR code is not valid any more. Please ask your waiter.', bn: 'এই QR কোডটি আর কাজ করছে না। অনুগ্রহ করে ওয়েটারকে বলুন।' },
  retry: { en: 'Try again', bn: 'আবার চেষ্টা করুন' },
  minutes: { en: 'min', bn: 'মিনিট' },
  search: { en: 'Search dishes', bn: 'খাবার খুঁজুন' },
} as const;

export type TextKey = keyof typeof TEXT;

export function tr(key: TextKey, lang: GuestLang): string {
  return TEXT[key][lang];
}

const STAGE: Record<GuestStage, { en: string; bn: string; icon: string; step: number }> = {
  WaitingForWaiter: { en: 'Waiting for waiter', bn: 'ওয়েটারের অপেক্ষায়', icon: 'hourglass_empty', step: 1 },
  InKitchen: { en: 'Cooking in the kitchen', bn: 'রান্না হচ্ছে', icon: 'bolt', step: 2 },
  Ready: { en: 'Ready, coming to you', bn: 'তৈরি, আপনার কাছে আসছে', icon: 'check_circle', step: 3 },
  Served: { en: 'Served. Enjoy!', bn: 'পরিবেশন করা হয়েছে। উপভোগ করুন!', icon: 'verified', step: 4 },
  Cancelled: { en: 'Cancelled', bn: 'বাতিল', icon: 'cancel', step: 0 },
};

export function stageInfo(stage: GuestStage, lang: GuestLang) {
  const s = STAGE[stage];
  return { label: s[lang], icon: s.icon, step: s.step };
}

/** Bangla digits for prices and counts when the page is in Bangla. */
export function digits(value: string, lang: GuestLang): string {
  if (lang === 'en') return value;
  return value.replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
}
