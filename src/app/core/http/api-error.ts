import { HttpErrorResponse } from '@angular/common/http';

/**
 * Error body written by the API's ApiExceptionMiddleware:
 *   { statusCode, code, message, errors }
 * Model-validation failures from [ApiController] use ASP.NET's ValidationProblemDetails
 *   { title, status, errors: { Field: [messages] } }
 * so both shapes are handled here.
 */
export interface ApiError {
  status: number;
  code: string | null;
  message: string;
  errors: Record<string, string[]> | null;
}

export function toApiError(err: unknown): ApiError {
  if (!(err instanceof HttpErrorResponse)) {
    return { status: 0, code: null, message: 'Something went wrong.', errors: null };
  }
  if (err.status === 0) {
    return { status: 0, code: 'network', message: 'Cannot reach the server. Check your connection.', errors: null };
  }

  const body = (err.error ?? {}) as Record<string, unknown>;
  const errors = (body['errors'] as Record<string, string[]> | undefined) ?? null;
  const firstFieldError = errors ? Object.values(errors).flat()[0] : undefined;
  const message =
    (body['message'] as string | undefined) ??
    (body['Message'] as string | undefined) ??
    firstFieldError ??
    (body['title'] as string | undefined) ??
    defaultMessage(err.status);

  return { status: err.status, code: (body['code'] as string | undefined) ?? null, message, errors };
}

function defaultMessage(status: number): string {
  switch (status) {
    case 401: return 'Please sign in again.';
    case 403: return 'You do not have permission to do this.';
    case 404: return 'Not found.';
    case 409: return 'This was changed by someone else. Reload and try again.';
    case 429: return 'Too many attempts. Wait a minute and try again.';
    default: return status >= 500 ? 'Server error. Try again later.' : 'Request failed.';
  }
}
