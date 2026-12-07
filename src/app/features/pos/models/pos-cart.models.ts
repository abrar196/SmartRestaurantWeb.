import { SpiceLevel } from '../../../core/api/api.models';

/** A menu option chosen for a cart line (size, add-on). Prices are what this ticket pays (app markup applied). */
export interface CartOption {
  menuModifierOptionId: number;
  groupName: string;
  name: string;
  extraPrice: number;
}

/** An item in the "new items" list, before it is sent to the kitchen. */
export interface CartLine {
  uid: string;
  menuItemId: number;
  name: string;
  nameBn: string | null;
  /** One unit: dish price plus the chosen options. The server prices it again; this is for the estimate. */
  unitPrice: number;
  quantity: number;
  /** Chosen options, in the menu's display order. Lines with different options are kept apart. */
  options: CartOption[];
  spiceLevel: SpiceLevel | null;
  note: string;
  allergy: string;
}

export const MAX_LINE_QUANTITY = 100;

export const SPICE_OPTIONS: { label: string; value: SpiceLevel | null }[] = [
  { label: 'Default', value: null },
  { label: 'No spice', value: 'NoSpice' },
  { label: 'Mild', value: 'Mild' },
  { label: 'Medium', value: 'Medium' },
  { label: 'Hot', value: 'Hot' },
  { label: 'Extra hot', value: 'ExtraHot' },
];
