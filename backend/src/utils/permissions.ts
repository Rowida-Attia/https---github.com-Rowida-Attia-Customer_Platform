import { NextFunction, Request, Response } from "express";
import { Role } from "@prisma/client";

/**
 * Single source of truth for role-based access control.
 *
 * Modules are coarse-grained feature areas; actions are intentionally kept
 * broad ("view" / "edit") except where the app already distinguishes finer
 * actions (e.g. businessEntities.create/delete, communications.createMeeting).
 * Add new modules/roles/actions here — nowhere else should hardcode a role
 * check for "can this role do X to Y".
 */
export type PermissionModule =
  | "dashboard"
  | "businessEntities"
  | "entityGroups"
  | "communications"
  | "tasks"
  | "classificationSettings"
  | "dataManagement"
  | "users";

export type PermissionAction =
  | "view"
  | "edit"
  | "create"
  | "delete"
  | "createMeeting";

type ModulePermissions = Partial<Record<PermissionAction, boolean>>;
type RolePermissions = Partial<Record<PermissionModule, ModulePermissions>>;

const PERMISSION_MATRIX: Record<Role, RolePermissions> = {
  [Role.ADMIN]: {
    dashboard: { view: true },
    businessEntities: { view: true, create: true, edit: true, delete: true },
    entityGroups: { view: true, edit: true },
    communications: { view: true, edit: true, createMeeting: true },
    tasks: { view: true, edit: true },
    classificationSettings: { view: true, edit: true },
    // Admin-only: full platform data import/export. No other role gets this module.
    dataManagement: { view: true, edit: true },
    // Admin-only: create Elm employee accounts and assign them to groups.
    users: { view: true, create: true, edit: true },
  },
  [Role.MEMBER]: {
    dashboard: { view: true },
    // Edit is group-scoped; enforced separately via assertCanEditBusinessEntity.
    businessEntities: { view: true, edit: true },
    entityGroups: { view: true },
    communications: { view: true, createMeeting: true },
    tasks: { view: true, edit: true },
    classificationSettings: {},
    dataManagement: {},
    users: {},
  },
  [Role.CEO]: {
    dashboard: { view: true },
    businessEntities: { view: true },
    entityGroups: {},
    communications: { view: true },
    tasks: {},
    classificationSettings: {},
    dataManagement: {},
    users: {},
  },
  [Role.CEO_OFFICE]: {
    dashboard: { view: true },
    businessEntities: { view: true },
    entityGroups: { view: true },
    communications: { view: true, createMeeting: true },
    tasks: { view: true, edit: true },
    classificationSettings: {},
    dataManagement: {},
    users: {},
  },
  [Role.CUSTOMER_EXPERIENCE_GROUP]: {
    dashboard: { view: true },
    // Edit is group-scoped; enforced separately via assertCanEditBusinessEntity.
    businessEntities: { view: true, edit: true },
    entityGroups: { view: true, edit: true },
    communications: { view: true },
    tasks: { view: true, edit: true },
    classificationSettings: { view: true, edit: true },
    dataManagement: {},
    users: {},
  },
};

export function hasPermission(
  role: Role,
  module: PermissionModule,
  action: PermissionAction
): boolean {
  return Boolean(PERMISSION_MATRIX[role]?.[module]?.[action]);
}

export function requirePermission(module: PermissionModule, action: PermissionAction) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ message: "Not authenticated" });
    }
    if (!hasPermission(req.user.role, module, action)) {
      return res.status(403).json({ message: "Insufficient permissions" });
    }
    next();
  };
}
