import { prisma } from "../lib/prisma";
import { HttpError } from "../middleware/errorHandler";

/**
 * Admins can edit any business entity. Non-admins may only edit a business entity
 * if they belong to at least one group that the entity is assigned to.
 */
export async function assertCanEditBusinessEntity(userId: string, isAdmin: boolean, businessEntityId: string) {
  if (isAdmin) return;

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
