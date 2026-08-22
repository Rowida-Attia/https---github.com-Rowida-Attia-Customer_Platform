import { describe, expect, it } from 'vitest';
import { Task } from '../models/task.model';
import { taskKind, taskKindGroup } from './task-presentation.util';

const BASE: Task = {
  id: 't1',
  type: 'DATA_UPDATE',
  title: 'Update profile',
  status: 'OPEN',
  createdAt: '2026-08-22T10:00:00.000Z',
  updatedAt: '2026-08-22T10:00:00.000Z',
  assigneeId: 'u1',
  assignee: { id: 'u1', name: 'Omar', email: 'omar@elm.sa' },
  createdById: 'u1',
  createdBy: { id: 'u1', name: 'Omar' },
};

describe('taskKind', () => {
  it('labels a new task as Normal Task', () => {
    expect(taskKind(BASE)).toBe('NORMAL');
    expect(taskKindGroup(BASE)).toBe('NORMAL');
  });

  it('labels an ad-hoc communication task', () => {
    const fromCalendar: Task = {
      ...BASE,
      type: 'MEETING_ACTION',
      actionType: 'CALL',
      communicationId: 'c1',
      communication: {
        id: 'c1',
        type: 'CALL',
        scheduledAt: '2026-08-22T10:00:00.000Z',
        isAdHoc: true,
      },
    };
    const taskOnly: Task = {
      ...BASE,
      type: 'MEETING_ACTION',
      actionType: 'MESSAGE',
      isAdHoc: true,
      department: 'MARKETING',
    };
    expect(taskKind(fromCalendar)).toBe('AD_HOC');
    expect(taskKind(taskOnly)).toBe('AD_HOC');
    expect(taskKindGroup(taskOnly)).toBe('AD_HOC');
  });

  it('labels after-meeting, after-call, and after-message tasks from the source communication', () => {
    const afterMeeting: Task = {
      ...BASE,
      type: 'MEETING_ACTION',
      actionType: 'MESSAGE',
      communicationId: 'm1',
      communication: { id: 'm1', type: 'MEETING', scheduledAt: '2026-08-22T10:00:00.000Z' },
    };
    const afterCall: Task = {
      ...BASE,
      type: 'MEETING_ACTION',
      actionType: 'MESSAGE',
      communicationId: 'c1',
      communication: { id: 'c1', type: 'CALL', scheduledAt: '2026-08-22T10:00:00.000Z' },
    };
    const afterMessage: Task = {
      ...BASE,
      type: 'MEETING_ACTION',
      actionType: 'MESSAGE',
      communicationId: 'msg1',
      communication: { id: 'msg1', type: 'MESSAGE', scheduledAt: '2026-08-22T10:00:00.000Z' },
    };

    expect(taskKind(afterMeeting)).toBe('AFTER_MEETING');
    expect(taskKind(afterCall)).toBe('AFTER_CALL');
    expect(taskKind(afterMessage)).toBe('AFTER_MESSAGE');
    expect(taskKindGroup(afterMeeting)).toBe('AFTER_COMMUNICATION');
  });
});
