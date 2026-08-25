import { Component, EventEmitter, Input, OnInit, Output, computed, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslateModule } from '@ngx-translate/core';
import { UsersService } from '../../../core/services/users.service';
import { GroupsService } from '../../../core/services/groups.service';
import { Role, USER_ROLES, User } from '../../../core/models/user.model';
import { Group } from '../../../core/models/group.model';
import { Modal, ModalFooter } from '../../../shared/components/modal/modal';

function passwordMatchValidator(): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const password = group.get('password')?.value;
    const confirm = group.get('confirmPassword')?.value;
    if (!password || !confirm) return null;
    return password === confirm ? null : { passwordMismatch: true };
  };
}

@Component({
  selector: 'app-user-create-modal',
  imports: [ReactiveFormsModule, TranslateModule, Modal, ModalFooter],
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

  readonly roles = USER_ROLES;
  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly loadingGroups = signal(false);

  readonly groups = signal<Group[]>([]);
  readonly selectedGroupIds = signal<Set<string>>(new Set());
  readonly groupSearch = signal('');

  readonly form = this.fb.group(
    {
      name: ['', [Validators.required]],
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, Validators.minLength(6)]],
      confirmPassword: ['', [Validators.required]],
      role: ['MEMBER' as Role, [Validators.required]],
    },
    { validators: passwordMatchValidator() },
  );

  readonly selectedGroupCount = computed(() => this.selectedGroupIds().size);

  readonly filteredGroups = computed(() => {
    const term = this.groupSearch().trim().toLowerCase();
    if (!term) return this.groups();
    return this.groups().filter((g) => `${g.name} ${g.description ?? ''}`.toLowerCase().includes(term));
  });

  ngOnInit(): void {
    if (this.user) {
      this.form.patchValue({
        name: this.user.name,
        email: this.user.email,
        role: this.user.role,
      });
      this.form.controls.password.clearValidators();
      this.form.controls.confirmPassword.clearValidators();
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

  roleKey(role: string): string {
    return `presentation.role.${role.toLowerCase()}`;
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.errorMessage.set(null);
    this.saving.set(true);
    const { name, email, password, role } = this.form.getRawValue();
    const groupIds = this.hideGroupPicker ? undefined : [...this.selectedGroupIds()];

    const request = this.user
      ? this.usersService.update(this.user.id, {
          name: name!.trim(),
          role: role!,
          ...(groupIds !== undefined ? { groupIds } : {}),
        })
      : this.usersService.create({
          name: name!.trim(),
          email: email!.trim(),
          password: password!,
          role: role!,
          ...(groupIds?.length ? { groupIds } : {}),
        });

    request.subscribe({
      next: (user) => {
        this.saving.set(false);
        this.created.emit(user);
      },
      error: (err: HttpErrorResponse) => {
        this.errorMessage.set(this.saveErrorKey(err));
        this.saving.set(false);
      },
    });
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
