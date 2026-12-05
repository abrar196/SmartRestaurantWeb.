import { HttpErrorResponse } from '@angular/common/http';

/**
 * True when the request never got a real answer from the API: no connection (status 0) or the proxy in front of it says
 * the API is down (502/503/504). Such a failure is not a "no" from the server, so it must not sign anyone out.
 */
export function isNetworkFailure(err: unknown): boolean {
  return err instanceof HttpErrorResponse && (err.status === 0 || err.status === 502 || err.status === 503 || err.status === 504);
}
