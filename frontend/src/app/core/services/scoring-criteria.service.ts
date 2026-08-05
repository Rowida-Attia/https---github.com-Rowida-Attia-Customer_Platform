import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ScoringCriteriaResponse, ScoringCriterion } from '../models/scoring-criterion.model';

@Injectable({ providedIn: 'root' })
export class ScoringCriteriaService {
  private readonly baseUrl = `${environment.apiUrl}/scoring-criteria`;

  constructor(private readonly http: HttpClient) {}

  list(): Observable<ScoringCriteriaResponse> {
    return this.http.get<ScoringCriteriaResponse>(this.baseUrl);
  }

  create(payload: { key: string; label: string; weight: number; maxValue: number; isActive?: boolean }): Observable<ScoringCriterion> {
    return this.http.post<ScoringCriterion>(this.baseUrl, payload);
  }

  update(
    id: string,
    payload: Partial<{ label: string; weight: number; maxValue: number; isActive: boolean }>,
  ): Observable<ScoringCriterion> {
    return this.http.put<ScoringCriterion>(`${this.baseUrl}/${id}`, payload);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }
}
