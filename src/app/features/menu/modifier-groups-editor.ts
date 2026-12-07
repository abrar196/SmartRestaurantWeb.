import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { ModifierGroup, SaveModifierGroupsRequest } from '../../core/api/api.models';
import { MenuApiService } from '../../core/api/menu-api.service';
import { toApiError } from '../../core/http/api-error';
import { AppButton, AppInput, AppNumber, ToastService } from '../../shared/ui';

interface OptionForm {
  id: number | null;
  name: string;
  extraPrice: number | null;
  isDefault: boolean;
}

interface GroupForm {
  id: number | null;
  name: string;
  /** Required = exactly one choice, with a default the POS pre-selects (and guest/app orders get). */
  required: boolean;
  /** Optional groups: how many may be picked. */
  maxSelect: number;
  options: OptionForm[];
}

const MAX_GROUPS = 10;
const MAX_OPTIONS = 30;

/**
 * Options a guest can choose for a dish: e.g. "Size" (required: Regular / Large +80) or "Add-ons" (optional, up to 3).
 * Saved together; the server checks every rule again and keeps removed options for old orders.
 */
@Component({
  selector: 'app-modifier-groups-editor',
  imports: [FormsModule, MatSlideToggle, AppButton, AppInput, AppNumber],
  template: `
    <div class="mods">
      <div class="mods-head">
        <h4><i class="mi mi-tune"></i> Options (size, add-ons)</h4>
        <app-button label="Add group" icon="mi mi-add" size="small" [text]="true" [disabled]="groups().length >= maxGroups"
          (clicked)="addGroup()" />
      </div>

      @if (loading()) {
        <p class="muted">Loading…</p>
      }
      @for (g of groups(); track $index; let gi = $index) {
        <fieldset class="group">
          <div class="g-row">
            <input appInput placeholder="Group name, e.g. Size" maxlength="60" [(ngModel)]="g.name" [attr.aria-label]="'Group ' + (gi + 1) + ' name'" />
            <mat-slide-toggle [(ngModel)]="g.required" (ngModelChange)="onRequired(g)">Required</mat-slide-toggle>
            @if (!g.required) {
              <label class="max">Up to <app-number [(ngModel)]="g.maxSelect" [min]="1" [max]="g.options.length || 1" ariaLabel="Most choices" /></label>
            }
            <button type="button" class="icon danger" (click)="removeGroup(gi)" [attr.aria-label]="'Remove group ' + (g.name || gi + 1)">
              <i class="mi mi-delete"></i>
            </button>
          </div>

          @for (o of g.options; track $index; let oi = $index) {
            <div class="o-row">
              @if (g.required) {
                <input type="radio" [name]="'def-' + gi" [checked]="o.isDefault" (change)="setDefault(g, oi)"
                  [attr.aria-label]="'Default: ' + (o.name || 'option ' + (oi + 1))" title="Default choice" />
              }
              <input appInput placeholder="Option, e.g. Large" maxlength="60" [(ngModel)]="o.name" [attr.aria-label]="'Option ' + (oi + 1) + ' name'" />
              <app-number [(ngModel)]="o.extraPrice" mode="currency" [min]="0" [max]="100000" ariaLabel="Extra price" />
              <button type="button" class="icon" (click)="removeOption(g, oi)" [attr.aria-label]="'Remove option ' + (o.name || oi + 1)">
                <i class="mi mi-close"></i>
              </button>
            </div>
          }
          <app-button label="Add option" icon="mi mi-add" size="small" [text]="true" [disabled]="g.options.length >= maxOptions" (clicked)="addOption(g)" />
          @if (g.required) {
            <small class="muted">The selected circle is the default: pre-selected on the POS and used for QR and app orders.</small>
          }
        </fieldset>
      } @empty {
        @if (!loading()) {
          <p class="muted">No options: the dish is sold as it is.</p>
        }
      }

      @if (problem(); as p) {
        <p class="problem" role="alert">{{ p }}</p>
      }
      @if (dirty()) {
        <div class="save">
          <app-button label="Undo" severity="secondary" [text]="true" size="small" (clicked)="load()" />
          <app-button label="Save options" icon="mi mi-check" size="small" [loading]="busy()" (clicked)="save()" />
        </div>
      }
    </div>
  `,
  styles: `
    .mods { margin-top: 1rem; padding-top: 0.75rem; border-top: 1px solid var(--app-surface-200); }
    .mods-head { display: flex; justify-content: space-between; align-items: center; }
    h4 { margin: 0; font-size: 0.9rem; i { vertical-align: -3px; } }
    .group {
      border: 1px solid var(--app-surface-200);
      border-radius: 10px;
      padding: 0.6rem;
      margin: 0.5rem 0;
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
    }
    .g-row, .o-row { display: flex; align-items: center; gap: 0.5rem; }
    .g-row input[appInput] { flex: 1; min-width: 0; font-weight: 600; }
    .o-row { padding-left: 0.5rem; }
    .o-row input[appInput] { flex: 1; min-width: 0; }
    .o-row app-number { width: 120px; }
    .max { display: flex; align-items: center; gap: 0.3rem; font-size: 0.8rem; white-space: nowrap; app-number { width: 70px; } }
    .icon {
      border: 0;
      background: none;
      cursor: pointer;
      padding: 0.3rem;
      border-radius: 6px;
      color: var(--app-text-muted-color);
      &:hover { background: var(--app-surface-100); }
      &.danger:hover { color: var(--app-red-600); }
    }
    .muted { color: var(--app-text-muted-color); font-size: 0.8rem; }
    .problem { margin: 0.25rem 0; color: var(--app-red-700); font-size: 0.85rem; }
    .save { display: flex; justify-content: flex-end; gap: 0.5rem; }
  `,
})
export class ModifierGroupsEditor {
  private readonly api = inject(MenuApiService);
  private readonly toast = inject(ToastService);

  readonly menuItemId = input.required<number>();
  readonly maxGroups = MAX_GROUPS;
  readonly maxOptions = MAX_OPTIONS;

  readonly groups = signal<GroupForm[]>([]);
  readonly loading = signal(false);
  readonly busy = signal(false);
  private saved = '[]';

  constructor() {
    // Reload only when the dish changes; load() itself is untracked so its own signals never re-trigger it.
    effect(() => {
      if (this.menuItemId() > 0) untracked(() => this.load());
    });
  }

  load(): void {
    const id = this.menuItemId();
    this.loading.set(true);
    this.api.listModifierGroups(id).subscribe({
      next: (list) => {
        if (id !== this.menuItemId()) return;
        this.set(list);
        this.loading.set(false);
      },
      error: () => {
        this.set([]);
        this.loading.set(false);
      },
    });
  }

  private set(list: ModifierGroup[]): void {
    const forms = list.map<GroupForm>((g) => ({
      id: g.menuModifierGroupId,
      name: g.name,
      required: g.minSelect >= 1,
      maxSelect: g.maxSelect,
      options: g.options.map((o) => ({ id: o.menuModifierOptionId, name: o.name, extraPrice: o.extraPrice, isDefault: o.isDefault })),
    }));
    this.saved = JSON.stringify(forms);
    this.groups.set(forms);
  }

  /** The form is edited in place (ngModel); comparing with what was loaded tells whether there is anything to save. */
  dirty(): boolean {
    return JSON.stringify(this.groups()) !== this.saved;
  }

  addGroup(): void {
    this.groups.update((g) => [...g, { id: null, name: '', required: false, maxSelect: 1, options: [{ id: null, name: '', extraPrice: 0, isDefault: false }] }]);
  }

  removeGroup(index: number): void {
    this.groups.update((g) => g.filter((_, i) => i !== index));
  }

  addOption(g: GroupForm): void {
    g.options.push({ id: null, name: '', extraPrice: 0, isDefault: g.required && g.options.length === 0 });
    this.groups.update((x) => [...x]);
  }

  removeOption(g: GroupForm, index: number): void {
    const wasDefault = g.options[index].isDefault;
    g.options.splice(index, 1);
    if (wasDefault && g.required && g.options.length) g.options[0].isDefault = true;
    this.groups.update((x) => [...x]);
  }

  onRequired(g: GroupForm): void {
    if (g.required) {
      g.maxSelect = 1;
      if (!g.options.some((o) => o.isDefault) && g.options.length) g.options[0].isDefault = true;
    } else {
      g.options.forEach((o) => (o.isDefault = false));
    }
    this.groups.update((x) => [...x]);
  }

  setDefault(g: GroupForm, index: number): void {
    g.options.forEach((o, i) => (o.isDefault = i === index));
    this.groups.update((x) => [...x]);
  }

  /** The common mistakes, explained before saving. The server checks the full set of rules. */
  problem(): string | null {
    const names = new Set<string>();
    for (const g of this.groups()) {
      const name = g.name.trim();
      if (!name) return 'Every group needs a name.';
      if (names.has(name.toLowerCase())) return `Two groups are called "${name}".`;
      names.add(name.toLowerCase());
      if (g.options.length === 0) return `"${name}" needs at least one option.`;
      if (g.options.some((o) => !o.name.trim())) return `Every option in "${name}" needs a name.`;
      if (g.options.some((o) => (o.extraPrice ?? 0) < 0)) return `Extra prices in "${name}" cannot be negative.`;
      const optionNames = new Set(g.options.map((o) => o.name.trim().toLowerCase()));
      if (optionNames.size !== g.options.length) return `"${name}" has the same option twice.`;
      if (g.required && g.options.filter((o) => o.isDefault).length !== 1) return `Pick the default choice for "${name}".`;
      if (!g.required && (g.maxSelect < 1 || g.maxSelect > g.options.length)) return `"${name}": "up to" must be between 1 and ${g.options.length}.`;
    }
    return null;
  }

  save(): void {
    if (this.problem() || this.busy()) return;
    const body: SaveModifierGroupsRequest = {
      groups: this.groups().map((g) => ({
        menuModifierGroupId: g.id,
        name: g.name.trim(),
        minSelect: g.required ? 1 : 0,
        maxSelect: g.required ? 1 : g.maxSelect,
        options: g.options.map((o) => ({ menuModifierOptionId: o.id, name: o.name.trim(), extraPrice: o.extraPrice ?? 0, isDefault: g.required && o.isDefault })),
      })),
    };
    this.busy.set(true);
    this.api.saveModifierGroups(this.menuItemId(), body).subscribe({
      next: (list) => {
        this.busy.set(false);
        this.set(list);
        this.toast.add({ severity: 'success', summary: 'Saved', detail: 'Options saved. The POS shows them on its next refresh.', life: 3000 });
      },
      error: (err) => {
        this.busy.set(false);
        this.toast.add({ severity: 'error', summary: 'Could not save', detail: toApiError(err).message, life: 6000 });
      },
    });
  }
}
