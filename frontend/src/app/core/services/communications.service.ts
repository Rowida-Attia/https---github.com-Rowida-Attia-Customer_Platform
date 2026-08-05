import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Communication, CommunicationStatus, CommunicationType, MeetingMode } from '../models/communication.model';
import { BusinessEntityType } from '../models/business-entity.model';

export interface CommunicationPayload {
  type: CommunicationType;
  scheduledAt: string;
  notes?: string | null;
  businessEntityId: string;
  organization?: string | null;
  contactPerson?: string | null;
  position?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  businessPartnerType?: BusinessEntityType | null;
  meetingMode?: MeetingMode | null;
  meetingLink?: string | null;
  location?: string | null;
  participantIds: string[];
  entityAttendeeIds?: string[];
}

@Injectable({ providedIn: 'root' })
export class CommunicationsService {
  private readonly baseUrl = `${environment.apiUrl}/communications`;

  constructor(private readonly http: HttpClient) {}

  list(params?: { businessEntityId?: string }): Observable<Communication[]> {
    const query: Record<string, string> = {};
    if (params?.businessEntityId) query['businessEntityId'] = params.businessEntityId;
    return this.http.get<Communication[]>(this.baseUrl, { params: query });
  }

  create(payload: CommunicationPayload): Observable<Communication> {
    return this.http.post<Communication>(this.baseUrl, payload);
  }

  update(id: string, payload: CommunicationPayload): Observable<Communication> {
    return this.http.put<Communication>(`${this.baseUrl}/${id}`, payload);
  }

  updateStatus(id: string, status: CommunicationStatus): Observable<Communication> {
    return this.http.patch<Communication>(`${this.baseUrl}/${id}/status`, { status });
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }
}
