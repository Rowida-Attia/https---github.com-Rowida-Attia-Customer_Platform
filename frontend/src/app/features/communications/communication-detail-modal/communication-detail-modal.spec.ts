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

describe('CommunicationDetailModal dashboard upcoming', () => {
  let fixture: ComponentFixture<CommunicationDetailModal>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CommunicationDetailModal, TranslateModule.forRoot()],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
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
