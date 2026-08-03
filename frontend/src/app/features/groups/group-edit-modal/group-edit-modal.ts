import { Component, EventEmitter, Input, OnInit, Output, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, forkJoin } from 'rxjs';
import { GroupsService } from '../../../core/services/groups.service';
import { UsersService } from '../../../core/services/users.service';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { User } from '../../../core/models/user.model';
import { BusinessEntity, BusinessEntityType } from '../../../core/models/business-entity.model';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';

interface AvatarStyle {
  bg: string;
  color: string;
}

/** Decorative avatar colors cycled per member, purely for visual variety. */
const MEMBER_AVATAR_COLORS: AvatarStyle[] = [
  { bg: '#dbeafe', color: '#1d4ed8' },
  { bg: '#fce7f3', color: '#be185d' },
  { bg: '#ede9fe', color: '#6d28d9' },
  { bg: '#fef3c7', color: '#b45309' },
  { bg: '#d1fae5', color: '#047857' },
];

const ENTITY_TYPE_STYLE: Record<BusinessEntityType, AvatarStyle> = {
  CLIENT: { bg: '#dbeafe', color: '#1d4ed8' },
  PARTNER: { bg: '#ede9fe', color: '#6d28d9' },
  END_USER: { bg: '#d1fae5', color: '#047857' },
};

@Component({
  selector: 'app-group-edit-modal',
  imports: [ReactiveFormsModule, Modal, ModalFooter],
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

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);

  readonly users = signal<User[]>([]);
  readonly entities = signal<BusinessEntity[]>([]);
  readonly selectedMemberIds = signal<Set<string>>(new Set());
  readonly selectedEntityIds = signal<Set<string>>(new Set());

  readonly memberSearch = signal('');
  readonly entitySearch = signal('');

  private originalMemberIds = new Set<string>();
  private originalEntityIds = new Set<string>();

  readonly form = this.fb.group({
    name: ['', [Validators.required]],
    description: [''],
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
      users: this.usersService.list(),
      entities: this.entitiesService.list(),
    }).subscribe({
      next: ({ group, users, entities }) => {
        this.form.setValue({ name: group.name, description: group.description || '' });
        this.originalMemberIds = new Set(group.members.map((m) => m.id));
        this.originalEntityIds = new Set(group.businessEntities.map((e) => e.id));
        this.selectedMemberIds.set(new Set(this.originalMemberIds));
        this.selectedEntityIds.set(new Set(this.originalEntityIds));
        this.users.set(users);
        this.entities.set(entities);
        this.loading.set(false);
      },
      error: () => {
        this.errorMessage.set('Failed to load group.');
        this.loading.set(false);
      },
    });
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

  memberAvatar(user: User): AvatarStyle {
    return MEMBER_AVATAR_COLORS[this.hashCode(user.id) % MEMBER_AVATAR_COLORS.length];
  }

  entityAvatar(entity: BusinessEntity): AvatarStyle {
    return ENTITY_TYPE_STYLE[entity.type] ?? { bg: '#e5e7eb', color: '#374151' };
  }

  formatType(type: string): string {
    return type.replace(/_/g, ' ');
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
    this.errorMessage.set(null);
    this.saving.set(true);
    const { name, description } = this.form.getRawValue();

    const selectedMembers = this.selectedMemberIds();
    const selectedEntities = this.selectedEntityIds();
    const membersToAdd = [...selectedMembers].filter((id) => !this.originalMemberIds.has(id));
    const membersToRemove = [...this.originalMemberIds].filter((id) => !selectedMembers.has(id));
    const entitiesToAdd = [...selectedEntities].filter((id) => !this.originalEntityIds.has(id));
    const entitiesToRemove = [...this.originalEntityIds].filter((id) => !selectedEntities.has(id));

    const requests: Observable<unknown>[] = [
      this.groupsService.update(this.groupId, { name: name!, description: description || null }),
      ...membersToAdd.map((id) => this.groupsService.addMember(this.groupId, id)),
      ...membersToRemove.map((id) => this.groupsService.removeMember(this.groupId, id)),
      ...entitiesToAdd.map((id) => this.entitiesService.assignToGroup(id, this.groupId)),
      ...entitiesToRemove.map((id) => this.entitiesService.unassignFromGroup(id, this.groupId)),
    ];

    forkJoin(requests).subscribe({
      next: () => {
        this.saving.set(false);
        this.saved.emit();
      },
      error: () => {
        this.errorMessage.set('Failed to save group.');
        this.saving.set(false);
      },
    });
  }

  close(): void {
    this.closed.emit();
  }
}
