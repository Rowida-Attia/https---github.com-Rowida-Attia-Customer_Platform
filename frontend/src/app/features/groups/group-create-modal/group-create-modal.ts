import { Component, EventEmitter, OnInit, Output, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { forkJoin } from 'rxjs';
import { GroupsService } from '../../../core/services/groups.service';
import { UsersService } from '../../../core/services/users.service';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { Group } from '../../../core/models/group.model';
import { User } from '../../../core/models/user.model';
import { BusinessEntity, BusinessEntityType } from '../../../core/models/business-entity.model';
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
  selector: 'app-group-create-modal',
  imports: [ReactiveFormsModule, TranslateModule, Modal, ModalFooter, UserCreateModal],
  templateUrl: './group-create-modal.html',
  styleUrl: './group-create-modal.scss',
})
export class GroupCreateModal implements OnInit {
  @Output() closed = new EventEmitter<void>();
  @Output() created = new EventEmitter<Group>();

  private readonly fb = inject(FormBuilder);
  private readonly groupsService = inject(GroupsService);
  private readonly usersService = inject(UsersService);
  private readonly entitiesService = inject(BusinessEntitiesService);
  private readonly translate = inject(TranslateService);
  readonly permissions = inject(PermissionsService);

  readonly saving = signal(false);
  readonly showCreateMember = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly loadingOptions = signal(true);

  readonly users = signal<User[]>([]);
  readonly entities = signal<BusinessEntity[]>([]);
  readonly existingGroupNames = signal<string[]>([]);
  readonly selectedMemberIds = signal<Set<string>>(new Set());
  readonly selectedEntityIds = signal<Set<string>>(new Set());

  readonly memberSearch = signal('');
  readonly entitySearch = signal('');
  readonly entityTypeFilter = signal<BusinessEntityType | 'ALL'>('ALL');

  readonly entityTypeOptions: BusinessEntityType[] = ['CLIENT', 'PARTNER', 'END_USER'];

  readonly form = this.fb.group({
    name: ['', [Validators.required]],
    description: [''],
  });

  /** Mirrored from the name control so duplicate checks stay reactive. */
  readonly nameDraft = signal('');

  readonly selectedMemberCount = computed(() => this.selectedMemberIds().size);
  readonly selectedEntityCount = computed(() => this.selectedEntityIds().size);

  readonly duplicateName = computed(() => {
    const name = this.nameDraft().trim().toLowerCase();
    if (!name) return false;
    return this.existingGroupNames().some((n) => n.toLowerCase() === name);
  });

  readonly filteredUsers = computed(() => {
    const term = this.memberSearch().trim().toLowerCase();
    if (!term) return this.users();
    return this.users().filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(term));
  });

  /** Customers matching the name search, before the type filter is applied. */
  readonly entitiesMatchingSearch = computed(() => {
    const term = this.entitySearch().trim().toLowerCase();
    if (!term) return this.entities();
    return this.entities().filter((e) => e.name.toLowerCase().includes(term));
  });

  readonly filteredEntities = computed(() => {
    const type = this.entityTypeFilter();
    const matches = this.entitiesMatchingSearch();
    if (type === 'ALL') return matches;
    return matches.filter((e) => e.type === type);
  });

  /** Counts per type among the search-matched entities, used to label the type filter chips. */
  readonly entityTypeCounts = computed(() => {
    const matches = this.entitiesMatchingSearch();
    const counts: Record<BusinessEntityType | 'ALL', number> = {
      ALL: matches.length,
      CLIENT: 0,
      PARTNER: 0,
      END_USER: 0,
    };
    for (const e of matches) counts[e.type] = (counts[e.type] ?? 0) + 1;
    return counts;
  });

  readonly allFilteredEntitiesChecked = computed(() => {
    const filtered = this.filteredEntities();
    return filtered.length > 0 && filtered.every((e) => this.isEntityChecked(e.id));
  });

  ngOnInit(): void {
    forkJoin({
      users: this.usersService.list(),
      entities: this.entitiesService.list(),
      groups: this.groupsService.list(),
    }).subscribe({
      next: ({ users, entities, groups }) => {
        this.users.set(users);
        this.entities.set(entities);
        this.existingGroupNames.set(groups.map((g) => g.name));
        this.loadingOptions.set(false);
      },
      error: () => {
        this.errorMessage.set('errors.groups.createOptionsLoadFailed');
        this.loadingOptions.set(false);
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

  setEntityTypeFilter(type: BusinessEntityType | 'ALL'): void {
    this.entityTypeFilter.set(type);
  }

  toggleAllFilteredEntities(): void {
    const filtered = this.filteredEntities();
    const shouldCheck = !this.allFilteredEntitiesChecked();
    const next = new Set(this.selectedEntityIds());
    for (const entity of filtered) {
      if (shouldCheck) next.add(entity.id);
      else next.delete(entity.id);
    }
    this.selectedEntityIds.set(next);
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
      .create({
        name: name!,
        description: description || null,
        memberIds: [...this.selectedMemberIds()],
        businessEntityIds: [...this.selectedEntityIds()],
      })
      .subscribe({
        next: (group) => {
          this.saving.set(false);
          this.created.emit(group);
        },
        error: (err: HttpErrorResponse) => {
          const serverMessage = typeof err.error?.message === 'string' ? err.error.message : null;
          this.errorMessage.set(serverMessage ?? 'errors.groups.createFailed');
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
