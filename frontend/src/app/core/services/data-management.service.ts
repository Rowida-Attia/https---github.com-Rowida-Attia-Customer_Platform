import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface DataManagementManifestEntry {
  key: string;
  label: string;
  count: number;
}

export interface ImportRowError {
  id?: string;
  message: string;
}

export interface ImportEntityResult {
  key: string;
  label: string;
  created: number;
  updated: number;
  errors: ImportRowError[];
}

export interface ImportResponse {
  dryRun: boolean;
  results: ImportEntityResult[];
}

/**
 * Admin-only data import/export. Backend hard-gates every endpoint with
 * requireRole(ADMIN); the UI is additionally hidden behind the dataManagement
 * permission module so non-admins never see or reach this feature.
 */
@Injectable({ providedIn: 'root' })
export class DataManagementService {
  private readonly baseUrl = `${environment.apiUrl}/admin/data`;

  constructor(private readonly http: HttpClient) {}

  getManifest(): Observable<{ entities: DataManagementManifestEntry[] }> {
    return this.http.get<{ entities: DataManagementManifestEntry[] }>(`${this.baseUrl}/manifest`);
  }

  /** Blob download so the auth interceptor's Bearer header is sent — a plain <a href> can't carry it. */
  exportData(entityKeys?: string[]): Observable<Blob> {
    const params: Record<string, string> = {};
    if (entityKeys?.length) params['entities'] = entityKeys.join(',');
    return this.http.get(`${this.baseUrl}/export`, { params, responseType: 'blob' });
  }

  previewImport(file: File, entityKeys?: string[]): Observable<ImportResponse> {
    return this.upload(file, true, entityKeys);
  }

  commitImport(file: File, entityKeys?: string[]): Observable<ImportResponse> {
    return this.upload(file, false, entityKeys);
  }

  private upload(file: File, dryRun: boolean, entityKeys?: string[]): Observable<ImportResponse> {
    const formData = new FormData();
    formData.append('file', file);
    const params: Record<string, string> = { dryRun: String(dryRun) };
    if (entityKeys?.length) params['entities'] = entityKeys.join(',');
    return this.http.post<ImportResponse>(`${this.baseUrl}/import`, formData, { params });
  }
}
