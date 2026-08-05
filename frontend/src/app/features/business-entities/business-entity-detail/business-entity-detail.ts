import { Component, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { GroupsService } from '../../../core/services/groups.service';
import { AuthService } from '../../../core/services/auth.service';
import {
  BusinessEntity,
  BusinessEntityAudit,
  BusinessEntityType,
} from '../../../core/models/business-entity.model';
import { Group } from '../../../core/models/group.model';
import { canEditEntity, myGroupIds } from '../../../core/utils/group-access.util';
import { BusinessEntityEditModal } from '../business-entity-edit-modal/business-entity-edit-modal';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';
import { BusinessEntityAttendees } from '../business-entity-attendees/business-entity-attendees';
import {
  FieldHistoryEntry,
  HistoryFieldKey,
  buildFieldEntries,
  formatHistoryValue,
} from '../field-history.util';
import { EntityRowStyle, rowStyleFor, typeLabel } from '../entity-presentation.util';
import { previousSnapshot, summarizeAudit } from '../../../core/utils/audit-summary.util';

interface FieldHistoryModalState {
  fieldLabel: string;
  entries: FieldHistoryEntry[];
}

@Component({
  selector: 'app-business-entity-detail',
  imports: [
    FormsModule,
    RouterLink,
    DatePipe,
    BusinessEntityEditModal,
    BusinessEntityAttendees,
    Modal,
    ModalFooter,
  ],
  templateUrl: './business-entity-detail.html',
  styleUrl: './business-entity-detail.scss',
})
export class BusinessEntityDetail implements OnInit {
  readonly entity = signal<BusinessEntity | null>(null);
  readonly audits = signal<BusinessEntityAudit[]>([]);
  readonly allGroups = signal<Group[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);
  readonly dataDraft = signal('');
  readonly selectedGroupId = signal('');
  readonly editModalOpen = signal(false);
  readonly entityId: string;

  readonly historyModal = signal<FieldHistoryModalState | null>(null);

  constructor(
    route: ActivatedRoute,
    private readonly entitiesService: BusinessEntitiesService,
    private readonly groupsService: GroupsService,
    readonly auth: AuthService,
  ) {
    this.entityId = route.snapshot.params['id'];
  }

  ngOnInit(): void {
    this.refresh();
  }

  refresh(): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    forkJoin({
      entity: this.entitiesService.get(this.entityId),
      audits: this.entitiesService.getAudit(this.entityId),
      groups: this.groupsService.list(),
    }).subscribe({
      next: ({ entity, audits, groups }) => {
        this.entity.set(entity);
        this.audits.set(audits);
        this.allGroups.set(groups);
        this.dataDraft.set(entity.data || '');
        this.loading.set(false);
      },
      error: () => {
        this.entity.set(null);
        this.errorMessage.set(
          "We couldn't load this business entity. Check your connection and try again.",
        );
        this.loading.set(false);
      },
    });
  }

  rowStyle(entity: BusinessEntity): EntityRowStyle {
    return rowStyleFor(entity.type);
  }

  typeLabel(type: BusinessEntityType): string {
    return typeLabel(type);
  }

  canEdit(): boolean {
    const entity = this.entity();
    if (!entity) return false;
    const userId = this.auth.currentUser()?.id;
    const memberGroupIds = userId ? myGroupIds(this.allGroups(), userId) : new Set<string>();
    return canEditEntity(entity, this.auth.isAdmin(), memberGroupIds);
  }

  availableGroups(): Group[] {
    const assignedIds = new Set(this.entity()?.groups.map((g) => g.id) ?? []);
    return this.allGroups().filter((g) => !assignedIds.has(g.id));
  }

  assignGroup(): void {
    if (!this.selectedGroupId()) return;
    this.entitiesService.assignToGroup(this.entityId, this.selectedGroupId()).subscribe({
      next: () => {
        this.selectedGroupId.set('');
        this.refresh();
      },
      error: () => this.errorMessage.set('Failed to assign group.'),
    });
  }

  unassignGroup(groupId: string): void {
    this.entitiesService.unassignFromGroup(this.entityId, groupId).subscribe({
      next: () => this.refresh(),
      error: () => this.errorMessage.set('Failed to unassign group.'),
    });
  }

  saveData(): void {
    this.errorMessage.set(null);
    this.successMessage.set(null);
    this.entitiesService.maintainData(this.entityId, this.dataDraft()).subscribe({
      next: () => {
        this.successMessage.set('Data saved and recorded in history.');
        this.refresh();
      },
      error: (err) => {
        this.errorMessage.set(
          err.status === 403
            ? 'You are not a member of a group assigned to this business entity.'
            : 'Failed to save data.',
        );
      },
    });
  }

  describeChange(audit: BusinessEntityAudit): string {
    return summarizeAudit(audit, previousSnapshot(audit, this.audits()));
  }

  /** Only show the history arrow once the value has actually changed at least once. */
  hasFieldHistory(field: HistoryFieldKey): boolean {
    const entity = this.entity();
    if (!entity) return false;
    return buildFieldEntries(entity, field, this.audits()).length > 1;
  }

  openHistory(field: HistoryFieldKey, fieldLabel: string): void {
    const entity = this.entity();
    if (!entity) return;
    const entries = buildFieldEntries(entity, field, this.audits());
    this.historyModal.set({ fieldLabel, entries });
  }

  closeHistory(): void {
    this.historyModal.set(null);
  }

  formatHistoryValue(value: unknown): string {
    return formatHistoryValue(value);
  }

  openEdit(): void {
    this.editModalOpen.set(true);
  }

  closeEdit(): void {
    this.editModalOpen.set(false);
  }

  onEditSaved(): void {
    this.editModalOpen.set(false);
    this.refresh();
  }
}
