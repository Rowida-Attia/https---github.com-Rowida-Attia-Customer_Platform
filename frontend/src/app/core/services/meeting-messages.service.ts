import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { MeetingMessage, MeetingMinute, MessageTemplate, MilestoneKind } from '../models/meeting-message.model';

@Injectable({ providedIn: 'root' })
export class MeetingMessagesService {
  private readonly communicationsUrl = `${environment.apiUrl}/communications`;
  private readonly templatesUrl = `${environment.apiUrl}/message-templates`;

  constructor(private readonly http: HttpClient) {}

  // --- Minutes ---------------------------------------------------------------

  getMinute(communicationId: string): Observable<MeetingMinute | null> {
    return this.http.get<MeetingMinute | null>(`${this.communicationsUrl}/${communicationId}/minutes`);
  }

  saveMinute(
    communicationId: string,
    payload: { summary: string; decisions?: string | null },
  ): Observable<MeetingMinute> {
    return this.http.put<MeetingMinute>(`${this.communicationsUrl}/${communicationId}/minutes`, payload);
  }

  deleteMinute(communicationId: string): Observable<void> {
    return this.http.delete<void>(`${this.communicationsUrl}/${communicationId}/minutes`);
  }

  // --- Messages ----------------------------------------------------------------

  listMessages(communicationId: string): Observable<MeetingMessage[]> {
    return this.http.get<MeetingMessage[]>(`${this.communicationsUrl}/${communicationId}/messages`);
  }

  addMilestone(
    communicationId: string,
    payload: { milestoneKind: MilestoneKind; body: string },
  ): Observable<MeetingMessage> {
    return this.http.post<MeetingMessage>(`${this.communicationsUrl}/${communicationId}/messages/milestone`, payload);
  }

  deleteMessage(communicationId: string, messageId: string): Observable<void> {
    return this.http.delete<void>(`${this.communicationsUrl}/${communicationId}/messages/${messageId}`);
  }

  // --- Templates (admin) -------------------------------------------------------

  listTemplates(): Observable<MessageTemplate[]> {
    return this.http.get<MessageTemplate[]>(this.templatesUrl);
  }

  createTemplate(payload: {
    trigger: 'BEFORE' | 'AFTER';
    name: string;
    bodyTemplate: string;
    offsetHours?: number;
    isActive?: boolean;
  }): Observable<MessageTemplate> {
    return this.http.post<MessageTemplate>(this.templatesUrl, payload);
  }

  updateTemplate(
    id: string,
    payload: Partial<{ name: string; bodyTemplate: string; offsetHours: number; isActive: boolean }>,
  ): Observable<MessageTemplate> {
    return this.http.put<MessageTemplate>(`${this.templatesUrl}/${id}`, payload);
  }

  deleteTemplate(id: string): Observable<void> {
    return this.http.delete<void>(`${this.templatesUrl}/${id}`);
  }
}
