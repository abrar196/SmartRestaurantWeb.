import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { TooltipModule } from 'primeng/tooltip';
import { catchError, finalize, forkJoin, from, map, mergeMap, of, tap, toArray } from 'rxjs';
import { Ingredient, MenuCategory, MenuItem, Recipe } from '../../core/api/api.models';
import { InventoryApiService } from '../../core/api/inventory-api.service';
import { MenuApiService } from '../../core/api/menu-api.service';
import { RecipesApiService } from '../../core/api/recipes-api.service';
import { Permission } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { toApiError } from '../../core/http/api-error';
import { DhakaPipe } from '../../shared/pipes/dhaka.pipe';
import { TakaPipe } from '../../shared/pipes/taka.pipe';
import { formatQty, unitDecimals, unitShort } from '../inventory/units';
import { foodCostPercent, lineCost, portionCost, splitVersions } from './recipe-cost';

type Filter = 'all' | 'none' | 'pending' | 'high';
const TARGET_KEY = 'srm.foodCostTarget';
const PARALLEL = 6;

interface Row {
  item: MenuItem;
  category: string;
  versions: Recipe[] | null;
  active: Recipe | null;
  pending: Recipe | null;
}

interface EditLine {
  key: string;
  ingredientId: number | null;
  quantityPerPortion: number | null;
  wastePercent: number;
  isOptional: boolean;
}

/** Recipes: what each dish uses, food cost per portion vs menu price, versions and approval. */
@Component({
  selector: 'app-recipes-page',
  imports: [FormsModule, ButtonModule, DialogModule, IconFieldModule, InputIconModule, InputNumberModule, InputTextModule, SelectModule, TextareaModule, ToggleSwitchModule, TooltipModule, DhakaPipe, TakaPipe],
  templateUrl: './recipes-page.html',
  styleUrl: './recipes-page.scss',
})
export class RecipesPage {
  private readonly recipes = inject(RecipesApiService);
  private readonly menu = inject(MenuApiService);
  private readonly inventory = inject(InventoryApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(MessageService);

  readonly canEdit = this.auth.hasPermission(Permission.RecipeManage);
  readonly canApprove = this.auth.hasPermission(Permission.RecipeApprove);
  readonly qty = formatQty;
  readonly unit = unitShort;

  readonly rows = signal<Row[]>([]);
  readonly ingredients = signal<Ingredient[]>([]);
  readonly loading = signal(true);
  readonly progress = signal(0);
  readonly busy = signal(false);
  readonly search = signal('');
  readonly filter = signal<Filter>('all');
  readonly target = signal(this.readTarget());

  private readonly ingredientById = computed(() => new Map(this.ingredients().map((i) => [i.ingredientId, i])));

  readonly kpi = computed(() => {
    const rows = this.rows().filter((r) => r.versions !== null);
    const costed = rows.filter((r) => r.active && r.item.price > 0);
    const pcts = costed.map((r) => foodCostPercent(r.active!.computedCost, r.item.price)!);
    return {
      total: this.rows().length,
      withRecipe: rows.filter((r) => r.active).length,
      pending: rows.filter((r) => r.pending).length,
      none: rows.filter((r) => !r.active && !r.pending).length,
      avg: pcts.length ? Math.round((pcts.reduce((s, x) => s + x, 0) / pcts.length) * 10) / 10 : null,
      high: pcts.filter((p) => p > this.target()).length,
    };
  });

  readonly visible = computed(() => {
    const q = this.search().trim().toLowerCase();
    const f = this.filter();
    return this.rows()
      .filter((r) => !q || r.item.name.toLowerCase().includes(q) || r.item.itemCode.toLowerCase().includes(q) || (r.item.nameBn ?? '').includes(this.search().trim()))
      .filter((r) => {
        if (f === 'none') return r.versions !== null && !r.active && !r.pending;
        if (f === 'pending') return !!r.pending;
        if (f === 'high') return (this.pct(r) ?? 0) > this.target();
        return true;
      })
      .sort((a, b) => a.category.localeCompare(b.category) || a.item.name.localeCompare(b.item.name));
  });

  constructor() {
    this.loadAll();
  }

  loadAll(): void {
    this.loading.set(true);
    this.progress.set(0);
    forkJoin({
      menu: this.menu.getMenu(),
      items: this.menu.listAllItems(),
      ingredients: this.inventory.listIngredients(),
    }).subscribe({
      next: ({ menu, items, ingredients }) => {
        const cats = new Map<number, MenuCategory>(menu.categories.map((c) => [c.menuCategoryId, c]));
        // Hidden items (not on the menu) are left out: they cannot be ordered.
        const live = items.filter((i) => i.unavailableReason !== 'Not on the menu.');
        this.ingredients.set(ingredients);
        this.rows.set(live.map((item) => ({ item, category: cats.get(item.menuCategoryId)?.name ?? 'Other', versions: null, active: null, pending: null })));
        this.loadVersions(live.map((i) => i.menuItemId));
      },
      error: (err) => {
        this.loading.set(false);
        this.toast.add({ severity: 'error', summary: 'Could not load the menu', detail: toApiError(err).message, life: 6000 });
      },
    });
  }

  /** Versions per dish, a few at a time so the page stays well inside the API rate limit. */
  private loadVersions(ids: number[]): void {
    let done = 0;
    from(ids)
      .pipe(
        mergeMap(
          (id) =>
            this.recipes.versions(id).pipe(
              catchError(() => of([] as Recipe[])),
              map((v) => ({ id, v })),
              tap(({ id: itemId, v: versions }) => {
                done++;
                this.progress.set(Math.round((done / Math.max(1, ids.length)) * 100));
                this.setVersions(itemId, versions);
              }),
            ),
          PARALLEL,
        ),
        toArray(),
        finalize(() => this.loading.set(false)),
      )
      .subscribe();
  }

  private setVersions(menuItemId: number, versions: Recipe[]): void {
    const { active, pending } = splitVersions(versions);
    this.rows.update((rows) => rows.map((r) => (r.item.menuItemId === menuItemId ? { ...r, versions, active, pending } : r)));
  }

  private reloadOne(menuItemId: number): void {
    this.recipes.versions(menuItemId).subscribe({
      next: (v) => {
        this.setVersions(menuItemId, v);
        const open = this.openRow();
        if (open?.item.menuItemId === menuItemId) this.openRow.set(this.rows().find((r) => r.item.menuItemId === menuItemId) ?? null);
      },
    });
  }

  // ----- Display -----
  pct(r: Row): number | null {
    return r.active ? foodCostPercent(r.active.computedCost, r.item.price) : null;
  }

  band(p: number | null): 'good' | 'warn' | 'bad' | 'none' {
    if (p === null) return 'none';
    const t = this.target();
    return p <= t ? 'good' : p <= t + 10 ? 'warn' : 'bad';
  }

  setTarget(v: number | null): void {
    const t = Math.min(90, Math.max(5, v ?? 35));
    this.target.set(t);
    try {
      localStorage.setItem(TARGET_KEY, String(t));
    } catch {
      /* preference only */
    }
  }

  private readTarget(): number {
    const v = Number(localStorage.getItem(TARGET_KEY));
    return v >= 5 && v <= 90 ? v : 35;
  }

  allergens(r: Recipe): string[] {
    const set = new Set<string>();
    for (const l of r.lines) {
      for (const t of (this.ingredientById().get(l.ingredientId)?.allergenTags ?? '').split(',')) if (t.trim()) set.add(t.trim().toLowerCase());
    }
    return [...set].sort();
  }

  // ----- Detail dialog -----
  readonly openRow = signal<Row | null>(null);
  readonly viewVersion = signal<Recipe | null>(null);

  open(r: Row): void {
    this.openRow.set(r);
    this.editing.set(false);
    const versions = [...(r.versions ?? [])].sort((a, b) => b.versionNumber - a.versionNumber);
    this.viewVersion.set(r.pending ?? r.active ?? versions[0] ?? null);
    if (r.versions !== null && !versions.length && this.canEdit) this.startEdit(null);
  }

  sortedVersions(r: Row): Recipe[] {
    return [...(r.versions ?? [])].sort((a, b) => b.versionNumber - a.versionNumber);
  }

  versionState(r: Row, v: Recipe): 'active' | 'pending' | 'old' {
    return v.isActive ? 'active' : r.pending?.recipeId === v.recipeId ? 'pending' : 'old';
  }

  approve(v: Recipe): void {
    const r = this.openRow();
    if (!r || this.busy()) return;
    this.busy.set(true);
    this.recipes
      .approve(v.recipeId)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (a) => {
          this.toast.add({ severity: 'success', summary: 'Recipe approved', detail: `${a.menuItemName} v${a.versionNumber} is now used for orders.`, life: 4000 });
          this.viewVersion.set(a);
          this.reloadOne(r.item.menuItemId);
        },
        error: (err) => this.toast.add({ severity: 'error', summary: 'Not approved', detail: toApiError(err).message, life: 6000 }),
      });
  }

  // ----- Editor -----
  readonly editing = signal(false);
  yieldPortions = 1;
  instructions = '';
  lines: EditLine[] = [];

  startEdit(base: Recipe | null): void {
    this.yieldPortions = base?.yieldPortions ?? 1;
    this.instructions = base?.instructions ?? '';
    this.lines = base?.lines.length
      ? base.lines.map((l) => ({ key: crypto.randomUUID(), ingredientId: l.ingredientId, quantityPerPortion: l.quantityPerPortion, wastePercent: l.wastePercent, isOptional: l.isOptional }))
      : [this.blankLine()];
    this.editing.set(true);
  }

  private blankLine(): EditLine {
    return { key: crypto.randomUUID(), ingredientId: null, quantityPerPortion: null, wastePercent: 0, isOptional: false };
  }

  addLine(): void {
    this.lines = [...this.lines, this.blankLine()];
  }

  removeLine(key: string): void {
    this.lines = this.lines.filter((l) => l.key !== key);
    if (!this.lines.length) this.addLine();
  }

  ingredientOptions(l: EditLine): Ingredient[] {
    const taken = new Set(this.lines.filter((x) => x !== l && x.ingredientId).map((x) => x.ingredientId));
    return this.ingredients()
      .filter((i) => (i.isActive || i.ingredientId === l.ingredientId) && !taken.has(i.ingredientId))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  ing(l: EditLine): Ingredient | undefined {
    return l.ingredientId ? this.ingredientById().get(l.ingredientId) : undefined;
  }

  decimals(l: EditLine): number {
    const i = this.ing(l);
    return i ? Math.max(3, unitDecimals(i.unit)) : 3;
  }

  /** Estimate with catalogue prices; the server uses this outlet's latest purchase cost. */
  estLine(l: EditLine): number {
    const i = this.ing(l);
    return i && l.quantityPerPortion ? lineCost(l.quantityPerPortion, l.wastePercent ?? 0, i.unitCost) : 0;
  }

  estTotal(): number {
    return portionCost(
      this.lines
        .filter((l) => l.ingredientId && l.quantityPerPortion)
        .map((l) => ({ quantityPerPortion: l.quantityPerPortion!, wastePercent: l.wastePercent ?? 0, unitCost: this.ing(l)!.unitCost })),
    );
  }

  estPct(): number | null {
    const r = this.openRow();
    return r ? foodCostPercent(this.estTotal(), r.item.price) : null;
  }

  editError(): string | null {
    const filled = this.lines.filter((l) => l.ingredientId);
    if (!filled.length) return 'Add at least one ingredient';
    if (filled.some((l) => !l.quantityPerPortion || l.quantityPerPortion <= 0)) return 'Every ingredient needs a quantity per portion';
    if (filled.some((l) => (l.wastePercent ?? 0) < 0 || (l.wastePercent ?? 0) > 90)) return 'Waste must be 0–90%';
    if (!this.yieldPortions || this.yieldPortions < 1) return 'Yield must be at least 1 portion';
    return null;
  }

  save(): void {
    const r = this.openRow();
    if (!r || this.editError() || this.busy()) return;
    this.busy.set(true);
    this.recipes
      .create({
        menuItemId: r.item.menuItemId,
        yieldPortions: this.yieldPortions,
        instructions: this.instructions.trim() || null,
        lines: this.lines
          .filter((l) => l.ingredientId)
          .map((l) => ({ ingredientId: l.ingredientId!, quantityPerPortion: l.quantityPerPortion!, wastePercent: l.wastePercent ?? 0, isOptional: l.isOptional })),
      })
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (created) => {
          this.editing.set(false);
          this.viewVersion.set(created);
          this.toast.add({
            severity: 'success',
            summary: `Version ${created.versionNumber} saved`,
            detail: this.canApprove ? 'Approve it to start using it for orders.' : 'A manager needs to approve it before it is used.',
            life: 5000,
          });
          this.reloadOne(r.item.menuItemId);
        },
        error: (err) => this.toast.add({ severity: 'error', summary: 'Not saved', detail: toApiError(err).message, life: 6000 }),
      });
  }
}
