import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TranslateModule } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { BusinessEntitiesService } from '../../../core/services/business-entities.service';
import { CommunicationsService } from '../../../core/services/communications.service';
import { BusinessEntity, BusinessEntityAttendee } from '../../../core/models/business-entity.model';
import { Communication } from '../../../core/models/communication.model';
import { User } from '../../../core/models/user.model';
import { CommunicationCreateModal } from './communication-create-modal';

function attendee(overrides: Partial<BusinessEntityAttendee> = {}): BusinessEntityAttendee {
  return {
    id: 'attendee-1',
    businessEntityId: 'entity-1',
    name: 'Ruba Al-Nasser',
    position: 'Chief Executive Officer',
    email: 'ruba@bluehorizon.com',
    phone: '+966 55 003 0001',
    ...overrides,
  };
}

function entity(overrides: Partial<BusinessEntity> = {}): BusinessEntity {
  return {
    id: 'entity-1',
    name: 'Blue Horizon Partners',
    type: 'PARTNER',
    email: 'contact@bluehorizon.com',
    phone: '+966 12 345 6702',
    groups: [],
    attendees: [attendee()],
    ...overrides,
  };
}

const MEMBER: User = { id: 'user-1', name: 'Test One', email: 'test.one@elm.sa', role: 'MEMBER' };

describe('CommunicationCreateModal', () => {
  let component: CommunicationCreateModal;
  let fixture: ComponentFixture<CommunicationCreateModal>;
  let entities: BusinessEntitiesService;
  let communications: CommunicationsService;

  /**
   * `setup` runs before the first render: change detection is zoneless here, so a
   * plain property mutation afterwards would never reach the DOM.
   */
  function build(
    inputs: Partial<CommunicationCreateModal> = {},
    setup?: (component: CommunicationCreateModal) => void
  ): void {
    fixture = TestBed.createComponent(CommunicationCreateModal);
    component = fixture.componentInstance;
    component.businessEntities = [entity()];
    component.users = [MEMBER];
    Object.assign(component, inputs);
    entities = TestBed.inject(BusinessEntitiesService);
    communications = TestBed.inject(CommunicationsService);
    setup?.(component);
    fixture.detectChanges();
  }

  function fillNewAttendee(values: { name: string; position?: string; email?: string; phone?: string }): void {
    component.openNewAttendee();
    component.newAttendeeForm.setValue({
      name: values.name,
      position: values.position ?? '',
      email: values.email ?? '',
      phone: values.phone ?? '',
    });
  }

  /** Minimum needed for the schedule form itself to be valid. */
  function makeSchedulable(): void {
    // setType, not the control, so the meeting-only validators are dropped.
    component.setType('CALL');
    component.form.controls.subject.setValue('Follow-up call');
    component.form.controls.scheduledDate.setValue('2026-08-10');
    component.form.controls.scheduledTime.setValue('10:00');
    component.form.controls.participantIds.setValue([MEMBER.id]);
    component.form.controls.coordinatorId.setValue(MEMBER.id);
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CommunicationCreateModal, TranslateModule.forRoot()],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
  });

  it('does not show attendee sections in the schedule form', () => {
    build({}, (c) => c.selectEntity(entity()));

    expect(fixture.nativeElement.querySelector('#entityAttendee')).toBeNull();
    expect(fixture.nativeElement.querySelector('.attendee-add-trigger')).toBeNull();
    expect(fixture.nativeElement.querySelector('#member')).toBeNull();
    expect(fixture.nativeElement.querySelector('#coordinator')).toBeTruthy();
  });

  it('shows a single time field for calls, not start and end', () => {
    build({}, (c) => c.setType('CALL'));

    expect(fixture.nativeElement.querySelector('#scheduledDate')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('#scheduledTime')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('#endTime')).toBeNull();
  });

  it('shows date, start time, and end time when scheduling a meeting', () => {
    build();

    expect(component.isMeeting).toBe(true);
    expect(fixture.nativeElement.querySelector('#scheduledDate')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('#scheduledTime')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('#endTime')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('#meetingLink')).toBeNull();
    expect(fixture.nativeElement.querySelector('#location')).toBeNull();
    expect(fixture.nativeElement.querySelector('#beforeMessage')).toBeNull();
    expect(fixture.nativeElement.querySelector('#afterMessage')).toBeNull();
    expect(fixture.nativeElement.querySelector('#beforeMessageDepartment')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('#afterMessageDepartment')).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('communications.form.meetingTasksHint');
    expect(fixture.nativeElement.querySelector('#coordinator')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('#businessEntity')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.entity-results')).toBeNull();
    expect(fixture.nativeElement.querySelector('.rte__hint')).toBeNull();
  });

  it('hides the message body and keeps the writer for messages', () => {
    build({}, (c) => c.setType('MESSAGE'));

    expect(fixture.nativeElement.querySelector('#notes')).toBeNull();
    expect(fixture.nativeElement.querySelector('#messageSenderDepartment')).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('communications.form.messageTaskHint');
    expect(fixture.nativeElement.querySelector('#scheduledDate')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('#scheduledTime')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('#endTime')).toBeNull();
    expect(fixture.nativeElement.querySelector('#coordinator')).toBeTruthy();
  });

  it('shows a message writer and attachments for calls', () => {
    build({}, (c) => c.setType('CALL'));

    expect(fixture.nativeElement.querySelector('#messageSenderDepartment')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.attachment-dropzone')).toBeTruthy();
  });

  it('shows and sends the message writer when editing a call', () => {
    const editing = {
      id: 'comm-1',
      type: 'CALL',
      scheduledAt: '2026-08-10T10:00:00.000Z',
      status: 'SCHEDULED',
      subject: 'Follow-up call',
      businessEntityId: 'entity-1',
      businessEntity: { id: 'entity-1', name: 'Blue Horizon Partners', type: 'PARTNER' },
      participants: [MEMBER],
      entityAttendees: [attendee()],
      tasks: [
        {
          id: 'writer-1',
          title: 'Message – Marketing',
          status: 'OPEN',
          actionType: 'MESSAGE',
          department: 'MARKETING',
          meetingTiming: null,
        },
      ],
    } as unknown as Communication;
    vi.spyOn(TestBed.inject(CommunicationsService), 'getById').mockReturnValue(of(editing));
    build({ editing });

    expect(fixture.nativeElement.querySelector('#messageSenderDepartment')).toBeTruthy();
    expect(component.form.controls.messageSenderDepartment.value).toBe('MARKETING');

    component.form.controls.messageSenderDepartment.setValue('INTEGRATED_SOLUTION');
    const update = vi
      .spyOn(communications, 'update')
      .mockReturnValue(of({ id: 'comm-1' } as unknown as Communication));

    component.save();

    expect(update.mock.calls[0][1]).toMatchObject({
      messageSenderDepartment: 'INTEGRATED_SOLUTION',
    });
  });

  it('sends the selected message writer when scheduling a call', () => {
    build();
    component.selectEntity(entity());
    makeSchedulable();
    component.form.controls.messageSenderDepartment.setValue('INTEGRATED_SOLUTION');
    const create = vi
      .spyOn(communications, 'create')
      .mockReturnValue(of({ id: 'comm-1', tasks: [] } as unknown as Communication));

    component.save();

    expect(create.mock.calls[0][0]).toMatchObject({
      type: 'CALL',
      messageSenderDepartment: 'INTEGRATED_SOLUTION',
    });
  });

  it('sends duration from start and end time for meetings', () => {
    build();
    component.selectEntity(entity());
    component.form.controls.subject.setValue('Planning meeting');
    component.form.controls.scheduledDate.setValue('2026-08-10');
    component.form.controls.scheduledTime.setValue('10:00');
    component.form.controls.endTime.setValue('11:30');
    component.form.controls.coordinatorId.setValue(MEMBER.id);
    const create = vi
      .spyOn(communications, 'create')
      .mockReturnValue(of({ id: 'comm-1' } as unknown as Communication));

    component.save();

    expect(create.mock.calls[0][0]).toMatchObject({ durationMinutes: 90 });
  });

  it('adds a created attendee to the contact list and selects them', () => {
    build();
    component.selectEntity(entity());
    const created = attendee({ id: 'attendee-2', name: 'Nora Al-Fahad', email: 'nora@bluehorizon.com' });
    vi.spyOn(entities, 'createAttendee').mockReturnValue(of(created));

    fillNewAttendee({ name: 'Nora Al-Fahad', email: 'nora@bluehorizon.com' });
    component.saveNewAttendee();

    expect(component.entityContacts.map((a) => a.id)).toEqual(['attendee-1', 'attendee-2']);
    expect(component.selectedEntityAttendees.map((a) => a.id)).toContain('attendee-2');
    expect(component.newAttendeeOpen()).toBe(false);
  });

  it('trims the values it sends, and accepts a padded email', () => {
    build();
    component.selectEntity(entity());
    const createAttendee = vi
      .spyOn(entities, 'createAttendee')
      .mockReturnValue(of(attendee({ id: 'attendee-2', name: 'Nora Al-Fahad' })));

    fillNewAttendee({ name: '  Nora Al-Fahad  ', position: '  ', email: ' nora@bluehorizon.com ' });
    expect(component.newAttendeeForm.controls.email.valid).toBe(true);
    component.saveNewAttendee();

    expect(createAttendee).toHaveBeenCalledWith('entity-1', {
      name: 'Nora Al-Fahad',
      position: null,
      email: 'nora@bluehorizon.com',
      phone: null,
    });
  });

  it('lists a created attendee once even when the entity list is also patched', () => {
    build();
    component.selectEntity(entity());
    const created = attendee({ id: 'attendee-2', name: 'Nora Al-Fahad', email: 'nora@bluehorizon.com' });
    vi.spyOn(entities, 'createAttendee').mockReturnValue(of(created));

    fillNewAttendee({ name: 'Nora Al-Fahad', email: 'nora@bluehorizon.com' });
    component.saveNewAttendee();

    // What the parent page does on (entityAttendeeCreated): the same person now
    // arrives through the input too. Duplicate track keys would crash the list.
    component.businessEntities = [entity({ attendees: [attendee(), created] })];

    const ids = component.selectedEntityAttendees.map((a) => a.id);
    expect(ids).toEqual([...new Set(ids)]);
    expect(ids.filter((id) => id === 'attendee-2')).toHaveLength(1);
  });

  it('refuses a duplicate name or email without calling the API', () => {
    build();
    component.selectEntity(entity());
    const createAttendee = vi.spyOn(entities, 'createAttendee');

    fillNewAttendee({ name: '  ruba al-nasser  ' });
    component.saveNewAttendee();
    expect(createAttendee).not.toHaveBeenCalled();
    expect(component.attendeeError()).toBe('entities.attendees.alreadyAttendee');

    fillNewAttendee({ name: 'Someone Else', email: 'RUBA@bluehorizon.com' });
    component.saveNewAttendee();
    expect(createAttendee).not.toHaveBeenCalled();
  });

  it('rejects a malformed email before sending it', () => {
    build();
    component.selectEntity(entity());
    const createAttendee = vi.spyOn(entities, 'createAttendee');

    fillNewAttendee({ name: 'Nora Al-Fahad', email: 'not-an-email' });
    component.saveNewAttendee();

    expect(createAttendee).not.toHaveBeenCalled();
    expect(component.newAttendeeForm.controls.email.invalid).toBe(true);
  });

  it('drops the previous message so two errors never show at once', () => {
    build();
    component.selectEntity(entity());

    fillNewAttendee({ name: 'Ruba Al-Nasser' });
    component.saveNewAttendee();
    expect(component.attendeeError()).toBe('entities.attendees.alreadyAttendee');

    component.newAttendeeForm.controls.name.setValue('Nora Al-Fahad');
    component.newAttendeeForm.controls.email.setValue('not-an-email');
    component.saveNewAttendee();

    expect(component.attendeeError()).toBeNull();
  });

  it('reports a rejected save without closing the panel', () => {
    build();
    component.selectEntity(entity());
    vi.spyOn(entities, 'createAttendee').mockReturnValue(throwError(() => ({ status: 403 })));

    fillNewAttendee({ name: 'Nora Al-Fahad' });
    component.saveNewAttendee();

    expect(component.newAttendeeOpen()).toBe(true);
    expect(component.attendeeError()).toBe('errors.communications.addAttendeeForbidden');
    expect(component.savingAttendee()).toBe(false);
  });

  it('saves on Enter from a field but leaves buttons to act for themselves', () => {
    build();
    component.selectEntity(entity());
    const createAttendee = vi
      .spyOn(entities, 'createAttendee')
      .mockReturnValue(of(attendee({ id: 'attendee-2', name: 'Nora Al-Fahad' })));
    fillNewAttendee({ name: 'Nora Al-Fahad' });

    const onCancelButton = { target: { tagName: 'BUTTON' }, preventDefault: vi.fn() };
    component.onNewAttendeeEnter(onCancelButton as unknown as Event);
    expect(createAttendee).not.toHaveBeenCalled();
    expect(onCancelButton.preventDefault).not.toHaveBeenCalled();

    const onInput = { target: { tagName: 'INPUT' }, preventDefault: vi.fn() };
    component.onNewAttendeeEnter(onInput as unknown as Event);
    expect(onInput.preventDefault).toHaveBeenCalled();
    expect(createAttendee).toHaveBeenCalledTimes(1);
  });

  it('offers all elm members when the entity has no groups', () => {
    build();
    component.selectEntity(entity({ groups: [] }));

    expect(component.usingAllMembersFallback).toBe(true);
    expect(component.inviteableUsers.map((u) => u.id)).toEqual([MEMBER.id]);
    expect(component.selectedIds).toEqual([]);
  });

  it('makes an attendee the primary contact when asked', () => {
    const second = attendee({
      id: 'attendee-2',
      name: 'Nora Al-Fahad',
      position: 'Procurement Manager',
      email: 'nora@bluehorizon.com',
    });
    build();
    component.selectEntity(entity({ attendees: [attendee(), second] }));

    component.makePrimaryContact(second);

    expect(component.primaryContact.contactPerson).toBe('Nora Al-Fahad');
    expect(component.primaryContact.contactEmail).toBe('nora@bluehorizon.com');
    expect(component.isPrimaryContact(second)).toBe(true);
  });

  it('will not schedule while an attendee is still being typed', () => {
    build();
    component.selectEntity(entity());
    makeSchedulable();
    const create = vi.spyOn(communications, 'create');

    component.openNewAttendee();
    component.save();

    expect(create).not.toHaveBeenCalled();
    expect(component.errorMessage()).toBe('communications.form.saveOrCancelAttendeeFirst');
  });

  it('schedules once the panel is closed', () => {
    build();
    component.selectEntity(entity());
    makeSchedulable();
    const create = vi
      .spyOn(communications, 'create')
      .mockReturnValue(of({ id: 'comm-1' } as unknown as Communication));

    component.openNewAttendee();
    component.cancelNewAttendee();
    component.save();

    expect(create).toHaveBeenCalledTimes(1);
    expect(component.errorMessage()).toBeNull();
  });

  it('makes a newly added business partner the contact it schedules with', () => {
    build();
    component.selectEntity(entity({ attendees: [] }));
    const partner = attendee({
      id: 'attendee-2',
      name: 'Nora Al-Fahad',
      position: 'Business Partner',
      email: 'nora@bluehorizon.com',
    });
    vi.spyOn(entities, 'createAttendee').mockReturnValue(of(partner));
    const create = vi
      .spyOn(communications, 'create')
      .mockReturnValue(of({ id: 'comm-1' } as unknown as Communication));

    fillNewAttendee({ name: 'Nora Al-Fahad', position: 'Business Partner', email: 'nora@bluehorizon.com' });
    component.saveNewAttendee();
    makeSchedulable();
    component.save();

    expect(create.mock.calls[0][0]).toMatchObject({
      contactPerson: 'Nora Al-Fahad',
      position: 'Business Partner',
      contactEmail: 'nora@bluehorizon.com',
    });
  });

  it('keeps the contact an existing communication was saved with', () => {
    const editing = {
      id: 'comm-1',
      type: 'CALL',
      scheduledAt: '2026-08-10T10:00:00.000Z',
      status: 'SCHEDULED',
      subject: 'Follow-up call',
      contactPerson: 'Ruba Al-Nasser',
      position: 'Chief Executive Officer',
      contactEmail: 'ruba@bluehorizon.com',
      contactPhone: '+966 55 003 0001',
      businessEntityId: 'entity-1',
      businessEntity: { id: 'entity-1', name: 'Blue Horizon Partners', type: 'PARTNER' },
      participants: [MEMBER],
      entityAttendees: [attendee()],
    } as unknown as Communication;
    vi.spyOn(TestBed.inject(CommunicationsService), 'getById').mockReturnValue(of(editing));
    build({ editing });

    const partner = attendee({ id: 'attendee-2', name: 'Nora Al-Fahad', position: 'Business Partner' });
    vi.spyOn(entities, 'createAttendee').mockReturnValue(of(partner));
    const update = vi
      .spyOn(communications, 'update')
      .mockReturnValue(of({ id: 'comm-1' } as unknown as Communication));

    fillNewAttendee({ name: 'Nora Al-Fahad', position: 'Business Partner' });
    component.saveNewAttendee();
    component.save();

    expect(update.mock.calls[0][1]).toMatchObject({ contactPerson: 'Ruba Al-Nasser' });
  });

  it('defaults the meeting coordinator to the first Elm attendee', () => {
    build();
    component.form.controls.participantIds.setValue([MEMBER.id]);
    component.ensureCoordinatorSelection();

    expect(component.form.controls.coordinatorId.value).toBe(MEMBER.id);
  });

  it('clears the coordinator when that Elm attendee is removed', () => {
    const other: User = { id: 'user-2', name: 'Test Two', email: 'test.two@elm.sa', role: 'MEMBER' };
    build({}, (c) => {
      c.users = [MEMBER, other];
    });
    component.form.controls.participantIds.setValue([MEMBER.id, other.id]);
    component.form.controls.coordinatorId.setValue(MEMBER.id);

    component.removeParticipant(MEMBER.id);

    expect(component.form.controls.coordinatorId.value).toBe(other.id);
  });
});
