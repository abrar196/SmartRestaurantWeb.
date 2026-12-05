import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { AppDialog } from './dialog';
import { AppNumber } from './number-input';
import { AppSelect } from './select';

@Component({
  imports: [FormsModule, AppNumber],
  template: `
    <app-number inputId="amt" [(ngModel)]="amount" mode="currency" [min]="0" />
    <app-number inputId="qty" [(ngModel)]="qty" [min]="1" [max]="5" [showButtons]="true" />
  `,
})
class NumberHost {
  amount: number | null = 125000;
  qty: number | null = 2;
}

@Component({
  imports: [AppDialog],
  template: `
    <app-dialog [visible]="open()" (visibleChange)="open.set($event)" header="Edit table" width="400px">
      <p class="body">Dialog body {{ count }}</p>
      <ng-template #footer><button type="button" class="save">Save</button></ng-template>
    </app-dialog>
  `,
})
class DialogHost {
  readonly open = signal(false);
  count = 1;
}

@Component({
  imports: [FormsModule, AppSelect],
  template: `<app-select [options]="options" optionLabel="name" optionValue="id" [(ngModel)]="picked" [showClear]="true" placeholder="None" />`,
})
class SelectHost {
  options = [{ id: 1, name: 'Rahim Traders' }, { id: 2, name: 'Karim & Sons' }];
  picked: number | null = 2;
}

async function settle<T>(f: { detectChanges(): void; whenStable(): Promise<unknown> }): Promise<void> {
  f.detectChanges();
  await f.whenStable();
  f.detectChanges();
}

describe('AppNumber', () => {
  it('shows taka with lakh grouping and the plain number while editing', async () => {
    const f = TestBed.createComponent(NumberHost);
    await settle(f);
    const input = f.nativeElement.querySelector('#amt') as HTMLInputElement;
    expect(input.value).toBe('1,25,000.00');
    expect(f.nativeElement.textContent).toContain('৳');

    input.dispatchEvent(new Event('focus'));
    f.detectChanges();
    expect(input.value).toBe('125000.00');

    input.value = '980.5';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    await settle(f);
    expect(f.componentInstance.amount).toBe(980.5);
    expect(input.value).toBe('980.50');
  });

  it('keeps whole numbers within min and max, and steps with the buttons', async () => {
    const f = TestBed.createComponent(NumberHost);
    await settle(f);
    const input = f.nativeElement.querySelector('#qty') as HTMLInputElement;

    input.dispatchEvent(new Event('focus'));
    input.value = '1.5';
    input.dispatchEvent(new Event('input'));
    expect(f.componentInstance.qty).toBe(2); // a decimal point is not a whole number: ignored

    input.value = '9';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    await settle(f);
    expect(f.componentInstance.qty).toBe(5);

    const minus = f.nativeElement.querySelector('[aria-label="Decrease"]') as HTMLButtonElement;
    minus.click();
    await settle(f);
    expect(f.componentInstance.qty).toBe(4);

    input.dispatchEvent(new Event('focus'));
    input.value = '';
    input.dispatchEvent(new Event('input'));
    expect(f.componentInstance.qty).toBeNull();
  });
});

describe('AppDialog', () => {
  it('opens and closes with [visible], shows the footer, and asks the page to close', async () => {
    const f = TestBed.createComponent(DialogHost);
    await settle(f);
    const dialog = f.nativeElement.querySelector('dialog') as HTMLDialogElement;
    expect(dialog.hasAttribute('open')).toBe(false);

    f.componentInstance.open.set(true);
    await settle(f);
    expect(dialog.hasAttribute('open')).toBe(true);
    expect(dialog.style.width).toBe('400px');
    expect(dialog.querySelector('h2')!.textContent).toContain('Edit table');
    expect(dialog.querySelector('.body')!.textContent).toContain('Dialog body 1');
    expect(dialog.querySelector('footer .save')).not.toBeNull();

    (dialog.querySelector('.app-dialog-close') as HTMLButtonElement).click();
    await settle(f);
    expect(f.componentInstance.open()).toBe(false);
    expect(dialog.hasAttribute('open')).toBe(false);

    // Reopening keeps the same content.
    f.componentInstance.count = 2;
    f.componentInstance.open.set(true);
    await settle(f);
    expect(dialog.querySelector('.body')!.textContent).toContain('Dialog body 2');
  });
});

describe('AppSelect', () => {
  it('shows the label of the bound value and clears to null', async () => {
    const f = TestBed.createComponent(SelectHost);
    await settle(f);
    const el: HTMLElement = f.nativeElement;
    expect(el.querySelector('.mat-mdc-select-value')!.textContent).toContain('Karim & Sons');

    (el.querySelector('[aria-label="Clear"]') as HTMLButtonElement).click();
    await settle(f);
    expect(f.componentInstance.picked).toBeNull();
    expect(el.querySelector('[aria-label="Clear"]')).toBeNull();
  });
});
