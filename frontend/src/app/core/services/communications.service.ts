import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  Communication,
  CommunicationAttachment,
  CommunicationStatus,
  CommunicationType,
  MeetingMode,
} from '../models/communication.model';
import { BusinessEntityType } from '../models/business-entity.model';
import { MessageDepartment } from '../models/task.model';

export interface CommunicationPayload {
  type: CommunicationType;
  scheduledAt: string;
  subject: string;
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
  durationMinutes?: number | null;
  participantIds: string[];
  entityAttendeeIds?: string[];
  coordinatorId?: string | null;
  /** Meetings only. Creates a before-meeting message task assigned to the scheduler, tagged to a department. */
  beforeMessage?: string | null;
  beforeMessageDepartment?: MessageDepartment | null;
  /** Meetings only. Creates an after-meeting message task assigned to the scheduler, tagged to a department. */
  afterMessage?: string | null;
  afterMessageDepartment?: MessageDepartment | null;
  /** Messages and calls. Creates a message task assigned to the scheduler, tagged to a department. */
  messageSenderDepartment?: MessageDepartment | null;
  /** Marks a call/message created from the Tasks ad-hoc flow. */
  isAdHoc?: boolean;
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

  getById(id: string): Observable<Communication> {
    return this.http.get<Communication>(`${this.baseUrl}/${id}`);
  }

  create(payload: CommunicationPayload): Observable<Communication> {
    return this.http.post<Communication>(this.baseUrl, payload);
  }

  update(id: string, payload: Partial<CommunicationPayload>): Observable<Communication> {
    return this.http.put<Communication>(`${this.baseUrl}/${id}`, payload);
  }

  updateStatus(id: string, status: CommunicationStatus): Observable<Communication> {
    return this.http.patch<Communication>(`${this.baseUrl}/${id}/status`, { status });
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }

  copy(id: string, scheduledAt: string): Observable<Communication> {
    return this.http.post<Communication>(`${this.baseUrl}/${id}/copy`, { scheduledAt });
  }

  // --- Attachments ----------------------------------------------------------

  listAttachments(communicationId: string): Observable<CommunicationAttachment[]> {
    return this.http.get<CommunicationAttachment[]>(`${this.baseUrl}/${communicationId}/attachments`);
  }

  uploadAttachments(communicationId: string, files: File[]): Observable<CommunicationAttachment[]> {
    const formData = new FormData();
    for (const file of files) formData.append('files', file, file.name);
    return this.http.post<CommunicationAttachment[]>(`${this.baseUrl}/${communicationId}/attachments`, formData);
  }

  deleteAttachment(communicationId: string, attachmentId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${communicationId}/attachments/${attachmentId}`);
  }

  /** Blob download so the auth interceptor's Bearer header is sent — a plain <a href> can't carry it. */
  downloadAttachment(communicationId: string, attachmentId: string): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/${communicationId}/attachments/${attachmentId}/download`, {
      responseType: 'blob',
    });
  }
}
