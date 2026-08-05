import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Task, TaskPayload, TaskStatus, TaskType } from '../models/task.model';

export interface TaskFilters {
  assigneeId?: string;
  businessEntityId?: string;
  communicationId?: string;
  type?: TaskType;
  status?: TaskStatus;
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

  update(
    id: string,
    payload: Partial<Pick<TaskPayload, 'title' | 'description' | 'dueDate' | 'assigneeId'>>,
  ): Observable<Task> {
    return this.http.put<Task>(`${this.baseUrl}/${id}`, payload);
  }

  updateStatus(id: string, status: TaskStatus): Observable<Task> {
    return this.http.patch<Task>(`${this.baseUrl}/${id}/status`, { status });
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }
}
