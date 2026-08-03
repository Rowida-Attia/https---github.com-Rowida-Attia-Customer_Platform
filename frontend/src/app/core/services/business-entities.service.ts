import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  BusinessEntity,
  BusinessEntityAttendee,
  BusinessEntityAttendeePayload,
  BusinessEntityAudit,
  BusinessEntityEditPayload,
} from '../models/business-entity.model';

@Injectable({ providedIn: 'root' })
export class BusinessEntitiesService {
  private readonly baseUrl = `${environment.apiUrl}/business-entities`;
  private readonly dataUrl = `${environment.apiUrl}/business-entity-data`;

  constructor(private readonly http: HttpClient) {}

  list(): Observable<BusinessEntity[]> {
    return this.http.get<BusinessEntity[]>(this.baseUrl);
  }

  get(id: string): Observable<BusinessEntity> {
    return this.http.get<BusinessEntity>(`${this.baseUrl}/${id}`);
  }

  create(payload: BusinessEntityEditPayload & { data?: string | null }): Observable<BusinessEntity> {
    return this.http.post<BusinessEntity>(this.baseUrl, payload);
  }

  update(id: string, payload: Partial<BusinessEntityEditPayload>): Observable<BusinessEntity> {
    return this.http.put<BusinessEntity>(`${this.baseUrl}/${id}`, payload);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }

  assignToGroup(id: string, groupId: string): Observable<BusinessEntity> {
    return this.http.post<BusinessEntity>(`${this.baseUrl}/${id}/groups`, { groupId });
  }

  unassignFromGroup(id: string, groupId: string): Observable<BusinessEntity> {
    return this.http.delete<BusinessEntity>(`${this.baseUrl}/${id}/groups/${groupId}`);
  }

  getAudit(id: string): Observable<BusinessEntityAudit[]> {
    return this.http.get<BusinessEntityAudit[]>(`${this.baseUrl}/${id}/audit`);
  }

  maintainData(id: string, data: string): Observable<BusinessEntity> {
    return this.http.patch<BusinessEntity>(`${this.dataUrl}/${id}`, { data });
  }

  listAttendees(id: string): Observable<BusinessEntityAttendee[]> {
    return this.http.get<BusinessEntityAttendee[]>(`${this.baseUrl}/${id}/attendees`);
  }

  createAttendee(id: string, payload: BusinessEntityAttendeePayload): Observable<BusinessEntityAttendee> {
    return this.http.post<BusinessEntityAttendee>(`${this.baseUrl}/${id}/attendees`, payload);
  }

  updateAttendee(
    id: string,
    attendeeId: string,
    payload: BusinessEntityAttendeePayload,
  ): Observable<BusinessEntityAttendee> {
    return this.http.put<BusinessEntityAttendee>(`${this.baseUrl}/${id}/attendees/${attendeeId}`, payload);
  }

  deleteAttendee(id: string, attendeeId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}/attendees/${attendeeId}`);
  }
}
