import { safeReturnUrl } from './login';

describe('safeReturnUrl', () => {
  it('keeps a path inside the app', () => {
    expect(safeReturnUrl('/orders')).toBe('/orders');
    expect(safeReturnUrl('/bills?session=4')).toBe('/bills?session=4');
  });

  it('sends anything else to the home page', () => {
    for (const bad of [null, '', 'https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', '/a\nb', '/login', '/login?returnUrl=/x']) {
      expect(safeReturnUrl(bad)).toBe('/');
    }
  });
});
