import { Component, EventEmitter, Input, OnInit, Output, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import {
  BusinessEntity,
  BusinessEntityAttendee,
  BusinessEntityAudit,
} from '../../../core/models/business-entity.model';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';
import { rowStyleFor, typeLabel } from '../entity-presentation.util';
import {
  FieldHistoryEntry,
  HistoryFieldKey,
  buildFieldEntries,
  fieldHistoryCount,
  formatHistoryValue,
} from '../field-history.util';

type FieldTone = 'indigo' | 'blue' | 'green' | 'purple' | 'teal' | 'amber';

interface ViewField {
  label: string;
  value: string;
  icon: string;
  tone: FieldTone;
  /** Set on the audited metrics, which can open their timeline inside the popup. */
  historyField: HistoryFieldKey | null;
  /** Number of recorded values; 1 means the value has never changed. */
  historyCount: number;
}

interface OpenHistory {
  label: string;
  entries: FieldHistoryEntry[];
}

@Component({
  selector: 'app-business-entity-view-modal',
  imports: [DatePipe, RouterLink, Modal, ModalFooter],
  templateUrl: './business-entity-view-modal.html',
  styleUrl: './business-entity-view-modal.scss',
})
export class BusinessEntityViewModal implements OnInit {
  @Input({ required: true }) entityId!: string;
  @Output() closed = new EventEmitter<void>();

  private readonly entitiesService = inject(BusinessEntitiesService);

  readonly entity = signal<BusinessEntity | null>(null);
  readonly audits = signal<BusinessEntityAudit[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly activeHistoryField = signal<HistoryFieldKey | null>(null);

  readonly title = computed(() => this.entity()?.name ?? 'Business Entity');

  readonly headerIcon = computed(() => {
    const entity = this.entity();
    return entity ? rowStyleFor(entity.type).icon : 'pi-building';
  });

  readonly typeName = computed(() => {
    const entity = this.entity();
    return entity ? typeLabel(entity.type) : '';
  });

  readonly attendees = computed<BusinessEntityAttendee[]>(() => this.entity()?.attendees ?? []);

  readonly fields = computed<ViewField[]>(() => {
    const entity = this.entity();
    if (!entity) return [];
    const audits = this.audits();

    const metric = (
      label: string,
      value: number | null | undefined,
      icon: string,
      tone: FieldTone,
      field: HistoryFieldKey,
    ): ViewField => ({
      label,
      value: value === null || value === undefined ? '—' : `${value}`,
      icon,
      tone,
      historyField: field,
      historyCount: fieldHistoryCount(entity, field, audits),
    });

    const plain = (label: string, value: string, icon: string, tone: FieldTone): ViewField => ({
      label,
      value,
      icon,
      tone,
      historyField: null,
      historyCount: 0,
    });

    return [
      plain('Email', entity.email || '—', 'pi-envelope', 'indigo'),
      plain('Phone Number', entity.phone || '—', 'pi-phone', 'blue'),
      metric('Total Revenue', entity.totalRevenue, 'pi-dollar', 'green', 'totalRevenue'),
      metric(
        'Successful Opportunity Rate',
        entity.successfulOpportunityRate,
        'pi-chart-line',
        'blue',
        'successfulOpportunityRate',
      ),
      metric(
        'Partnership Duration',
        entity.partnershipDurationMonths,
        'pi-calendar',
        'purple',
        'partnershipDurationMonths',
      ),
      metric('Strategic Alignment', entity.strategicAlignment, 'pi-compass', 'teal', 'strategicAlignment'),
      metric('Customer Budget Size', entity.customerBudgetSize, 'pi-briefcase', 'amber', 'customerBudgetSize'),
      metric('Points', entity.points, 'pi-star', 'amber', 'points'),
      plain('Classification', entity.classification || '—', 'pi-tag', 'indigo'),
      plain(
        'Groups',
        entity.groups.length > 0 ? entity.groups.map((g) => g.name).join(', ') : '—',
        'pi-users',
        'green',
      ),
    ];
  });

  readonly openHistory = computed<OpenHistory | null>(() => {
    const entity = this.entity();
    const field = this.activeHistoryField();
    if (!entity || !field) return null;
    return {
      label: this.fields().find((f) => f.historyField === field)?.label ?? '',
      entries: buildFieldEntries(entity, field, this.audits()),
    };
  });

  ngOnInit(): void {
    forkJoin({
      entity: this.entitiesService.get(this.entityId),
      audits: this.entitiesService.getAudit(this.entityId),
    }).subscribe({
      next: ({ entity, audits }) => {
        this.entity.set(entity);
        this.audits.set(audits);
        this.loading.set(false);
      },
      error: () => {
        this.errorMessage.set('Failed to load business entity.');
        this.loading.set(false);
      },
    });
  }

  hasHistory(field: ViewField): boolean {
    return field.historyField !== null && field.historyCount > 1;
  }

  isHistoryOpen(field: ViewField): boolean {
    return field.historyField !== null && this.activeHistoryField() === field.historyField;
  }

  toggleHistory(field: ViewField): void {
    const key = field.historyField;
    if (!key) return;
    this.activeHistoryField.set(this.activeHistoryField() === key ? null : key);
  }

  formatHistoryValue(value: unknown): string {
    return formatHistoryValue(value);
  }

  close(): void {
    this.closed.emit();
  }
}
