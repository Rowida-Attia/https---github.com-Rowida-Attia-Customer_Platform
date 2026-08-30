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

  function build(task: Task = FOLLOW_UP): void {
    fixture = TestBed.createComponent(TaskDetailModal);
    component = fixture.componentInstance;
    vi.spyOn(TestBed.inject(CommunicationsService), 'getById').mockReturnValue(of(MEETING));
    vi.spyOn(TestBed.inject(TasksService), 'list').mockReturnValue(of([]));
    vi.spyOn(TestBed.inject(MeetingMessagesService), 'getMinute').mockReturnValue(of(null));
    fixture.componentRef.setInput('task', task);
    fixture.detectChanges();
  }

  it('embeds meeting minutes on Update Meeting Details', () => {
    build();

    expect(fixture.nativeElement.querySelector('app-meeting-minutes-panel')).not.toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('tasks.detail.meetingTasks');
    expect(fixture.nativeElement.textContent).not.toContain('tasks.detail.description');
    expect(fixture.nativeElement.textContent).not.toContain('communications.minutes.keyPoints');
  });

  it('does not embed minutes or task actions on a data-update task', () => {
    build(DATA_UPDATE);

    expect(fixture.nativeElement.querySelector('app-meeting-minutes-panel')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('tasks.detail.meetingTasks');
    expect(fixture.nativeElement.textContent).toContain('tasks.detail.description');
    expect(fixture.nativeElement.textContent).toContain('Update company profile');
    expect(fixture.nativeElement.querySelector('.detail-meta-row .value-chip--writer')).not.toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('tasks.form.title');
  });

  it('shows the meeting hyperlink, status at the end of the row, and hides assignee, details, and linked-to', () => {
    build();

    const text = fixture.nativeElement.textContent as string;
    const status = fixture.nativeElement.querySelector('.detail-meta-status') as HTMLElement | null;
    expect(fixture.nativeElement.querySelector('.meta-meeting-link')).not.toBeNull();
    expect(status).not.toBeNull();
    expect(status!.querySelector('.status-picker__trigger') ?? status!.querySelector('.status-badge')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.meta-meeting-link')!.textContent).toContain(
      'tasks.detail.goToMeeting',
    );
    expect(text).toContain('presentation.communicationType.MEETING');
    expect(text).not.toContain('tasks.form.assignee');
    expect(text).not.toContain('tasks.detail.details');
    expect(text).not.toContain('tasks.list.columns.linkedTo');
    expect(text).not.toContain('tasks.complete.resolution');
  });

  it('emits meetingRequested when the header meeting hyperlink is clicked', () => {
    build();

    let requested: string | null = null;
    component.meetingRequested.subscribe((id) => (requested = id));
    const link = fixture.nativeElement.querySelector('.meta-meeting-link') as HTMLAnchorElement | null;
    expect(link).not.toBeNull();
    expect(link!.textContent).toContain('tasks.detail.goToMeeting');
    link!.click();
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
    const select = fixture.nativeElement.querySelector('.status-picker__trigger') as HTMLButtonElement | null;
    expect(select).not.toBeNull();

    component.onStatusChange('IN_PROGRESS');
    expect(nextStatus).toBe('IN_PROGRESS');
  });

  it('does not show a meeting link on a data-update task without a meeting', () => {
    build(DATA_UPDATE);

    expect(fixture.nativeElement.querySelector('.meta-meeting-link')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('tasks.detail.meetingLink');
    expect(
      fixture.nativeElement.querySelector('.status-picker__trigger') ??
        fixture.nativeElement.querySelector('.detail-meta-status .status-badge'),
    ).not.toBeNull();
  });

  it('opens a meeting-linked action without a back-to-meeting control', () => {
    const action: Task = {
      ...FOLLOW_UP,
      id: 'action-1',
      type: 'MEETING_ACTION',
      actionType: 'OTHER',
      title: 'Message – Reem',
    };
    build(action);

    expect(fixture.nativeElement.querySelectorAll('app-modal')).toHaveLength(1);
    expect(fixture.nativeElement.textContent).not.toContain('tasks.detail.backToMeeting');
    expect(fixture.nativeElement.textContent).toContain('tasks.detail.goToMeeting');
    expect(fixture.nativeElement.textContent).toContain('Message – Reem');
    expect(component.headerKind()).toBe('AFTER_MEETING');
    expect(fixture.nativeElement.textContent).not.toContain('tasks.detail.meetingTasks');
    expect(fixture.nativeElement.textContent).not.toContain('tasks.detail.description');
    expect(fixture.nativeElement.textContent).not.toContain('tasks.form.dueDate');
  });

  it('shows before/after timing, an editable status, and a message section for scheduled message tasks', () => {
    TestBed.inject(AuthService).currentUser.set({
      id: 'admin-1',
      name: 'Admin',
      email: 'admin@elm.sa',
      role: 'ADMIN',
    });
    const action: Task = {
      ...FOLLOW_UP,
      id: 'action-msg-1',
      type: 'MEETING_ACTION',
      actionType: 'MESSAGE',
      meetingTiming: 'AFTER',
      title: 'Message – Marketing (after meeting)',
      description: 'Send the follow-up note.',
      dueDate: '2026-10-09T00:00:00.000Z',
    };
    build(action);

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('presentation.communicationType.MEETING');
    expect(text).toContain('communications.messages.afterMeeting');
    expect(text).not.toContain('tasks.complete.resolution');
    expect(text).toContain('communications.form.coordinator');
    expect(text).not.toContain('Message – Marketing (after meeting)');
    expect(text).toContain('communications.form.message');
    expect(text).toContain('Send the follow-up note.');
    expect(fixture.nativeElement.querySelector('.rich-text-content')).not.toBeNull();
    expect(text).not.toContain('tasks.detail.description');
    expect(text).not.toContain('tasks.form.dueDate');
    expect(text).not.toContain('tasks.detail.backToMeeting');
    expect(fixture.nativeElement.querySelector('.meta-chip--due')).toBeNull();
    expect(fixture.nativeElement.querySelector('.status-picker__trigger')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#task-message-draft')).toBeNull();

    let nextStatus: Task['status'] | null = null;
    component.statusChange.subscribe((status) => (nextStatus = status));
    component.onStatusChange('IN_PROGRESS');
    expect(nextStatus).toBe('IN_PROGRESS');

    const editInSection = fixture.nativeElement.querySelector(
      '.detail-section .btn-link',
    ) as HTMLButtonElement | null;
    expect(editInSection).not.toBeNull();
    expect(editInSection!.textContent).toContain('common.edit');
    editInSection!.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#task-message-draft')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.rte__toolbar')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.modal-footer .btn:not(.btn-danger)')).toBeNull();
  });

  it('renders saved message markup as bold, bullets, and color', () => {
    const action: Task = {
      ...FOLLOW_UP,
      id: 'action-msg-rich-1',
      type: 'MEETING_ACTION',
      actionType: 'MESSAGE',
      meetingTiming: 'AFTER',
      title: 'Message – Marketing (after meeting)',
      description: '{navy}**Follow up**{/}\n- Confirm the slot\n- Send the pack',
    };
    build(action);

    const prose = fixture.nativeElement.querySelector('.rich-text-content') as HTMLElement | null;
    expect(prose).not.toBeNull();
    expect(prose!.querySelector('strong')?.textContent).toBe('Follow up');
    expect(prose!.querySelectorAll('li')).toHaveLength(2);
    expect(prose!.querySelector('.rt-c-navy')).not.toBeNull();
  });

  it('shows the coordinator and message writer together without edit controls', () => {
    TestBed.inject(AuthService).currentUser.set({
      id: 'admin-1',
      name: 'Admin',
      email: 'admin@elm.sa',
      role: 'ADMIN',
    });
    const action: Task = {
      ...FOLLOW_UP,
      id: 'action-msg-1',
      type: 'MEETING_ACTION',
      actionType: 'MESSAGE',
      meetingTiming: 'AFTER',
      title: 'Message – Marketing (after meeting)',
      department: 'MARKETING',
    };
    build(action);

    const text = fixture.nativeElement.textContent as string;
    const people = fixture.nativeElement.querySelector('.people-grid') as HTMLElement | null;
    expect(people).not.toBeNull();
    expect(people!.textContent).toContain('communications.form.coordinator');
    expect(people!.textContent).toContain('Omar');
    expect(people!.textContent).toContain('tasks.detail.messageWriter');
    expect(people!.textContent).toContain('presentation.messageDepartment.MARKETING');
    expect(text).not.toContain('Message – Marketing (after meeting)');
    expect(component.headerSubtitle()).toBeNull();
    expect(fixture.nativeElement.querySelector('#task-message-writer')).toBeNull();
    expect(people!.querySelector('.btn-link')).toBeNull();
    expect(fixture.nativeElement.querySelector('.modal-footer .btn:not(.btn-danger)')).toBeNull();
  });

  it('shows the message writer on call and meeting action tasks, but not on other or data-update tasks', () => {
    TestBed.inject(AuthService).currentUser.set({
      id: 'admin-1',
      name: 'Admin',
      email: 'admin@elm.sa',
      role: 'ADMIN',
    });

    build({
      ...FOLLOW_UP,
      id: 'action-call-1',
      type: 'MEETING_ACTION',
      actionType: 'CALL',
      title: 'Call – Omar',
    });
    expect(fixture.nativeElement.textContent).toContain('tasks.detail.messageWriter');

    build({
      ...FOLLOW_UP,
      id: 'action-meeting-1',
      type: 'MEETING_ACTION',
      actionType: 'MEETING',
      title: 'Meeting – Omar',
    });
    expect(fixture.nativeElement.textContent).toContain('tasks.detail.messageWriter');

    build({
      ...FOLLOW_UP,
      id: 'action-other-1',
      type: 'MEETING_ACTION',
      actionType: 'OTHER',
      title: 'Follow up – Omar',
    });
    expect(fixture.nativeElement.textContent).not.toContain('tasks.detail.messageWriter');

    build(DATA_UPDATE);
    expect(fixture.nativeElement.textContent).not.toContain('tasks.detail.messageWriter');
  });

  it('shows customer, task type, writer, due date, time, and attachments on an ad-hoc task', () => {
    const action: Task = {
      ...FOLLOW_UP,
      id: 'ad-hoc-1',
      type: 'MEETING_ACTION',
      actionType: 'CALL',
      department: 'INTEGRATED_SOLUTION',
      title: 'Call – Atlas',
      dueDate: '2026-10-09T14:30:00.000Z',
      isAdHoc: true,
      communication: {
        ...FOLLOW_UP.communication!,
        type: 'CALL',
        isAdHoc: true,
      },
      attachments: [
        {
          id: 'att-1',
          fileName: 'brief.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 1024,
          createdAt: '2026-10-01T00:00:00.000Z',
        },
      ],
    };
    build(action);

    const text = fixture.nativeElement.textContent as string;
    expect(component.isAdHocTask()).toBe(true);
    expect(text).toContain('tasks.adHoc.title');
    expect(text).toContain('tasks.detail.subtitle');
    expect(text).toContain('Atlas');
    expect(fixture.nativeElement.querySelector('.modal-subtitle-meta__item--customer')).not.toBeNull();
    expect(text).not.toContain('tasks.adHoc.customer');
    const meta = fixture.nativeElement.querySelector('.detail-meta-row') as HTMLElement | null;
    expect(meta).not.toBeNull();
    expect(meta!.textContent).toContain('presentation.taskKind.AD_HOC');
    expect(meta!.textContent).toContain('presentation.taskActionType.CALL');
    expect(meta!.textContent).toContain('presentation.messageDepartment.INTEGRATED_SOLUTION');
    expect(meta!.querySelector('.value-chip--date')).not.toBeNull();
    expect(meta!.querySelector('.value-chip--time')).not.toBeNull();
    expect(text).toContain('tasks.adHoc.attachments');
    expect(text).toContain('brief.pdf');
    expect(text).not.toContain('tasks.detail.goToMeeting');
    expect(text).not.toContain('communications.form.coordinator');
    expect(text).not.toContain('communications.form.message');
    expect(fixture.nativeElement.querySelector('app-meeting-minutes-panel')).toBeNull();
  });

  it('shows task name, description, assignee, and due date on a normal task', () => {
    const task: Task = {
      ...DATA_UPDATE,
      title: 'Update company profile',
      description: 'Refresh the legal name and address.',
      dueDate: '2026-11-01T00:00:00.000Z',
    };
    build(task);

    const text = fixture.nativeElement.textContent as string;
    expect(component.isNormalTask()).toBe(true);
    expect(component.headerTitle()).toBe('Update company profile');
    expect(text).toContain('Update company profile');
    expect(text).toContain('tasks.detail.description');
    expect(text).toContain('Refresh the legal name and address.');
    const meta = fixture.nativeElement.querySelector('.detail-meta-row') as HTMLElement | null;
    expect(meta).not.toBeNull();
    expect(meta!.textContent).toContain('presentation.taskKind.NORMAL');
    expect(meta!.textContent).toContain('Omar');
    expect(meta!.querySelector('.value-chip--date')).not.toBeNull();
    expect(text).not.toContain('tasks.form.title');
    expect(text).not.toContain('tasks.adHoc.customer');
    expect(text).not.toContain('tasks.adHoc.attachments');
    expect(text).not.toContain('tasks.detail.goToMeeting');
  });
});
