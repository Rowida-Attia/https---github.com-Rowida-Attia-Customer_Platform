import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { GroupsService } from '../../core/services/groups.service';
import { AuthService } from '../../core/services/auth.service';
import { Group } from '../../core/models/group.model';
import { GroupCreateModal } from './group-create-modal/group-create-modal';
import { GroupEditModal } from './group-edit-modal/group-edit-modal';
import { Modal, ModalFooter } from '../../shared/components/modal/modal';
import { ConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog';

type ListModalTone = 'violet' | 'indigo' | 'amber' | 'slate';

interface GroupListModalItem {
  label: string;
  badge: string;
  tone: ListModalTone;
}

interface GroupListModalState {
  title: string;
  subtitle: string;
  icon: string;
  itemIcon: string;
  items: GroupListModalItem[];
}

const ENTITY_TYPE_TONES: Record<string, ListModalTone> = {
  CLIENT: 'violet',
  PARTNER: 'indigo',
  END_USER: 'amber',
};

const MEMBER_ROLE_TONES: Record<string, ListModalTone> = {
  ADMIN: 'indigo',
  MEMBER: 'violet',
};

interface GroupRowStyle {
  bg: string;
  color: string;
  icon: string;
}

/** Decorative avatar look cycled per group, purely for visual variety in the list. */
const ROW_STYLES: GroupRowStyle[] = [
  { bg: '#e0e7ff', color: '#4338ca', icon: 'pi-users' },
  { bg: '#d1fae5', color: '#047857', icon: 'pi-building' },
  { bg: '#fef3c7', color: '#b45309', icon: 'pi-star' },
  { bg: '#ede9fe', color: '#6d28d9', icon: 'pi-users' },
];

type SortDirection = 'asc' | 'desc';

@Component({
  selector: 'app-groups',
  imports: [FormsModule, GroupCreateModal, GroupEditModal, Modal, ModalFooter, ConfirmDialog],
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
  readonly groupPendingDelete = signal<Group | null>(null);

  readonly searchTerm = signal('');
  readonly sortDirection = signal<SortDirection>('asc');
  readonly pageSize = signal(10);
  readonly currentPage = signal(1);

  readonly pageSizeOptions = [10, 25, 50];

  /** Admins see every group; members only see the groups they're assigned to, read-only. */
  readonly visibleGroups = computed(() => {
    if (this.auth.isAdmin()) return this.groups();
    const userId = this.auth.currentUser()?.id;
    return this.groups().filter((g) => g.members.some((m) => m.id === userId));
  });

  readonly filteredGroups = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    let result = this.visibleGroups();
    if (term) {
      result = result.filter((g) => `${g.name} ${g.description ?? ''}`.toLowerCase().includes(term));
    }
    const dir = this.sortDirection() === 'asc' ? 1 : -1;
    return [...result].sort((a, b) => dir * a.name.localeCompare(b.name));
  });

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.filteredGroups().length / this.pageSize())));

  readonly pageNumbers = computed(() => Array.from({ length: this.totalPages() }, (_, i) => i + 1));

  readonly pagedGroups = computed(() => {
    const page = Math.min(this.currentPage(), this.totalPages());
    const start = (page - 1) * this.pageSize();
    return this.filteredGroups().slice(start, start + this.pageSize());
  });

  readonly rangeStart = computed(() => {
    if (this.filteredGroups().length === 0) return 0;
    return (Math.min(this.currentPage(), this.totalPages()) - 1) * this.pageSize() + 1;
  });

  readonly rangeEnd = computed(() => {
    const start = this.rangeStart();
    return start === 0 ? 0 : start + this.pagedGroups().length - 1;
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

  setSearchTerm(value: string): void {
    this.searchTerm.set(value);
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

  rowStyle(group: Group): GroupRowStyle {
    return ROW_STYLES[this.hashCode(group.id) % ROW_STYLES.length];
  }

  private hashCode(value: string): number {
    let hash = 0;
    for (let i = 0; i < value.length; i++) {
      hash = (hash * 31 + value.charCodeAt(i)) | 0;
    }
    return Math.abs(hash);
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
    if (group.members.length === 0) return;
    const count = group.members.length;
    this.listModal.set({
      title: `Members of "${group.name}"`,
      subtitle: `${count} ${count === 1 ? 'member' : 'members'}`,
      icon: 'pi-users',
      itemIcon: 'pi-user',
      items: group.members.map((m) => ({
        label: m.name,
        badge: m.role,
        tone: MEMBER_ROLE_TONES[m.role] ?? 'slate',
      })),
    });
  }

  showBusinessEntities(group: Group): void {
    if (group.businessEntities.length === 0) return;
    const count = group.businessEntities.length;
    this.listModal.set({
      title: `Business Entities in "${group.name}"`,
      subtitle: `${count} ${count === 1 ? 'business entity' : 'business entities'}`,
      icon: 'pi-building',
      itemIcon: 'pi-user',
      items: group.businessEntities.map((e) => ({
        label: e.name,
        badge: e.type,
        tone: ENTITY_TYPE_TONES[e.type] ?? 'slate',
      })),
    });
  }

  closeListModal(): void {
    this.listModal.set(null);
  }

  askDeleteGroup(group: Group): void {
    this.groupPendingDelete.set(group);
  }

  cancelDeleteGroup(): void {
    this.groupPendingDelete.set(null);
  }

  deleteGroup(group: Group): void {
    this.groupsService.delete(group.id).subscribe({
      next: () => {
        this.groupPendingDelete.set(null);
        this.refresh();
      },
      error: () => {
        this.groupPendingDelete.set(null);
        this.errorMessage.set('Failed to delete group.');
      },
    });
  }
}
