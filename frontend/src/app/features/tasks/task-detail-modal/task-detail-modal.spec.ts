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
import { MeetingMessagesService } from '../../../core/services/meeting-messages.service';
import { TasksService } from '../../../core/services/tasks.service';
import { TaskDetailModal } from './task-detail-modal';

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

const FOLLOW_UP: Task = {
  id: 'task-1',
  type: 'UPDATE_MEETING_DETAILS',
  title: 'Update Meeting Details',
  status: 'OPEN',
  createdAt: '2026-08-13T12:00:00.000Z',
  updatedAt: '2026-08-13T12:00:00.000Z',
  assigneeId: 'user-1',
  assignee: { id: 'user-1', name: 'Omar', email: 'omar@elm.sa' },
  createdById: 'user-1',
  createdBy: { id: 'user-1', name: 'Omar' },
  businessEntityId: 'entity-1',
  businessEntity: { id: 'entity-1', name: 'Atlas', type: 'CLIENT' },
  communicationId: 'comm-1',
  communication: {
    id: 'comm-1',
    type: 'MEETING',
    scheduledAt: '2026-08-12T10:00:00.000Z',
    organization: 'Atlas',
    status: 'SCHEDULED',
    durationMinutes: 60,
    businessEntityId: 'entity-1',
    businessEntity: { id: 'entity-1', name: 'Atlas', type: 'CLIENT' },
  },
};

const DATA_UPDATE: Task = {
  ...FOLLOW_UP,
  id: 'task-data-1',
  type: 'DATA_UPDATE',
  title: 'Update company profile',
  communicationId: null,
  communication: null,
};

describe('TaskDetailModal follow-up', () => {
  let component: TaskDetailModal;
  let fixture: ComponentFixture<TaskDetailModal>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TaskDetailModal, TranslateModule.forRoot()],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
  });

  function build(task: Task = FOLLOW_UP, actions: Task[] = []): void {
    fixture = TestBed.createComponent(TaskDetailModal);
    component = fixture.componentInstance;
    vi.spyOn(TestBed.inject(CommunicationsService), 'getById').mockReturnValue(of(MEETING));
    vi.spyOn(TestBed.inject(TasksService), 'list').mockReturnValue(of(actions));
    vi.spyOn(TestBed.inject(MeetingMessagesService), 'getMinute').mockReturnValue(of(null));
    fixture.componentRef.setInput('task', task);
    fixture.detectChanges();
  }

  it('embeds meeting minutes and task actions on Update Meeting Details', () => {
    build();

    expect(fixture.nativeElement.querySelector('app-meeting-minutes-panel')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('tasks.detail.meetingTasks');
    expect(fixture.nativeElement.textContent).not.toContain('tasks.detail.description');
    expect(fixture.nativeElement.textContent).not.toContain('communications.minutes.keyPoints');
  });

  it('lists existing meeting action tasks', () => {
    build(FOLLOW_UP, [
      {
        ...FOLLOW_UP,
        id: 'action-1',
        type: 'MEETING_ACTION',
        actionType: 'CALL',
        title: 'Call – Omar',
      },
    ]);

    expect(fixture.nativeElement.textContent).toContain('Call – Omar');
  });

  it('hides CEO tasks from meeting tasks', () => {
    build(FOLLOW_UP, [
      {
        ...FOLLOW_UP,
        id: 'action-1',
        type: 'MEETING_ACTION',
        actionType: 'CALL',
        title: 'Call Atlas CEO on renewal timing',
        meetingTiming: 'BEFORE',
      },
      {
        ...FOLLOW_UP,
        id: 'action-2',
        type: 'MEETING_ACTION',
        actionType: 'OTHER',
        title: 'Escalate blocked service activations',
      },
    ]);

    expect(fixture.nativeElement.textContent).toContain('Escalate blocked service activations');
    expect(fixture.nativeElement.textContent).not.toContain('Call Atlas CEO on renewal timing');
    expect(component.actionTasks()).toHaveLength(1);
  });

  it('does not embed minutes or task actions on a data-update task', () => {
    build(DATA_UPDATE);

    expect(fixture.nativeElement.querySelector('app-meeting-minutes-panel')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('tasks.detail.meetingTasks');
    expect(fixture.nativeElement.textContent).toContain('tasks.detail.description');
  });

  it('shows status and a meeting link chip, and hides assignee, details, and linked-to', () => {
    build();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('common.status');
    expect(text).toContain('tasks.detail.meetingLink');
    expect(fixture.nativeElement.querySelector('.meta-chip--action')).not.toBeNull();
    expect(text).not.toContain('tasks.form.assignee');
    expect(text).not.toContain('tasks.detail.details');
    expect(text).not.toContain('tasks.list.columns.linkedTo');
  });

  it('emits meetingRequested when the header Meeting link chip is clicked', () => {
    build();

    let requested: string | null = null;
    component.meetingRequested.subscribe((id) => (requested = id));
    const chip = fixture.nativeElement.querySelector('.meta-chip--action') as HTMLButtonElement | null;
    expect(chip).not.toBeNull();
    expect(chip!.textContent).toContain('tasks.detail.meetingLink');
    chip!.click();
    expect(requested).toBe('comm-1');
  });

  it('lets the assignee change follow-up status', () => {
    TestBed.inject(AuthService).currentUser.set({
      id: 'user-1',
      name: 'Omar',
      email: 'omar@elm.sa',
      role: 'MEMBER',
    });
    build();

    let nextStatus: Task['status'] | null = null;
    component.statusChange.subscribe((status) => (nextStatus = status));
    const select = fixture.nativeElement.querySelector('.status-select') as HTMLSelectElement | null;
    expect(select).not.toBeNull();

    component.onStatusChange('IN_PROGRESS');
    expect(nextStatus).toBe('IN_PROGRESS');
  });

  it('shows meeting-task fields without call or message type', () => {
    TestBed.inject(AuthService).currentUser.set({
      id: 'user-1',
      name: 'Omar',
      email: 'omar@elm.sa',
      role: 'MEMBER',
    });
    build();
    component.openActionComposer();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('tasks.form.title');
    expect(text).toContain('tasks.form.taskDescription');
    expect(text).toContain('tasks.form.assigneeElmAttendee');
    expect(text).toContain('tasks.form.dueDate');
    expect(text).not.toContain('tasks.form.channel');
    expect(fixture.nativeElement.querySelector('#task-action-name')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#task-action-description')).not.toBeNull();
  });

  it('does not show a meeting link on a data-update task without a meeting', () => {
    build(DATA_UPDATE);

    expect(fixture.nativeElement.querySelector('.meta-chip--action')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('tasks.detail.meetingLink');
    expect(fixture.nativeElement.textContent).toContain('common.status');
  });

  it('opens a related meeting task inside the same popup', () => {
    const action: Task = {
      ...FOLLOW_UP,
      id: 'action-1',
      type: 'MEETING_ACTION',
      actionType: 'CALL',
      title: 'call ali',
    };
    build(FOLLOW_UP, [action]);

    const card = fixture.nativeElement.querySelector('.attendee-card--action') as HTMLButtonElement | null;
    expect(card).not.toBeNull();
    card!.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('app-modal')).toHaveLength(1);
    expect(fixture.nativeElement.textContent).toContain('tasks.detail.backToMeeting');
    expect(fixture.nativeElement.textContent).toContain('call ali');
    expect(fixture.nativeElement.querySelector('app-meeting-minutes-panel')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('tasks.detail.meetingTasks');
  });

  it('returns to meeting tasks without opening another popup', () => {
    const action: Task = {
      ...FOLLOW_UP,
      id: 'action-1',
      type: 'MEETING_ACTION',
      actionType: 'OTHER',
      title: 'call ali',
    };
    build(FOLLOW_UP, [action]);
    component.openMeetingAction(action);
    fixture.detectChanges();

    const back = fixture.nativeElement.querySelector('.btn-back') as HTMLButtonElement | null;
    expect(back).not.toBeNull();
    back!.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('app-modal')).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('app-meeting-minutes-panel')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('tasks.detail.meetingTasks');
    expect(fixture.nativeElement.textContent).toContain('call ali');
  });

  it('opens a meeting-linked action in the meeting popup instead of a standalone task view', () => {
    const action: Task = {
      ...FOLLOW_UP,
      id: 'action-1',
      type: 'MEETING_ACTION',
      actionType: 'OTHER',
      title: 'Message – Reem',
    };
    build(action, [action]);

    expect(fixture.nativeElement.querySelectorAll('app-modal')).toHaveLength(1);
    expect(fixture.nativeElement.textContent).toContain('tasks.detail.backToMeeting');
    expect(fixture.nativeElement.textContent).toContain('Message – Reem');
    expect(component.headerType()).toBe('UPDATE_MEETING_DETAILS');

    component.backToMeeting();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('tasks.detail.meetingTasks');
    expect(fixture.nativeElement.querySelector('app-meeting-minutes-panel')).not.toBeNull();
  });
});
