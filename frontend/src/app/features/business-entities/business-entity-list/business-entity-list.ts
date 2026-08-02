import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { AuthService } from '../../../core/services/auth.service';
import { TiersService } from '../../../core/services/tiers.service';
import { GroupsService } from '../../../core/services/groups.service';
import { Tier } from '../../../core/models/tier.model';
import { Group } from '../../../core/models/group.model';
import { BusinessEntity, BusinessEntityAudit, BusinessEntityType } from '../../../core/models/business-entity.model';
import { BusinessEntityEditModal } from '../business-entity-edit-modal/business-entity-edit-modal';
import { BusinessEntityCreateModal } from '../business-entity-create-modal/business-entity-create-modal';
import { BusinessEntityAssignGroupModal } from '../business-entity-assign-group-modal/business-entity-assign-group-modal';
import { canEditEntity, myGroupIds } from '../../../core/utils/group-access.util';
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

interface FieldHistoryGroup {
  field: HistoryFieldKey;
  entries: FieldHistoryEntry[];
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
    NgTemplateOutlet,
    FormsModule,
    BusinessEntityEditModal,
    BusinessEntityCreateModal,
    BusinessEntityAssignGroupModal,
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

    return this.entities().filter((entity) => {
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

  /** Update history for a single field, shown directly beneath that field's current value in the view popup. */
  historyFor(field: HistoryFieldKey): FieldHistoryEntry[] {
    return this.viewModalHistory().find((g) => g.field === field)?.entries ?? [];
  }

  setViewMode(mode: EntityViewMode): void {
    this.viewMode.set(mode);
  }

  setSearchTerm(value: string): void {
    this.searchTerm.set(value);
  }

  setTypeFilter(value: TypeFilter): void {
    this.typeFilter.set(value);
  }

  setClassificationFilter(value: ClassificationFilter): void {
    this.classificationFilter.set(value);
  }

  setGroupFilter(value: string): void {
    this.groupFilter.set(value);
  }

  clearFilters(): void {
    this.searchTerm.set('');
    this.typeFilter.set('ALL');
    this.classificationFilter.set('ALL');
    this.groupFilter.set('ALL');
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

  deleteEntity(entity: BusinessEntity): void {
    if (!confirm(`Delete business entity "${entity.name}"?`)) return;
    this.entitiesService.delete(entity.id).subscribe({
      next: () => this.refresh(),
      error: () => this.errorMessage.set('Failed to delete business entity.'),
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
