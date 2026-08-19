import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { forkJoin } from 'rxjs';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { AuthService } from '../../../core/services/auth.service';
import { PermissionsService } from '../../../core/services/permissions.service';
import { TiersService } from '../../../core/services/tiers.service';
import { GroupsService } from '../../../core/services/groups.service';
import { Tier } from '../../../core/models/tier.model';
import { Group } from '../../../core/models/group.model';
import { BusinessEntity, BusinessEntityType } from '../../../core/models/business-entity.model';
import { BusinessEntityEditModal } from '../business-entity-edit-modal/business-entity-edit-modal';
import { BusinessEntityViewModal } from '../business-entity-view-modal/business-entity-view-modal';
import { BusinessEntityCreateModal } from '../business-entity-create-modal/business-entity-create-modal';
import { BusinessEntityAssignGroupModal } from '../business-entity-assign-group-modal/business-entity-assign-group-modal';
import { canEditEntity, myGroupIds } from '../../../core/utils/group-access.util';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { classificationLabel, typeLabel } from '../entity-presentation.util';

type SortDirection = 'asc' | 'desc';

interface TierSummaryCard {
  level: 1 | 2 | 3;
  labelKey: string;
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
    FormsModule,
    RouterLink,
    TranslateModule,
    BusinessEntityViewModal,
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
  private readonly route = inject(ActivatedRoute);
  readonly auth = inject(AuthService);
  readonly permissions = inject(PermissionsService);

  readonly entities = signal<BusinessEntity[]>([]);
  readonly memberGroupIds = signal<Set<string>>(new Set());
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);

  readonly viewMode = signal<EntityViewMode>('table');

  readonly groups = signal<Group[]>([]);

  readonly searchTerm = signal('');
  readonly typeFilter = signal<TypeFilter>('ALL');
  /** Default list view focuses on Tier 1 (CEO track). */
  readonly classificationFilter = signal<ClassificationFilter>('Tier 1');
  readonly groupFilter = signal<string>('ALL');
  readonly filtersOpen = signal(false);
  readonly sortDirection = signal<SortDirection>('asc');

  readonly pageSize = signal(10);
  readonly currentPage = signal(1);
  readonly pageSizeOptions = [10, 25, 50];

  readonly defaultClassificationFilter = computed<ClassificationFilter>(() => {
    const ceoTiers = this.ceoVisibleClassificationNames();
    if (this.auth.isCeo() && ceoTiers.length > 0 && !ceoTiers.includes('Tier 1')) {
      return ceoTiers[0] as ClassificationFilter;
    }
    return 'Tier 1';
  });

  /** Classification names the current user may see (all for non-CEO). */
  readonly ceoVisibleClassificationNames = computed(() =>
    this.tiers()
      .filter((t) => t.visibleToCeo)
      .map((t) => t.name)
      .sort((a, b) => a.localeCompare(b)),
  );

  readonly classificationOptions = computed<ClassificationFilter[]>(() => {
    if (!this.auth.isCeo()) {
      return ['Tier 1', 'Tier 2', 'Tier 3'];
    }
    const visible = this.ceoVisibleClassificationNames();
    return (visible.length > 0 ? visible : ['Tier 1']) as ClassificationFilter[];
  });

  /** Entities in scope for the current role (CEO limited by Settings visibility). */
  readonly scopedEntities = computed(() => {
    const all = this.entities();
    if (!this.auth.isCeo()) return all;
    const visible = new Set(this.ceoVisibleClassificationNames());
    if (visible.size === 0) return [];
    return all.filter((entity) => entity.classification != null && visible.has(entity.classification));
  });

  readonly hasActiveFilters = computed(
    () =>
      this.searchTerm().trim().length > 0 ||
      this.typeFilter() !== 'ALL' ||
      this.classificationFilter() !== this.defaultClassificationFilter() ||
      this.groupFilter() !== 'ALL'
  );

  readonly filteredEntities = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    const type = this.typeFilter();
    const classification = this.classificationFilter();
    const groupId = this.groupFilter();

    const result = this.scopedEntities().filter((entity) => {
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
    // Overview cards reflect the role-scoped set, not the Tier 1 default filter.
    const withPoints = this.scopedEntities().filter((e) => e.points !== null && e.points !== undefined);
    if (withPoints.length === 0) return null;
    const total = withPoints.reduce((sum, e) => sum + (e.points ?? 0), 0);
    return total / withPoints.length;
  });

  readonly tiers = signal<Tier[]>([]);
  readonly tier1MinScore = computed(() => this.tiers().find((t) => t.level === 1)?.minScore ?? 75);
  readonly tier2MinScore = computed(() => this.tiers().find((t) => t.level === 2)?.minScore ?? 50);

  readonly tierSummary = computed<TierSummaryCard[]>(() => {
    const withPoints = this.scopedEntities().filter((e) => e.points !== null && e.points !== undefined);
    const total = withPoints.length;
    const countInRange = (min: number, max: number) =>
      withPoints.filter((e) => e.points! >= min && e.points! <= max).length;

    const tier1Min = this.tier1MinScore();
    const tier2Min = this.tier2MinScore();
    const ceoVisibleLevels = new Set(
      this.auth.isCeo()
        ? this.tiers().filter((t) => t.visibleToCeo).map((t) => t.level)
        : [1, 2, 3],
    );

    const buckets: Omit<TierSummaryCard, 'percent'>[] = [
      {
        level: 1 as const,
        labelKey: 'presentation.tier.tier1',
        range: `≥${tier1Min}`,
        count: countInRange(tier1Min, Infinity),
        colorClass: 'tier-1',
      },
      {
        level: 2 as const,
        labelKey: 'presentation.tier.tier2',
        range: `${tier2Min}-${tier1Min - 1}`,
        count: countInRange(tier2Min, tier1Min - 1),
        colorClass: 'tier-2',
      },
      {
        level: 3 as const,
        labelKey: 'presentation.tier.tier3',
        range: `<${tier2Min}`,
        count: countInRange(-Infinity, tier2Min - 1),
        colorClass: 'tier-3',
      },
    ].filter((bucket) => ceoVisibleLevels.has(bucket.level));

    return buckets.map((bucket) => ({
      ...bucket,
      percent: total === 0 ? 0 : Math.round((bucket.count / total) * 100),
    }));
  });

  readonly viewEntityId = signal<string | null>(null);
  readonly editEntityId = signal<string | null>(null);
  readonly showCreateModal = signal(false);
  readonly showAssignGroupModal = signal(false);
  /** Entities passed to the assign-group modal: all entities when opened from the header button, or a single entity when opened from a row action. */
  readonly assignGroupTargetEntities = signal<BusinessEntity[]>([]);
  readonly assignGroupMode = signal<'bulk' | 'single'>('bulk');
  readonly entityPendingDelete = signal<BusinessEntity | null>(null);

  ngOnInit(): void {
    // The dashboard cards link here with ?type=, so honour it and open the filter
    // bar to show why the list is narrowed.
    const type = this.route.snapshot.queryParamMap.get('type');
    if (type === 'PARTNER' || type === 'CLIENT' || type === 'END_USER') {
      this.typeFilter.set(type);
      this.filtersOpen.set(true);
    }
    const classification = this.route.snapshot.queryParamMap.get('classification');
    if (
      classification === 'ALL' ||
      classification === 'Tier 1' ||
      classification === 'Tier 2' ||
      classification === 'Tier 3'
    ) {
      this.classificationFilter.set(classification);
      this.filtersOpen.set(true);
    }
    this.refresh();
    this.loadTiers();
  }

  private applyDefaultClassificationFromTiers(): void {
    const defaultFilter = this.defaultClassificationFilter();
    const current = this.classificationFilter();
    const options = this.classificationOptions();
    if (current !== 'ALL' && !options.includes(current)) {
      this.classificationFilter.set(defaultFilter);
      return;
    }
    // Keep Tier 1 default unless the user already changed the filter this session.
    if (current === 'Tier 1' && defaultFilter !== 'Tier 1') {
      this.classificationFilter.set(defaultFilter);
    }
  }

  refresh(): void {
    this.loading.set(true);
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
        this.errorMessage.set('errors.entities.listLoadFailed');
        this.loading.set(false);
      },
    });
  }

  canEdit(entity: BusinessEntity): boolean {
    return this.permissions.canEdit('businessEntities') && canEditEntity(entity, this.auth.isAdmin(), this.memberGroupIds());
  }

  private loadTiers(): void {
    this.tiersService.list().subscribe({
      next: (tiers) => {
        this.tiers.set(tiers);
        this.applyDefaultClassificationFromTiers();
      },
      error: () => {},
    });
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
    this.classificationFilter.set(this.defaultClassificationFilter());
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

  typeLabel(type: BusinessEntityType): string {
    return typeLabel(type);
  }

  classificationLabel(classification: string): string {
    return classificationLabel(classification);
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

  formatPercent(value: number | null | undefined): string {
    if (value === null || value === undefined) return '—';
    return `${value}%`;
  }

  formatAlignment(value: number | null | undefined): string {
    if (value === null || value === undefined) return '—';
    return `${value} / 10`;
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
        this.errorMessage.set('errors.entities.deleteFailed');
      },
    });
  }

  openView(entity: BusinessEntity): void {
    this.viewEntityId.set(entity.id);
  }

  closeView(): void {
    this.viewEntityId.set(null);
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

  openBulkAssignGroup(): void {
    this.assignGroupTargetEntities.set(this.filteredEntities());
    this.assignGroupMode.set('bulk');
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
