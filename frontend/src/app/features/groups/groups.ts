import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { GroupsService } from '../../core/services/groups.service';
import { AuthService } from '../../core/services/auth.service';
import { Group } from '../../core/models/group.model';
import { GroupCreateModal } from './group-create-modal/group-create-modal';
import { GroupEditModal } from './group-edit-modal/group-edit-modal';

interface GroupListModalState {
  title: string;
  items: { label: string; badge: string }[];
}

@Component({
  selector: 'app-groups',
  imports: [GroupCreateModal, GroupEditModal],
  templateUrl: './groups.html',
  styleUrl: './groups.scss',
})
export class Groups implements OnInit {
  private readonly groupsService = inject(GroupsService);
  readonly auth = inject(AuthService);

  readonly groups = signal<Group[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly showCreateModal = signal(false);
  readonly editGroupId = signal<string | null>(null);
  readonly listModal = signal<GroupListModalState | null>(null);

  /** Admins see every group; members only see the groups they're assigned to, read-only. */
  readonly visibleGroups = computed(() => {
    if (this.auth.isAdmin()) return this.groups();
    const userId = this.auth.currentUser()?.id;
    return this.groups().filter((g) => g.members.some((m) => m.id === userId));
  });

  ngOnInit(): void {
    this.refresh();
  }

  refresh(): void {
    this.loading.set(true);
    this.groupsService.list().subscribe({
      next: (groups) => {
        this.groups.set(groups);
        this.loading.set(false);
      },
      error: () => {
        this.errorMessage.set('Failed to load groups.');
        this.loading.set(false);
      },
    });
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

  openEdit(group: Group): void {
    this.editGroupId.set(group.id);
  }

  closeEdit(): void {
    this.editGroupId.set(null);
  }

  onEditSaved(): void {
    this.editGroupId.set(null);
    this.refresh();
  }

  showMembers(group: Group): void {
    this.listModal.set({
      title: `Members of "${group.name}"`,
      items: group.members.map((m) => ({ label: m.name, badge: m.role })),
    });
  }

  showBusinessEntities(group: Group): void {
    this.listModal.set({
      title: `Business Entities in "${group.name}"`,
      items: group.businessEntities.map((e) => ({ label: e.name, badge: e.type })),
    });
  }

  closeListModal(): void {
    this.listModal.set(null);
  }

  deleteGroup(group: Group): void {
    if (!confirm(`Delete group "${group.name}"?`)) return;
    this.groupsService.delete(group.id).subscribe({
      next: () => this.refresh(),
      error: () => this.errorMessage.set('Failed to delete group.'),
    });
  }
}
