import { HttpParams } from '@angular/common/http';
import { Observable, expand, of, reduce } from 'rxjs';
import { PagedResult } from './api.models';

/** Reads every page (100 per request) and returns all items. */
export function fetchAllPages<T>(getPage: (params: HttpParams) => Observable<PagedResult<T>>, base = new HttpParams()): Observable<T[]> {
  const page = (n: number) => getPage(base.set('page', n).set('pageSize', 100));
  return page(1).pipe(
    expand((r) => (r.page < r.totalPages ? page(r.page + 1) : of())),
    reduce((all, r) => all.concat(r.items), [] as T[]),
  );
}
