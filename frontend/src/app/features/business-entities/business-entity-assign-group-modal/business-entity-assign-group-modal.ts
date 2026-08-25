import { Component, EventEmitter, Input, OnInit, Output, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { forkJoin } from 'rxjs';
import { GroupsService } from '../../../core/services/groups.service';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { BusinessEntity } from '../../../core/models/business-entity.model';
import { Group } from '../../../core/models/group.model';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { rowStyleFor, typeLabel } from '../entity-presentation.util';

@Component({
  selector: 'app-business-entity-assign-group-modal',
  imports: [FormsModule, Modal, ModalFooter, ConfirmDialog, TranslateModule],
  templateUrl: './business-entity-assign-group-modal.html',
  styleUrl: './business-entity-assign-group-modal.scss',
})
export class BusinessEntityAssignGroupModal implements OnInit {
  @Input({ required: true }) entities: BusinessEntity[] = [];
  /** 'single' shows a simplified flow for assigning one business entity to a group, without the customer checklist. */
  @Input() mode: 'bulk' | 'single' = 'bulk';
  @Output() closed = new EventEmitter<void>();
  @Output() assigned = new EventEmitter<void>();

  private readonly groupsService = inject(GroupsService);
  private readonly entitiesService = inject(BusinessEntitiesService);

  readonly allGroups = signal<Group[]>([]);
  readonly loadingGroups = signal(true);
  readonly selectedGroupId = signal('');
  /** Customers not currently in the group that have been checked, to be added on save. */
  readonly addedEntityIds = signal<Set<string>>(new Set());
  /** Customers currently in the group that have been unchecked, to be removed on save. */
  readonly removedEntityIds = signal<Set<string>>(new Set());
  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  /** Group pending removal confirmation in single mode. */
  readonly groupPendingRemove = signal<{ id: string; name: string } | null>(null);

  /** Filters the group picker list. */
  readonly groupSearch = signal('');
  /** Filters the customer picker list (bulk mode). */
  readonly entitySearch = signal('');

  readonly hasChanges = computed(
    () => this.addedEntityIds().size > 0 || this.removedEntityIds().size > 0
  );

  readonly isSingleMode = computed(() => this.mode === 'single');
  readonly primaryLabelKey = computed(() =>
    this.isSingleMode() ? 'entities.assignGroup.primaryAssign' : 'entities.assignGroup.primarySave',
  );
  readonly primaryDisabled = computed(() => {
    if (this.saving() || !this.selectedGroupId()) return true;
    return this.isSingleMode() ? false : !this.hasChanges();
  });
  readonly singleEntity = computed<BusinessEntity | null>(() => this.entities[0] ?? null);
  /** Local copy of the single entity's groups, kept in sync as memberships change so chips update immediately. */
  readonly singleEntityGroups = signal<{ id: string; name: string }[]>([]);
  /** Tracks whether membership changed in single mode, so the parent list is refreshed once the modal closes. */
  private singleModeChanged = false;
  /** Groups the single entity can still be added to. */
  readonly availableGroupsForSingle = computed(() => {
    const currentIds = new Set(this.singleEntityGroups().map((g) => g.id));
    return this.allGroups().filter((g) => !currentIds.has(g.id));
  });

  /** Groups shown in the picker, filtered by the search box and scoped to the current mode. */
  readonly filteredGroups = computed(() => {
    const term = this.groupSearch().trim().toLowerCase();
    const source = this.isSingleMode() ? this.availableGroupsForSingle() : this.allGroups();
    if (!term) return source;
    return source.filter((g) => g.name.toLowerCase().includes(term));
  });

  /** Customers shown in the bulk picker, filtered by the search box. */
  readonly filteredEntities = computed(() => {
    const term = this.entitySearch().trim().toLowerCase();
    if (!term) return this.entities;
    return this.entities.filter((e) => e.name.toLowerCase().includes(term));
  });

  readonly selectedEntityCount = computed(() => this.entities.filter((e) => this.isChecked(e.id)).length);

  readonly allFilteredChecked = computed(() => {
    const filtered = this.filteredEntities();
    return filtered.length > 0 && filtered.every((e) => this.isChecked(e.id));
  });

  readonly someFilteredChecked = computed(() => {
    const filtered = this.filteredEntities();
    const checked = filtered.filter((e) => this.isChecked(e.id)).length;
    return checked > 0 && checked < filtered.length;
  });

  ngOnInit(): void {
    this.singleEntityGroups.set(this.singleEntity()?.groups ?? []);

    this.groupsService.list().subscribe({
      next: (groups) => {
        this.allGroups.set(groups);
        this.loadingGroups.set(false);
      },
      error: () => {
        this.errorMessage.set('errors.entities.groupsLoadFailed');
        this.loadingGroups.set(false);
      },
    });
  }

  onGroupChange(): void {
    this.addedEntityIds.set(new Set());
    this.removedEntityIds.set(new Set());
    this.entitySearch.set('');
  }

  setGroupSearch(value: string): void {
    this.groupSearch.set(value);
  }

  setEntitySearch(value: string): void {
    this.entitySearch.set(value);
  }

  selectGroup(groupId: string): void {
    if (this.selectedGroupId() === groupId) return;
    this.selectedGroupId.set(groupId);
    if (!this.isSingleMode()) this.onGroupChange();
  }

  toggleAllFiltered(): void {
    const filtered = this.filteredEntities();
    const shouldCheck = !this.allFilteredChecked();
    for (const entity of filtered) {
      const checked = this.isChecked(entity.id);
      if (shouldCheck && !checked) this.toggle(entity.id);
      if (!shouldCheck && checked) this.toggle(entity.id);
    }
  }

  entityAvatar(entity: BusinessEntity) {
    return rowStyleFor(entity.type);
  }

  entityTypeKey(entity: BusinessEntity): string {
    return typeLabel(entity.type);
  }

  alreadyInGroup(entityId: string): boolean {
    const groupId = this.selectedGroupId();
    if (!groupId) return false;
    const entity = this.entities.find((e) => e.id === entityId);
    return !!entity?.groups.some((g) => g.id === groupId);
  }

  isChecked(entityId: string): boolean {
    if (this.alreadyInGroup(entityId)) return !this.removedEntityIds().has(entityId);
    return this.addedEntityIds().has(entityId);
  }

  /** Whether this customer's membership will change from its current state once saved. */
  isPendingChange(entityId: string): boolean {
    return this.addedEntityIds().has(entityId) || this.removedEntityIds().has(entityId);
  }

  toggle(entityId: string): void {
    if (this.alreadyInGroup(entityId)) {
      const next = new Set(this.removedEntityIds());
      next.has(entityId) ? next.delete(entityId) : next.add(entityId);
      this.removedEntityIds.set(next);
    } else {
      const next = new Set(this.addedEntityIds());
      next.has(entityId) ? next.delete(entityId) : next.add(entityId);
      this.addedEntityIds.set(next);
    }
  }

  submit(): void {
    if (this.isSingleMode()) {
      this.assignSingle();
    } else {
      this.assign();
    }
  }

  assign(): void {
    const groupId = this.selectedGroupId();
    const idsToAdd = [...this.addedEntityIds()];
    const idsToRemove = [...this.removedEntityIds()];
    if (!groupId || (idsToAdd.length === 0 && idsToRemove.length === 0)) return;

    this.errorMessage.set(null);
    this.saving.set(true);
    const requests = [
      ...idsToAdd.map((id) => this.entitiesService.assignToGroup(id, groupId)),
      ...idsToRemove.map((id) => this.entitiesService.unassignFromGroup(id, groupId)),
    ];
    forkJoin(requests).subscribe({
      next: () => {
        this.saving.set(false);
        this.assigned.emit();
      },
      error: () => {
        this.errorMessage.set('errors.entities.bulkMembershipFailed');
        this.saving.set(false);
      },
    });
  }

  assignSingle(): void {
    const entity = this.singleEntity();
    const groupId = this.selectedGroupId();
    if (!entity || !groupId) return;

    this.errorMessage.set(null);
    this.saving.set(true);
    this.entitiesService.assignToGroup(entity.id, groupId).subscribe({
      next: () => {
        const group = this.allGroups().find((g) => g.id === groupId);
        if (group) {
          this.singleEntityGroups.set([...this.singleEntityGroups(), { id: group.id, name: group.name }]);
        }
        this.selectedGroupId.set('');
        this.groupSearch.set('');
        this.saving.set(false);
        this.singleModeChanged = true;
      },
      error: () => {
        this.errorMessage.set('errors.entities.assignGroupFailed');
        this.saving.set(false);
      },
    });
  }

  askRemoveSingleGroup(group: { id: string; name: string }): void {
    this.groupPendingRemove.set(group);
  }

  cancelRemoveSingleGroup(): void {
    this.groupPendingRemove.set(null);
  }

  confirmRemoveSingleGroup(): void {
    const entity = this.singleEntity();
    const group = this.groupPendingRemove();
    if (!entity || !group) return;

    this.errorMessage.set(null);
    this.saving.set(true);
    this.entitiesService.unassignFromGroup(entity.id, group.id).subscribe({
      next: () => {
        this.singleEntityGroups.set(this.singleEntityGroups().filter((g) => g.id !== group.id));
        this.groupPendingRemove.set(null);
        this.saving.set(false);
        this.singleModeChanged = true;
      },
      error: () => {
        this.errorMessage.set('errors.entities.removeGroupFailed');
        this.groupPendingRemove.set(null);
        this.saving.set(false);
      },
    });
  }

  close(): void {
    if (this.isSingleMode() && this.singleModeChanged) {
      this.assigned.emit();
    } else {
      this.closed.emit();
    }
  }
}
