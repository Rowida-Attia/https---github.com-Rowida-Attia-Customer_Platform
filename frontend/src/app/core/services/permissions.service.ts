import { Injectable } from '@angular/core';
import { AuthService } from './auth.service';
import { Role } from '../models/user.model';

/**
 * Frontend mirror of the backend permission matrix
 * (backend/src/utils/permissions.ts). Single source of truth for "can this
 * role do X to Y" on the client — route guards, shell nav visibility, and
 * Edit/Create/Delete button gating all go through this service instead of
 * scattering `auth.isAdmin() || auth.isCeo()` checks across components.
 */
export type PermissionModule =
  | 'dashboard'
  | 'businessEntities'
  | 'entityGroups'
  | 'communications'
  | 'tasks'
  | 'classificationSettings'
  | 'ceoOfficeInbox';

export type PermissionAction = 'view' | 'edit' | 'create' | 'delete' | 'createMeeting';

type ModulePermissions = Partial<Record<PermissionAction, boolean>>;
type RolePermissions = Partial<Record<PermissionModule, ModulePermissions>>;

const PERMISSION_MATRIX: Record<Role, RolePermissions> = {
  ADMIN: {
    dashboard: { view: true },
    businessEntities: { view: true, create: true, edit: true, delete: true },
    entityGroups: { view: true, edit: true },
    communications: { view: true, edit: true, createMeeting: true },
    tasks: { view: true, edit: true },
    classificationSettings: { view: true, edit: true },
    ceoOfficeInbox: { view: true },
  },
  MEMBER: {
    dashboard: { view: true },
    // Edit is group-scoped; combine with per-entity group-membership checks.
    businessEntities: { view: true, edit: true },
    entityGroups: { view: true },
    communications: { view: true, createMeeting: true },
    tasks: { view: true, edit: true },
    classificationSettings: {},
    ceoOfficeInbox: {},
  },
  CEO: {
    dashboard: { view: true },
    businessEntities: { view: true },
    entityGroups: { view: true },
    communications: { view: true },
    tasks: {},
    classificationSettings: {},
    ceoOfficeInbox: {},
  },
  CEO_OFFICE: {
    dashboard: { view: true },
    businessEntities: { view: true },
    entityGroups: { view: true },
    communications: { view: true, createMeeting: true },
    tasks: { view: true, edit: true },
    classificationSettings: {},
    ceoOfficeInbox: { view: true },
  },
  CUSTOMER_EXPERIENCE_GROUP: {
    dashboard: { view: true },
    // Edit is group-scoped; combine with per-entity group-membership checks.
    businessEntities: { view: true, edit: true },
    entityGroups: { view: true, edit: true },
    communications: { view: true },
    tasks: { view: true, edit: true },
    classificationSettings: { view: true, edit: true },
    ceoOfficeInbox: {},
  },
};

@Injectable({ providedIn: 'root' })
export class PermissionsService {
  constructor(private readonly auth: AuthService) {}

  can(module: PermissionModule, action: PermissionAction): boolean {
    const role = this.auth.currentUser()?.role;
    if (!role) return false;
    return Boolean(PERMISSION_MATRIX[role]?.[module]?.[action]);
  }

  canView(module: PermissionModule): boolean {
    return this.can(module, 'view');
  }

  canEdit(module: PermissionModule): boolean {
    return this.can(module, 'edit');
  }

  canCreate(module: PermissionModule): boolean {
    return this.can(module, 'create');
  }

  canDelete(module: PermissionModule): boolean {
    return this.can(module, 'delete');
  }

  canCreateMeeting(): boolean {
    return this.can('communications', 'createMeeting');
  }
}
