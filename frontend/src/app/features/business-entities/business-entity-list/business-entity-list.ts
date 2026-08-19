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
import { BusinessEntity, BusinessEntityType } from '../../../core/models/business-entity.model';
import { BusinessEntityEditModal } from '../business-entity-edit-modal/business-entity-edit-modal';
import { BusinessEntityViewModal } from '../business-entity-view-modal/business-entity-view-modal';
import { BusinessEntityCreateModal } from '../business-entity-create-modal/business-entity-create-modal';
import { BusinessEntityAssignGroupModal } from '../business-entity-assign-group-modal/business-entity-assign-group-modal';
import { canEditEntity, myGroupIds } from '../../../core/utils/group-access.util';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { classificationLabel, typeLabel } from '../entity-presentation.util';
import { EntityMetricColumn, metricColumnsForType, ratingBadgeClass, ratingLabel } from '../entity-fields.util';

type SortDirection = 'asc' | 'desc';

type EntityViewMode = 'table' | 'cards';
type ClassificationFilter = 'ALL' | 'Tier 1' | 'Tier 2' | 'Tier 3';
type TypeFilter = BusinessEntityType | 'ALL';

const TYPE_METRIC_CARDS: {
  type: BusinessEntityType;
  theme: 'partners' | 'clients' | 'end-users';
  icon: string;
  labelKey: string;
}[] = [
  { type: 'PARTNER', theme: 'partners', icon: 'pi-briefcase', labelKey: 'dashboard.metrics.totalPartners' },
  { type: 'CLIENT', theme: 'clients', icon: 'pi-user', labelKey: 'dashboard.metrics.totalClients' },
  { type: 'END_USER', theme: 'end-users', icon: 'pi-users', labelKey: 'dashboard.metrics.totalEndUsers' },
];

const TIER_BREAKDOWN = [
  { name: 'Tier 1', labelKey: 'presentation.tier.tier1' },
  { name: 'Tier 2', labelKey: 'presentation.tier.tier2' },
  { name: 'Tier 3', labelKey: 'presentation.tier.tier3' },
] as const;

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
  readonly typeCards = TYPE_METRIC_CARDS;
  readonly tierBreakdown = TIER_BREAKDOWN;

  /**
   * Customer Segment shows a different metric column set per business entity
   * type. The table (shared columns across rows) follows the active type
   * filter and falls back to the Client set for "All Types"; the Cards view
   * follows each entity's own type instead (see cardColumnsFor below).
   */
  readonly activeColumns = computed<EntityMetricColumn[]>(() => metricColumnsForType(this.typeFilter()));

  cardColumnsFor(entity: BusinessEntity): EntityMetricColumn[] {
    return metricColumnsForType(entity.type);
  }

  readonly entities = signal<BusinessEntity[]>([]);
  readonly memberGroupIds = signal<Set<string>>(new Set());
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);

  readonly viewMode = signal<EntityViewMode>('cards');

  readonly searchTerm = signal('');
  readonly typeFilter = signal<TypeFilter>('PARTNER');
  readonly classificationFilter = signal<ClassificationFilter>('ALL');
  readonly sortDirection = signal<SortDirection>('asc');

  readonly pageSize = signal(10);
  readonly currentPage = signal(1);
  readonly pageSizeOptions = [10, 25, 50];

  /** Classification names the current user may see (all for non-CEO). */
  readonly ceoVisibleClassificationNames = computed(() =>
    this.tiers()
      .filter((t) => t.visibleToCeo)
      .map((t) => t.name)
      .sort((a, b) => a.localeCompare(b)),
  );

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
      this.typeFilter() !== 'PARTNER' ||
      this.classificationFilter() !== 'ALL'
  );

  readonly filteredEntities = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    const type = this.typeFilter();
    const classification = this.classificationFilter();

    const result = this.scopedEntities().filter((entity) => {
      if (type !== 'ALL' && entity.type !== type) return false;
      if (classification !== 'ALL' && entity.classification !== classification) return false;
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

  readonly totalCount = computed(() => this.scopedEntities().length);

  typeCount(type: BusinessEntityType): number {
    return this.scopedEntities().filter((e) => e.type === type).length;
  }

  classificationCount(type: BusinessEntityType, classification: string): number {
    return this.scopedEntities().filter((e) => e.type === type && e.classification === classification).length;
  }

  readonly tiers = signal<Tier[]>([]);

  readonly viewEntityId = signal<string | null>(null);
  readonly editEntityId = signal<string | null>(null);
  readonly showCreateModal = signal(false);
  readonly showAssignGroupModal = signal(false);
  /** Entities passed to the assign-group modal: all entities when opened from the header button, or a single entity when opened from a row action. */
  readonly assignGroupTargetEntities = signal<BusinessEntity[]>([]);
  readonly assignGroupMode = signal<'bulk' | 'single'>('bulk');
  readonly entityPendingDelete = signal<BusinessEntity | null>(null);

  ngOnInit(): void {
    const type = this.route.snapshot.queryParamMap.get('type');
    if (type === 'PARTNER' || type === 'CLIENT' || type === 'END_USER') {
      this.typeFilter.set(type);
    }
    const classification = this.route.snapshot.queryParamMap.get('classification');
    if (
      classification === 'ALL' ||
      classification === 'Tier 1' ||
      classification === 'Tier 2' ||
      classification === 'Tier 3'
    ) {
      this.classificationFilter.set(classification);
    }
    this.refresh();
    this.loadTiers();
  }

  private applyClassificationScopeFromTiers(): void {
    const current = this.classificationFilter();
    if (current === 'ALL' || !this.auth.isCeo()) return;
    const visible = this.ceoVisibleClassificationNames();
    if (visible.length > 0 && !visible.includes(current)) {
      this.classificationFilter.set('ALL');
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
        this.applyClassificationScopeFromTiers();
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

  /** Overview card click: narrow to a business entity type (or clear it for the hero "total" card). */
  selectTypeFilter(type: TypeFilter): void {
    this.typeFilter.set(type);
    this.classificationFilter.set('ALL');
    this.currentPage.set(1);
  }

  /** Overview card click: narrow to a type + tier combination. */
  selectTierFilter(type: BusinessEntityType, classification: ClassificationFilter): void {
    this.typeFilter.set(type);
    this.classificationFilter.set(classification);
    this.currentPage.set(1);
  }

  clearFilters(): void {
    this.searchTerm.set('');
    this.typeFilter.set('PARTNER');
    this.classificationFilter.set('ALL');
    this.currentPage.set(1);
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

  /** Raw (untranslated, unformatted) value behind a dynamic metric column. */
  cellRaw(entity: BusinessEntity, column: EntityMetricColumn): unknown {
    return entity[column.field];
  }

  /** Coerce a dynamic cell value to string for classification labels. */
  cellAsString(value: unknown): string | null {
    return typeof value === 'string' ? value : null;
  }

  /** Display text for number/percent/alignment columns — rating/classification are handled separately in the template (they need badges + translation). */
  formatCell(entity: BusinessEntity, column: EntityMetricColumn): string {
    const raw = this.cellRaw(entity, column) as number | null | undefined;
    switch (column.format) {
      case 'percent':
        return this.formatPercent(raw);
      case 'alignment':
        return this.formatAlignment(raw);
      default:
        return this.formatNumber(raw);
    }
  }

  ratingLabel(rating: unknown): string | null {
    return ratingLabel(rating as string | null | undefined);
  }

  ratingBadgeClass(rating: unknown): string {
    return ratingBadgeClass(rating as string | null | undefined);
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
