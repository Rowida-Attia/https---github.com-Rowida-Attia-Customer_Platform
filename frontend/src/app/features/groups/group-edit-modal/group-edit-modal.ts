import { Component, EventEmitter, Input, OnInit, Output, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, forkJoin } from 'rxjs';
import { GroupsService } from '../../../core/services/groups.service';
import { UsersService } from '../../../core/services/users.service';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { User } from '../../../core/models/user.model';
import { BusinessEntity } from '../../../core/models/business-entity.model';

@Component({
  selector: 'app-group-edit-modal',
  imports: [ReactiveFormsModule],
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

  private originalMemberIds = new Set<string>();
  private originalEntityIds = new Set<string>();

  readonly form = this.fb.group({
    name: ['', [Validators.required]],
    description: [''],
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
