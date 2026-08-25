import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { Prisma, Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { asyncHandler } from "../../middleware/asyncHandler";
import { authenticate } from "../../middleware/auth";
import { HttpError } from "../../middleware/errorHandler";
import { param } from "../../utils/params";
import { requirePermission } from "../../utils/permissions";

function isNotFoundError(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025";
}

const router = Router();

router.use(authenticate);

const userSelect = {
  id: true,
  email: true,
  name: true,
  role: true,
  createdAt: true,
  groups: { select: { id: true, name: true }, orderBy: { name: "asc" as const } },
} as const;

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const users = await prisma.user.findMany({
      select: userSelect,
      orderBy: { name: "asc" },
    });
    res.json(users);
  })
);

const createUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1),
  password: z.string().min(6),
  role: z.nativeEnum(Role).default(Role.MEMBER),
  groupIds: z.array(z.string().min(1)).optional(),
});

const updateUserSchema = z.object({
  name: z.string().min(1).optional(),
  role: z.nativeEnum(Role).optional(),
  groupIds: z.array(z.string().min(1)).optional(),
});

async function assertGroupsExist(groupIds: string[]): Promise<void> {
  if (groupIds.length === 0) return;
  const groups = await prisma.group.findMany({
    where: { id: { in: groupIds } },
    select: { id: true },
  });
  if (groups.length !== groupIds.length) {
    throw new HttpError(400, "One or more groups were not found");
  }
}

router.post(
  "/",
  requirePermission("users", "create"),
  asyncHandler(async (req, res) => {
    const data = createUserSchema.parse(req.body);
    const email = data.email.trim().toLowerCase();
    const name = data.name.trim();

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new HttpError(409, "A user with this email already exists");
    }

    const groupIds = [...new Set(data.groupIds ?? [])];
    await assertGroupsExist(groupIds);

    const passwordHash = await bcrypt.hash(data.password, 10);
    const user = await prisma.user.create({
      data: {
        email,
        name,
        passwordHash,
        role: data.role,
        ...(groupIds.length ? { groups: { connect: groupIds.map((id) => ({ id })) } } : {}),
      },
      select: userSelect,
    });

    res.status(201).json(user);
  })
);

router.put(
  "/:id",
  requirePermission("users", "edit"),
  asyncHandler(async (req, res) => {
    const data = updateUserSchema.parse(req.body);
    const id = param(req, "id");
    const name = data.name?.trim();
    const groupIds = data.groupIds !== undefined ? [...new Set(data.groupIds)] : undefined;

    if (groupIds) {
      await assertGroupsExist(groupIds);
    }

    try {
      const user = await prisma.user.update({
        where: { id },
        data: {
          ...(name ? { name } : {}),
          ...(data.role ? { role: data.role } : {}),
          ...(groupIds !== undefined
            ? { groups: { set: groupIds.map((groupId) => ({ id: groupId })) } }
            : {}),
        },
        select: userSelect,
      });
      res.json(user);
    } catch (err) {
      if (isNotFoundError(err)) throw new HttpError(404, "User not found");
      throw err;
    }
  })
);

export default router;
