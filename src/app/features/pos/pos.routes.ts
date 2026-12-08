import { Routes } from '@angular/router';

/** POS feature routes, mounted at /orders (the URL staff already use). */
export const POS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/pos-page/pos-page').then((m) => m.PosPage),
  },
];
