import { TestBed } from '@angular/core/testing';
import { BarChart, niceMax } from './bar-chart';

describe('BarChart', () => {
  it('rounds the axis to a readable maximum', () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(8300)).toBe(10000);
    expect(niceMax(17000)).toBe(20000);
    expect(niceMax(2300)).toBe(2500);
    expect(niceMax(42000)).toBe(50000);
  });

  it('draws one bar per day, scaled to the axis, with a tooltip on hover', async () => {
    const f = TestBed.createComponent(BarChart);
    f.componentRef.setInput('data', [
      { key: 'a', label: '1 Dec', value: 5000, detail: '10 bills' },
      { key: 'b', label: '2 Dec', value: 10000, detail: '20 bills' },
      { key: 'c', label: '3 Dec', value: 0 },
    ]);
    f.detectChanges();
    await f.whenStable();
    const el: HTMLElement = f.nativeElement;
    const bars = [...el.querySelectorAll<HTMLElement>('.bar')];
    expect(bars.map((b) => b.style.height)).toEqual(['50%', '100%', '0%']);

    el.querySelectorAll<HTMLElement>('.col')[1].dispatchEvent(new Event('mouseenter'));
    f.detectChanges();
    const tip = el.querySelector('.tip')!;
    expect(tip.textContent).toContain('2 Dec');
    expect(tip.textContent).toContain('20 bills');
  });
});
