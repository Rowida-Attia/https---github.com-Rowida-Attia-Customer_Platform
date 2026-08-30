import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { UsersService } from '../../core/services/users.service';
import { PermissionsService } from '../../core/services/permissions.service';
import { LocaleService } from '../../core/services/locale.service';
import { Role, User } from '../../core/models/user.model';
import { MEMBER_AVATAR_COLORS, type BrandSwatch } from '../../core/constants/colors.constants';
import { UserCreateModal } from '../../shared/components/user-create-modal/user-create-modal';
import { Modal, ModalFooter } from '../../shared/components/modal/modal';
import { ASSIGNABLE_ROLES, RolePicker } from '../../shared/components/role-picker/role-picker';

type ListModalTone = 'violet' | 'indigo' | 'amber' | 'slate';

const ROLE_TONES: Record<string, ListModalTone> = {
  ADMIN: 'indigo',
  MEMBER: 'violet',
  CEO: 'amber',
  CEO_OFFICE: 'amber',
  CUSTOMER_EXPERIENCE_GROUP: 'slate',
};

type SortDirection = 'asc' | 'desc';

@Component({
  selector: 'app-users',
  imports: [DatePipe, FormsModule, TranslateModule, UserCreateModal, Modal, ModalFooter, RolePicker],
  templateUrl: './users.html',
  styleUrl: './users.scss',
})
export class Users implements OnInit {
  private readonly usersService = inject(UsersService);
  readonly permissions = inject(PermissionsService);
  readonly locale = inject(LocaleService);

  readonly roles = ASSIGNABLE_ROLES;
  readonly users = signal<User[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly showCreateModal = signal(false);
  readonly editUser = signal<User | null>(null);
  readonly groupsModal = signal<{ name: string; groups: { id: string; name: string }[] } | null>(null);

  readonly searchTerm = signal('');
  readonly roleFilter = signal<Role | ''>('');
  readonly sortDirection = signal<SortDirection>('asc');
  readonly pageSize = signal(10);
  readonly currentPage = signal(1);

  readonly pageSizeOptions = [10, 25, 50];

  readonly filteredUsers = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    const role = this.roleFilter();
    let result = this.users();
    if (role) {
      result = result.filter((u) => u.role === role);
    }
    if (term) {
      result = result.filter((u) => {
        const haystack = [u.name, u.email, u.role, ...(u.groups ?? []).map((g) => g.name)].join(' ').toLowerCase();
        return haystack.includes(term);
      });
    }
    const dir = this.sortDirection() === 'asc' ? 1 : -1;
    return [...result].sort((a, b) => dir * a.name.localeCompare(b.name));
  });

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.filteredUsers().length / this.pageSize())));

  readonly pageNumbers = computed(() => Array.from({ length: this.totalPages() }, (_, i) => i + 1));

  readonly pagedUsers = computed(() => {
    const page = Math.min(this.currentPage(), this.totalPages());
    const start = (page - 1) * this.pageSize();
    return this.filteredUsers().slice(start, start + this.pageSize());
  });

  readonly rangeStart = computed(() => {
    if (this.filteredUsers().length === 0) return 0;
    return (Math.min(this.currentPage(), this.totalPages()) - 1) * this.pageSize() + 1;
  });

  readonly rangeEnd = computed(() => {
    const start = this.rangeStart();
    return start === 0 ? 0 : start + this.pagedUsers().length - 1;
  });

  ngOnInit(): void {
    this.refresh();
  }

  refresh(): void {
    this.loading.set(true);
    this.usersService.list().subscribe({
      next: (users) => {
        this.users.set(users);
        this.loading.set(false);
      },
      error: () => {
        this.errorMessage.set('errors.users.loadFailed');
        this.loading.set(false);
      },
    });
  }

  setSearchTerm(value: string): void {
    this.searchTerm.set(value);
    this.currentPage.set(1);
  }

  setRoleFilter(value: Role | null | ''): void {
    this.roleFilter.set(value || '');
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

  openEdit(user: User): void {
    this.editUser.set(user);
  }

  closeEdit(): void {
    this.editUser.set(null);
  }

  onCreated(): void {
    this.showCreateModal.set(false);
    this.editUser.set(null);
    this.refresh();
  }

  showGroups(user: User): void {
    const groups = user.groups ?? [];
    if (groups.length === 0) return;
    this.groupsModal.set({ name: user.name, groups });
  }

  closeGroupsModal(): void {
    this.groupsModal.set(null);
  }

  visibleGroups(user: User): { id: string; name: string }[] {
    return (user.groups ?? []).slice(0, 2);
  }

  extraGroupCount(user: User): number {
    return Math.max(0, (user.groups ?? []).length - 2);
  }

  roleKey(role: string): string {
    return `presentation.role.${role.toLowerCase()}`;
  }

  roleTone(role: string): ListModalTone {
    return ROLE_TONES[role] ?? 'slate';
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

  private hashCode(value: string): number {
    let hash = 0;
    for (let i = 0; i < value.length; i++) {
      hash = (hash * 31 + value.charCodeAt(i)) | 0;
    }
    return Math.abs(hash);
  }
}
