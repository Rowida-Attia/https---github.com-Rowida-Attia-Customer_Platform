import { Component, EventEmitter, Input, OnInit, Output, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { forkJoin } from 'rxjs';
import { GroupsService } from '../../../core/services/groups.service';
import { UsersService } from '../../../core/services/users.service';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { User } from '../../../core/models/user.model';
import { BusinessEntity } from '../../../core/models/business-entity.model';
import {
  ENTITY_TYPE_FALLBACK,
  ENTITY_TYPE_SWATCH,
  MEMBER_AVATAR_COLORS,
  type BrandSwatch,
} from '../../../core/constants/colors.constants';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';
import { PermissionsService } from '../../../core/services/permissions.service';
import { UserCreateModal } from '../../../shared/components/user-create-modal/user-create-modal';

@Component({
  selector: 'app-group-edit-modal',
  imports: [ReactiveFormsModule, TranslateModule, Modal, ModalFooter, UserCreateModal],
  templateUrl: './group-edit-modal.html',
  styleUrl: './group-edit-modal.scss',
})
export class GroupEditModal implements OnInit {
  @Input({ required: true }) groupId!: string;
  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<void>();

  private readonly fb = inject(FormBuilder);
  private readonly groupsService = inject(GroupsService);
  private readonly usersService = inject(UsersService);
  private readonly entitiesService = inject(BusinessEntitiesService);
  private readonly translate = inject(TranslateService);
  readonly permissions = inject(PermissionsService);

  readonly loading = signal(true);
  readonly showCreateMember = signal(false);
  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);

  readonly users = signal<User[]>([]);
  readonly entities = signal<BusinessEntity[]>([]);
  readonly selectedMemberIds = signal<Set<string>>(new Set());
  readonly selectedEntityIds = signal<Set<string>>(new Set());
  readonly existingGroupNames = signal<string[]>([]);

  readonly memberSearch = signal('');
  readonly entitySearch = signal('');

  readonly form = this.fb.group({
    name: ['', [Validators.required]],
    description: [''],
  });

  /** Mirrored from the name control so duplicate checks stay reactive. */
  readonly nameDraft = signal('');

  readonly duplicateName = computed(() => {
    const name = this.nameDraft().trim().toLowerCase();
    if (!name) return false;
    return this.existingGroupNames().some((n) => n.toLowerCase() === name);
  });

  readonly selectedMemberCount = computed(() => this.selectedMemberIds().size);
  readonly selectedEntityCount = computed(() => this.selectedEntityIds().size);

  readonly filteredUsers = computed(() => {
    const term = this.memberSearch().trim().toLowerCase();
    if (!term) return this.users();
    return this.users().filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(term));
  });

  readonly filteredEntities = computed(() => {
    const term = this.entitySearch().trim().toLowerCase();
    if (!term) return this.entities();
    return this.entities().filter((e) => e.name.toLowerCase().includes(term));
  });

  ngOnInit(): void {
    this.loading.set(true);
    forkJoin({
      group: this.groupsService.get(this.groupId),
      groups: this.groupsService.list(),
      users: this.usersService.list(),
      entities: this.entitiesService.list(),
    }).subscribe({
      next: ({ group, groups, users, entities }) => {
        this.form.setValue({ name: group.name, description: group.description || '' });
        this.nameDraft.set(group.name);
        this.selectedMemberIds.set(new Set(group.members.map((m) => m.id)));
        this.selectedEntityIds.set(new Set(group.businessEntities.map((e) => e.id)));
        this.existingGroupNames.set(
          groups.filter((g) => g.id !== this.groupId).map((g) => g.name),
        );
        this.users.set(users);
        this.entities.set(entities);
        this.loading.set(false);
      },
      error: () => {
        this.errorMessage.set('errors.groups.editLoadFailed');
        this.loading.set(false);
      },
    });
  }

  onNameInput(value: string): void {
    this.nameDraft.set(value);
  }

  setMemberSearch(value: string): void {
    this.memberSearch.set(value);
  }

  setEntitySearch(value: string): void {
    this.entitySearch.set(value);
  }

  toggleMember(userId: string): void {
    const next = new Set(this.selectedMemberIds());
    next.has(userId) ? next.delete(userId) : next.add(userId);
    this.selectedMemberIds.set(next);
  }

  isMemberChecked(userId: string): boolean {
    return this.selectedMemberIds().has(userId);
  }

  toggleEntity(entityId: string): void {
    const next = new Set(this.selectedEntityIds());
    next.has(entityId) ? next.delete(entityId) : next.add(entityId);
    this.selectedEntityIds.set(next);
  }

  isEntityChecked(entityId: string): boolean {
    return this.selectedEntityIds().has(entityId);
  }

  getInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0][0].toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  memberAvatar(user: User): BrandSwatch {
    return MEMBER_AVATAR_COLORS[this.hashCode(user.id) % MEMBER_AVATAR_COLORS.length];
  }

  entityAvatar(entity: BusinessEntity): BrandSwatch {
    return ENTITY_TYPE_SWATCH[entity.type] ?? ENTITY_TYPE_FALLBACK;
  }

  entityTypeKey(type: string): string {
    return `presentation.entityType.${type}`;
  }

  roleKey(role: string): string {
    return `presentation.role.${role.toLowerCase()}`;
  }

  private hashCode(value: string): number {
    let hash = 0;
    for (let i = 0; i < value.length; i++) {
      hash = (hash * 31 + value.charCodeAt(i)) | 0;
    }
    return Math.abs(hash);
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.duplicateName()) {
      this.errorMessage.set(
        this.translate.instant('groups.create.duplicateName', { name: this.nameDraft().trim() }),
      );
      return;
    }
    this.errorMessage.set(null);
    this.saving.set(true);
    const { name, description } = this.form.getRawValue();

    this.groupsService
      .update(this.groupId, {
        name: name!,
        description: description || null,
        memberIds: [...this.selectedMemberIds()],
        businessEntityIds: [...this.selectedEntityIds()],
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.saved.emit();
        },
        error: (err: HttpErrorResponse) => {
          const serverMessage = typeof err.error?.message === 'string' ? err.error.message : null;
          this.errorMessage.set(serverMessage ?? 'errors.groups.saveFailed');
          this.saving.set(false);
        },
      });
  }

  close(): void {
    this.closed.emit();
  }

  openCreateMember(): void {
    this.showCreateMember.set(true);
  }

  closeCreateMember(): void {
    this.showCreateMember.set(false);
  }

  onMemberCreated(user: User): void {
    this.showCreateMember.set(false);
    this.users.set([...this.users(), user].sort((a, b) => a.name.localeCompare(b.name)));
    const next = new Set(this.selectedMemberIds());
    next.add(user.id);
    this.selectedMemberIds.set(next);
  }
}
