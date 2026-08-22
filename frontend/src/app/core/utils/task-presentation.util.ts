import { Task } from '../models/task.model';

/** User-facing task kinds shown in the tasks table and edit popups. */
export type TaskKind = 'NORMAL' | 'AD_HOC' | 'AFTER_MEETING' | 'AFTER_CALL' | 'AFTER_MESSAGE';

/** Filter groups: the three create sources on the Tasks page. */
export type TaskKindGroup = 'NORMAL' | 'AD_HOC' | 'AFTER_COMMUNICATION';

export function taskKind(task: Task): TaskKind {
  if (task.type === 'DATA_UPDATE') return 'NORMAL';
  if (task.isAdHoc || task.communication?.isAdHoc) return 'AD_HOC';

  const source = task.communication?.type;
  if (source === 'CALL') return 'AFTER_CALL';
  if (source === 'MESSAGE') return 'AFTER_MESSAGE';
  if (source === 'MEETING' || task.type === 'UPDATE_MEETING_DETAILS' || task.type === 'MEETING_ACTION') {
    return 'AFTER_MEETING';
  }
  return 'NORMAL';
}

export function taskKindGroup(task: Task): TaskKindGroup {
  const kind = taskKind(task);
  if (kind === 'NORMAL') return 'NORMAL';
  if (kind === 'AD_HOC') return 'AD_HOC';
  return 'AFTER_COMMUNICATION';
}

export function taskKindLabel(kind: TaskKind): string {
  return `presentation.taskKind.${kind}`;
}

export function taskKindGroupLabel(group: TaskKindGroup): string {
  return `presentation.taskKindGroup.${group}`;
}

export function taskKindIcon(kind: TaskKind): string {
  if (kind === 'NORMAL') return 'pi-check-square';
  if (kind === 'AD_HOC') return 'pi-comments';
  if (kind === 'AFTER_CALL') return 'pi-phone';
  if (kind === 'AFTER_MESSAGE') return 'pi-comment';
  return 'pi-users';
}
