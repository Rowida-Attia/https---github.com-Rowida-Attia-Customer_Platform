/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { Communication } from '../../../core/models/communication.model';
import { Task } from '../../../core/models/task.model';
import { AuthService } from '../../../core/services/auth.service';
import { CommunicationsService } from '../../../core/services/communications.service';
import { TasksService } from '../../../core/services/tasks.service';
import { MeetingMessagesService } from '../../../core/services/meeting-messages.service';
import { CommunicationDetailModal } from './communication-detail-modal';

const MEETING: Communication = {
  id: 'comm-1',
  type: 'MEETING',
  scheduledAt: '2026-08-12T10:00:00.000Z',
  status: 'SCHEDULED',
  durationMinutes: 60,
  coordinatorId: 'user-1',
  coordinator: { id: 'user-1', name: 'Omar', email: 'omar@elm.sa', role: 'MEMBER' },
  participants: [{ id: 'user-1', name: 'Omar', email: 'omar@elm.sa', role: 'MEMBER' }],
  entityAttendees: [],
  attachments: [],
  businessEntityId: 'entity-1',
  businessEntity: { id: 'entity-1', name: 'Atlas', type: 'CLIENT' },
};

describe('CommunicationDetailModal wrap-up', () => {
  let component: CommunicationDetailModal;
  let fixture: ComponentFixture<CommunicationDetailModal>;
  let tasks: TasksService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CommunicationDetailModal, TranslateModule.forRoot()],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
  });

  function build(wrapUp = true): void {
    fixture = TestBed.createComponent(CommunicationDetailModal);
    component = fixture.componentInstance;
    component.communication = MEETING;
    component.wrapUp = wrapUp;
    component.followUpTaskId = wrapUp ? 'task-follow-1' : null;
    tasks = TestBed.inject(TasksService);
    TestBed.inject(MeetingMessagesService);
    vi.spyOn(TestBed.inject(MeetingMessagesService), 'getMinute').mockReturnValue(of(null));
    vi.spyOn(tasks, 'list').mockReturnValue(of([]));
    fixture.detectChanges();
  }

  it('saves wrap-up status, minutes, and drafted actions in one payload', () => {
    build();
    const complete = vi.spyOn(tasks, 'completeMeetingFollowUp').mockReturnValue(
      of({ id: 'task-follow-1' } as Task),
    );
    component.meetingStatusDraft = 'COMPLETED';
    component.minutesPanel = {
      summaryDraft: '<p>Decided to proceed</p>',
      decisionsDraft: '<p>Send proposal</p>',
    } as CommunicationDetailModal['minutesPanel'];
    component.draftedActions.set([
      {
        clientId: 'draft-1',
        title: 'Call – Omar',
        actionType: 'CALL',
        description: null,
        dueDate: null,
        assigneeId: 'user-1',
        assignee: { id: 'user-1', name: 'Omar', email: 'omar@elm.sa' },
      },
    ]);

    component.saveWrapUp();

    expect(complete).toHaveBeenCalledWith('task-follow-1', {
      status: 'COMPLETED',
      minutes: { summary: '<p>Decided to proceed</p>', decisions: '<p>Send proposal</p>' },
      actions: [
        {
          title: 'Call – Omar',
          actionType: 'CALL',
          description: null,
          dueDate: null,
          assigneeId: 'user-1',
        },
      ],
    });
  });

  it('requires minutes before completing the meeting', () => {
    build();
    const complete = vi.spyOn(tasks, 'completeMeetingFollowUp');
    component.meetingStatusDraft = 'COMPLETED';
    component.minutesPanel = {
      summaryDraft: '<p></p>',
      decisionsDraft: '',
    } as CommunicationDetailModal['minutesPanel'];

    component.saveWrapUp();

    expect(complete).not.toHaveBeenCalled();
    expect(component.wrapUpError()).toBe('errors.tasks.minutesRequired');
  });

  it('does not wrap up when opened as a read-only meeting', () => {
    build(false);
    expect(component.isWrapUp()).toBe(false);
    expect(fixture.nativeElement.querySelector('#wrapup-assignee')).toBeNull();
  });
});

describe('CommunicationDetailModal view', () => {
  let fixture: ComponentFixture<CommunicationDetailModal>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CommunicationDetailModal, TranslateModule.forRoot()],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
  });

  it('shows the customer name in the header, linked to the entity', () => {
    fixture = TestBed.createComponent(CommunicationDetailModal);
    fixture.componentInstance.communication = {
      ...MEETING,
      subject: 'HANDEL 11111111',
      organization: 'Atlas',
      contactPerson: 'Huda Al-Amri',
      position: 'Business Partner',
    };
    vi.spyOn(TestBed.inject(MeetingMessagesService), 'getMinute').mockReturnValue(of(null));
    vi.spyOn(TestBed.inject(TasksService), 'list').mockReturnValue(of([]));
    fixture.detectChanges();

    const customer = fixture.nativeElement.querySelector(
      '.modal-subtitle-meta__item--customer',
    ) as HTMLAnchorElement | null;
    expect(customer).not.toBeNull();
    expect(customer!.textContent).toContain('Atlas');
    expect(customer!.getAttribute('href')).toContain('/business-entities/entity-1');
    expect(fixture.nativeElement.textContent).toContain('Huda Al-Amri — Business Partner');
  });

  it('hides attendees, status editor, and contact details from the view', () => {
    fixture = TestBed.createComponent(CommunicationDetailModal);
    fixture.componentInstance.communication = {
      ...MEETING,
      type: 'CALL',
      contactEmail: 'nawal@harbor.com',
      contactPhone: '+966 50 000 0000',
      participants: [{ id: 'user-1', name: 'Basem', email: 'basem@elm.sa', role: 'MEMBER' }],
      entityAttendees: [{ id: 'att-1', name: 'Mona', email: 'mona@harbor.com', phone: '+966 55 111 1111', businessEntityId: 'entity-1' }],
    };
    fixture.componentInstance.canUpdateStatus = true;
    vi.spyOn(TestBed.inject(MeetingMessagesService), 'getMinute').mockReturnValue(of(null));
    vi.spyOn(TestBed.inject(TasksService), 'list').mockReturnValue(of([]));
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).not.toContain('communications.detail.elmAttendees');
    expect(text).not.toContain('communications.detail.entityAttendees');
    expect(text).not.toContain('basem@elm.sa');
    expect(text).not.toContain('nawal@harbor.com');
    expect(text).not.toContain('mona@harbor.com');
    expect(text).not.toContain('+966 50 000 0000');
    expect(text).not.toContain('+966 55 111 1111');
    expect(fixture.nativeElement.querySelector('.status-select')).toBeNull();
  });

  it('does not show a message body section on a message communication', () => {
    fixture = TestBed.createComponent(CommunicationDetailModal);
    fixture.componentInstance.communication = {
      ...MEETING,
      type: 'MESSAGE',
      notes: 'Send updated shipment schedule.\nFollow up with logistics.',
    };
    vi.spyOn(TestBed.inject(MeetingMessagesService), 'getMinute').mockReturnValue(of(null));
    vi.spyOn(TestBed.inject(TasksService), 'list').mockReturnValue(of([]));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.detail-prose')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('communications.detail.noMessage');
    expect(fixture.nativeElement.textContent).not.toContain('Send updated shipment schedule.');
  });

  it('hides business partner attendees and labels minutes as the agenda', () => {
    fixture = TestBed.createComponent(CommunicationDetailModal);
    fixture.componentInstance.communication = {
      ...MEETING,
      entityAttendees: [{ id: 'att-1', name: 'Mona', businessEntityId: 'entity-1' }],
    };
    fixture.componentInstance.simplifiedMeeting = true;
    vi.spyOn(TestBed.inject(MeetingMessagesService), 'getMinute').mockReturnValue(of(null));
    vi.spyOn(TestBed.inject(TasksService), 'list').mockReturnValue(of([]));
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('communications.form.meetingAgenda');
    expect(text).not.toContain('communications.minutes.title');
    expect(text).not.toContain('communications.detail.entityAttendees');
  });

  it('does not show location or meeting link on the view popup', () => {
    fixture = TestBed.createComponent(CommunicationDetailModal);
    fixture.componentInstance.communication = {
      ...MEETING,
      location: 'elm',
      meetingLink: 'https://meet.example.com/blue-horizon',
    };
    vi.spyOn(TestBed.inject(MeetingMessagesService), 'getMinute').mockReturnValue(of(null));
    vi.spyOn(TestBed.inject(TasksService), 'list').mockReturnValue(of([]));
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).not.toContain('communications.form.location');
    expect(text).not.toContain('communications.form.meetingLink');
    expect(text).not.toContain('https://meet.example.com/blue-horizon');
  });
});

describe('CommunicationDetailModal CEO tasks', () => {
  let component: CommunicationDetailModal;
  let fixture: ComponentFixture<CommunicationDetailModal>;
  let tasks: TasksService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CommunicationDetailModal, TranslateModule.forRoot()],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
  });

  function build(): void {
    TestBed.inject(AuthService).currentUser.set({
      id: 'admin-1',
      name: 'Admin',
      email: 'admin@elm.sa',
      role: 'ADMIN',
    });
    fixture = TestBed.createComponent(CommunicationDetailModal);
    component = fixture.componentInstance;
    component.communication = MEETING;
    component.wrapUp = false;
    component.followUpTaskId = null;
    tasks = TestBed.inject(TasksService);
    vi.spyOn(TestBed.inject(MeetingMessagesService), 'getMinute').mockReturnValue(of(null));
    vi.spyOn(tasks, 'list').mockReturnValue(of([]));
    fixture.detectChanges();
  }

  it('shows CEO tasks on the meeting view and hides Elm Attendee from the composer', () => {
    build();
    expect(fixture.nativeElement.textContent).toContain('communications.detail.ceoTasks');

    component.openCeoTaskComposer();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('communications.detail.meetingTiming');
    expect(fixture.nativeElement.textContent).toContain('communications.messages.beforeMeeting');
    expect(fixture.nativeElement.textContent).toContain('communications.messages.afterMeeting');
    expect(fixture.nativeElement.querySelector('#wrapup-assignee')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('tasks.form.elmAttendee');
  });

  it('creates a CEO task with before/after timing and no Elm attendee assignee', () => {
    build();
    const created = {
      id: 'ceo-task-1',
      type: 'MEETING_ACTION',
      actionType: 'CALL',
      meetingTiming: 'AFTER',
      title: 'Call – CEO (after meeting)',
      status: 'OPEN',
      createdAt: '2026-08-13T12:00:00.000Z',
      updatedAt: '2026-08-13T12:00:00.000Z',
      assigneeId: 'ceo-1',
      assignee: { id: 'ceo-1', name: 'CEO User', email: 'ceo@elm.sa' },
      createdById: 'admin-1',
      createdBy: { id: 'admin-1', name: 'Admin' },
      communicationId: 'comm-1',
    } as Task;
    const create = vi.spyOn(tasks, 'create').mockReturnValue(of(created));

    component.openCeoTaskComposer();
    component.ceoTaskChannel = 'CALL';
    component.ceoTaskTiming = 'AFTER';
    component.addCeoTask();

    expect(create).toHaveBeenCalledWith({
      type: 'MEETING_ACTION',
      actionType: 'CALL',
      meetingTiming: 'AFTER',
      title: 'Call – CEO (after meeting)',
      description: null,
      dueDate: null,
      businessEntityId: 'entity-1',
      communicationId: 'comm-1',
    });
    expect(create.mock.calls[0][0].assigneeId).toBeUndefined();
    expect(component.ceoTasks()[0].id).toBe('ceo-task-1');
  });
});

describe('CommunicationDetailModal assignments', () => {
  let component: CommunicationDetailModal;
  let fixture: ComponentFixture<CommunicationDetailModal>;
  let tasks: TasksService;

  function writerTask(id: string, timing: 'BEFORE' | 'AFTER', department: Task['department']): Task {
    return {
      id,
      type: 'MEETING_ACTION',
      actionType: 'MESSAGE',
      meetingTiming: timing,
      department,
      title: `Message – ${department} (${timing === 'BEFORE' ? 'before' : 'after'} meeting)`,
      status: 'OPEN',
      createdAt: '2026-08-13T12:00:00.000Z',
      updatedAt: '2026-08-13T12:00:00.000Z',
      assigneeId: 'user-1',
      assignee: { id: 'user-1', name: 'Omar', email: 'omar@elm.sa' },
      createdById: 'user-1',
      createdBy: { id: 'user-1', name: 'Omar' },
      communicationId: 'comm-1',
    } as Task;
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CommunicationDetailModal, TranslateModule.forRoot()],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
  });

  function setUser(role: 'ADMIN' | 'CEO' | 'MEMBER' = 'ADMIN'): void {
    TestBed.inject(AuthService).currentUser.set({
      id: role === 'ADMIN' ? 'admin-1' : 'user-1',
      name: role === 'ADMIN' ? 'Admin' : 'Omar',
      email: role === 'ADMIN' ? 'admin@elm.sa' : 'omar@elm.sa',
      role,
    });
  }

  function build(list: Task[] = [], communication: Communication = MEETING): void {
    fixture = TestBed.createComponent(CommunicationDetailModal);
    component = fixture.componentInstance;
    component.communication = communication;
    tasks = TestBed.inject(TasksService);
    vi.spyOn(TestBed.inject(MeetingMessagesService), 'getMinute').mockReturnValue(of(null));
    vi.spyOn(tasks, 'list').mockReturnValue(of(list));
    fixture.detectChanges();
  }

  it('shows after/before message writers and the communication coordinator', () => {
    setUser();
    const after = writerTask('writer-after', 'AFTER', 'MARKETING');
    const before = writerTask('writer-before', 'BEFORE', 'GOVERNMENT_PRODUCTS');
    build([], { ...MEETING, tasks: [after, before] });

    expect(component.afterMessageWriter()).toBe('MARKETING');
    expect(component.beforeMessageWriter()).toBe('GOVERNMENT_PRODUCTS');

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('communications.form.afterMessageSender');
    expect(text).toContain('communications.form.beforeMessageSender');
    expect(text).toContain('communications.form.coordinator');
    expect(text).toContain('presentation.messageDepartment.MARKETING');
    expect(text).toContain('presentation.messageDepartment.GOVERNMENT_PRODUCTS');
    expect(text).toContain('Omar');
  });

  it('hides writer and coordinator assignments from non-admins', () => {
    setUser('CEO');
    const after = writerTask('writer-after', 'AFTER', 'MARKETING');
    const before = writerTask('writer-before', 'BEFORE', 'CEO_OFFICE');
    build([], { ...MEETING, tasks: [after, before] });

    const text = fixture.nativeElement.textContent as string;
    expect(text).not.toContain('communications.form.afterMessageSender');
    expect(text).not.toContain('communications.form.beforeMessageSender');
    expect(text).not.toContain('communications.form.messageSender');
    expect(text).not.toContain('communications.form.coordinator');
    expect(text).not.toContain('presentation.messageDepartment.MARKETING');
    expect(text).not.toContain('communications.detail.noMessageWriter');
    expect(tasks.list).not.toHaveBeenCalled();
  });

  it('shows empty assignment hints when writers and coordinator are missing', () => {
    setUser();
    fixture = TestBed.createComponent(CommunicationDetailModal);
    component = fixture.componentInstance;
    component.communication = { ...MEETING, coordinatorId: null, coordinator: null };
    vi.spyOn(TestBed.inject(MeetingMessagesService), 'getMinute').mockReturnValue(of(null));
    vi.spyOn(TestBed.inject(TasksService), 'list').mockReturnValue(of([]));
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('communications.form.afterMessageSender');
    expect(text).toContain('communications.form.beforeMessageSender');
    expect(text).toContain('communications.form.coordinator');
    expect(text).toContain('communications.detail.noMessageWriter');
    expect(text).toContain('communications.detail.noCoordinator');
  });

  it('shows the message writer, coordinator, and attachments on a call', () => {
    setUser();
    const writer = {
      ...writerTask('writer-call', 'AFTER', 'MARKETING'),
      meetingTiming: null,
      title: 'Message – Marketing',
    };
    build([], {
      ...MEETING,
      type: 'CALL',
      durationMinutes: null,
      notes: 'Purpose: Peak-season capacity check.',
      tasks: [writer],
      attachments: [{ id: 'att-1', fileName: 'notes.pdf', mimeType: 'application/pdf', sizeBytes: 1200, createdAt: '2026-08-12T10:00:00.000Z' }],
    });

    expect(component.messageWriter()).toBe('MARKETING');

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('communications.form.messageSender');
    expect(text).toContain('communications.form.coordinator');
    expect(text).toContain('presentation.messageDepartment.MARKETING');
    expect(text).toContain('Omar');
    expect(text).toContain('communications.detail.attachments');
    expect(text).toContain('notes.pdf');
    expect(text).not.toContain('Purpose: Peak-season capacity check.');
    expect(fixture.nativeElement.querySelector('.detail-prose')).toBeNull();
  });

  it('loads the message writer from the server when the calendar payload omitted tasks', () => {
    setUser();
    const writer = {
      ...writerTask('writer-call', 'AFTER', 'INTEGRATED_SOLUTION'),
      meetingTiming: null,
      title: 'Message – Integrated Solution',
    };
    const call = {
      ...MEETING,
      type: 'CALL' as const,
      durationMinutes: null,
      subject: 'handel green call',
      tasks: [],
    };
    vi.spyOn(TestBed.inject(CommunicationsService), 'getById').mockReturnValue(
      of({ ...call, tasks: [writer] }),
    );
    build([], call);

    expect(component.messageWriter()).toBe('INTEGRATED_SOLUTION');
    expect(fixture.nativeElement.textContent).toContain('presentation.messageDepartment.INTEGRATED_SOLUTION');
    expect(fixture.nativeElement.textContent).not.toContain('communications.detail.noMessageWriter');
  });

  it('shows the writer and coordinator on a message, without a message body section', () => {
    setUser();
    const writer = {
      ...writerTask('writer-message', 'AFTER', 'CEO_OFFICE'),
      meetingTiming: null,
      title: 'Message – CEO Office',
    };
    build([], {
      ...MEETING,
      type: 'MESSAGE',
      durationMinutes: null,
      notes: 'Please send the renewal pack.',
      tasks: [writer],
    });

    expect(component.messageWriter()).toBe('CEO_OFFICE');

    const text = fixture.nativeElement.textContent as string;
    expect(fixture.nativeElement.querySelector('.detail-prose')).toBeNull();
    expect(text).not.toContain('communications.detail.noMessage');
    expect(text).not.toContain('Please send the renewal pack.');
    expect(text).toContain('communications.form.messageSender');
    expect(text).toContain('communications.form.coordinator');
    expect(text).toContain('presentation.messageDepartment.CEO_OFFICE');
    expect(text).toContain('Omar');
  });
});
