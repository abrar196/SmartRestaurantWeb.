import { secondsLeft } from './live-hub.service';

const jwt = (payload: object) => `h.${btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.s`;

describe('secondsLeft', () => {
  it('reads the expiry of a token', () => {
    expect(secondsLeft(jwt({ exp: 1_000 }), 900_000)).toBe(100);
    expect(secondsLeft(jwt({ exp: 1_000 }), 1_100_000)).toBe(-100);
  });

  it('treats an unreadable token as expired, so a fresh one is fetched', () => {
    expect(secondsLeft('not-a-jwt')).toBe(0);
    expect(secondsLeft(jwt({ sub: 'x' }))).toBe(0);
  });
});
