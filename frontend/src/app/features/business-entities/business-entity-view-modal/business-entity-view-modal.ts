import { Component, EventEmitter, Input, OnInit, Output, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { forkJoin } from 'rxjs';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { LocaleService } from '../../../core/services/locale.service';
import { PermissionsService } from '../../../core/services/permissions.service';
import { BusinessEntity, BusinessEntityAudit } from '../../../core/models/business-entity.model';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';
import { EntityMetricColumn, metricColumnsForType } from '../entity-fields.util';
import { classificationLabel, rowStyleFor, typeLabel } from '../entity-presentation.util';
import {
  FieldHistoryEntry,
  HistoryFieldKey,
  TRACKED_HISTORY_FIELDS,
  buildFieldEntries,
  fieldHistoryCount,
  formatHistoryValue,
} from '../field-history.util';

type FieldTone = 'blue' | 'green' | 'purple' | 'teal' | 'amber';

interface ViewField {
  key: string;
  labelKey: string;
  value: string;
  suffixKey: string | null;
  icon: string;
  tone: FieldTone;
  /** Set on the audited metrics, which can open their timeline inside the popup. */
  historyField: HistoryFieldKey | null;
  /** Number of recorded values; 1 means the value has never changed. */
  historyCount: number;
}

const METRIC_APPEARANCE: Record<string, { icon: string; tone: FieldTone }> = {
  financialRevenue: { icon: 'pi-wallet', tone: 'green' },
  revenue: { icon: 'pi-wallet', tone: 'green' },
  opportunityRate: { icon: 'pi-chart-line', tone: 'blue' },
  duration: { icon: 'pi-calendar', tone: 'teal' },
  alignment: { icon: 'pi-bullseye', tone: 'blue' },
  clientBusinessAlignment: { icon: 'pi-bullseye', tone: 'blue' },
  clientBudgetSize: { icon: 'pi-wallet', tone: 'green' },
  growthOpportunities: { icon: 'pi-chart-line', tone: 'green' },
  paymentCommitment: { icon: 'pi-credit-card', tone: 'green' },
  productPortfolio: { icon: 'pi-box', tone: 'purple' },
  numberOfProductsInvolved: { icon: 'pi-th-large', tone: 'purple' },
  annualRenewalRate: { icon: 'pi-refresh', tone: 'teal' },
  score: { icon: 'pi-star', tone: 'amber' },
};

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
  /** When true, the footer shows Edit so the caller can open the edit popup. */
  @Input() canEdit = false;
  /** Hide "Open full page" when this popup is already opened from the profile. */
  @Input() showFullPageLink = true;
  @Output() closed = new EventEmitter<void>();
  @Output() edit = new EventEmitter<void>();

  private readonly entitiesService = inject(BusinessEntitiesService);
  private readonly permissions = inject(PermissionsService);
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

  readonly classificationKey = computed(() => {
    const classification = this.entity()?.classification;
    return classification ? classificationLabel(classification) : null;
  });

  readonly canViewGroups = computed(() => this.permissions.canView('entityGroups'));

  readonly groups = computed(() => this.entity()?.groups ?? []);

  readonly peopleFields = computed<ViewField[]>(() => {
    const entity = this.entity();
    if (!entity) return [];
    const keyDecisionMaker = entity.attendees?.[0] ?? null;

    return [
      this.plain(
        'accountOwner',
        'presentation.fieldLabels.accountOwner',
        entity.accountOwner?.name?.trim() || '—',
        'pi-user',
        'blue',
      ),
      this.plain(
        'keyDecisionMaker',
        'presentation.fieldLabels.keyDecisionMaker',
        keyDecisionMaker?.name?.trim() || '—',
        'pi-users',
        'purple',
      ),
      this.plain(
        'position',
        'presentation.fieldLabels.position',
        keyDecisionMaker?.position?.trim() || '—',
        'pi-briefcase',
        'amber',
      ),
    ];
  });

  /** Type-specific metrics (Partner / Client / End User). Classification stays a header badge. */
  readonly performanceFields = computed<ViewField[]>(() => {
    const entity = this.entity();
    if (!entity) return [];
    return metricColumnsForType(entity.type)
      .filter((column) => column.key !== 'classification')
      .map((column) => {
        const look = METRIC_APPEARANCE[column.key] ?? { icon: 'pi-chart-bar', tone: 'blue' as FieldTone };
        return this.metricFromColumn(entity, column, look.icon, look.tone);
      });
  });

  readonly openHistory = computed<OpenHistory | null>(() => {
    const entity = this.entity();
    const field = this.activeHistoryField();
    if (!entity || !field) return null;
    const labeled = [...this.peopleFields(), ...this.performanceFields()].find(
      (item) => item.historyField === field,
    );
    return {
      labelKey: labeled?.labelKey ?? '',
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
    return field.historyField !== null;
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

  openEdit(): void {
    this.edit.emit();
  }

  private metricFromColumn(
    entity: BusinessEntity,
    column: EntityMetricColumn,
    icon = '',
    tone: FieldTone = 'blue',
  ): ViewField {
    const raw = entity[column.field];
    let display = '—';
    let suffixKey: string | null = null;
    if (raw !== null && raw !== undefined && raw !== '') {
      if (column.format === 'percent') display = `${raw}%`;
      else if (column.format === 'alignment') display = `${raw} / 10`;
      else display = `${raw}`;
      if (column.key === 'duration') suffixKey = 'presentation.metricUnits.months';
    }
    const historyField = isTrackedHistoryField(column.field) ? column.field : null;
    return {
      key: column.key,
      labelKey: column.headerKey,
      value: display,
      suffixKey,
      icon,
      tone,
      historyField,
      historyCount: historyField ? fieldHistoryCount(entity, historyField, this.audits()) : 0,
    };
  }

  private plain(key: string, labelKey: string, value: string, icon: string, tone: FieldTone): ViewField {
    return {
      key,
      labelKey,
      value,
      suffixKey: null,
      icon,
      tone,
      historyField: null,
      historyCount: 0,
    };
  }
}

function isTrackedHistoryField(field: string): field is HistoryFieldKey {
  return (TRACKED_HISTORY_FIELDS as readonly string[]).includes(field);
}
