import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Role, User } from '../models/user.model';

@Injectable({ providedIn: 'root' })
export class UsersService {
  private readonly baseUrl = `${environment.apiUrl}/users`;

  constructor(private readonly http: HttpClient) {}

  list(): Observable<User[]> {
    return this.http.get<User[]>(this.baseUrl);
  }

  create(payload: {
    email: string;
    name: string;
    password: string;
    role: Role;
    groupIds?: string[];
  }): Observable<User> {
    return this.http.post<User>(this.baseUrl, payload);
  }

  update(
    id: string,
    payload: {
      name?: string;
      role?: Role;
      groupIds?: string[];
    },
  ): Observable<User> {
    return this.http.put<User>(`${this.baseUrl}/${id}`, payload);
  }
}
