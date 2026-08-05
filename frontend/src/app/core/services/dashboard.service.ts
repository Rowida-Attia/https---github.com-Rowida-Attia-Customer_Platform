import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { DashboardSummary } from '../models/dashboard.model';

@Injectable({ providedIn: 'root' })
export class DashboardService {
  private readonly baseUrl = `${environment.apiUrl}/dashboard`;

  constructor(private readonly http: HttpClient) {}

  getSummary(options?: { activityTake?: number }): Observable<DashboardSummary> {
    let params = new HttpParams();
    if (options?.activityTake != null) {
      params = params.set('activityTake', String(options.activityTake));
    }
    return this.http.get<DashboardSummary>(`${this.baseUrl}/summary`, { params });
  }
}
