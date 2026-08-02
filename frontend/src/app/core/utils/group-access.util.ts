import { BusinessEntity } from '../models/business-entity.model';
import { Group } from '../models/group.model';

/** Ids of the groups the given user belongs to, derived from a full group list. */
export function myGroupIds(groups: Group[], userId: string): Set<string> {
  return new Set(groups.filter((g) => g.members.some((m) => m.id === userId)).map((g) => g.id));
}

/** Admins can edit any entity; members can only edit entities assigned to a group they belong to. */
export function canEditEntity(entity: BusinessEntity, isAdmin: boolean, memberGroupIds: Set<string>): boolean {
  return isAdmin || entity.groups.some((g) => memberGroupIds.has(g.id));
}
