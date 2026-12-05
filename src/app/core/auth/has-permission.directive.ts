import { Directive, TemplateRef, ViewContainerRef, effect, inject, input } from '@angular/core';
import { AuthService } from './auth.service';

/**
 * Shows the element only if the user has one of the permissions.
 *   <button *appHasPermission="'bill.discount'">Discount</button>
 *   <section *appHasPermission="['report.view', 'cash.view']">...</section>
 * Hiding is not security: the API checks every permission again.
 */
@Directive({ selector: '[appHasPermission]' })
export class HasPermissionDirective {
  readonly appHasPermission = input.required<string | readonly string[]>();

  private readonly auth = inject(AuthService);
  private readonly template = inject(TemplateRef<unknown>);
  private readonly container = inject(ViewContainerRef);
  private shown = false;

  constructor() {
    effect(() => {
      const value = this.appHasPermission();
      this.auth.user(); // re-run when the user changes
      const allowed = this.auth.hasAnyPermission(typeof value === 'string' ? [value] : value);
      if (allowed && !this.shown) {
        this.container.createEmbeddedView(this.template);
        this.shown = true;
      } else if (!allowed && this.shown) {
        this.container.clear();
        this.shown = false;
      }
    });
  }
}
