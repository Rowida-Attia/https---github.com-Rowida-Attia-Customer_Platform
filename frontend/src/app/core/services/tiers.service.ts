import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Tier } from '../models/tier.model';

@Injectable({ providedIn: 'root' })
export class TiersService {
  private readonly baseUrl = `${environment.apiUrl}/tiers`;

  constructor(private readonly http: HttpClient) {}

  list(): Observable<Tier[]> {
    return this.http.get<Tier[]>(this.baseUrl);
  }

  create(payload: {
    name: string;
    level: number;
    description?: string | null;
    minScore?: number | null;
    maxScore?: number | null;
    visibleToCeo?: boolean;
  }): Observable<Tier> {
    return this.http.post<Tier>(this.baseUrl, payload);
  }

  update(
    id: string,
    payload: {
      name?: string;
      level?: number;
      description?: string | null;
      minScore?: number | null;
      maxScore?: number | null;
      visibleToCeo?: boolean;
      /** When true, skip entity reclassification (use on all but the last batch update). */
      skipRecalculation?: boolean;
    }
  ): Observable<Tier> {
    return this.http.put<Tier>(`${this.baseUrl}/${id}`, payload);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }
}
