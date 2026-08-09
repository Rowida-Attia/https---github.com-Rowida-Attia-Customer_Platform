import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { GroupsService } from '../../core/services/groups.service';
import { AuthService } from '../../core/services/auth.service';
import { LocaleService } from '../../core/services/locale.service';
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
  groupId: string;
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

type SortDirection = 'asc' | 'desc';

@Component({
  selector: 'app-groups',
  imports: [FormsModule, TranslateModule, GroupCreateModal, GroupEditModal, Modal, ModalFooter, ConfirmDialog],
  templateUrl: './groups.html',
  styleUrl: './groups.scss',
})
export class Groups implements OnInit {
  private readonly groupsService = inject(GroupsService);
  private readonly translate = inject(TranslateService);
  readonly auth = inject(AuthService);
  readonly locale = inject(LocaleService);

  readonly groups = signal<Group[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly showCreateModal = signal(false);
  readonly editGroupId = signal<string | null>(null);
  readonly listModal = signal<GroupListModalState | null>(null);
  readonly groupPendingDelete = signal<Group | null>(null);
  readonly deleting = signal(false);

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
      result = result.filter((g) => {
        const haystack = [
          g.name,
          g.description ?? '',
          ...g.members.map((m) => m.name),
          ...g.businessEntities.map((e) => e.name),
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(term);
      });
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

  readonly deleteMessage = computed(() => {
    this.locale.locale();
    const group = this.groupPendingDelete();
    if (!group) return '';
    const impact = this.accessLossImpact(group);
    const base = this.translate.instant('groups.list.deleteBase', { name: group.name });
    if (impact.memberCount === 0 || impact.entityCount === 0) {
      return `${base} ${this.translate.instant('groups.list.deleteKeepAccess')}`;
    }
    const memberLabel = this.translate.instant(
      impact.memberCount === 1 ? 'groups.list.member' : 'groups.list.membersPlural',
    );
    const entityLabel = this.translate.instant(
      impact.entityCount === 1 ? 'groups.list.businessEntity' : 'groups.list.businessEntitiesPlural',
    );
    return `${base} ${this.translate.instant('groups.list.deleteLoseAccess', {
      memberCount: impact.memberCount,
      memberLabel,
      entityCount: impact.entityCount,
      entityLabel,
    })}`;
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
        this.errorMessage.set('errors.groups.loadFailed');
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
    this.listModal.set(null);
    this.editGroupId.set(group.id);
  }

  openEditFromListModal(): void {
    const modal = this.listModal();
    if (!modal) return;
    this.listModal.set(null);
    this.editGroupId.set(modal.groupId);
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
    this.locale.locale();
    const count = group.members.length;
    this.listModal.set({
      groupId: group.id,
      title: this.translate.instant('groups.list.membersOf', { name: group.name }),
      subtitle: this.translate.instant(
        count === 1 ? 'groups.list.memberCount_one' : 'groups.list.memberCount_other',
        { count },
      ),
      icon: 'pi-users',
      itemIcon: 'pi-user',
      items: group.members.map((m) => ({
        label: m.name,
        badge: `presentation.role.${m.role.toLowerCase()}`,
        tone: MEMBER_ROLE_TONES[m.role] ?? 'slate',
      })),
    });
  }

  showBusinessEntities(group: Group): void {
    if (group.businessEntities.length === 0) return;
    this.locale.locale();
    const count = group.businessEntities.length;
    this.listModal.set({
      groupId: group.id,
      title: this.translate.instant('groups.list.entitiesIn', { name: group.name }),
      subtitle: this.translate.instant(
        count === 1 ? 'groups.list.entityCount_one' : 'groups.list.entityCount_other',
        { count },
      ),
      icon: 'pi-building',
      itemIcon: 'pi-building',
      items: group.businessEntities.map((e) => ({
        label: e.name,
        badge: `presentation.entityType.${e.type}`,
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
    if (this.deleting()) return;
    this.groupPendingDelete.set(null);
  }

  deleteGroup(group: Group): void {
    if (this.deleting()) return;
    this.deleting.set(true);
    this.errorMessage.set(null);
    this.groupsService.delete(group.id).subscribe({
      next: () => {
        this.deleting.set(false);
        this.groupPendingDelete.set(null);
        this.refresh();
      },
      error: () => {
        this.deleting.set(false);
        this.groupPendingDelete.set(null);
        this.errorMessage.set(
          this.translate.instant('errors.groups.deleteFailed', { name: group.name }),
        );
      },
    });
  }

  /**
   * Members who would lose edit access to entities that only share this group
   * (no other common group between member and entity).
   */
  private accessLossImpact(group: Group): { memberCount: number; entityCount: number } {
    const allGroups = this.groups();
    const entityIdsAtRisk = new Set<string>();
    const memberIdsAtRisk = new Set<string>();

    for (const member of group.members) {
      const memberOtherGroupIds = new Set(
        allGroups
          .filter((g) => g.id !== group.id && g.members.some((m) => m.id === member.id))
          .map((g) => g.id),
      );

      for (const entity of group.businessEntities) {
        const entityOtherGroupIds = allGroups
          .filter((g) => g.id !== group.id && g.businessEntities.some((e) => e.id === entity.id))
          .map((g) => g.id);
        const stillCovered = entityOtherGroupIds.some((id) => memberOtherGroupIds.has(id));
        if (!stillCovered) {
          memberIdsAtRisk.add(member.id);
          entityIdsAtRisk.add(entity.id);
        }
      }
    }

    return { memberCount: memberIdsAtRisk.size, entityCount: entityIdsAtRisk.size };
  }
}
