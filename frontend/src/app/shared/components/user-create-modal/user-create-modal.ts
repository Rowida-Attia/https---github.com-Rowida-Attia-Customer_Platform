import { Component, EventEmitter, Input, OnInit, Output, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslateModule } from '@ngx-translate/core';
import { UsersService } from '../../../core/services/users.service';
import { GroupsService } from '../../../core/services/groups.service';
import { Role, User } from '../../../core/models/user.model';
import { Group } from '../../../core/models/group.model';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';
import { ASSIGNABLE_ROLES, RolePicker } from '../../../shared/components/role-picker/role-picker';

function nameFromEmail(email: string): string {
  const local = email.split('@')[0] ?? email;
  const spaced = local.replace(/[._+]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!spaced) return email;
  return spaced.replace(/(^|[\s-])\w/g, (ch) => ch.toUpperCase());
}

function generatePassword(length = 12): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

@Component({
  selector: 'app-user-create-modal',
  imports: [ReactiveFormsModule, TranslateModule, Modal, ModalFooter, RolePicker],
  templateUrl: './user-create-modal.html',
  styleUrl: './user-create-modal.scss',
})
export class UserCreateModal implements OnInit {
  /** When true, skip the group picker — the parent will assign the new user. */
  @Input() hideGroupPicker = false;
  /** Raise this dialog above another open modal (e.g. group create/edit). */
  @Input() stacked = false;
  /** When set, the dialog edits this member instead of creating a new one. */
  @Input() user: User | null = null;

  @Output() closed = new EventEmitter<void>();
  @Output() created = new EventEmitter<User>();

  private readonly fb = inject(FormBuilder);
  private readonly usersService = inject(UsersService);
  private readonly groupsService = inject(GroupsService);

  readonly roles = computed<Role[]>(() => {
    const base = [...ASSIGNABLE_ROLES];
    const current = this.user?.role;
    if (current && !base.includes(current)) return [...base, current];
    return base;
  });

  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly loadingGroups = signal(false);
  /** One-time password shown after create so the admin can share it. */
  readonly createdCredentials = signal<{ user: User; password: string } | null>(null);
  readonly passwordCopied = signal(false);

  readonly groups = signal<Group[]>([]);
  readonly selectedGroupIds = signal<Set<string>>(new Set());
  readonly groupSearch = signal('');

  readonly form = this.fb.group({
    name: [''],
    email: ['', [Validators.required, Validators.email]],
    role: ['MEMBER' as Role, [Validators.required]],
  });

  readonly selectedGroupCount = computed(() => this.selectedGroupIds().size);

  readonly filteredGroups = computed(() => {
    const term = this.groupSearch().trim().toLowerCase();
    if (!term) return this.groups();
    return this.groups().filter((g) => `${g.name} ${g.description ?? ''}`.toLowerCase().includes(term));
  });

  ngOnInit(): void {
    if (this.user) {
      this.form.controls.name.setValidators([Validators.required]);
      this.form.patchValue({
        name: this.user.name,
        email: this.user.email,
        role: this.user.role,
      });
      this.form.controls.email.disable();
      this.form.updateValueAndValidity();
      this.selectedGroupIds.set(new Set((this.user.groups ?? []).map((group) => group.id)));
    }

    if (this.hideGroupPicker) return;
    this.loadingGroups.set(true);
    this.groupsService.list().subscribe({
      next: (groups) => {
        this.groups.set(groups);
        this.loadingGroups.set(false);
      },
      error: () => {
        this.errorMessage.set('errors.users.groupsLoadFailed');
        this.loadingGroups.set(false);
      },
    });
  }

  setGroupSearch(value: string): void {
    this.groupSearch.set(value);
  }

  toggleGroup(groupId: string): void {
    const next = new Set(this.selectedGroupIds());
    next.has(groupId) ? next.delete(groupId) : next.add(groupId);
    this.selectedGroupIds.set(next);
  }

  isGroupChecked(groupId: string): boolean {
    return this.selectedGroupIds().has(groupId);
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.errorMessage.set(null);
    this.saving.set(true);
    const { name, email, role } = this.form.getRawValue();
    const groupIds = this.hideGroupPicker ? undefined : [...this.selectedGroupIds()];

    if (this.user) {
      this.usersService
        .update(this.user.id, {
          name: name!.trim(),
          role: role!,
          ...(groupIds !== undefined ? { groupIds } : {}),
        })
        .subscribe({
          next: (user) => {
            this.saving.set(false);
            this.created.emit(user);
          },
          error: (err: HttpErrorResponse) => {
            this.errorMessage.set(this.saveErrorKey(err));
            this.saving.set(false);
          },
        });
      return;
    }

    const trimmedEmail = email!.trim();
    const password = generatePassword();
    this.usersService
      .create({
        name: nameFromEmail(trimmedEmail),
        email: trimmedEmail,
        password,
        role: role!,
        ...(groupIds?.length ? { groupIds } : {}),
      })
      .subscribe({
        next: (user) => {
          this.saving.set(false);
          this.createdCredentials.set({ user, password });
          this.passwordCopied.set(false);
        },
        error: (err: HttpErrorResponse) => {
          this.errorMessage.set(this.saveErrorKey(err));
          this.saving.set(false);
        },
      });
  }

  async copyPassword(): Promise<void> {
    const password = this.createdCredentials()?.password;
    if (!password) return;
    try {
      await navigator.clipboard.writeText(password);
      this.passwordCopied.set(true);
    } catch {
      this.passwordCopied.set(false);
    }
  }

  finishCreate(): void {
    const created = this.createdCredentials();
    if (!created) return;
    this.created.emit(created.user);
  }

  close(): void {
    this.closed.emit();
  }

  private saveErrorKey(err: HttpErrorResponse): string {
    if (err.status === 409) return 'users.create.duplicateEmail';
    if (err.status === 400) return 'users.create.validationFailed';
    if (typeof err.error?.message === 'string') return err.error.message;
    return this.user ? 'errors.users.updateFailed' : 'errors.users.createFailed';
  }
}
