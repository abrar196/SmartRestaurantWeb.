import { routes } from '../../app.routes';
import { NAV_GROUPS, routeMatches } from './nav-items';

const items = NAV_GROUPS.flatMap((g) => g.items);
const shellPaths = (routes.find((r) => r.path === '' && r.children)?.children ?? []).map((r) => '/' + r.path);

describe('sidebar navigation config', () => {
  it('gives every page exactly one home in the sidebar', () => {
    const seen = items.map((i) => i.route);
    expect(new Set(seen).size).toBe(seen.length);
    expect(new Set(NAV_GROUPS.map((g) => g.id)).size).toBe(NAV_GROUPS.length);
  });

  it('points every entry at a route that exists', () => {
    for (const i of items) expect(shellPaths).toContain(i.route);
  });

  it('matches whole path segments only', () => {
    expect(routeMatches('/kitchen', '/kitchen')).toBe(true);
    expect(routeMatches('/kitchen/123?x=1', '/kitchen')).toBe(true);
    expect(routeMatches('/kitchen-stations', '/kitchen')).toBe(false);
    expect(routeMatches('/orders#top', '/orders')).toBe(true);
  });
});
