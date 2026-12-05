import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

/** Stand-in for modules that are not built yet, and for the 403 page. */
@Component({
  selector: 'app-placeholder',
  template: `
    <h1>{{ title }}</h1>
    <p>{{ message }}</p>
  `,
})
export class Placeholder {
  private readonly data = inject(ActivatedRoute).snapshot.data;
  readonly title = (this.data['title'] as string) ?? 'Coming soon';
  readonly message = (this.data['message'] as string) ?? 'This module has not been built yet.';
}
