import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  BusinessEntity,
  BusinessEntityAttendee,
  BusinessEntityAttendeePayload,
  BusinessEntityAudit,
  BusinessEntityBriefing,
  BusinessEntityEditPayload,
  EntityBrief,
  EntityBriefPayload,
  EntityProduct,
  EntityProductStatus,
  Product,
  RevenuePayload,
  RevenuePeriod,
} from '../models/business-entity.model';
import { SummaryCard } from '../models/summary-card.model';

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

  uploadLogo(id: string, file: File): Observable<BusinessEntity> {
    const body = new FormData();
    body.append('file', file);
    return this.http.post<BusinessEntity>(`${this.baseUrl}/${id}/logo`, body);
  }

  deleteLogo(id: string): Observable<BusinessEntity> {
    return this.http.delete<BusinessEntity>(`${this.baseUrl}/${id}/logo`);
  }

  getLogoBlob(id: string): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/${id}/logo`, { responseType: 'blob' });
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

  // --- Executive Briefing ----------------------------------------------------

  getBriefing(id: string): Observable<BusinessEntityBriefing> {
    return this.http.get<BusinessEntityBriefing>(`${this.baseUrl}/${id}/briefing`);
  }

  saveBrief(id: string, payload: Partial<EntityBriefPayload>): Observable<EntityBrief> {
    return this.http.put<EntityBrief>(`${this.baseUrl}/${id}/brief`, payload);
  }

  saveRevenue(id: string, payload: RevenuePayload): Observable<RevenuePeriod[]> {
    return this.http.put<RevenuePeriod[]>(`${this.baseUrl}/${id}/revenue`, payload);
  }

  getRevenueHistory(id: string): Observable<RevenuePeriod[]> {
    return this.http.get<RevenuePeriod[]>(`${this.baseUrl}/${id}/revenue`);
  }

  createRevenuePeriod(id: string, year: number, amountSar: number): Observable<RevenuePeriod> {
    return this.http.post<RevenuePeriod>(`${this.baseUrl}/${id}/revenue`, { year, amountSar });
  }

  updateRevenuePeriod(id: string, periodId: string, amountSar: number): Observable<RevenuePeriod> {
    return this.http.put<RevenuePeriod>(`${this.baseUrl}/${id}/revenue/${periodId}`, { amountSar });
  }

  listProductCatalog(): Observable<Product[]> {
    return this.http.get<Product[]>(`${this.baseUrl}/catalog/products`);
  }

  upsertEntityProduct(
    id: string,
    payload: { productId: string; status: EntityProductStatus; notes?: string | null },
  ): Observable<EntityProduct> {
    return this.http.put<EntityProduct>(`${this.baseUrl}/${id}/products`, payload);
  }

  removeEntityProduct(id: string, productId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}/products/${productId}`);
  }

  getSummaryCard(id: string): Observable<SummaryCard> {
    return this.http.get<SummaryCard>(`${this.baseUrl}/${id}/summary-card`);
  }
}
