/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { GroupsService } from '../../../core/services/groups.service';
import { UsersService } from '../../../core/services/users.service';
import { Group } from '../../../core/models/group.model';
import { User } from '../../../core/models/user.model';
import { UserCreateModal } from './user-create-modal';

const GROUP: Group = {
  id: 'group-1',
  name: 'Key Accounts',
  description: null,
  members: [],
  businessEntities: [],
};

const MEMBER: User = {
  id: 'user-1',
  name: 'Sara Alqahtani',
  email: 'sara@elm.sa',
  role: 'MEMBER',
  groups: [{ id: 'group-1', name: 'Key Accounts' }],
};

describe('UserCreateModal', () => {
  let component: UserCreateModal;
  let fixture: ComponentFixture<UserCreateModal>;
  let users: UsersService;
  let groups: GroupsService;

  function build(inputs: Partial<UserCreateModal> = {}): void {
    fixture = TestBed.createComponent(UserCreateModal);
    component = fixture.componentInstance;
    Object.assign(component, inputs);
    users = TestBed.inject(UsersService);
    groups = TestBed.inject(GroupsService);
    vi.spyOn(groups, 'list').mockReturnValue(of([GROUP]));
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [UserCreateModal, TranslateModule.forRoot()],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
  });

  it('creates a member with email-derived name, generated password, and selected groups', () => {
    build();
    component.form.setValue({
      name: '',
      email: 'nora.al-fahad@elm.sa',
      role: 'MEMBER',
    });
    component.toggleGroup(GROUP.id);
    const create = vi.spyOn(users, 'create').mockReturnValue(
      of({ id: 'user-2', name: 'Nora Al-Fahad', email: 'nora.al-fahad@elm.sa', role: 'MEMBER', groups: [] }),
    );

    component.save();

    expect(create).toHaveBeenCalledWith({
      name: 'Nora Al-Fahad',
      email: 'nora.al-fahad@elm.sa',
      password: expect.any(String),
      role: 'MEMBER',
      groupIds: [GROUP.id],
    });
    const password = (create.mock.calls[0]?.[0] as { password: string }).password;
    expect(password.length).toBeGreaterThanOrEqual(6);
    expect(component.createdCredentials()?.password).toBe(password);
  });

  it('updates an existing member and assigns groups', () => {
    build({ user: MEMBER });
    component.form.controls.name.setValue('Sara Alqahtani Updated');
    const update = vi.spyOn(users, 'update').mockReturnValue(
      of({ ...MEMBER, name: 'Sara Alqahtani Updated' }),
    );

    component.save();

    expect(update).toHaveBeenCalledWith(MEMBER.id, {
      name: 'Sara Alqahtani Updated',
      role: 'MEMBER',
      groupIds: [GROUP.id],
    });
    expect(component.form.controls.email.disabled).toBe(true);
  });

  it('offers Admin, Member, and CEO only for new members', () => {
    build();
    expect(component.roles()).toEqual(['ADMIN', 'MEMBER', 'CEO']);
  });
});
