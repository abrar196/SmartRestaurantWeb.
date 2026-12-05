import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { CreateRecipeRequest, Recipe } from './api.models';

/** Recipes (bill of materials) per menu item, with versions and approval. */
@Injectable({ providedIn: 'root' })
export class RecipesApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/recipes`;

  /** All versions of a dish's recipe (empty if none). */
  versions(menuItemId: number): Observable<Recipe[]> {
    return this.http.get<Recipe[]>(`${this.base}/menu-item/${menuItemId}/versions`);
  }

  /** Creates the next version, inactive until approved. */
  create(body: CreateRecipeRequest): Observable<Recipe> {
    return this.http.post<Recipe>(this.base, body);
  }

  /** Makes this version the one used for orders (needs recipe.approve). */
  approve(recipeId: number): Observable<Recipe> {
    return this.http.post<Recipe>(`${this.base}/${recipeId}/approve`, {});
  }
}
