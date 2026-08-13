import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Task } from '../models/task.model';
import { Communication } from '../models/communication.model';
import { MeetingMinute } from '../models/meeting-message.model';

/** Inbox task with a richly included communication (minutes, attachments, action tasks). */
export interface CeoInboxTask extends Task {
  communication?:
    | (NonNullable<Task['communication']> &
        Partial<Communication> & {
          minute?: MeetingMinute | null;
          tasks?: Task[];
        })
    | null;
}

@Injectable({ providedIn: 'root' })
export class CeoOfficeService {
  private readonly baseUrl = `${environment.apiUrl}/ceo-office`;

  constructor(private readonly http: HttpClient) {}

  inbox(): Observable<CeoInboxTask[]> {
    return this.http.get<CeoInboxTask[]>(`${this.baseUrl}/inbox`);
  }
}
