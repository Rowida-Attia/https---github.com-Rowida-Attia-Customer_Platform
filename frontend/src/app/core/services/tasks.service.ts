import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Task, TaskAttachment, TaskPayload, TaskStatus, TaskType } from '../models/task.model';
import { Communication } from '../models/communication.model';
import { MeetingMinute } from '../models/meeting-message.model';

/** Follow-up task with a richly included communication (minutes, attachments, action tasks). */
export interface CeoInboxTask extends Task {
  communication?:
    | (NonNullable<Task['communication']> &
        Partial<Communication> & {
          minute?: MeetingMinute | null;
          tasks?: Task[];
        })
    | null;
}

export interface TaskFilters {
  assigneeId?: string;
  businessEntityId?: string;
  communicationId?: string;
  type?: TaskType;
  status?: TaskStatus;
}

export interface MeetingFollowUpPayload {
  communicationId: string;
  dueDate?: string | null;
}

@Injectable({ providedIn: 'root' })
export class TasksService {
  private readonly baseUrl = `${environment.apiUrl}/tasks`;

  constructor(private readonly http: HttpClient) {}

  list(filters?: TaskFilters): Observable<Task[]> {
    let params = new HttpParams();
    if (filters) {
      for (const [key, value] of Object.entries(filters)) {
        if (value) params = params.set(key, value);
      }
    }
    return this.http.get<Task[]>(this.baseUrl, { params });
  }

  create(payload: TaskPayload): Observable<Task> {
    return this.http.post<Task>(this.baseUrl, payload);
  }

  /** CEO/admin: get-or-create Update Meeting Details for a meeting. */
  createMeetingFollowUp(payload: MeetingFollowUpPayload): Observable<CeoInboxTask> {
    return this.http.post<CeoInboxTask>(`${this.baseUrl}/meeting-follow-up`, payload);
  }

  update(
    id: string,
    payload: Partial<
      Pick<
        TaskPayload,
        'title' | 'description' | 'dueDate' | 'assigneeId' | 'actionType' | 'department' | 'businessEntityId'
      >
    >,
  ): Observable<Task> {
    return this.http.put<Task>(`${this.baseUrl}/${id}`, payload);
  }

  updateStatus(
    id: string,
    status: TaskStatus,
    resolutionDescription?: string | null,
  ): Observable<Task> {
    return this.http.patch<Task>(`${this.baseUrl}/${id}/status`, {
      status,
      ...(resolutionDescription !== undefined ? { resolutionDescription } : {}),
    });
  }

  uploadAttachments(taskId: string, files: File[]): Observable<TaskAttachment[]> {
    const formData = new FormData();
    for (const file of files) formData.append('files', file, file.name);
    return this.http.post<TaskAttachment[]>(`${this.baseUrl}/${taskId}/attachments`, formData);
  }

  downloadAttachment(taskId: string, attachmentId: string): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/${taskId}/attachments/${attachmentId}/download`, {
      responseType: 'blob',
    });
  }

  deleteAttachment(taskId: string, attachmentId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${taskId}/attachments/${attachmentId}`);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }

  completeMeetingFollowUp(
    id: string,
    payload: {
      status: string;
      minutes: { summary: string; decisions?: string | null };
      actions: Array<{
        title: string;
        actionType: string;
        description?: string | null;
        dueDate?: string | null;
        assigneeId: string;
      }>;
    },
  ): Observable<Task> {
    return this.http.post<Task>(`${this.baseUrl}/${id}/complete-meeting-follow-up`, payload);
  }
}
