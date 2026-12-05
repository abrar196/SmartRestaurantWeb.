import { HttpErrorResponse } from '@angular/common/http';
import { toApiError } from './api-error';

describe('toApiError', () => {
  it('reads the API middleware shape { statusCode, code, message }', () => {
    const err = new HttpErrorResponse({
      status: 401,
      error: { statusCode: 401, code: 'mfa_required', message: 'Enter the 6-digit code', errors: null },
    });
    expect(toApiError(err)).toEqual({ status: 401, code: 'mfa_required', message: 'Enter the 6-digit code', errors: null });
  });

  it('uses the first field message from ValidationProblemDetails', () => {
    const err = new HttpErrorResponse({
      status: 400,
      error: { title: 'One or more validation errors occurred.', errors: { UserName: ['The UserName field is required.'] } },
    });
    expect(toApiError(err).message).toBe('The UserName field is required.');
  });

  it('reports a network failure', () => {
    expect(toApiError(new HttpErrorResponse({ status: 0 })).code).toBe('network');
  });

  it('falls back to a status message', () => {
    expect(toApiError(new HttpErrorResponse({ status: 429 })).message).toContain('Too many attempts');
  });
});
