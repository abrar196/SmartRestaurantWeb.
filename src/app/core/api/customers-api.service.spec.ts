import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Reservation } from './api.models';
import { CustomersApiService } from './customers-api.service';

const res = (id: number) => ({ reservationId: id }) as Reservation;
const page = (ids: number[], p: number, total: number) => ({ items: ids.map(res), page: p, pageSize: 3, totalCount: total, totalPages: Math.ceil(total / 3) });

describe('CustomersApiService.recentReservations', () => {
  let api: CustomersApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(CustomersApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const expectPage = (n: number) => http.expectOne((r) => r.url.endsWith('/reservations') && r.params.get('page') === String(n) && r.params.get('search') === '01712345678');

  it('returns newest first when everything fits on one page', () => {
    let out: number[] = [];
    api.recentReservations('01712345678', 3).subscribe((r) => (out = r.map((x) => x.reservationId)));
    expectPage(1).flush(page([1, 2], 1, 2));
    expect(out).toEqual([2, 1]);
  });

  it('reads the last pages to get the newest bookings', () => {
    let out: number[] = [];
    api.recentReservations('01712345678', 3).subscribe((r) => (out = r.map((x) => x.reservationId)));
    expectPage(1).flush(page([1, 2, 3], 1, 7));
    expectPage(3).flush(page([7], 3, 7)); // short last page
    expectPage(2).flush(page([4, 5, 6], 2, 7));
    expect(out).toEqual([7, 6, 5]);
  });
});
