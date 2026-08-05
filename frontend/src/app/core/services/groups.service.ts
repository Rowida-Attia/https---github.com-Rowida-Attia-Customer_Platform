import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Group } from '../models/group.model';

@Injectable({ providedIn: 'root' })
export class GroupsService {
  private readonly baseUrl = `${environment.apiUrl}/groups`;

  constructor(private readonly http: HttpClient) {}

  list(): Observable<Group[]> {
    return this.http.get<Group[]>(this.baseUrl);
  }

  get(id: string): Observable<Group> {
    return this.http.get<Group>(`${this.baseUrl}/${id}`);
  }

  create(payload: {
    name: string;
    description?: string | null;
    memberIds?: string[];
    businessEntityIds?: string[];
  }): Observable<Group> {
    return this.http.post<Group>(this.baseUrl, payload);
  }

  update(
    id: string,
    payload: {
      name?: string;
      description?: string | null;
      memberIds?: string[];
      businessEntityIds?: string[];
    },
  ): Observable<Group> {
    return this.http.put<Group>(`${this.baseUrl}/${id}`, payload);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }

  addMember(groupId: string, userId: string): Observable<Group> {
    return this.http.post<Group>(`${this.baseUrl}/${groupId}/members`, { userId });
  }

  removeMember(groupId: string, userId: string): Observable<Group> {
    return this.http.delete<Group>(`${this.baseUrl}/${groupId}/members/${userId}`);
  }
}
