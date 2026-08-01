import { Component, EventEmitter, OnInit, Output, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { GroupsService } from '../../../core/services/groups.service';
import { UsersService } from '../../../core/services/users.service';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { Group } from '../../../core/models/group.model';
import { User } from '../../../core/models/user.model';
import { BusinessEntity } from '../../../core/models/business-entity.model';

@Component({
  selector: 'app-group-create-modal',
  imports: [ReactiveFormsModule],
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

  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly loadingOptions = signal(true);

  readonly users = signal<User[]>([]);
  readonly entities = signal<BusinessEntity[]>([]);
  readonly selectedMemberIds = signal<Set<string>>(new Set());
  readonly selectedEntityIds = signal<Set<string>>(new Set());

  readonly form = this.fb.group({
    name: ['', [Validators.required]],
    description: [''],
  });

  ngOnInit(): void {
    forkJoin({ users: this.usersService.list(), entities: this.entitiesService.list() }).subscribe({
      next: ({ users, entities }) => {
        this.users.set(users);
        this.entities.set(entities);
        this.loadingOptions.set(false);
      },
      error: () => {
        this.errorMessage.set('Failed to load members and business entities.');
        this.loadingOptions.set(false);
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
        error: () => {
          this.errorMessage.set('Failed to create group.');
          this.saving.set(false);
        },
      });
  }

  close(): void {
    this.closed.emit();
  }
}
