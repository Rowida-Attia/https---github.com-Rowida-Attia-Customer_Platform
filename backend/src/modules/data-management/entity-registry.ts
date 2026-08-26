import bcrypt from "bcryptjs";
import crypto from "crypto";
import { z } from "zod";
import { Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";

/**
 * Single source of truth for the Admin Data Management (import/export) feature.
 * Each entry describes how to export one Prisma model to JSON/CSV and how to
 * import it back with upsert-by-id semantics.
 *
 * Order matters for import: it must respect straightforward (scalar) foreign
 * key dependencies. Many-to-many relations (Group<->User, Group<->BusinessEntity,
 * Communication<->User, Communication<->BusinessEntityAttendee) are circular, so
 * they're written in a second "link" pass, once every row already exists.
 */

export type Client = typeof prisma;

export interface RowError {
  id?: string;
  message: string;
}

export interface EntityDefinition {
  key: string;
  label: string;
  /** Read-only fetch used to build the export JSON/CSV. */
  fetchExport: () => Promise<Record<string, unknown>[]>;
  count: (client: Client) => Promise<number>;
  exists: (client: Client, id: string) => Promise<boolean>;
  /** Creates or updates the row's own scalar/FK columns (no many-to-many). */
  upsertScalar: (client: Client, row: Record<string, unknown>) => Promise<"created" | "updated">;
  /** Second pass: sets many-to-many relations once all rows exist. */
  linkRelations?: (client: Client, row: Record<string, unknown>) => Promise<void>;
  /** Collects `uploads/`-relative file paths referenced by these rows, for bundling. */
  collectFiles?: (rows: Record<string, unknown>[], into: Set<string>) => void;
}

/** Every imported row must at least carry a non-empty string id. */
export const baseRowSchema = z.object({ id: z.string().min(1) }).passthrough();

function toDate(value: unknown): Date | undefined {
  if (value === null || value === undefined) return undefined;
  return new Date(value as string);
}

function withDates(row: Record<string, unknown>, dateFields: string[]): Record<string, unknown> {
  const copy = { ...row };
  for (const field of dateFields) {
    if (field in copy && copy[field] != null) {
      copy[field] = toDate(copy[field]);
    }
  }
  return copy;
}

interface SimpleEntityOptions {
  key: string;
  label: string;
  delegate: (client: Client) => any;
  dateFields?: string[];
  select?: Record<string, boolean>;
  orderBy?: Record<string, "asc" | "desc">;
  collectFiles?: (rows: Record<string, unknown>[], into: Set<string>) => void;
}

/** Builds an EntityDefinition for models with no sensitive fields and no many-to-many relations. */
function simpleEntity(opts: SimpleEntityOptions): EntityDefinition {
  const dateFields = opts.dateFields ?? [];
  return {
    key: opts.key,
    label: opts.label,
    collectFiles: opts.collectFiles,
    fetchExport: async () =>
      opts.delegate(prisma).findMany({
        ...(opts.select ? { select: opts.select } : {}),
        ...(opts.orderBy ? { orderBy: opts.orderBy } : {}),
      }),
    count: async (client) => opts.delegate(client).count(),
    exists: async (client, id) => Boolean(await opts.delegate(client).findUnique({ where: { id }, select: { id: true } })),
    upsertScalar: async (client, row) => {
      const { id, ...rest } = row;
      const data = withDates(rest, dateFields);
      const existing = await opts.delegate(client).findUnique({ where: { id }, select: { id: true } });
      await opts.delegate(client).upsert({ where: { id }, create: { id, ...data }, update: data });
      return existing ? "updated" : "created";
    },
  };
}

const usersEntity: EntityDefinition = {
  key: "users",
  label: "Users",
  // passwordHash is intentionally excluded from export.
  fetchExport: async () =>
    prisma.user.findMany({
      select: { id: true, email: true, name: true, role: true, createdAt: true, updatedAt: true },
      orderBy: { email: "asc" },
    }),
  count: async (client) => client.user.count(),
  exists: async (client, id) => Boolean(await client.user.findUnique({ where: { id }, select: { id: true } })),
  upsertScalar: async (client, row) => {
    const id = row.id as string;
    const email = row.email as string;
    const name = row.name as string;
    const role = row.role as Role;
    const createdAt = toDate(row.createdAt);
    const updatedAt = toDate(row.updatedAt);
    const existing = await client.user.findUnique({ where: { id }, select: { id: true } });
    if (existing) {
      // Existing users' passwords are never touched by import.
      await client.user.update({
        where: { id },
        data: { email, name, role, ...(updatedAt ? { updatedAt } : {}) },
      });
      return "updated";
    }
    // Net-new users imported from a backup get a random, unusable password —
    // they need a fresh password set via the normal user-creation flow.
    const passwordHash = await bcrypt.hash(crypto.randomUUID(), 10);
    await client.user.create({
      data: {
        id,
        email,
        name,
        role,
        passwordHash,
        ...(createdAt ? { createdAt } : {}),
        ...(updatedAt ? { updatedAt } : {}),
      },
    });
    return "created";
  },
};

const groupsEntity: EntityDefinition = {
  key: "groups",
  label: "Groups",
  fetchExport: async () => {
    const rows = await prisma.group.findMany({
      include: { members: { select: { id: true } }, businessEntities: { select: { id: true } } },
      orderBy: { name: "asc" },
    });
    return rows.map((g) => ({
      id: g.id,
      name: g.name,
      description: g.description,
      createdAt: g.createdAt,
      updatedAt: g.updatedAt,
      memberIds: g.members.map((m) => m.id),
      businessEntityIds: g.businessEntities.map((e) => e.id),
    }));
  },
  count: async (client) => client.group.count(),
  exists: async (client, id) => Boolean(await client.group.findUnique({ where: { id }, select: { id: true } })),
  upsertScalar: async (client, row) => {
    const id = row.id as string;
    const name = row.name as string;
    const description = (row.description as string | null | undefined) ?? null;
    const createdAt = toDate(row.createdAt);
    const updatedAt = toDate(row.updatedAt);
    const existing = await client.group.findUnique({ where: { id }, select: { id: true } });
    const data = { name, description, ...(updatedAt ? { updatedAt } : {}) };
    await client.group.upsert({
      where: { id },
      create: { id, ...data, ...(createdAt ? { createdAt } : {}) },
      update: data,
    });
    return existing ? "updated" : "created";
  },
  linkRelations: async (client, row) => {
    const id = row.id as string;
    const memberIds = (row.memberIds as string[] | undefined) ?? [];
    const businessEntityIds = (row.businessEntityIds as string[] | undefined) ?? [];
    await client.group.update({
      where: { id },
      data: {
        members: { set: memberIds.map((mid) => ({ id: mid })) },
        businessEntities: { set: businessEntityIds.map((eid) => ({ id: eid })) },
      },
    });
  },
};

const communicationsEntity: EntityDefinition = {
  key: "communications",
  label: "Communications",
  fetchExport: async () => {
    const rows = await prisma.communication.findMany({
      include: { participants: { select: { id: true } }, entityAttendees: { select: { id: true } } },
      orderBy: { scheduledAt: "asc" },
    });
    return rows.map(({ participants, entityAttendees, ...rest }) => ({
      ...rest,
      participantIds: participants.map((p) => p.id),
      entityAttendeeIds: entityAttendees.map((a) => a.id),
    }));
  },
  count: async (client) => client.communication.count(),
  exists: async (client, id) => Boolean(await client.communication.findUnique({ where: { id }, select: { id: true } })),
  upsertScalar: async (client, row) => {
    const { id, participantIds, entityAttendeeIds, ...rest } = row;
    const data = withDates(rest, ["scheduledAt", "createdAt", "updatedAt"]);
    const existing = await client.communication.findUnique({ where: { id: id as string }, select: { id: true } });
    await client.communication.upsert({
      where: { id: id as string },
      create: { id: id as string, ...data } as any,
      update: data as any,
    });
    return existing ? "updated" : "created";
  },
  linkRelations: async (client, row) => {
    const id = row.id as string;
    const participantIds = (row.participantIds as string[] | undefined) ?? [];
    const entityAttendeeIds = (row.entityAttendeeIds as string[] | undefined) ?? [];
    await client.communication.update({
      where: { id },
      data: {
        participants: { set: participantIds.map((uid) => ({ id: uid })) },
        entityAttendees: { set: entityAttendeeIds.map((aid) => ({ id: aid })) },
      },
    });
  },
};

/** Order respects scalar FK dependencies; circular many-to-many relations are linked in a later pass. */
export const ENTITIES: EntityDefinition[] = [
  usersEntity,
  simpleEntity({ key: "products", label: "Products", delegate: (c) => c.product, dateFields: ["createdAt", "updatedAt"], orderBy: { code: "asc" } }),
  simpleEntity({ key: "tiers", label: "Tiers", delegate: (c) => c.tier, dateFields: ["createdAt", "updatedAt"], orderBy: { level: "asc" } }),
  groupsEntity,
  simpleEntity({ key: "scoringCriteria", label: "Scoring Criteria", delegate: (c) => c.scoringCriterion, dateFields: ["createdAt", "updatedAt"] }),
  simpleEntity({
    key: "businessEntities",
    label: "Business Entities",
    delegate: (c) => c.businessEntity,
    dateFields: ["createdAt", "updatedAt"],
    orderBy: { name: "asc" },
    collectFiles: (rows, into) => {
      for (const row of rows) {
        const logoUrl = row["logoUrl"] as string | null | undefined;
        if (logoUrl) into.add(`logos/${logoUrl}`);
      }
    },
  }),
  simpleEntity({ key: "businessEntityAttendees", label: "Business Entity Attendees", delegate: (c) => c.businessEntityAttendee, dateFields: ["createdAt", "updatedAt"] }),
  simpleEntity({ key: "entityProducts", label: "Entity Products", delegate: (c) => c.entityProduct, dateFields: ["updatedAt"] }),
  simpleEntity({ key: "revenuePeriods", label: "Revenue Periods", delegate: (c) => c.revenuePeriod, dateFields: ["asOf", "updatedAt"] }),
  simpleEntity({ key: "entityBriefs", label: "Entity Briefs", delegate: (c) => c.entityBrief, dateFields: ["reviewedAt", "updatedAt"] }),
  simpleEntity({ key: "businessEntityAudits", label: "Business Entity Audits", delegate: (c) => c.businessEntityAudit, dateFields: ["timestamp"] }),
  simpleEntity({ key: "tierAudits", label: "Tier Audits", delegate: (c) => c.tierAudit, dateFields: ["timestamp"] }),
  simpleEntity({ key: "scoringCriterionAudits", label: "Scoring Criterion Audits", delegate: (c) => c.scoringCriterionAudit, dateFields: ["timestamp"] }),
  communicationsEntity,
  simpleEntity({
    key: "communicationAttachments",
    label: "Communication Attachments",
    delegate: (c) => c.communicationAttachment,
    dateFields: ["createdAt"],
    collectFiles: (rows, into) => {
      for (const row of rows) {
        const storedName = row["storedName"] as string | undefined;
        if (storedName) into.add(`communications/${storedName}`);
      }
    },
  }),
  simpleEntity({ key: "meetingMinutes", label: "Meeting Minutes", delegate: (c) => c.meetingMinute, dateFields: ["createdAt", "updatedAt"] }),
  simpleEntity({ key: "meetingMessageTemplates", label: "Meeting Message Templates", delegate: (c) => c.meetingMessageTemplate, dateFields: ["createdAt", "updatedAt"] }),
  simpleEntity({ key: "meetingMessages", label: "Meeting Messages", delegate: (c) => c.meetingMessage, dateFields: ["createdAt", "visibleAt"] }),
  simpleEntity({ key: "tasks", label: "Tasks", delegate: (c) => c.task, dateFields: ["dueDate", "createdAt", "updatedAt", "completedAt"] }),
  simpleEntity({
    key: "taskAttachments",
    label: "Task Attachments",
    delegate: (c) => c.taskAttachment,
    dateFields: ["createdAt"],
    collectFiles: (rows, into) => {
      for (const row of rows) {
        const storedName = row["storedName"] as string | undefined;
        if (storedName) into.add(`tasks/${storedName}`);
      }
    },
  }),
];

export function findEntity(key: string): EntityDefinition | undefined {
  return ENTITIES.find((e) => e.key === key);
}
