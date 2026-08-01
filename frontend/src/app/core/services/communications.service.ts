import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Communication, CommunicationStatus, CommunicationType } from '../models/communication.model';

@Injectable({ providedIn: 'root' })
export class CommunicationsService {
  private readonly baseUrl = `${environment.apiUrl}/communications`;

  constructor(private readonly http: HttpClient) {}

  list(): Observable<Communication[]> {
    return this.http.get<Communication[]>(this.baseUrl);
  }

  create(payload: {
    type: CommunicationType;
    scheduledAt: string;
    notes?: string | null;
    organization?: string | null;
    contactPerson?: string | null;
    position?: string | null;
    participantIds: string[];
  }): Observable<Communication> {
    return this.http.post<Communication>(this.baseUrl, payload);
  }

  update(
    id: string,
    payload: {
      type: CommunicationType;
      scheduledAt: string;
      notes?: string | null;
      organization?: string | null;
      contactPerson?: string | null;
      position?: string | null;
      participantIds: string[];
    }
  ): Observable<Communication> {
    return this.http.put<Communication>(`${this.baseUrl}/${id}`, payload);
  }

  updateStatus(id: string, status: CommunicationStatus): Observable<Communication> {
    return this.http.patch<Communication>(`${this.baseUrl}/${id}/status`, { status });
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }
}
