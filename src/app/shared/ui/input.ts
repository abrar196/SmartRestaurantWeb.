import { Directive } from '@angular/core';

/**
 * Text box or text area styled like a Material outline field (styles: src/styles.scss, ".app-input").
 * Used where a page puts its own <label> above the field:
 *
 *   <label for="name">Name</label>
 *   <input appInput id="name" [(ngModel)]="name" />
 *
 * Add a leading icon with <span class="app-iconfield"><i class="mi mi-search"></i><input appInput /></span>.
 */
@Directive({
  selector: 'input[appInput], textarea[appInput]',
  host: { class: 'app-input' },
})
export class AppInput {}
