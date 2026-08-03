import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { AuthService } from '../../../core/services/auth.service';
import { TiersService } from '../../../core/services/tiers.service';
import { GroupsService } from '../../../core/services/groups.service';
import { Tier } from '../../../core/models/tier.model';
import { Group } from '../../../core/models/group.model';
import {
  BusinessEntity,
  BusinessEntityAttendee,
  BusinessEntityAudit,
  BusinessEntityType,
} from '../../../core/models/business-entity.model';
import { BusinessEntityEditModal } from '../business-entity-edit-modal/business-entity-edit-modal';
import { BusinessEntityCreateModal } from '../business-entity-create-modal/business-entity-create-modal';
import { BusinessEntityAssignGroupModal } from '../business-entity-assign-group-modal/business-entity-assign-group-modal';
import { canEditEntity, myGroupIds } from '../../../core/utils/group-access.util';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import {
  FieldHistoryEntry,
  HistoryFieldKey,
  TRACKED_HISTORY_FIELDS,
  buildFieldEntries,
  formatHistoryValue,
} from '../field-history.util';

const TYPE_LABELS: Record<BusinessEntityType, string> = {
  PARTNER: 'Partner',
  CLIENT: 'Client',
  END_USER: 'End User',
};

interface EntityRowStyle {
  bg: string;
  color: string;
  icon: string;
}

/** Decorative avatar look per business entity type, for visual scannability in the list. */
const TYPE_ROW_STYLES: Record<BusinessEntityType, EntityRowStyle> = {
  PARTNER: { bg: '#e0e7ff', color: '#4338ca', icon: 'pi-briefcase' },
  CLIENT: { bg: '#d1fae5', color: '#047857', icon: 'pi-building' },
  END_USER: { bg: '#fef3c7', color: '#b45309', icon: 'pi-user' },
};

type SortDirection = 'asc' | 'desc';

interface FieldHistoryGroup {
  field: HistoryFieldKey;
  entries: FieldHistoryEntry[];
}

const HISTORY_FIELD_LABELS: Record<HistoryFieldKey, string> = {
  name: 'Name',
  totalRevenue: 'Total Revenue',
  successfulOpportunityRate: 'Successful Opportunity Rate',
  partnershipDurationMonths: 'Partnership Duration',
  strategicAlignment: 'Strategic Alignment',
  customerBudgetSize: 'Customer Budget Size',
  points: 'Points',
  classification: 'Classification',
};

/** One labelled row of the view popup summary grid. */
interface ViewSummaryItem {
  label: string;
  value: string;
  icon: string;
  tone: 'indigo' | 'green' | 'blue' | 'amber' | 'purple' | 'teal';
}

interface TierSummaryCard {
  level: 1 | 2 | 3;
  label: string;
  range: string;
  count: number;
  percent: number;
  colorClass: string;
}

type EntityViewMode = 'table' | 'cards';
type ClassificationFilter = 'ALL' | 'Tier 1' | 'Tier 2' | 'Tier 3';
type TypeFilter = BusinessEntityType | 'ALL';

@Component({
  selector: 'app-business-entity-list',
  imports: [
    DatePipe,
    FormsModule,
    BusinessEntityEditModal,
    BusinessEntityCreateModal,
    BusinessEntityAssignGroupModal,
    ConfirmDialog,
  ],
  templateUrl: './business-entity-list.html',
  styleUrl: './business-entity-list.scss',
})
export class BusinessEntityList implements OnInit {
  private readonly entitiesService = inject(BusinessEntitiesService);
  private readonly tiersService = inject(TiersService);
  private readonly groupsService = inject(GroupsService);
  readonly auth = inject(AuthService);

  readonly entities = signal<BusinessEntity[]>([]);
  readonly memberGroupIds = signal<Set<string>>(new Set());
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);

  readonly viewMode = signal<EntityViewMode>('table');

  readonly groups = signal<Group[]>([]);

  readonly searchTerm = signal('');
  readonly typeFilter = signal<TypeFilter>('ALL');
  readonly classificationFilter = signal<ClassificationFilter>('ALL');
  readonly groupFilter = signal<string>('ALL');
  readonly filtersOpen = signal(false);
  readonly sortDirection = signal<SortDirection>('asc');

  readonly pageSize = signal(10);
  readonly currentPage = signal(1);
  readonly pageSizeOptions = [10, 25, 50];

  readonly hasActiveFilters = computed(
    () =>
      this.searchTerm().trim().length > 0 ||
      this.typeFilter() !== 'ALL' ||
      this.classificationFilter() !== 'ALL' ||
      this.groupFilter() !== 'ALL'
  );

  readonly filteredEntities = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    const type = this.typeFilter();
    const classification = this.classificationFilter();
    const groupId = this.groupFilter();

    const result = this.entities().filter((entity) => {
      if (type !== 'ALL' && entity.type !== type) return false;
      if (classification !== 'ALL' && entity.classification !== classification) return false;
      if (groupId !== 'ALL' && !entity.groups.some((g) => g.id === groupId)) return false;
      if (term) {
        const haystack = [entity.name, entity.email, entity.phone]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      return true;
    });

    const dir = this.sortDirection() === 'asc' ? 1 : -1;
    return [...result].sort((a, b) => dir * a.name.localeCompare(b.name));
  });

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.filteredEntities().length / this.pageSize())));

  readonly pageNumbers = computed(() => Array.from({ length: this.totalPages() }, (_, i) => i + 1));

  readonly pagedEntities = computed(() => {
    const page = Math.min(this.currentPage(), this.totalPages());
    const start = (page - 1) * this.pageSize();
    return this.filteredEntities().slice(start, start + this.pageSize());
  });

  readonly rangeStart = computed(() => {
    if (this.filteredEntities().length === 0) return 0;
    return (Math.min(this.currentPage(), this.totalPages()) - 1) * this.pageSize() + 1;
  });

  readonly rangeEnd = computed(() => {
    const start = this.rangeStart();
    return start === 0 ? 0 : start + this.pagedEntities().length - 1;
  });

  readonly averagePoints = computed(() => {
    const withPoints = this.filteredEntities().filter((e) => e.points !== null && e.points !== undefined);
    if (withPoints.length === 0) return null;
    const total = withPoints.reduce((sum, e) => sum + (e.points ?? 0), 0);
    return total / withPoints.length;
  });

  readonly tiers = signal<Tier[]>([]);
  readonly tier1MinScore = computed(() => this.tiers().find((t) => t.level === 1)?.minScore ?? 75);
  readonly tier2MinScore = computed(() => this.tiers().find((t) => t.level === 2)?.minScore ?? 50);

  readonly tierSummary = computed<TierSummaryCard[]>(() => {
    const withPoints = this.filteredEntities().filter((e) => e.points !== null && e.points !== undefined);
    const total = withPoints.length;
    const countInRange = (min: number, max: number) =>
      withPoints.filter((e) => e.points! >= min && e.points! <= max).length;

    const tier1Min = this.tier1MinScore();
    const tier2Min = this.tier2MinScore();

    const buckets: Omit<TierSummaryCard, 'percent'>[] = [
      { level: 1, label: 'Tier 1', range: `≥${tier1Min}`, count: countInRange(tier1Min, Infinity), colorClass: 'tier-1' },
      {
        level: 2,
        label: 'Tier 2',
        range: `${tier2Min}-${tier1Min - 1}`,
        count: countInRange(tier2Min, tier1Min - 1),
        colorClass: 'tier-2',
      },
      { level: 3, label: 'Tier 3', range: `<${tier2Min}`, count: countInRange(-Infinity, tier2Min - 1), colorClass: 'tier-3' },
    ];

    return buckets.map((bucket) => ({
      ...bucket,
      percent: total === 0 ? 0 : Math.round((bucket.count / total) * 100),
    }));
  });

  readonly viewModal = signal<BusinessEntity | null>(null);
  readonly viewModalHistory = signal<FieldHistoryGroup[]>([]);
  readonly viewHistoryLoading = signal(false);
  readonly editEntityId = signal<string | null>(null);
  readonly showCreateModal = signal(false);
  readonly showAssignGroupModal = signal(false);
  /** Entities passed to the assign-group modal: all entities when opened from the header button, or a single entity when opened from a row action. */
  readonly assignGroupTargetEntities = signal<BusinessEntity[]>([]);
  readonly assignGroupMode = signal<'bulk' | 'single'>('bulk');
  readonly entityPendingDelete = signal<BusinessEntity | null>(null);

  /** Cache of raw audit trails per entity, so reopening the view popup doesn't re-fetch. */
  private readonly auditsByEntity = new Map<string, BusinessEntityAudit[]>();

  ngOnInit(): void {
    this.refresh();
    this.loadTiers();
  }

  refresh(): void {
    this.loading.set(true);
    this.auditsByEntity.clear();
    forkJoin({
      entities: this.entitiesService.list(),
      groups: this.groupsService.list(),
    }).subscribe({
      next: ({ entities, groups }) => {
        this.entities.set(entities);
        this.groups.set(groups);
        const userId = this.auth.currentUser()?.id;
        this.memberGroupIds.set(userId ? myGroupIds(groups, userId) : new Set());
        this.loading.set(false);
      },
      error: () => {
        this.errorMessage.set('Failed to load business entities.');
        this.loading.set(false);
      },
    });
  }

  canEdit(entity: BusinessEntity): boolean {
    return canEditEntity(entity, this.auth.isAdmin(), this.memberGroupIds());
  }

  private loadTiers(): void {
    this.tiersService.list().subscribe({
      next: (tiers) => this.tiers.set(tiers),
      error: () => {},
    });
  }

  /** Builds one history entry list per field that has actually changed, keyed by field. */
  private buildViewHistory(entity: BusinessEntity, audits: BusinessEntityAudit[]): FieldHistoryGroup[] {
    const groups: FieldHistoryGroup[] = [];
    for (const field of TRACKED_HISTORY_FIELDS) {
      const entries = buildFieldEntries(entity, field, audits);
      if (entries.length <= 1) continue;
      groups.push({ field, entries });
    }
    return groups;
  }

  readonly viewAttendees = computed<BusinessEntityAttendee[]>(() => this.viewModal()?.attendees ?? []);

  readonly viewSummary = computed<ViewSummaryItem[]>(() => {
    const entity = this.viewModal();
    if (!entity) return [];
    return [
      { label: 'Email', value: entity.email || '—', icon: 'pi-envelope', tone: 'indigo' },
      { label: 'Phone Number', value: entity.phone || '—', icon: 'pi-phone', tone: 'indigo' },
      { label: 'Total Revenue', value: this.formatNumber(entity.totalRevenue), icon: 'pi-dollar', tone: 'green' },
      {
        label: 'Successful Opportunity Rate',
        value: this.formatNumber(entity.successfulOpportunityRate),
        icon: 'pi-chart-line',
        tone: 'blue',
      },
      {
        label: 'Partnership Duration',
        value: this.formatNumber(entity.partnershipDurationMonths),
        icon: 'pi-calendar',
        tone: 'purple',
      },
      {
        label: 'Strategic Alignment',
        value: this.formatNumber(entity.strategicAlignment),
        icon: 'pi-compass',
        tone: 'teal',
      },
      {
        label: 'Customer Budget Size',
        value: this.formatNumber(entity.customerBudgetSize),
        icon: 'pi-wallet',
        tone: 'amber',
      },
      { label: 'Points', value: this.formatNumber(entity.points), icon: 'pi-star', tone: 'amber' },
      { label: 'Classification', value: entity.classification || '—', icon: 'pi-tag', tone: 'indigo' },
      { label: 'Groups', value: this.groupNames(entity) || '—', icon: 'pi-users', tone: 'teal' },
    ];
  });

  historyLabel(field: HistoryFieldKey): string {
    return HISTORY_FIELD_LABELS[field] ?? field;
  }

  setViewMode(mode: EntityViewMode): void {
    this.viewMode.set(mode);
  }

  setSearchTerm(value: string): void {
    this.searchTerm.set(value);
    this.currentPage.set(1);
  }

  setTypeFilter(value: TypeFilter): void {
    this.typeFilter.set(value);
    this.currentPage.set(1);
  }

  setClassificationFilter(value: ClassificationFilter): void {
    this.classificationFilter.set(value);
    this.currentPage.set(1);
  }

  setGroupFilter(value: string): void {
    this.groupFilter.set(value);
    this.currentPage.set(1);
  }

  clearFilters(): void {
    this.searchTerm.set('');
    this.typeFilter.set('ALL');
    this.classificationFilter.set('ALL');
    this.groupFilter.set('ALL');
    this.currentPage.set(1);
  }

  toggleFilters(): void {
    this.filtersOpen.set(!this.filtersOpen());
  }

  toggleSort(): void {
    this.sortDirection.set(this.sortDirection() === 'asc' ? 'desc' : 'asc');
  }

  setPageSize(value: number): void {
    this.pageSize.set(Number(value));
    this.currentPage.set(1);
  }

  goToPage(page: number): void {
    this.currentPage.set(Math.min(Math.max(1, page), this.totalPages()));
  }

  prevPage(): void {
    this.goToPage(this.currentPage() - 1);
  }

  nextPage(): void {
    this.goToPage(this.currentPage() + 1);
  }

  rowStyle(entity: BusinessEntity): EntityRowStyle {
    return TYPE_ROW_STYLES[entity.type] ?? TYPE_ROW_STYLES.END_USER;
  }

  typeLabel(type: BusinessEntityType): string {
    return TYPE_LABELS[type] ?? type;
  }

  groupNames(entity: BusinessEntity): string {
    return entity.groups.map((g) => g.name).join(', ');
  }

  formatAverage(value: number | null): string {
    if (value === null) return '—';
    return value.toFixed(1);
  }

  formatNumber(value: number | null | undefined): string {
    if (value === null || value === undefined) return '—';
    return `${value}`;
  }

  askDeleteEntity(entity: BusinessEntity): void {
    this.entityPendingDelete.set(entity);
  }

  cancelDeleteEntity(): void {
    this.entityPendingDelete.set(null);
  }

  deleteEntity(entity: BusinessEntity): void {
    this.entitiesService.delete(entity.id).subscribe({
      next: () => {
        this.entityPendingDelete.set(null);
        this.refresh();
      },
      error: () => {
        this.entityPendingDelete.set(null);
        this.errorMessage.set('Failed to delete business entity.');
      },
    });
  }

  formatHistoryValue(value: unknown): string {
    return formatHistoryValue(value);
  }

  openView(entity: BusinessEntity): void {
    this.viewModal.set(entity);

    const cached = this.auditsByEntity.get(entity.id);
    if (cached) {
      this.viewModalHistory.set(this.buildViewHistory(entity, cached));
      return;
    }

    this.viewModalHistory.set([]);
    this.viewHistoryLoading.set(true);
    this.entitiesService.getAudit(entity.id).subscribe({
      next: (audits) => {
        this.auditsByEntity.set(entity.id, audits);
        this.viewModalHistory.set(this.buildViewHistory(entity, audits));
        this.viewHistoryLoading.set(false);
      },
      error: () => {
        this.viewHistoryLoading.set(false);
      },
    });
  }

  closeView(): void {
    this.viewModal.set(null);
    this.viewModalHistory.set([]);
  }

  openEdit(entity: BusinessEntity): void {
    this.editEntityId.set(entity.id);
  }

  closeEdit(): void {
    this.editEntityId.set(null);
  }

  onEditSaved(): void {
    this.editEntityId.set(null);
    this.refresh();
  }

  openCreate(): void {
    this.showCreateModal.set(true);
  }

  closeCreate(): void {
    this.showCreateModal.set(false);
  }

  onCreated(): void {
    this.showCreateModal.set(false);
    this.refresh();
  }

  openAssignGroupForEntity(entity: BusinessEntity): void {
    this.assignGroupTargetEntities.set([entity]);
    this.assignGroupMode.set('single');
    this.showAssignGroupModal.set(true);
  }

  closeAssignGroup(): void {
    this.showAssignGroupModal.set(false);
  }

  onGroupAssigned(): void {
    this.showAssignGroupModal.set(false);
    this.refresh();
  }
}
