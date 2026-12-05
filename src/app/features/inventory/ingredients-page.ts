import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatAutocomplete, MatAutocompleteTrigger } from '@angular/material/autocomplete';
import { MatChipGrid, MatChipInput, MatChipRemove, MatChipRow } from '@angular/material/chips';
import { MatOption } from '@angular/material/core';
import { Observable, catchError, finalize, forkJoin, of, tap } from 'rxjs';
import { INGREDIENT_UNITS, Ingredient, IngredientUnit, SupplierLite } from '../../core/api/api.models';
import { InventoryApiService } from '../../core/api/inventory-api.service';
import { Permission } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { toApiError } from '../../core/http/api-error';
import { createPoller } from '../../core/live/poller';
import { LiveIndicator } from '../../shared/components/live-indicator';
import { TakaPipe } from '../../shared/pipes/taka.pipe';
import { UNIT_LABEL, unitShort } from './units';
import { AppButton, AppDialog, AppInput, AppNumber, AppSelect, ToastService } from '../../shared/ui';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { MatTooltip } from '@angular/material/tooltip';

/** Common allergens to pick from; free text is also allowed. */
const ALLERGENS = ['peanut', 'tree nut', 'milk', 'egg', 'fish', 'shellfish', 'wheat', 'soy', 'sesame', 'mustard', 'beef'];
const SUGGESTED_CATEGORIES = ['Meat', 'Fish', 'Vegetable', 'Spice', 'Dairy', 'Dry goods', 'Oil', 'Rice', 'Beverage', 'Packaging'];

interface IngredientForm {
  id: number;
  ingredientCode: string;
  name: string;
  nameBn: string;
  category: string;
  unit: IngredientUnit;
  unitCost: number | null;
  reorderLevel: number | null;
  allergens: string[];
  supplierId: number | null;
  isActive: boolean;
}

/** Chain-wide ingredient catalogue: names (English/Bangla), unit, reorder level, allergens, supplier. */
@Component({
  selector: 'app-ingredients-page',
  imports: [FormsModule, MatAutocomplete, MatAutocompleteTrigger, MatOption, MatChipGrid, MatChipRow, MatChipRemove, MatChipInput, AppButton, AppDialog, AppNumber, AppInput, AppSelect, MatSlideToggle, MatTooltip, LiveIndicator, TakaPipe],
  templateUrl: './ingredients-page.html',
  styleUrl: './ingredients-page.scss',
})
export class IngredientsPage {
  private readonly api = inject(InventoryApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  readonly canEdit = this.auth.hasPermission(Permission.IngredientManage);
  readonly unitShort = unitShort;
  readonly unitOptions = INGREDIENT_UNITS.map((u) => ({ label: UNIT_LABEL[u], value: u }));
  readonly allergenOptions = ALLERGENS;

  readonly ingredients = signal<Ingredient[]>([]);
  readonly suppliers = signal<SupplierLite[] | null>(null);
  readonly loaded = signal(false);
  readonly busy = signal(false);
  readonly search = signal('');
  readonly category = signal<string | null>(null);
  readonly showInactive = signal(false);

  readonly poller = createPoller(() => this.load(), 120_000);

  readonly categories = computed(() => [...new Set(this.ingredients().map((i) => i.category).filter((c): c is string => !!c))].sort());
  readonly categorySuggestions = computed(() => [...new Set([...this.categories(), ...SUGGESTED_CATEGORIES])]);
  readonly inactiveCount = computed(() => this.ingredients().filter((i) => !i.isActive).length);

  readonly visible = computed(() => {
    const q = this.search().trim().toLowerCase();
    const cat = this.category();
    return this.ingredients()
      .filter((i) => this.showInactive() || i.isActive)
      .filter((i) => !cat || i.category === cat)
      .filter((i) => !q || i.name.toLowerCase().includes(q) || i.ingredientCode.toLowerCase().includes(q) || (i.nameBn ?? '').includes(this.search().trim()))
      .sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name));
  });

  private load(): Observable<unknown> {
    const suppliers$ = this.canEdit && this.suppliers() === null ? this.api.listSuppliers().pipe(catchError(() => of([] as SupplierLite[]))) : of(this.suppliers());
    return forkJoin({ list: this.api.listIngredients(), sup: suppliers$ }).pipe(
      tap(({ list, sup }) => {
        this.ingredients.set(list);
        this.suppliers.set(sup);
        this.loaded.set(true);
      }),
    );
  }

  allergens(i: Ingredient): string[] {
    return (i.allergenTags ?? '').split(',').map((t) => t.trim()).filter(Boolean);
  }

  // ----- Editor -----
  readonly open = signal(false);
  form: IngredientForm = this.blank();
  categoryMatches: string[] = [];
  allergenMatches: string[] = [];

  private blank(): IngredientForm {
    return { id: 0, ingredientCode: '', name: '', nameBn: '', category: this.category() ?? '', unit: 'Kilogram', unitCost: null, reorderLevel: null, allergens: [], supplierId: null, isActive: true };
  }

  newIngredient(): void {
    this.form = this.blank();
    this.open.set(true);
  }

  edit(i: Ingredient): void {
    if (!this.canEdit) return;
    this.form = {
      id: i.ingredientId,
      ingredientCode: i.ingredientCode,
      name: i.name,
      nameBn: i.nameBn ?? '',
      category: i.category ?? '',
      unit: i.unit,
      unitCost: i.unitCost,
      reorderLevel: i.reorderLevel,
      allergens: this.allergens(i),
      supplierId: i.supplierId,
      isActive: i.isActive,
    };
    this.open.set(true);
  }

  filterCategories(q: string): void {
    const s = q.toLowerCase();
    this.categoryMatches = this.categorySuggestions().filter((c) => c.toLowerCase().includes(s));
  }

  filterAllergens(q: string): void {
    const s = q.trim().toLowerCase();
    const list = ALLERGENS.filter((a) => a.includes(s) && !this.form.allergens.includes(a));
    // Allow a new tag that is not in the list.
    this.allergenMatches = s && !list.includes(s) && !this.form.allergens.includes(s) ? [s, ...list] : list;
  }

  addAllergen(value: string): void {
    const a = value.trim().toLowerCase();
    if (a && !this.form.allergens.includes(a)) this.form.allergens = [...this.form.allergens, a];
    this.filterAllergens('');
  }

  removeAllergen(value: string): void {
    this.form.allergens = this.form.allergens.filter((a) => a !== value);
  }

  allergenString(): string {
    return this.form.allergens.map((a) => a.trim().toLowerCase()).filter(Boolean).join(',');
  }

  formError(): string | null {
    const f = this.form;
    if (!f.id && !f.ingredientCode.trim()) return 'Code is required';
    if (!f.name.trim()) return 'Name is required';
    if (this.allergenString().length > 200) return 'Allergen list is too long';
    return null;
  }

  save(): void {
    if (this.formError() || this.busy()) return;
    const f = this.form;
    const common = {
      name: f.name.trim(),
      nameBn: f.nameBn.trim() || null,
      category: (typeof f.category === 'string' ? f.category : '').trim() || null,
      reorderLevel: f.reorderLevel ?? 0,
      allergenTags: this.allergenString() || null,
      supplierId: f.supplierId,
    };
    const call = f.id
      ? this.api.updateIngredient(f.id, { ...common, isActive: f.isActive })
      : this.api.createIngredient({ ...common, ingredientCode: f.ingredientCode.trim(), unit: f.unit, unitCost: f.unitCost ?? 0 });
    this.busy.set(true);
    call
      .pipe(
        finalize(() => {
          this.busy.set(false);
          this.poller.refresh();
        }),
      )
      .subscribe({
        next: (saved) => {
          this.open.set(false);
          this.toast.add({ severity: 'success', summary: f.id ? 'Saved' : 'Ingredient added', detail: saved.name, life: 3000 });
        },
        error: (err) => this.toast.add({ severity: 'error', summary: 'Not saved', detail: toApiError(err).message, life: 6000 }),
      });
  }
}
