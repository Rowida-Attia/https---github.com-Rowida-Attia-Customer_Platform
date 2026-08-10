import { Component, EventEmitter, Input, OnInit, Output, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { forkJoin } from 'rxjs';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { LocaleService } from '../../../core/services/locale.service';
import {
  BusinessEntity,
  BusinessEntityAttendee,
  BusinessEntityAudit,
} from '../../../core/models/business-entity.model';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';
import { classificationLabel, rowStyleFor, typeLabel } from '../entity-presentation.util';
import {
  FieldHistoryEntry,
  HistoryFieldKey,
  buildFieldEntries,
  fieldHistoryCount,
  formatHistoryValue,
} from '../field-history.util';

type FieldTone = 'indigo' | 'blue' | 'green' | 'purple' | 'teal' | 'amber';

interface ViewField {
  labelKey: string;
  value: string;
  icon: string;
  tone: FieldTone;
  /** Set on the audited metrics, which can open their timeline inside the popup. */
  historyField: HistoryFieldKey | null;
  /** Number of recorded values; 1 means the value has never changed. */
  historyCount: number;
  /** `value` is an i18n key (e.g. classification) rather than literal display text. */
  translateValue?: boolean;
  /** Forces LTR rendering — for values like phone numbers whose grouped digits reorder under RTL bidi. */
  valueDir?: 'ltr';
}

interface OpenHistory {
  labelKey: string;
  entries: FieldHistoryEntry[];
}

@Component({
  selector: 'app-business-entity-view-modal',
  imports: [DatePipe, RouterLink, Modal, ModalFooter, TranslateModule],
  templateUrl: './business-entity-view-modal.html',
  styleUrl: './business-entity-view-modal.scss',
})
export class BusinessEntityViewModal implements OnInit {
  @Input({ required: true }) entityId!: string;
  @Output() closed = new EventEmitter<void>();

  private readonly entitiesService = inject(BusinessEntitiesService);
  readonly locale = inject(LocaleService);

  readonly entity = signal<BusinessEntity | null>(null);
  readonly audits = signal<BusinessEntityAudit[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly activeHistoryField = signal<HistoryFieldKey | null>(null);

  readonly title = computed(() => this.entity()?.name ?? '');
  readonly titleFallbackKey = 'entities.view.fallbackTitle';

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
      labelKey: string,
      value: number | null | undefined,
      icon: string,
      tone: FieldTone,
      field: HistoryFieldKey,
      format?: 'percent' | 'alignment',
    ): ViewField => {
      let display = '—';
      if (value !== null && value !== undefined) {
        if (format === 'percent') display = `${value}%`;
        else if (format === 'alignment') display = `${value} / 10`;
        else display = `${value}`;
      }
      return {
        labelKey,
        value: display,
        icon,
        tone,
        historyField: field,
        historyCount: fieldHistoryCount(entity, field, audits),
      };
    };

    const plain = (
      labelKey: string,
      value: string,
      icon: string,
      tone: FieldTone,
      opts?: { translateValue?: boolean; valueDir?: 'ltr' },
    ): ViewField => ({
      labelKey,
      value,
      icon,
      tone,
      historyField: null,
      historyCount: 0,
      translateValue: opts?.translateValue,
      valueDir: opts?.valueDir,
    });

    return [
      plain('presentation.fieldLabels.email', entity.email || '—', 'pi-envelope', 'indigo'),
      plain('presentation.fieldLabels.phone', entity.phone || '—', 'pi-phone', 'blue', { valueDir: 'ltr' }),
      metric('presentation.fieldLabels.totalRevenue', entity.totalRevenue, 'pi-dollar', 'green', 'totalRevenue'),
      metric(
        'presentation.fieldLabels.successfulOpportunityRate',
        entity.successfulOpportunityRate,
        'pi-chart-line',
        'blue',
        'successfulOpportunityRate',
        'percent',
      ),
      metric(
        'presentation.fieldLabels.partnershipDurationMonths',
        entity.partnershipDurationMonths,
        'pi-calendar',
        'purple',
        'partnershipDurationMonths',
      ),
      metric(
        'presentation.fieldLabels.strategicAlignment',
        entity.strategicAlignment,
        'pi-compass',
        'teal',
        'strategicAlignment',
        'alignment',
      ),
      metric(
        'presentation.fieldLabels.customerBudgetSize',
        entity.customerBudgetSize,
        'pi-briefcase',
        'amber',
        'customerBudgetSize',
      ),
      metric('presentation.fieldLabels.points', entity.points, 'pi-star', 'amber', 'points'),
      plain(
        'presentation.fieldLabels.classification',
        entity.classification ? classificationLabel(entity.classification) : '—',
        'pi-tag',
        'indigo',
        { translateValue: true },
      ),
      plain(
        'common.groups',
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
      labelKey: this.fields().find((f) => f.historyField === field)?.labelKey ?? '',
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
        this.errorMessage.set('errors.entities.loadFailed');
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
