import { Role } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { HttpError } from "../middleware/errorHandler";

/**
 * Admins can edit any business entity. CEO / CEO Office are always view-only,
 * even if somehow added to a group (defense-in-depth). MEMBER and Customer
 * Experience Group may only edit a business entity if they belong to at
 * least one group that the entity is assigned to.
 */
export async function assertCanEditBusinessEntity(userId: string, role: Role, businessEntityId: string) {
  if (role === Role.ADMIN) return;

  if (role === Role.CEO || role === Role.CEO_OFFICE) {
    throw new HttpError(403, "You do not have permission to edit this business entity");
  }

  const membership = await prisma.businessEntity.findFirst({
    where: {
      id: businessEntityId,
      groups: { some: { members: { some: { id: userId } } } },
    },
    select: { id: true },
  });

  if (!membership) {
    throw new HttpError(403, "You are not a member of a group assigned to this business entity");
  }
}
